import { expect, it } from 'vitest'
import { science } from '../src/curriculum'
import { spawn, type Entity } from '../src/model'
import { projects, scienceRate, scientistProject, teamPreview } from '../src/progression'
import { command, step } from '../src/sim'
import type { ScientistCourse } from '../src/university'
import { worldWithoutConstruction } from './fixtures'

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  f.levels = {
    copper: 1, education: 1, university: 1, industrial: 1,
    peerReview: 1, crossDiscipline: 1, independentStudy: 1, labNotes: 1,
  }
  const base = { owner: f.id, home: f.temple, x: 30, y: 0 }
  const build = () => spawn(w, { ...base, kind: 'building', type: 'hall', branch: 'industrial' })
  const hall = build()
  const seat = (index: number, courses: ScientistCourse[] = [], post: Entity = hall) =>
    spawn(w, {
      ...base, kind: 'dot', dotType: 'scientist', level: 2, post: post.id,
      seat: index, seated: true, scientistCourses: courses,
    })
  const research = (id: string, extra = {}) => command(w, 'research', { target: hall.id, id, ...extra })
  const mode = (mode: string, junior?: string) => command(w, 'teamMode', { target: hall.id, mode, junior })
  expect(research('speed')).toBe('')
  return { w, f, hall, build, seat, research, mode }
}

it('previews a split without changing work, then applies only the active course to each graduate', () => {
  const { w, f, hall, seat, mode } = setup()
  const a = seat(0, ['peerReview', 'crossDiscipline', 'independentStudy'])
  const b = seat(1, ['crossDiscipline'])
  expect(scienceRate(w)).toBeCloseTo(2.4)
  expect(teamPreview(w, hall).find((entry) => entry.dot.id === a.id)?.active).toBe('peerReview')
  const before = structuredClone(w)
  const preview = teamPreview(w, hall, 'split', 'yield')
  expect(preview.map((p) => p.project).sort()).toEqual(['speed', 'yield'])
  expect(preview.every((p) => p.active === 'crossDiscipline' && p.rate === 1.5)).toBe(true)
  expect(w).toEqual(before)
  expect(mode('split', 'yield')).toBe('')
  expect(hall.fallback).toBe('yield')
  expect(teamPreview(w, hall)).toEqual(preview)
  for (const d of [a, b]) expect(scientistProject(w, d)).toBe(preview.find((p) => p.dot.id === d.id)?.project)
  step(w, 20)
  expect(f.progress).toMatchObject({ speed: 1.5, yield: 1.5 })
  expect(mode('together')).toBe('')
  expect(projects(w, 'research', hall).find((p) => p.id === 'speed')?.rate).toBeCloseTo(2.4)
  step(w, 20)
  expect(f.progress).toMatchObject({ speed: 3.9, yield: 1.5 })
})

it('rejects unusable splits without altering the hall or disturbing its queues', () => {
  const { w, f, hall, seat, mode } = setup()
  seat(0)
  seat(1)
  expect(command(w, 'queueProject', { target: hall.id, id: 'science', tier: 1 })).toBe('')
  const before = structuredClone(hall)
  for (const junior of [undefined, 'speed', 'ice', 'copper', 'unknown']) expect(mode('split', junior)).toBeTruthy()
  expect(mode('unknown')).toBeTruthy()
  expect(command(w, 'teamMode', { target: f.temple, mode: 'split', junior: 'yield' })).toBeTruthy()
  expect(hall).toEqual(before)
  expect(f.progress.yield).toBeUndefined()
})

it('checks and pays for a new junior tier once, only when Split succeeds', () => {
  const { w, f, hall, seat, mode } = setup()
  f.age = 2
  f.levels.yield = 1
  seat(0)
  const b = seat(1)
  const stock = w.entities[f.temple].inv
  stock.Orange = 6
  expect(mode('split', 'yield')).toBeTruthy()
  expect(stock.Orange).toBe(6)
  b.level = 3
  stock.Orange = 2
  expect(mode('split', 'yield')).toMatch(/Orange/)
  expect(hall.fallback).toBeUndefined()
  expect(f.progress.yield).toBeUndefined()
  stock.Orange = 6
  teamPreview(w, hall, 'split', 'yield')
  expect(stock.Orange).toBe(6)
  expect(mode('split', 'yield')).toBe('')
  expect(stock.Orange).toBe(3)
  expect(mode('together')).toBe('')
  expect(mode('split', 'yield')).toBe('')
  expect(stock.Orange).toBe(3)
})

