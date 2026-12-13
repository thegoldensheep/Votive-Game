import { Entity, Faction, World, DotType, dist, live, log } from './model'
import { buildings, numerals, prayerSeats, schools } from './data'
import { travelUnit } from './gates'
import { delivery, unload, workerTrade } from './economy'
import { beds, conversionTicks, energySeconds, sleepSeconds, maxEnergy, unavailable, useEnergy } from './energy'
import {
  faithClassName, faithCourses, faithNames, faithTeaching, isFaithCourse, schoolReduction, schoolSeats,
} from './faith'

export const courses: Record<string, string> = {
  level: 'Role training',
  craft: 'Masonry · +25% construction',
  mining: 'Prospecting · +25% mining',
  hauling: 'Portage · +2 carrying capacity',
  energy: 'Energy reserves',
  sleep: 'Efficient sleep',
  infinite: 'Infinite energy · no sleep needed',
  ...faithNames,
}

export const energyCourses = ['energy', 'sleep', 'infinite']
export const workerCourses = Object.keys(courses).filter((course) => !isFaithCourse(course))
export const faithSchoolCourses = ['level', ...faithCourses, ...energyCourses]
export const isEnergyCourse = (course: string) => energyCourses.includes(course)
export const canAttend = (dot: Entity, school: Entity) =>
  (school.type === 'workerSchool' && dot.dotType !== 'faith') || schools[school.type] === dot.dotType

export function courseName(dot: Entity, course: string) {
  if (isFaithCourse(course)) return faithClassName(course, Math.min(3, (dot.faithRanks?.[course] ?? 0) + 1))
  if (course === 'energy' || course === 'sleep') {
    const energy = course === 'energy'
    const rank = Math.min(2, ((energy ? dot.energyRank : dot.sleepRank) ?? 0) + 1)
    const effect = energy ? energySeconds[rank] + 's of activity' : sleepSeconds[rank] + 's of sleep'
    return courses[course] + ' ' + numerals[rank - 1] + ' · ' + effect
  }
  return courses[course]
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
  if (schools[e.type]) return schoolSeats(w, e)
  if (e.type === 'temple') return prayerSeats[w.factions.p.levels.seats ?? 0]
  if (e.type === 'station') return buildings.station.slots + 2 * (e.improvements?.garrison ?? 0)
  return buildings[e.type].slots
}

export function trainingIssue(w: World, dot: Entity, school: Entity, course = 'level') {
  if (!schools[school.type] || !slots(w, school)) return 'Choose a completed school'
  if (isEnergyCourse(course)) {
    if (dot.dotType === 'faith') {
      if (school.type !== 'faithSchool') return 'Choose a Faith School'
    } else if (school.type !== 'workerSchool') return 'Choose a Worker Training School'
  } else if (dot.dotType !== schools[school.type]) return 'Only ' + schools[school.type] + ' dots can take this course'
  if (unavailable(dot)) return 'Wait for this dot to finish training or resting'
  if (dot.inBattle || dot.patrol || dot.returningHome) return 'Wait for this dot to return to its station'
  if (dot.post && schools[w.entities[dot.post].type]) return 'Release this student first'
  return courseIssue(w.factions.p, dot, course)
}

function teachingIssue(f: Faction, dot: Entity, course: string, rank: number) {
  if (dot.dotType !== 'faith' || (f.levels[faithTeaching(course)] ?? 0) > rank) return ''
  const tier = course === 'infinite' ? '' : ' ' + numerals[rank]
  return 'Ponder ' + courses[course].split(' · ')[0] + tier + ' at the Temple first'
}

