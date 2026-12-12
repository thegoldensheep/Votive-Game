import { Entity, Faction, World, DotType, live, log } from './model'
import { buildings, numerals, prayerSeats, schools } from './data'
import { travelUnit } from './gates'
import { delivery, unload, workerTrade } from './economy'

export const courses: Record<string, string> = {
  level: 'Role training',
  craft: 'Masonry · +25% construction',
  mining: 'Prospecting · +25% mining',
  hauling: 'Portage · +2 carrying capacity',
}

export function specialistType(e: Entity): DotType | undefined {
  if (e.kind !== 'building') return
  if (e.type === 'temple') return 'faith'
  if (e.type === 'hall') return 'scientist'
  if (e.type === 'station') return 'military'
  return schools[e.type]
}

export function slots(w: World, e: Entity) {
  if (!specialistType(e) || e.dead || e.owner !== 'p' || !e.built) return 0
  if (schools[e.type]) return [1, 2, 4][e.improvements?.seats ?? 0] + Number(w.factions.p.gift === 'scholar')
  if (e.type === 'temple') return prayerSeats[w.factions.p.levels.seats ?? 0]
  if (e.type === 'station') return buildings.station.slots + 2 * (e.improvements?.garrison ?? 0)
  return buildings[e.type].slots
}

export function trainingIssue(w: World, dot: Entity, school: Entity, course = 'level') {
  if (!schools[school.type] || !slots(w, school)) return 'Choose a completed school'
  if (dot.dotType !== schools[school.type]) return 'Only ' + schools[school.type] + ' dots can attend'
  if (dot.post && schools[w.entities[dot.post].type]) return 'Release this student first'
  return courseIssue(w.factions.p, dot, course)
}

function courseIssue(f: Faction, dot: Entity, course: string) {
  if (course === 'level') {
    if (dot.level >= 4) return 'Maximum role level'
    if (dot.level >= 2 && f.age < 2) return 'Reach Age II for advanced training'
    return ''
  }
  if (dot.dotType !== 'worker' || !Object.hasOwn(courses, course)) return 'Unknown course'
  if (dot.courses?.includes(course)) return 'Course completed'
  return f.levels[course] ? '' : 'Research ' + courses[course].split(' · ')[0] + ' first'
}

// A bump can be placed before the first school exists. Never discard a
// paused course when picking a lesson for an explicitly queued student.
export function nextCourse(w: World, dot: Entity) {
  const f = w.factions.p
  if (dot.kind !== 'dot' || dot.dead || dot.owner !== f.id || dot.dotType === 'military') return
  if (dot.post && schools[w.entities[dot.post].type]) return
  if (dot.training) return dot.training.course
  if (!courseIssue(f, dot, 'level')) return 'level'
  if (dot.dotType !== 'worker') return
  const trade = workerTrade(dot.task) ?? dot.lastTrade ?? 'hauling'
  return [trade, 'craft', 'mining', 'hauling'].find((course) => !courseIssue(f, dot, course))
}

export function queueInfo(w: World, dot: Entity) {
  const queue = w.factions.p.schoolQueue ?? []
  const position = queue.filter((id) => w.entities[id]?.dotType === dot.dotType).indexOf(dot.id) + 1
  return { eligible: !!nextCourse(w, dot), position }
}

function dequeue(f: Faction, id: string) {
  const index = f.schoolQueue?.indexOf(id) ?? -1
  if (index >= 0) f.schoolQueue!.splice(index, 1)
}

