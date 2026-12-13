import { expect, it } from 'vitest'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { type World, live, spawn } from '../src/model'
import { worldWithoutConstruction } from './fixtures'
import { deliveryForecast, restCoverage, shiftForecast, sleepTicks, tickEnergy, useEnergy } from '../src/energy'
import {
  housingScenario,
  peopleOverview,
  placementService,
  restPanel,
  workforce,
  workforceCosts,
} from '../src/peopleUI'
import { spawnStatus } from '../src/spawning'
import { pressForecast } from '../src/dispatch'
import { crystalBudget } from '../src/projectQueue'
import { projectList } from '../src/projectPanels'
import { faith } from '../src/curriculum'
import { feedPlan, storehouse } from '../src/industryPanels'
import { spellbook } from '../src/divineUI'

const reload = (w: World) => decodeSnapshot(encodeSnapshot(w)).world

function town(count = 6) {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  f.levels.houses = f.levels.storage = 1
  const temple = w.entities[f.temple]
  command(w, 'hold')
  const base = { y: 0, owner: 'p', home: temple.id }
  const place = (x: number, type = 'house') => spawn(w, { ...base, x, type, kind: 'building' })
  const dot = (home = temple) => spawn(w, { ...base, x: home.x, home: home.id, kind: 'dot' })
  const starters = Array.from({ length: count }, () => dot())
  return { w, f, temple, place, dot, starters }
}

it('D25 D38 · alternative housing is local and non-mutating on opposite sides of the rest boundary', () => {
  const { w, place, dot } = town()
  const service = place(0)
  service.fit = 'retreat'
  const near = place(150),
    far = place(151)
  const d = dot(near),
    e = dot(far)
  Object.assign(e, { rest: 1420, energy: 0 })
  const before = JSON.stringify(w)
  expect(placementService(w, near)).toContain('11 spare places')
  expect(placementService(w, far)).toContain('0 spare places')
  expect(housingScenario(w, near, 'retreat').changes).toEqual([
    { d, saved: 600 },
    { d: e, saved: 300 },
  ])
  expect(housingScenario(w, far, 'tenement')).toMatchObject({ beds: 12, changes: [] })
  expect(JSON.stringify(w)).toBe(before)
})

it('D31 · reserve one of twelve slots, preserve starter service, revert, reject duplicates and stale imports', () => {
  const { w, place, dot, starters } = town()
  const stop = place(50)
  stop.fit = 'retreat'
  const near = place(80),
    far = place(160)
  const served = [near, stop].flatMap((home) => Array.from({ length: 6 }, () => dot(home)))
  const priority = dot(far)
  const initial = restCoverage(w)
  expect(initial.loads.get(stop.id)).toBe(12)
  expect(initial.covered.has(priority.id)).toBe(false)
  const reserve = (resident: string, target = stop.id) => command(w, 'restPolicy', { target, resident })
  expect(reserve(starters[0].id)).toBeTruthy()
  expect(reserve(priority.id)).toBe('')
  expect(served.filter((d) => !restCoverage(w).covered.has(d.id))).toHaveLength(1)
  expect(restCoverage(reload(w)).covered.has(priority.id)).toBe(true)
  const second = place(190)
  second.fit = 'retreat'
  expect(reserve(priority.id, second.id)).toBeTruthy()
  second.restResident = priority.id
  expect(() => encodeSnapshot(w)).toThrow(/rest coverage/)
  delete second.restResident
  expect(command(w, 'deleteBuilding', { target: second.id, confirm: true })).toBe('')
  expect(reserve('')).toBe('')
  expect(restCoverage(w).covered).toEqual(initial.covered)
  expect(reserve(priority.id)).toBe('')
  far.x = 201
  step(w)
  expect(stop.restResident).toBeUndefined()
})

