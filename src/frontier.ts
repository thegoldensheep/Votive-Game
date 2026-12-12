import { Cost, Entity, Faction, Good, ID, Point, World, dist, live, log, move, spawn, uid } from './model'
import { buildings, goods } from './data'
import { codes, count, covers, put, take } from './stock'
import { available, birth, capacity, complete, local, release, room } from './economy'
import { bonus, onManifest, onReceipt, way } from './civic'
import { military } from './military'
import { biome, transit } from './regions'
import { survey, site, tickVision } from './vision'
export { startFrontier, known, visible, survey, site } from './vision'
export { panelFrontier } from './voyageUI'

export type Route = {
  id: ID
  f: ID
  a: ID
  b: ID
  crew: ID[]
  max: number
  pioneer?: ID
  founding: boolean
  paused: boolean
  waypoint?: Point
  g: Good
  keep: number
  goal: number
  back?: Good
  backGoal: number
  born: number
  trips: number
  regions: string[]
  loads: number
  lost: number
  delivered: number
  closed?: boolean
  status: string
  last?: string
  retire?: boolean
  once?: boolean
  shots: number[]
  settlers?: ID[]
  longest?: { id: ID; ticks: number }
}
export const routes = (w: World): Route[] => w.routes ?? []
const alive = (f: Faction, e: Entity) => !!e && !e.dead && e.owner === f.id
const good = (g: Good) => codes.includes(g)
const valid = (n: number, max = 240) => Number.isInteger(n) && n >= 0 && n <= max
export const store = (f: Faction, e: Entity) =>
  alive(f, e) && e.built && e.kind === 'building' && !!buildings[e.type]?.storage
