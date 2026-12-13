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
