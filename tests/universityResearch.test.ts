import { expect, it } from 'vitest'
import { canUpgrade } from '../src/construction'
import { science } from '../src/curriculum'
import { spawn } from '../src/model'
import { projects } from '../src/progression'
import { projectSummary } from '../src/projectPanels'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { scientistCourses } from '../src/university'
import { worldWithoutConstruction } from './fixtures'

function campus() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  f.levels = { copper: 1, university: 1, education: 1 }
  const base = { owner: 'p', home: f.temple, x: 30, y: 0 }
  const build = (type = 'hall') => spawn(w, { ...base, kind: 'building', type })
  const hall = build()
  const seat = (seat: number) => spawn(w, {
    ...base, kind: 'dot', dotType: 'scientist', post: hall.id, seat, seated: true,
  })
  return { w, f, build, hall, seat }
}

it.each([...scientistCourses, 'universitySeats', 'universityTuition'])(
  'limits %s to standard and Industrial halls for direct, queued and all-hall research', (id) => {
    const { w, f, build, hall } = campus()
    const industry = build(), routes = build(), military = build()
    industry.branch = 'industrial'
    routes.fit = 'logistics'
    military.branch = 'military'
    delete f.levels.university
    const all = () => command(w, 'research', { id, all: true })
    expect(all()).toMatch(/University charter/)
    f.levels.university = 1
    for (const target of [routes.id, military.id]) {
      expect(command(w, 'research', { target, id })).toMatch(/standard or Industrial/)
      expect(command(w, 'queueProject', { target, id, tier: 1 })).toMatch(/compatible/)
    }
    expect(command(w, 'queueProject', { id, tier: 1, all: true })).toBe('')
    expect([hall, industry, routes, military].map((h) => h.projectQueue?.length)).toEqual([1, 1, undefined, undefined])
    expect(all()).toBe('')
    expect([hall, industry, routes, military].map((h) => h.project)).toEqual([id, id, undefined, undefined])
    expect(projects(w, 'research', hall).find((p) => p.id === id)?.availableHalls).toBe(2)
    expect(() => encodeSnapshot(w)).not.toThrow()
  },
)

it.each(['military', 'logistics'])('safely handles %s specialization and retains graduate skills', (key) => {
  const { w, f, hall, seat } = campus()
  f.age = 2
  f.gift = 'scholar'
  f.levels.military = f.levels.independentStudy = 1
  seat(0).scientistCourses = ['independentStudy']
  const specialize = () => command(w, key === 'military' ? 'upgrade' : 'fit', {
    target: hall.id, key, fit: key, confirm: true,
  })
  const research = (id: string) => command(w, 'research', { target: hall.id, id })
  expect(research('peerReview')).toBe('')
  step(w)
  expect(specialize()).toMatch(/University/)
  expect(research('science')).toBe('')
  expect(specialize()).toBe('')
  expect(research('peerReview')).toMatch(/standard or Industrial/)
  expect(decodeSnapshot(encodeSnapshot(w)).world.factions.p.progress.peerReview).toBe(0.0675)
  delete hall.upgrade
  delete hall.upgrading
  delete hall.materials
  if (key === 'military') hall.branch = 'military'
  else hall.fit = 'logistics'
  step(w, 20)
  expect(f.progress.science).toBe(1.35)
  expect(() => encodeSnapshot(w)).not.toThrow()
})

it('keeps local University installations distinct from Worker improvements and gates tier II', () => {
  const { w, f, hall, seat, build } = campus()
  const student = seat(0)
  const university = build('university'), school = build('workerSchool')
  for (const [key, id] of [['seats', 'universitySeats'], ['tuition', 'universityTuition']]) {
    expect(science[id].costs).toEqual([243, 729])
    expect(command(w, 'research', { target: hall.id, id })).toBe('')
    student.level = 1
    step(w)
    expect(f.progress[id]).toBeUndefined()
    student.level = 2
    f.progress[id] = 242.95
    step(w)
    expect(f.levels[id]).toBe(1)
    expect(canUpgrade(w, university, key)).toBe('')
    expect(canUpgrade(w, school, key)).toMatch(/Research/)
    expect(command(w, 'research', { target: hall.id, id })).toMatch(/Age II/)
  }
  f.age = 2
  f.gift = 'gates'
  expect(command(w, 'research', { target: hall.id, id: 'universitySeats' })).toBe('')
  student.level = 3
  step(w)
  expect(f.progress.universitySeats).toBe(0.05)
})

it('starts the next queued Junior study without competing for the Main seat in Split mode', () => {
  const { w, f, seat, hall } = campus()
  seat(0)
  seat(1)
  hall.project = 'science'
  expect(command(w, 'teamMode', { target: hall.id, mode: 'split', junior: 'peerReview' })).toBe('')
  expect(command(w, 'queueProject', { target: hall.id, slot: 'fallback', id: 'labNotes', tier: 1 })).toBe('')
  f.progress.peerReview = 80.95
  step(w)
  expect(hall.fallback).toBe('labNotes')
  expect(projectSummary(w, hall)).not.toContain('Junior · Research blocked')
  step(w)
  expect(f.progress.labNotes).toBe(0.05)
  expect(f.progress.science).toBe(0.1)
})
