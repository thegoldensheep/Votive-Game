import { expect, it } from 'vitest'
import { createWorld, command, step } from '../src/sim'
import { spawn, live } from '../src/model'
import { count } from '../src/stock'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { panelSteward, tickSteward } from '../src/steward'

function fixture() {
  const w = createWorld({ seed: 'assembly', aggression: 0 })
  const f = w.factions.p
  const t = w.entities[f.temple]
  const resident = { owner: f.id, home: t.id, x: 40, y: 0 }
  const dot = (name: string) => spawn(w, { ...resident, kind: 'dot', name, maxHp: 12 })
  const building = (type: string, x = 55) =>
    spawn(w, { ...resident, kind: 'building', type, x, name: type, r: 10 })
  const staff = (job: string, delta = 1, worker?: string, confirmed?: boolean) =>
    command(w, 'workforce', { target: t.id, job, delta, worker, confirmed })
  const ui = (e = t, view = {}, panel = 'labor') =>
    panelSteward({ w, f, city: t, e, selected: e.id, view, q: '', filter: '', panel })
  const ore = (n: number) => ({ n, g: 'O' as const, origin: t.id, owner: f.id })
  return { w, f, t, dot, building, staff, ui, ore }
}

it('dedicates real workers, favoring the closest idle civilian, and leaves reserves and manual orders alone', () => {
  const { w, t, dot, staff, ui, building } = fixture()
  const manual = dot('Captain'),
    busy = dot('Miner'),
    far = dot('Traveler'),
    near = dot('Ada')
  manual.manual = { kind: 'hold' }
  busy.task = { phase: 'mine' }
  busy.role = 'mine'
  far.x = 100
  t.reserve = 2
  expect(staff('Mine')).toBe('')
  expect(near.pinJob).toBe('Mine')
  expect(staff('Haul')).toMatch(/reserve/)
  expect(staff('Mine', -1)).toBe('')
  expect(staff('Build', 1, manual.id)).toBeTruthy()
  expect(staff('Operate', 1, far.id)).toMatch(/powered post/)
  building('foundry')
  expect(ui()).toContain('15 alloy/min')
  expect(staff('Operate', 1, far.id)).toBe('')
  expect(ui(far)).toContain('Unlock job')
  expect(ui(t)).toContain('Add Research')
  expect(command(w, 'workforce', { target: t.id, job: 'bad', delta: 1 })).toBeTruthy()
  expect(staff('Operate', -1, far.id)).toBe('')
  expect(manual.manual.kind).toBe('hold')
  expect(busy.task.phase).toBe('mine')
})

it('reserves civic seats while in transit and posts the actual carrier after unloading and reloading a save', () => {
  const { w, t, dot, staff, ore } = fixture()
  const carrier = dot('Vale')
  carrier.inv = [ore(4)]
  const other = dot('Another')
  expect(staff('Research', 1, carrier.id)).toBe('')
  expect(staff('Research')).toMatch(/post/)
  expect(command(w, 'study', { target: other.id })).toMatch(/free local places/)
  expect(carrier.inv).toHaveLength(1)
  const next = decodeSnapshot(encodeSnapshot(w)).world
  for (let i = 0; i < 80; i++) step(next)
  expect(next.entities[carrier.id].role).toBe('study')
  expect(count(next.entities[t.id].inv, 'O')).toBeGreaterThanOrEqual(4)
  expect(command(next, 'workforce', { target: t.id, job: 'Research', delta: -1 })).toBe('')
  expect(next.entities[carrier.id].role).toBe('auto')
})

it('assigns actual temple prayers in Age I and releases them', () => {
  const { w, f, dot, staff, ui } = fixture()
  f.charge = 0
  const d = dot('Vera')
  expect(ui()).toContain('0 → 2 mana/s')
  expect(staff('Pray')).toBe('')
  for (let i = 0; i < 60; i++) step(w)
  expect(d.civicHost).toBe(f.temple)
  expect(f.charge).toBeGreaterThan(0)
  expect(f.devotion).toBe(0)
  expect(staff('Pray', -1, d.id)).toBe('')
  expect(d.role).toBe('auto')
})

