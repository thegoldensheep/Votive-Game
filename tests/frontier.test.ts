import { expect, it } from 'vitest'
import { buildings } from '../src/data'
import { science } from '../src/curriculum'
import { destination } from '../src/campaign'
import { siteCost, siteLevel, siteTime, upgradeQuote } from '../src/construction'
import { placement, plannedSites } from '../src/economy'
import { restCoverage, restDestination, shiftForecast, sleepTicks, tickEnergy, useEnergy } from '../src/energy'
import { supplied } from '../src/frontier'
import { stock } from '../src/industryPanels'
import { inspect } from '../src/inspectors'
import { live, spawn, type World } from '../src/model'
import { outboundLimit, routeStock } from '../src/network'
import { spendStock, storageCapacity, stored } from '../src/production'
import { prospect } from '../src/regions'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

const reload = (w: World) => decodeSnapshot(encodeSnapshot(w)).world

function fixture() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.age = 2
  f.gift = 'gates'
  f.autoSpawn = false
  f.work!.blueprint = 'exchange'
  command(w, 'hold')
  const home = w.entities[f.temple]
  const base = { owner: 'p', home: f.temple, y: 0 }
  const building = (type: string, x: number) => spawn(w, { ...base, kind: 'building', type, x })
  const dot = (x = 0, house = home) => spawn(w, { ...base, home: house.id, x, kind: 'dot' })
  return { w, f, home, dot, building }
}

it('explores unseen seams, surveys travel and locks the selected location only upon successful dispatch', () => {
  const { w, f, dot, building } = fixture()
  const worker = dot()
  const god = w.entities[f.god]
  const ore = prospect(w, 'O')!
  expect(stock(w)).toContain('Explore for ')
  expect(inspect(w, ore, worker)).not.toContain('Renews')
  expect(command(w, 'survey', { target: ore.id })).toBe('')
  step(w, 80)
  expect(inspect(w, ore, worker)).toMatch(/Renews 1 every 4s.*round trip/s)
  const original = destination(w, 'exchange')
  const other = live(w).find(e => e.type === 'foreign' && !e.seen)!
  const choose = (target: string) => command(w, 'work', { op: 'site', site: 'exchange', target })
  expect(choose(other.id)).toMatch(/Discover/)
  expect(command(w, 'move', { actor: god.id, x: other.x / 2, y: other.y / 2 })).toBe('')
  step(w, 100)
  expect(other.seen).toBe(true)
  original.inv.Fe = 1
  expect(choose(other.id)).toMatch(/deliveries/)
  original.inv = {}
  expect(choose(other.id)).toBe('')
  expect(destination(reload(w), 'exchange').id).toBe(other.id)
  expect(choose(ore.id)).toMatch(/matching/)
  const restore = { op: 'found', site: 'exchange', path: 'peace' }
  expect(command(w, 'work', restore)).toMatch(/scientist/)
  expect(choose(original.id)).toBe('')
  const hall = building('hall', 80)
  Object.assign(dot(), { dotType: 'scientist', post: hall.id, seated: true, seat: 0 })
  expect(command(w, 'work', { ...restore, target: other.id })).toMatch(/location/)
  expect(command(w, 'work', restore)).toBe('')
  expect(command(w, 'work', { op: 'cancel', site: 'exchange' })).toBe('')
  expect(choose(other.id)).toMatch(/permanent/)
  expect(destination(reload(w), 'exchange').id).toBe(original.id)
})

it('covers the starter six, then up to twelve nearby residents, without shortening an active rest on reload', () => {
  const { w, f, dot, building } = fixture()
  const starters = Array.from({ length: 6 }, () => dot())
  const retreat = building('house', 50)
  const near = building('house', 100)
  const far = building('house', 250)
  const residents = [retreat, near, far].flatMap(b => Array.from({ length: 6 }, () => dot(b.x, b)))
  expect(starters.every(d => sleepTicks(d, w) === 1200)).toBe(true)
  expect(residents.every(d => sleepTicks(d, w) === 1500)).toBe(true)
  const sleeper = Object.assign(residents[7], { rest: -1, energy: 0 })
  step(w)
  f.levels.houses = 1
  retreat.fit = 'retreat'
  expect(sleeper.rest).toBe(1500)
  expect(reload(w).entities[sleeper.id].rest).toBe(1500)
  expect(restCoverage(w).loads.get(retreat.id)).toBe(12)
  expect(sleepTicks(residents[0], w)).toBe(600)
  expect(sleepTicks(residents[7], w)).toBe(1200)
  expect(sleepTicks(residents[13], w)).toBe(1500)
  far.x = 190
  expect(restCoverage(w).loads.get(retreat.id)).toBe(12)
  expect(sleepTicks(residents[13], w)).toBe(1500)
  f.levels.storage = 1
  const stop = building('storehouse', 195)
  stop.fit = 'waystation'
  expect(sleepTicks(residents[13], w)).toBe(1200)
  expect(command(w, 'deleteBuilding', { target: stop.id, confirm: true })).toBe('')
  expect(sleepTicks(residents[13], w)).toBe(1500)
})