it('D32 N33 · quoted wake ticks match both coverage outcomes and survive loss of service during sleep', () => {
  for (const before of [false, true]) {
    const { w, place, dot } = town()
    const home = place(50)
    const service = place(80, 'storehouse')
    service.fit = 'waystation'
    const d = dot(home)
    d.energy = 1
    const remove = () => command(w, 'deleteBuilding', { target: service.id, confirm: true })
    if (before) remove()
    const expected = shiftForecast(w, d)
    expect(expected.rest).toBe(before ? 1500 : 1200)
    expect(pressForecast(w, d, 'exchange').sleep).toBe(expected.rest)
    const tick = () => {
      w.tick++
      useEnergy(d)
      tickEnergy(w, () => {})
    }
    tick()
    tick()
    expect(d.rest).toBe(expected.rest)
    if (!before) remove()
    expect(shiftForecast(w, d).wake).toBe(expected.wake)
    while (d.rest !== undefined) tick()
    expect(w.tick).toBe(expected.wake)
    expect(sleepTicks(d, w)).toBe(1500)
  }
})

it('D33 · fixes to a missing assignment and to service clear their own live action group only', () => {
  const { w, place, dot } = town()
  const d = dot(place(70)),
    service = place(80, 'storehouse')
  d.name = '<Seasonal>'
  service.name = 'Sundown Store'
  d.assignment = {
    revision: 1,
    center: { x: 70, y: 0 },
    radius: 60,
    actions: [{ kind: 'deliver', target: 'deleted', good: 'Fe', id: 'a', missing: 'Old store' }],
  }
  expect(peopleOverview(w)).toContain('Restore rest coverage')
  expect(peopleOverview(w)).toContain('Repair assignment')
  expect(peopleOverview(w)).not.toContain('<Seasonal>')
  expect(peopleOverview(w)).toContain('Sundown Store')
  expect(peopleOverview(w)).toContain('Old store')
  service.fit = 'waystation'
  expect(peopleOverview(w)).not.toContain('Restore rest coverage')
  expect(peopleOverview(w)).toContain('Repair assignment')
  delete d.assignment
  expect(peopleOverview(w)).not.toContain('Repair assignment')
})

it('D45 · a resting courier occupies only one bucket and three eligible operators leave the correct remainder', () => {
  const { w, starters } = town()
  const courier = starters[0]
  Object.assign(courier, { task: { kind: 'unload', route: 'r' }, inv: { Fe: 3 }, rest: 90 })
  const summary = workforce(w)
  expect(summary.buckets).toEqual({ resting: 1, free: 5, dispatch: 0, building: 0, other: 0 })
  expect(workforceCosts(w, 3)).toContain('2 eligible workers left')
  expect(courier.inv).toEqual({ Fe: 3 })
})

it('N16 · skip an unaffordable head without deleting it, keep strict defaults, retry head before dependent tiers', () => {
  const { w, f, temple, dot } = town(0)
  f.age = 2
  f.gift = 'scholar'
  Object.assign(dot(), { dotType: 'faith', post: temple.id, seated: true, level: 3, seat: 0 })
  f.levels.lime = f.levels.revelation = 1
  temple.inv.Lime = 1
  const target = temple.id
  expect(command(w, 'queueProject', { target, id: 'blessing', tier: 1 })).toBe('')
  expect(command(w, 'queueProject', { target, id: 'spawn', tier: 1 })).toBe('')
  expect(command(w, 'queueProject', { target, id: 'spawn', tier: 2 })).toBe('')
  step(w)
  expect(f.ponder).toBe('')
  expect(command(w, 'skipProject', { target, enabled: true })).toBe('')
  expect(crystalBudget(w).get('Lime')).toEqual({ required: 3, held: 1, free: 0 })
  expect(projectList(w, 'ponder')).toContain('next available')
  const copy = reload(w),
    current = copy.factions.p,
    post = copy.entities[target]
  step(copy)
  expect(current.ponder).toBe('spawn')
  expect(post.projectQueue).toEqual([
    { id: 'blessing', tier: 1 },
    { id: 'spawn', tier: 2 },
  ])
  expect(post.inv.Lime).toBe(1)
  post.inv.Lime = 3
  current.progress.spawn = faith.spawn.costs[0] - 0.05
  step(copy)
  expect(current.ponder).toBe('blessing')
  expect(post.inv.Lime).toBe(0)
  expect(post.projectQueue).toEqual([{ id: 'spawn', tier: 2 }])
  expect(command(copy, 'skipProject', { target, slot: 'fallback', enabled: true })).toBeTruthy()
  expect(command(copy, 'skipProject', { target, enabled: 0 })).toBeTruthy()
})