export function schoolOrder(w: World, f: Faction, action: string, p: any) {
  if (typeof p.enabled !== 'boolean') return 'Choose a school setting'
  if (action === 'schoolAuto') {
    const b = typeof p.target === 'string' && w.entities[p.target]
    if (!b || b.kind !== 'building' || !schools[b.type] || b.dead || b.owner !== f.id)
      return 'Choose one of your schools'
    b.autoAssign = p.enabled
    return ''
  }
  const dot = typeof p.actor === 'string' && w.entities[p.actor]
  if (!dot || dot.kind !== 'dot' || dot.dead || dot.owner !== f.id) return 'Choose one of your dots'
  if (!p.enabled) dequeue(f, dot.id)
  else {
    if (!nextCourse(w, dot)) return 'No eligible course for this dot'
    f.schoolQueue ??= []
    if (!f.schoolQueue.includes(dot.id)) f.schoolQueue.push(dot.id)
  }
  return ''
}

function baseSeconds(dot: Entity, course: string) {
  return course === 'level' ? ([90, 240, 480][dot.level - 1] ?? 0) : 120
}

// Twelve progress units per tick represents 100%, 80% and 60% durations exactly.
// A school upgrade applies to remaining study only, even mid-course.
export const trainingTicks = (dot: Entity, course = 'level') => baseSeconds(dot, course) * 20 * 12
export const trainingSeconds = (dot: Entity, school: Entity, course = 'level') =>
  baseSeconds(dot, course) * [1, 0.8, 0.6][school.improvements?.tuition ?? 0]
export const trainingFraction = (dot: Entity) =>
  dot.training ? dot.training.progress / trainingTicks(dot, dot.training.course) : 0

function openSeat(w: World, post: Entity, seat?: number) {
  const taken = new Set(
    live(w, 'p')
      .filter((d) => d.post === post.id)
      .map((d) => d.seat),
  )
  if (seat === undefined) {
    seat = 0
    while (taken.has(seat)) seat++
  }
  if (Number.isInteger(seat) && seat >= 0 && seat < slots(w, post) && !taken.has(seat)) return seat
}

function send(dot: Entity, post: Entity, seat: number) {
  delete dot.task
  delete dot.override
  dot.role = schools[post.type] ? 'student' : dot.dotType
  dot.post = post.id
  dot.seat = seat
  dot.seated = false
  dot.status = 'Going to ' + post.name
}

function release(dot: Entity) {
  delete dot.post
  delete dot.seat
  delete dot.override
  dot.seated = false
  dot.role = dot.dotType === 'worker' ? 'auto' : 'idle'
  dot.status = 'Unassigned'
}

export function conversionIssue(w: World, dot: Entity, role: DotType) {
  const own = live(w, 'p')
  const dots = own.filter((d) => d.kind === 'dot')
  if (role !== 'faith' && !dots.some((d) => d !== dot && (d.dotType === 'worker' || d.dotType === 'faith')))
    return 'Keep one worker or faith dot to restore mana'
  const beds = own.reduce(
    (n, b) => (b.kind === 'building' && b.built ? n + buildings[b.type].beds * (b.upgraded ? 2 : 1) : n),
    0,
  )
  if (dots.length >= beds && !dots.some((d) => d !== dot && d.dotType === 'worker'))
    return 'Build another house before converting the last worker'
  return ''
}

export function staff(w: World, f: Faction, action: string, p: any) {
  const dot = w.entities[p.actor]
  if (!dot || dot.dead || dot.kind !== 'dot' || dot.owner !== f.id) return 'Choose one of your dots'
  if (dot.inBattle || dot.patrol || dot.returningHome) return 'Wait for this dot to return to its station'
  if (action === 'release') {
    if (!dot.post) return 'This dot has no post'
    release(dot)
    return ''
  }
  const post = w.entities[p.target]
  const role = post && specialistType(post)
  if (!role || !slots(w, post)) return 'Choose a completed post'
  const school = schools[post.type]
  if (dot.post && !school) return 'Release this dot from its post first'
  const seat = openSeat(w, post, p.seat)
  if (seat === undefined) return 'No open seat there'
  if (school) {
    const course = p.course ?? 'level'
    if (typeof course !== 'string') return 'Unknown course'
    const issue = trainingIssue(w, dot, post, course)
    if (issue) return issue
    dequeue(f, dot.id)
    const previous = dot.training
    dot.training = {
      course,
      progress: previous?.course === course ? previous.progress : 0,
      post: dot.post ?? previous?.post,
      seat: dot.seat ?? previous?.seat,
      override: dot.post ? dot.override : previous?.override,
      task: dot.task?.manual ? dot.task : previous?.task,
    }
  } else if (dot.dotType === 'worker') {
    if (p.confirm !== true) return 'Confirm permanent conversion to ' + role
    const issue = conversionIssue(w, dot, role)
    if (issue) return issue
    dequeue(f, dot.id)
    dot.dotType = role
    dot.level = 1
    delete dot.training
    delete dot.courses
    delete dot.lastTrade
    dot.history.push('Became a ' + role + ' dot at ' + post.name)
  } else if (dot.dotType !== role) return 'This dot cannot change specialization'
  send(dot, post, seat)
  log(w, dot.name + ' assigned to ' + post.name, dot.id)
  return ''
}

