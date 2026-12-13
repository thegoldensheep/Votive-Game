import { expect, it } from 'vitest'
import { command, step } from '../src/sim'
import { spawn } from '../src/model'
import { canConsecrate, spellTerms } from '../src/divine'
import { spellbook } from '../src/divineUI'
import { manaCap, prayerDiscounts, schoolReduction } from '../src/faith'
import { canUpgrade } from '../src/construction'
import { slots } from '../src/education'
import { travelUnit, walkingSeconds } from '../src/gates'
import { manaFlow, ponderRate, projects } from '../src/progression'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  const home = w.entities[f.temple]
  const base = { x: 0, y: 0, owner: 'p', home: home.id }
  const pray = (seat: number) => spawn(w, {
    ...base, kind: 'dot', dotType: 'faith', post: home.id, seated: true, seat,
  })
  const build = (type: string) => spawn(w, { ...base, kind: 'building', type })
  const project = (id: string) => projects(w, 'ponder').find((p) => p.id === id)!
  return { w, f, home, pray, build, project }
}

it('keeps the new Temple curriculum separate from industrial research and enforces its prerequisites', () => {
  const { w, f, pray, build, project } = setup()
  const d = pray(0)
  const school = build('faithSchool')
  const hall = build('hall')
  hall.branch = 'industrial'
  f.levels.schoolSeats = f.levels.tuition = 2
  for (const key of ['seats', 'tuition']) {
    const university = build('university')
    expect(canUpgrade(w, university, key)).toMatch(/Research/)
    f.levels[key === 'seats' ? 'universitySeats' : 'universityTuition'] = 1
    expect(canUpgrade(w, school, key)).toBeTruthy()
    expect(canUpgrade(w, university, key)).toBe('')
    expect(canUpgrade(w, build('workerSchool'), key)).toBe('')
  }
  expect(project('reservoir').blocked).toBe('')
  for (const id of ['devotion', 'instruction', 'sacredHalls', 'faithSleep']) {
    expect(command(w, 'research', { target: hall.id, id })).toBeTruthy()
    expect(project(id).blocked).toMatch(/Revelation/)
  }
  f.levels.revelation = 1
  expect(project('devotion')).toMatchObject({ cost: 162, blocked: '' })
  f.levels.devotion = 1
  expect(project('devotion')).toMatchObject({ cost: 405, level: 2 })
  expect(project('devotion').blocked).toMatch(/level II/)
  d.level = 2
  f.levels.devotion = 2
  f.levels.faithEnergy = 1
  expect(project('devotion').blocked).toMatch(/Age II/)
  expect(project('faithEnergy').blocked).toMatch(/Age II/)
  f.age = 2
  d.level = 3
  expect(project('devotion')).toMatchObject({ cost: 972, blocked: '' })
  expect(project('faithInfinite').blocked).toMatch(/Reserves II/)
  f.levels.faithSleep = f.levels.faithEnergy = 2
  expect(project('faithInfinite')).toMatchObject({ cost: 1944, blocked: '' })
})

it.each(['rest', 'class'])('counts one understudy during %s for prayer, teaching, price and consecration', (absence) => {
  const { w, f, home, pray, build } = setup()
  f.age = 2
  f.gift = 'scholar'
  Object.assign(f.levels, { revelation: 1, reservoir: 2, intercession: 3 })
  pray(0)
  const absent = pray(1)
  if (absence === 'rest') Object.assign(absent, { seated: false, rest: 100, energy: 0 })
  else expect(command(w, 'assign', { actor: absent.id, target: build('faithSchool').id })).toBe('')
  const cover = spawn(w, {
    x: 0, y: 0, kind: 'dot', owner: 'p', home: home.id, dotType: 'faith', level: 3,
    career: 'revelation', faithRanks: { intercession: 3 },
  })
  expect(command(w, 'queueProject', { target: f.temple, id: 'reservoir', tier: 3 })).toBe('')
  step(w)
  expect(f.ponder).toBe('reservoir')
  expect(cover.energy).toBe(5999)
  expect(manaFlow(w).generated).toBe(2)
  expect(spellTerms(w, 'revelation').mana).toBe(12)
  expect(spellbook(w)).toContain('12 mana')
  const point = { x: 40, y: 30 }
  expect(canConsecrate(w, point)).toBe(true)
  expect(canConsecrate(w, { x: 301, y: 0 })).toBe(false)
  const before = f.charge
  expect(command(w, 'cast', { id: 'revelation', ...point })).toBe('')
  expect(f.charge).toBe(before - 12)
  expect(f.consecration).toEqual(point)
  Object.assign(cover, { rest: 5, energy: 0 })
  expect(canConsecrate(w, point)).toBe(false)
  expect(spellTerms(w, 'revelation').mana).toBe(20)
})

