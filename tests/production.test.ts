import { expect, it } from 'vitest'
import { buildings } from '../src/data'
import { siteCost, siteLevel, stored, spendStock, capacity } from '../src/economy'
import { live, spawn, type Cost } from '../src/model'
import { storageCapacity, recipe, room } from '../src/production'
import { command, step } from '../src/sim'
import { worldWithoutConstruction } from './fixtures'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false // Keep output and cargo available for inventory assertions.
  command(w, 'hold')
  const home = w.entities[f.temple]
  const god = w.entities[f.god]
  const base = { x: 60, y: 0, owner: 'p', home: home.id }
  const worker = (level = 1) => spawn(w, { ...base, kind: 'dot', level })
  const building = (type: string, inv: Cost = {}) =>
    spawn(w, {
      ...base,
      kind: 'building',
      type,
      name: buildings[type].name + ' 01',
      inv,
      r: buildings[type].r,
    })
  return { w, f, home, god, worker, building }
}

it('can restart a cold processor even after depositing every piece of starter ore at the temple', () => {
  const { w, f, home, god } = setup()
  const ore = live(w).find((e) => e.type === 'O')!
  ore.surveyed = true
  home.inv.O = 16
  f.charge = 0
  expect(command(w, 'rekindle')).toBe('')
  step(w, 60)
  expect(command(w, 'build', { type: 'ironPlant', x: 57, y: 13 })).toBe('')
  const plant = live(w, 'p').find((e) => e.type === 'ironPlant')!
  expect(command(w, 'assist', { target: plant.id })).toBe('')
  for (let i = 0; i < 500 && god.task; i++) step(w)
  expect(plant.built).toBe(true)
  expect(home.inv.O).toBe(8)
  expect(command(w, 'mine', { target: ore.id })).toBe('')
  for (let i = 0; i < 160 && god.task; i++) step(w)
  expect(god.inv.O).toBe(8)
  expect(command(w, 'unload', { target: plant.id })).toBe('')
  step(w, 360)
  expect(command(w, 'birth')).toBe('')
})

it('makes a dedicated storehouse wait for actual relocation, even across a save', () => {
  const { w, home, building, worker } = setup()
  const warehouse = building('storehouse', { O: 4, Fe: 3 })
  const target = warehouse.id
  expect(storageCapacity(home)).toBe(40)
  expect(storageCapacity(warehouse)).toBe(160)
  home.inv.C = 40
  expect(command(w, 'dedicate', { target, good: 'O' })).toMatch(/confirm/i)
  expect(command(w, 'dedicate', { target, good: 'O', confirm: true })).toBe('')
  expect(command(w, 'dedicate', { target, good: 'Fe', confirm: true })).toBeTruthy()
  expect(room(warehouse, 'Fe')).toBe(0)
  const carrier = worker()
  step(w, 100)
  expect(warehouse.pending).toBe('O')
  expect(warehouse.inv.Fe).toBe(3)
  home.inv.C -= 3
  step(w, 6)
  expect(carrier.inv.Fe).toBe(3)
  const restored = decodeSnapshot(encodeSnapshot(w)).world
  step(restored, 80)
  const b = restored.entities[target]
  expect(b.name).toBe('Iron Ore Storehouse 01')
  expect(storageCapacity(b)).toBe(240)
  expect(b.inv.O).toBe(4)
  expect(stored(restored, 'Fe')).toBe(3)
  expect(command(restored, 'dedicate', { target, good: 'Cu', confirm: true })).toBeTruthy()
})

it('respects storage limits, preserves cargo on partial delivery and pays atomically', () => {
  const { w, home, god, building } = setup()
  const any = building('storehouse', { Fe: 159 })
  god.inv = { Fe: 5 }
  expect(command(w, 'unload', { target: any.id })).toBe('')
  step(w, 40)
  expect(any.inv.Fe).toBe(160)
  expect(god.inv.Fe).toBe(4)
  home.inv.Cu = 5
  const machine = building('ironPlant', { Fe: 3, O: 8 })
  expect(stored(w, 'Fe')).toBe(163)
  expect(stored(w, 'Fe', true)).toBe(160)
  expect(spendStock(w, { Fe: 161, Cu: 6 })).toBe(false)
  expect(stored(w, 'Fe')).toBe(163)
  expect(spendStock(w, { Fe: 161, Cu: 5 })).toBe(true)
  expect(machine.inv.Fe).toBe(2)
  expect(stored(w, 'O')).toBe(0)
})

it('keeps upgrades local and separates delivered costs from a running plant', () => {
  const { w, f, building, worker } = setup()
  const plant = building('ironPlant', { O: 8 })
  const second = building('ironPlant')
  const p = { target: plant.id, key: 'speed' }
  expect(command(w, 'upgrade', p)).toMatch(/research/i)
  f.levels.speed = 1
  expect(command(w, 'upgrade', p)).toBe('')
  plant.materials = { ...siteCost(plant) }
  const builder = worker(2)
  expect(command(w, 'assist', { actor: builder.id, target: plant.id })).toBe('')
  step(w, 160)
  expect(plant.inv.Fe).toBe(1)
  expect(plant.inv.O).toBe(4)
  expect(recipe(plant).seconds).toBe(8)
  step(w, (60 - 8) * 20)
  expect(plant.inv.Fe).toBe(2)
  expect(recipe(plant).seconds).toBe(6)
  expect(recipe(second).seconds).toBe(8)
  expect(command(w, 'upgrade', p)).toMatch(/research/i)
  f.levels.speed = 2
  expect(command(w, 'upgrade', p)).toMatch(/permanent specialization/)
  expect(command(w, 'fit', { target: plant.id, fit: 'overdrive', confirm: true })).toBe('')
  expect(siteCost(plant).Orange).toBe(2)
  expect(siteLevel(plant)).toBe(4)
  expect(plant.materials).toEqual({})
})

