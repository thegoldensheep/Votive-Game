/**
 * Optional no-grant continuation for a scholar's city.
 * node scripts/playthrough.ts prospect study --solo --mastery
 * Make every discovery and learn every blessing. Keep simulation and all
 * orders live. No elapsed-time jumps or direct changes to the world.
 */
import { strict as assert } from 'node:assert'
import type { World, Faction, Entity } from '../src/model'
import { prices, prayers, devotionCosts, rows } from '../src/discoveries.ts'
interface Pilot {
  w: World
  f: Faction
  t: Entity
  order: (type: string, params: any) => void
  place: (type: string) => Entity
  grow: (city: Entity, goal: number) => void
  dots: (city: Entity) => Entity[]
  assign: (n: number, job: string) => void
  owned: () => Entity[]
  until: (key: string, predicate: () => unknown, maxSeconds?: number) => void
  checkpoint: () => void
}
export function mastery({ f, t, order, place, grow, dots, assign, until, checkpoint }: Pilot) {
  const facility = ['court', 'solar', 'habitat', 'hall', 'hall', 'hall', 'hall', 'hall', 'solar'].map(
    (type) => place(type),
  )
  until('new campus', () => facility.every((b) => b.built && b.powered), 900)
  grow(t, 24)
  const work = (role: string) => dots(t).filter((e) => e.role === role).length
  assign(9 - work('study'), 'study')
  assign(8 - work('pray'), 'pray')
  until('full staff', () => f.studyRate >= 2.375 && f.worshippers === 8)
  checkpoint()
  for (let n = 1; n <= 5; ++n) {
    for (const row of rows) {
      const target = row + n
      if (!f.tech.includes(target)) {
        order('learn', { target })
        until('learn ' + target, () => f.tech.includes(target), Math.ceil(prices[n] / 2.375) + 1)
      }
    }
    order('refocus', { target: 'i' + n })
    if (n > 1)
      for (const branch of prayers) {
        const target = branch[n - 2]
        if (f.blessings?.includes(target)) continue
        until('devotion for ' + target, () => f.devotion >= devotionCosts[n - 2], 900)
        order('bless', { target })
      }
    checkpoint()
  }
  for (const branch of ['ember', 'tide']) {
    for (let rank = 2; rank <= 5; ++rank) {
      const target = branch + rank
      order('learn', { target })
      until('learn ' + target, () => f.tech.includes(target), 600)
    }
  }
  checkpoint()
  assert.equal(f.tech.length, 28)
  assert.equal(f.blessings.length, 12)
  assert.equal(f.equipped.length, 2)
  until('all discoveries and blessings', () => true)
}
