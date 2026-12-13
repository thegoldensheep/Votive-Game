import { expect, it } from 'vitest'
import { command, createWorld, population, step } from '../src/sim'
import { live } from '../src/model'
import { projectOpening, type OpeningResult } from '../src/openingForecast'
import { stored } from '../src/production'

function finish(run: ReturnType<typeof projectOpening>) {
  let r = run.next()
  while (!r.done) r = run.next()
  return r.value
}

const seeds = ['first-light', 'candle', 'votive', ...Array.from({ length: 27 }, (_, i) => 'votive-' + (i + 3))]

it('D02 D26 N12 · preserves first and replacement births before the one-time allocation', () => {
  const w = createWorld()
  expect(command(w, 'build', { type: 'hall', x: -75, y: 35 })).toBe('')
  const hall = live(w, 'p').find((b) => b.type === 'hall')!
  const birth = finish(projectOpening(w, hall.id, 'birth'))
  const project = finish(projectOpening(w, hall.id, 'project'))
  if (process.env.TIMINGS) console.log({ birth, project })
  expect(birth.issue ?? project.issue).toBeUndefined()
  expect(birth.first).toBe(project.first)
  expect(birth.replacement).toBe(project.replacement)
  expect(birth.third).toBeLessThan(project.third!)
  expect(birth.sixth).toBeLessThan(project.sixth!)
  expect(project.hall).toBeLessThan(birth.hall!)
  expect(project.copper).toBeLessThan(birth.copper!)
  expect(w.tick).toBe(0)
  expect(w.factions.p.next).toBeUndefined()
}, 30000)

it.skipIf(!process.env.VOTIVE_NEXT)(
  'compares 30 matched opening seeds with and without Next',
  () => {
    const results: Record<string, OpeningResult[]> = { 2: [], 3: [], 6: [], birth: [], project: [] }
    const prayer: number[] = [],
      idle: number[] = []
    for (const seed of seeds) {
      for (const pray of [false, true]) {
        const w = createWorld({ seed })
        while (w.tick < 6000) {
          step(w, 5)
          if (pray && population(w).dots === 1) {
            const d = live(w, 'p').find((e) => e.kind === 'dot')!
            if (!d.post)
              expect(command(w, 'assign', { actor: d.id, target: w.factions.p.temple, confirm: true })).toBe('')
          }
        }
        expect(stored(w, 'Fe')).toBe(pray ? 32 : 40)
        expect(population(w).dots).toBe(pray ? 6 : 2)
        ;(pray ? prayer : idle).push(w.factions.p.charge)
      }
      const source = createWorld({ seed })
      for (const threshold of [2, 3, 6] as const) {
        results[threshold].push(finish(projectOpening(source, '', threshold)))
      }
      expect(command(source, 'build', { type: 'hall', x: -75, y: 35 })).toBe('')
      const hall = live(source, 'p').find((e) => e.type === 'hall')!
      for (const choice of ['birth', 'project'] as const)
        results[choice].push(finish(projectOpening(source, hall.id, choice)))
    }
    function median(values: number[]) {
      const n = values.sort((a, b) => a - b)
      return (n[14] + n[15]) / 2
    }
    console.log('Five minutes', { idle: median(idle), prayer: median(prayer) })
    for (const [key, runs] of Object.entries(results)) {
      console.log(
        key,
        Object.fromEntries(
          (['first', 'replacement', 'third', 'sixth', 'hall', 'researched', 'copper'] as const).map((k) => [
            k,
            median(runs.map((x) => x[k]!)),
          ]),
        ),
      )
      for (const result of runs) expect(result.issue).toBeUndefined()
    }
    for (const [index, birth] of results.birth.entries()) {
      expect(birth.first).toBe(results.project[index].first)
      expect(birth.replacement).toBe(results.project[index].replacement)
    }
    const gains = (k: 'sixth' | 'hall' | 'copper') =>
      results.birth.map((r, i) => (k === 'sixth' ? -1 : 1) * (r[k]! - results.project[i][k]!))
    for (const key of ['sixth', 'hall', 'copper'] as const) {
      expect(gains(key).filter((v) => v > 0).length).toBeGreaterThan(15)
      expect(median(gains(key))).toBeGreaterThan(0)
    }
    expect(median(gains('sixth'))).toBeGreaterThanOrEqual(6)
  },
  600000,
)
