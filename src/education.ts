import { earnAP } from './growth'
import { careerLessonIssue } from './careers'
import { Entity, Faction, World, DotType, FieldCourse, dist, live, log } from './model'
import { buildings, numerals, prayerSeats, schools } from './data'
import { faith } from './curriculum'
import { spells } from './divine'
import { travelUnit } from './gates'
import { delivery, unload, workerTrade } from './economy'
import { beds, conversionTicks, sleepTicks, maxEnergy, unavailable, useEnergy } from './energy'
import { buildingName, dotNames } from './notices'
import { isScientistCourse, scientistCourses, scientistEffects, scientistNames } from './university'
import {
  activePrayer, faithClassName, faithCourses, faithNames, faithTeaching, isFaithCourse, schoolReduction, schoolSeats,
} from './faith'
import {
  fieldCourses, fieldNames, fieldUnlock, isFieldCourse, isMilitaryCourse, isWingSeat, maxHealth,
  militaryCourses, militaryEffect, militaryNames, soldierSeats, stationOf,
} from './military'
import { cancelRefill, releaseWing } from './outpost'

export const courses: Record<string, string> = {
  level: 'Role training',
  craft: 'Masonry · +25% construction',
  mining: 'Prospecting · +25% mining',
  hauling: 'Portage · +2 carrying capacity',
  energy: 'Energy reserves',
  sleep: 'Efficient sleep',
  infinite: 'Infinite energy · no sleep needed',
  ...scientistNames,
  ...faithNames,
  ...militaryNames,
  ...fieldNames,
}

export const energyCourses = ['energy', 'sleep']
export const workerCourses = ['level', 'craft', 'mining', 'hauling', ...energyCourses]
export const universityCourses = ['level', ...scientistCourses]
export const faithSchoolCourses = ['level', ...faithCourses, ...energyCourses, ...fieldCourses]
export const militarySchoolCourses = ['level', ...militaryCourses]
export const isEnergyCourse = (course: string) => course === 'infinite' || energyCourses.includes(course)
export const canAttend = (dot: Entity, school: Entity) =>
  (school.type === 'workerSchool' && dot.dotType !== 'faith') || schools[school.type] === dot.dotType

export function courseName(dot: Entity, course: string, w?: World) {
  if (isScientistCourse(course)) return scientistNames[course] + ' · ' + scientistEffects[course]
  if (isFaithCourse(course)) return faithClassName(course, Math.min(3, (dot.faithRanks?.[course] ?? 0) + 1))
  if (isMilitaryCourse(course)) {
    const rank = Math.min(3, (dot.militaryRanks?.[course] ?? 0) + 1)
    return militaryNames[course] + ' ' + numerals[rank - 1] + ' · ' + militaryEffect(course, rank)
  }
  if (course === 'energy' || course === 'sleep') {
    const energy = course === 'energy'
    const rank = Math.min(2, ((energy ? dot.energyRank : dot.sleepRank) ?? 0) + 1)
    const effect = energy ? maxEnergy({ ...dot, energyRank: rank }, w) / 20 + 's of activity' :
      sleepTicks({ ...dot, sleepRank: rank }, w) / 20 + 's of sleep'
    return courses[course] + ' ' + numerals[rank - 1] + ' · ' + effect
  }
  return courses[course]
}

const classTitle = (dot: Entity, course: string) =>
  course === 'level' ? 'level ' + numerals[dot.level] : courseName(dot, course).split(' · ')[0]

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
  if (e.type === 'station') return soldierSeats(e)
  return buildings[e.type].slots
}

// The two Faith seats never move when a garrison grows from four to eight.
export function validPostSeat(w: World, post: Entity, dot: Entity, seat: number) {
  const count = slots(w, post)
  if (!count || !Number.isInteger(seat) || seat < 0) return false
  if (post.type === 'station' && dot.dotType === 'faith')
    return w.factions.p.age === 2 && !!post.improvements?.outpost && isWingSeat(seat)
  if (seat >= count) return false
  if (dot.training && isEnergyCourse(dot.training.course) && schools[post.type])
    return post.type === (dot.dotType === 'faith' && w.revision !== 1 ? 'faithSchool' : 'workerSchool')
  return specialistType(post) === dot.dotType
}

