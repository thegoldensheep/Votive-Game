import { expect, it } from 'vitest'
import { reserved, siteCost, siteTime, upgrades } from '../src/construction'
import { buildings } from '../src/data'
import { inspect } from '../src/inspectors'
import { spawn } from '../src/model'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

function fixture(type: string) {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.age = 2
  f.gift = 'scholar'
  f.autoSpawn = false
  command(w, 'hold')
  const base = { x: -80, y: 32, owner: f.id, home: f.temple }
  const b = spawn(w, { ...base, name: buildings[type].name, type, kind: 'building' })
  const panel = () => inspect(w, b, w.entities[f.god])
  const install = (key: string) => command(w, 'upgrade', { target: b.id, key })
  const queue = (key: string, tier: number) => command(w, 'queueUpgrade', { target: b.id, key, tier })
  const edit = (key: string, tier: number, move: number) =>
    command(w, 'editUpgradeQueue', { target: b.id, key, tier, move })
  return { w, f, b, base, panel, install, queue, edit }
}

it('keeps three waiting slots for compatible school projects and enforces exact tier order', () => {
  const { f, b, install, queue, edit, panel } = fixture('workerSchool')
  f.levels = { schoolSeats: 2, tuition: 2 }
  expect(install('seats')).toBe('')
  expect(panel()).toContain('Active · Class capacity I')
  expect(panel()).toContain('Queue Class capacity II')
  expect(panel()).toContain('Queue Faster training I')
  expect(queue('seats', 1)).toMatch(/order/)
  expect(queue('tuition', 2)).toMatch(/order/)
  expect(queue('tuition', 1)).toBe('')
  expect(queue('tuition', 2)).toBe('')
  expect(queue('seats', 2)).toBe('')
  expect(panel()).toContain('Queue · 3/3')
  expect(queue('seats', 3)).toMatch(/queued/)
  expect(edit('tuition', 1, 0)).toMatch(/order/)
  expect(edit('tuition', 2, -1)).toMatch(/order/)
  expect(edit('seats', 2, -1)).toBe('')
  expect(edit('tuition', 2, 0)).toBe('')
  expect(edit('tuition', 1, 1)).toBe('')
  expect(queue('tuition', 2)).toBe('')
  expect(b.upgradeQueue).toEqual([
    { key: 'seats', tier: 2 }, { key: 'tuition', tier: 1 }, { key: 'tuition', tier: 2 },
  ])
})

it('allows a legacy production queue to complete but no new automatic branch choices', () => {
  const { w, f, b, install, queue, edit, panel } = fixture('ironPlant')
  f.levels = { speed: 2, yield: 2, transmute: 1 }
  expect(install('speed')).toBe('')
  expect(panel()).not.toContain('Queue Processing speed II')
  expect(queue('speed', 2)).toMatch(/permanent/)
  expect(queue('yield', 1)).toBe('')
  expect(queue('yield', 2)).toMatch(/permanent/)
  w.revision = 5
  b.upgradeQueue!.push({ key: 'yield', tier: 2 }, { key: 'speed', tier: 2 })
  expect(queue('transmute', 1)).toMatch(/full/)
  expect(edit('yield', 1, 0)).toMatch(/order/)
  expect(decodeSnapshot(encodeSnapshot(w)).world.entities[b.id].upgradeQueue).toEqual(b.upgradeQueue)
})

it('promotes each successive tier with fresh material demand and preserves delivered supplies through saves', () => {
  const { w, f, b, base, install, queue, panel } = fixture('storehouse')
  f.levels.storage = 3
  b.inv.O = 20
  expect(install('storage')).toBe('')
  expect(queue('storage', 2)).toBe('')
  expect(queue('storage', 3)).toBe('')
  b.materials = { Fe: 1 }
  expect(panel()).toContain('3 more Iron ingots')
  expect(panel()).toContain('A Level II builder is required')
  expect(reserved(w, 'Fe')).toBe(3)
  const saved = decodeSnapshot(encodeSnapshot(w)).world
  const store = saved.entities[b.id]
  const builder = spawn(saved, { ...base, level: 4, kind: 'dot' })
  expect(store.materials).toEqual({ Fe: 1 })
  expect(store.upgradeQueue).toEqual(b.upgradeQueue)
  for (const tier of [1, 2, 3]) {
    expect(reserved(saved, 'Orange')).toBe(tier === 3 ? 4 : 0)
    store.materials = { ...siteCost(store) }
    store.work = siteTime(store) - 0.01
    expect(command(saved, 'assist', { actor: builder.id, target: b.id })).toBe('')
    step(saved)
    expect(store.improvements?.storage).toBe(tier)
    expect(store.inv.O).toBe(20)
    expect(store.materials).toEqual(tier === 3 ? undefined : {})
    if (tier < 3) expect(store.work).toBe(0)
    expect(() => encodeSnapshot(saved)).not.toThrow()
  }
  expect(store.upgrading).toBeUndefined()
  expect(store.upgradeQueue).toBeUndefined()
})

