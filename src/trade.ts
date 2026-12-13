import type { GreatWork, Mission, Site } from './campaign'
import { live, type Cost, type Good, type World } from './model'

export const suppliers = {
  ember: { name: 'Ember', good: 'Orange', contracts: 3, cost: { Fe: 12, Cu: 6 } },
  verdant: { name: 'Verdant', good: 'Lime', contracts: 6, cost: { Fe: 16, Cu: 8 } },
  astral: { name: 'Astral', good: 'Purple', contracts: 0, cost: { Cu: 10 } },
} as const
export type Supplier = keyof typeof suppliers
export const supplierIds = Object.keys(suppliers) as Supplier[]
// The two slots share a board ticket. The slot and start clock disambiguate
// recalled offers and prevent a favor from being spent twice on one quote.
export type TradeTerms = {
  slot: 0 | 1
  name: string
  start: number
  bonus: number
  extended?: true
}
export type ImportTrip = {
  ticket: number
  name: string
  site: Site
  carrier: string
  good: Good
  remaining: number
  loaded: number
  target?: string
}
export type TradeState = {
  favor?: true
  lastExport?: Good
  boardExport?: Good
  imports?: ImportTrip[]
  accepted?: Partial<Record<0 | 1, {
    name: string; site: Site; serviceSeconds: number; bonus: number; spent?: true
  }>>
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

export function principal(cost: Cost) {
  return (Object.keys(cost) as Good[]).sort((x, y) =>
    cost[y]! - cost[x]! || (x < y ? -1 : x > y ? 1 : 0))[0]
}

const serviceSeconds = (service: Mission['service']) => service === 'repair' ? 45 : service === 'relay' ? 15 : 0

export const allowance = 400
export const rotationTicks = 3600
function quoteReader(w: World) {
  const a = w.factions.p.work!
  // Legacy towns retain access through any previously restored district.
  const network = a.suppliers?.astral
    ? (['exchange', 'reliquary', 'crucible'] as Site[]).filter((s) => a.sites[s].open)
    : ['exchange' as Site]
  const trading = a.sites.exchange.open || !!a.suppliers?.astral
  const pool = contracts.filter((c) => trading ? !c.starter && (!c.supplier || a.suppliers?.[c.supplier]) : c.starter)
  const analyst = live(w, 'p').some((d) => d.career === 'analyst' && d.seated && d.post && w.entities[d.post]?.type === 'hall')
  return (rotations: number) => ([0, 1] as const).map((i) => {
    let index = a.offerIndex + rotations + i
    const locked = !rotations ? a.accepted?.[i] : undefined
    // Unlocking a supplier may remap the other slot onto this recalled
    // quote. Keep both options distinct without advancing the board.
    if (!rotations && !locked && pool[index % pool.length].name === a.accepted?.[i === 1 ? 0 : 1]?.name)
      index++
    const c = locked ? contracts.find(c => c.name === locked.name)! : pool[index % pool.length]
    const site = locked?.site ?? network[index % network.length]
    const normal = rotations ? a.lastExport : a.boardExport
    const good = principal(c.cost)
    const bonus = locked?.bonus ?? (a.sites.exchange.open && normal && normal !== good ? allowance : 0)
    const service = serviceSeconds(c.service)
    const start = rotations ? a.expires + (rotations - 1) * rotationTicks : a.quoteStarts?.[i] ?? w.tick
    const duration = c.seconds * 20 + bonus
    return {
      ...c,
      cost: { ...c.cost },
      site,
      start, bonus, principal: good,
      serviceSeconds: locked?.serviceSeconds ?? service * (analyst ? 0.8 : 1),
      deadline: start + duration,
      vowDeadline: start + Math.round(duration * 0.6),
      quote: site + '/' + c.name,
    }
  })
}

export function offers(w: World, rotations = 0) {
  return quoteReader(w)(rotations)
}

// Future boards assume no intervening completions or supplier unlocks.
export function nextImports(w: World, good: Good) {
  const a = w.factions.p.work!
  if (!a.blueprint) return
  // A supplier agreement cannot appear by waiting for another rotation.
  const key = supplierIds.find(id => suppliers[id].good === good)
  if (key && !a.suppliers?.[key]) return
  const read = quoteReader(w)
  for (let i = 0; i <= contracts.length; i++) {
    const choices = read(i).filter(c => c.reward[good] && c.deadline > w.tick)
    // Prefer a self-starting metal order over one requiring rare crystals.
    const offer = choices.find(c => Object.keys(c.cost).every(g => g === 'Fe' || g === 'Cu')) ?? choices[0]
    if (offer) return { offer, tick: i ? offer.start : w.tick }
  }
}

export function rotateBoard(a: GreatWork, tick: number) {
  a.offerIndex++
  a.expires = tick + rotationTicks
  a.boardExport = a.lastExport
  delete a.quoteStarts
  delete a.accepted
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

export function migrateTrade13(w: World) {
  const a = w.factions.p.work
  if (!a) return
  // Existing missions have no original quote identity. Keep the accepted
  // reward and deadline verbatim, including the old automatic deposit.
  if (Array.isArray(a.jobs)) for (const j of a.jobs) {
    if (j?.kind !== 'contract') continue
    delete j.terms
    j.legacyContract = true
  }
  delete a.accepted
}

const quoteGoods = new Set(contracts.map(c => principal(c.cost)))
const sameBill = (a: Cost | undefined, b: Cost) => !!a &&
  Object.keys(a).length === Object.keys(b).length && (Object.keys(b) as Good[]).every(g => a[g] === b[g])

export function validTerms(w: World, j: Mission) {
  const t = j.terms
  if ((w.revision ?? 0) < 13) return true // Rechecked after migration.
  if (j.kind !== 'contract') return t === undefined && j.legacyContract === undefined
  const a = w.factions.p.work!
  const base = serviceSeconds(j.service) * 20
  // A completed lot is debited and reset on the same tick. Zero-duration
  // orders have no work to accumulate while their courier gathers stock.
  if (![base, base * 0.8].includes(j.duration) ||
      !Number.isSafeInteger(j.progress * 4) || j.progress < 0 ||
      (j.duration ? j.progress >= j.duration : j.progress !== 0) ||
      (j.lots !== undefined) !== (j.service === 'relay') ||
      j.deadline === undefined || !j.reward || !Object.keys(j.reward).length) return false
  if (j.legacyContract !== undefined)
    return j.legacyContract === true && t === undefined && a.accepted === undefined
  if (!t || typeof t !== 'object' || Array.isArray(t)) return false
  const c = contracts.find(c => c.name === t.name)
  if (!c || j.ticket === undefined || typeof j.vow !== 'boolean' || ![0, 1].includes(t.slot) ||
    !Number.isSafeInteger(t.start) || t.start < 0 || t.start > w.tick ||
    ![0, allowance].includes(t.bonus) || (t.extended !== undefined && (j.vow || t.extended !== true)) ||
    (c.supplier && !w.factions.p.work?.suppliers?.[c.supplier]) ||
    !sameBill(j.reward, c.reward) || !sameBill(j.cost, c.cost) ||
    c.service !== j.service) return false
  const current = a.accepted?.[t.slot]
  if (j.ticket === a.offerIndex && (!current || current.name !== t.name || current.site !== j.site ||
      current.bonus !== t.bonus || current.serviceSeconds * 20 !== j.duration ||
      a.quoteStarts?.[t.slot] !== t.start || (t.extended && !current.spent))) return false
  const deadline = t.start + Math.round((c.seconds * 20 + t.bonus) * (j.vow ? 0.6 : 1))
  return j.deadline === deadline + (t.extended ? allowance : 0)
}

export function validTrade(w: World, a: GreatWork) {
  const count = a.exchangeContracts ?? 0
  const partners = a.suppliers ?? {}
  const clocks = a.quoteStarts ?? {}
  if ((a.favor !== undefined && (a.favor !== true || !a.vows)) ||
      (a.lastExport !== undefined && !quoteGoods.has(a.lastExport)) ||
      (a.boardExport !== undefined && !quoteGoods.has(a.boardExport))) return false
  if (a.accepted !== undefined && (!a.accepted || typeof a.accepted !== 'object' ||
      Array.isArray(a.accepted) || !Object.entries(a.accepted).every(([slot, saved]) => {
        const c = contracts.find(c => c.name === saved?.name)
        const service = serviceSeconds(c?.service)
        return !!c && Object.hasOwn(clocks, slot) && Object.hasOwn(a.sites, saved.site) &&
          (!c.supplier || !!partners[c.supplier]) &&
          [service, service * 0.8].includes(saved.serviceSeconds) &&
          [0, allowance].includes(saved.bonus) && (saved.spent === undefined || saved.spent === true)
      }))) return false
  return Number.isSafeInteger(count) && count >= 0 && count <= a.completed &&
    typeof partners === 'object' && !Array.isArray(partners) &&
    Object.entries(partners).every(([key, v]) => Object.hasOwn(suppliers, key) && v === true) &&
    (!Object.keys(partners).length || Object.values(a.sites).some((site) => site.open)) &&
    (!partners.astral || (partners.ember && partners.verdant)) &&
    typeof clocks === 'object' && !Array.isArray(clocks) &&
    Object.entries(clocks).every(([key, t]) => ['0', '1'].includes(key) && Number.isSafeInteger(t) && t >= 0 && t <= w.tick)
}
