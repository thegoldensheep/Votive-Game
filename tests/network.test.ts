import { expect, it } from 'vitest'
import { activity } from '../src/economicHistory'
import { command, step } from '../src/sim'
import { destination } from '../src/campaign'
import { spawn, type Entity } from '../src/model'
import { effectivePriority, routeStatus, routeStock, validNetwork } from '../src/network'
import { editNetwork, networkPanel } from '../src/networkUI'
import { available, spendStock, stored } from '../src/production'
import { encodeSnapshot, decodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

function fixture() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  const home = w.entities[f.temple]
  f.autoSpawn = false
  command(w, 'hold')
  function store(x: number, name = 'Hub') {
    return spawn(w, { owner: 'p', home: f.temple, kind: 'building', type: 'storehouse', x, y: 0, name, r: 15 })
  }
  function worker(x = 0) {
    return spawn(w, { owner: 'p', home: f.temple, kind: 'dot', name: 'Ada', x, y: 0 })
  }
  function connect(from: Entity, to: Entity, options = {}) {
    return command(w, 'networkRoute', {
      source: from.id,
      target: to.id,
      good: 'Fe',
      priority: 2,
      supply: 4,
      ...options,
    })
  }
  return { w, f, home, store, worker, connect }
}

it('protects Keep across instant fees, births, ordinary pickups and network dispatch', () => {
  const { w, f, home, store, worker, connect } = fixture()
  home.inv.Fe = 6
  const to = store(185)
  worker()
  expect(command(w, 'networkKeep', { target: home.id, good: 'Fe', count: 5 })).toBe('')
  expect(stored(w, 'Fe')).toBe(1)
  expect(spendStock(w, { Fe: 2 })).toBe(false)
  expect(command(w, 'birth')).toMatch(/iron/i)
  expect(connect(home, to)).toBe('')
  step(w, 200)
  expect(home.inv.Fe).toBe(5)
  expect(to.inv.Fe).toBe(1)
  expect(routeStatus(w, f.network!.routes[0])).toMatch(/Protected/)
  expect(command(w, 'networkKeep', { target: home.id, good: 'Fe', count: 0 })).toBe('')
  step(w, 200)
  expect(to.inv.Fe).toBe(4)
  expect(home.inv.Fe).toBe(2)
})

it('prioritizes competing demands, suspends new loads and preserves a delivery across a save', () => {
  const { w, f, home, store, worker, connect } = fixture()
  const low = store(-140),
    high = store(250)
  home.inv.Fe = 7
  const d = worker()
  expect(connect(home, low, { priority: 1 })).toBe('')
  expect(connect(home, high, { priority: 3 })).toBe('')
  step(w, 8)
  expect(d.inv.Fe).toBe(4)
  expect(d.task?.target).toBe(high.id)
  expect(high.inv.Fe).toBeUndefined()
  expect(activity(w, home, 'Fe').departed).toBe(4)
  expect(activity(w, high, 'Fe').delivered).toBe(0)
  const id = d.task!.route
  expect(command(w, 'networkChange', { id, suspended: true })).toBe('')
  expect(validNetwork(w)).toBe(true)
  const loaded = decodeSnapshot(encodeSnapshot(w)).world
  step(loaded, 400)
  expect(loaded.entities[high.id].inv.Fe).toBe(4)
  expect(loaded.entities[low.id].inv.Fe).toBe(3)
  expect(activity(loaded, home, 'Fe').departed).toBe(7)
  expect(activity(loaded, high, 'Fe').delivered).toBe(4)
  expect(activity(loaded, low, 'Fe').delivered).toBe(3)
  expect(f.network!.routes[1].suspended).toBe(true)
})

it('does not steal a direct order, a mission or assigned work', () => {
  const { w, home, store, worker, connect } = fixture()
  home.inv.Fe = 4
  const to = store(150)
  const held = worker(),
    committed = worker(),
    assigned = worker()
  command(w, 'hold', { actor: held.id })
  committed.mission = 'exchange'
  assigned.assignment = { revision: 1, radius: 100, center: { x: 0, y: 0 }, actions: [] }
  expect(connect(home, to)).toBe('')
  step(w, 100)
  expect(held.task?.kind).toBe('hold')
  expect(home.inv.Fe).toBe(4)
  expect(to.inv.Fe).toBeUndefined()
  command(w, 'auto', { actor: held.id })
  step(w, 100)
  expect(to.inv.Fe).toBe(4)
})

it('routes output before God tidies it and recovers cargo when a destination is removed', () => {
  const { w, f, store, worker, connect } = fixture()
  const from = store(0),
    to = store(215)
  from.type = 'ironPlant'
  from.inv.Fe = 4
  const d = worker()
  command(w, 'auto')
  expect(connect(from, to)).toBe('')
  step(w, 10)
  expect(d.inv.Fe).toBe(4)
  expect(command(w, 'deleteBuilding', { target: to.id, confirm: true })).toBe('')
  expect(d.inv.Fe).toBe(4)
  expect(activity(w, from, 'Fe').departed).toBe(4)
  expect(activity(w, to, 'Fe').delivered).toBe(0)
  expect(d.task).toBeUndefined()
  expect(f.network?.routes).toEqual([])
  step(w, 50)
  expect(stored(w, 'Fe')).toBe(4)
  expect(validNetwork(w)).toBe(true)
})

