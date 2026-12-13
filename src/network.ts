import { delivered, departed } from './economicHistory'
import { shipmentClaims } from './logistics'
import { supplied } from './frontier'
import { earnAP } from './growth'
import { recordTrialDelivery } from './ascension'
import { activeTide, courierCargo, districtStores, ownsPledge, sites } from './campaign'
import { goods } from './data'
import { deliveryForecast } from './energy'
import { dist, live, log, uid, type AssignmentAction, type Entity, type Good, type Task, type World } from './model'
import { inputLimit, materialCapacity, pledgedAmount, policyVolume, haulable, isPlant, operational, outstandingCost, recipe, refreshPledges, room, storageCapacity, total } from './production'

export interface Route {
  id: string
  source: string
  target: string
  good: Good
  supply: number
  priority: 1 | 2 | 3
  low?: number
  refilling?: boolean
  overflow?: string
  overflowSupply?: number
  suspended: boolean
}
export interface Network {
  routes: Route[]
}
type Claims = {
  booked: (b: Entity, g: Good) => boolean
  claimed: (b: Entity, g: Good) => boolean
  reserve: (u: Entity) => void
}

const storable = (g: string) => typeof g === 'string' && g !== 'N' && Object.hasOwn(goods, g)
export const hub = (b: Entity) => operational(b) && !!(storageCapacity(b) || isPlant(b))
export const logisticsHall = (w: World) => live(w, 'p').some((b) => operational(b) && b.fit === 'logistics')
const sourceFits = (b: Entity, g: Good) =>
  isPlant(b) ? recipe(b).output === g : !b.dedicated || b.dedicated === g
export function acceptsStock(b: Entity, g: Good) {
  if (isPlant(b)) return recipe(b).input === g
  const restricted = b.dedicated ?? b.pending
  return !restricted || restricted === g
}

// District inventory is outside general storage. A return route may only
// collect surplus after the active contract or casting operation is covered.
export function routeStock(w: World, b: Entity, g: Good, to?: Entity) {
  if (b.kind === 'building') {
    const free = haulable(b, g)
    // A route fulfilling the accepted bill may load the corresponding
    // protected units. Merely pointing at another district grants nothing.
    return to && to.kind !== 'building' && ownsPledge(w,to)
      ? free + pledgedAmount(b, g) : free
  }
  const work = w.factions.p.work!
  const site = sites.find((s) => work.sites[s].id === b.id)
  const order =
    work.jobs.find((j) => j.site === site) ??
    work.cycle?.parts.find((p) => p.site === site && p.stage === 'supply')
  return Math.max(0, (b.inv[g] ?? 0) - (order ? outstandingCost(order, g) : 0))
}

function blocked(w: World, r: Route, target: string) {
  const tide = activeTide(w)
  if (tide?.kind !== 'Guardian') return false
  const id = w.factions.p.work!.sites[tide.site].id
  return r.source === id || target === id
}

// Absence of a band means the historical one-unit refill policy. A capacity
// change caps the effective band without destroying the original request.
export const lowWater = (r: Route) => r.low ?? r.supply - 1
export function targetLimit(b: Entity, g: Good) {
  if (b.kind !== 'building') return 100
  if (!acceptsStock(b, g)) return 0
  if (isPlant(b)) return b.order ? Math.min(inputLimit, b.order.count * recipe(b).ratio) : inputLimit
  return materialCapacity(b, g)
}

export function refilling(w: World, r: Route) {
  const to = w.entities[r.target]
  const high = Math.min(r.supply, targetLimit(to, r.good))
  const n = to.inv[r.good] ?? 0
  return n < high && (n <= lowWater(r) || !!r.refilling)
}

// Only the simulation advances the latch. Keep it open until actual arrival,
// even if a fully booked inbound load is recalled or delayed.
export function updateRefills(w: World) {
  for (const r of w.factions.p.network?.routes ?? []) {
    if (r.low !== undefined) r.refilling = refilling(w, r)
  }
}

type Ledger = ReturnType<typeof shipmentClaims>
export function routeDestination(w: World, r: Route, ledger?: Ledger) {
  if (refilling(w, r)) {
    return !blocked(w, r, r.target) && routeDemand(w, w.entities[r.target], r, ledger)
      ? w.entities[r.target] : undefined
  }
  return r.overflow && !blocked(w, r, r.overflow) && logisticsHall(w) && routeDemand(w, w.entities[r.overflow], r, ledger)
    ? w.entities[r.overflow]
    : undefined
}

