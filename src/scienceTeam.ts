import { scienceBonus, understudies } from './careers'
import { scienceRates } from './data'
import { bonus } from './growth'
import { live, type Entity, type World } from './model'
import { isHall, researchChoices } from './projectQueue'
import { notesCap, notesPercent, researchBoost, type ScientistCourse } from './university'

type Mode = Entity['teamMode']
export type Researcher = { dot: Entity; project: string; rate: number; active?: ScientistCourse }

function baseRate(w: World, dot: Entity, project: string) {
  const f = w.factions.p
  return (scienceRates[f.levels.science ?? 0] + scienceBonus(dot, project, f)) * bonus(dot, 'research')
}

export function resolveTeam(
  w: World, hall: Entity, staff: Entity[], mode = hall.teamMode, junior = hall.fallback, temporary = true,
): Researcher[] {
  const team = staff.slice().sort((a, b) => (a.seat ?? 0) - (b.seat ?? 0))
  const options = team.map((dot) => researchChoices(w, dot, hall, dot.level, temporary, junior))
  const projects = options.map((ids) => ids[0] ?? '')
  if (mode === 'split' && hall.project && junior && hall.project !== junior && team.length === 2) {
    for (const lead of [0, 1]) {
      if (!options[lead].includes(hall.project) || !options[1 - lead].includes(junior)) continue
      projects[lead] = hall.project
      projects[1 - lead] = junior
      break
    }
  }
  return team.map((dot, i) => {
    const project = projects[i]
    if (!project) return { dot, project, rate: 0 }
    const other = projects[1 - i]
    const course = !other ? 'independentStudy' : project === other ? 'peerReview' : 'crossDiscipline'
    const active = dot.scientistCourses?.includes(course) ? course : undefined
    const rate = baseRate(w, dot, project) * (100 + (active ? researchBoost[active] : 0)) / 100
    return { dot, project, rate, active }
  })
}

export function teamPreview(w: World, hall: Entity, mode: Mode = hall.teamMode, junior = hall.fallback, temporary = true) {
  if (!isHall(hall)) return []
  const own = live(w, 'p')
  const staff = own.concat(understudies(w, own)).filter((d) =>
    d.kind === 'dot' && d.dotType === 'scientist' && d.seated && !d.mission && d.post === hall.id)
  return resolveTeam(w, hall, staff, mode, junior, temporary)
}

export function canSplit(w: World, hall: Entity, junior = hall.fallback) {
  if (!hall.project || !junior || hall.project === junior) return false
  const members = teamPreview(w, hall, 'split', junior, false)
  return members.some((m) => m.project === hall.project) && members.some((m) => m.project === junior)
}

// Admissions also asks about a hypothetical graduate or higher skill level.
// Temporary work must not conceal the project a scientist needs to train for.
export function assignedScience(w: World, dot: Entity, skill = dot.level, temporary = false) {
  const hall = dot.post && w.entities[dot.post]
  if (!hall || !isHall(hall)) return ''
  if (hall.teamMode === 'split' && dot.seated && skill === dot.level && w.entities[dot.id] === dot)
    return teamPreview(w, hall, 'split', hall.fallback, temporary).find((member) => member.dot.id === dot.id)?.project ?? ''
  return researchChoices(w, dot, hall, skill, temporary)[0] ?? ''
}

export function scientistProject(w: World, dot: Entity, skill = dot.level, temporary = true) {
  return assignedScience(w, dot, skill, temporary)
}

export function scientistRate(w: World, dot: Entity, id: string) {
  const hall = dot.post && w.entities[dot.post]
  if (hall && dot.scientistCourses?.length) {
    const member = teamPreview(w, hall).find((m) => m.dot.id === dot.id && m.project === id)
    if (member) return member.rate
  }
  return baseRate(w, dot, id)
}

// Quarter-point base rates, 5% growth, 5%-step team boosts, 20 ticks/s,
// then 10% notes. Round at that resolution to keep exact completion ticks.
const points = (n: number) => Math.round(n * 320000) / 320000

export function researchProgress(w: World, id: string, cost: number, members: Researcher[], rate: number) {
  let progress = w.factions.p.progress[id] ?? 0
  // Use a graduate's reserve only when they actually work on an eligible
  // project. Keep unused credit if other researchers already finished it.
  for (const { dot } of members) {
    const actor = w.entities[dot.id]
    if (!actor.labNotes) continue
    const used = Math.min(actor.labNotes, cost - progress)
    progress = points(progress + used)
    actor.labNotes = points(actor.labNotes - used)
    if (!actor.labNotes) delete actor.labNotes
  }
  const earned = Math.min(cost - progress, rate / 20)
  for (const { dot, rate: personal } of members) {
    if (!dot.scientistCourses?.includes('labNotes') || earned <= 0) continue
    const actor = w.entities[dot.id]
    const notes = actor.pendingNotes ??= {}
    notes[id] = Math.min(notesCap, points((notes[id] ?? 0) + earned * personal / rate * notesPercent / 100))
    if (!notes[id]) delete notes[id]
  }
  return points(progress + earned)
}

export function finishNotes(dot: Entity, id: string) {
  const credit = dot.pendingNotes?.[id]
  if (credit === undefined) return
  dot.labNotes = Math.min(notesCap, points((dot.labNotes ?? 0) + credit))
  delete dot.pendingNotes![id]
  if (!Object.keys(dot.pendingNotes!).length) delete dot.pendingNotes
}