export function courseIssue(f: Faction, dot: Entity, course: string) {
  if (isFaithCourse(course)) {
    if (dot.dotType !== 'faith') return 'Only faith dots can take this course'
    const rank = dot.faithRanks?.[course] ?? 0
    if (rank >= 3) return 'Maximum tier reached'
    if (rank === 2 && f.age < 2) return 'Reach Age II for tier III'
    return teachingIssue(f, dot, course, rank)
  }
  if (course === 'energy' || course === 'sleep') {
    const rank = (course === 'energy' ? dot.energyRank : dot.sleepRank) ?? 0
    if (rank >= 2) return 'Maximum tier reached'
    return rank >= f.age ? 'Reach Age II for tier II' : teachingIssue(f, dot, course, rank)
  }
  if (course === 'infinite') {
    if (dot.infinite) return 'Course completed'
    if (dot.energyRank !== 2 || dot.sleepRank !== 2) return 'Complete Energy reserves II and Efficient sleep II'
    return teachingIssue(f, dot, course, 0)
  }
  if (course === 'level') {
    if (dot.dotType === 'military') return 'No military role course'
    if (dot.level >= 4) return 'Maximum role level'
    if (dot.level >= 2 && f.age < 2) return 'Reach Age II for advanced training'
    return ''
  }
  if (dot.dotType !== 'worker' || !Object.hasOwn(courses, course)) return 'Unknown course'
  if (dot.courses?.includes(course)) return 'Course completed'
  return f.levels[course] ? '' : 'Research ' + courses[course].split(' · ')[0] + ' first'
}

export function nextEnergyCourse(f: Faction, dot: Entity) {
  if ((dot.energyRank ?? 0) > (dot.sleepRank ?? 0) && !courseIssue(f, dot, 'sleep')) return 'sleep'
  return energyCourses.find((course) => !courseIssue(f, dot, course))
}

// Compare all available first tiers before any second tier, then follow
// the Faith School's course order. Infinite energy is a final-tier course.
export function faithLessonOrder(dot: Entity, course: string) {
  const rank = isFaithCourse(course) ? dot.faithRanks?.[course] :
    course === 'energy' ? dot.energyRank : course === 'sleep' ? dot.sleepRank : 2
  return (rank ?? 0) * faithSchoolCourses.length + faithSchoolCourses.indexOf(course)
}

export function nextFaithLesson(f: Faction, dot: Entity) {
  let best: string | undefined
  for (const course of faithSchoolCourses) {
    if (course === 'level' || courseIssue(f, dot, course)) continue
    if (!best || faithLessonOrder(dot, course) < faithLessonOrder(dot, best)) best = course
  }
  return best
}

// A bump can be placed before the first school exists. Never discard a
// paused course when picking a lesson for an explicitly queued student.
export function nextCourse(w: World, dot: Entity) {
  const f = w.factions.p
  if (dot.kind !== 'dot' || dot.dead || dot.owner !== f.id) return
  if (dot.post && schools[w.entities[dot.post].type]) return
  if (dot.training) return dot.training.course
  if (!courseIssue(f, dot, 'level')) return 'level'
  if (dot.dotType === 'faith') return nextFaithLesson(f, dot)
  if (dot.dotType === 'worker') {
    const trade = workerTrade(dot.task) ?? dot.lastTrade ?? 'hauling'
    const lesson = [trade, 'craft', 'mining', 'hauling'].find((course) => !courseIssue(f, dot, course))
    if (lesson) return lesson
  }
  return nextEnergyCourse(f, dot)
}

export function queueRole(dot: Entity, course?: string) {
  if (course) return isEnergyCourse(course) && dot.dotType !== 'faith' ? 'worker' : dot.dotType
}

export const canEnroll = (dot: Entity) => !unavailable(dot) && !dot.inBattle && !dot.patrol && !dot.returningHome

export function queueInfo(w: World, dot: Entity) {
  const queue = w.factions.p.schoolQueue ?? []
  const schoolFor = (d: Entity) => queueRole(d, nextCourse(w, d))
  const role = schoolFor(dot)
  const position = queue.filter((id) => schoolFor(w.entities[id]) === role).indexOf(dot.id) + 1
  return { eligible: !!role && canEnroll(dot), position }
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
    if (!canEnroll(dot) || !nextCourse(w, dot)) return 'No eligible course for this dot'
    f.schoolQueue ??= []
    if (!f.schoolQueue.includes(dot.id)) f.schoolQueue.push(dot.id)
  }
  return ''
}

// Saves store absolute progress against the original course totals. Keep those
// units stable so active and paused students retain their fraction of a class.
function legacyStudySeconds(dot: Entity, course: string) {
  if (isFaithCourse(course)) return [60, 120, 240][dot.faithRanks?.[course] ?? 0] ?? 0
  if (course === 'energy') return dot.energyRank ? 240 : 120
  if (course === 'sleep') return dot.sleepRank ? 240 : 120
  if (course === 'infinite') return 480
  return course === 'level' ? ([90, 240, 480][dot.level - 1] ?? 0) : 120
}

