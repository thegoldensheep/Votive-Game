import { expect, it } from 'vitest'
import { faith, science } from '../src/curriculum'
import { spawn, type Entity, type Good } from '../src/model'
import { validNetwork } from '../src/network'
import { available, stored } from '../src/production'
import { crystalBudget, crystalNeeds } from '../src/progression'
import { projectList } from '../src/projectPanels'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { previewUpgrades } from '../src/upgradePreview'
import { worldWithoutConstruction } from './fixtures'

function settlement() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  const home = w.entities[f.temple]
  f.autoSpawn = false
  command(w, 'hold')
  const base = { owner: 'p', home: f.temple, x: 0, y: 0 }
  const building = (x: number, type = 'storehouse') => spawn(w, { ...base, kind: 'building', type, x })
  const worker = () => spawn(w, { ...base, kind: 'dot' })
  const order = (actor: Entity, source: Entity, target: Entity, good: Good = 'Fe') => ({
    actor: actor.id, center: { x: 0, y: 0 }, radius: 250, expectedRevision: actor.assignment?.revision,
    actions: [{ kind: 'haul', id: 'haul', source: source.id, target: target.id, good }],
  })
  const route = (source: Entity, target: Entity, overflow?: Entity) => ({
    source: source.id, target: target.id, priority: 2, good: 'Fe', supply: 4, overflow: overflow?.id,
  })
  return { w, f, home, building, worker, order, route }
}

it('11 · checks both directions across dots, routes, and paused previews, replacing the edited path', () => {
  const { w, home, building, worker, order, route } = settlement()
  const box = building(85), a = worker(), b = worker()
  const first = { type: 'setAssignment', p: order(a, home, box) }
  const preview = previewUpgrades(w, [first])
  expect(command(preview, 'setAssignment', order(b, box, home))).toMatch(/circular/)
  expect(command(preview, 'networkRoute', route(box, home))).toMatch(/circulate/)
  expect(a.assignment).toBeUndefined()
  expect(command(w, first.type, first.p)).toBe('')
  expect(command(w, 'setAssignment', order(b, box, home))).toMatch(/circular/)
  expect(command(w, 'setAssignment', order(a, box, home))).toBe('')
  expect(command(w, 'setAssignment', order(b, home, box, 'O'))).toBe('')
  const plant = building(130, 'ironPlant')
  expect(command(w, 'setAssignment', order(a, box, plant, 'O'))).toBe('')
  expect(command(w, 'setAssignment', order(b, plant, box))).toBe('')
  expect(validNetwork(w)).toBe(true)
})

it('11 · includes suspended overflow in indirect loops, regardless of which leg was added last', () => {
  const { w, f, home, building, worker, order, route } = settlement()
  const box = building(80), extra = building(140), end = building(175)
  building(-80, 'hall').fit = 'logistics'
  const a = worker(), b = worker()
  expect(command(w, 'setAssignment', order(a, end, home))).toBe('')
  expect(command(w, 'setAssignment', order(b, extra, end))).toBe('')
  expect(command(w, 'networkRoute', route(home, box, extra))).toMatch(/circulate/)
  expect(command(w, 'clearAssignment', { actor: b.id, expectedRevision: b.assignment!.revision, confirm: true })).toBe('')
  expect(command(w, 'networkRoute', route(home, box, extra))).toBe('')
  expect(command(w, 'networkChange', { id: f.network!.routes[0].id, suspended: true })).toBe('')
  expect(command(w, 'setAssignment', order(b, extra, end))).toMatch(/circular/)
})

it('11 · repairs old mixed loops without discarding unrelated work, history, or loaded cargo', () => {
  const { w, f, home, worker, building, order, route } = settlement()
  const box = building(120), d = worker()
  expect(command(w, 'networkRoute', route(home, box))).toBe('')
  const area = order(d, box, home)
  const second = { id: 'carry', kind: 'deliver' as const, target: box.id, good: 'Cu' as const }
  d.assignment = {
    revision: ++w.serial, actions: [{ ...area.actions[0], kind: 'haul' }, second],
    radius: area.radius, center: area.center, lastRun: [0, 0], activeActionId: 'haul',
  }
  d.task = { kind: 'unload', target: home.id, good: 'Fe' }
  d.inv.Fe = 4
  expect(() => encodeSnapshot(w)).toThrow(/network/)
  w.revision = 8
  const restored = decodeSnapshot(encodeSnapshot(w)).world
  const saved = restored.entities[d.id]
  expect(saved.assignment?.actions).toEqual([second])
  expect(saved.assignment?.lastRun).toEqual([0])
  expect(saved.task).toBeUndefined()
  expect(saved.inv.Fe).toBe(4)
  expect(restored.factions.p.network).toEqual(f.network)
  expect(restored.events[0].text).toMatch(/circular/)
  expect(decodeSnapshot(encodeSnapshot(restored)).world).toEqual(restored)
})

it('11 · credits a genuine Keep deficit but gives no AP for shuffling surplus between stores', () => {
  const { w, home, worker, building, order } = settlement()
  const box = building(45), d = worker()
  home.inv.Fe = 8
  expect(command(w, 'setAssignment', order(d, home, box))).toBe('')
  step(w, 150)
  expect(box.inv.Fe).toBe(8)
  expect(d.growth?.ap.strength ?? 0).toBe(0)
  expect(command(w, 'networkKeep', { target: box.id, good: 'Fe', count: 12 })).toBe('')
  home.inv.Fe = 8
  step(w, 150)
  expect(box.inv.Fe).toBe(16)
  expect(d.growth?.ap.strength).toBe(1)
})

