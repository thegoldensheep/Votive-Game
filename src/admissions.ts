import { understudies } from './careers'
import type { DotType, Entity, World } from './model'
import { numerals, schools } from './data'
import { faith, science } from './curriculum'
import { activePrayer } from './faith'
import { upgradedCopper } from './ascension'
import { activeSite, ready, siteLevel } from './construction'
import { walkingSeconds } from './gates'
import { isMilitaryCourse, stationOf } from './military'
import { laneFor, projectBlocker } from './projectQueue'
import { isScientistCourse, scientistCourses, type ScientistCourse } from './university'
import {
  canEnroll, courseIssue, courses, faithLessonOrder, isEnergyCourse, nextCourse, nextEnergyCourse, nextFaithLesson,
  needsQualifyingCourses, nextFieldLesson, queueRole, slots, staff,
} from './education'
import { unavailable } from './energy'
import type { scientistProject } from './progression'

type Project = typeof scientistProject
type Need = { priority: number; reason: string; gap?: number; elective?: string }

// Prefer actual collaboration over the hall setting. Between projects, use
// the team's chosen mode to anticipate the work the student will return to.
function scientistElective(w: World, dot: Entity, team: Entity[], project: Project): Need | undefined {
  const available = scientistCourses.filter((id) => !courseIssue(w.factions.p, dot, id))
  if (!available.length) return
  let match: ScientistCourse | undefined
  if (dot.post) {
    const peer = team.find((d) => d !== dot && d.post === dot.post && d.seated && !unavailable(d))
    const mine = project(w, dot, dot.level, true)
    const other = peer && project(w, peer, peer.level, true)
    if (!peer || (mine && !other)) match = 'independentStudy'
    else if (mine && other) match = mine === other ? 'peerReview' : 'crossDiscipline'
    else match = w.entities[dot.post].teamMode === 'split' ? 'crossDiscipline' : 'peerReview'
  }
  const elective = match && available.includes(match) ? match :
    available.includes('labNotes') ? 'labNotes' : available[0]
  return {
    priority: 3, gap: elective === match ? 0 : elective === 'labNotes' ? 1 : 2,
    elective, reason: 'Learn ' + courses[elective],
  }
}

function promotion(dot: Entity, id: string, level: number, junior: boolean): Need {
  return {
    priority: junior ? 1 : 0,
    gap: level - dot.level,
    reason: 'Level ' + numerals[level - 1] + ' needed for ' + science[id].name,
  }
}

// Schools run just before project queues. Protect ready manual orders and
// prioritize the promotion needed to start a blocked one over an elective.
function queuedWork(w: World, dot: Entity, hall: Entity, team: Entity[]) {
  if (hall.autoPaused || !(dot.projectQueue || hall.projectQueue || hall.juniorQueue)) return
  let needed: Need | undefined
  for (const lane of [laneFor(w, hall, dot), laneFor(w, hall), laneFor(w, hall, undefined, true)]) {
    const head = lane.queue[0]
    if (lane.active || !head) continue
    if (!projectBlocker(w, lane, head, [dot])) return 'ready'
    const level = science[head.id].levels[head.tier - 1]
    if (!needed && dot.level < level && projectBlocker(w, lane, head, team, false))
      needed = promotion(dot, head.id, level, lane.junior)
  }
  return needed
}