// Leave output on the loading dock for a waiting carrier instead of
// letting automatic stock tidying divert it into unrelated storage.
export function awaitingCarrier(w: World, b: Entity, g: Good) {
  return (
    w.factions.p.network?.routes.some((r) => {
      if (r.source !== b.id || r.good !== g || r.suspended) return false
      const to = routeDestination(w, r)
      return !!to && routeStock(w, b, g, to) > 0
    }) ?? false
  )
}

export function routeDemand(w: World, b: Entity, r: Route, ledger?: Ledger) {
  const cargo = b.kind === 'building' ? undefined : courierCargo(w, b)
  const space = cargo ? 100 - total(b.inv) - total(cargo) - (ledger?.volume(b) ?? 0)
    : room(b, r.good, ledger?.loads(b))
  const ceiling = b.id === r.target ? r.supply : r.overflowSupply ?? Infinity
  const open = ceiling - (b.inv[r.good] ?? 0) - (cargo?.[r.good] ?? 0) - (ledger?.incoming(b, r.good) ?? 0)
  return Math.max(0, Math.min(space, open))
}

export function effectivePriority(w: World, r: Route) {
  return w.entities[r.source].fit === 'vault' ? Math.min(2, r.priority) : r.priority
}

// An upgrade's site stock is a sink even if the building also has a loading dock.
type Haul = Extract<AssignmentAction, { kind: 'haul' }>
type Link = Pick<Route, 'source' | 'target' | 'good' | 'overflow'>
const isLink = (a: AssignmentAction): a is Haul =>
  a.kind === 'haul' && !a.missing && !a.completed && !a.site

function networkLinks(w: World, editing?: Entity) {
  const result: Link[] = [...(w.factions.p.network?.routes ?? [])]
  for (const d of live(w, 'p'))
    if (d !== editing && d.assignment) result.push(...d.assignment.actions.filter(isLink))
  return result
}

// Keep suspended routes and overflow paths in the graph so resuming a route
// or filling a dock cannot cause a cycle. Different goods have separate nodes.
type Graph = Map<string, string[]>
function connect(graph: Graph, r: Link) {
  const from = r.good + ':' + r.source
  const destinations = graph.get(from) ?? []
  destinations.push(r.good + ':' + r.target)
  if (r.overflow) destinations.push(r.good + ':' + r.overflow)
  graph.set(from, destinations)
}

function loops(routes: Link[]) {
  const outgoing: Graph = new Map()
  const indegree = new Map<string, number>()
  for (const r of routes) connect(outgoing, r)
  for (const targets of outgoing.values())
    for (const to of targets) indegree.set(to, (indegree.get(to) ?? 0) + 1)
  // Topological sort is linear even for a very long chain in an imported save.
  const pending = [...outgoing.keys()].filter((id) => !indegree.has(id))
  while (pending.length) {
    for (const to of outgoing.get(pending.pop()!) ?? []) {
      const n = indegree.get(to)! - 1
      if (n) indegree.set(to, n)
      else {
        pending.push(to)
        indegree.delete(to)
      }
    }
  }
  return indegree.size > 0
}

// Existing links are acyclic. A new named haul is invalid exactly when
// there is already a path from its destination back to its source.
function closesLoop(graph: Graph, a: Haul) {
  const goal = a.good + ':' + a.source
  const reached = new Set([a.good + ':' + a.target])
  for (const node of reached) {
    if (node === goal) return true
    for (const next of graph.get(node) ?? []) reached.add(next)
  }
  return false
}

export function circularHaul(w: World, d: Entity, draft: AssignmentAction[], a: Haul, stored: boolean) {
  if (!isLink(a)) return false
  const graph: Graph = new Map()
  // Snapshot validation checks the combined graph once, after validating
  // all individual actions and repairing conflicts from older revisions.
  if (!stored) for (const link of networkLinks(w, d)) connect(graph, link)
  for (const leg of draft) if (isLink(leg)) connect(graph, leg)
  return closesLoop(graph, a)
}