function frontier(fit: 'waystation' | 'depot') {
  const { w, f, dot, home } = fixture()
  const landmark = spawn(w, { kind: 'landmark', type: 'ruin', x: 1125, y: 0, r: 29, seen: true })
  const plan = { type: 'storehouse', beacon: landmark.id, fit, x: 1200, y: 0 }
  Object.assign(landmark, { defeated: true, beacon: true, hp: 0 })
  f.levels.storage = 1
  expect(command(w, 'build', plan)).toBe('')
  const base = live(w).find(b => b.frontier)!
  return { w, f, dot, home, landmark, plan, base }
}

it('checks all beacon claims, including queued, unfinished, conflicting and deleted bases', () => {
  const { w, f, landmark, plan, base } = frontier('waystation')
  expect(siteCost(base)).toEqual({ Fe: 8, Cu: 2 })
  expect(siteTime(base)).toBe(135)
  expect(siteLevel(base)).toBe(2)
  expect(reload(w).entities[base.id].frontier?.beacon).toBe(landmark.id)
  expect(command(w, 'build', { ...plan, fit: 'depot', y: 65 })).toMatch(/already/)
  expect(command(w, 'build', { ...plan, beacon: base.id, x: 1275 })).toMatch(/secured/)
  expect(command(w, 'build', { ...plan, type: 'house' })).toBeTruthy()
  expect(command(w, 'build', { type: 'storehouse', x: plan.x, y: 65 })).toMatch(/service area/)
  const forged = structuredClone(w)
  forged.entities[base.id].frontier!.beacon = base.id
  expect(() => encodeSnapshot(forged)).toThrow(/frontier/)
  expect(command(w, 'deleteBuilding', { target: base.id, confirm: true })).toBe('')
  const queued = plannedSites([{ type: 'build', p: plan }])
  expect(placement(w, 'storehouse', { ...plan, y: 65 }, queued)).toMatch(/already/)
  expect(command(w, 'build', { ...plan, x: 1250 })).toMatch(/120/)
  expect(command(w, 'build', { ...plan, x: 1125 })).toMatch(/clearance/)
  landmark.defeated = false
  expect(command(w, 'build', plan)).toMatch(/secured/)
  landmark.defeated = true
  delete f.levels.storage
  expect(command(w, 'build', plan)).toMatch(/Research/)
})

it('constructs a frontier depot, excludes local stock from global spending and honors Keep and supply expiry', () => {
  const { w, base, dot, home } = frontier('depot')
  base.inv = { Fe: 8, Cu: 2 }
  const builder = Object.assign(dot(base.x), { level: 2 })
  expect(command(w, 'assist', { actor: builder.id, target: base.id })).toBe('')
  step(w, 135 * 20 + 1)
  expect(base.fit).toBe('depot')
  expect(outboundLimit(w, base)).toBe(1)
  expect(storageCapacity(base)).toBe(80)
  home.inv.Fe = 3
  expect(command(w, 'networkRoute', { source: home.id, target: base.id, good: 'Fe', priority: 2, supply: 3 })).toBe('')
  step(w, 1100)
  expect(base.inv.Fe).toBe(2)
  expect(supplied(w, base)).toBe(true)
  expect(outboundLimit(w, base)).toBe(2)
  expect(stored(w, 'Fe')).toBe(0)
  expect(spendStock(w, { Fe: 1 })).toBe(false)
  expect(command(w, 'networkKeep', { target: base.id, good: 'Fe', count: 2 })).toBe('')
  expect(routeStock(w, base, 'Fe')).toBe(0)
  const copy = reload(w)
  step(copy, base.frontier!.until! - copy.tick)
  expect(outboundLimit(copy, copy.entities[base.id])).toBe(1)
  expect(copy.entities[base.id].inv.Fe).toBe(2)
  expect(command(copy, 'networkKeep', { target: base.id, good: 'Fe', count: 0 })).toBe('')
  step(copy)
  expect(outboundLimit(copy, copy.entities[base.id])).toBe(2)
  expect(copy.entities[base.id].inv.Fe).toBe(1)
})

it('cuts the 1,200-unit rest trip, redirects stranded travelers and finishes paid sleeps after a supply cut', () => {
  const { w, dot, home, base } = frontier('waystation')
  Object.assign(base, { fit: 'waystation', built: true, inv: { Fe: 1 } })
  const sleeper = Object.assign(dot(1200), { energy: 0, rest: -1 })
  const control = structuredClone(w)
  control.entities[base.id].inv = {}
  step(w)
  step(control)
  expect(restDestination(w, sleeper)).toBe(base)
  expect(restDestination(control, control.entities[sleeper.id]).id).toBe(home.id)
  expect(sleeper.rest).toBe(1200)
  expect(control.entities[sleeper.id].rest).toBe(-1)
  const traveler = Object.assign(dot(1100), { energy: 0, rest: -1, inv: { Cu: 1 } })
  base.frontier!.until = w.tick + 2
  step(w)
  expect(traveler.x).toBeGreaterThan(1100)
  step(w, 2)
  expect(traveler.x).toBeLessThan(1100)
  expect(traveler.inv).toEqual({ Cu: 1 })
  expect(sleeper.rest).toBe(1197)
  step(w, 1197)
  step(control, 1200)
  expect(sleeper.rest).toBeUndefined()
  expect(control.entities[sleeper.id].rest).toBeGreaterThan(350)
})