// Recalculate after each admission. A student already training to cover a
// shortage counts towards that need, but cannot keep a project running now.
function assess(w: World, own: Entity[], role: DotType, project: Project) {
  const f = w.factions.p
  const team = own.filter((d) => d.kind === 'dot' && d.dotType === role && !unavailable(d))
  // A worker committed to a circle cannot cover a general vacancy while a
  // different worker studies.
  const workers = role === 'worker' ? team.filter((d) => !d.post && !d.assignment) : []
  const praying = role === 'faith' ? activePrayer(w, own) : []
  const temple = w.entities[f.temple]
  const lesson = role === 'faith' && !temple.autoPaused && !f.ponder ? temple.projectQueue?.[0] : undefined
  const contributors = new Map<string, number>()
  const incoming = new Set<string>()
  if (role === 'scientist') {
    for (const d of team) {
      const id = d.seated && project(w, d, d.level, true)
      if (id) contributors.set(id, (contributors.get(id) ?? 0) + 1)
      if (d.training?.post && d.post && schools[w.entities[d.post].type]) {
        const graduate = { ...d, post: d.training.post, override: d.training.override }
        incoming.add(project(w, graduate, d.level + Number(d.training.course === 'level')))
      }
    }
  }
  let best = 0
  for (const d of team) {
    if (role === 'worker' && d.assignment) continue
    if (role === 'faith' && stationOf(w, d)) continue
    const studying = d.post && schools[w.entities[d.post].type]
    if (role !== 'worker' && (!d.post || (studying && !d.training?.post))) continue
    const level = studying && d.training?.course === 'level' ? d.level + 1 : d.level
    best = Math.max(best, level)
  }
  const sites = role === 'worker' ? own.filter(activeSite) : []
  const blocked = sites
    .filter((b) => siteLevel(b) > best)
    .sort((a, b) => Number(ready(b)) - Number(ready(a)) || siteLevel(a) - siteLevel(b))[0]
  const awakening = f.age === 1 && best < 2
  const needsUpgrade = role === 'worker' && awakening && !own.some(upgradedCopper)

  return (dot: Entity, course: string): Need | undefined => {
    if (dot.training || dot.task?.manual || dot.task?.quantity) return
    const station = stationOf(w, dot)
    if (station) {
      // The first field lesson can intercept a recruit en route. For later
      // classes wait for the return to duty and stagger the pair's absences.
      const first = !dot.fieldSpells?.length
      if (!first) {
        if (!dot.seated || w.tick < (dot.onDutyAt ?? 0) + 15 * 20) return
        if (team.some((d) => d !== dot && stationOf(w, d) === station && d.training?.post)) return
      }
      return {
        priority: first ? -1 : 8,
        gap: dot.fieldSpells?.length ?? 0,
        reason: course === 'level' ? 'Prepare for a field spell' : 'Learn ' + courses[course] + ' for the outpost',
      }
    }
    if (dot.post && !dot.seated) return
    const energy = isEnergyCourse(course)
    let idle = !dot.post && !dot.task
    if (role === 'worker') {
      // Keep the only qualified builder available for existing work.
      const soleBuilder = sites.some((b) => {
        const level = siteLevel(b)
        return level <= dot.level && !workers.some((d) => d !== dot && d.level >= level)
      })
      if (soleBuilder) return
      if (blocked && dot.level === best && course === 'level')
        return { priority: 0, reason: 'Builder needed for ' + blocked.name }
      if (needsUpgrade && !energy) return { priority: 2, reason: 'Prepare for the Copper Processor upgrade' }
      if (workers.length <= 1) return
    }
    if (role === 'scientist' && dot.post) {
      const hall = w.entities[dot.post]
      const current = project(w, dot, dot.level, true)
      if (current && (current === dot.override || contributors.get(current) === 1)) return
      const queued = queuedWork(w, dot, hall, team)
      if (queued === 'ready') return
      if (queued && course === 'level') return queued
      // At full skill the same project resolver reveals an assignment
      // concealed by a junior fallback or by the scientist's level.
      const target = project(w, dot, 4)
      idle = !current
      if (course === 'level' && target && current !== target && !contributors.has(target) && !incoming.has(target)) {
        const level = science[target].levels[f.levels[target] ?? 0]
        return promotion(dot, target, level, hall.fallback === target && hall.project !== target)
      }
      if (course === 'level' && awakening)
        return { priority: 2, reason: 'Prepare a level II scientist for Ascension' }
    }
    if (role === 'scientist' && !energy) {
      const elective = scientistElective(w, dot, team, project)
      if (elective) return elective
      return { priority: 4, gap: idle ? 0 : 1, reason: 'Advance to level ' + numerals[dot.level] }
    }
    if (role === 'faith' && dot.post === f.temple) {
      const last = praying.length <= 1
      if (last && f.charge < 25) return
      // Admissions run before project queues. Protect a ready leader or promote
      // the best candidate when leadership is the only missing requirement.
      let needed = f.ponder ? faith[f.ponder].levels[f.levels[f.ponder] ?? 0] : 0
      if (lesson && lesson.tier === (f.levels[lesson.id] ?? 0) + 1) {
        const level = faith[lesson.id].levels[lesson.tier - 1]
        if (!projectBlocker(w, laneFor(w, temple), lesson, [{ ...dot, level }])) needed = level
      }
      if (needed && dot.level >= needed && !praying.some((d) => d !== dot && d.level >= needed)) return
      if (course === 'level' && needed > best && dot.level === best && !praying.some((d) => d.level >= needed))
        return { priority: 0, reason: 'Level ' + numerals[needed - 1] + ' needed to lead prayer' }
      if (course === 'level' && awakening && !f.levels.rite)
        return { priority: 2, reason: 'Prepare for the Rite of Awakening' }
      if (last) return
    }
    if (role === 'military') {
      if (dot.post && !team.some((d) => d !== dot && d.post === dot.post && d.seated)) return
      if (course === 'level') return { priority: 0, reason: 'Advance to military level ' + numerals[dot.level] }
      if (isMilitaryCourse(course)) return {
        priority: needsQualifyingCourses(dot) ? 1 : 2,
        gap: dot.militaryRanks?.[course] ?? 0,
        reason: 'Learn ' + courses[course],
      }
    }
    // After essential levels, teach the lowest unlocked faith class before
    // investing in another optional profession level.
    if (role === 'faith') {
      const elective = course === 'level' ? nextFaithLesson(f, dot) : course
      if (elective) return {
        priority: 3,
        gap: faithLessonOrder(dot, elective),
        reason: 'Learn ' + courses[elective].split(' · ')[0],
        elective,
      }
    }
    if (course !== 'level') {
      const tier = energy ? 1 + Math.min(dot.energyRank ?? 0, dot.sleepRank ?? 0) : 0
      return { priority: 5 + tier, reason: 'Learn ' + courses[course].split(' · ')[0] }
    }
    return idle
      ? { priority: role === 'faith' ? 4 : 3, reason: 'Available for role training' }
      : { priority: 4, reason: 'Advance to level ' + numerals[dot.level] }
  }
}

