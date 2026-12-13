import { consumed, mark } from './economicHistory'
import { shipmentClaims } from './logistics'
import { ownsPledge } from './campaign'
import { live, log, type World, type Entity, type Cost, type Good } from './model'
import { spawnIron, spawnMana } from './data'
import { activeSite, needs, ready, siteCost } from './construction'
import { available, collectible, contents, stored } from './production'
import { offering, savingOffering } from './ascension'
import { population } from './spawning'
import { offers } from './trade'

export type Next =
  | { kind: 'birth' }
  | { kind: 'project'; target: string; upgrade?: string; tier?: number }
  | { kind: 'ascension' }

// The order is persistent. Its funding is derived from today's stock, *after*
// Keep and active contract pledges. No serialized reservation can leak on load.
type Allocation = { owner: string; amounts: Cost }
const claims = new WeakMap<Entity, Allocation>()
const sources = new WeakMap<World, Entity[]>()

export function nextClaim(b: Entity, good: Good, owner?: string) {
  const claim = claims.get(b)
  return claim && claim.owner !== owner ? (claim.amounts[good] ?? 0) : 0
}

export function hasWorker(w: World) {
  return live(w, 'p').some((d) => d.kind === 'dot' && d.dotType === 'worker')
}

function projectActive(w: World, n: Extract<Next, { kind: 'project' }>) {
  const b = w.entities[n.target]
  return (
    typeof n.target === 'string' &&
    b &&
    activeSite(b) &&
    b.upgrade === n.upgrade &&
    (b.upgrade ? (b.improvements?.[b.upgrade] ?? 0) + 1 : undefined) === n.tier &&
    !ready(b)
  )
}

export function nextName(w: World, n = w.factions.p.next) {
  if (!n) return 'Normal priorities'
  if (n.kind === 'birth') return 'One birth'
  if (n.kind === 'ascension') return 'Ascension'
  return w.entities[n.target]?.name ?? 'Cancelled project'
}

function nextDemand(w: World, n: Next): { owner: string; cost: Cost } {
  const f = w.factions.p
  if (n.kind === 'birth' || !hasWorker(w)) {
    // The first worker or a replacement comes before the selected action.
    // An unavailable bed must never tie up iron needed to build a house.
    const { dots, beds } = population(w)
    const god = w.entities[f.god]
    const cargo = god.task?.kind === 'assist' ? 0 : (god.inv.Fe ?? 0)
    return { owner: 'birth', cost: dots < beds ? { Fe: Math.max(0, spawnIron - cargo) } : {} }
  }
  if (n.kind === 'ascension') return { owner: 'ascension', cost: offering }
  const cost: Cost = {}
  if (projectActive(w, n)) {
    const b = w.entities[n.target]
    const carriers = live(w, 'p').filter((d) => d.task?.kind === 'assist' && !d.task.source && d.task.target === b.id)
    for (const g of contents(siteCost(b))) {
      // A trip still going to pickup draws from this reservation. Only
      // loaded quantities have already been removed from settlement stock.
      const onRoad = carriers.reduce((sum, d) => {
        const t = d.task!
        return t.good && t.good !== g ? sum : sum + Math.min(d.inv[g] ?? 0, t.quantity ?? Infinity)
      }, 0)
      cost[g] = Math.max(0, needs(b, g) - onRoad)
    }
  }
  return { owner: n.target, cost }
}

export function refreshNextClaims(w: World) {
  const previous = sources.get(w)
  if (previous) {
    for (const b of previous) claims.delete(b)
    sources.delete(w)
  }
  const n = w.factions.p.next
  if (!n) return
  const { owner, cost } = nextDemand(w, n)
  const own = live(w, 'p')
  const holders: Entity[] = []
  for (const g of contents(cost)) {
    let remaining = cost[g]!
    for (const b of own) {
      if (!remaining) break
      const count = Math.min(available(b, g), remaining)
      if (!count) continue
      if (!claims.has(b)) {
        claims.set(b, { owner, amounts: {} })
        holders.push(b)
      }
      claims.get(b)!.amounts[g] = count
      remaining -= count
    }
  }
  if (holders.length) sources.set(w, holders)
}

export function releaseNext(w: World, reason: string) {
  const f = w.factions.p
  if (!f.next) return
  log(w, 'Next · ' + nextName(w) + ' · ' + reason, f.next.kind === 'project' ? f.next.target : f.temple)
  delete f.next
  refreshNextClaims(w)
}

export function reconcileNext(w: World) {
  const n = w.factions.p.next
  if (!n) return
  if (n.kind === 'project' && !projectActive(w, n)) {
    const b = w.entities[n.target]
    releaseNext(w, b && !b.dead ? 'Materials delivered' : 'Project cancelled')
  } else if (n.kind === 'ascension' && !savingOffering(w)) {
    releaseNext(w, w.factions.p.age === 2 ? 'Offering paid' : 'Requirements changed')
  }
}

export function chooseNext(w: World, p: Record<string, unknown>) {
  const f = w.factions.p
  let order: Next
  if (p.kind === 'cancel') {
    if (!f.next) return 'No active priority'
    releaseNext(w, 'Cancelled')
    return ''
  }
  if (p.kind === 'project') {
    const b = typeof p.target === 'string' && w.entities[p.target]
    if (!b || !activeSite(b) || ready(b)) return 'Select an active project that needs materials'
    order = { kind: 'project', target: b.id }
    if (b.upgrade) {
      order.upgrade = b.upgrade
      order.tier = (b.improvements?.[b.upgrade] ?? 0) + 1
    }
  } else if (p.kind === 'birth') order = { kind: 'birth' }
  else if (p.kind === 'ascension') {
    if (!savingOffering(w)) return 'Complete the Rite and three trials first'
    order = { kind: 'ascension' }
  } else return 'Choose one birth, a project or Ascension'
  if (f.next) releaseNext(w, 'Replaced')
  f.next = order
  log(w, 'Next · ' + nextName(w), order.kind === 'project' ? order.target : f.temple)
  return ''
}