export function trainingIssue(w: World, dot: Entity, school: Entity, course = 'level') {
  if (dot.task?.route) return 'Complete the current shipment before enrolling in school'
  if (dot.assignment) return 'Clear this dot’s assignment before enrolling in school'
  if (!schools[school.type] || !slots(w, school)) return 'Choose a completed school'
  if (isEnergyCourse(course)) {
    if (dot.dotType === 'faith') {
      if (school.type !== 'faithSchool') return 'Choose a Faith School'
    } else if (school.type !== 'workerSchool') return 'Choose a Worker Training School'
  } else if (dot.dotType !== schools[school.type]) return 'Only ' + schools[school.type] + ' dots can take this course'
  if (unavailable(dot)) return 'Wait for this dot to finish training or resting'
  if (dot.inBattle || dot.deployed || dot.patrol || dot.returningHome) return 'Wait for this dot to return to its station'
  if (dot.post && schools[w.entities[dot.post].type]) return 'Release this student first'
  return courseIssue(w.factions.p, dot, course)
}

function teachingIssue(f: Faction, dot: Entity, course: string, rank: number) {
  if (dot.dotType !== 'faith' || (f.levels[faithTeaching(course)] ?? 0) > rank) return ''
  const tier = course === 'infinite' ? '' : ' ' + numerals[rank]
  return 'Ponder ' + courses[course].split(' · ')[0] + tier + ' at the Temple first'
}

export const fieldLevel = (course: FieldCourse) => course === 'violetBurst' || course === 'renewalCircle' ? 3 : 2

export function courseIssue(f: Faction, dot: Entity, course: string) {
  if (isScientistCourse(course)) {
    if (dot.dotType !== 'scientist') return 'Only scientists can take this course'
    if (dot.scientistCourses?.includes(course)) return 'Course completed'
    return f.levels[course] ? '' : 'Research ' + scientistNames[course] + ' at a Science Hall or Industrial Science Hall first'
  }
  if (isFieldCourse(course)) {
    if (dot.dotType !== 'faith') return 'Only faith dots can take this course'
    if (dot.fieldSpells?.includes(course)) return 'Course completed'
    if (f.age < 2) return 'Reach Age II to learn field spells'
    const unlock = fieldUnlock[course]
    if (!f.levels[unlock]) return 'Ponder ' + (faith[unlock].name || spells[unlock].name) + ' at the Temple first'
    if (dot.level < fieldLevel(course)) return 'Requires faith level ' + numerals[fieldLevel(course) - 1]
    return ''
  }
  if (isMilitaryCourse(course)) {
    if (dot.dotType !== 'military') return 'Only military dots can take this course'
    const rank = dot.militaryRanks?.[course] ?? 0
    if (rank >= 3) return 'Maximum tier reached'
    if (f.age < 2) return 'Reach Age II for military training'
    if (dot.level < rank + 2) return 'Requires military level ' + numerals[rank + 1]
    return rank > 0 ? careerLessonIssue(dot, course) : ''
  }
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
    return rank >= f.age ? 'Reach Age II for tier II' : ''
  }
  if (course === 'infinite') {
    if (dot.infinite) return 'Course completed'
    if (dot.energyRank !== 2 || dot.sleepRank !== 2) return 'Complete Energy reserves II and Efficient sleep II'
    if (dot.training?.course !== 'infinite' || dot.restPath) return 'Choose an advanced rest path on this dot'
    return ''
  }
  if (course === 'level') {
    if (dot.level >= 4) return 'Maximum role level'
    if (dot.dotType === 'military') {
      if (f.age < 2) return 'Reach Age II for military training'
      if ((f.levels.doctrine ?? 0) < dot.level)
        return 'Research Doctrine ' + numerals[dot.level] + ' first'
      if (needsQualifyingCourses(dot))
        return 'Complete two different military courses at tier ' + numerals[dot.level - 2]
    }
    if (dot.level >= 2 && f.age < 2) return 'Reach Age II for advanced training'
    return ''
  }
  if (dot.dotType !== 'worker' || !Object.hasOwn(courses, course)) return 'Unknown course'
  if (dot.courses?.includes(course)) return 'Course completed'
  return f.levels[course] ? careerLessonIssue(dot, course) : 'Research ' + courses[course].split(' · ')[0] + ' first'
}