function choose(w: World, own: Entity[], school: Entity, project: Project, spare: boolean) {
  const role = schools[school.type]
  const queue = w.factions.p.schoolQueue ?? []
  for (const id of queue) {
    const dot = w.entities[id]
    if (!dot || !canEnroll(dot)) continue
    let course = nextCourse(w, dot)
    if (course && isScientistCourse(course) && !dot.training)
      course = scientistElective(w, dot, own, project)?.elective ?? course
    if (course && queueRole(dot, course) === role)
      return { dot, course, reason: 'Bumped in school queue' }
  }
  const needs = new Map<DotType, ReturnType<typeof assess>>()
  const covering = understudies(w, own)
  const candidates = []
  for (const dot of own) {
    if (dot.kind !== 'dot' || dot.training || !canEnroll(dot)) continue
    if (covering.some((relief) => relief.id === dot.id)) continue
    if (spare && (dot.dotType === 'faith' || queue.includes(dot.id))) continue
    if (!spare && dot.dotType !== role) continue
    const course = spare ? nextEnergyCourse(w.factions.p, dot) :
      stationOf(w, dot) ? nextFieldLesson(w, dot) : nextCourse(w, dot)
    if (!course || (!spare && role !== 'faith' && isEnergyCourse(course))) continue
    let need = needs.get(dot.dotType)
    if (!need) {
      need = assess(w, own, dot.dotType, project)
      needs.set(dot.dotType, need)
    }
    const priority = need(dot, course)
    if (!priority) continue
    const travel = walkingSeconds(w, dot, school)
    candidates.push({ dot, course: priority.elective ?? course, travel, ...priority })
  }
  return candidates.sort((a, b) =>
    a.priority - b.priority || (a.gap ?? a.dot.level) - (b.gap ?? b.dot.level) || a.travel - b.travel,
  )[0]
}

export function tickSchools(w: World, own: Entity[], project: Project) {
  const automatic = own.filter((b) => b.autoAssign && b.built && schools[b.type])
  function fill(school: Entity, spare: boolean) {
    const occupied = own.filter((dot) => dot.post === school.id).length
    const capacity = slots(w, school)
    for (let n = occupied; n < capacity; n++) {
      const choice = choose(w, own, school, project, spare)
      if (!choice) break
      const { dot, course, reason } = choice
      if (staff(w, w.factions.p, 'assign', { actor: dot.id, target: school.id, course })) break
      dot.training!.reason = reason
    }
  }
  // Offer every role its usual classes first, independent of construction order.
  for (const school of automatic) fill(school, false)
  for (const school of automatic) if (school.type === 'workerSchool') fill(school, true)
}
