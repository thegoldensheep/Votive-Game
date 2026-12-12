import { expect, it } from 'vitest'
import { createWorld, command, step } from '../src/sim'
import { spawn, live } from '../src/model'
import { count } from '../src/stock'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { panelSteward, tickSteward } from '../src/steward'
import { siteStaff } from '../src/civicPanel'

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

it('assigns only the inspected hall, rechecks paused orders and never releases another hall’s researcher', () => {
  const { w, t, building, dot } = fixture()
  const east = building('hall', 70), west = building('hall', -70)
  const first = dot('First'), best = dot('Near west'), remote = dot('Remote')
  best.x = -68
  remote.home = building('hub').id
  const post = { target: t.id, site: west.id, job: 'Research', delta: 1 }
  expect(command(w, 'workforce', { ...post, worker: remote.id })).toMatch(/civilian/)
  t.reserve = 2
  expect(command(w, 'workforce', post)).toMatch(/reserve/)
  t.reserve = 0
  west.paused = true
  expect(command(w, 'workforce', post)).toMatch(/Resume/)
  west.paused = false
  west.powered = false
  expect(command(w, 'workforce', post)).toMatch(/power/)
  west.powered = true
  w.plans.push({ type: 'workforce', p: { ...post, worker: first.id } })
  expect(command(w, 'workforce', post)).toBe('')
  expect(best.civicHost).toBe(west.id)
  expect(command(w, 'workforce', { ...post, site: east.id, worker: best.id, delta: -1 })).toMatch(/matching/)
  step(w)
  expect(first.civicHost).toBeUndefined()
  expect(best.civicHost).toBe(west.id)
  expect(command(w, 'workforce', { ...post, worker: best.id, delta: -1 })).toBe('')
  expect(best.role).toBe('auto')
})

it('shows only eligible candidates and cancels the exact study reservation without losing cargo', () => {
  const { w, f, t, building, dot, ore } = fixture()
  const hall = building('hall'), courier = dot('Carrier')
  courier.inv = [ore(2)]
  dot('Under orders').manual = { kind: 'hold' }
  dot('Locked').pinJob = 'Mine'
  const view = { choosingStaff: 'study' + hall.id, chosenWorker: courier.id }
  const ui = () => siteStaff({ w, f, e: hall, selected: hall.id, city: t, panel: 'inspect', view, q: '', filter: '' }, 'study')
  const post = { target: t.id, site: hall.id, job: 'Research', delta: 1, worker: courier.id }
  expect(ui()).toContain('Assign Carrier')
  expect(ui()).toContain('after delivery')
  expect(ui()).not.toMatch(/Under orders|Locked/)
  expect(command(w, 'workforce', post)).toBe('')
  expect(ui()).toContain('Finishing delivery')
  expect(ui()).toContain('Researchers · 1/1')
  expect(command(w, 'workforce', { ...post, site: t.id, delta: -1 })).toMatch(/matching/)
  expect(command(w, 'workforce', { ...post, delta: -1 })).toBe('')
  expect(courier.nextPost).toBeUndefined()
  expect(count(courier.inv)).toBe(2)
})

it('targets a specific production line, prayer court or active project with the existing orders', () => {
  const { w, f, t, building, dot } = fixture()
  const line = building('foundry'), court = building('court'), assembly = building('assembly')
  const d = dot('Vera')
  const post = (site: string, job: string, delta = 1) =>
    command(w, 'workforce', { site, job, worker: d.id, target: t.id, delta })
  expect(post(line.id, 'Operate')).toBe('')
  expect(d.manual).toEqual({ kind: 'operate', target: line.id })
  expect(post(line.id, 'Operate', -1)).toBe('')
  expect(d.manual).toBeUndefined()
  expect(post(court.id, 'Pray')).toBe('')
  expect(d.civicHost).toBe(court.id)
  expect(post(court.id, 'Pray', -1)).toBe('')
  f.age = 5
  expect(post(assembly.id, 'Build')).toMatch(/Start a work/)
  w.landmarks = [{ host: assembly.id, stage: 0, owner: 'p' }]
  expect(post(assembly.id, 'Build')).toBe('')
  expect(d.role).toBe('project')
  expect(d.civicHost).toBe(assembly.id)
  expect(post(assembly.id, 'Build', -1)).toBe('')
  expect(d.role).toBe('auto')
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