export function nextEnergyCourse(f: Faction, dot: Entity) {
  if ((dot.energyRank ?? 0) > (dot.sleepRank ?? 0) && !courseIssue(f, dot, 'sleep')) return 'sleep'
  return energyCourses.find((course) => !courseIssue(f, dot, course))
}

// Compare all available first tiers before any second tier, then follow
// the Faith School's course order.
export function faithLessonOrder(dot: Entity, course: string) {
  const rank = isFaithCourse(course) ? dot.faithRanks?.[course] :
    course === 'energy' ? dot.energyRank : course === 'sleep' ? dot.sleepRank : 2
  return (rank ?? 0) * faithSchoolCourses.length + faithSchoolCourses.indexOf(course)
}

export function nextFaithLesson(f: Faction, dot: Entity) {
  let best: string | undefined
  for (const course of faithSchoolCourses) {
    if (course === 'level' || isFieldCourse(course) || courseIssue(f, dot, course)) continue
    if (!best || faithLessonOrder(dot, course) < faithLessonOrder(dot, best)) best = course
  }
  return best
}

// Promotions III and IV require two distinct subjects at the preceding tier.
export function needsQualifyingCourses(dot: Entity) {
  return dot.level > 1 && dot.level < 4 &&
    militaryCourses.filter((id) => (dot.militaryRanks?.[id] ?? 0) >= dot.level - 1).length < 2
}

function nextMilitaryLesson(f: Faction, dot: Entity) {
  if (dot.level < 2 || f.age < 2) return
  if (needsQualifyingCourses(dot)) {
    for (const id of ['masteryArms', 'conditioning'])
      if (!courseIssue(f, dot, id)) return id
  }
  return militaryCourses
    .filter((course) => !courseIssue(f, dot, course))
    .sort((a, b) => (dot.militaryRanks?.[a] ?? 0) - (dot.militaryRanks?.[b] ?? 0))[0]
}

const fieldPriority: FieldCourse[] = ['violetBolt', 'ray', 'violetBurst', 'renewalCircle', 'swift', 'battleBlessing']
const attack = (spell?: string) => spell === 'violetBolt' || spell === 'violetBurst'
const heal = (spell?: string) => spell === 'ray' || spell === 'renewalCircle'

// Include a partner already studying a spell so two new recruits can take
// complementary classes even if both are admitted on the same tick.
export function nextFieldLesson(w: World, dot: Entity) {
  const station = stationOf(w, dot)
  if (!station) return
  const f = w.factions.p
  const known = dot.fieldSpells ?? []
  const available = fieldPriority.filter((id) => !known.includes(id) && f.levels[fieldUnlock[id]])
  if (!available.length) return
  const partner = live(w, 'p').find((d) => d !== dot && stationOf(w, d) === station)
  const covered = [...known, ...(partner?.fieldSpells ?? []), partner?.training?.course]
  const missing = (id: FieldCourse, spells: (string | undefined)[]) =>
    (attack(id) && !spells.some(attack)) || (heal(id) && !spells.some(heal))
  const next = available.find((id) => missing(id, covered)) ??
    available.find((id) => missing(id, known)) ?? available[0]
  return dot.level < fieldLevel(next) ? 'level' : next
}