export const trainingTicks = (dot: Entity, course = 'level') => legacyStudySeconds(dot, course) * 20 * 12
export const trainingSeconds = (_dot: Entity, school: Entity, course = 'level', w?: World) =>
  (course === 'level' ? 30 : 15) * (100 - schoolReduction(w, school)) / 100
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
  const capacity = own.reduce((n, b) => n + beds(b), 0)
  if (dots.length >= capacity && !dots.some((d) => d !== dot && d.dotType === 'worker'))
    return 'Build another house before converting the last worker'
  return ''
}

export function staff(w: World, f: Faction, action: string, p: any) {
  const dot = w.entities[p.actor]
  if (!dot || dot.dead || dot.kind !== 'dot' || dot.owner !== f.id) return 'Choose one of your dots'
  if (unavailable(dot)) return 'Wait for this dot to finish training or resting'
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
    dot.conversion = conversionTicks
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
  const total = trainingTicks(dot, lesson.course)
  lesson.progress += total / (20 * trainingSeconds(dot, school, lesson.course, w))
  // Fractional progress from speed upgrades must not add a rounding-only tick.
  if (lesson.progress + 1e-6 < total) return
  let result: string
  if (lesson.course === 'level') {
    dot.level++
    result = 'Reached ' + dot.dotType + ' level ' + numerals[dot.level - 1]
  } else if (isFaithCourse(lesson.course)) {
    result = 'Completed ' + courseName(dot, lesson.course)
    dot.faithRanks ??= {}
    dot.faithRanks[lesson.course] = (dot.faithRanks[lesson.course] ?? 0) + 1
  } else if (isEnergyCourse(lesson.course)) {
    result = 'Completed ' + courseName(dot, lesson.course)
    if (lesson.course === 'energy') {
      const spent = maxEnergy(dot) - (dot.energy ?? maxEnergy(dot))
      dot.energyRank = (dot.energyRank ?? 0) + 1
      dot.energy = maxEnergy(dot) - spent
    } else if (lesson.course === 'sleep') dot.sleepRank = (dot.sleepRank ?? 0) + 1
    else {
      dot.infinite = true
      dot.energy = maxEnergy(dot)
    }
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
  const post = dot.post ? w.entities[dot.post] : undefined
  const angle = (dot.seat ?? 0) * (post?.type === 'hall' ? Math.PI : goldenAngle)
  const point = post && {
    x: post.x + Math.cos(angle) * (post.r + 8),
    y: post.y + Math.sin(angle) * (post.r + 8),
  }
  const atPost = point && dist(dot, point) <= 0.0001
  // Try to unload first. When every destination is full the student keeps
  // the cargo through class, so a full store cannot block all training.
  if (!(atPost && dot.conversion) && Object.values(dot.inv).some(Boolean)) {
    const destination = delivery(w, dot)
    if (destination && !unload(w, dot, destination)) return
  }
  if (!post || !point) {
    const angle = (standby + 1) * goldenAngle
    const offset = home.r + 22 + 12 * Math.floor(standby / 18)
    travelUnit(w, dot, { x: home.x + Math.cos(angle) * offset, y: home.y + Math.sin(angle) * offset })
    return
  }
  if (!atPost) {
    dot.status = 'Going to ' + post.name
    if (!dot.conversion && !schools[post.type]) useEnergy(dot)
    if (!travelUnit(w, dot, point)) return
  }
  if (dot.conversion) {
    dot.status = 'Training'
    // The arrival tick is travel. Reserve the seat without contributing until trained.
    if (!atPost || --dot.conversion > 0) return
    delete dot.conversion
  }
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
    if (dot.rest !== undefined || dot.inBattle || dot.patrol || dot.returningHome) continue
    if (!dot.seated) attend(w, dot, home, dot.post ? 0 : standby++)
    if (dot.seated && dot.post && schools[w.entities[dot.post].type]) study(w, dot, w.entities[dot.post])
  }
}