const notice = (w: World, f: Faction, text: string, id: ID) => {
  if (f.id === 'p') log(w, text, id, 'route')
}
export function candidates(w: World, d: Entity) {
  return live(w, d.owner)
    .filter((e) => e.home === d.home && local(e) && !e.manual && !e.pinJob && !e.draft && count(e.inv) === 0)
    .sort((a, b) => Number(!!a.task) - Number(!!b.task) || dist(a, d) - dist(b, d))
}
function enroll(r: Route, e: Entity) {
  release(e)
  e.role = 'route'
  e.route = r.id
  e.voyage = { to: r.a, timer: 0, via: true }
  r.crew.push(e.id)
}
function offboard(u: Entity) {
  delete u.voyage
  delete u.route
  if (u.role === 'route') release(u)
}
function staged(w: World, d: Entity) {
  return (
    covers(d.inv, buildings.hub.cost) &&
    Object.entries(buildings.hub.cost).every(
      ([g, n]) => available(w, d, g as Good) - (d.routeHold?.[g] ?? 0) >= n,
    )
  )
}
export function stage(w: World, f: Faction, id: ID) {
  const d = w.entities[id]
  if (f.state !== 'Alive' || f.age < 3 || !store(f, d) || d.type !== 'dock' || d.expedition)
    return 'Select an available Age III trade dock.'
  d.request = { ...buildings.hub.cost }
  d.staging = true
  if (staged(w, d)) onManifest(w, d)
  return ''
}
function create(
  w: World,
  f: Faction,
  d: Entity,
  b: Entity,
  crew: Entity[],
  founding: boolean,
  policy: Partial<Route> = {},
) {
  const r: Route = {
    id: uid(w),
    f: f.id,
    a: d.id,
    b: b.id,
    crew: [],
    max: crew.length,
    founding,
    paused: false,
    g: 'O',
    keep: 0,
    goal: 8,
    backGoal: 8,
    born: w.tick,
    trips: 0,
    regions: [],
    loads: 0,
    lost: 0,
    delivered: 0,
    status: 'Assembling',
    shots: [],
    ...policy,
  }
  for (const u of crew) enroll(r, u)
  ;(w.routes ??= []).push(r)
  return r
}
export function found(
  w: World,
  f: Faction,
  id: ID,
  ore: ID,
  pioneer: ID,
  maxCrew = 2,
  selected?: ID[],
  settle = 1,
) {
  const d = w.entities[id],
    e = w.entities[ore],
    crew = w.entities[pioneer],
    pos = site(w, f, e)
  if (f.state !== 'Alive' || f.age < 4 || !store(f, d) || d.type !== 'dock' || d.expedition)
    return 'An available Age IV trade dock is required.'
  if (!d.powered || d.paused) return 'Restart the trade dock to fit carriers.'
  if (!pos) return 'Survey an ore seam at least 720 from existing settlements.'
  const free = candidates(w, d)
  const party = selected ? free.filter((u) => selected.includes(u.id)) : free
  if (selected && party.length !== selected.length)
    return 'The departure roster changed. Check availability again.'
  if (!party.includes(crew) || !maxCrew || !valid(maxCrew, 12) || !valid(settle, maxCrew) || !settle)
    return 'Choose an available civilian and up to 12 carriers.'
  if (!staged(w, d)) return 'Stage the full manifest and wait for other claims to clear.'
  stage(w, f, id)
  const old = Object.values(w.entities).find(
    (b) => b.owner === f.id && b.type === 'hub' && b.dead && b.completed && dist(b, e) < 360,
  )
  const base = {
    kind: 'building' as const,
    x: old?.x ?? pos.x,
    y: old?.y ?? pos.y,
    r: buildings.hub.r,
    name: old?.name ?? biome(w, pos) + ' ' + (1 + live(w, f.id).filter((b) => b.type === 'hub').length),
    type: 'hub',
    owner: f.id,
    work: 0,
    built: false,
    foundation: true,
    priority: 2,
    maxHp: military.buildings.hub,
    parent: d.home,
    status: 'Awaiting manifest',
  }
  const b = old
    ? Object.assign(old, base, {
        dead: false,
        hp: military.buildings.hub,
        inv: [],
        installed: [],
        fab: undefined,
      })
    : spawn(w, base)
  b.home = b.id
  const r = create(w, f, d, b, [crew, ...party.filter((u) => u !== crew)].slice(0, maxCrew), true, {
    pioneer,
  })
  d.expedition = r.id
  d.staging = false
  b.founders = [...r.crew]
  r.settlers = r.crew.slice(0, settle)
  delete f.outpost
  notice(w, f, crew.name + ' leads the founding voyage', b.id)
  return ''
}
function openRoute(w: World, f: Faction, p: any) {
  const a = w.entities[p.target],
    b = w.entities[p.to]
  if (!store(f, a) || !store(f, b) || a === b) return 'Choose two different operating stores.'
  if (
    a.home !== b.home &&
    (f.age < 4 || !live(w, f.id).some((e) => e.type === 'dock' && e.powered && e.built))
  )
    return 'Long haul needs a powered trade dock.'
  if (!good(p.g) || !valid(p.goal) || !p.goal || !valid(p.keep) || !valid(p.crew, 12) || !p.crew)
    return 'Check good, reserve, target and crew.'
  if (p.back && (!good(p.back) || p.back === p.g || !valid(p.max ?? 8)))
    return 'Choose different cargo on return.'
  const duplicate = routes(w).some(
    (r) =>
      r.f === f.id &&
      !r.closed &&
      ((r.a === b.id && r.b === a.id && (r.g === p.g || (r.back === p.back && p.back))) ||
        (r.a === a.id && r.b === b.id && (r.g === p.back || r.back === p.g))),
  )
  if (duplicate) return 'An existing line would send these goods straight back.'
  const crew = candidates(w, a)
    .filter((e) => !p.ids || p.ids.includes(e.id))
    .slice(0, p.once ? 1 : p.crew)
  if (p.ids && crew.length !== p.ids.length && !p.once) return 'Crew changed. Review the new roster.'
  if (!crew.length) return 'No available carriers at the source.'
  create(w, f, a, b, crew, false, {
    max: p.crew,
    g: p.g,
    keep: p.keep,
    goal: p.goal,
    back: p.back || undefined,
    backGoal: p.max ?? 8,
    once: !!p.once,
  })
  return ''
}
export function cmdFrontier(w: World, f: Faction, a: string, p: any): string | undefined {
  if (
    ![
      'propose',
      'aid',
      'survey',
      'stage',
      'unstage',
      'found',
      'route',
      'suspend',
      'withdraw',
      'crew',
      'waypoint',
      'hubBirth',
      'purpose',
      'pinSurvey',
    ].includes(a)
  )
    return
  if (f.state !== 'Alive') return 'A living pilot is required.'
  const d = w.entities[p.target]
  if (a === 'pinSurvey' && d?.seen?.[f.id] !== undefined) {
    if (f.mark === d.id) delete f.mark
    else f.mark = d.id
    return ''
  }
  if (a === 'propose') {
    if (p.clear) {
      delete f.outpost
      return ''
    }
    const e = w.entities[p.ore]
    if (f.age < 3 || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !site(w, f, e, p))
      return 'Choose known clear space within 360 of this surveyed ore and 720 from any city.'
    f.outpost = { x: p.x, y: p.y, ore: e.id }
    return ''
  }
  if (a === 'survey') return survey(w, f, p.target)
  if (a === 'stage') return stage(w, f, p.target)
  if (a === 'found') return found(w, f, p.target, p.ore, p.pioneer, p.crew, p.ids, p.settle)
  if (a === 'route') return openRoute(w, f, p)
  if (a === 'aid') {
    const b = w.entities[p.to]
    if (!store(f, d) || d.type !== 'dock' || !bonus(f, 's5'))
      return 'Mutual aid requires a trade dock and a trained steward.'
    if (d.aid) {
      delete d.aid
      return ''
    }
    if (!store(f, b) || b.home === d.home || !good(p.g) || !valid(p.keep) || !valid(p.goal) || !p.goal)
      return 'Choose a remote receiver, stock reserve and target.'
    d.aid = { to: b.id, keep: p.keep, goal: p.goal, g: p.g, next: w.tick }
    return ''
  }
  if (a === 'unstage' && store(f, d) && d.staging) {
    d.staging = false
    delete d.request
    return ''
  }
  if (a === 'hubBirth' && store(f, d) && d.type === 'hub') {
    if (d.census) return 'The settlement is already using a population target.'
    d.autoStart = !d.autoStart
    return ''
  }
  if (a === 'purpose' && typeof p.value === 'string') {
    f.purpose = p.value.slice(0, 100)
    return ''
  }
  const r = routes(w).find((r) => r.f === f.id && r.id === p.target && !r.closed && !r.retire)
  if (!r) return 'This route is no longer active.'
  if (a === 'suspend') {
    r.paused = !r.paused
    return ''
  }
  if (a === 'waypoint') {
    if (!p.clear && (!Number.isFinite(p.x) || !Number.isFinite(p.y))) return 'Select a waypoint.'
    if (p.clear) delete r.waypoint
    else r.waypoint = { x: p.x, y: p.y }
    for (const id of r.crew) {
      const v = w.entities[id].voyage
      if (v?.launched) v.via = false
    }
    return ''
  }
  if (a === 'crew') {
    const u = candidates(w, w.entities[r.a])[0]
    if (!u || r.crew.length >= 12) return 'No free carriers or assigned crew limit reached.'
    enroll(r, u)
    if (!r.pioneer && r.founding) r.pioneer = u.id
    return ''
  }
  if (a === 'withdraw') {
    retire(w, r)
    return ''
  }
  return 'Unavailable.'
}
function retire(w: World, r: Route) {
  r.retire = true
  const d = w.entities[r.a],
    b = w.entities[r.b]
  if (r.founding && !b.built && !b.dead) {
    if (b.inv.length)
      spawn(w, {
        kind: 'cache',
        owner: r.f,
        x: b.x,
        y: b.y,
        r: 8,
        home: d.home,
        inv: b.inv.splice(0),
        name: 'Returned manifest',
      })
    b.dead = true
  }
  if (d.expedition === r.id) {
    delete d.expedition
    delete d.request
  }
}
function incoming(w: World, r: Route, g: Good, dest: ID) {
  return r.crew.reduce((n, id) => {
    const u = w.entities[id]
    if (!u || u.dead) return n
    const ticket = u.voyage?.hold
    return (
      n +
      (u.voyage?.to === dest ? count(u.inv, g) : 0) +
      (ticket?.g === g && ticket.dest === dest && ticket.until > w.tick ? ticket.n : 0)
    )
  }, 0)
}
function needed(w: World, r: Route, b: Entity) {
  const out: Cost = {}
  for (const g of codes) {
    const n = (buildings.hub.cost[g] ?? 0) - count(b.inv, g) - incoming(w, r, g, b.id)
    if (n > 0) out[g] = n
  }
  return out
}
function plan(w: World, r: Route, u: Entity, s: Entity, d: Entity, cap: number) {
  const g = s.id === r.a ? r.g : r.back
  const request: Cost = r.founding ? needed(w, r, d) : g ? { [g]: s.id === r.a ? r.goal : r.backGoal } : {}
  const bill: Cost = {}
  let n = 0,
    limit = Math.min(cap, r.founding ? 88 : room(w, d))
  for (const k of codes) {
    if (!request[k]) continue
    const retain = r.founding ? 0 : Math.max(s.request?.[k] ?? 0, s.id === r.a ? r.keep : 0)
    const inTransit = r.founding ? 0 : routes(w).reduce((n, t) => n + incoming(w, t, k, d.id), 0)
    const want = request[k]! - (r.founding ? 0 : count(d.inv, k) + inTransit)
    const q = Math.min(want, limit - n, available(w, s, k) - retain - (s.routeHold?.[k] ?? 0))
    if (q > 0) {
      bill[k] = q
      n += q
    }
  }
  return { bill, n }
}
// A backhaul ticket is a stock and intake claim, never a second inventory.
function holdReturn(w: World, r: Route, u: Entity, cap: number) {
  const seconds = bonus(w.factions[r.f], 'l4')
  if (!seconds || !r.back || r.once || u.voyage.to !== r.b) return
  const { n } = plan(w, r, u, w.entities[r.b], w.entities[r.a], cap)
  if (!n) return
  u.voyage.hold = { g: r.back, n, source: r.b, dest: r.a, until: w.tick + seconds * 20 }
  accountHold(w, u, 1)
}
function accountHold(w: World, u: Entity, sign: number) {
  const h = u.voyage.hold
  if (!h) return
  const a = w.entities[h.source],
    b = w.entities[h.dest]
  a.routeHold ??= {}
  a.routeHold[h.g] = (a.routeHold[h.g] ?? 0) + sign * h.n
  b.incomingRoute = (b.incomingRoute ?? 0) + sign * h.n
  if (sign < 0) delete u.voyage.hold
}
function send(u: Entity, d: Entity) {
  u.voyage = { to: d.id, timer: 0, via: false, launched: true }
  u.status = (u.inv.length ? 'Carrying ' + count(u.inv) + ' → ' : 'Returning → ') + d.name
  d.incomingRoute = (d.incomingRoute ?? 0) + count(u.inv)
}
function unload(w: World, r: Route, u: Entity, d: Entity) {
  const f = w.factions[r.f],
    n = count(u.inv)
  if (!r.retire && !r.founding && w.entities[r.a].home !== w.entities[r.b].home) {
    for (const l of u.inv) l.via = r.id
  }
  d.incomingRoute = Math.max(0, (d.incomingRoute ?? 0) - n)
  onReceipt(w, u, d, u.inv)
  for (const l of u.inv) l.delivered = true
  d.arrival = w.tick
  d.arrivalQty = n
  d.arrivalID = u.id
  d.arrivalGood = u.inv[0].g
  u.loads = (u.loads ?? 0) + 1
  if (!u.firstDelivery) {
    u.firstDelivery = d.id
    u.history.push('First delivery · ' + n + ' → ' + d.name)
  }
  put(d.inv, u.inv.splice(0))
  if (!r.retire) {
    r.loads++
    r.delivered += n
    const ticks = w.tick - (u.voyage.start ?? w.tick)
    if (ticks > (r.longest?.ticks ?? 0)) r.longest = { id: u.id, ticks }
    r.last = u.name + ' · ' + n + ' → ' + d.name + ' · ' + Math.floor(w.tick / 20) + ' s'
    r.shots.push(w.tick, n)
    if (r.shots.length > 240) r.shots.splice(0, 2)
    if (r.founding && !u.founded) {
      u.founded = d.id
      u.history.push('Pioneer at ' + d.name)
    }
    if (r.loads === 1) notice(w, f, r.last, d.id)
    if (r.once) retire(w, r)
  }
  u.voyage.timer = 0
}
function trip(w: World, r: Route, u: Entity) {
  if (!u.voyage || u.route !== r.id) return
  const f = w.factions[r.f],
    a = w.entities[r.a],
    b = w.entities[r.b],
    v = u.voyage
  let d = w.entities[v.to]
  if (r.retire && (!v.returned || !store(f, d))) {
    const home =
      store(f, a) && room(w, a) >= count(u.inv)
        ? a
        : live(w, f.id)
            .filter((e) => store(f, e) && room(w, e) >= count(u.inv))
            .sort((x, y) => dist(x, u) - dist(y, u))[0]
    if (!home) {
      u.status = 'Sheltering · no surviving dock'
      return
    }
    if (d) d.incomingRoute = Math.max(0, (d.incomingRoute ?? 0) - count(u.inv))
    send(u, home)
    u.voyage.returned = true
    return
  }
  if (!d || d.dead) return
  const s = d === b ? a : b
  const area = biome(w, u)
  if (!r.regions.includes(area)) r.regions.push(area)
  const speed = (u.inv.length ? 45 * transit(w, u) : 55) * way(w, a.home, b.home)
  if (r.waypoint && !v.via && !r.retire) {
    v.via = move(u, r.waypoint, speed, 3)
    return
  }
  if (!move(u, d, speed, d.r + 4)) return
  if (u.inv.length) {
    if (!d.foundation && count(d.inv) + count(u.inv) > buildings[d.type].storage) {
      u.status = 'Waiting for receiving room'
      return
    }
    if (++v.timer < 20 * (1 - bonus(f, 'l1') / 100)) return
    unload(w, r, u, d)
  }
  if (r.retire) {
    if (!v.returned && d !== a) {
      send(u, a)
      return
    }
    offboard(u)
    return
  }
  if (r.paused || d.paused || (!d.powered && d.type === 'dock')) {
    r.status = (r.paused || d.paused ? 'Suspended' : 'Power needed') + ' · ' + d.name
    u.status = r.status
    return
  }
  if (r.founding && d === b) {
    if (u.id === r.pioneer && covers(b.inv, buildings.hub.cost)) {
      b.work += f.id === 'p' ? 1 : w.productivity
      b.status = 'Building · ' + Math.floor(b.work / 6) + '%'
      u.status = b.status
      if (b.work >= 600 * (1 - bonus(f, 'i5') / 100)) {
        delete b.foundation
        complete(w, b, u)
        b.settled = w.tick
        const settle = [u.id, ...(r.settlers ?? []).filter((id) => id !== u.id)]
        for (const id of settle) {
          const worker = w.entities[id]
          if (
            !worker ||
            worker.dead ||
            worker.route !== r.id ||
            worker.inv.length ||
            dist(worker, b) > b.r + 6
          )
            continue
          worker.home = b.id
          worker.history.push('New home · ' + b.name)
          offboard(worker)
        }
        b.autoStart = true
        retire(w, r)
      }
      return
    }
    if (!Object.keys(needed(w, r, b)).length) {
      u.status = 'Waiting at foundation'
      return
    }
    send(u, a)
    return
  }
  if (r.founding && d === a && !Object.keys(needed(w, r, b)).length) {
    if (r.pioneer === u.id || r.settlers?.includes(u.id)) send(u, b)
    else u.status = 'Manifest in transit'
    return
  }
  if (!r.founding && d === b && !r.back) {
    send(u, a)
    return
  }
  if (v.launched && d === a) {
    r.trips++
    v.launched = false
  }
  const cap = r.founding || a.home !== b.home ? 8 + bonus(f, 'l3') : capacity(w, u)
  if (v.retry && w.tick < v.retry) return
  if (v.hold) {
    const n = v.hold.n
    u.status = 'Reserved return · ' + n + ' ' + goods[r.back!]
    if (++v.timer < 20) return
    accountHold(w, u, -1)
    const q = Math.min(n, available(w, d, r.back!), room(w, s))
    if (q) {
      put(u.inv, take(d.inv, r.back!, q))
      send(u, s)
      u.voyage.start = w.tick
      return
    }
  }
  const { bill, n } = plan(w, r, u, d, s, cap)
  if (n < cap && !r.founding) {
    if (!n && d === b) {
      send(u, a)
      return
    }
    if (!n) {
      delete v.partial
      u.status = 'Waiting for surplus or space'
      v.retry = w.tick + 10
      return
    }
    v.partial ??= w.tick
    if (w.tick - v.partial < 200) {
      u.status = 'Holding partial load'
      v.retry = w.tick + 5
      return
    }
  }
  if (!n) {
    u.status = 'Waiting for replacement supplies'
    v.retry = w.tick + 10
    return
  }
  u.status = 'Loading · ' + n + ' goods'
  if (++v.timer < 20) return
  for (const k of codes) if (bill[k]) put(u.inv, take(d.inv, k, bill[k]!))
  send(u, s)
  u.voyage.start = w.tick
  holdReturn(w, r, u, cap)
  r.status = u.name + ' departed · ' + n + ' → ' + s.name
}
export function tickFrontier(w: World) {
  tickVision(w)
  if (w.tick % 10 === 0)
    for (const e of live(w)) {
      if (e.aid && e.aid.next <= w.tick && e.built && !e.paused && e.powered) {
        const f = w.factions[e.owner],
          b = w.entities[e.aid.to]
        if (f?.state === 'Alive' && bonus(f, 's5')) {
          e.aid.next = w.tick + 20 * bonus(f, 's5')
          if (
            store(f, b) &&
            room(w, b) > 0 &&
            count(b.inv, e.aid.g) < e.aid.goal &&
            available(w, e, e.aid.g) > e.aid.keep &&
            !routes(w).some((r) => r.a === e.id && r.b === b.id && r.g === e.aid.g)
          ) {
            openRoute(w, f, { ...e.aid, target: e.id, once: true, crew: 1 })
          }
        }
      }
      if (e.staging && staged(w, e)) onManifest(w, e)
      if (e.type === 'hub' && e.autoStart && !e.census && e.built && available(w, e, 'O') >= 8 + (e.keepOre || 0) && birth(w, e) === '')
        e.autoStart = false
    }
  if (!w.routes?.length) return
  for (const r of routes(w)) {
    for (const id of [r.a, r.b, ...r.crew.map((id) => w.entities[id]?.voyage?.to)]) {
      const e = w.entities[id]
      if (e) {
        e.incomingRoute = 0
        delete e.routeHold
      }
    }
  }
  for (const r of routes(w)) {
    const f = w.factions[r.f],
      a = w.entities[r.a],
      b = w.entities[r.b]
    if (f.state === 'Extinct') {
      retire(w, r)
      r.closed = true
      continue
    }
    if (!r.retire && (!alive(f, a) || !alive(f, b))) {
      notice(
        w,
        f,
        'Endpoint lost · ' + (r.founding ? 'manifest interrupted' : goods[r.g] + ' supply interrupted'),
        a.dead ? b.id : a.id,
      )
      retire(w, r)
    }
    r.crew = r.crew.filter((id) => {
      const u = w.entities[id]
      if (!u || u.dead || u.role !== 'route' || u.route !== r.id) {
        if (!r.retire) {
          r.lost++
          notice(w, f, 'Carrier lost · replacement needed', a.id)
        }
        return false
      }
      if (u.voyage.hold) {
        if (r.retire || u.voyage.hold.until <= w.tick) delete u.voyage.hold
        else accountHold(w, u, 1)
      }
      const d = w.entities[u.voyage.to]
      d.incomingRoute = (d.incomingRoute ?? 0) + count(u.inv)
      return true
    })
    if (!r.crew.length && r.once) r.closed = true
    if (r.founding && !r.retire) {
      if (!r.crew.includes(r.pioneer!)) r.pioneer = r.crew[0]
      a.request = needed(w, r, b)
    }
  }
  for (const r of routes(w)) {
    if (r.closed) continue
    for (const id of r.crew) trip(w, r, w.entities[id])
    if (r.retire && !r.crew.length) r.closed = true
  }
  w.routes = routes(w).filter((r) => !r.closed)
}