// Keep is tied to a particular store, as is a carrier's pickup. Contract
// and Next allocations can move between stores when stock changes. Check
// their total once, then pay only from iron with no booked pickup.
function advancePayment(w: World) {
  const own = live(w, 'p')
  const n = w.factions.p.next
  const pickups = own.filter((d) => d.task?.source && d.task.target && d.task.good === 'Fe')
  const booked = shipmentClaims(w, pickups)
  const other = shipmentClaims(
    w,
    pickups.filter((d) => {
      const id = d.task!.target!
      return !(n?.kind === 'project' && n.target === id && hasWorker(w)) && !ownsPledge(w, w.entities[id])
    }),
  )
  let free = 0
  let need = 4
  const payment: [Entity, number][] = []
  for (const b of own) {
    const stock = collectible(b, 'Fe')
    if (!stock) continue
    free += available(b, 'Fe') - Math.min(stock, other.outgoing(b, 'Fe'))
    const count = Math.min(need, stock - booked.outgoing(b, 'Fe'))
    if (count <= 0) continue
    payment.push([b, count])
    need -= count
  }
  if (!need && free >= 4) return payment
}

export function advanceBlocker(w: World) {
  const f = w.factions.p
  if (f.lastSpawn === null) return 'Available after the first birth'
  if (f.advanceDebt) return 'Repay the existing advance through prayer'
  if (f.charge >= spawnMana) return 'Only available below 8 mana'
  if (!advancePayment(w)) return 'Requires 4 uncommitted iron'
  return ''
}

export function takeAdvance(w: World) {
  const issue = advanceBlocker(w)
  if (issue) return issue
  const payment = advancePayment(w)
  if (!payment) return 'Requires 4 uncommitted iron'
  for (const [b, count] of payment) b.inv.Fe! -= count
  consumed(w, 'Fe', 4)
  const f = w.factions.p
  f.charge += 8
  f.advanceDebt = 4
  mark(w, 'Temple advance', 8)
  log(w, 'Temple advance · 4 iron paid · +8 mana · 4 mana owed from prayer', f.temple)
  return ''
}

// Higher priority manual orders may replace a preference only after the
// player has seen what those units would otherwise have paid for.
export function nextOverride(w: World, type: string, p: Record<string, any>): string {
  const f = w.factions.p
  const n = f.next
  if (!n || !hasWorker(w)) return ''
  let cost: Cost | undefined
  if (type === 'birth' && n.kind !== 'birth') cost = { Fe: Math.max(0, spawnIron - (w.entities[f.god].inv.Fe ?? 0)) }
  if (type === 'ascend' && n.kind !== 'ascension') cost = offering
  if (type === 'work' && p.op === 'offer') cost = { Fe: 4 }
  if (type === 'work' && p.op === 'contract' && (p.index === 0 || p.index === 1)) {
    const quote = offers(w)[p.index as 0 | 1]
    cost = { ...quote.cost }
    if (quote.service === 'relay') for (const g of contents(cost)) cost[g]! *= 3
    const site = w.entities[f.work!.sites[quote.site].id]
    for (const g of contents(cost)) cost[g] = Math.max(0, cost[g]! - (site.inv[g] ?? 0))
  }
  if (type === 'assist' && (n.kind !== 'project' || n.target !== p.target)) {
    const site = w.entities[p.target]
    if (site && activeSite(site)) {
      cost = {}
      for (const g of contents(siteCost(site))) cost[g] = needs(site, g)
    }
  }
  if (!cost) return ''
  const demand = nextDemand(w, n)
  const displaced = contents(cost).flatMap((g) => {
    const lost = Math.min(demand.cost[g] ?? 0, cost![g]! - stored(w, g))
    return lost > 0 ? [lost + ' ' + g] : []
  })
  return displaced.length
    ? 'Release Next · ' + nextName(w) + '? This order takes priority for ' + displaced.join(', ') + '.'
    : ''
}

export function migrateNext(w: World) {
  delete w.factions.p.next
  delete w.factions.p.advanceDebt
  delete w.factions.p.prayerWatch
}

export function validNext(w: World): boolean {
  const f = w.factions.p
  const debt = f.advanceDebt
  if (
    debt !== undefined &&
    (typeof debt !== 'number' || !(debt > 0 && debt <= 4) || !Number.isInteger(debt * 80) || f.lastSpawn === null)
  )
    return false
  if (f.prayerWatch !== undefined && (typeof f.prayerWatch !== 'string' || w.entities[f.prayerWatch]?.kind !== 'dot'))
    return false
  const n = f.next
  if (n === undefined) return true
  if (!n || typeof n !== 'object' || Array.isArray(n)) return false
  if (n.kind === 'project')
    return Object.keys(n).every((key) => ['kind', 'target', 'upgrade', 'tier'].includes(key)) && !!projectActive(w, n)
  return (n.kind === 'birth' || (n.kind === 'ascension' && savingOffering(w))) && Object.keys(n).length === 1
}
