import { expect, it } from 'vitest'
import { spawn, type World } from '../src/model'
import { step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

const reload = (w: World) => decodeSnapshot(encodeSnapshot(w)).world

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.levels = { copper: 1, university: 1 }
  const base = { owner: f.id, home: f.temple, x: 0, y: 0 }
  const hall = spawn(w, { ...base, kind: 'building', type: 'hall' })
  const school = spawn(w, { ...base, kind: 'building', type: 'university' })
  const dot = spawn(w, { ...base, kind: 'dot', dotType: 'scientist' })
  return { w, f, hall, school, dot }
}

it('copies completed shared research once before validating old University installations and queues', () => {
  const { w, f, hall, school } = setup()
  w.revision = 7
  f.age = 2
  f.gift = 'scholar'
  Object.assign(f.levels, { education: 1, industrial: 1, schoolSeats: 2, tuition: 1 })
  f.progress.tuition = 145.25
  hall.branch = 'industrial'
  hall.project = 'tuition'
  school.improvements = { seats: 1 }
  school.upgrade = 'seats'
  school.upgrading = true
  school.work = 10
  school.materials = { Fe: 8, Cu: 4, Orange: 2 }
  school.upgradeQueue = [{ key: 'tuition', tier: 1 }]
  const copy = reload(w)
  expect(copy.revision).toBe(14)
  expect(copy.entities).toEqual(w.entities)
  expect(copy.factions.p.levels).toEqual({ ...f.levels, universitySeats: 2, universityTuition: 1 })
  expect(copy.factions.p.progress).toEqual({ tuition: 145.25 })
  copy.factions.p.levels.tuition = 2
  delete copy.factions.p.progress.tuition
  delete copy.entities[hall.id].project
  expect(reload(copy)).toEqual(copy)
})

it('preserves the hall mode, class progress, previous project, earned skills and both note balances', () => {
  const { w, f, hall, school, dot } = setup()
  Object.assign(f.levels, { peerReview: 1, crossDiscipline: 1, labNotes: 1 })
  Object.assign(f.progress, { science: 90, education: 48 })
  hall.teamMode = 'split'
  hall.project = 'science'
  hall.fallback = 'education'
  dot.scientistCourses = ['peerReview', 'labNotes']
  dot.labNotes = 30
  dot.pendingNotes = { science: 2.15, education: 1.3 }
  dot.post = school.id
  dot.seat = 0
  dot.seated = true
  dot.training = { course: 'crossDiscipline', progress: 73.25, post: hall.id, seat: 1, override: 'independentStudy' }
  expect(reload(w)).toEqual(w)
  hall.branch = 'industrial'
  expect(reload(w)).toEqual(w)
  hall.branch = 'military'
  expect(() => reload(w)).toThrow(/assigned project/)
  delete hall.branch
  hall.fit = 'logistics'
  expect(() => reload(w)).toThrow(/assigned project/)
})

it('checks University eligibility on displaced scientists whose classroom or hall is gone', () => {
  const { w, f, dot } = setup()
  f.displaced = { jobs: [{ dot: dot.id, override: 'labNotes' }], homes: [], classes: [] }
  expect(reload(w)).toEqual(w)
  f.displaced.jobs[0].branch = 'military'
  expect(() => reload(w)).toThrow(/displaced project/)
})

it('releases and spends notes once across saves on both sides of project completion', () => {
  const { w, f, hall, dot } = setup()
  f.levels.labNotes = 1
  f.progress.education = 242.95
  hall.project = 'education'
  hall.projectQueue = [{ id: 'science', tier: 1 }]
  dot.post = hall.id
  dot.seat = 0
  dot.seated = true
  dot.scientistCourses = ['labNotes']
  dot.pendingNotes = { education: 3.5 }
  const before = reload(w)
  step(before)
  const banked = reload(before)
  expect(banked.entities[dot.id].labNotes).toBe(3.505)
  expect(banked.entities[dot.id].pendingNotes).toBeUndefined()
  step(banked)
  const spent = reload(banked)
  step(spent, 19)
  step(w, 21)
  expect(spent).toEqual(w)
  expect(spent.factions.p.progress.science).toBe(4.505)
  expect(spent.entities[dot.id].pendingNotes).toEqual({ science: 0.1 })
  expect(spent.entities[dot.id].labNotes).toBeUndefined()
})

it('rejects forged or malformed course, team and notes state', () => {
  const { w, f, dot, hall } = setup()
  Object.assign(f.levels, { peerReview: 1, labNotes: 1 })
  f.progress.science = 50
  f.progress.revelation = 15
  dot.scientistCourses = ['labNotes']
  const invalid = (id: string, props: object) => {
    const copy = structuredClone(w)
    Object.assign(copy.entities[id], props)
    expect(() => reload(copy)).toThrow(/Invalid save/)
  }
  for (const change of [
    { scientistCourses: ['peerReview', 'peerReview'] },
    { scientistCourses: ['crossDiscipline'] },
    { scientistCourses: ['science'] },
    { scientistCourses: ['peerReview'], labNotes: 10 },
    { training: { course: 'labNotes', progress: 2 } },
    { labNotes: -1 }, { labNotes: 31 }, { pendingNotes: { science: 31 } },
    { pendingNotes: { revelation: 1 } }, { pendingNotes: { education: 1 } },
    { dotType: 'worker' }, { teamMode: 'together' },
  ]) invalid(dot.id, change)
  invalid(hall.id, { teamMode: 'manual' })
  invalid(hall.id, { scientistCourses: ['labNotes'] })
  w.revision = 7
  expect(() => reload(w)).toThrow(/scientist courses/)
})
