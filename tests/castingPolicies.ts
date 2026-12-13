import { expect } from 'vitest'
import { casts } from './policyHelpers'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import type { World } from '../src/model'

export function compareCasting(w: World, merchant: boolean, network: boolean) {
  const save = encodeSnapshot(w)
  const rows = []
  for (const doctrine of ['forge', 'temple', 'passage'] as const) {
    for (const active of [false, true])
      for (const grand of [false, true]) {
        const copy = decodeSnapshot(save).world
        const result = casts(copy, merchant, network, doctrine, active, grand)
        const restored = decodeSnapshot(encodeSnapshot(copy)).world
        expect(restored.factions.p.work!.wonAt).toBe(result.wonAt)
        expect(restored.factions.p.work!.installed).toHaveLength(8)
        if (merchant)
          for (const id of ['ice', 'orange', 'lime', 'purple']) expect(copy.factions.p.levels[id]).toBeUndefined()
        rows.push(result)
        console.log('BRANCH ' + JSON.stringify(result))
      }
  }
  expect(encodeSnapshot(w)).toBe(save)
  return rows
}
