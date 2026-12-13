import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import type { World } from '../src/model'

// Suppress observation on exactly one member of each pair. Keep gameplay,
// including the transient mana counter, identical in both worlds.
const unobserved = vi.hoisted(() => new WeakSet<World>())
vi.mock('../src/economicHistory', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/economicHistory')>()
  const result: Record<string, unknown> = { ...actual }
  for (const key of [
    'history',
    'mark',
    'produced',
    'consumed',
    'delivered',
    'departed',
    'recordWait',
    'sampleEconomy',
    'recordOrder',
  ] as const) {
    result[key] = (w: World, ...args: unknown[]) =>
      unobserved.has(w) ? undefined : (actual[key] as Function)(w, ...args)
  }
  return result
})
it('D06 D10 · observations leave the same district trial, mana, orders, stock, events and workers after 120 seconds', () => {
  const source = readFileSync('tests/fixtures/Votive-Convergence-r9.json', 'utf8')
  const left = decodeSnapshot(source).world,
    right = decodeSnapshot(source).world
  unobserved.add(right)
  for (const w of [left, right]) {
    expect(command(w, 'work', { op: 'doctrine', doctrine: 'temple', confirm: true })).toBe('')
    expect(command(w, 'work', { op: 'cycle', sites: ['exchange', 'reliquary'] })).toBe('')
    step(w, 2400)
  }
  expect(left.economy?.samples.length).toBe(119)
  expect(right.economy).toBeUndefined()
  delete left.economy
  expect(encodeSnapshot(left)).toEqual(encodeSnapshot(right))
}, 90000)

// Compare paired copies with and without observation, keeping gameplay and
// control flow unchanged. Discard four warm-up pairs and alternate execution order.
it.skipIf(!process.env.VOTIVE_PROFILE)(
  'measures two minutes of campaign observations',
  () => {
    const source = readFileSync('tests/fixtures/Votive-Convergence-r9.json', 'utf8')
    const withHistory: number[] = [],
      withoutHistory: number[] = [],
      sizes: number[] = []
    for (let i = -3; i < 11; i++) {
      const trial = (record: boolean) => {
        const w = decodeSnapshot(source).world
        if (!record) unobserved.add(w)
        const initial = process.threadCpuUsage()
        step(w, 2400)
        const delta = process.threadCpuUsage(initial)
        if (i>0) (record ? withHistory : withoutHistory).push((delta.user + delta.system) / 1000)
        const size = Buffer.byteLength(encodeSnapshot(w))
        delete w.economy
        return { state: encodeSnapshot(w), size }
      }
      const a = trial(i % 2 === 0),
        b = trial(i % 2 !== 0)
      expect(a.state === b.state).toBe(true)
      if (i>0) sizes.push(Math.abs(a.size - b.size))
    }
    function median(values: number[]) {
      const sorted = values.slice().sort((a, b) => a - b)
      return (sorted[4] + sorted[5]) / 2
    }
    console.log(
      'HISTORY ' +
        JSON.stringify({
          recordedMs: median(withHistory),
          controlMs: median(withoutHistory),
          bytes: median(sizes),
          recorded: withHistory,
          control: withoutHistory,
        }),
    )
  },
  180000,
)
