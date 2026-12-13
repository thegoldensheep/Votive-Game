import { expect, it } from 'vitest'
import { playOpening } from './playthrough'

// The ordinary opening covers roles + industry + external deliveries.
// The roles control converts the trained builder before checking trial credit.
it.each(['industry', 'roles', 'external'] as const)('03 · ascends without requiring %s credit', (omit) => {
  const { f } = playOpening('first-light', 'scholar', omit !== 'external', undefined, omit)
  expect(f.age).toBe(2)
  if (omit === 'industry') expect(f.levels.industrial).toBeUndefined()
  if (omit === 'external') expect(f.work!.completed).toBe(0)
}, 120_000)