it('requires explicit confirmation before drafting and allows return through the temple after power loss', () => {
  const { w, f, t, dot, staff, ui, building } = fixture()
  f.age = 2
  const g = building('training')
  const d = dot('Ada')
  g.inv = [{ n: 2, owner: f.id, origin: t.id, g: 'A' }]
  const sun = building('solar', 110)
  expect(staff('Military', 1, d.id)).toMatch(/Review/)
  expect(ui(t, { draftWorker: d.id })).toContain('Confirm enlistment')
  expect(staff('Military', 1, d.id, true)).toBe('')
  expect(staff('Military', 1, d.id, true)).toBeTruthy()
  for (let i = 0; i < 270; i++) step(w)
  expect(d.role).toBe('soldier')
  sun.paused = true
  step(w)
  expect(staff('Military', -1)).toBe('')
  expect(d.service.ground).toBe(t.id)
  for (let i = 0; i < 180; i++) step(w)
  expect(d.company).toBeUndefined()
  expect(d.maxHp).toBe(12)
})

it('coordinates workshops with other fabricators, honors reserves, and pauses without double-spending', () => {
  const { w, t, f, building, dot, ui, ore } = fixture()
  f.age = 2
  dot('First')
  const a = building('workshop'),
    b = building('workshop', 95)
  a.inv = [ore(8)]
  b.inv = [ore(8)]
  t.inv = [ore(8)]
  const sun = building('solar', 125)
  expect(command(w, 'census', { target: t.id, value: 2 })).toBe('')
  for (const line of [a, b]) {
    expect(ui(line, {}, 'inspect')).toContain('Auto-create dots · Off')
    expect(command(w, 'autoBirth', { target: line.id, value: true })).toBe('')
  }
  t.keepOre = 17
  tickSteward(w)
  expect(a.fab || b.fab || t.fab).toBeUndefined()
  expect(ui(a, {}, 'inspect')).toContain('in reserve')
  t.keepOre = 16
  tickSteward(w)
  expect(a.fab).toBeTruthy()
  expect(b.fab || t.fab).toBeUndefined()
  expect(count(a.inv)).toBe(0)
  sun.paused = true
  for (let i = 0; i < 40; i++) step(w)
  expect(a.fab.progress).toBe(0)
  expect(b.fab || t.fab).toBeUndefined()
  expect(command(w, 'autoBirth', { target: a.id, value: false })).toBe('')
  sun.paused = false
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  for (let i = 0; i < 190; i++) step(copy)
  expect(live(copy, f.id).filter((e) => e.kind === 'dot')).toHaveLength(2)
  expect(copy.entities[a.id].fab).toBeUndefined()
  expect(copy.entities[b.id].autoBirth).toBe(true)
  expect(copy.entities[a.id].autoBirth).toBe(false)
})

it('replaces the pioneer birth instruction when a hub gets a shared population target', () => {
  const { w, f, building, ore, dot } = fixture()
  f.age = 4
  const hub = building('hub', 1200)
  hub.home = hub.id
  hub.autoStart = true
  hub.inv = [ore(8)]
  dot('Settler').home = hub.id
  expect(command(w, 'census', { target: hub.id, value: 1 })).toBe('')
  expect(command(w, 'hubBirth', { target: hub.id })).toBeTruthy()
  for (let i = 0; i < 100; i++) step(w)
  expect(hub.fab).toBeUndefined()
  expect(count(hub.inv)).toBe(8)
})

it('allows a remote civilian to travel for living prayer without creating a new temple', () => {
  const { w, f, building, dot } = fixture()
  const hub = building('hub', 1200)
  hub.home = hub.id
  const traveler = dot('Pioneer')
  traveler.home = hub.id
  traveler.x = hub.x
  f.charge = 0
  expect(command(w, 'workforce', { target: hub.id, job: 'Pray', delta: 1 })).toBe('')
  expect(traveler.civicHost).toBe(f.temple)
  for (let i = 0; i < 60; i++) step(w)
  expect(f.charge).toBe(0)
  for (let i = 0; i < 440; i++) step(w)
  expect(f.charge).toBeGreaterThan(0)
  expect(traveler.home).toBe(hub.id)
})
