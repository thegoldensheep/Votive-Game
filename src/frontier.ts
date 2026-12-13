import { consumed } from './economicHistory'
import { serviceRadius } from './data'
import { dist, live, type Entity, type Good, type Point, type World } from './model'

export const outpostRange = 120
export const outpostQuote = { cost: { Fe: 8, Cu: 2 }, time: 135, level: 2 }
export type Frontier = { beacon: string; fit: 'waystation' | 'depot'; until?: number }
export const supplied = (w: World, b: Entity) => !b.frontier || (b.frontier.until ?? 0) > w.tick
export const localStock = (b: Entity, g: Good) => Math.max(0, (b.inv[g] ?? 0) - (b.keep?.[g] ?? 0))

export function claimIssue(w: World, point: Point, claim: Frontier, self?: Entity) {
  if (!w.factions.p.levels.storage) return 'Research Storehouse capacity I first'
  if (claim.fit !== 'waystation' && claim.fit !== 'depot') return 'Choose a Waystation or Exchange Depot'
  const beacon = typeof claim.beacon === 'string' && w.entities[claim.beacon]
  if (!beacon || beacon.dead || beacon.kind !== 'landmark' || beacon.type !== 'ruin' || !beacon.beacon || !beacon.defeated || !beacon.seen)
    return 'Choose a secured beacon'
  if (dist(point, w.entities[w.factions.p.temple]) <= serviceRadius) return 'Place outside the Temple service area'
  if (dist(point, beacon) > outpostRange) return 'Place within ' + outpostRange + ' units of the beacon'
  if (live(w, 'p').some(b => b !== self && b.frontier?.beacon === beacon.id)) return 'This beacon already has a base'
  return ''
}

// Only actual delivered iron can buy service. Keep floors remain protected.
// An interruption never destroys a building, stored cargo or a paid rest.
export function supplyFrontier(w: World, b: Entity) {
  if (!b.frontier || !b.built || supplied(w, b) || !localStock(b, 'Fe')) return
  b.inv.Fe! -= 1
  consumed(w,'Fe',1)
  b.frontier.until = w.tick + 120 * 20
}

export function validFrontier(w: World, b: Entity) {
  const f = b.frontier
  if (f === undefined) return true
  if (!f || (w.revision ?? 0) < 9 || b.kind !== 'building' || b.type !== 'storehouse' ||
      b.owner !== 'p' || b.dead || b.dedicated || b.pending || claimIssue(w, b, f, b)) return false
  if (!b.built) return !b.fit && f.until === undefined
  return b.fit === f.fit && (f.until === undefined ||
    (Number.isSafeInteger(f.until) && f.until >= 0 && f.until <= w.tick + 120 * 20))
}
