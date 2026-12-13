import { expect, it } from 'vitest'
import { previewUpgrades } from '../src/upgradePreview'
import { createWorld, command } from '../src/sim'
import { spawn } from '../src/model'

it('previews consecutive tiers and queue edits while paused without spending or changing the save', () => {
  const w = createWorld()
  const f = w.factions.p
  const target = spawn(w, { kind: 'building', type: 'storehouse', x: 75, y: 0, owner: 'p' }).id
  f.levels.storage = 3
  const orders = [
    { type: 'upgrade', p: { target, key: 'storage', tier: 1 } },
    { type: 'queueUpgrade', p: { target, key: 'storage', tier: 2 } },
    { type: 'queueUpgrade', p: { target, key: 'storage', tier: 3 } },
    { type: 'ponder', p: { id: 'reservoir' } },
    { type: 'queueProject', p: { target: f.temple, id: 'reservoir', tier: 2 } },
  ]
  const original = structuredClone(w)
  const preview = previewUpgrades(w, orders)
  expect(preview.entities[target].upgradeQueue).toHaveLength(2)
  expect(preview.entities[f.temple].projectQueue).toEqual([{ id: 'reservoir', tier: 2 }])
  expect(w).toEqual(original)
  orders.splice(2, 1)
  const edited = previewUpgrades(w, orders)
  expect(edited.entities[target].upgradeQueue).toHaveLength(1)
  for (const order of orders) expect(command(w, order.type, order.p)).toBe('')
  expect(edited).toEqual(w)
})

it('uses the same assignment revision and route id after a planned build as on resume', () => {
  const w = createWorld()
  const home = w.factions.p.temple
  const base = { owner: 'p', home, x: 80, y: 45 }
  const actor = spawn(w, { ...base, kind: 'dot' }).id
  const target = spawn(w, { ...base, kind: 'building', type: 'storehouse' }).id
  const assignment = {
    actor, center: { x: 0, y: 0 }, radius: 150,
    actions: [{ id: 'a', kind: 'haul', source: home, target, good: 'Fe' }],
  }
  const orders: { type: string; p: Record<string, unknown> }[] = [
    { type: 'build', p: { type: 'house', x: -80, y: 0 } },
    { type: 'setAssignment', p: assignment },
    { type: 'networkRoute', p: { source: home, target, good: 'Cu', priority: 2, supply: 4 } },
  ]
  const original = structuredClone(w)
  const planned = previewUpgrades(w, orders)
  const expectedRevision = planned.entities[actor].assignment!.revision
  const id = planned.factions.p.network!.routes[0].id
  orders.push(
    { type: 'setAssignment', p: { ...assignment, radius: 200, expectedRevision } },
    { type: 'networkChange', p: { id, suspended: true } },
  )
  const edited = previewUpgrades(w, orders)
  expect(edited.entities[actor].assignment?.radius).toBe(200)
  expect(edited.factions.p.network!.routes[0].suspended).toBe(true)
  expect(w).toEqual(original)
  for (const order of orders) expect(command(w, order.type, order.p)).toBe('')
  expect(edited).toEqual(w)
})
