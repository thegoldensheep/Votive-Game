import { readFileSync, existsSync } from 'node:fs'
import { it, expect } from 'vitest'
import manifest from '../docs/resource-management.json'

it('keeps all one hundred PDF decisions tied to implementation, workflow and named automated evidence', () => {
  const ids = Array.from({ length: 50 }, (_, i) =>
    ['D', 'N'].map((prefix) => prefix + String(i + 1).padStart(2, '0')),
  ).flat()
  expect(manifest.map((r) => r.id)).toEqual(ids)
  expect([1, 2, 3, 4, 5].map((n) => manifest.filter((r) => r.phase === n).length)).toEqual([13, 17, 27, 24, 19])
  for (const r of manifest) {
    expect(r.page).toBe(6 + Number(r.id.slice(1)))
    expect(r.guideline && r.check && r.resolver, r.id).toBeTruthy()
    expect(r.tests.length && r.implementation.length, r.id).toBeGreaterThan(0)
    for (const f of [...r.implementation, r.workflow]) expect(existsSync(f), r.id + ' · ' + f).toBe(true)
    for (const test of r.tests) {
      const suite = readFileSync(test, 'utf8')
      expect(suite, r.id + ' · ' + test).toMatch(new RegExp("['\x60](?:(?:D|N)\\d+[, ]*(?:and )?)*" + r.id + '\\b'))
    }
  }
})
