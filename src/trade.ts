import type { GreatWork, Mission, Site } from './campaign'
import { live, type Cost, type World } from './model'

export const suppliers = {
  ember: { name: 'Ember', good: 'Orange', contracts: 3, cost: { Fe: 12, Cu: 6 } },
  verdant: { name: 'Verdant', good: 'Lime', contracts: 6, cost: { Fe: 16, Cu: 8 } },
  astral: { name: 'Astral', good: 'Purple', contracts: 0, cost: { Cu: 10 } },
} as const
export type Supplier = keyof typeof suppliers
export const supplierIds = Object.keys(suppliers) as Supplier[]
export type TradeState = {
  exchangeContracts?: number
  suppliers?: Partial<Record<Supplier, boolean>>
  // A recalled quote keeps its original start, even if switched to a Vow.
  quoteStarts?: Partial<Record<0 | 1, number>>
}

export function supplierBlocker(a: GreatWork, key: Supplier) {
  if (!a.sites.exchange.open) return 'Restore the Exchange'
  if (a.suppliers?.[key]) return 'Already supplying'
  if (key === 'astral' && !(a.suppliers?.ember && a.suppliers.verdant && a.sites.reliquary.open))
    return 'Secure Ember and Verdant and restore the Reliquary'
  const count = suppliers[key].contracts
  if ((a.exchangeContracts ?? 0) < count) return 'Complete ' + count + ' Exchange contracts'
  return ''
}

type Quote = {
  name: string
  cost: Cost
  reward: Cost
  seconds: number
  supplier?: Supplier
  service?: Mission['service']
  starter?: boolean
}
export const contracts: Quote[] = [
  { name: 'Founding charter', cost: { Fe: 6 }, reward: { Cu: 2 }, seconds: 120, starter: true },
  { name: 'Copper tools', cost: { Cu: 4 }, reward: { Fe: 8 }, seconds: 120, starter: true },
  { name: 'Cold metal', cost: { Cu: 8, Ice: 2 }, reward: { Orange: 3 }, seconds: 150, supplier: 'ember' },
  { name: 'Beacon repair', cost: { Fe: 4, Orange: 2 }, reward: { Ice: 2 }, seconds: 150, service: 'repair' },
  { name: 'Bridge repairs', cost: { Fe: 14, Cu: 4 }, reward: { Ice: 6 }, seconds: 180 },
  { name: 'Rolling delivery', cost: { Fe: 4 }, reward: { Lime: 4 }, seconds: 180, supplier: 'verdant', service: 'relay' },
  { name: 'Night passage', cost: { Ice: 6, Purple: 2 }, reward: { Lime: 4 }, seconds: 150, supplier: 'verdant' },
  { name: 'Winter stores', cost: { Ice: 3, Cu: 4 }, reward: { Orange: 4 }, seconds: 120, supplier: 'ember', service: 'reserve' },
  { name: 'Temple glass', cost: { Orange: 2, Lime: 2, Cu: 4 }, reward: { Purple: 5 }, seconds: 180, supplier: 'astral' },
]

export function offers(w: World) {
  const a = w.factions.p.work!
  // Legacy towns retain access through any previously restored district.
  const network = a.suppliers?.astral
    ? (['exchange', 'reliquary', 'crucible'] as Site[]).filter((s) => a.sites[s].open)
    : ['exchange' as Site]
  const trading = a.sites.exchange.open || !!a.suppliers?.astral
  const pool = contracts.filter((c) => trading ? !c.starter && (!c.supplier || a.suppliers?.[c.supplier]) : c.starter)
  const analyst = live(w, 'p').some((d) => d.career === 'analyst' && d.seated && d.post && w.entities[d.post]?.type === 'hall')
  return ([0, 1] as const).map((i) => {
    const index = a.offerIndex + i
    const c = pool[index % pool.length]
    const site = network[index % network.length]
    const service = c.service === 'repair' ? 45 : c.service === 'relay' ? 15 : 0
    const start = a.quoteStarts?.[i] ?? w.tick
    return {
      ...c,
      cost: { ...c.cost },
      site,
      serviceSeconds: service * (analyst ? 0.8 : 1),
      deadline: start + c.seconds * 20,
      vowDeadline: start + c.seconds * 12,
      quote: site + '/' + c.name,
    }
  })
}

export function rotateBoard(a: GreatWork, tick: number) {
  a.offerIndex++
  a.expires = tick + 3600
  delete a.quoteStarts
}

export function migrateTrade9(w: World) {
  const f = w.factions.p
  const a = f.work
  if (!a) return
  // Any open district used to provide the full board. Preserve accepted
  // orders verbatim too, including their former prices and absolute deadlines.
  if (a.sites && Object.values(a.sites).some((site) => site?.open))
    a.suppliers = { ember: true, verdant: true, astral: true }
  if (f.age === 1 && f.levels.mastery) a.legacyMastery = true
}

export function validTrade(w: World, a: GreatWork) {
  const count = a.exchangeContracts ?? 0
  const partners = a.suppliers ?? {}
  const clocks = a.quoteStarts ?? {}
  return Number.isSafeInteger(count) && count >= 0 && count <= a.completed &&
    typeof partners === 'object' && !Array.isArray(partners) &&
    Object.entries(partners).every(([key, v]) => Object.hasOwn(suppliers, key) && v === true) &&
    (!Object.keys(partners).length || Object.values(a.sites).some((site) => site.open)) &&
    (!partners.astral || (partners.ember && partners.verdant)) &&
    typeof clocks === 'object' && !Array.isArray(clocks) &&
    Object.entries(clocks).every(([key, t]) => ['0', '1'].includes(key) && Number.isSafeInteger(t) && t >= 0 && t <= w.tick)
}