it('suspends ordinary processing and charges transmutation only for completed batches', () => {
  const { w, f, building } = setup()
  const plant = building('ironPlant', { O: 8, Fe: 8 })
  const target = plant.id
  const order = { target, good: 'Cu', count: 2 }
  expect(command(w, 'transmute', order)).toBeTruthy()
  plant.improvements = { transmute: 1 }
  expect(command(w, 'transmute', order)).toBe('')
  step(w, 159)
  expect(plant.inv.Fe).toBe(8)
  expect(stored(w, 'Fe')).toBe(0)
  step(w)
  expect(plant.inv).toEqual({ O: 8, Fe: 4, Cu: 1 })
  expect(command(w, 'cancelTransmute', { target })).toBe('')
  expect(stored(w, 'Fe')).toBe(4)
  step(w, 160)
  expect(plant.inv.Fe).toBe(5)
  plant.improvements.transmute = 3
  expect(command(w, 'transmute', { ...order, count: 1 })).toBe('')
  step(w, 160)
  expect(plant.inv.Fe).toBe(3)
  expect(plant.inv.Cu).toBe(2)
  f.age = 2
  f.gift = 'alchemy'
  const crystal = { target, good: 'Purple', count: 1 }
  expect(command(w, 'transmute', crystal)).toBeTruthy()
  f.levels.purple = 1
  expect(command(w, 'transmute', crystal)).toBe('')
  step(w, 160)
  expect(plant.inv.Purple).toBe(1)
  expect(plant.inv.Cu).toBe(0)
})

it.each([
  ['ironPlant', 'O', 'Fe'],
  ['copperPlant', 'C', 'Cu'],
  ['icePlant', 'I', 'Ice'],
  ['orangePlant', 'R', 'Orange'],
  ['purplePlant', 'X', 'Purple'],
  ['limePlant', 'Z', 'Lime'],
] as const)('converts only matching raw material in %s', (type, raw, output) => {
  const { w, building } = setup()
  expect(Object.keys(buildings[type].cost)).toEqual([raw])
  const plant = building(type, { [raw]: 8 })
  step(w, 159)
  expect(plant.inv[output]).toBeUndefined()
  step(w)
  expect(plant.inv[output]).toBe(1)
  plant.improvements = { speed: 2, yield: 2 }
  step(w, 80)
  expect(plant.inv[raw]).toBe(2)
  expect(plant.inv[output]).toBe(2)
  plant.inv[output] = 8
  step(w, 120)
  expect(plant.inv[raw]).toBe(2)
  expect(plant.inv[output]).toBe(8)
})

it('lets a low-level worker haul to a higher-level site but never build it', () => {
  const { w, home, worker, f } = setup()
  f.levels.station = 1
  home.inv = { Fe: 6, Cu: 2 }
  const novice = worker()
  novice.courses = ['hauling']
  expect(capacity(w, novice)).toBe(6)
  expect(command(w, 'build', { type: 'station', x: -75, y: 15 })).toBe('')
  const station = live(w, 'p').find((e) => e.type === 'station')!
  step(w, 500)
  expect(station.inv).toEqual({ Fe: 6, Cu: 2 })
  expect(station.work).toBe(0)
  worker(2)
  step(w, 215 * 20)
  expect(station.built).toBe(true)
})

it('exchanges stranded cargo to build a storehouse when every slot is full', () => {
  const { w, home, worker } = setup()
  home.inv = { Fe: 4, O: 36 }
  const carrier = worker()
  carrier.inv.C = 4
  expect(command(w, 'build', { type: 'storehouse', x: -75, y: 15 })).toBe('')
  const warehouse = live(w, 'p').find((e) => e.type === 'storehouse')!
  step(w, 80 * 20)
  expect(warehouse.built).toBe(true)
  expect(warehouse.name).toBe('Storehouse 01')
  expect(home.inv).toEqual({ Fe: 0, O: 36, C: 4 })
  expect(command(w, 'build', { type: 'storehouse', x: -75, y: 75 })).toBe('')
  expect(live(w, 'p').some((e) => e.name === 'Storehouse 02')).toBe(true)
})

it('stockpiles ore in a dedicated storehouse before using general storage', () => {
  const { w, home, worker, building } = setup()
  const any = building('storehouse')
  const dedicated = building('storehouse')
  expect(command(w, 'dedicate', { target: dedicated.id, good: 'O', confirm: true })).toBe('')
  live(w).find((e) => e.type === 'O')!.surveyed = true
  worker()
  step(w, 600)
  expect(dedicated.inv.O).toBeGreaterThan(8)
  expect(any.inv.O).toBeUndefined()
  expect(home.inv.O).toBeUndefined()
})

it('hauls ingredients and finished goods for queued conversions', () => {
  const { w, home, worker, building } = setup()
  const plant = building('ironPlant')
  plant.improvements = { transmute: 1 }
  home.inv.Fe = 8
  worker()
  expect(command(w, 'transmute', { target: plant.id, good: 'Cu', count: 2 })).toBe('')
  step(w, 600)
  expect(home.inv.Cu).toBe(2)
  expect(stored(w, 'Fe')).toBe(0)
  expect(plant.order).toBeUndefined()
})