it('N32 · the covered-bed preference pauses auto-spawn only, and never prevents a replacement worker', () => {
  const { w, f, temple, place, starters } = town()
  place(350)
  f.autoSpawn = true
  temple.inv.Fe = 2
  const count = (world: World) => live(world).filter((e) => e.kind === 'dot').length
  const control = reload(w)
  step(control)
  expect(count(control)).toBe(7)
  expect(command(w, 'coveredBirths', { enabled: true })).toBe('')
  expect(spawnStatus(w).autoBlocked).toContain('covered bed')
  step(w)
  expect(count(w)).toBe(6)
  expect(peopleOverview(w)).toContain('75s sleep (+25%)')
  const manual = reload(w)
  expect(command(manual, 'birth')).toBe('')
  expect(count(manual)).toBe(7)
  starters.forEach((d) => (d.dotType = 'faith'))
  expect(spawnStatus(w).autoBlocked).toBe('')
  step(w)
  expect(count(w)).toBe(7)
})

it('N34 · activity handoff costs one tick, then rest interrupts the shipment and resumes from sleep', () => {
  const { w, place, starters } = town()
  const d = starters[0],
    target = place(300, 'storehouse')
  d.energy = 2
  d.task = { kind: 'unload', route: 'priority', target: target.id }
  expect(deliveryForecast(w, d, [target]).sleep).toBe(1200)
  const tick = () => {
    w.tick++
    useEnergy(d)
    useEnergy(d)
    tickEnergy(w, () => {})
  }
  tick()
  expect(d.energy).toBe(1)
  tick()
  expect(d.rest).toBe(-1)
  expect(d.history.at(-1)).toContain('Rest interrupted · priority')
  tick()
  expect(d.rest).toBe(1200)
  expect(d.energy).toBe(0)
})

it('N35 · service decisions explain the personal cost of missed work and rank upcoming duties', () => {
  const { w, f, place, dot } = town()
  const stop = place(45),
    neighbor = place(60)
  stop.fit = 'retreat'
  const worshipper = Object.assign(dot(neighbor), { dotType: 'faith', post: f.temple, name: 'Lyra' })
  const engineer = Object.assign(dot(neighbor), { career: 'engineer', name: 'Mira' })
  const first = restPanel(w, stop)
  expect(first).toContain('Prayer +')
  expect(first).toContain('Engineer press')
  expect(first.indexOf('Lyra')).toBeLessThan(first.indexOf('Mira'))
  engineer.mission = 'crucible'
  f.work!.jobs.push({
    kind: 'contract',
    site: 'crucible',
    crew: [engineer.id],
    deadline: 200,
    progress: 0,
    duration: 0,
    cost: {},
  })
  const urgent = restPanel(w, stop)
  expect(urgent.indexOf('Lyra')).toBeGreaterThan(urgent.indexOf('Mira'))
  expect(command(w, 'restPolicy', { target: stop.id, resident: worshipper.id })).toBe('')
})

it('N41 · forecast full feed, show active interference and warn of expiring frontier service without charging idle plants', () => {
  const { w, f, place } = town(0)
  const plant = place(45, 'ironPlant')
  expect(feedPlan(w, plant.type, plant)).toContain('30 iron ore/min · 8 standard carrier loads/min')
  const base = place(70, 'storehouse')
  Object.assign(base, { fit: 'waystation', frontier: { fit: 'waystation', beacon: 'x', until: 1 }, inv: { Fe: 1 } })
  expect(storehouse(w, base, w.entities[f.god])).toContain('tick 1')
  expect(placementService(w, base)).toContain('1 local iron every 120s')
  f.gates = [{ entrance: { x: 0, y: 0 }, exit: { x: 10, y: 10 }, enabled: true, active: true }]
  f.work!.tide = { kind: 'Interference', site: 'exchange', start: 0, end: 60 }
  expect(spellbook(w)).toContain('2 mana/s')
  step(w)
  expect(plant.inv).toEqual({})
  expect(base.inv.Fe).toBe(0)
})