// Revision 8 allowed cycles across dots and between assignments and routes.
// Preserve routes, then earlier assignments, retaining every unrelated action.
export function migrateLogistics9(w: World) {
  const routes = w.factions.p.network?.routes ?? []
  if (!loops(networkLinks(w))) return
  const graph: Graph = new Map()
  for (const r of routes) connect(graph, r)
  const assigned = live(w, 'p').filter((d) => d.assignment)
    .sort((a, b) => a.assignment!.revision - b.assignment!.revision)
  for (const d of assigned) {
    const area = d.assignment!
    for (let i = 0; i < area.actions.length; i++) {
      const leg = area.actions[i]
      if (!isLink(leg)) continue
      if (!closesLoop(graph, leg)) {
        connect(graph, leg)
        continue
      }
      if (leg.id === area.activeActionId || area.actions.length === 1) {
        delete d.task
        delete area.activeActionId
        delete area.arriving
        if (d.rest === undefined) d.status = 'Circular haul removed · cargo retained'
      }
      area.lastRun?.splice(i, 1)
      area.actions.splice(i--, 1)
      log(w, d.name + ' · Removed circular ' + goods[leg.good] + ' haul. Review this assignment.', d.id, 'alert')
    }
    if (!area.actions.length) delete d.assignment
  }
}

// Moving surplus between stores alone is not productive work. Credit a
// demand fulfilled, a processor cleared, or a new load delivered from a mine.
export function usefulDelivery(w: World, to: Entity, good: Good, from?: Entity) {
  if (!from || isPlant(from) || isPlant(to) || to.kind !== 'building') return true
  const held = to.inv[good] ?? 0
  return (to.keep?.[good] ?? 0) > held || !!w.factions.p.network?.routes.some((r) =>
    r.target === to.id && r.good === good && r.supply > held && !r.suspended)
}

const quantity = (n: number) => Number.isSafeInteger(n) && n > 0 && n <= 9999
const priority = (p: number) => p === 1 || p === 2 || p === 3

function validPolicy(r: Route) {
  return quantity(r.supply) && priority(r.priority) && typeof r.suspended === 'boolean'
    && (r.low === undefined || (Number.isSafeInteger(r.low) && r.low >= 0 && r.low < r.supply))
    && (r.refilling === undefined || (typeof r.refilling === 'boolean' && r.low !== undefined))
    && (r.overflowSupply === undefined || (!!r.overflow && quantity(r.overflowSupply)))
}

function capacityIssue(w: World, r: Route) {
  const limit = targetLimit(w.entities[r.target], r.good)
  if (r.supply > limit) return 'Supply exceeds destination capacity of ' + limit
  if (r.overflow && r.overflowSupply && r.overflowSupply > targetLimit(w.entities[r.overflow], r.good))
    return 'Overflow ceiling exceeds destination capacity'
  return ''
}

export function routeIssue(w: World, r: Route, added: Route[] = []) {
  const source = w.entities[r.source]
  if (!storable(r.good)) return 'Choose a storable material'
  const targets = [...live(w, 'p').filter(hub), ...districtStores(w)]
  if (typeof r.source !== 'string' || !source || !targets.includes(source) || !sourceFits(source, r.good))
    return 'Select storage or a processor that produces this material'
  if (r.overflow !== undefined) {
    if (!logisticsHall(w)) return 'Build a Logistics Hall to divert overflow'
    if (r.overflow === r.target) return 'Choose a separate overflow destination'
  }
  for (const id of r.overflow === undefined ? [r.target] : [r.target, r.overflow]) {
    const b = targets.find((e) => e.id === id)
    if (!b || !acceptsStock(b, r.good)) return 'Choose a destination that accepts this material'
    if (id === r.source) return 'Connect two different locations'
  }
  if (!validPolicy(r)) return 'Choose a positive Supply, a lower refill point and a valid priority'
  const issue = capacityIssue(w, r)
  if (issue) return issue
  const routes = w.factions.p.network?.routes ?? []
  if ([...routes, ...added].some((l) => l.source === r.source && l.target === r.target && l.good === r.good))
    return 'This route already exists'
  if (loops([...networkLinks(w), ...added, r])) return 'This would circulate the same goods. Check assignments, supply lines and overflow.'
  return ''
}

function remove(w: World, route: Route) {
  for (const d of live(w, 'p'))
    if (d.task?.route === route.id) {
      delete d.task
      if (d.rest === undefined) d.status = 'Route removed · returning to automatic work'
    }
  const routes = w.factions.p.network!.routes
  routes.splice(routes.indexOf(route), 1)
}

