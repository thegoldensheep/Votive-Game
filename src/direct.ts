import { Entity, Faction, Good, ID, Point, World, dist, live, move } from './model'
import { canMine, goods } from './data'
import { count, covers } from './stock'
import { haste } from './civic'
import { transit } from './regions'
import { available, canDirect, capacity, constructionCost, locked, recipes, release, room, store } from './economy'

// The order outlives a single trip. Only u.task reserves goods, a post, or
// space in a receiving store, just like an automatically scheduled worker.
type DirectOrder =
  | { kind: 'hold' }
  | ({ kind: 'move' } & Point)
  | { kind: 'mine' | 'deliver' | 'build' | 'operate'; target: ID }

function hold(u: Entity, status = 'Holding position') {
  u.manual = { kind: 'hold' }
  u.status = status
}

function targetIssue(f: Faction, kind: string, b: Entity) {
  if (!b || b.dead) return 'Target unavailable'
  if (kind === 'mine')
    return b.kind === 'resource' && b.surveyed?.[f.id] && canMine(b.type, f.age)
      ? ''
      : 'Choose a surveyed deposit available in this age'
  if (b.kind !== 'building' || b.owner !== f.id || b.foundation) return 'Choose a friendly building'
  if (kind === 'build') return b.built ? 'Built' : ''
  if (kind === 'operate') return b.built && recipes[b.type] ? '' : 'Choose a production building'
  if (kind === 'deliver') return store(b) ? '' : 'Choose a friendly store'
  return 'Unknown worker order'
}

export function cmdDirect(w: World, f: Faction, action: string, p: any): string | undefined {
  if (action !== 'dotOrder') return
  const u = w.entities[p.actor]
  if (!u || u.owner !== f.id || !canDirect(u)) return 'Release this civilian from service first'
  const kind = p.kind
  if (kind === 'auto') {
    if (u.manual) {
      delete u.manual
      release(u)
    }
    return ''
  }
  let order: DirectOrder
  if (kind === 'move') {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return 'Choose a destination'
    order = { kind, x: p.x, y: p.y }
  } else {
    const b = w.entities[p.target]
    const error = targetIssue(f, kind, b)
    if (error) return error
    if (kind === 'operate' && live(w, f.id).some((v) =>
      v !== u && v.task?.phase === 'operate' && v.task.dest === b.id,
    )) return 'Operator already assigned'
    if (kind === 'deliver' && !u.inv.length) return 'No cargo to deliver'
    if (u.manual?.kind === kind && u.manual.target === b.id) return ''
    order = { kind, target: b.id }
  }
  release(u)
  u.manual = order
  // Reserve immediately, but movement and extraction happen only on ticks.
  if (kind === 'move') u.status = 'Moving'
  else direct(w, u)
  return ''
}

function nearestStore(w: World, u: Entity, from: Entity) {
  return live(w, u.owner)
    .filter((b) => store(b) && !b.paused)
    .sort((a, b) => dist(from, a) - dist(from, b))
    .find((b) => room(w, b) > 0)
}

function unload(w: World, u: Entity, b = nearestStore(w, u, u)) {
  const g = u.inv[0].g
  const n = b ? Math.min(count(u.inv, g), room(w, b)) : 0
  if (!n || !b) {
    u.status = 'Storage full · add a depot'
    return
  }
  u.role = 'haul'
  u.task = { phase: 'deliver', dest: b.id, g, n, progress: 0 }
  u.status = 'Delivering to ' + b.name
}

function mining(w: World, u: Entity, seam: Entity) {
  const g = seam.type as Good
  if (u.inv.some((lot) => lot.g !== g) || count(u.inv) >= capacity(w, u)) return unload(w, u)
  const dest = nearestStore(w, u, seam)
  if (!dest) {
    u.status = 'Storage full · add a depot'
    return
  }
  const held = count(u.inv, g)
  const reserved = live(w, u.owner).reduce((total, other) => {
    const t = other.task
    return t?.phase === 'mine' && t.src === seam.id
      ? total + Math.max(0, t.n - count(other.inv, g))
      : total
  }, 0)
  const n = Math.min(capacity(w, u), room(w, dest), held + Math.floor(seam.stock) - reserved)
  if (n <= held) {
    if (held) return unload(w, u, dest)
    u.status = 'Waiting for replenishment'
    return
  }
  u.role = 'mine'
  u.status = 'Mining ' + seam.name
  u.task = { phase: 'mine', src: seam.id, dest: dest.id, g, n, progress: 0 }
}

// Supply the site as well as building it. Respect all local-only proofs,
// reserved goods and already scheduled deliveries when choosing a load.
function supply(w: World, u: Entity, b: Entity) {
  const cost = constructionCost(b)
  if (covers(b.inv, cost)) {
    u.role = 'build'
    u.task = { phase: 'build', dest: b.id, n: 0, progress: 0 }
    u.status = 'Building ' + b.name
    return
  }
  const own = live(w, u.owner)
  const sources = own
    .filter((s) => s.home === b.home && !s.paused &&
      (store(s) || s.kind === 'cache' || (s.built && recipes[s.type])))
    .sort((a, c) => dist(u, a) - dist(u, c))
  u.status = 'Waiting for deliveries'
  for (const g of Object.keys(cost) as Good[]) {
    const incoming = own.reduce((n, e) => n + (e.task?.dest === b.id && e.task.g === g ? e.task.n : 0), 0)
    const missing = cost[g]! - count(b.inv, g) - incoming
    if (missing <= 0) continue
    u.status = 'Waiting for ' + goods[g]
    const allowed = (e: Entity) => count(e.inv, g, (l) =>
      !b.local || (l.owner === b.owner && l.origin === b.home && (g === 'O' || !!l.local)),
    )
    const held = allowed(u)
    if (held && held === count(u.inv, g)) {
      u.role = 'haul'
      u.task = { phase: 'deliver', dest: b.id, g, n: Math.min(held, missing), progress: 0 }
      u.status = 'Supplying ' + b.name
      return
    }
    if (u.inv.length) continue
    for (const s of sources) {
      if (recipes[s.type] && recipes[s.type].g !== g) continue
      const n = Math.min(missing, capacity(w, u), available(w, s, g) - locked(s, g), allowed(s))
      if (n <= 0) continue
      u.role = 'haul'
      u.task = { phase: 'pick', src: s.id, dest: b.id, g, n, progress: 0 }
      u.status = 'Fetching ' + goods[g]
      return
    }
  }
  if (u.inv.length) unload(w, u)
}

export function direct(w: World, u: Entity) {
  const order: DirectOrder = u.manual
  if (u.task || order.kind === 'hold') return
  if (order.kind === 'move') {
    const speed = 55 * haste(w, u) * (u.inv.length ? transit(w, u) : 1)
    if (move(u, order, speed)) hold(u)
    return
  }
  const b = w.entities[order.target]
  const error = targetIssue(w.factions[u.owner], order.kind, b)
  if (error) return hold(u, error + ' · holding')
  if (b.paused) {
    u.status = b.name + ' paused'
    return
  }
  switch (order.kind) {
    case 'deliver':
      return u.inv.length ? unload(w, u, b) : hold(u, 'Delivered · holding')
    case 'mine':
      return mining(w, u, b)
    case 'build':
      return supply(w, u, b)
    case 'operate':
      if (u.inv.length) return unload(w, u)
      if (b.operator && b.operator !== u.id) {
        u.status = 'Waiting for operator post'
        return
      }
      u.role = 'operate'
      u.task = { phase: 'operate', dest: b.id, n: 0, progress: 0 }
      u.status = 'Operating ' + b.name
  }
}
