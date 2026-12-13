import { expect, it } from 'vitest'
import { activity } from '../src/economicHistory'
import { destination, districtNeeds, districts, sites } from '../src/campaign'
import { spawn } from '../src/model'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.age = 2
  f.gift = 'gates'
  f.autoSpawn = false
  command(w, 'hold')
  const work = f.work!
  work.blueprint = 'exchange'
  for (const s of sites) {
    work.sites[s].open = true
    destination(w, s).inv = { ...districts[s].recipe }
  }
  const target = destination(w, 'exchange')
  target.inv.Fe = 0
  const home = w.entities[f.temple]
  home.inv.Fe = 12
  const [courier, helper] = Array.from({ length: 2 }, () => spawn(w, {
    kind: 'dot', owner: 'p', home: home.id, x: 0, y: 0,
  }))
  const stage = () => expect(command(w, 'work', { op: 'stage', site: 'exchange' })).toBe('')
  return { w, home, target, work, courier, helper, stage }
}

it('shares a district order across two physical trips, accounting for courier cargo and reload', () => {
  const { w, home, target, courier, helper, stage } = setup()
  stage()
  step(w)
  expect(courier.inv.Fe).toBe(4)
  expect(activity(w, home, 'Fe').departed).toBe(4)
  expect(districtNeeds(w)).toEqual([{ target, good: 'Fe', amount: 4, priority: false }])
  step(w, 10)
  expect(helper.task).toMatchObject({ district: true, good: 'Fe', target: target.id, quantity: 4 })
  expect(helper.inv.Fe).toBe(4)
  expect(target.inv.Fe).toBe(0)
  expect(activity(w, home, 'Fe').departed).toBe(8)
  expect(activity(w, target, 'Fe').delivered).toBe(0)
  expect(helper.growth?.ap.strength).toBeUndefined()
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy, 300)
  expect(copy.factions.p.work!.jobs).toHaveLength(0)
  expect(copy.entities[target.id].inv.Fe).toBe(8)
  expect(copy.entities[home.id].inv.Fe).toBe(4)
  expect(activity(copy, home, 'Fe').departed).toBe(8)
  expect(activity(copy, target, 'Fe').delivered).toBe(8)
  for (const d of [courier, helper]) expect(copy.entities[d.id].growth?.ap.strength).toBe(1)
})

it('respects Keep, pauses a loaded helper at a blockade and releases cargo on cancellation', () => {
  const { w, home, target, work, courier, helper, stage } = setup()
  expect(command(w, 'networkKeep', { target: home.id, good: 'Fe', count: 6 })).toBe('')
  stage()
  step(w, 12)
  expect(home.inv.Fe).toBe(6)
  expect(courier.inv.Fe).toBe(4)
  expect(helper.inv.Fe).toBe(2)
  work.tide = { kind: 'Guardian', site: 'exchange', start: w.tick, end: w.tick + 300 }
  const before = helper.x
  step(w, 100)
  expect(helper.x).toBe(before)
  expect(helper.status).toMatch(/guardian/)
  expect(districtNeeds(w)).toEqual([])
  expect(command(w, 'work', { op: 'cancel', site: 'exchange' })).toBe('')
  expect(helper.task).toBeUndefined()
  expect(helper.inv.Fe).toBe(2)
  expect(target.inv.Fe).toBe(0)
  expect(helper.growth?.ap.strength).toBeUndefined()
})

it('counts an incoming supply line before the courier fetches materials', () => {
  const { w, home, target, courier, helper, stage } = setup()
  target.inv.Fe = 4
  expect(command(w, 'networkRoute', {
    source: home.id, target: target.id, good: 'Fe', supply: 8, priority: 3,
  })).toBe('')
  step(w, 8)
  expect(courier.task?.route).toBeTruthy()
  stage()
  step(w, 20)
  expect(helper.inv.Fe).toBeUndefined()
  step(w, 300)
  expect(target.inv.Fe).toBe(8)
  expect(home.inv.Fe).toBe(8)
  expect(w.factions.p.work!.jobs).toHaveLength(0)
})

it('counts a loaded courier when a supply line starts and still delivers the requested surplus', () => {
  const { w, home, target, courier, helper, stage } = setup()
  target.inv.Fe = 4
  stage()
  step(w)
  expect(courier.inv.Fe).toBe(4)
  expect(command(w, 'networkRoute', {
    source: home.id, target: target.id, good: 'Fe', supply: 9, priority: 3,
  })).toBe('')
  step(w, 10)
  expect(helper.inv.Fe).toBe(1)
  step(w, 300)
  expect(target.inv.Fe).toBe(9)
  expect(home.inv.Fe).toBe(7)
})

it('requests only missing press materials and awards Strength for actual press work', () => {
  const { w, target, work, courier } = setup()
  expect(command(w, 'work', { op: 'cycle', sites: ['exchange', 'reliquary'] })).toBe('')
  expect(districtNeeds(w)).toEqual([{ target, good: 'Fe', amount: 8, priority: true }])
  target.inv.Fe = 8
  courier.x = target.x
  courier.y = target.y
  step(w, 19)
  expect(work.cycle!.parts[0].stage).toBe('press')
  expect(districtNeeds(w)).toEqual([])
  expect(courier.growth?.ap.strength).toBeUndefined()
  step(w)
  expect(courier.growth?.ap.strength).toBe(1)
})

it('lets a helper deliver pledged materials to their own contract while preserving Keep', () => {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  command(w, 'hold')
  f.work!.blueprint = 'survey'
  const home = w.entities[f.temple]
  home.inv.Fe = 8
  const [courier, helper] = Array.from({ length: 2 }, () => spawn(w, {
    kind: 'dot', owner: 'p', home: home.id, x: 0, y: 0,
  }))
  expect(command(w, 'networkKeep', { target: home.id, good: 'Fe', count: 2 })).toBe('')
  expect(command(w, 'work', { op: 'contract', index: 0 })).toBe('')
  step(w, 5)
  expect(courier.inv.Fe).toBe(4)
  expect(helper.inv.Fe).toBe(2)
  expect(home.inv.Fe).toBe(2)
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy, 400)
  expect(copy.factions.p.work!.completed).toBe(1)
  expect(copy.entities[home.id].inv.Fe).toBe(2)
})