function study(w: World, dot: Entity, school: Entity) {
  const lesson = dot.training!
  lesson.progress += [12, 15, 20][school.improvements?.tuition ?? 0]
  if (lesson.progress < trainingTicks(dot, lesson.course)) return
  let result: string
  if (lesson.course === 'level') {
    dot.level++
    result = 'Reached ' + dot.dotType + ' level ' + numerals[dot.level - 1]
  } else {
    dot.courses ??= []
    dot.courses.push(lesson.course)
    result = 'Completed ' + courses[lesson.course]
  }
  dot.history.push(result)
  log(w, dot.name + ' · ' + result, dot.id)
  release(dot)
  delete dot.training
  if (lesson.task) dot.task = lesson.task
  // Training frees a seat for a replacement. Never evict that replacement.
  const post = lesson.post && w.entities[lesson.post]
  if (!post) return
  const seat = openSeat(w, post, lesson.seat) ?? openSeat(w, post)
  if (seat === undefined) return
  send(dot, post, seat)
  if (lesson.override) dot.override = lesson.override
}

const goldenAngle = Math.PI * (3 - Math.sqrt(5))
function attend(w: World, dot: Entity, home: Entity, standby: number) {
  // Try to unload first. When every destination is full the student keeps
  // the cargo through class, so a full store cannot block all training.
  if (Object.values(dot.inv).some(Boolean)) {
    const destination = delivery(w, dot)
    if (destination && !unload(w, dot, destination)) return
  }
  if (!dot.post || dot.seat === undefined) {
    const angle = (standby + 1) * goldenAngle
    const offset = home.r + 22 + 12 * Math.floor(standby / 18)
    travelUnit(w, dot, { x: home.x + Math.cos(angle) * offset, y: home.y + Math.sin(angle) * offset })
    return
  }
  const post = w.entities[dot.post]
  const angle = dot.seat * (post.type === 'hall' ? Math.PI : goldenAngle)
  const offset = post.r + 8
  const point = { x: post.x + Math.cos(angle) * offset, y: post.y + Math.sin(angle) * offset }
  dot.status = 'Going to ' + post.name
  if (!travelUnit(w, dot, point)) return
  dot.seated = true
  dot.status = schools[post.type]
    ? 'Studying'
    : dot.dotType === 'faith'
      ? 'Praying'
      : dot.dotType === 'scientist'
        ? 'Researching'
        : 'On duty'
}

export function tickStaff(w: World, own: Entity[]) {
  const home = w.entities[w.factions.p.temple]
  let standby = 0
  for (const dot of own) {
    if (dot.kind !== 'dot' || (dot.dotType === 'worker' && !dot.post)) continue
    if (dot.inBattle || dot.patrol || dot.returningHome) continue
    if (!dot.seated) attend(w, dot, home, dot.post ? 0 : standby++)
    if (dot.seated && dot.post && schools[w.entities[dot.post].type]) study(w, dot, w.entities[dot.post])
  }
}