it('rewards a routed distant seam over ten 120-second cycles, both fresh and after depletion', () => {
  function delivered(remote: boolean, depleted: boolean) {
    const { w, f, building, dot } = fixture()
    Object.assign(f.levels, { efficiency: 3, movement: 3, logistics: 3, storage: 3 })
    const mine = live(w).find(e => e.type === 'O' && e.seen !== remote)!
    mine.seen = mine.surveyed = true
    if (depleted) mine.stock = 0
    const box = building('storehouse', 50)
    Object.assign(box, { fit: 'vault', improvements: { storage: 3 }, dedicated: 'O' })
    const worker = dot()
    const center = { x: (mine.x + box.x) / 2, y: mine.y / 2 }
    expect(command(w, 'setAssignment', {
      actor: worker.id, center, radius: 300, actions: [
        { id: 'mine', kind: 'mine', resource: mine.id },
        { id: 'haul', kind: 'deliver', good: 'O', target: box.id },
      ],
    })).toBe('')
    step(w, 10 * 120 * 20)
    return box.inv.O ?? 0
  }
  for (const depleted of [false, true]) {
    const local = delivered(false, depleted), remote = delivered(true, depleted)
    expect(local).toBeGreaterThan(200)
    expect(remote).toBeGreaterThan(local)
    if (process.env.TIMINGS) console.log({ depleted, local, remote })
  }
}, 45000)

it('compares compact and sprawling towns at the same cost and measures productive seconds per minute', () => {
  function secondsPerMinute(distance: number) {
    const { w, building, dot } = fixture()
    for (let i = 0; i < 6; i++) dot()
    const house = building('house', 90)
    building('house', house.x - distance).fit = 'retreat'
    const worker = dot(house.x, house)
    const expected = shiftForecast(w, worker)
    let productive = 0
    // A continuously staffed local job isolates recovery from travel and supply.
    const minutes = 150
    for (let tick = 0; tick < minutes * 60 * 20; tick++) {
      w.tick++
      if (worker.rest === undefined) {
        useEnergy(worker)
        productive++
      }
      tickEnergy(w, () => {})
    }
    const seconds = productive / 20 / minutes
    expect(seconds).toBeCloseTo(expected.productive, 1)
    return seconds
  }
  const compact = secondsPerMinute(90), sprawl = secondsPerMinute(290)
  expect(compact).toBeGreaterThan(sprawl)
  if (process.env.TIMINGS) console.log({ compact, sprawl })
})

it('compares four outbound lines from equal-capacity stores with and without research overhead', () => {
  function throughput(upgraded: boolean) {
    const { w, f, building, dot } = fixture()
    const stores = Array.from({ length: upgraded ? 1 : 3 }, () => building('storehouse', 0))
    if (upgraded) {
      f.levels.storage = 3
      stores[0].improvements = { storage: 3 }
    }
    expect(stores.reduce((n, b) => n + storageCapacity(b), 0)).toBe(480)
    const deliveries = (['Fe', 'Cu', 'Ice', 'Purple'] as const).map((good, i) => {
      dot()
      const from = stores[i % stores.length], to = building('storehouse', 190)
      from.inv[good] = 80
      expect(command(w, 'networkRoute', { source: from.id, target: to.id, good, priority: 2, supply: 80 })).toBe('')
      return () => to.inv[good] ?? 0
    })
    step(w, 60 * 20)
    return deliveries.reduce((sum, amount) => sum + amount(), 0)
  }
  const small = throughput(false), hub = throughput(true)
  expect(hub).toBeGreaterThan(small)
  const research = science.storage.costs.reduce((sum, points) => sum + points, 0)
  const store = fixture().building('storehouse', 0)
  const hubWork = [1, 2, 3].reduce((time, i) => time + upgradeQuote(store, 'storage', i).time, 0)
  expect(research).toBe(2430)
  expect(hubWork).toBe(360)
  // One builder and one point/s. Calculate time to catch two extra stores
  // in a continuously supplied system, showing the cost of the discovery.
  const catchUp = (points: number) => (hubWork + points - 2 * buildings.storehouse.time) * hub / (hub - small)
  expect(catchUp(research)).toBeGreaterThan(catchUp(0))
  if (process.env.TIMINGS) console.log({ small, hub, known: catchUp(0), researched: catchUp(research) })
})
