import { describe, expect, it } from 'vitest'
import { bestTrialLines, recordTrialDelivery } from '../src/ascension'
import { destination } from '../src/campaign'
import { delivered, departed, history } from '../src/economicHistory'
import { live, spawn, type Entity, type Good, type World } from '../src/model'
import {
  copyIssue,
  driveRoute,
  lowWater,
  policyKey,
  routeDemand,
  routeDestination,
  routeStock,
  tickNetwork,
  updateRefills,
  validNetwork,
} from '../src/network'
import { bufferEstimate, hubPreview, pickupQuote } from '../src/networkPreview'
import { editNetwork, networkPanel } from '../src/networkUI'
import { refreshPledges, room, storageCapacity } from '../src/production'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

const reload = (w: World) => decodeSnapshot(encodeSnapshot(w)).world

function fixture() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  command(w, 'hold')
  const home = w.entities[f.temple]
  const base = { owner: 'p', home: home.id, y: 0 }
  const store = (x: number, name = 'Hub') => spawn(w, { ...base, kind: 'building', x, type: 'storehouse', name, r: 15 })
  const worker = (x = 0) => spawn(w, { ...base, kind: 'dot', x, name: 'Rin' })
  function route(source: Entity, target: Entity, good: Good = 'Fe', extra: object = {}) {
    return command(w, 'networkRoute', { source: source.id, target: target.id, good, priority: 2, supply: 10, ...extra })
  }
  const routes = () => f.network!.routes
  return { w, f, home, store, worker, route, routes }
}