export function disconnectHub(w: World, id: string) {
  for (const trip of w.factions.p.work?.imports ?? []) if (trip.target === id) delete trip.target
  const network = w.factions.p.network
  if (!network) return
  for (const r of [...network.routes]) {
    if (r.source === id || r.target === id) remove(w, r)
    else if (r.overflow === id) {
      delete r.overflow
      delete r.overflowSupply
      for (const d of live(w, 'p')) if (d.task?.route === r.id && d.task.target === id) delete d.task
    }
  }
}

// This fingerprint deliberately excludes the live refill state and cargo.
export function policyKey(r: Route) {
  return JSON.stringify([r.id, r.source, r.target, r.good, r.priority, r.supply, lowWater(r),
    r.overflow ?? '', r.overflowSupply ?? 0, r.suspended])
}

export function changedPolicy(r: Route, patch: Partial<Route>) {
  const next = { ...r }
  if (patch.priority !== undefined) next.priority = patch.priority
  if (patch.suspended !== undefined) next.suspended = patch.suspended
  if (patch.supply !== undefined) next.supply = patch.supply
  if (patch.low !== undefined) next.low = patch.low
  if (patch.overflowSupply === 0) delete next.overflowSupply
  else if (patch.overflowSupply !== undefined) next.overflowSupply = patch.overflowSupply
  return next
}

// Check the complete reviewed selection before releasing even one empty pickup.
export function groupChange(w: World, p: {
  ids: string[]; expected?: string[]; changes?: Partial<Route>[]
} & Partial<Route>, apply = false) {
  const routes = w.factions.p.network?.routes ?? []
  if (!Array.isArray(p.ids) || !p.ids.length || p.ids.length > routes.length || new Set(p.ids).size !== p.ids.length ||
    (p.expected !== undefined && (!Array.isArray(p.expected) || p.expected.length !== p.ids.length)) ||
    (p.changes !== undefined && (!Array.isArray(p.changes) || p.changes.length !== p.ids.length)))
    return 'Review the selected routes again'
  const edits = new Map<Route, Route>()
  for (const [i, id] of p.ids.entries()) {
    const r = routes.find((item) => item.id === id)
    if (!r || (p.expected && policyKey(r) !== p.expected[i])) return 'Route changed · review the selection again'
    const patch = p.changes ? p.changes[i] : p
    if (!patch || typeof patch !== 'object') return 'Invalid supply policy'
    const next = changedPolicy(r, patch)
    if (!validPolicy(next)) return 'Invalid supply policy · refill must be below Supply'
    if (next.supply !== r.supply || next.overflowSupply !== r.overflowSupply || patch.low !== undefined) {
      const issue = capacityIssue(w, next)
      if (issue) return issue
    }
    edits.set(r, next)
  }
  if (!apply) return ''
  for (const [r, next] of edits) {
    if (!next.overflowSupply) delete r.overflowSupply
    Object.assign(r, next)
    if (r.suspended) {
      for (const d of live(w, 'p')) {
        if (d.task?.route === r.id && d.task.source) {
          delete d.task
          if (d.rest === undefined) d.status = 'Route suspended · returning to automatic work'
        }
      }
    }
  }
  return ''
}

type CopyLine = { id: string; expected: string; source: string; target: string; good: Good; supply: number; overflow?: string }
export function copyIssue(w: World, lines: CopyLine[], apply = false) {
  const routes = w.factions.p.network?.routes ?? []
  if (!Array.isArray(lines) || !lines.length || lines.length > routes.length)
    return 'Choose routes to copy'
  const added: Route[] = []
  const seen = new Set<string>()
  for (const line of lines) {
    const base = routes.find((r) => r.id === line?.id)
    if (!base || seen.has(base.id) || policyKey(base) !== line.expected) return 'Source changed · review the copy again'
    seen.add(base.id)
    const { source, target, good, supply, overflow } = line
    const next: Route = { id: '', source, target, good, supply, priority: base.priority, suspended: base.suspended }
    if (base.low !== undefined) next.low = Math.min(supply - 1, base.low)
    if (overflow) {
      next.overflow = overflow
      if (base.overflowSupply) next.overflowSupply = base.overflowSupply
    }
    const issue = routeIssue(w, next, added)
    if (issue) return 'Line ' + (added.length + 1) + ' · ' + issue
    added.push(next)
  }
  if (apply) for (const r of added) {
    r.id = uid(w)
    routes.push(r)
  }
  return ''
}

