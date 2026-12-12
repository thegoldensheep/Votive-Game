import { it, expect } from 'vitest'
import { World, spawn, live, Good, Inventory } from '../src/model'
import { audit, count, put, take, codes } from '../src/stock'
import { tickEconomy, beds, birth, cmdEconomy, place, cancel, drop } from '../src/economy'
import { evidence, tickCivic } from '../src/civic'
function base() {
  const f = {
    id: 'p',
    name: 'Test',
    color: '#eee',
    age: 1,
    god: 'g',
    temple: 't',
    state: 'Alive' as const,
    devotion: 0,
    knowledge: 0,
    tech: [],
  }
  const w: World = {
    version: 2,
    seed: 'loop',
    tick: 0,
    serial: 0,
    entities: {},
    factions: { p: f },
    events: [],
    aggression: 0,
    productivity: 1,
    abundance: 1,
  }
  const home = spawn(w, {
    id: 't',
    owner: 'p',
    home: 't',
    x: 0,
    y: 0,
    kind: 'building',
    type: 'temple',
    r: 29,
    maxHp: 1200,
  })
  const god = spawn(w, { id: 'g', owner: 'p', home: 't', x: 45, y: 0, kind: 'god', role: 'god', r: 11 })
  const seam = spawn(w, {
    x: 110,
    y: 0,
    kind: 'resource',
    type: 'O',
    r: 19,
    stock: 1800,
    surveyed: { p: true },
  })
  const ice = spawn(w, {
    x: 180,
    y: -60,
    kind: 'resource',
    type: 'I',
    r: 16,
    stock: 800,
    surveyed: { p: true },
  })
  const crystal = spawn(w, {
    x: 180,
    y: 50,
    kind: 'resource',
    type: 'X',
    r: 16,
    stock: 800,
    surveyed: { p: true },
  })
  const run = (ticks: number) => {
    for (let i = 0; i < ticks; i++) {
      w.tick++
      tickEconomy(w)
      tickCivic(w)
    }
  }
  const mine = () => expect(cmdEconomy(w, f, 'mine', { target: seam.id })).toBe('')
  return { w, f, home, god, seam, ice, crystal, run, mine }
}
function balance(w: World) {
  expect(audit(w).filter((b) => b.difference !== 0)).toEqual([])
  const all: Inventory = Object.values(w.entities).flatMap((b) => [...b.inv, ...(b.installed || [])])
  for (const g of codes) {
    const n = (key: string) => w.ledger?.[key]?.[g] || 0
    expect(count(all, g)).toBe(n('made') + n('extracted') - n('spent') - n('loss'))
  }
}
it('starts with nothing, spends eight once, reserves the sixth bed, and makes the first physical delivery', () => {
  const { w, f, god, home, mine, run } = base()
  mine()
  run(94)
  expect(count(god.inv, 'O')).toBe(8)
  expect(birth(w, god)).toBe('')
  expect(birth(w, god)).toBeTruthy()
  expect(beds(w, home)).toBe(5)
  expect(count(home.inv)).toBe(0)
  run(39)
  expect(live(w).filter((e) => e.kind === 'dot')).toHaveLength(0)
  run(1)
  const first = w.entities[w.factions.p.firstDot]
  expect(first.star).toBe(true)
  cmdEconomy(w, f, 'stop', { target: god.id })
  run(240)
  expect(count(home.inv, 'O')).toBe(4)
  expect(first.loads).toBe(1)
  expect(first.firstDelivery).toBe('t')
  balance(w)
})
it('makes compact industry and a cooled line from zero stock, without granting civic rewards', () => {
  const { w, f, god, home, mine, run } = base()
  mine()
  const build = (type: string, x: number, y: number) => expect(place(w, f, type, { x, y })).toBe('')
  build('solar', -60, 0)
  build('foundry', -30, 60)
  build('habitat', -35, -55)
  for (let i = 0; i < 480 && f.age < 2; i++) {
    if (beds(w, home) > 0) {
      birth(w, god)
      birth(w, home)
    }
    run(20)
  }
  expect(evidence(w, f, 2).ready).toBe(true)
  expect(f.age).toBe(2)
  expect(w.factions.p.firstDot).toBeTruthy()
  build('condenser', 35, 55)
  const foundry = live(w).find((b) => b.type === 'foundry')!
  expect(cmdEconomy(w, f, 'cool', { target: foundry.id, value: true })).toBe('')
  run(360 * 20)
  expect(f.age).toBe(3)
  expect(foundry.firstOperator).toBeTruthy()
  expect(foundry.firstCarrier).toBeTruthy()
  balance(w)
})
it('keeps all units, including split eligible units, in exactly one inventory', () => {
  const stock: Inventory = [{ g: 'I', n: 6, owner: 'p', origin: 'colony', via: 'turn' }]
  const a = take(stock, 'I', 3)
  const b = take(stock, 'I', 9)
  expect(count(a)).toBe(3)
  expect(count(stock)).toBe(0)
  a[0].delivered = true
  put(stock, a)
  put(stock, b)
  expect(count(stock)).toBe(6)
  expect(count(stock, 'I', (l) => !l.delivered)).toBe(3)
  expect(stock.every((l) => l.origin === 'colony' && l.via === 'turn')).toBe(true)
})
it('preserves Mine Off after a save and changes throughput with physical route length', () => {
  const trips = (distance: number) => {
    const { w, home, seam, ice, f, run } = base()
    ice.dead = true
    seam.x = distance
    spawn(w, { kind: 'dot', home: 't', owner: 'p', x: 31, y: 0 })
    const times: number[] = []
    const set = (value: number) => cmdEconomy(w, f, 'jobs', { target: home.id, job: 'Mine', value })
    set(0)
    run(300)
    expect(count(home.inv)).toBe(0)
    expect(JSON.parse(JSON.stringify(w)).entities.t.jobs.Mine).toBe(0)
    set(2)
    while (times.length < 4 && w.tick < 2000) {
      run(1)
      if (home.arrival === w.tick && home.arrivalGood === 'O') times.push(w.tick)
    }
    expect(times).toHaveLength(4)
    balance(w)
    return (times[3] - times[0]) / 3
  }
  const close = trips(55),
    normal = trips(110),
    distant = trips(210)
  expect(close).toBeLessThan(normal)
  expect(normal).toBeLessThan(distant)
  expect(normal).toBeGreaterThanOrEqual(178)
  expect(normal).toBeLessThanOrEqual(190)
})
it('returns site cargo to a cache on cancellation and releases claims on death', () => {
  const { w, home, mine, run, god, f } = base()
  mine()
  run(94)
  birth(w, god)
  run(40)
  const first = w.entities[w.factions.p.firstDot]
  run(500)
  expect(count(home.inv, 'O')).toBeGreaterThanOrEqual(8)
  expect(place(w, f, 'habitat', { x: -70, y: 0 })).toBe('')
  const site = live(w).find((b) => b.type === 'habitat')!
  for (let i = 0; i < 600 && !site.inv.length; i++) run(1)
  expect(count(site.inv, 'O')).toBe(4)
  expect(cancel(w, site)).toBe('')
  expect(site.inv).toHaveLength(0)
  expect(count(live(w).find((e) => e.kind === 'cache')!.inv)).toBe(4)
  balance(w)
  for (let i = 0; i < 600 && !first.inv.length; i++) run(1)
  expect(first.inv.length).toBeGreaterThan(0)
  drop(w, first)
  first.dead = true
  balance(w)
  const snapshot = JSON.parse(JSON.stringify(w))
  balance(snapshot)
  expect(snapshot.entities[first.id].task).toBeUndefined()
  run(100)
  expect(beds(w, home)).toBe(6)
  expect(birth(w, god)).toBe('')
  run(40)
  expect(live(w).filter((e) => e.kind === 'dot')).toHaveLength(1)
  expect(live(w).find((e) => e.kind === 'dot')!.id).not.toBe(first.id)
  balance(w)
})
it('supports exact processor ceilings at sustained feed and pauses without charging twice', () => {
  for (const [type, input, time] of [
    ['foundry', { O: 4 }, 8],
    ['mill', { C: 4 }, 8],
    ['fabricator', { A: 1, W: 1, X: 1 }, 12],
    ['forge', { A: 2, F: 1, K: 1 }, 12],
    ['plant', { F: 2, B: 1, K: 1 }, 16],
  ] as const) {
    const { w, run } = base()
    const at = { x: -70, y: 0, owner: 'p', home: 't' }
    const solar = spawn(w, { ...at, kind: 'building', type: 'solar' })
    const b = spawn(w, {
      ...at,
      kind: 'building',
      type,
      want: true,
      target: { A: [100, 200], B: [100, 200], E: [100, 200], W: [100, 200], T: [100, 200] },
    })
    const op = spawn(w, {
      ...at,
      kind: 'dot',
      role: 'operate',
      pinJob: 'Operate',
      task: { phase: 'operate', dest: b.id, n: 0, progress: 0 },
    })
    for (const [g, n] of Object.entries(input))
      b.inv.push({ g: g as Good, n: n * 10, owner: 'p', origin: 't' })
    run(1)
    expect(b.operator).toBe(op.id)
    const start = count(b.inv)
    solar.paused = true
    run(40)
    expect(b.cycle.progress).toBe(1)
    expect(count(b.inv)).toBe(start)
    solar.paused = false
    for (let i = 0; i < 30 && b.cycle.progress === 1; i++) run(1)
    expect(b.cycle.progress).toBe(2)
    run(2 * time * 20 - 2)
    expect(b.batches).toBe(2)
    expect(120 / time).toBe({ foundry: 15, mill: 15, fabricator: 10, forge: 10, plant: 7.5 }[type])
  }
})
it('salvages a completed structure exactly once and charges the balance to loss', () => {
  const { w, f, mine, god, run } = base()
  mine()
  run(132)
  expect(place(w, f, 'depot', { x: -60, y: 0 })).toBe('')
  const depot = live(w).find((b) => b.type === 'depot')!
  expect(cmdEconomy(w, f, 'assist', { target: depot.id })).toBe('')
  run(180)
  expect(depot.built).toBe(true)
  expect(count(depot.installed, 'O')).toBe(12)
  expect(count(god.inv)).toBe(0)
  expect(cancel(w, depot)).toBe('')
  expect(cancel(w, depot)).toBeTruthy()
  expect(count(live(w).find((e) => e.kind === 'cache')!.inv, 'O')).toBe(7)
  expect(w.ledger.loss.O).toBe(5)
  balance(w)
})
it('banks only local surplus, discharges into a blackout and suspends the lower-priority load first', () => {
  const { w, run } = base()
  const point = { x: -100, y: 0, owner: 'p', home: 't', kind: 'building' as const }
  const solar = spawn(w, { ...point, type: 'solar' })
  const bank = spawn(w, { ...point, type: 'accumulator' })
  const high = spawn(w, { ...point, type: 'assembly', priority: 4 })
  const low = spawn(w, { ...point, type: 'tower', priority: 1 })
  run(20)
  expect(bank.charge).toBeCloseTo(1)
  expect(high.powered && low.powered).toBe(true)
  solar.paused = true
  run(1)
  expect(bank.charge).toBeCloseTo(0.45)
  run(1)
  expect(high.powered).toBe(true)
  expect(low.powered).toBe(false)
  expect(bank.charge).toBeCloseTo(0.05)
  run(1)
  expect(high.powered).toBe(false)
  expect(bank.charge).toBeCloseTo(0.05)
  solar.paused = false
  run(1)
  expect(bank.charge).toBeCloseTo(0.1)
})

it('reserves a manual pickup, requires a physical dock and moves the same ore back', () => {
  const { w, f, home, run, mine, god } = base()
  mine()
  run(104)
  const n = count(god.inv, 'O')
  expect(n).toBeGreaterThan(0)
  expect(cmdEconomy(w, f, 'unload', { target: home.id })).toBe('')
  run(80)
  expect(count(home.inv, 'O')).toBe(n)
  expect(cmdEconomy(w, f, 'loadShip', { target: home.id, g: 'O' })).toBe('')
  run(10)
  expect(count(god.inv)).toBe(0)
  expect(birth(w, home)).toBeTruthy()
  run(40)
  expect(count(god.inv)).toBe(n)
  expect(count(home.inv)).toBe(0)
  balance(w)
})