it('expands mana through real pondering, preserves the balance and clamps prayer and ice at each cap', () => {
  const { w, f, home, pray, project } = setup()
  f.age = 2
  f.gift = 'scholar'
  const priest = pray(0)
  priest.level = 3
  for (const cap of [125, 150, 200]) {
    f.charge = 50
    expect(command(w, 'ponder', { id: 'reservoir' })).toBe('')
    f.progress.reservoir = project('reservoir').cost - 0.1
    step(w)
    expect(f.charge).toBe(50.1)
    expect(manaCap(f)).toBe(cap)
    f.charge = cap - 0.05
    step(w)
    expect(f.charge).toBe(cap)
    home.inv.Ice = 1
    expect(command(w, 'ice')).toMatch(/full/)
    f.charge -= 10
    expect(command(w, 'ice')).toBe('')
    expect(f.charge).toBe(cap)
    expect(decodeSnapshot(encodeSnapshot(w)).world.factions.p.charge).toBe(cap)
    f.charge++
    expect(() => encodeSnapshot(w)).toThrow(/mana/)
  }
})

it('stacks worshipper output but takes only the best active spell bonuses at cast time', () => {
  const { w, f, pray } = setup()
  const a = pray(0), b = pray(1)
  a.faithRanks = { devotion: 1, contemplation: 2, intercession: 1, rhythm: 2 }
  b.faithRanks = { devotion: 2, contemplation: 2, intercession: 2, rhythm: 1 }
  f.levels.revelation = 1
  f.ponder = 'seats'
  f.charge = 0
  expect(manaFlow(w).generated).toBe(3.5)
  expect(ponderRate(w)).toBe(4)
  step(w, 20)
  expect(f.charge).toBe(3.5)
  expect(f.progress.seats).toBe(4)
  expect(prayerDiscounts(w)).toEqual({ mana: 20, cooldown: 20 })
  f.charge = 16
  expect(command(w, 'cast', { id: 'revelation', x: 0, y: 0 })).toBe('')
  expect(f.charge).toBe(0)
  a.seated = b.seated = false
  expect(spellTerms(w, 'revelation')).toEqual({ mana: 20, cooldown: 45 })
  expect(f.cooldowns?.revelation).toBe(w.tick + 36 * 20)
  a.seated = true
  expect(spellTerms(w, 'fleetfoot').mana).toBe(23)
})

it('applies Pilgrim’s Grace to actual movement and travel estimates', () => {
  const { w, pray } = setup()
  const d = pray(0)
  d.faithRanks = { grace: 3 }
  const point = { x: 88, y: 0 }
  expect(walkingSeconds(w, d, point)).toBe(1)
  travelUnit(w, d, point)
  expect(d.x).toBeCloseTo(4.4)
})

it('migrates legacy faith study and school improvements without losing progress or stacking upgrades', () => {
  const { w, pray, build } = setup()
  w.revision = 1
  const chapel = build('faithSchool')
  chapel.improvements = { tuition: 1, seats: 2 }
  const d = pray(0)
  d.post = build('workerSchool').id
  d.training = { course: 'sleep', progress: 912, post: d.home, seat: 0 }
  d.energyRank = 1
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  expect(copy.revision).toBe(14)
  expect(copy.entities[d.id].post).toBeUndefined()
  expect(copy.entities[d.id].energyRank).toBe(1)
  expect(copy.entities[d.id].training).toEqual(d.training)
  expect(command(copy, 'assign', { actor: d.id, target: chapel.id, course: 'sleep' })).toBe('')
  expect(copy.entities[d.id].training?.progress).toBe(912)
  Object.assign(copy.factions.p.levels, { instruction: 1, sacredHalls: 1 })
  expect(slots(copy, copy.entities[chapel.id])).toBe(4)
  expect(schoolReduction(copy, copy.entities[chapel.id])).toBe(30)
  copy.factions.p.levels.instruction = 2
  expect(schoolReduction(copy, copy.entities[chapel.id])).toBe(40)
  expect(decodeSnapshot(encodeSnapshot(copy)).world).toEqual(copy)
})

it('validates personal ranks and fractional classroom progress on save and resume', () => {
  const { w, f, pray, build } = setup()
  const d = pray(0)
  const school = build('faithSchool')
  Object.assign(f.levels, { revelation: 1, instruction: 1, devotion: 2 })
  d.faithRanks = { devotion: 1 }
  expect(command(w, 'assign', { actor: d.id, target: school.id, course: 'devotion' })).toBe('')
  d.seated = true
  // Legacy Sacred Instruction I gave a 15% reduction. Save just past 75% of Devotion II.
  d.training!.progress = 1531 * (1200 / 85)
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  expect(copy).toEqual(w)
  step(copy, 1.5 * 20 - 1)
  expect(copy.entities[d.id].training?.course).toBe('devotion')
  step(copy)
  expect(copy.entities[d.id].faithRanks?.devotion).toBe(2)
  d.faithRanks = { contemplation: 1 }
  expect(() => encodeSnapshot(w)).toThrow(/faith training/)
})
