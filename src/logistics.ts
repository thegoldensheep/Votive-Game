import { districtNeeds, ownsPledge } from './campaign'
import { needs, ready, siteCost, siteLevel } from './construction'
import { goods } from './data'
import { capacity } from './economy'
import { walkingSeconds } from './gates'
import { dist, type Cost, type Entity, type Good, type Task, type World } from './model'
import { awaitingCarrier, routeDemand, routeStock } from './network'
import { casterNeeds } from './outpost'
import { available, collectible, contents, feedingPaused, isPlant, outputLimit, recipe, remainingInput, room, storageCapacity, total } from './production'
import { crystalNeeds } from './progression'

type Request = {
  target: Entity
  good: Good
  amount: number
  priority: number
  site?: boolean
  district?: true
  staging?: Task['staging']
  sources?: Map<string, number>
}
type Claims = {
  projected: (b: Entity, g: Good) => number
  reserve: (d: Entity) => void
}

// Keep the quantity ledger transient. A saved task is the sole owner of a load,
// so canceling the job, changing careers or reloading cannot leak reservations.
export function shipmentClaims(w: World, own: Entity[]) {
  const incoming = new Map<Entity, Cost>()
  const outgoing = new Map<Entity, Cost>()
  const add = (map: Map<Entity, Cost>, b: Entity, g: Good, n: number) => {
    if (!b || n <= 0) return
    const amounts = map.get(b) ?? {}
    amounts[g] = (amounts[g] ?? 0) + n
    map.set(b, amounts)
  }
  function reserve(d: Entity) {
    const t = d.task
    if (!t?.target || (t.kind !== 'assist' && t.kind !== 'unload')) return
    const target = w.entities[t.target]
    if (!target) return
    const g = t.good
    if (!g) {
      for (const item of contents(d.inv)) add(incoming, target, item, d.inv[item]!)
      return
    }
    const source = t.source && w.entities[t.source]
    let n = source ? Math.min(capacity(w, d) - total(d.inv), routeStock(w, source, g, target)) : d.inv[g] ?? 0
    const route = t.route && w.factions.p.network?.routes.find((r) => r.id === t.route)
    if (route) n = Math.min(n, routeDemand(w, target, route))
    if (t.quantity) n = t.quantity
    if (source) add(outgoing, source, g, n)
    add(incoming, target, g, n)
  }
  for (const d of own) reserve(d)
  for (const shipment of w.factions.p.work?.imports ?? []) {
    if (shipment.target && shipment.loaded) add(incoming, w.entities[shipment.target], shipment.good, shipment.loaded)
  }
  return {
    reserve,
    incoming: (b: Entity, g: Good) => incoming.get(b)?.[g] ?? 0,
    outgoing: (b: Entity, g: Good) => outgoing.get(b)?.[g] ?? 0,
    loads: (b: Entity) => incoming.get(b),
    volume: (b: Entity) => total(incoming.get(b) ?? {}),
  }
}

function spareBuilder(w: World, d: Entity, crew: Entity[]) {
  const t = d.task!
  if (t.kind !== 'assist' || t.good || t.source || !t.target) return false
  const b = w.entities[t.target]
  return b && ready(b) && crew.some((other) =>
    other !== d && other.kind === 'dot' && other.task?.kind === 'assist' && other.task.target === b.id &&
    !other.task.good && other.level >= siteLevel(b) && dist(other, b) <= other.r + b.r + 1.001)
}

function requests(w: World, places: Entity[], sites: Entity[], ledger: ReturnType<typeof shipmentClaims>) {
  const list: Request[] = []
  const needed = new Set<Good>()
  for (const target of sites) {
    for (const good of contents(siteCost(target))) {
      const amount = needs(target, good)
      if (amount) list.push({ target, good, amount, site: true, priority: 1 })
    }
  }
  for (const r of districtNeeds(w)) list.push({ ...r, district: true, priority: r.priority ? 0 : 1 })
  for (const r of casterNeeds(w)) list.push({ ...r, staging: 'caster', priority: 1 })
  const fees = crystalNeeds(w)
  const stores = places.filter(storageCapacity)
  for (const good of contents(fees)) {
    let amount = fees[good]! - stores.reduce((n, b) => n + ledger.incoming(b, good), 0)
    if (amount <= 0) continue
    needed.add(good)
    for (const target of stores) {
      const n = Math.min(amount, room(target, good, ledger.loads(target)))
      if (n <= 0) continue
      list.push({ target, good, amount: n + ledger.incoming(target, good), staging: 'research', priority: 1 })
      amount -= n
      if (!amount) break
    }
  }
  for (const r of list) if (r.amount > ledger.incoming(r.target, r.good)) needed.add(r.good)

  // Follow actual recipes (including transmutation), without ordering a new
  // recipe or unlocking a technology. Unfilled raw needs guide the mining pass.
  const plants = places.filter(b => isPlant(b) && !feedingPaused(w, b, ledger))
  let size
  do {
    size = needed.size
    for (const b of plants) {
      const { input, output } = recipe(b)
      if ((needed.has(output) || b.order) && (b.inv[input] ?? 0) < remainingInput(b)) needed.add(input)
    }
  } while (size !== needed.size)
  for (const target of plants) {
    const { input, output, quantity } = recipe(target)
    const important = needed.has(output) || target.order
    if ((target.inv[output] ?? 0) + quantity > outputLimit) {
      const store = stores.find((b) => room(b, output, ledger.loads(b)) > 0)
      if (store) list.push({
        target: store, good: output, amount: target.inv[output]!, priority: important ? 2 : 3,
        sources: new Map([[target.id, target.inv[output]!]]),
      })
      continue
    }
    const missing = remainingInput(target) - (target.inv[input] ?? 0)
    if (missing > 0)
      list.push({ target, good: input, amount: missing, priority: important ? 2 : 3 })
  }
  return { list, needed }
}

