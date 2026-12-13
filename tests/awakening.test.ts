import { expect, it } from 'vitest'
import { buildings } from '../src/data'
import { science } from '../src/curriculum'
import { canUpgrade, finishUpgrade, siteCost, siteLevel, siteTime, upgrades } from '../src/construction'
import { buildIssue } from '../src/economy'
import { slots, trainingSeconds } from '../src/education'
import { dedication, storehouse } from '../src/industryPanels'
import { spawn } from '../src/model'
import { room, storageCapacity } from '../src/production'
import { projects } from '../src/progression'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

function awakening() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.age = 2
  f.gift = 'scholar'
  f.autoSpawn = false
  f.levels = { military: 1, station: 1, industrial: 1, science: 3 }
  command(w, 'hold')
  const base = { x: -80, y: 32, owner: f.id, home: f.temple }
  const make = (type: string) => spawn(w, { ...base, type, kind: 'building', name: buildings[type].name })
  const hall = make('hall')
  hall.branch = 'military'
  const research = (id: string) => command(w, 'research', { target: hall.id, id })
  return { w, f, base, hall, make, research }
}

it('reaches Doctrine IV in 15–25 game minutes at a developed military hall', () => {
  const { w, f, base, hall, research } = awakening()
  expect(buildIssue(w, 'militarySchool')).toMatch(/Research Military School/)
  hall.branch = 'industrial'
  expect(research('militarySchool')).toContain('Military Science Hall')
  hall.branch = 'military'
  expect(research('doctrine')).toContain('Military School')
  for (const seat of [0, 1]) {
    spawn(w, {
      ...base, kind: 'dot', dotType: 'scientist', level: 4, post: hall.id, seat, seated: true,
      energyRank: 2, sleepRank: 2, infinite: true,
    })
  }
  for (const id of ['militarySchool', 'doctrine', 'doctrine', 'doctrine']) {
    const rank = f.levels[id] ?? 0
    expect(research(id)).toBe('')
    step(w, Math.ceil(science[id].costs[rank] * 20 / 6))
    expect(f.levels[id]).toBe(rank + 1)
  }
  expect(buildIssue(w, 'militarySchool')).toBe('')
  expect(w.tick / 1200).toBeGreaterThanOrEqual(15)
  expect(w.tick / 1200).toBeLessThanOrEqual(25)
  expect(decodeSnapshot(encodeSnapshot(w)).world.factions.p.levels.doctrine).toBe(3)
})

it('only permits military school improvements after their own research and installs them locally', () => {
  const { w, f, make } = awakening()
  const school = make('militarySchool')
  const other = make('militarySchool')
  Object.assign(f.levels, { tuition: 2, schoolSeats: 2, militarySchool: 1 })
  expect(slots(w, school)).toBe(2)
  for (const [rank, seats, seconds] of [[1, 3, 10.5], [2, 5, 6]]) {
    for (const key of ['seats', 'tuition']) {
      expect(canUpgrade(w, school, key)).toMatch(/Research/)
      f.levels[key === 'seats' ? 'militarySeats' : 'militaryTuition'] = rank
      expect(command(w, 'upgrade', { target: school.id, key })).toBe('')
      finishUpgrade(school)
    }
    expect(slots(w, school)).toBe(seats)
    expect(trainingSeconds(school, school, 'level', w)).toBe(seconds)
    expect(trainingSeconds(school, school, 'march', w)).toBe(seconds / 2)
  }
  expect(slots(w, other)).toBe(2)
  expect(trainingSeconds(other, other, 'level', w)).toBe(15)
})

it('installs one station attachment from real deliveries and preserves it through garrison expansion', () => {
  const { w, f, base, make, research } = awakening()
  const post = make('station')
  expect(buildIssue(w, 'outpost')).toMatch(/constructible/)
  expect(research('outpost')).toMatch(/Revelation/)
  f.levels.revelation = 1
  expect(research('outpost')).toBe('')
  const install = () => command(w, 'upgrade', { target: post.id, key: 'outpost' })
  expect(install()).toMatch(/Research/)
  f.levels.outpost = 1
  delete Object.values(w.entities).find((b) => b.type === 'hall')!.project
  expect(install()).toBe('')
  expect(siteCost(post)).toEqual({ Fe: 10, Cu: 6 })
  expect(siteLevel(post)).toBe(2)
  expect(siteTime(post)).toBe(210)
  const priest = spawn(w, { ...base, kind: 'dot', dotType: 'faith' })
  const transfer = () => command(w, 'assign', { target: post.id, actor: priest.id, seat: 8 })
  expect(transfer()).toContain('Install')
  spawn(w, { ...base, kind: 'dot', level: 2 })
  w.entities[f.temple].inv = { Fe: 10, Cu: 6 }
  step(w, 5000)
  expect(post.improvements?.outpost).toBe(1)
  expect(install()).toMatch(/Fully upgraded/)
  expect(transfer()).toBe('')
  f.levels.garrison = 2
  for (const seats of [6, 8]) {
    expect(command(w, 'upgrade', { target: post.id, key: 'garrison' })).toBe('')
    finishUpgrade(post)
    expect(slots(w, post)).toBe(seats)
    expect(decodeSnapshot(encodeSnapshot(w)).world.entities[priest.id].seat).toBe(8)
  }
})