export function cmdNetwork(w: World, action: string, p: any): string | undefined {
  const f = w.factions.p
  if (action === 'networkKeep' || action === 'networkSpace') {
    const b = w.entities[p.target]
    if (typeof p.target !== 'string' || !b || !operational(b) || !storageCapacity(b)) return 'Select a storage hub'
    const g: Good = p.good
    if (!storable(g) || !acceptsStock(b, g)) return 'Choose a material this hub accepts'
    const key = action === 'networkKeep' ? 'keep' : 'minSpace'
    if (key === 'minSpace' && (b.dedicated || b.pending)) return 'Reserve space at a mixed store'
    if (p.count === 0) {
      if (b[key]) delete b[key][g]
      return ''
    }
    if (!quantity(p.count) || policyVolume({ ...b, [key]: { ...b[key], [g]: p.count } }) > storageCapacity(b))
      return 'Keep limits and reserved space must fit this hub’s capacity'
    b[key] ??= {}
    b[key][g] = p.count
    return ''
  }
  if (action === 'networkRoute') {
    const r: Route = {
      id: '', source: p.source, target: p.target, good: p.good,
      supply: p.supply, priority: p.priority, suspended: false, overflow: p.overflow,
      low: p.low, overflowSupply: p.overflowSupply,
    }
    const issue = routeIssue(w, r)
    if (issue) return issue
    r.id = uid(w)
    const network = (f.network ??= { routes: [] })
    network.routes.push(r)
    log(w, 'Supply line opened · ' + goods[r.good] + ' to ' + w.entities[r.target].name, r.target)
    return ''
  }
  if (action === 'networkGroup') return groupChange(w, p, true)
  if (action === 'networkCopy') return copyIssue(w, p.lines, true)
  if (action !== 'networkChange' && action !== 'networkRemove' && action !== 'networkMove') return
  const routes = f.network?.routes ?? []
  const route = routes.find((r) => r.id === p.id)
  if (!route) return 'Choose a current supply line'
  if (action === 'networkRemove') remove(w, route)
  else if (action === 'networkMove') {
    const rank = routes.filter((r) => effectivePriority(w, r) === effectivePriority(w, route))
    const neighbor = rank[rank.indexOf(route) + p.move]
    if ((p.move !== 1 && p.move !== -1) || !neighbor || (p.neighbor && neighbor.id !== p.neighbor))
      return 'Check the current tie order'
    const i = routes.indexOf(route), j = routes.indexOf(neighbor)
    routes[i] = neighbor
    routes[j] = route
  } else {
    const patch = ['priority', 'supply', 'low', 'overflowSupply'].includes(p.field) ? { [p.field]: Number(p.value) } : p
    return groupChange(w, { ...patch, ids: [route.id] }, true)
  }
  return ''
}

export function outboundLimit(w: World, from: Entity) {
  return 1 + (from.improvements?.storage ?? 0) + Number(from.fit === 'depot' && supplied(w, from))
}

// Called after explicit assignments but before the ordinary local planner.
// Use its booking tables so a named dot, a construction job and a route
// cannot all claim the same product on the same planning tick.
export function tickNetwork(w: World, crew = live(w, 'p'), claims?: Claims, preview?: { hub: Entity; limit: number }) {
  const routes = w.factions.p.network?.routes
  if (!routes?.length) return
  const own = live(w, 'p')
  const workers = crew.filter(
    (d) =>
      d.kind === 'dot' &&
      d.dotType === 'worker' &&
      !d.mission &&
      !d.post &&
      !d.assignment &&
      !d.task &&
      !d.conversion &&
      d.rest === undefined &&
      !total(d.inv),
  )
  if (!workers.length) return
  const ledger = shipmentClaims(w, own)
  const busy = new Set(own.flatMap((d) => (d.task?.route ? [d.task.route] : [])))
  const departures = new Map<string, number>()
  for (const r of routes) if (busy.has(r.id)) departures.set(r.source, (departures.get(r.source) ?? 0) + 1)
  for (const r of [...routes].sort((a, b) => effectivePriority(w, b) - effectivePriority(w, a))) {
    if (!workers.length) break
    if (r.suspended || busy.has(r.id)) continue
    const from = w.entities[r.source]
    const jobs = departures.get(from.id) ?? 0
    const limit = preview?.hub === from ? preview.limit : outboundLimit(w, from)
    if (jobs >= limit || claims?.booked(from, r.good)) continue
    const to = routeDestination(w, r, ledger)
    if (!to || claims?.claimed(to, r.good) || routeStock(w, from, r.good, to) <= ledger.outgoing(from, r.good)) continue
    const score = (d: Entity) => dist(d, from) / (d.career === 'porter' ? 2 : 1)
    const carrier = workers.reduce((a, b) => score(a) < score(b) || (score(a) === score(b) && a.id < b.id) ? a : b)
    workers.splice(workers.indexOf(carrier), 1)
    carrier.task = { kind: 'unload', route: r.id, source: from.id, target: to.id, good: r.good }
    carrier.lastTrade = 'hauling'
    carrier.status = 'Collecting ' + goods[r.good] + ' at ' + from.name
    departures.set(from.id, jobs + 1)
    claims?.reserve(carrier)
    ledger.reserve(carrier)
  }
}