it.each(['workerSchool', 'university', 'militarySchool'])('gates queued tiers by the correct research for %s', (type) => {
  const { w, b, f, install, queue } = fixture(type)
  const military = type === 'militarySchool'
  const uni = type === 'university'
  f.levels[military ? 'militarySeats' : uni ? 'universitySeats' : 'schoolSeats'] = 1
  f.levels[military ? 'militaryTuition' : uni ? 'universityTuition' : 'tuition'] = 1
  expect(install('seats')).toBe('')
  expect(queue('tuition', 1)).toBe('')
  expect(queue('tuition', 2)).toMatch(/Research/)
  expect(upgrades(w, b).find((item) => item.key === 'tuition')?.tier).toBe(2)
  expect(() => encodeSnapshot(w)).not.toThrow()
})

it('allows garrison tiers and a Faith wing in one station queue', () => {
  const { w, f, install, queue, panel } = fixture('station')
  f.levels = { garrison: 2, outpost: 1 }
  expect(install('garrison')).toBe('')
  expect(queue('outpost', 1)).toBe('')
  expect(queue('garrison', 2)).toBe('')
  expect(panel()).toContain('Military Faith Outpost')
  expect(panel()).toContain('Garrison expansion II')
  expect(() => encodeSnapshot(w)).not.toThrow()
})

it('keeps mutually exclusive hall paths visible and rejects a second house upgrade', () => {
  const hall = fixture('hall')
  hall.f.levels = { industrial: 1, military: 1 }
  expect(hall.install('industrial')).toBe('')
  expect(hall.queue('military', 1)).toMatch(/specialization/)
  expect(hall.panel()).toContain('Military Science Hall')
  expect(hall.panel()).toContain('Industrial Science Hall')
  const house = fixture('house')
  house.f.levels.houses = 1
  expect(house.install('houses')).toMatch(/permanent/)
  expect(command(house.w, 'fit', { target: house.b.id, fit: 'tenement', confirm: true })).toBe('')
  expect(house.queue('houses', 2)).toBeTruthy()
  expect(house.panel()).toContain('Active · Tenement')
})

it('rejects incompatible, skipped, unresearched, or excess installations on load', () => {
  const { w, b, f, install } = fixture('ironPlant')
  f.levels = { speed: 2, yield: 1, transmute: 3 }
  expect(install('speed')).toBe('')
  for (const queue of [
    [{ key: 'storage', tier: 1 }],
    [{ key: 'speed', tier: 1 }],
    [{ key: 'transmute', tier: 2 }],
    [{ key: 'yield', tier: 1 }, { key: 'yield', tier: 2 }],
    [{ key: 'speed', tier: 2 }, ...[1, 2, 3].map((tier) => ({ key: 'transmute', tier }))],
  ]) {
    b.upgradeQueue = queue
    expect(() => encodeSnapshot(w)).toThrow(/upgrade queue/)
  }
})

it('finishes a paid local Faith School installation from an older world without offering new ones', () => {
  const { w, f, b, base } = fixture('faithSchool')
  w.revision = 3
  Object.assign(b, { upgrading: true, upgrade: 'tuition', work: 59.99, materials: { Fe: 4, Cu: 2 } })
  const saved = decodeSnapshot(encodeSnapshot(w)).world
  const school = saved.entities[b.id]
  const panel = inspect(saved, school, saved.entities[f.god])
  expect(panel).toContain('Faster training I')
  expect(panel).toContain('Ponder upgrades')
  expect(panel).not.toContain('Building upgrades')
  expect(command(saved, 'queueUpgrade', { target: b.id, key: 'tuition', tier: 2 })).toBeTruthy()
  const builder = spawn(saved, { ...base, level: 2, kind: 'dot' })
  expect(command(saved, 'assist', { actor: builder.id, target: b.id })).toBe('')
  step(saved)
  expect(school.improvements?.tuition).toBe(1)
  expect(school.upgrading).toBeUndefined()
  expect(() => encodeSnapshot(saved)).not.toThrow()
})