// A bump can be placed before the first school exists. Never discard a
// paused course when picking a lesson for an explicitly queued student.
export function nextCourse(w: World, dot: Entity) {
  const f = w.factions.p
  if (dot.kind !== 'dot' || dot.dead || dot.owner !== f.id || dot.assignment) return
  if (dot.post && schools[w.entities[dot.post].type]) return
  if (dot.training) return dot.training.course
  if (dot.dotType === 'faith') {
    const spell = nextFieldLesson(w, dot)
    if (spell) return spell
  }
  if (!courseIssue(f, dot, 'level')) return 'level'
  if (dot.dotType === 'scientist') {
    const lesson = scientistCourses.find((id) => !courseIssue(f, dot, id))
    if (lesson) return lesson
  }
  if (dot.dotType === 'military') return nextMilitaryLesson(f, dot) ?? nextEnergyCourse(f, dot)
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

export const canEnroll = (dot: Entity) =>
  !dot.assignment && !dot.task?.route && !unavailable(dot) && !dot.inBattle && !dot.deployed && !dot.patrol && !dot.returningHome

export function queueInfo(w: World, dot: Entity) {
  const queue = w.factions.p.schoolQueue ?? []
  const schoolFor = (d: Entity) => queueRole(d, nextCourse(w, d))
  const role = schoolFor(dot)
  const position = queue.filter((id) => schoolFor(w.entities[id]) === role).indexOf(dot.id) + 1
  return { eligible: !!role && canEnroll(dot), position }
}

export function dequeue(f: Faction, id: string) {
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
export const trainingSeconds = (_dot: Entity | undefined, school: Entity, course = 'level', w?: World) =>
  (course === 'level' ? 15 : 7.5) * (100 - schoolReduction(w, school)) / 100
export const trainingFraction = (dot: Entity) =>
  dot.training ? dot.training.progress / trainingTicks(dot, dot.training.course) : 0

export function openSeat(w: World, post: Entity, dot: Entity, seat?: number) {
  const wing = post.type === 'station' && dot.dotType === 'faith'
  const taken = new Set<number | undefined>()
  for (const occupant of live(w, 'p')) {
    if (occupant.post === post.id) taken.add(occupant.seat)
    if ((wing || occupant.training?.reserved) && occupant.training?.post === post.id) taken.add(occupant.training.seat)
  }
  if (seat === undefined) {
    seat = wing ? 8 : 0
    while (taken.has(seat)) seat++
  }
  if (taken.has(seat)) return
  if (wing) return validPostSeat(w, post, dot, seat) ? seat : undefined
  if (Number.isInteger(seat) && seat >= 0 && seat < slots(w, post)) return seat
}

// A class only holds its previous seat when explicitly reserved or when the
// student belongs to the Faith wing. Ordinary previous seats can be occupied.
export function assignmentSeat(w: World, post: Entity, dot: Entity) {
  if (dot.post === post.id) return dot.seat
  const prior = dot.training
  if (prior?.post === post.id && (prior.reserved || stationOf(w, dot) === post)) return prior.seat
  return openSeat(w, post, dot)
}

export function send(dot: Entity, post: Entity, seat: number) {
  delete dot.task
  delete dot.override
  dot.role = schools[post.type] ? 'student' : dot.dotType
  dot.post = post.id
  dot.seat = seat
  dot.seated = false
  dot.status = 'Going to ' + post.name
}

export function release(dot: Entity) {
  delete dot.post
  delete dot.seat
  delete dot.override
  dot.seated = false
  dot.role = dot.dotType === 'worker' ? 'auto' : 'idle'
  dot.status = 'Unassigned'
}

export function transferWarning(w: World, dot: Entity) {
  const f = w.factions.p
  if (dot.dotType !== 'faith' || dot.post !== f.temple) return ''
  const others = activePrayer(w).filter((d) => d.id !== dot.id)
  const level = f.ponder && faith[f.ponder].levels[f.levels[f.ponder] ?? 0]
  const leader = level && dot.level >= level && !others.some((d) => d.level >= level)
  if (!others.length) return leader ? 'This transfer stops prayer and pauses pondering.' : 'This transfer stops prayer.'
  return leader ? 'This transfer pauses pondering until another qualified worshipper is seated.' : ''
}

// The prayer shortcut chooses the first free Temple seat. Resolve an
// implicit seat now so a paused order cannot silently choose a different one.
// Walking progress and the passage of a tick leave the review intact.
export function conversionReview(w: World, dot: Entity, post = w.entities[w.factions.p.temple], requestedSeat?: number) {
  const seat = requestedSeat ?? openSeat(w, post, dot)
  const t = dot.task
  const a = dot.assignment
  const line = a?.actions.find(x => x.kind === 'haul' && !x.missing && !x.completed)
  const target = t?.route ? t.target : line?.kind === 'haul' ? line.target : undefined
  const trained = !!dot.courses?.includes('hauling') || dot.career === 'porter'
  const vacancy = trained && target && !live(w, 'p').some(other =>
    other !== dot && other.kind === 'dot' && other.dotType === 'worker' &&
    (other.courses?.includes('hauling') || other.career === 'porter') &&
    (other.task?.target === target || other.assignment?.actions.some(x => x.kind === 'haul' && x.target === target)))
  const duty = workerTrade(t) ?? dot.lastTrade ?? 'general work'
  const details = [
    'Last duty · ' + duty,
    target && 'Delivery to ' + (w.entities[target]?.name ?? target),
    dot.career && 'Specialty · ' + dot.career,
    dot.courses?.length && 'Courses · ' + dot.courses.map(c => courses[c] ?? c).join(', '),
    dot.training && 'Training · ' + dot.training.course,
    a && a.actions.length + ' assigned actions',
    vacancy && 'Only trained carrier on this line · choose a replacement',
  ].filter(Boolean)
  return {
    message: details.join(' · '),
    vacancy: vacancy ? target : undefined,
    consent: JSON.stringify([post.id, specialistType(post), seat,
      dot.id, dot.dotType, dot.level, dot.career, dot.courses, dot.training?.course, dot.post,
      dot.lastTrade, a?.revision, t?.kind, t?.source, t?.target, t?.good, t?.route, vacancy]),
  }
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
  if (dot.inBattle || dot.deployed || dot.patrol || dot.returningHome) return 'Wait for this dot to return to its station'
  if (dot.task?.route) return 'Wait for this dot to finish its shipment'
  if (action === 'release') {
    if (dot.assignment) return 'Clear this dot’s assignment before releasing its post'
    if (!dot.post) return 'This dot has no post'
    const station = stationOf(w, dot)
    const reserved = station ?? (dot.training?.reserved && dot.training.post && w.entities[dot.training.post])
    if (reserved && dot.post !== reserved.id && dot.training) {
      // Pausing a class returns the student to the reserved seat. Only
      // a subsequent release from that seat relinquishes the assignment.
      send(dot, reserved, dot.training.seat!)
      dot.override = dot.training.override
      delete dot.training.override
      delete dot.training.reserved
      delete dot.training.post
      delete dot.training.seat
      return ''
    }
    if (station) releaseWing(dot)
    release(dot)
    // A fully trained worshipper may have been queued solely for a field lesson.
    if (station && !nextCourse(w, dot)) dequeue(f, dot.id)
    return ''
  }
  const post = w.entities[p.target]
  const wing = post?.type === 'station' && dot.dotType === 'faith'
  const role = wing ? 'faith' : post && specialistType(post)
  if (!role || !slots(w, post)) return 'Choose a completed post'
  const school = schools[post.type]
  if (p.consent !== undefined && (school || dot.dotType !== 'worker'))
    return 'Review this assignment again. The role changed.'
  if (dot.assignment && !school && dot.dotType !== 'worker')
    return 'Edit or clear this dot’s assignment to change its post'
  if (dot.post && !school && !(wing && dot.post === f.temple)) return 'Release this dot from its post first'
  if (post.type === 'station' && isWingSeat(p.seat) && !wing) return 'Choose an existing faith dot'
  if (wing && !post.improvements?.outpost) return 'Install a Military Faith Outpost first'
  const seat = openSeat(w, post, dot, p.seat)
  if (seat === undefined) return 'No open seat there'
  if (wing && p.confirm !== true) {
    const warning = transferWarning(w, dot)
    if (warning) return 'Confirm transfer. ' + warning
  }
  if (school) {
    const course = p.course ?? 'level'
    if (typeof course !== 'string') return 'Unknown course'
    const issue = trainingIssue(w, dot, post, course)
    if (issue) return issue
    if (dot.gathering) cancelRefill(dot)
    delete dot.onDutyAt
    dequeue(f, dot.id)
    const previous = dot.training
    dot.training = {
      course,
      progress: previous?.course === course ? previous.progress : 0,
      reserved: previous?.reserved ??
        (f.displaced?.classes.includes(dot.id) && dot.post && dot.post !== f.temple ? true : undefined),
      post: dot.post ?? previous?.post,
      seat: dot.seat ?? previous?.seat,
      override: dot.post ? dot.override : previous?.override,
      task: dot.task?.manual ? dot.task : previous?.task,
    }
  } else if (dot.dotType === 'worker') {
    if (p.confirm !== true) return 'Confirm permanent conversion to ' + role
    const review = conversionReview(w, dot, post, seat)
    if (p.consent !== undefined && p.consent !== review.consent)
      return 'Review this worker again. The post, seat, duties or qualifications changed.'
    if (p.confirmAssignment !== dot.assignment?.revision)
      return 'Review this assignment again. Conversion permanently deletes all assigned actions.'
    const issue = conversionIssue(w, dot, role)
    if (issue) return issue
    dequeue(f, dot.id)
    delete dot.assignment
    const spent = maxEnergy(dot, w) - (dot.energy ?? maxEnergy(dot, w))
    dot.dotType = role
    if (dot.energy !== undefined) dot.energy = maxEnergy(dot, w) - spent
    dot.level = 1
    dot.conversion = conversionTicks
    delete dot.training
    delete dot.courses
    delete dot.lastTrade
    delete dot.career
    delete dot.craftStreak
    delete dot.shiftMate
    for (const peer of live(w, 'p')) if (peer.shiftMate === dot.id) delete peer.shiftMate
    dot.history.push('Became a ' + role + ' dot at ' + post.name + ' · Relinquished · ' + review.message)
  } else if (dot.dotType !== role) return 'This dot cannot change specialization'
  if (!school && dot.training) {
    if (!wing && stationOf(w, dot)) releaseWing(dot)
    delete dot.training.post
    delete dot.training.seat
    delete dot.training.reserved
    delete dot.training.override
  }
  if (!school && f.displaced?.jobs.some((job) => job.dot === dot.id)) {
    if (dot.dotType === 'faith' && !wing) releaseWing(dot)
    f.displaced.jobs = f.displaced.jobs.filter((job) => job.dot !== dot.id)
  }
  // An explicit new course or permanent conversion replaces a displaced class.
  if (f.displaced && (school || dot.conversion)) f.displaced.classes = f.displaced.classes.filter((id) => id !== dot.id)
  send(dot, post, seat)
  if (post.id === f.temple && !f.prayerWatch) f.prayerWatch = dot.id
  const lesson = school ? ' · ' + classTitle(dot, dot.training!.course) : ''
  log(w, dot.name + ' assigned to ' + post.name + lesson, dot.id, 'info', {
    subjects: dotNames[dot.dotType], action: 'assigned to', detail: buildingName(post) + lesson,
  })
  return ''
}

function study(w: World, dot: Entity, school: Entity) {
  const lesson = dot.training!
  const total = trainingTicks(dot, lesson.course)
  lesson.progress += total / (20 * trainingSeconds(dot, school, lesson.course, w))
  // Fractional progress from speed upgrades must not add a rounding-only tick.
  if (lesson.progress + 1e-6 < total) return
  let result: string
  const title = classTitle(dot, lesson.course)
  const previousMax = maxHealth(dot)
  if (lesson.course === 'level') {
    dot.level++
    result = 'Reached ' + dot.dotType + ' level ' + numerals[dot.level - 1]
  } else if (isScientistCourse(lesson.course)) {
    result = 'Completed ' + courseName(dot, lesson.course)
    dot.scientistCourses ??= []
    dot.scientistCourses.push(lesson.course)
  } else if (isMilitaryCourse(lesson.course)) {
    result = 'Completed ' + courseName(dot, lesson.course)
    dot.militaryRanks ??= {}
    dot.militaryRanks[lesson.course] = (dot.militaryRanks[lesson.course] ?? 0) + 1
  } else if (isFieldCourse(lesson.course)) {
    result = 'Learned ' + fieldNames[lesson.course]
    dot.fieldSpells ??= []
    dot.fieldSpells.push(lesson.course)
  } else if (isFaithCourse(lesson.course)) {
    result = 'Completed ' + courseName(dot, lesson.course)
    dot.faithRanks ??= {}
    dot.faithRanks[lesson.course] = (dot.faithRanks[lesson.course] ?? 0) + 1
  } else if (isEnergyCourse(lesson.course)) {
    result = 'Completed ' + courseName(dot, lesson.course, w)
    if (lesson.course === 'energy') {
      const spent = maxEnergy(dot, w) - (dot.energy ?? maxEnergy(dot, w))
      dot.energyRank = (dot.energyRank ?? 0) + 1
      dot.energy = maxEnergy(dot, w) - spent
    } else if (lesson.course === 'sleep') dot.sleepRank = (dot.sleepRank ?? 0) + 1
    else {
      dot.infinite = true
      dot.energy = maxEnergy(dot, w)
    }
  } else {
    dot.courses ??= []
    dot.courses.push(lesson.course)
    result = 'Completed ' + courses[lesson.course]
  }
  if (dot.hp !== undefined) dot.hp += maxHealth(dot) - previousMax
  earnAP(dot, 'class')
  dot.history.push(result)
  log(w, dot.name + ' · ' + result, dot.id, 'info', {
    subjects: dotNames[dot.dotType],
    action: lesson.course === 'level' ? 'reached' : isFieldCourse(lesson.course) ? 'learned' : 'completed',
    detail: title,
  })
  release(dot)
  delete dot.training
  if (lesson.task) dot.task = lesson.task
  // Most posts can be filled by a replacement. The wing reserves its seat.
  const post = lesson.post && w.entities[lesson.post]
  if (!post) return
  const seat = openSeat(w, post, dot, lesson.seat) ?? openSeat(w, post, dot)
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
  if (!dot.assignment && !(atPost && dot.conversion) && Object.values(dot.inv).some(Boolean)) {
    const destination = delivery(w, dot)
    if (destination && !unload(w, dot, destination)) return
  }
  if (!post || !point) {
    if (dot.status.startsWith('Covering ')) dot.status = 'Unassigned'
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
  if (post.type === 'station' && dot.dotType === 'faith') dot.onDutyAt = w.tick
  dot.status = schools[post.type]
    ? 'Studying'
    : post.type === 'temple'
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
    if (dot.mission || (dot.career === 'inventor' && !dot.post)) continue
    if (dot.rest !== undefined || dot.inBattle || dot.deployed || dot.patrol || dot.returningHome || dot.gathering) continue
    if (dot.assignment) {
      if (!dot.post) {
        dot.status = 'Assignment needs a replacement post'
        continue
      }
      if (dot.assignment.arriving) {
        dot.status = 'Going to assignment center'
        useEnergy(dot)
        if (travelUnit(w, dot, dot.assignment.center)) delete dot.assignment.arriving
        continue
      }
    }
    if (!dot.seated) attend(w, dot, home, dot.post ? 0 : standby++)
    if (dot.seated && dot.post && schools[w.entities[dot.post].type]) study(w, dot, w.entities[dot.post])
  }
}