it('reserves the difficult project for the qualified scientist regardless of seat order', () => {
  const { w, f, seat, mode, research } = setup()
  const junior = seat(0, ['crossDiscipline'])
  junior.level = 1
  const senior = seat(1)
  expect(research('science', { slot: 'fallback' })).toBe('')
  expect(mode('split')).toBe('')
  expect(scientistProject(w, senior)).toBe('speed')
  expect(scientistProject(w, junior)).toBe('science')
  step(w, 20)
  expect(f.progress).toMatchObject({ speed: 1, science: 1.5 })
})

it.each([
  [1, 'together', 'independentStudy'],
  [2, 'together', 'peerReview'],
  [2, 'split', 'crossDiscipline'],
] as const)('auto-researches a first elective for %i scientist(s) in %s mode, then resumes Ascension', (count, mode, id) => {
  const { w, f, hall, seat } = setup()
  f.levels = { copper: 1, university: 1, education: 1, industrial: 1 }
  delete hall.project
  hall.teamMode = mode
  for (let i = 0; i < count; i++) seat(i)
  step(w, 300)
  expect(hall.project).toBe(id)
  f.progress[id] = science[id].costs[0] - count / 20
  step(w, 301)
  expect(f.levels[id]).toBe(1)
  expect(hall.project).toBe('speed')
})

it('keeps personal research and an explicit assignment ahead of the hall’s two projects', () => {
  const { w, f, hall, seat, mode, research } = setup()
  const a = seat(0, ['peerReview', 'crossDiscipline'])
  const b = seat(1, ['peerReview'])
  expect(mode('split', 'yield')).toBe('')
  expect(research('science', { actor: a.id })).toBe('')
  expect(command(w, 'setAssignment', {
    actor: b.id, center: { x: 30, y: 0 }, radius: 125,
    actions: [{ id: 'personal', kind: 'research', post: hall.id, project: 'science', tier: 1 }],
  })).toBe('')
  step(w, 60)
  expect(b.assignment?.activeActionId).toBe('personal')
  expect(a.override).toBe('science')
  expect(scienceRate(w)).toBeCloseTo(2.8)
  const previous = f.progress.science
  step(w, 20)
  expect(f.progress.science - previous).toBeCloseTo(2.8)
})

it('counts active colleagues in the same hall only, including a substitute’s own courses', () => {
  const { w, f, hall, build, seat } = setup()
  seat(0, ['independentStudy', 'peerReview'])
  const absent = seat(1, ['peerReview', 'labNotes'])
  absent.seated = false
  absent.rest = 200
  const other = build()
  other.project = 'speed'
  seat(0, ['independentStudy'], other)
  expect(scienceRate(w)).toBeCloseTo(2.7)
  f.age = 2
  f.gift = 'scholar'
  const relief = spawn(w, {
    kind: 'dot', owner: f.id, home: f.temple, x: 0, y: 0, dotType: 'scientist', level: 2,
    scientistCourses: ['labNotes'],
  })
  expect(teamPreview(w, hall).map((entry) => entry.dot.id)).toContain(relief.id)
  expect(scienceRate(w)).toBeCloseTo(3.75)
  step(w, 20)
  expect(f.progress.speed).toBeCloseTo(3.75)
  expect(relief.pendingNotes?.speed).toBeCloseTo(0.1)
  expect(absent.pendingNotes).toBeUndefined()
  expect(relief.growth?.ap.intelligence).toBe(1)
  expect(absent.growth).toBeUndefined()
})

