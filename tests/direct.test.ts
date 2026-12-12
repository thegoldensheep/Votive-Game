import { expect, it } from 'vitest'
import { command, createWorld } from '../src/sim'
import { Entity, live, spawn, World } from '../src/model'
import { canDirect, room, tickEconomy } from '../src/economy'
import { canPost } from '../src/civic'
import { candidates as explorers } from '../src/frontier'
import { candidates as recruits } from '../src/companies'
import { audit, count, put, record } from '../src/stock'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'

function setup() {
  const w = createWorld({ seed: 'manual', aggression: 0 })
  const f = w.factions.p
  const t = w.entities[f.temple]
  const ore = live(w).find((e) => e.type === 'O' && e.surveyed?.p)!
  const add = (props: Partial<Entity> = {}) =>
    spawn(w, { x: 12, y: 8, kind: 'dot', home: t.id, owner: 'p', ...props })
  const worker = add()
  const order = (kind: string, target?: Entity) =>
    command(w, 'dotOrder', { actor: worker.id, kind, target: target?.id })
  function stock(e: Entity, n: number) {
    const loads = [{ owner: f.id, origin: t.id, g: 'O' as const, n, local: true }]
    put(e.inv, loads)
    record(w, loads, 'extracted', worker.id)
  }
  return { w, f, t, worker, ore, add, order, stock }
}

function tick(w: World, n: number) {
  for (let i = 0; i < n; i++) {
    w.tick++
    tickEconomy(w)
  }
}

it('moves and holds through selection changes, and does not volunteer while under orders', () => {
  const { w, f, t, worker, order } = setup()
  expect(command(w, 'control', { target: worker.id })).toEqual('')
  expect(command(w, 'dotOrder', { actor: worker.id, kind: 'move', x: 80, y: -20 })).toEqual('')
  expect(command(w, 'control', { target: f.god })).toEqual('')
  tick(w, 220)
  expect(worker).toMatchObject({ x: 80, y: -20, manual: { kind: 'hold' } })
  expect(worker.task).toBeUndefined()
  expect(canPost(worker)).toBe(false)
  expect(explorers(w, t)).not.toContain(worker)
  expect(recruits(w, t)).not.toContain(worker)
  expect(order('auto')).toEqual('')
  tick(w, 10)
  expect(worker.manual).toBeUndefined()
  expect(worker.task?.phase).toBe('mine')
})

it('repeats surveyed mining to the closest storage across resume, even above normal stock targets', () => {
  const { w, t, worker, ore, add, order } = setup()
  const depot = add({ kind: 'building', type: 'depot', x: ore.x + 45, y: ore.y, r: 14 })
  expect(order('mine', ore)).toEqual('')
  tick(w, 60)
  const resumed = decodeSnapshot(encodeSnapshot(w)).world
  for (const world of [w, resumed]) {
    tick(world, 2400)
    expect(count(world.entities[depot.id].inv, 'O')).toBeGreaterThan(32)
    expect(count(world.entities[t.id].inv)).toBe(0)
    expect(world.entities[worker.id].manual.kind).toBe('mine')
    expect(audit(world).every((row) => row.difference === 0)).toBe(true)
  }
  expect(w.entities[worker.id]).toEqual(resumed.entities[worker.id])
})

it('redirects loaded workers without duplicating goods or overbooking a full store', () => {
  const { w, t, worker, ore, add, order, stock } = setup()
  stock(t, 76)
  stock(worker, 4)
  const other = add()
  expect(order('deliver', t)).toBe('')
  expect(room(w, t)).toBe(0)
  expect(command(w, 'dotOrder', { actor: other.id, kind: 'mine', target: ore.id })).toBe('')
  expect(other.status).toMatch(/Storage full/)
  expect(command(w, 'dotOrder', { actor: worker.id, kind: 'move', x: 90, y: 90 })).toBe('')
  expect(room(w, t)).toBe(4)
  tick(w, 80)
  expect(count(worker.inv)).toBe(4)
  expect(other.task?.dest).toBe(t.id)
  const depot = add({ kind: 'building', type: 'depot' })
  expect(order('deliver', depot)).toBe('')
  tick(w, 140)
  expect(worker.manual.kind).toBe('hold')
  expect(count(depot.inv)).toBe(4)
  expect(count(t.inv)).toBe(80)
  expect(audit(w).every((row) => row.difference === 0)).toBe(true)
})