describe('Supply policies', () => {
  it('D20 N20 · distinguishes hard capacity, named space, temporary occupancy and Keep', () => {
    const { w, home, store, route, routes } = fixture()
    const a = store(100),
      b = store(180)
    expect(command(w, 'networkSpace', { target: home.id, good: 'Cu', count: 4 })).toBe('')
    expect(room(home, 'Fe')).toBe(36)
    expect(room(home, 'Fe', { Cu: 4 })).toBe(36)
    expect(room(home, 'Cu', { Fe: 36 })).toBe(4)
    expect(command(w, 'networkKeep', { target: home.id, good: 'Fe', count: 37 })).toMatch(/capacity/)
    expect(command(w, 'networkKeep', { target: home.id, good: 'Cu', count: 4 })).toBe('')
    expect(route(a, home, 'Fe', { supply: 37 })).toMatch(/capacity/)
    expect(route(a, home, 'Fe', { supply: 36 })).toBe('')
    home.inv.Fe = 37
    expect(room(home, 'Cu')).toBe(3)
    expect(route(a, b, 'Cu', { supply: 120 })).toBe('')
    b.fit = 'depot'
    expect(routeDemand(w, b, routes()[1])).toBe(80)
    expect(routes()[1].supply).toBe(120)
    expect(networkPanel(w)).toContain('Supply capped at 80')
    expect(command(w, 'networkChange', { id: routes()[1].id, supply: 81 })).toMatch(/capacity/)
    const plant = store(200)
    plant.type = 'ironPlant'
    expect(route(a, plant, 'O', { supply: 17 })).toMatch(/capacity/)
    expect(command(w, 'networkSpace', { target: a.id, good: 'Ice', count: 12 })).toBe('')
    expect(command(w, 'dedicate', { target: a.id, good: 'Fe', confirm: true })).toMatch(/reserved space/)
    home.minSpace!.Cu = 50
    expect(validNetwork(w)).toBe(false)
  })

  it('N26 D42 · opens at four and retains the latch through a multi-load save, closing only at ten', () => {
    const { w, home, store, worker, route, routes } = fixture()
    const b = store(160)
    const d = worker()
    home.inv.Fe = 15
    b.inv.Fe = 9
    expect(route(home, b, 'Fe', { low: 4 })).toBe('')
    step(w, 5)
    expect(d.task?.route).toBeUndefined()
    delete d.task
    b.inv.Fe = 4
    step(w, 5)
    expect(d.inv.Fe).toBe(4)
    expect(routes()[0].refilling).toBe(true)
    const copy = reload(w)
    step(copy, 400)
    expect(copy.entities[b.id].inv.Fe).toBe(10)
    expect(copy.factions.p.network!.routes[0].refilling).toBe(false)
    expect(copy.entities[home.id].inv.Fe).toBe(9)
    routes()[0].low = 10
    expect(validNetwork(w)).toBe(false)
  })

  it('D42 · leaves overflow independent, capped and disabled only for new pickups without the Hall', () => {
    const { w, home, store, route, routes } = fixture()
    const a = store(100),
      b = store(140),
      hall = store(-100)
    hall.type = 'hall'
    hall.fit = 'logistics'
    a.inv.Fe = 10
    expect(route(home, a, 'Fe', { low: 4, overflow: b.id, overflowSupply: 5 })).toBe('')
    const r = routes()[0]
    expect(routeDestination(w, r)).toBe(b)
    a.inv.Fe = 9
    expect(routeDestination(w, r)).toBe(b)
    b.inv.Fe = 5
    expect(routeDestination(w, r)).toBeUndefined()
    b.inv.Fe = 4
    expect(routeDemand(w, b, r)).toBe(1)
    hall.dead = true
    expect(routeDestination(w, r)).toBeUndefined()
    a.inv.Fe = 4
    updateRefills(w)
    expect(routeDestination(w, r)).toBe(a)
    expect(validNetwork(w)).toBe(true)
  })

  it('D28 N19 · suspends as a group, delivers only remaining room, returns the retained cargo physically', () => {
    const { w, home, store, worker, route, routes } = fixture()
    const a = store(210),
      b = store(-210),
      c = store(170)
    home.inv.Fe = 10
    b.inv.Cu = 8
    const loaded = worker(),
      empty = worker()
    for (const result of [route(home, a), route(b, c, 'Cu'), route(c, a, 'Ice')]) expect(result).toBe('')
    step(w, 8)
    expect(loaded.inv.Fe).toBe(4)
    expect(empty.task?.source).toBe(b.id)
    const ids = routes().map((r) => r.id)
    networkPanel(w)
    editNetwork(w, { id: ids[0], field: 'supply', value: 2 })
    expect(networkPanel(w)).toContain('delivers 2, retains 2')
    expect(command(w, 'networkChange', { id: ids[0], supply: 2 })).toBe('')
    expect(command(w, 'networkGroup', { ids, suspended: true })).toBe('')
    expect(empty.task).toBeUndefined()
    const copy = reload(w)
    step(copy, 200)
    expect(copy.entities[a.id].inv.Fe).toBe(2)
    expect(copy.entities[loaded.id].inv.Fe).toBe(2)
    expect(networkPanel(copy)).toContain('Return to ')
    const again = reload(copy)
    expect(command(again, 'unload', { actor: loaded.id, target: home.id })).toBe('')
    step(again, 250)
    expect(again.entities[home.id].inv.Fe).toBe(8)
    expect(again.entities[loaded.id].inv.Fe ?? 0).toBe(0)
    expect(again.entities[c.id].inv.Cu).toBeUndefined()
    expect(again.factions.p.network!.routes.every((r) => r.suspended)).toBe(true)
    expect(command(again, 'networkGroup', { ids, suspended: false })).toBe('')
    expect(again.factions.p.network!.routes[0].supply).toBe(2)
  })

  it('D29 N28 N48 · applies reviewed copies atomically and rejects stale members or a cross-line cycle', () => {
    const { w, home, store, route, routes } = fixture()
    const a = store(150),
      b = store(240),
      c = store(-180)
    expect(route(home, a, 'Lime', { low: 3 })).toBe('')
    expect(route(a, b, 'Fe')).toBe('')
    const [one, two] = routes()
    const lines = [
      { id: one.id, expected: policyKey(one), source: home.id, target: c.id, good: 'Purple' as Good, supply: 4 },
      { id: two.id, expected: policyKey(two), source: b.id, target: a.id, good: 'Fe' as Good, supply: 5 },
    ]
    const serial = w.serial
    expect(command(w, 'networkCopy', { lines })).toMatch(/circulate/)
    expect(w.serial).toBe(serial)
    expect(routes()).toHaveLength(2)
    lines[1].target = c.id
    expect(copyIssue(w, lines)).toBe('')
    expect(command(w, 'networkCopy', { lines })).toBe('')
    const copy = routes()[2]
    expect(copy.id).not.toBe(one.id)
    expect(copy.good).toBe('Purple')
    expect(copy.low).toBe(3)
    expect(lowWater(two)).toBe(9)
    networkPanel(w)
    const edit = { ids: [one.id, copy.id], expected: [policyKey(one), policyKey(copy)], low: 1 }
    expect(command(w, 'networkChange', { id: one.id, low: 2 })).toBe('')
    expect(networkPanel(w)).toContain('Undo policy')
    expect(command(w, 'networkGroup', edit)).toMatch(/review/i)
    expect(copy.low).toBe(3)
    expect(command(w, 'networkRemove', { id: copy.id })).toBe('')
    expect(command(w, 'networkGroup', { ids: edit.ids, suspended: true })).toMatch(/review/i)
    expect(one.suspended).toBe(false)
  })

  it('N17 D24 N18 · resolves ties explicitly and limits extra departures by staff, even with a larger buffer', () => {
    const { w, home, store, worker, route, routes } = fixture()
    const a = store(120, 'North'),
      b = store(180, 'South'),
      source = store(0)
    source.inv = { Fe: 8, Cu: 9 }
    const d = worker()
    expect(route(source, a)).toBe('')
    expect(route(source, b, 'Cu')).toBe('')
    expect(pickupQuote(w, source, 2)).toHaveLength(1)
    const e = worker()
    expect(pickupQuote(w, source, 2)).toHaveLength(2)
    expect(hubPreview(w, source, 1)).toContain('South')
    expect(d.task).toBeUndefined()
    expect(e.task).toBeUndefined()
    const [first, second] = routes()
    expect(command(w, 'networkMove', { id: second.id, move: -1 })).toBe('')
    const copy = reload(w)
    tickNetwork(copy, [copy.entities[e.id], copy.entities[d.id]])
    expect(copy.entities[[d.id, e.id].sort()[0]].task?.target).toBe(b.id)
    expect(first.priority).toBe(second.priority)
    history(w)
    w.tick = 1200
    departed(w, home, 'Fe', 10)
    delivered(w, source, 'Fe', 10)
    departed(w, source, 'Fe', 4)
    delivered(w, a, 'Fe', 4)
    expect(bufferEstimate(w, source, 12).delay).toBe(120)
    expect(bufferEstimate(w, source, 24).delay).toBe(240)
    expect(storageCapacity(source)).toBe(160)
  })

  it('N29 · groups separate receipt histories by destination without pooling partial lines', () => {
    const { w, home, store, route } = fixture()
    const left = store(-180),
      right = store(180),
      other = store(-340)
    route(home, left)
    route(other, left)
    for (let i = 0; i < 3; i++) {
      recordTrialDelivery(w, home, left)
      recordTrialDelivery(w, other, left)
    }
    expect(bestTrialLines(w)).toHaveLength(1)
    expect(networkPanel(w)).toContain('repeated destination counts once')
    expect(w.factions.p.work!.lineTrial).toBeFalsy()
    for (let i = 0; i < 3; i++) recordTrialDelivery(w, home, right)
    expect(w.factions.p.work!.lineTrial).toBe(true)
  })

  it('N26 · reduces partial trips for the same twelve withdrawals', () => {
    function measure(low?: number) {
      const { w, home, store, worker, route } = fixture()
      const a = store(140),
        d = worker()
      home.inv.Fe = 20
      a.inv.Fe = 10
      expect(route(home, a, 'Fe', { low })).toBe('')
      let partial = 0,
        trips = 0
      for (let i = 0; i < 12; i++) {
        a.inv.Fe!--
        for (let pass = 0; pass < 3; pass++) {
          w.tick += 5
          updateRefills(w)
          tickNetwork(w)
          if (!d.task?.route) break
          driveRoute(w, d, d.task, 4, () => true)
          trips++
          if (d.inv.Fe! < 4) partial++
          driveRoute(w, d, d.task!, 4, () => true)
        }
      }
      expect(a.inv.Fe).toBe(10)
      expect(home.inv.Fe).toBe(8)
      return { partial, trips }
    }
    expect(measure()).toEqual({ partial: 12, trips: 12 })
    expect(measure(4)).toEqual({ partial: 2, trips: 4 })
  })

  it('D29 · maps an Exchange supply line to the Reliquary recipe in a temporary draft', () => {
    const { w, f, home, route, routes } = fixture()
    const a = f.work!
    a.sites.exchange.open = a.sites.reliquary.open = true
    const from = destination(w, 'exchange'),
      to = destination(w, 'reliquary')
    expect(route(home, from, 'Lime', { supply: 4 })).toBe('')
    networkPanel(w)
    editNetwork(w, { field: 'select', id: routes()[0].id, value: true })
    editNetwork(w, { field: 'copyTo', value: to.id })
    editNetwork(w, { field: 'useRecipe', value: true })
    expect(networkPanel(w)).toContain('value="Purple" selected')
    expect(routes()).toHaveLength(1)
    expect(routes()[0].good).toBe('Lime')
  })

  it('N27 · keeps all unpaid lots and Keep protected when a worker competes for the same store', () => {
    const { w, home, store, worker, route } = fixture()
    home.inv.Fe = 9
    const d = worker()
    const courier = worker()
    courier.mission = 'exchange'
    const a = w.factions.p.work!
    a.jobs.push({
      kind: 'contract',
      site: 'exchange',
      crew: [courier.id],
      cost: { Fe: 2 },
      lots: 3,
      progress: 0,
      duration: 60,
    })
    expect(command(w, 'networkKeep', { target: home.id, good: 'Fe', count: 2 })).toBe('')
    expect(route(home, store(200))).toBe('')
    refreshPledges(w)
    expect(routeStock(w, home, 'Fe')).toBe(1)
    expect(routeStock(w, home, 'Fe', destination(w, 'exchange'))).toBe(7)
    expect(routeStock(w, home, 'Fe', destination(w, 'reliquary'))).toBe(1)
    expect(command(w, 'birth')).toMatch(/iron/i)
    tickNetwork(w, live(w, 'p'))
    expect(d.task?.route).toBeTruthy()
    expect(routeStock(w, home, 'Fe')).toBe(1)
  })
})