function researchTown() {
  const town = settlement()
  const { w, f, worker, home, building } = town
  f.age = 2
  f.gift = 'scholar'
  for (const [id, def] of Object.entries({ ...faith, ...science })) f.levels[id] = def.costs.length
  delete f.levels.haste
  delete f.levels.renewal
  f.levels.speed = 1
  const staff = (post: Entity) => Object.assign(worker(), {
    level: 4, dotType: post === home ? 'faith' : 'scientist', seated: true, post: post.id, seat: 0,
  })
  staff(home)
  const hall = building(90, 'hall')
  hall.branch = 'industrial'
  staff(hall)
  home.inv.Orange = 5
  expect(command(w, 'queueProject', { target: home.id, id: 'renewal', tier: 1 })).toBe('')
  return { ...town, hall, staff }
}

it('12 · holds a partial fee across all idle staff and starts Renewal on the sixth delivery', () => {
  const { w, home, f, hall, worker, building } = researchTown()
  step(w, 301)
  expect(home.inv.Orange).toBe(5)
  expect(f.progress.haste).toBeUndefined()
  expect(hall.project).toBeUndefined()
  expect(crystalNeeds(w)).toEqual({ Orange: 1 })
  expect(projectList(w, 'research', hall.id)).toContain('5/6 reserved for queued projects · 0 spendable')
  const plant = building(60, 'orangePlant')
  plant.inv.Orange = 1
  worker()
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy, 120)
  expect(copy.factions.p.ponder).toBe('renewal')
  expect(copy.entities[home.id].inv.Orange).toBe(0)
  expect(copy.factions.p.progress.renewal).toBeGreaterThan(0)
})

it('12 · counts a shared fee once and recalculates immediately after Keep, pause, or removal', () => {
  const { w, home, hall, building, staff } = researchTown()
  const other = building(150, 'hall')
  other.branch = 'industrial'
  staff(other)
  expect(command(w, 'queueProject', { all: true, id: 'speed', tier: 2 })).toBe('')
  expect(command(w, 'networkKeep', { target: home.id, good: 'Orange', count: 1 })).toBe('')
  expect(crystalBudget(w).get('Orange')).toEqual({ required: 9, held: 4, free: 0 })
  step(w)
  expect(home.inv.Orange).toBe(5)
  expect(command(w, 'projectAuto', { target: home.id, enabled: false })).toBe('')
  expect(crystalBudget(w).get('Orange')).toEqual({ required: 3, held: 3, free: 1 })
  expect(command(w, 'projectAuto', { target: home.id, enabled: true })).toBe('')
  expect(command(w, 'editProjectQueue', { target: home.id, index: 0, edit: 'remove', id: 'renewal', tier: 1 })).toBe('')
  step(w)
  expect([hall.project, other.project]).toEqual(['speed', 'speed'])
  expect(home.inv.Orange).toBe(2)
  expect(crystalBudget(w).size).toBe(0)
})

it('27 · protects a relocated First Offering before another command, in previews, and after a reload', () => {
  const { w, home, worker, building } = settlement()
  const store = building(55)
  store.inv.Fe = 4
  worker()
  worker()
  worker()
  const plans = [
    { type: 'work', p: { op: 'offer' } },
    { type: 'deleteBuilding', p: { target: store.id, confirm: true } },
    { type: 'birth', p: {} },
  ]
  const preview = previewUpgrades(w, plans)
  expect(preview.entities[home.id].inv.Fe).toBe(4)
  expect(available(preview.entities[home.id], 'Fe')).toBe(0)
  expect(store.inv.Fe).toBe(4)
  for (const plan of plans.slice(0, 2)) expect(command(w, plan.type, plan.p)).toBe('')
  const saved = decodeSnapshot(encodeSnapshot(w)).world
  for (const run of [w, saved]) {
    expect(stored(run, 'Fe')).toBe(0)
    expect(command(run, 'birth')).toMatch(/iron/)
    expect(run.entities[home.id].inv.Fe).toBe(4)
    expect(command(run, 'work', { op: 'cancel', site: 'exchange' })).toBe('')
    expect(stored(run, 'Fe')).toBe(4)
    expect(command(run, 'birth')).toBe('')
  }
})

it('27 · a deposit received late in the economy tick stays pledged before automatic births', () => {
  const { w, f, home, worker } = settlement()
  const carrier = worker()
  carrier.inv.Fe = 4
  worker()
  worker()
  expect(command(w, 'setAssignment', {
    actor: carrier.id, center: { x: 0, y: 0 }, radius: 50,
    actions: [{ id: 'drop', kind: 'deliver', good: 'Fe', target: home.id }],
  })).toBe('')
  expect(command(w, 'work', { op: 'offer' })).toBe('')
  f.autoSpawn = true
  step(w, 5)
  expect(home.inv.Fe).toBe(4)
  expect(stored(w, 'Fe')).toBe(0)
  expect(f.lastSpawn).toBeNull()
  step(w)
  expect(w.entities[f.work!.jobs[0].crew[0]].inv.Fe).toBe(4)
})