// Higher priority orders and supply lines are assigned before this pass.
// Pair an actual load with a carrier using both legs of the route, including gates.
export function dispatch(
  w: World, own: Entity[], crew: Entity[], places: Entity[], sites: Entity[], gathering: Set<string>, claims: Claims,
) {
  const workers = crew.filter((d) => d.kind === 'dot' && !d.assignment && !d.task?.manual && !d.task?.route)
  const ledger = shipmentClaims(w, own)
  const { list, needed } = requests(w, places, sites, ledger)
  const waiting = new Map<Entity, Cost>()
  const age = (r: Request) => w.tick - (r.target.waitingSince?.[r.good] ?? w.tick)
  const score = (r: Request) => r.priority - age(r) / 600
  const next = w.factions.p.next
  const rank = (r: Request) => next?.kind === 'project' && r.target.id === next.target ? -1 : 0
  list.sort((a, b) => rank(a) - rank(b) || score(a) - score(b))
  const sources = new Map<Good, Entity[]>()
  for (const b of places) {
    for (const g of contents(b.inv)) {
      const count = collectible(b, g)
      if (!count || (gathering.has(b.id) && (g === 'Purple' || g === 'Lime'))) continue
      // Never hide a protected project or contract allocation behind an
      // unrelated route that is waiting for the uncommitted balance.
      if (awaitingCarrier(w, b, g) && available(b, g) === count) continue
      if (!sources.has(g)) sources.set(g, [])
      sources.get(g)!.push(b)
    }
  }

  for (const r of list) {
    const { target, good, site, district, staging } = r
    const stockAt = district && ownsPledge(w, target) ? collectible :
      (source: Entity, g: Good) => available(source, g, false, site ? target.id : undefined)
    let remaining = r.amount - ledger.incoming(target, good) - claims.projected(target, good)
    if (!site && storageCapacity(target)) remaining = Math.min(remaining, room(target, good, ledger.loads(target)))
    if (district) remaining = Math.min(remaining, 100 - total(target.inv) - ledger.volume(target))
    if (remaining <= 0) continue
    // A blocked processor needs at least one batch. Fill a carrier if possible.
    const batch = !site && isPlant(target)
    const urgent = r.priority <= 2 && age(r) >= 300
    while (remaining > 0) {
      let best: { d: Entity; source?: Entity; n: number; time: number } | undefined
      for (const d of workers) {
        const task = d.task
        if (task && (!urgent || (task.kind !== 'mine' && !spareBuilder(w, d, crew)))) continue
        const free = capacity(w, d) - total(d.inv)
        const limit = batch ? room(target, good) - ledger.incoming(target, good) - claims.projected(target, good) : remaining
        function offer(amount: number, source?: Entity) {
          const n = Math.min(limit, amount)
          if (n <= 0) return
          const trip = source ? walkingSeconds(w, d, source) +
            walkingSeconds(w, { ...d, x: source.x, y: source.y }, target) : walkingSeconds(w, d, target)
          // Prefer idle workers, then near-term deliveries with useful capacity.
          const time = (task ? 1e6 : 0) + trip + 1 / n
          if (!best || time < best.time) best = { d, source, n, time }
        }
        if (d.inv[good] && (!r.sources || staging === 'caster')) {
          offer(d.inv[good]!)
          continue
        }
        for (const src of sources.get(good) ?? []) {
          if (src === target || (staging === 'research' && !isPlant(src))) continue
          const stock = Math.min(stockAt(src, good), r.sources ? r.sources.get(src.id) ?? 0 : Infinity)
          const exchange = site && storageCapacity(src) && !src.dedicated && !src.pending
          offer(Math.min(exchange ? capacity(w, d) : free, stock - ledger.outgoing(src, good)), src)
        }
      }
      if (!best) break
      const { d, source, n } = best
      if (d.task?.kind === 'mine' && d.task.progress) {
        d.task.finishUnit = true
        break
      }
      d.task = { kind: site ? 'assist' : 'unload', good, target: target.id, quantity: n }
      if (source) d.task.source = source.id
      if (district) d.task.district = true
      if (staging) d.task.staging = staging
      d.lastTrade = 'hauling'
      d.status = (source ? 'Fetching ' : 'Delivering ') + goods[good] + ' for ' + target.name
      claims.reserve(d)
      ledger.reserve(d)
      remaining -= n
    }
    if (remaining > 0) {
      const times = waiting.get(target) ?? {}
      times[good] = target.waitingSince?.[good] ?? w.tick
      waiting.set(target, times)
    }
  }
  for (const b of [...places, ...sites, ...Object.values(w.factions.p.work?.sites ?? {}).map(s => w.entities[s.id])]) {
    if (!b) continue
    if (waiting.has(b)) b.waitingSince = waiting.get(b)
    else delete b.waitingSince
  }
  return needed
}