it('charges Orange only on the last storage research and installation, preserving stock through upgrades', () => {
  const { w, f, base, hall, make, research } = awakening()
  const temple = w.entities[f.temple]
  const warehouse = make('storehouse')
  const peer = make('storehouse')
  const actor = w.entities[f.god]
  warehouse.inv = { Fe: 145 }
  expect(research('storage')).toMatch(/Industrial/)
  hall.branch = 'industrial'
  spawn(w, { ...base, kind: 'dot', dotType: 'scientist', post: hall.id, seat: 0, seated: true, level: 4 })
  expect(storageCapacity(warehouse)).toBe(160)
  expect(storageCapacity({ ...warehouse, dedicated: 'Fe' })).toBe(240)
  for (const [rank, capacity] of [[1, 240], [2, 320], [3, 480]]) {
    expect(canUpgrade(w, warehouse, 'storage')).toMatch(/Research/)
    if (rank === 3) {
      temple.inv.Orange = 5
      expect(research('storage')).toMatch(/6 Orange/)
      temple.inv.Orange++
    }
    expect(research('storage')).toBe('')
    expect(temple.inv.Orange ?? 0).toBe(0)
    expect(research('storage')).toBe('')
    const item = projects(w, 'research', hall).find((p) => p.id === 'storage')!
    f.progress.storage = item.cost - 0.1
    step(w)
    expect(f.levels.storage).toBe(rank)
    expect(command(w, 'upgrade', { target: warehouse.id, key: 'storage' })).toBe('')
    expect(siteCost(warehouse)).toEqual({ Fe: rank * 4, Cu: rank * 2, ...(rank === 3 ? { Orange: 4 } : {}) })
    expect(siteTime(warehouse)).toBe(60 * rank)
    expect(siteLevel(warehouse)).toBe(rank + 1)
    warehouse.materials = { ...siteCost(warehouse) }
    const saved = decodeSnapshot(encodeSnapshot(w)).world.entities[warehouse.id]
    expect(saved.inv).toEqual({ Fe: 145 })
    expect(saved.materials).toEqual(warehouse.materials)
    finishUpgrade(warehouse)
    expect(storageCapacity(warehouse)).toBe(capacity)
    expect(storageCapacity({ ...warehouse, dedicated: 'Fe' })).toBe(capacity * 1.5)
    expect(dedication(warehouse, 'Fe')).toContain('from ' + capacity + ' to ' + capacity * 1.5)
    expect(storehouse(w, warehouse, actor)).toContain('145/' + capacity)
    expect(storageCapacity(peer)).toBe(160)
  }
  expect(storageCapacity(temple)).toBe(40)
  expect(upgrades(w, warehouse)[0].blocked).toMatch(/Fully upgraded/)
  expect(command(w, 'dedicate', { target: warehouse.id, good: 'Fe', confirm: true })).toBe('')
  expect(room(warehouse, 'Cu')).toBe(0)
  expect(room(warehouse, 'Fe')).toBe(575)
  warehouse.inv.Fe = 720
  expect(decodeSnapshot(encodeSnapshot(w)).world.entities[warehouse.id].inv.Fe).toBe(720)
  warehouse.inv.Fe++
  expect(() => encodeSnapshot(w)).toThrow(/storage capacity/)
})

it('migrates an active distant guardian without adding escorts, then restores band difficulty on retreat', () => {
  const { w, f, make, base } = awakening()
  w.revision = 2
  const station = make('station')
  const unit = spawn(w, { ...base, kind: 'dot', dotType: 'military', post: station.id, seat: 0, inBattle: true })
  const ruin = spawn(w, { kind: 'landmark', type: 'ruin', x: 2500, y: 40, hp: 155, seen: true })
  const resting = spawn(w, { kind: 'landmark', type: 'ruin', x: 1500, y: 40, hp: 300, seen: true })
  const cleared = spawn(w, { kind: 'landmark', type: 'ruin', x: 2700, y: 40, hp: 0, seen: true, defeated: true, beacon: true })
  f.encounter = { ruin: ruin.id, units: [unit.id] }
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  expect(copy.factions.p.encounter?.legacy).toBe(true)
  expect(copy.entities[ruin.id].hp).toBe(155)
  expect(copy.entities[resting.id].hp).toBe(710)
  expect(copy.entities[cleared.id]).toMatchObject({ hp: 0, defeated: true, beacon: true })
  expect(command(copy, 'retreat')).toBe('')
  expect(copy.entities[ruin.id].hp).toBe(1080)
})