it('multiplies the existing methods, career and growth rate without rounding away fractional progress', () => {
  const { w, f, seat } = setup()
  f.age = 2
  f.levels.science = 1
  const d = seat(0, ['independentStudy'])
  d.level = 3
  d.career = 'theorist'
  d.growth = { ap: {}, ranks: { research: 1 }, ticks: {}, recent: {}, active: 0, saved: 0, last: [] }
  const rate = (1.25 + 1) * 1.05 * 1.35
  expect(scienceRate(w)).toBeCloseTo(rate, 6)
  step(w, 20)
  expect(f.progress.speed).toBeCloseTo(rate, 6)
})

it('keeps notes per project and applies earned points once, without earning more notes from the release', () => {
  const { w, f, hall, seat, research } = setup()
  const d = seat(0, ['labNotes'])
  step(w, 20)
  expect(research('yield')).toBe('')
  step(w, 40)
  expect(d.pendingNotes).toMatchObject({ speed: 0.1, yield: 0.2 })
  expect(d.labNotes ?? 0).toBe(0)
  expect(research('speed')).toBe('')
  f.progress.speed = science.speed.costs[0] - 0.02
  step(w)
  expect(f.levels.speed).toBe(1)
  expect(d.pendingNotes?.speed).toBeUndefined()
  expect(d.labNotes).toBeCloseTo(0.102, 6)
  expect(research('yield')).toBe('')
  expect(command(w, 'projectAuto', { target: hall.id, enabled: false })).toBe('')
  step(w, 20)
  expect(f.progress.yield).toBe(2)
  expect(command(w, 'projectAuto', { target: hall.id, enabled: true })).toBe('')
  teamPreview(w, hall)
  projects(w, 'research', hall)
  expect(d.labNotes).toBeCloseTo(0.102, 6)
  step(w, 20)
  expect(f.progress.yield).toBeCloseTo(3.102, 6)
  expect(d.pendingNotes?.yield).toBeCloseTo(0.3, 6)
  expect(d.labNotes ?? 0).toBe(0)
})

it('caps notes at 30 and credits earlier work when a different hall finishes the project', () => {
  const { w, f, hall, build, seat } = setup()
  const author = seat(0, ['labNotes'])
  author.pendingNotes = { speed: 29.999 }
  f.progress.speed = science.speed.costs[0] - 0.1
  step(w)
  expect(author.pendingNotes.speed).toBe(30)
  expect(command(w, 'projectAuto', { target: hall.id, enabled: false })).toBe('')
  const other = build()
  other.project = 'speed'
  seat(0, [], other)
  step(w)
  expect(f.levels.speed).toBe(1)
  expect(author.pendingNotes?.speed).toBeUndefined()
  expect(author.labNotes).toBe(30)
})

it.each([true, false])('releases notes after all halls work, regardless of who acts first (author first = %s)', (authorFirst) => {
  const { w, f, build, seat } = setup()
  const other = build()
  other.project = 'yield'
  if (!authorFirst) seat(0)
  const author = seat(0, ['labNotes'], other)
  if (authorFirst) seat(0)
  author.pendingNotes = { speed: 5 }
  f.progress.speed = science.speed.costs[0] - 0.05
  step(w)
  expect(f.levels.speed).toBe(1)
  expect(f.progress.yield).toBe(0.05)
  expect(author.labNotes).toBe(5)
  step(w)
  expect(f.progress.yield).toBe(5.1)
  expect(author.labNotes ?? 0).toBe(0)
  expect(author.pendingNotes?.yield).toBeCloseTo(0.01, 6)
})

it('shares the final fraction in proportion to actual work and retains unused notes on a short project', () => {
  const { w, f, seat, research } = setup()
  const a = seat(0, ['labNotes', 'peerReview'])
  const b = seat(1, ['labNotes'])
  f.progress.speed = science.speed.costs[0] - 0.06
  step(w)
  // Only half a tick remained for these two researchers at 1.4 and 1 RP/s.
  expect(a.labNotes).toBeCloseTo(0.0035, 6)
  expect(b.labNotes).toBeCloseTo(0.0025, 6)
  expect(research('yield')).toBe('')
  f.progress.yield = science.yield.costs[0] - 0.004
  step(w)
  expect(f.levels.yield).toBe(1)
  expect((a.labNotes ?? 0) + (b.labNotes ?? 0)).toBeCloseTo(0.002, 6)
})