it('fetches and builds from real stock, then keeps a manually operated line staffed across blackouts', () => {
  const { w, t, worker, add, order, stock } = setup()
  const site = add({ x: 60, kind: 'building', type: 'solar', built: false })
  stock(t, 14)
  expect(order('build', site)).toBe('')
  tick(w, 760)
  expect(site.built).toBe(true)
  expect(count(site.installed)).toBe(14)
  expect(count(t.inv)).toBe(0)
  expect(worker.manual.kind).toBe('hold')
  const machine = add({ kind: 'building', type: 'foundry' })
  site.paused = true
  stock(machine, 4)
  expect(order('operate', machine)).toBe('')
  tick(w, 150)
  expect(worker.status).toMatch(/power/)
  expect(machine.batches).toBeUndefined()
  site.paused = false
  tick(w, 190)
  expect(machine.firstOperator).toBe(worker.id)
  expect(machine.batches).toBe(1)
  expect(worker.manual.kind).toBe('operate')
  expect(audit(w).every((row) => row.difference === 0)).toBe(true)
})

it('rejects inaccessible targets without abandoning the old order, and protects dedicated workers', () => {
  const { w, f, worker, ore, order } = setup()
  expect(order('mine', ore)).toEqual('')
  const held = worker.task
  const crystal = live(w).find((e) => e.type === 'X')!
  crystal.surveyed.p = true
  expect(order('mine', crystal)).toBeTruthy()
  expect(order('deliver', w.entities[w.factions.r1.temple])).toBeTruthy()
  expect(command(w, 'dotOrder', { actor: worker.id, kind: 'move' })).toBeTruthy()
  expect(worker.task).toBe(held)
  expect(order('auto')).toBe('')
  for (const role of ['study', 'pray', 'project', 'training', 'soldier', 'route', 'offering']) {
    worker.role = role
    expect(canDirect(worker)).toBe(false)
    expect(order('mine', ore)).toBeTruthy()
  }
  worker.role = 'auto'
  worker.draft = { ground: f.temple }
  expect(order('mine', ore)).toBeTruthy()
})

it('reserves only extractable material on a nearly empty seam and resumes after replenishment', () => {
  const { w, worker, ore, t, add, order } = setup()
  const other = add()
  ore.stock = 1
  expect(order('mine', ore)).toBe('')
  expect(worker.task.n).toBe(1)
  expect(command(w, 'dotOrder', { actor: other.id, kind: 'mine', target: ore.id })).toBe('')
  expect(other.task).toBeUndefined()
  tick(w, 200)
  expect(count(t.inv, 'O')).toBe(1)
  expect(worker.status).toMatch(/replenishment/)
  ore.stock = 8
  tick(w, 10)
  expect(worker.task.n).toBe(4)
  expect(other.task.n).toBe(4)
})

it('redirects cancelled construction to a hold without losing collected materials', () => {
  const { w, worker, t, add, order, stock } = setup()
  const site = add({ x: 160, kind: 'building', type: 'solar', built: false })
  stock(t, 14)
  expect(order('build', site)).toBe('')
  tick(w, 26)
  expect(count(worker.inv)).toBe(4)
  expect(command(w, 'cancel', { target: site.id })).toBe('')
  tick(w, 20)
  expect(worker.manual.kind).toBe('hold')
  expect(worker.task).toBeUndefined()
  expect(count(worker.inv)).toBe(4)
  expect(order('auto')).toBe('')
  tick(w, 50)
  expect(count(t.inv)).toBe(14)
  expect(audit(w).every((row) => row.difference === 0)).toBe(true)
})
