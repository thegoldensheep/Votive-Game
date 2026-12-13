import type { Faction } from './model'

// The same tick boundaries govern gate upkeep, production and district travel.
export function effectiveTide(f: Faction, tick: number) {
  const t = f.work?.tide
  return t && !t.warded && tick >= (t.suppressedUntil ?? t.start) && tick < t.end ? t : undefined
}