it('N16 · skipping in one hall preserves the other hall’s fee before spending on the next tier', () => {
  const { w, f, temple, dot, place } = town(0)
  f.age = 2
  f.levels.industrial = f.levels.speed = f.levels.yield = 1
  f.levels.transmute = 2
  const first = place(25, 'hall'),
    second = place(75, 'hall')
  first.branch = second.branch = 'industrial'
  Object.assign(dot(), { dotType: 'scientist', post: first.id, seated: true, level: 3, seat: 0 })
  Object.assign(dot(), { dotType: 'scientist', post: second.id, seated: true, level: 3, seat: 0 })
  temple.inv.Orange = 3
  const target = first.id
  expect(command(w, 'skipProject', { target, enabled: true })).toBe('')
  // Transmutation III needs a level IV scientist, but the later tier could use this scientist.
  expect(command(w, 'queueProject', { target, id: 'transmute', tier: 3 })).toBe('')
  expect(command(w, 'queueProject', { target, id: 'speed', tier: 2 })).toBe('')
  expect(command(w, 'queueProject', { target: second.id, id: 'yield', tier: 2 })).toBe('')
  step(w)
  expect(first.project).toBeUndefined()
  expect(second.project).toBe('yield')
  expect(temple.inv.Orange).toBe(0)
  temple.inv.Orange = 3
  step(w)
  expect(first.project).toBe('speed')
  expect(first.projectQueue).toEqual([{ id: 'transmute', tier: 3 }])
})

it('N16 · running a free alternate keeps a partially collected fee protected on subsequent ticks', () => {
  const { w, f, temple, dot, place } = town(0)
  f.age = 2
  f.levels.industrial = f.levels.speed = 1
  f.levels.transmute = 2
  const a = place(40, 'hall'),
    b = place(90, 'hall')
  a.branch = b.branch = 'industrial'
  for (const hall of [a, b])
    Object.assign(dot(), { dotType: 'scientist', post: hall.id, seated: true, level: 4, seat: 0 })
  temple.inv.Orange = 4
  expect(command(w, 'skipProject', { target: a.id, enabled: true })).toBe('')
  expect(command(w, 'queueProject', { target: a.id, id: 'transmute', tier: 3 })).toBe('')
  expect(command(w, 'queueProject', { target: a.id, id: 'education', tier: 1 })).toBe('')
  expect(command(w, 'queueProject', { target: b.id, id: 'speed', tier: 2 })).toBe('')
  step(w, 5)
  expect(a.project).toBe('education')
  expect(b.project).toBeUndefined()
  expect(temple.inv.Orange).toBe(4)
  expect(crystalBudget(w).get('Orange')).toEqual({ required: 9, held: 4, free: 0 })
  temple.inv.Orange = 9
  step(w)
  expect(b.project).toBe('speed')
  expect(temple.inv.Orange).toBe(6)
})

it('N34 · a suspended and reloaded delivery finishes after the quoted rest, then a new duty keeps its fatigue', () => {
  const {
    w,
    temple,
    starters: [worker],
    place,
  } = town(1)
  const first = place(230, 'storehouse'),
    second = place(-190, 'storehouse')
  worker.energy = 12
  temple.inv.Fe = 8
  for (const [index, target] of [first, second].entries()) {
    expect(
      command(w, 'networkRoute', { source: temple.id, target: target.id, good: 'Fe', priority: 3 - index, supply: 4 }),
    ).toBe('')
  }
  // Automatic route assignment starts on the fifth tick.
  step(w, 10)
  expect(worker.energy).toBe(6)
  expect(worker.inv.Fe).toBe(4)
  expect(command(w, 'networkGroup', { ids: [worker.task!.route], suspended: true })).toBe('')
  const saved = reload(w),
    acting = saved.entities[worker.id]
  const quote = deliveryForecast(saved, acting, [saved.entities[first.id]])
  expect(quote.sleep).toBe(1200)
  step(saved, quote.ticks! - 1)
  expect(saved.entities[first.id].inv.Fe).toBeUndefined()
  step(saved)
  expect(saved.entities[first.id].inv.Fe).toBe(4)
  const remaining = acting.energy!
  expect(remaining).toBeLessThan(6000)
  for (let tick = 0; tick < 5 && !acting.task; tick++) step(saved)
  expect(acting.task?.target).toBe(second.id)
  expect(acting.energy).toBe(remaining - 1)
})
