import { expect, it } from 'vitest'
import { spawn, type Entity } from '../src/model'
import { command, step } from '../src/sim'
import { canAttend, courseIssue, slots, trainingSeconds, trainingTicks } from '../src/education'
import { faithCourses } from '../src/faith'
import { worldWithoutConstruction } from './fixtures'

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  f.levels.revelation = 1
  const base = { owner: 'p', home: f.temple, x: 0, y: 0 }
  const school = spawn(w, { ...base, kind: 'building', type: 'faithSchool' })
  const workerSchool = spawn(w, { ...base, kind: 'building', type: 'workerSchool' })
  const worshipper = (seat?: number) => spawn(w, {
    ...base, kind: 'dot', dotType: 'faith',
    ...(seat !== undefined && { post: f.temple, seat, seated: true }),
  })
  const enroll = (dot: Entity, course: string, target = school) =>
    command(w, 'assign', { actor: dot.id, target: target.id, course })
  return { w, f, school, workerSchool, worshipper, enroll }
}

it.each(faithCourses)('requires a separate Temple unlock and individual lesson per %s tier', (course) => {
  const { w, f, school, workerSchool, worshipper, enroll } = setup()
  const d = worshipper(0), peer = worshipper(1)
  const worker = spawn(w, { kind: 'dot', owner: 'p', dotType: 'worker', home: f.temple, x: 0, y: 0 })
  expect(canAttend(d, workerSchool)).toBe(false)
  for (let tier = 1; tier <= 3; tier++) {
    if (tier === 3) {
      expect(enroll(d, course)).toMatch(/Age II/)
      f.age = 2
      f.gift = 'alchemy'
    }
    expect(enroll(d, course)).toMatch(/Ponder/)
    f.levels[course] = tier
    expect(enroll(worker, course, workerSchool)).toBeTruthy()
    expect(enroll(worker, course)).toBeTruthy()
    expect(enroll(d, course, workerSchool)).toBeTruthy()
    expect(enroll(d, course)).toBe('')
    expect(trainingSeconds(d, school, course, w)).toBe(7.5)
    d.seated = true
    step(w, 7.5 * 20 - 1)
    expect(d.training?.course).toBe(course)
    step(w)
    expect(d.faithRanks?.[course]).toBe(tier)
    expect(d.post).toBe(f.temple)
    expect(peer.faithRanks).toBeUndefined()
  }
  expect(enroll(d, course)).toMatch(/Maximum tier/)
})

it.each([1, 2, 3])('applies tier %i school blessings globally with exact graduation ticks', (tier) => {
  const { w, f, school, workerSchool, worshipper, enroll } = setup()
  f.age = 2
  f.gift = 'scholar'
  Object.assign(f.levels, { sacredHalls: tier, instruction: tier, devotion: 1 })
  const future = spawn(w, { kind: 'building', type: 'faithSchool', owner: 'p', x: 90, y: 0 })
  expect(slots(w, workerSchool)).toBe(2)
  const d = worshipper()
  const duration = [6, 4.5, 3][tier - 1]
  for (const b of [school, future]) {
    expect(slots(w, b)).toBe([3, 5, 7][tier - 1])
    expect(trainingSeconds(d, b, 'devotion', w)).toBe(duration)
    expect(trainingSeconds(d, b, 'level', w)).toBe(2 * duration)
  }
  expect(enroll(d, 'devotion')).toBe('')
  d.seated = true
  step(w, duration * 20 - 1)
  expect(d.training?.course).toBe('devotion')
  step(w)
  expect(d.faithRanks?.devotion).toBe(1)
})

it('preserves study progress when resuming after a school speed blessing', () => {
  const { w, f, worshipper, enroll } = setup()
  const d = worshipper()
  f.levels.devotion = 1
  expect(enroll(d, 'devotion')).toBe('')
  d.seated = true
  step(w, 3.75 * 20)
  expect(command(w, 'release', { actor: d.id })).toBe('')
  f.levels.instruction = 1
  expect(enroll(d, 'devotion')).toBe('')
  d.seated = true
  step(w, 3 * 20 - 1)
  expect(d.training?.course).toBe('devotion')
  step(w)
  expect(d.faithRanks?.devotion).toBe(1)
})

it('keeps earned energy upgrades and requires the next teaching for faith students, including bumps', () => {
  const { w, f, school, workerSchool, worshipper } = setup()
  f.age = 2
  f.gift = 'gates'
  const d = Object.assign(worshipper(), { level: 4, energyRank: 1, sleepRank: 2 })
  const bump = () => command(w, 'schoolQueue', { actor: d.id, enabled: true })
  workerSchool.autoAssign = true
  f.levels.faithEnergy = 1
  expect(bump()).toBeTruthy()
  f.levels.faithEnergy = 2
  expect(bump()).toBe('')
  step(w)
  expect(d.training).toBeUndefined()
  school.autoAssign = true
  step(w)
  expect(d.post).toBe(school.id)
  expect(d.training?.course).toBe('energy')
  d.seated = true
  d.training!.progress = trainingTicks(d, 'energy') - 12
  step(w)
  expect(d.energyRank).toBe(2)
  const choose = () => command(w, 'career', { actor:d.id, path:'endurance', confirm:true })
  expect(choose()).toMatch(/Ponder/)
  f.levels.faithInfinite = 1
  step(w)
  expect(d.training).toBeUndefined()
  expect(d.restPath).toBeUndefined()
  expect(choose()).toBe('')
  expect(d.restPath).toBe('endurance')
})

it('protects the last worshipper while prioritizing essential levels, lower tiers and Devotion', () => {
  const { w, f, school, worshipper } = setup()
  school.autoAssign = true
  Object.assign(f.levels, { devotion: 2, contemplation: 2, faithEnergy: 1 })
  const priest = worshipper(0)
  step(w)
  expect(priest.training?.course).toBe('level')
  const novice = worshipper(1)
  step(w)
  expect(novice.post).toBe(f.temple)
  priest.seated = true
  priest.training!.progress = trainingTicks(priest) - 12
  step(w)
  priest.seated = true
  priest.faithRanks = { devotion: 1 }
  step(w)
  expect(novice.training?.course).toBe('devotion')
  expect(priest.post).toBe(f.temple)
  novice.seated = true
  novice.training!.progress = trainingTicks(novice, 'devotion') - 12
  step(w)
  novice.seated = true
  step(w)
  expect(novice.training?.course ?? priest.training?.course).toBe('contemplation')
})