export function driveRoute(
  w: World,
  u: Entity,
  task: Task,
  capacity: number,
  dock: (w: World, u: Entity, b: Entity) => boolean,
) {
  const r = w.factions.p.network?.routes.find((r) => r.id === task.route)
  const to = w.entities[task.target!]
  const done = (status: string) => {
    delete u.task
    u.status = status
  }
  if (!r || !to) return done('Route unavailable')
  const g = r.good
  if (blocked(w, r, to.id)) {
    u.status = 'Route blocked by guardian'
    return
  }
  // Check the local stock floor while travelling, then rebuild the full
  // reservation ledger at the point of transfer.
  if (task.source) {
    if (to.id !== r.target && !logisticsHall(w)) return done('Overflow paused')
    const from = w.entities[task.source]
    if (r.suspended || !routeStock(w, from, g, to) || !routeDemand(w, to, r)) return done('Waiting for stock')
    if (!dock(w, u, from)) return
  } else if (!dock(w, u, to)) return
  // Exclude this carrier's own booking. A lowered limit must never erase
  // physical units, divert a load, or keep a route permanently occupied.
  const ledger = shipmentClaims(w, live(w, 'p').filter(d => d !== u))
  const space = routeDemand(w, to, r, ledger)
  const retain = () => {
    u.task = { kind: 'hold', manual: true }
    u.status = 'Target full · ' + u.inv[g] + ' ' + goods[g] + ' retained · choose a return store'
  }
  if (!space) return task.source ? done('Destination full') : retain()
  if (task.source) {
    const from = w.entities[task.source]
    const n = Math.min(routeStock(w, from, g, to) - ledger.outgoing(from, g), capacity - total(u.inv), space)
    if (n <= 0 || r.suspended) return done('Waiting for stock')
    from.inv[g]! -= n
    departed(w, from, g, n)
    u.inv[g] = (u.inv[g] ?? 0) + n
    delete task.source
    refreshPledges(w)
    u.status = 'Carrying ' + n + ' ' + goods[g] + ' to ' + to.name
    return
  }
  const n = Math.min(u.inv[g] ?? 0, space)
  if (n) {
    const from = w.entities[r.source]
    const useful = to.id === r.target || usefulDelivery(w, to, g, from)
    to.inv[g] = (to.inv[g] ?? 0) + n
    if (r.low !== undefined && r.target === to.id) r.refilling = refilling(w,r)
    delivered(w, to, g, n)
    u.inv[g]! -= n
    if (!u.inv[g]) delete u.inv[g]
    refreshPledges(w)
    if (useful) {
      earnAP(u, 'delivery')
      recordTrialDelivery(w, from, to)
    }
    if (!u.history.some((s) => s.startsWith('First delivery')))
      u.history.push('First delivery · ' + n + ' ' + goods[g] + ' to ' + to.name)
  }
  if (u.inv[g]) return retain()
  done('Delivered ' + goods[g])
}

