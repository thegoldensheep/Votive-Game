import { processors, upgradeCost, upgradeTime } from './data'
import type { Entity, Cost } from './model'

export type Fitting = NonNullable<Entity['fit']>
interface Specialization {
  name: string
  effect: string
  tech: string
  rank: number
  cost: Cost
  level: number
  time: number
}
const machinery = { rank: 2, cost: { Fe: 8, Cu: 4, Orange: 2 }, level: 4, time: 120 }
const hub = { tech: 'storage', rank: 1, cost: { Fe: 4, Cu: 2 }, level: 2, time: 60 }
const home = { tech: 'houses', rank: 1, cost: upgradeCost, level: 2, time: upgradeTime }

export const fittings: Record<Fitting, Specialization> = {
  overdrive: {
    ...machinery, tech: 'speed', name: 'Overdrive',
    effect: 'At full supply, process 4 raw units every 4 seconds. Replaces Extraction efficiency I.',
  },
  precision: {
    ...machinery, tech: 'yield', name: 'Precision',
    effect: 'Process 2 raw units every 8 seconds. Replaces Processing speed I.',
  },
  catalytic: {
    ...machinery, tech: 'transmute', name: 'Catalytic',
    effect: 'Transmute 3 iron into copper or 4 copper into any researched crystal. Master Alchemist needs just 2 copper.',
  },
  vault: {
    ...hub, name: 'Vault',
    effect: 'Double storage at every tier. Outbound transfers lose high priority.',
  },
  depot: {
    ...hub, name: 'Exchange Depot',
    effect: 'Run one additional outbound transfer. Storage halves when work begins.',
  },
  waystation: {
    ...hub, name: 'Waystation',
    effect: 'Rest stop on long journeys. Serves 12 residents within 150 units. Half storage and no resource dedication.',
  },
  tenement: { ...home, name: 'Tenement', effect: 'Twelve beds with ordinary sleep.' },
  retreat: { ...home, name: 'Retreat', effect: 'Six beds with half sleep time. Serves 12 residents within 150 units.' },
  logistics: {
    tech: 'university', rank: 1, cost: { Fe: 8, Cu: 4 }, level: 2, time: 120,
    name: 'Logistics Hall', effect: 'Unlock Overflow routes. Retain basic research. Industry and military need another hall.',
  },
}

export const isFitting = (key: unknown): key is Fitting => typeof key === 'string' && Object.hasOwn(fittings, key)

export function fittingOptions(b: Entity): Fitting[] {
  if (b.type === 'house') return ['tenement', 'retreat']
  if (b.type === 'hall') return ['logistics']
  if (b.type === 'storehouse') return ['vault', 'depot', 'waystation']
  if (b.type === 'ironPlant') return ['overdrive', 'precision', 'catalytic']
  if (Object.hasOwn(processors, b.type)) return ['overdrive', 'precision']
  return []
}

// Old worlds may have several final tiers installed on one machine. Preserve
// their recipes, but do not let any such machine opt into another final tier.
export function hasAdvancedPlant(b: Entity) {
  return ['speed', 'yield', 'transmute'].some((k) => (b.improvements?.[k] ?? 0) >= 2)
}

export function replacesTier(key: string, tier: number) {
  return key === 'houses' || (tier === 2 && ['speed', 'yield', 'transmute'].includes(key))
}
