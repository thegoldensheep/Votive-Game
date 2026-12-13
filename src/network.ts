import { earnAP } from './growth'
import { activeTide, courierCargo, districtStores, sites } from './campaign'
import { goods, speeds } from './data'
import { walkingSeconds } from './gates'
import { dist, live, log, uid, type Entity, type Good, type Task, type World } from './model'
import { available, isPlant, operational, recipe, room, storageCapacity, total } from './production'

export interface Route {
  id: string
  source: string
  target: string
  good: Good
  supply: number
  priority: 1 | 2 | 3
  overflow?: string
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
export function routeStock(w: World, b: Entity, g: Good) {
  if (b.kind === 'building') return available(b, g)
  const work = w.factions.p.work!
  const site = sites.find((s) => work.sites[s].id === b.id)
  const order =
    work.jobs.find((j) => j.site === site) ??
    work.cycle?.parts.find((p) => p.site === site && p.stage === 'supply')
  return Math.max(0, (b.inv[g] ?? 0) - (order?.cost[g] ?? 0))
}

function blocked(w: World, r: Route, target: string) {
  const tide = activeTide(w)
  if (tide?.kind !== 'Guardian') return false
  const id = w.factions.p.work!.sites[tide.site].id
  return r.source === id || target === id
}

function destination(w: World, r: Route) {
  if (routeDemand(w, w.entities[r.target], r) && !blocked(w, r, r.target)) return w.entities[r.target]
  return r.overflow && !blocked(w, r, r.overflow) && logisticsHall(w) && routeDemand(w, w.entities[r.overflow], r)
    ? w.entities[r.overflow]
    : undefined
}

// Leave output on the loading dock for a waiting carrier instead of
// letting automatic stock tidying divert it into unrelated storage.
export function awaitingCarrier(w: World, b: Entity, g: Good) {
  return (
    w.factions.p.network?.routes.some(
      (r) => r.source === b.id && r.good === g && !r.suspended && !!destination(w, r),
    ) ?? false
  )
}

export function routeDemand(w: World, b: Entity, r: Route) {
  const cargo = b.kind === 'building' ? undefined : courierCargo(w, b)
  const space = cargo ? 100 - total(b.inv) - total(cargo) : room(b, r.good)
  const open = b.id === r.target ? r.supply - (b.inv[r.good] ?? 0) - (cargo?.[r.good] ?? 0) : space
  return Math.max(0, Math.min(space, open))
}

export function effectivePriority(w: World, r: Route) {
  return w.entities[r.source].fit === 'vault' ? Math.min(2, r.priority) : r.priority
}

// A material may fan out to different consumers, but never feed back into
// itself, even if one of the links is an overflow or temporarily suspended.
function loops(routes: Route[]) {
  const outgoing = new Map<string, string[]>()
  const indegree = new Map<string, number>()
  for (const r of routes) {
    const from = r.good + ':' + r.source
    const destinations = outgoing.get(from) ?? []
    for (const id of [r.target, r.overflow])
      if (id) {
        const to = r.good + ':' + id
        destinations.push(to)
        indegree.set(to, (indegree.get(to) ?? 0) + 1)
      }
    outgoing.set(from, destinations)
  }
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

const quantity = (n: number) => Number.isSafeInteger(n) && n > 0 && n <= 9999
const priority = (p: number) => p === 1 || p === 2 || p === 3

export function routeIssue(w: World, r: Route) {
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
  if (!quantity(r.supply) || !priority(r.priority)) return 'Choose a positive stock target and priority'
  const routes = w.factions.p.network?.routes ?? []
  if (routes.some((l) => l.source === r.source && l.target === r.target && l.good === r.good))
    return 'This route already exists'
  if (loops([...routes, r])) return 'This would circulate the same goods back to their source'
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
  const network = w.factions.p.network
  if (!network) return
  for (const r of [...network.routes]) {
    if (r.source === id || r.target === id) remove(w, r)
    else if (r.overflow === id) delete r.overflow
  }
}

export function cmdNetwork(w: World, action: string, p: any): string | undefined {
  const f = w.factions.p
  if (action === 'networkKeep') {
    const b = w.entities[p.target]
    if (typeof p.target !== 'string' || !b || !operational(b) || !storageCapacity(b)) return 'Select a storage hub'
    const g: Good = p.good
    if (!storable(g) || !acceptsStock(b, g)) return 'Choose a material this hub accepts'
    if (p.count === 0) {
      if (b.keep) delete b.keep[g]
      return ''
    }
    if (!quantity(p.count) || total(b.keep ?? {}) - (b.keep?.[g] ?? 0) + p.count > storageCapacity(b))
      return 'Keep limits must fit this hub’s capacity'
    b.keep ??= {}
    b.keep[g] = p.count
    return ''
  }
  if (action === 'networkRoute') {
    const r: Route = {
      id: '',
      source: p.source,
      target: p.target,
      good: p.good,
      supply: p.supply,
      priority: p.priority,
      suspended: false,
      overflow: p.overflow,
    }
    const issue = routeIssue(w, r)
    if (issue) return issue
    r.id = uid(w)
    const network = (f.network ??= { routes: [] })
    network.routes.push(r)
    log(w, 'Supply line opened · ' + goods[r.good] + ' to ' + w.entities[r.target].name, r.target)
    return ''
  }
  if (action !== 'networkChange' && action !== 'networkRemove') return
  const route = f.network?.routes.find((r) => r.id === p.id)
  if (!route) return 'Choose a current supply line'
  if (action === 'networkRemove') remove(w, route)
  else {
    if (p.field === 'priority' || p.field === 'supply') p = { [p.field]: Number(p.value) }
    if (
      (p.suspended !== undefined && typeof p.suspended !== 'boolean') ||
      (p.supply !== undefined && !quantity(p.supply)) ||
      (p.priority !== undefined && !priority(p.priority))
    )
      return 'Invalid supply policy'
    route.priority = p.priority ?? route.priority
    route.supply = p.supply ?? route.supply
    route.suspended = p.suspended ?? route.suspended
    // Let loaded carriers finish a suspended trip. Release empty carriers.
    if (route.suspended) {
      for (const d of live(w, 'p'))
        if (d.task?.route === route.id && d.task.source) {
          delete d.task
          if (d.rest === undefined) d.status = 'Route suspended · returning to automatic work'
        }
    }
  }
  return ''
}

// Called after explicit assignments but before the ordinary local planner.
// Use its booking tables so a named dot, a construction job and a route
// cannot all claim the same product on the same planning tick.
export function tickNetwork(w: World, crew = live(w, 'p'), claims?: Claims) {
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
  const busy = new Set(own.flatMap((d) => (d.task?.route ? [d.task.route] : [])))
  const departures = new Map<string, number>()
  for (const r of routes) if (busy.has(r.id)) departures.set(r.source, (departures.get(r.source) ?? 0) + 1)
  for (const r of [...routes].sort((a, b) => effectivePriority(w, b) - effectivePriority(w, a))) {
    if (!workers.length) break
    if (r.suspended || busy.has(r.id)) continue
    const from = w.entities[r.source]
    const jobs = departures.get(from.id) ?? 0
    if (jobs >= (from.fit === 'depot' ? 2 : 1) || !routeStock(w, from, r.good) || claims?.booked(from, r.good))
      continue
    const to = destination(w, r)
    if (!to || claims?.claimed(to, r.good)) continue
    const score = (d: Entity) => dist(d, from) / (d.career === 'porter' ? 2 : 1)
    const carrier = workers.reduce((a, b) => (score(a) <= score(b) ? a : b))
    workers.splice(workers.indexOf(carrier), 1)
    carrier.task = { kind: 'unload', route: r.id, source: from.id, target: to.id, good: r.good }
    carrier.lastTrade = 'hauling'
    carrier.status = 'Collecting ' + goods[r.good] + ' at ' + from.name
    departures.set(from.id, jobs + 1)
    claims?.reserve(carrier)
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
  const space = routeDemand(w, to, r)
  if (!space) return done('Target full · cargo retained')
  if (task.source) {
    const from = w.entities[task.source]
    const n = Math.min(routeStock(w, from, g), capacity - total(u.inv), space)
    if (n <= 0 || r.suspended) return done('Waiting for stock')
    if (!dock(w, u, from)) return
    from.inv[g]! -= n
    u.inv[g] = (u.inv[g] ?? 0) + n
    delete task.source
    u.status = 'Carrying ' + n + ' ' + goods[g] + ' to ' + to.name
    return
  }
  if (!dock(w, u, to)) return
  const n = Math.min(u.inv[g] ?? 0, space)
  if (n) {
    to.inv[g] = (to.inv[g] ?? 0) + n
    u.inv[g]! -= n
    if (!u.inv[g]) delete u.inv[g]
    earnAP(u, 'delivery')
    if (!u.history.some((s) => s.startsWith('First delivery')))
      u.history.push('First delivery · ' + n + ' ' + goods[g] + ' to ' + to.name)
  }
  done('Delivered ' + goods[g])
}

export function routeStatus(w: World, r: Route) {
  const from = w.entities[r.source]
  const d = live(w, 'p').find((d) => d.task?.route === r.id)
  if (d) {
    if (blocked(w, r, d.task!.target!)) return 'Guardian blocks the route'
    if (d.rest !== undefined) return d.name + ' resting · cargo reserved'
    const destination = w.entities[d.task!.target!]
    const eta = d.task!.source
      ? walkingSeconds(w, d, from) + walkingSeconds(w, { ...d, x: from.x, y: from.y }, destination)
      : walkingSeconds(w, d, destination)
    return (
      d.name + ' → ' + destination.name + ' · ~' + Math.ceil(eta / speeds[w.factions.p.levels.movement ?? 0]) + 's'
    )
  }
  if (r.suspended) return 'Suspended'
  if (!destination(w, r)) {
    if (blocked(w, r, r.target)) return 'Guardian blocks the route'
    const to = w.entities[r.target]
    if (to.kind !== 'building' && courierCargo(w, to)[r.good]) return 'District courier en route'
    return !acceptsStock(to, r.good)
      ? 'Destination no longer accepts this material'
      : (to.inv[r.good] ?? 0) >= r.supply
        ? 'Target reached'
        : 'Destination full'
  }
  if (!routeStock(w, from, r.good))
    return from.keep?.[r.good] && from.inv[r.good]
      ? 'Protected stock · lower Keep'
      : isPlant(from)
        ? from.status || 'Waiting for production'
        : 'Waiting for stock at ' + from.name
  const routes = w.factions.p.network!.routes
  const busy = live(w, 'p').filter(
    (d) => d.task?.route && routes.some((l) => l.id === d.task!.route && l.source === r.source),
  )
  return busy.length >= (from.fit === 'depot' ? 2 : 1)
    ? 'Source busy · another route is running'
    : 'Waiting for a free carrier'
}

export function validNetwork(w: World) {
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
      !quantity(r.supply) ||
      !priority(r.priority) ||
      typeof r.suspended !== 'boolean' ||
      Number(r.id.slice(1)) > w.serial ||
      w.entities[r.id]
    )
      return false
    const key = JSON.stringify([r.source, r.target, r.good])
    if (links.has(key)) return false
    links.add(key)
    byId.set(r.id, r)
  }
  if (loops(routes)) return false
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