export function routeStatus(w: World, r: Route) {
  const from = w.entities[r.source]
  const d = live(w, 'p').find((d) => d.task?.route === r.id)
  if (d) {
    if (blocked(w, r, d.task!.target!)) return 'Guardian blocks the route'
    const destination = w.entities[d.task!.target!]
    const { ticks, sleep } = deliveryForecast(w, d, d.task!.source ? [from, destination] : [destination])
    return d.name + (d.rest !== undefined ? ' resting · cargo reserved' : '') + ' → ' + destination.name +
      (ticks === undefined ? ' · too far before next rest' : ' · ~' + Math.ceil(ticks / 20) + 's') +
      (sleep ? ' including ' + Math.ceil(sleep / 20) + 's sleep' : '')
  }
  if (r.suspended) return 'Suspended'
  if (!routeDestination(w, r)) {
    if (blocked(w, r, r.target)) return 'Guardian blocks the route'
    const to = w.entities[r.target]
    if (!refilling(w, r) && (to.inv[r.good] ?? 0) < r.supply && targetLimit(to, r.good) >= r.supply)
      return 'Waiting for stock to reach ' + lowWater(r)
    if (to.kind !== 'building' && courierCargo(w, to)[r.good]) return 'District courier en route'
    return !acceptsStock(to, r.good)
      ? 'Destination no longer accepts this material'
      : (to.inv[r.good] ?? 0) >= r.supply
        ? 'Target reached'
        : 'Destination full'
  }
  if (!routeStock(w, from, r.good, routeDestination(w,r)))
    return from.keep?.[r.good] && from.inv[r.good]
      ? 'Protected stock · lower Keep'
      : isPlant(from)
        ? from.status || 'Waiting for production'
        : 'Waiting for stock at ' + from.name
  const routes = w.factions.p.network!.routes
  const busy = live(w, 'p').filter(
    (d) => d.task?.route && routes.some((l) => l.id === d.task!.route && l.source === r.source),
  )
  return busy.length >= outboundLimit(w, from)
    ? 'Source busy · another route is running'
    : 'Waiting for a free carrier'
}

export function validNetwork(w: World, includeAssignments = true) {
  const network = w.factions.p.network
  if (network !== undefined && !Array.isArray(network?.routes)) return false
  const routes = network?.routes ?? []
  const entities = Object.values(w.entities)
  const destinations = new Set(
    routes.length ? [...entities.filter(hub), ...districtStores(w)].map((e) => e.id) : [],
  )
  const byId = new Map<string, Route>()
  const links = new Set<string>()
  for (const r of routes) {
    if (
      !r ||
      typeof r.id !== 'string' ||
      !/^e[1-9]\d*$/.test(r.id) ||
      byId.has(r.id) ||
      !destinations.has(r.source) ||
      !destinations.has(r.target) ||
      (r.overflow !== undefined && (!destinations.has(r.overflow) || r.overflow === r.target)) ||
      !storable(r.good) ||
      !validPolicy(r) ||
      Number(r.id.slice(1)) > w.serial ||
      w.entities[r.id]
    )
      return false
    const key = JSON.stringify([r.source, r.target, r.good])
    if (links.has(key)) return false
    links.add(key)
    byId.set(r.id, r)
  }
  if (loops(includeAssignments ? networkLinks(w) : routes)) return false
  const busy = new Set<string>()
  for (const e of entities) {
    if (
      e.keep !== undefined &&
      (!e.keep ||
        typeof e.keep !== 'object' ||
        Array.isArray(e.keep) ||
        !operational(e) ||
        !storageCapacity(e) ||
        total(e.keep) > storageCapacity(e) ||
        Object.entries(e.keep).some(([g, n]) => !storable(g) || !quantity(n) || !acceptsStock(e, g as Good)))
    )
      return false
    if (e.minSpace !== undefined && (!e.minSpace || typeof e.minSpace !== 'object' ||
      Array.isArray(e.minSpace) || !operational(e) || !storageCapacity(e) || e.dedicated || e.pending ||
      Object.entries(e.minSpace).some(([g, n]) => !storable(g) || !quantity(n)) ||
      policyVolume(e) > storageCapacity(e))) return false
    if (e.training?.task?.route !== undefined) return false
    const task = e.task
    if (task?.route === undefined) continue
    const r = byId.get(task.route)
    if (
      !r ||
      busy.has(r.id) ||
      e.kind !== 'dot' ||
      e.owner !== 'p' ||
      e.dotType !== 'worker' ||
      e.assignment ||
      e.dead ||
      e.conversion ||
      e.mission ||
      task.kind !== 'unload' ||
      task.manual ||
      task.good !== r.good ||
      !task.target ||
      (task.target !== r.target && task.target !== r.overflow) ||
      (task.source !== undefined ? task.source !== r.source : !e.inv[r.good])
    )
      return false
    busy.add(r.id)
  }
  return true
}
