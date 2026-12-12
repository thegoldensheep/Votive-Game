import { expect, it } from 'vitest'
import { command, createWorld } from '../src/sim'
import { dist, live, spawn, type World } from '../src/model'
import { audit, count, record } from '../src/stock'
import { tickEconomy } from '../src/economy'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { populate } from '../src/regions'

const homeField = (w: World) =>
  live(w).filter(e => e.kind === 'resource' && e.home === w.factions.p.temple)

it('seeds twelve visible resources while keeping the first iron trip and northern copper accessible', () => {
  for (let i = 0; i < 80; i++) {
    const w = createWorld({ seed: 'metals' + i })
    const t = w.entities[w.factions.p.temple], field = homeField(w)
    expect(field.map(e => e.type).sort().join('')).toBe('CCIIOOOORXXZ')
    expect(field.every(e => e.seen.p === 0 && dist(t, e) <= 360)).toBe(true)
    expect(field.every(e => field.every(d => d === e || dist(d, e) > d.r + e.r + 12))).toBe(true)
    const first = field.sort((a, b) => dist(a, t) - dist(b, t))[0]
    expect(first.id).toBe('d0,0:1')
    expect(dist(t, first)).toBeGreaterThanOrEqual(90)
    expect(dist(t, first)).toBeLessThanOrEqual(130)
    populate(w, 0, -1)
    const north = { x: 0, y: -1024 }
    expect(live(w).some(e => e.type === 'C' && dist(e, north) < 340 && e.regen > 0)).toBe(true)
    expect(live(w).some(e => e.type === 'R' && dist(e, north) < 350 && e.cap > 16)).toBe(true)
  }
})

it('requires both the age and the right survey for each kind of mining', () => {
  const w = createWorld(), f = w.factions.p
  for (const [type, age] of [['C', 2], ['X', 2], ['R', 3], ['Z', 3]] as const) {
    const e = homeField(w).find(d => d.type === type)!
    const mine = () => command(w, 'mine', { target: e.id })
    f.age = age
    if (type !== 'C') expect(mine()).toBeTruthy()
    else expect(e.surveyed.p).toBe(true)
    e.surveyed.p = true
    f.age--
    expect(mine()).toBeTruthy()
    f.age++
    expect(mine()).toBe('')
  }
})

it('does not gather or spend scarce resources speculatively', () => {
  const w = createWorld(), f = w.factions.p, t = w.entities[f.temple]
  f.age = 4
  const at = { owner: f.id, home: t.id, x: -60, y: 0 }
  const ember = homeField(w).find(e => e.type === 'R')!
  ember.surveyed.p = true
  spawn(w, { ...at, kind: 'building', type: 'solar' })
  const forge = spawn(w, { ...at, kind: 'building', type: 'forge' })
  for (let i = 0; i < 8; i++) spawn(w, { ...at, kind: 'dot' })
  for (const g of ['A', 'K', 'F'] as const) t.inv.push({ g, owner: f.id, origin: t.id, n: 5 })
  record(w, t.inv, 'made', 'fixture')
  const run = (n: number) => {
    for (let i = 0; i < n; i++) {
      w.tick++
      tickEconomy(w)
    }
  }
  run(400)
  expect(count(forge.inv)).toBe(0)
  expect(ember.stock).toBe(ember.cap)
  t.request = { R: 2, T: 2 }
  run(1500)
  expect(count(t.inv, 'R')).toBe(2)
  expect(ember.stock).toBe(ember.cap - 2)
  expect(count(t.inv, 'T')).toBe(2)
  expect(count(t.inv, 'F')).toBe(4)
  expect(forge.batches).toBe(1)
  expect(audit(w).filter(a => a.difference !== 0)).toEqual([])
})

it('migrates v1 without replacing deposits, disturbing a cycle or repricing work in progress', () => {
  const w = createWorld(), f = w.factions.p
  w.version = 1
  f.charge = 37
  const first = w.entities['d0,0:1']
  first.stock = 14
  const occupied = w.entities['d0,0:5']
  for (const e of live(w)) if (e.kind === 'resource' && +e.id.split(':')[1] > 4) delete w.entities[e.id]
  const at = { owner: f.id, home: f.temple, x: occupied.x, y: occupied.y, kind: 'building' as const }
  const site = spawn(w, { ...at, type: 'dock', built: false, r: 19 })
  const machine = spawn(w, {
    ...at, x: 65, type: 'fabricator', upgrading: 'rapid',
    cycle: { progress: 70, duration: 240, inputs: [{ g: 'A', n: 2, owner: f.id, origin: f.temple }] },
  })
  w.landmarks = [{ i: 1, stage: 1, work: 360 }]
  const data = JSON.stringify({ format: 'votive', version: 1, world: w, view: { follow: f.god } })
  const upgraded = decodeSnapshot(data)
  expect(upgraded.version).toBe(2)
  const next = upgraded.world
  expect(next.factions.p.charge).toBe(37)
  expect(next.factions.p.controlled).toBe(f.god)
  expect(next.entities[first.id]).toEqual(first)
  expect(homeField(next)).toHaveLength(12)
  expect(dist(next.entities[occupied.id], site)).toBeGreaterThan(site.r + occupied.r)
  expect(next.entities[site.id].constructionCost).toEqual({ O: 18, A: 8, B: 4 })
  expect(next.entities[machine.id].refitCost).toEqual({ A: 4, B: 2 })
  expect(next.entities[machine.id].cycle).toEqual(machine.cycle)
  expect(next.landmarks[0].legacyBill.A).toBe(240)
  expect(decodeSnapshot(encodeSnapshot(next, upgraded.view))).toEqual(upgraded)
})