it('allows parallel depot transfers, caps Vault priority and enables overflow through a Logistics Hall', () => {
  const { w, f, home, store, worker, connect } = fixture()
  const from = store(-150),
    first = store(-50),
    second = store(200)
  from.fit = 'depot'
  from.inv = { Fe: 5, Cu: 4 }
  worker(-150)
  worker(-150)
  expect(connect(from, first, { supply: 2, overflow: home.id })).toMatch(/Logistics/)
  const hall = store(100)
  hall.type = 'hall'
  hall.fit = 'logistics'
  expect(connect(from, first, { supply: 2, overflow: home.id })).toBe('')
  expect(connect(from, second, { good: 'Cu', priority: 3 })).toBe('')
  step(w, 8)
  expect(from.inv).toEqual({ Fe: 3, Cu: 0 })
  step(w, 400)
  expect(first.inv.Fe).toBe(2)
  expect(second.inv.Cu).toBe(4)
  expect(home.inv.Fe).toBe(3)
  from.fit = 'vault'
  expect(effectivePriority(w, f.network!.routes[1])).toBe(2)
})

it('rejects illegal routes and malformed saves, including overflow loops', () => {
  const { w, f, home, store, worker, connect } = fixture()
  const middle = store(-60),
    end = store(120)
  worker()
  expect(connect(home, home)).toMatch(/different/)
  expect(connect(home, middle, { supply: -1 })).toBeTruthy()
  expect(connect(home, middle, { priority: 4 })).toBeTruthy()
  expect(connect(home, middle)).toBe('')
  expect(connect(home, middle)).toMatch(/already/)
  const hall = store(100)
  hall.type = 'hall'
  hall.fit = 'logistics'
  expect(connect(middle, end, { overflow: home.id })).toMatch(/circulate/)
  expect(command(w, 'networkKeep', { target: home.id, good: 'Cu', count: 41 })).toMatch(/capacity/)
  expect(command(w, 'networkKeep', { target: middle.id, good: 'Fe', count: 2 })).toBe('')
  expect(command(w, 'dedicate', { target: middle.id, good: 'Cu', confirm: true })).toMatch(/protected/)
  expect(validNetwork(w)).toBe(true)
  f.network!.routes[0].target = 'missing'
  expect(validNetwork(w)).toBe(false)
})

it('sends and retrieves physical district cargo, honors guardian blockades and protects staged costs', () => {
  const { w, f, home, worker, connect } = fixture()
  const to = destination(w, 'exchange')
  const a = f.work!
  f.age = 2
  f.gift = 'gates'
  a.blueprint = 'exchange'
  a.sites.exchange.open = true
  a.tide = { site: 'exchange', kind: 'Guardian', start: 0, end: 80 }
  worker()
  home.inv.Fe = 8
  expect(connect(home, to)).toBe('')
  step(w, 70)
  expect(home.inv.Fe).toBe(8)
  step(w, 180)
  expect(to.inv.Fe).toBe(4)
  expect(available(to, 'Fe')).toBe(0)
  expect(command(w, 'networkRemove', { id: f.network!.routes[0].id })).toBe('')
  expect(connect(to, home, { supply: 12 })).toBe('')
  a.jobs.push({ kind: 'stage', site: 'exchange', cost: { Fe: 3 }, crew: [], duration: 0, progress: 0 })
  expect(routeStock(w, to, 'Fe')).toBe(1)
  a.jobs = []
  step(w, 180)
  expect(home.inv.Fe).toBe(8)
  expect(to.inv.Fe).toBe(0)
})

it('keeps edits local until committed and escapes user names in cards', () => {
  const { w, home, store, connect } = fixture()
  const target = store(150, '<script>test</script>')
  const panel = networkPanel(w)
  expect(panel).toContain('Connect supply line')
  expect(panel).not.toContain('<script>')
  editNetwork(w, { field: 'supply', value: 14 })
  expect(networkPanel(w)).toContain('value="14"')
  expect(w.factions.p.network).toBeUndefined()
  connect(home, target)
  expect(networkPanel(w)).toContain('Suspend')
})

it('round trips a carrier on each side of a non-building district pickup', () => {
  const { w, f, home, worker, connect } = fixture()
  f.age = 2
  f.gift = 'scholar'
  f.work!.blueprint = 'survey'
  f.work!.sites.crucible.open = true
  const site = destination(w, 'crucible')
  const d = worker()
  site.inv.Cu = 4
  expect(connect(site, home, { good: 'Cu' })).toBe('')
  step(w, 10)
  expect(d.task?.source).toBe(site.id)
  const first = decodeSnapshot(encodeSnapshot(w)).world
  step(first, 120)
  expect(first.entities[d.id].inv.Cu).toBe(4)
  const second = decodeSnapshot(encodeSnapshot(first)).world
  step(second, 200)
  expect(second.entities[home.id].inv.Cu).toBe(4)
  expect(second.entities[site.id].inv.Cu).toBe(0)
})

it('does not accept a fabricated shipment or a cyclic graph from an import', () => {
  const { w, f, home, store, worker, connect } = fixture()
  const to = store(140)
  const d = worker()
  home.inv.Fe = 4
  connect(home, to)
  step(w, 10)
  const route = f.network!.routes[0]
  d.task!.target = home.id
  expect(validNetwork(w)).toBe(false)
  expect(() => decodeSnapshot(encodeSnapshot(w))).toThrow(/network/)
  d.task!.target = to.id
  route.source = to.id
  expect(validNetwork(w)).toBe(false)
  expect(() => decodeSnapshot(encodeSnapshot(w))).toThrow(/network/)
})
