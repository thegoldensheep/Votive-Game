import {
  Cost,
  Entity as E,
  Faction,
  Good,
  ID,
  Inventory,
  Lot,
  Point,
  World,
  dist,
  live,
  log,
  move,
  spawn,
  uid,
} from './model'
import { buildings as defs, canMine, goods } from './data'
import { codes, consume, count, covers, put, record, spend, take } from './stock'
import { bonus, blessed, haste, onBuild, onBirth, onReceipt, onBatch } from './civic'
import { payMana, shipBirthCost, starterMine, workMana } from './mana'
import { solar, rift, transit } from './regions'
import { direct } from './direct'

export const recipes: Record<string, { g: Good; input: Cost; time: number }> = {
  foundry: { g: 'A', input: { O: 4 }, time: 8 },
  condenser: { g: 'K', input: { I: 3 }, time: 8 },
  mill: { g: 'W', input: { C: 4 }, time: 8 },
  fabricator: { g: 'B', input: { A: 1, W: 1, X: 1 }, time: 12 },
  plant: { g: 'E', input: { F: 2, K: 1, B: 1 }, time: 16 },
  forge: { g: 'T', input: { A: 2, F: 1, K: 1 }, time: 12 },
  collector: { g: 'F', input: {}, time: 10 },
}
// Expand demand for downstream goods before rounding any shared intermediate.
export const productionOrder = Object.keys(recipes)
  .filter((type) => Object.keys(recipes[type].input).length)
  .sort((a, b) => codes.indexOf(recipes[b].g) - codes.indexOf(recipes[a].g))
const limits: Record<Good, number> = {
  O: 32, A: 14, K: 12, B: 10, I: 9, X: 6, F: 8, E: 6, C: 0, W: 4, R: 0, Z: 0, T: 0,
}
export const refits: Record<'rapid' | 'buffer', Cost> = {
  rapid: { A: 2, B: 2, R: 2 },
  buffer: { A: 2, B: 2, Z: 2 },
}
// Imported sites and pending refits keep the price accepted in their original world.
export const constructionCost = (b: E): Cost => b.constructionCost ?? defs[b.type].cost
export const refitCost = (b: E): Cost => b.refitCost ?? refits[b.upgrading as keyof typeof refits]
const defaults = { Mine: 2, Haul: 2, Build: 2, Operate: 2, Repair: 2, Research: 2, Pray: 0, Recover: 2 }
export const jobs = (city: E): Record<string, number> => (city.jobs ??= { ...defaults })
export const local = (u: E) =>
  u.kind === 'dot' &&
  ['auto', 'mine', 'haul', 'build', 'operate', 'recover'].includes(u.role) &&
  !u.service &&
  !u.dead
export const canDirect = (u: E) => local(u) && !u.draft && !u.nextPost
export const store = (b: E) => b.kind === 'building' && b.built && !b.dead && defs[b.type]?.storage > 0
const rate = (w: World, e: E) => (e.owner === 'p' ? 1 : w.productivity)
const alive = (w: World, e: E) => w.factions[e.owner]?.state === 'Alive'
const unit = (w: World, id?: ID) => (id ? w.entities[id] : undefined)
const here = (e: E, city: E) => e.home === city.id && e.owner === city.owner
export const locked = (b: E, g: Good) =>
  (b.request?.[g] || 0) + (b.routeHold?.[g] || 0) + (b.upgrading ? refitCost(b)[g] || 0 : 0)
const entries = (c: Cost) => Object.entries(c) as [Good, number][]
function resident(w: World, city: E) {
  return live(w, city.owner).filter((e) => here(e, city))
}
export function capacity(w: World, u: E) {
  const f = w.factions[u.owner]
  return u.kind === 'god' ? (blessed(f, 'Abundance') ? 40 : 24) : 4 + bonus(f, 'i1')
}
export function housing(w: World, city: E) {
  const f = w.factions[city.owner]
  return resident(w, city).reduce(
    (n, b) =>
      n +
      (b.kind === 'building' && b.built
        ? defs[b.type].beds + (b.type === 'habitat' ? bonus(f, 's1') : b.type === 'hub' ? bonus(f, 's4') : 0)
        : 0),
    0,
  )
}
export function beds(w: World, city: E) {
  return (
    housing(w, city) -
    live(w).filter((u) => u.survivor && u.owner !== city.owner && u.destination === city.id).length -
    live(w, city.owner).reduce(
      (n, e) => n + Number(e.home === city.id && e.kind === 'dot') + Number(e.fab?.home === city.id),
      0,
    )
  )
}
export function release(u: E) {
  delete u.task
  delete u.dest
  u.role = u.kind === 'god' ? 'god' : 'auto'
  u.status = 'Idle'
}
function cache(w: World, u: E, lots: Inventory) {
  if (lots.length)
    spawn(w, {
      x: u.x,
      y: u.y,
      owner: u.owner,
      home: u.home,
      kind: 'cache',
      name: 'Salvage',
      inv: lots,
      r: 6,
    })
}
export function drop(w: World, u: E) {
  delete u.manual
  release(u)
  cache(w, u, u.inv.splice(0))
}
function sources(w: World, b: E) {
  return live(w, b.owner).filter((u) => u.task?.src === b.id && u.task.phase === 'pick')
}
export function available(w: World, b: E, g: Good) {
  return Math.max(0, count(b.inv, g) - sources(w, b).reduce((n, u) => n + (u.task.g === g ? u.task.n : 0), 0))
}
function arriving(u: E, b: E) {
  return u.task?.dest === b.id && ['pick', 'deliver', 'mine'].includes(u.task.phase) ? u.task.n : 0
}
function free(b: E) {
  return Math.max(0, defs[b.type].storage - count(b.inv) - (b.incomingRoute || 0))
}
export function room(w: World, b: E) {
  return Math.max(0, free(b) - live(w, b.owner).reduce((n, u) => n + arriving(u, b), 0))
}
function coverage(w: World, f: Faction) {
  const eligible = live(w, f.id).filter((b) => b.kind === 'building' && b.built)
  const roots = eligible.filter((b) => b.type === 'temple' || b.type === 'hub')
  const waiting = new Set(eligible.filter((b) => b.type === 'relay'))
  for (const b of roots)
    for (const r of waiting)
      if (dist(b, r) <= (b.type === 'relay' ? 220 : 360)) {
        waiting.delete(r)
        roots.push(r)
      }
  return roots
}
export function covering(w: World, f: Faction, p: Point) {
  return coverage(w, f)
    .filter((b) => dist(p, b) <= (b.type === 'relay' ? 220 : 360))
    .sort((a, b) => dist(p, a) - dist(p, b))[0]
}
export function connected(w: World, b: E) {
  return !!covering(w, w.factions[b.owner], b)
}
export function placement(w: World, f: Faction, type: string, p: Point): { reason: string; home?: E } {
  const d = defs[type]
  if (!d || !d.cost || ['hub', 'temple'].includes(type) || f.age < d.age)
    return { reason: 'Not available for ordinary construction' }
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return { reason: 'Choose a position' }
  const zone = covering(w, f, p)
  if (!zone) return { reason: 'Outside service · extend a relay from a temple or hub' }
  const bodies = live(w)
  if (
    type === 'collector' &&
    !bodies.some((e) => e.kind === 'resource' && e.type === 'F' && e.surveyed?.[f.id] && dist(p, e) <= 80)
  )
    return { reason: 'Choose a surveyed rift within 80' }
  if (
    type === 'court' &&
    (dist(p, w.entities[f.temple]) > 145 ||
      bodies.filter((b) => b.owner === f.id && b.type === 'court').length >= 3)
  )
    return { reason: 'Three courts at most, within 145 of the temple' }
  const obstacle = bodies.find(
    (b) => (b.kind === 'resource' || b.kind === 'building') && dist(p, b) < d.r + b.r + 9,
  )
  if (obstacle) return { reason: 'Leave clearance around ' + obstacle.name }
  if (w.landmarks?.some((m: Point) => dist(m, p) < d.r + 25))
    return { reason: 'Leave clearance around the landmark' }
  return { reason: '', home: w.entities[zone.home] }
}
export function place(
  w: World,
  f: Faction,
  type: string,
  p: Point & { priority?: number; local?: boolean; cool?: boolean; targetBands?: any },
) {
  const { reason, home } = placement(w, f, type, p)
  if (!home || reason) return reason || 'No service'
  const d = defs[type]
  const b = spawn(w, {
    owner: f.id,
    home: home.id,
    x: p.x,
    y: p.y,
    type,
    kind: 'building',
    r: d.r,
    name: d.name,
    built: false,
    work: 0,
    priority: [1, 2, 3, 4].includes(p.priority!) ? p.priority : 2,
    local: !!p.local,
    cool: type === 'foundry' && f.age >= 2 && !!p.cool,
    target: p.targetBands ?? {},
    maxHp: type === 'defense' ? 180 : 150,
    status: 'Requesting materials',
  })
  if (f.id === 'p') log(w, b.name + ' site marked', b.id)
  return ''
}
export function cancel(w: World, b: E) {
  if (!b || b.kind !== 'building' || b.type === 'temple' || b.foundation || b.dead)
    return 'Cannot remove this building'
  if (b.fab) return 'Finish fabrication first'
  const recovered = b.inv.splice(0)
  if (b.installed) {
    for (const g of codes) put(recovered, take(b.installed, g, Math.floor(count(b.installed, g) * 0.6)))
    record(w, b.installed.splice(0), 'loss', 'Dismantled ' + b.id)
  }
  cache(w, b, recovered)
  b.dead = true
  b.status = 'Removed'
  for (const u of live(w, b.owner)) if (u.task?.dest === b.id || u.task?.src === b.id) release(u)
  return ''
}
function report(w: World, b: E, kind: string, inv: Inventory = []) {
  const rates = (b.rates ??= [])
  if (kind === 'blocked') {
    const last = rates.at(-1)
    if (last && last.kind === 'blocked' && w.tick - last.tick < 20) last.n++
    else rates.push({ tick: w.tick, kind, n: 1 })
  } else for (const l of inv) rates.push({ tick: w.tick, kind, g: l.g, n: l.n })
  while (rates.length && rates[0].tick < w.tick - 2400) rates.shift()
}
export function complete(w: World, b: E, builder: E) {
  const lots = consume(b.inv, constructionCost(b))
  if (!lots) return
  delete b.constructionCost
  b.installed = lots
  b.built = true
  b.completed = w.tick
  b.status = 'Ready'
  b.builder = builder.id
  if (!builder.firstBuild) {
    builder.firstBuild = b.id
    builder.history.push('Built ' + b.name + ' · ' + Math.floor(w.tick / 20) + 's')
  }
  onBuild(w, b, lots)
  if (b.owner === 'p') log(w, b.name + ' complete · ' + builder.name, b.id, 'build')
}
export function birth(w: World, u: E) {
  const ship = u.kind === 'god'
  if (
    !alive(w, u) ||
    u.dead ||
    u.paused ||
    !u.built ||
    (!ship && !['hub', 'temple', 'workshop'].includes(u.type))
  )
    return 'Choose a working fabricator'
  if (u.fab) return 'Fabricator busy'
  if (u.type === 'workshop' && !u.powered) return 'Power the workshop'
  const f = w.factions[u.owner]
  const home = ship ? unit(w, covering(w, f, u)?.home) : unit(w, u.home)
  if (!home) return 'Return to a service area'
  if (beds(w, home) < 1) return 'No open bed · add a habitat'
  if (available(w, u, 'O') < 8) return 'Need 8 unreserved ore here'
  if (ship && !payMana(f, shipBirthCost(f), home.id === f.temple))
    return 'Need 8 mana · assign temple prayer or rekindle'
  if (ship) delete f.kindling
  // Spend own mining first to preserve the colony's independent start.
  u.inv.sort((a, b) => Number(b.origin === home.id && b.local) - Number(a.origin === home.id && a.local))
  const inputs = spend(w, u.inv, { O: 8 }, 'Birth · ' + u.id)!
  u.fab = {
    progress: 0,
    duration: Math.ceil((ship ? 40 : 120) / (1 + bonus(f, 's3') / 100)),
    home: home.id,
    inputs,
  }
  return ''
}
function fabricate(w: World, u: E) {
  const fab = u.fab
  if (!alive(w, u) || u.paused || (u.type === 'workshop' && !u.powered)) return
  fab.progress += rate(w, u)
  if (fab.progress < fab.duration) return
  const f = w.factions[u.owner]
  delete f.kindling
  delete f.recalling
  const index = (f.populationBirths = (f.populationBirths ?? 0) + 1)
  const dot = spawn(w, {
    kind: 'dot',
    owner: u.owner,
    home: fab.home,
    x: u.x + u.r + 4,
    y: u.y,
    name: 'Dot ' + String(index).padStart(2, '0'),
    maxHp: 12,
    birthplace: u.id,
    history: ['Born at ' + u.name + ' · 8 ore · ' + Math.floor(w.tick / 20) + 's'],
  })
  delete u.fab
  if (!f.firstDot) {
    f.firstDot = dot.id
    dot.star = true
    dot.firstTrip = true
    dot.seam = u.lastMine
  }
  onBirth(w, dot, fab.inputs)
  if (f.id === 'p') log(w, dot.name + ' born · ' + u.name, dot.id, 'birth')
}

// A consumer attaches to one overlapping grid. A load with higher priority is
// considered first even if another load was already running.
function power(w: World, buildings: E[]) {
  const radius = (e: E) => (e.type === 'solar' ? 190 : 220)
  const sources = new Set(buildings.filter((b) => b.type === 'solar' || (!b.paused && b.type === 'relay')))
  const pending = new Set<E>()
  for (const b of buildings) {
    b.draw = defs[b.type]?.power || 0
    if (b.cycle?.rapid ?? b.upgrade === 'rapid') b.draw += 2
    b.powered = !b.draw
    if (b.draw || b.type === 'accumulator') pending.add(b)
  }
  for (const first of sources) {
    const network = [first]
    sources.delete(first)
    for (const node of network)
      for (const other of sources) {
        const range = node.type === 'solar' && other.type === 'solar' ? 380 : 220
        if (dist(node, other) <= range) {
          sources.delete(other)
          network.push(other)
        }
      }
    const loads: E[] = []
    for (const b of pending)
      if (network.some((n) => dist(n, b) <= radius(n))) {
        loads.push(b)
        pending.delete(b)
      }
    const generation = network.reduce((n, b) => n + (b.type === 'solar' && !b.paused ? solar(w, b) : 0), 0)
    const banks = loads.filter((b) => b.type === 'accumulator' && !b.paused)
    const supply = generation + 20 * banks.reduce((n, b) => n + (b.charge || 0), 0)
    let used = 0,
      demand = 0
    loads.sort((a, b) => b.priority - a.priority)
    for (const b of loads)
      if (!b.paused) {
        demand += b.draw
        if (used + b.draw <= supply + 0.00001) {
          b.powered = true
          used += b.draw
        }
      }
    let surplus = (generation - used) / 20
    for (const b of banks) {
      const before = b.charge || 0
      b.charge = Math.max(0, Math.min(600, before + surplus))
      surplus -= b.charge - before
    }
    for (const e of network.concat(loads)) {
      e.generation = generation
      e.demand = demand
      e.gridUse = used
    }
  }
  for (const e of pending) e.generation = 0
}
export const outputSpace = (f: Faction, buffer: boolean) => 2 * ((buffer ? 4 : 2) + bonus(f, 'i3'))
export function cycleTicks(f: Faction, type: string, accelerated: boolean) {
  const { g, time } = recipes[type]
  const reduction = g === 'A' ? bonus(f, 'i2') : g === 'E' ? bonus(f, 'i4') : 0
  return Math.ceil(time * 20 * (accelerated ? 0.75 : 1) * (1 - reduction / 100))
}
function blocked(w: World, b: E, f: Faction) {
  const r = recipes[b.type]
  if (b.paused) return 'Paused'
  if (!b.powered) return 'No power · connect solar or raise priority'
  if (b.type === 'collector' && !rift(w, b)) return 'Waiting for flux bloom'
  if (b.cycle) return ''
  if (!b.want) return 'Target met'
  if (count(b.inv, r.g) + 2 > outputSpace(f, b.upgrade === 'buffer')) return 'Output full · assign Haul or add a depot'
  for (const [g, n] of entries(r.input)) {
    const need = n - count(b.inv, g) + (b.upgrading ? refitCost(b)[g] || 0 : 0)
    if (need > 0) return 'Waiting for ' + need + ' ' + goods[g]
  }
  return ''
}
function process(w: World, b: E) {
  const f = w.factions[b.owner],
    recipe = recipes[b.type],
    g = recipe.g
  const op = unit(w, b.operator)
  let why = blocked(w, b, f)
  if (!op || op.dead || op.role !== 'operate' || op.task?.dest !== b.id) {
    delete b.operator
    why ||= 'Needs an operator'
  }
  if (why || !op) {
    b.status = why
    if (why !== 'Target met') report(w, b, 'blocked')
    if (op?.task?.dest === b.id && op.role === 'operate') {
      if (op.manual) op.status = why
      else release(op)
    }
    return
  }
  if (!b.cycle) {
    const inputs = spend(w, b.inv, recipe.input, b.id + ' · ' + g)!
    const rapid = b.upgrade === 'rapid'
    let cooled = false
    if (b.type === 'foundry' && !rapid && b.cool) {
      if (!b.cooled) {
        const lot = spend(w, b.inv, { K: 1 }, 'Cooling · ' + b.id)
        if (lot) {
          b.cooled = 3
          inputs.push(...lot)
        }
      }
      if (b.cooled) {
        b.cooled--
        cooled = true
      }
    }
    b.cycle = {
      progress: 0,
      duration: cycleTicks(f, b.type, rapid || cooled),
      inputs,
      rapid,
      cooled,
    }
    report(w, b, 'use', inputs)
  }
  const cycle = b.cycle
  b.status = 'Producing ' + goods[g]
  cycle.progress += rate(w, b) * haste(w, op)
  if (cycle.progress < cycle.duration) return
  const isLocal = (cycle.inputs as Inventory).every(
    (l) => l.g !== 'O' || (l.origin === b.home && l.owner === b.owner),
  )
  const output = [{ g, n: 2, origin: b.home, owner: b.owner, batch: uid(w), local: isLocal, producer: b.id }]
  put(b.inv, output)
  record(w, output, 'made', b.id)
  report(w, b, 'out', output)
  onBatch(w, b, cycle.inputs, output, cycle.cooled)
  if (!b.firstOperator) b.firstOperator = op.id
  if (!op.firstBatch) {
    op.firstBatch = b.id
    op.history.push('Made ' + goods[g] + ' at ' + b.name)
  }
  b.batches = (b.batches || 0) + 1
  delete b.cycle
  // Keep an uninterrupted operator at the line until the line actually
  // blocks or the labor policy changes.
  if (!op.manual && (blocked(w, b, f) || !jobs(w.entities[b.home]).Operate || op.draft)) {
    delete b.operator
    release(op)
  }
}

type Task = {
  src?: ID
  dest: ID
  g?: Good
  n: number
  phase: 'pick' | 'deliver' | 'build' | 'operate' | 'mine'
  progress: number
}
type Offer = { job: string; target: E; src?: E; score: number; g?: Good; n?: number; only?: E }
function proofGood(b: E, g: Good) {
  return (b.type === 'dock' && g === 'B') || (b.type === 'accumulator' && g === 'E')
}
function plan(w: World, city: E, places: E[], crew: E[], rocks: E[]) {
  const f = w.factions[city.owner]
  const policy = jobs(city)
  const deposits = rocks.filter((e) => e.surveyed?.[city.owner] && e.stock >= 1 && dist(e, city) < 1850)
  const stores = places.filter((b) => store(b) && !b.paused)
  const sites = places.filter((b) => b.kind === 'building' && !b.foundation && !b.paused)
  const producers = sites.filter((b) => b.built && recipes[b.type])
  const sources = places.filter((b) => store(b) || b.kind === 'cache' || (b.built && recipes[b.type]))
  const incoming: Record<ID, Cost> = {},
    outgoing: Record<ID, Cost> = {},
    occupied: Record<ID, number> = {}
  const remaining: Record<ID, number> = {},
    stock: Cost = {},
    goals: Cost = { ...limits }
  for (const b of stores) remaining[b.id] = free(b)
  // Leave room for requested crystal deliveries in a single 80-unit temple.
  if (f.age >= 2 && stores.length === 1 && stores[0].type === 'temple')
    Object.assign(goals, { O: 16, K: 6, I: 6, X: 4, B: 6, F: 4, E: 4 })
  const add = (c: Cost, g: Good, n: number) => (c[g] = (c[g] || 0) + n)
  function book(u: E, t: Task) {
    const { dest, phase, g, n, src } = t
    if (u.kind === 'god' && phase === 'pick') {
      if (src && g) add((outgoing[src] ??= {}), g, n)
      return
    }
    if (phase === 'build' || phase === 'operate') {
      occupied[dest] = (occupied[dest] || 0) + 1
      return
    }
    if (g) {
      add((incoming[dest] ??= {}), g, n)
      if (src && (phase === 'pick' || phase === 'mine'))
        add((outgoing[src] ??= {}), g, phase === 'pick' ? n : n - count(u.inv, g))
    }
    if (dest in remaining) remaining[dest] -= n
  }
  for (const u of crew) {
    if (!u.task) continue
    book(u, u.task)
    // An ordered rare good en route to free storage is already supplied.
    // Reserved deliveries were counted against their destination's deficit.
    const { phase, dest, g } = u.task
    if (phase === 'deliver' && dest in remaining && ['R', 'Z', 'T'].includes(g) &&
        !locked(w.entities[dest], g)) add(stock, g, count(u.inv, g))
  }
  const claimed = (b: E, g: Good) => incoming[b.id]?.[g] || 0
  const freeAt = (b: E, g: Good) => count(b.inv, g) - (outgoing[b.id]?.[g] || 0)
  for (const b of sources) {
    for (const l of b.inv) if (store(b) || recipes[b.type]?.g === l.g) add(stock, l.g, l.n)
    if (b.cycle) add(stock, recipes[b.type].g, 2)
    // Locked founding stock is real, but cannot feed a plant or satisfy a
    // maintain-stock target elsewhere.
    if (store(b) && (b.request || b.routeHold))
      for (const g of codes) add(stock, g, -Math.min(locked(b, g), count(b.inv, g)))
  }
  const offers: Offer[] = []
  function request(target: E, cost: Cost, score: number, priorityLocal = false) {
    for (const [g, n] of entries(cost)) {
      const deficit = n - count(target.inv, g) - claimed(target, g)
      if (deficit <= 0) continue
      if (!store(target)) add(goals, g, deficit)
      else goals[g] = Math.max(goals[g] || 0, deficit)
      // Prefer local batches for civic evidence even if a depot is closer.
      const canUse = (l: Lot) =>
        target.retrofit === g
          ? l.owner === target.owner
          : !priorityLocal ||
            (l.origin === target.home && l.owner === target.owner && (g !== 'A' || !!l.local))
      const domestic = (b: E) => proofGood(target, g) && count(b.inv, g, (l) => l.owner === target.owner) > 0
      const src = sources
        .filter(
          (b) =>
            b !== target &&
            !b.paused &&
            (store(b) || b.kind === 'cache' || recipes[b.type]?.g === g) &&
            freeAt(b, g) > locked(b, g) &&
            count(b.inv, g, canUse) > 0,
        )
        .sort((a, b) => Number(domestic(b)) - Number(domestic(a)) || dist(a, target) - dist(b, target))[0]
      if (!src) continue
      const roomLeft = store(target) ? remaining[target.id] : deficit
      const amount = Math.min(roomLeft, deficit, freeAt(src, g) - locked(src, g), count(src.inv, g, canUse))
      if (amount > 0)
        offers.push({ job: 'Haul', target, src, g, n: amount, score: score + target.priority * 4 })
    }
  }
  for (const b of sites) {
    if (!b.built) {
      const cost = constructionCost(b)
      if (covers(b.inv, cost)) {
        b.status = 'Construction · ' + (occupied[b.id] || 0) + ' building'
        for (let i = occupied[b.id] || 0; i < 3; i++)
          offers.push({ job: 'Build', target: b, score: 94 - i * 30 + b.priority * 4 })
      } else {
        const [g, n] = entries(cost).find(([g, n]) => count(b.inv, g) < n)!
        b.status = 'Waiting for ' + (n - count(b.inv, g)) + ' ' + goods[g]
        request(b, cost, 84, !!b.local)
      }
      continue
    }
    if (b === city && b.built && count(b.inv, 'O') < 8) request(b, { O: 8 }, 34)
    if (b.request) request(b, b.request, 75, b.type === 'assembly' && !!b.local)
    if (b.upgrading) request(b, refitCost(b), 75)
    if (b.type === 'workshop') request(b, { O: 8 }, 45)
    if (store(b) && b.target)
      for (const g of codes) {
        const band = b.target[g]
        if (!band) continue
        const state = (b.restock ??= {})
        if (count(b.inv, g) < band[0]) state[g] = true
        if (count(b.inv, g) >= band[1]) state[g] = false
        if (state[g]) request(b, { [g]: band[1] }, 40)
      }
  }
  // Work back through dependent recipes first, so a downstream request can
  // reopen an upstream production line on the same planning pass.
  producers.sort((a, b) => codes.indexOf(recipes[b.type].g) - codes.indexOf(recipes[a.type].g))
  for (const b of producers) {
    const recipe = recipes[b.type],
      g = recipe.g,
      band = b.target?.[g]
    const have = stock[g] || 0
    // A default target can fill while coolant is still being hauled. Finish
    // the player's three cooled batches for Coordination, keeping explicit
    // target bands authoritative and never forcing uncooled surplus batches.
    const provingCooling = !band && b.cool && g === 'A' && b.upgrade !== 'rapid' &&
      f.age === 2 && (f.proof?.cooled?.length ?? 0) < 3
    const cooled = b.cooled || count(b.inv, 'K')
    const upper = band?.[1] ?? Math.max(goals[g]!, provingCooling && cooled && !b.cycle ? have + 2 : 0)
    const low = band?.[0] ?? upper
    if (!b.want && have < low) b.want = true
    else if (have >= upper) b.want = false
    if (b.want) {
      const batches = g === 'T' ? Math.min(3, Math.ceil((upper - have) / 2)) : 3
      for (const [input, n] of entries(recipe.input)) {
        request(b, { [input]: n * batches }, count(b.inv, input) < n ? 70 : 32)
      }
    }
    if ((b.want || provingCooling) && b.cool && b.type === 'foundry' && b.upgrade !== 'rapid')
      request(b, { K: 2 }, 42)
    if (!occupied[b.id] && !blocked(w, b, f))
      offers.push({ job: 'Operate', target: b, score: 71 + b.priority * 4 })
  }
  for (const src of sources) {
    if (store(src) || src.paused) continue
    for (const g of codes) {
      if (src.kind !== 'cache' && recipes[src.type].g !== g) continue
      const n = freeAt(src, g)
      if (n <= 0) continue
      const target = stores
        .filter((b) => remaining[b.id] >= Math.min(n, 2))
        .sort((a, b) => dist(a, src) - dist(b, src))[0]
      if (target)
        offers.push({
          job: src.kind === 'cache' ? 'Recover' : 'Haul',
          target,
          src,
          n,
          g,
          score: n >= 4 ? 90 : 66,
        })
    }
  }
  const idle = crew.filter((u) => local(u) && !u.manual && !u.task && (!u.draft || u.inv.length))
  for (const u of idle)
    if (u.inv.length) {
      const g = u.inv[0].g,
        n = count(u.inv, g)
      const target = stores.find((b) => remaining[b.id] >= n)
      if (target) offers.push({ job: 'Haul', target, g, n, score: 200, only: u })
      else u.status = 'Storage full · add a depot'
    }
  for (const g of ['O', 'I', 'X', 'C', 'R', 'Z'] as Good[]) {
    if (!canMine(g, f.age)) continue
    const first = g === 'O' ? idle.find((u) => u.firstTrip && !u.inv.length) : undefined
    const fields = deposits.filter((d) => d.type === g)
    if (!fields.length) continue
    const chosen = first && fields.find((d) => d.id === first.seam)
    if (first)
      offers.push({ job: 'Mine', target: city, src: chosen || fields[0], g, n: 4, score: 1000, only: first })
    const pending = crew.reduce(
      (sum, u) => sum + (u.task?.phase === 'mine' && u.task.g === g ? u.task.n : 0),
      0,
    )
    let need = (goals[g] || 0) - (stock[g] || 0) - pending - (first ? 4 : 0)
    if (
      (g === 'I' || g === 'X') &&
      (stock.O || 0) < 8 &&
      !sites.some((b) => b.type === (g === 'I' ? 'condenser' : 'fabricator'))
    )
      continue
    if (need <= 0) continue
    let best = Infinity,
      src: E | undefined,
      target: E | undefined
    for (const s of stores)
      for (const d of fields) {
        if (
          remaining[s.id] < (g === 'O' ? 8 : 4) ||
          dist(d, s) >= best ||
          d.stock < 1 + (outgoing[d.id]?.[g] || 0)
        )
          continue
        if (s.target?.[g] && count(s.inv, g) + claimed(s, g) >= s.target[g][1]) continue
        best = dist(d, s)
        src = d
        target = s
      }
    if (!src || !target) continue
    for (let i = 0; i < idle.length && need > 0; i++) {
      const held = stock[g] || 0,
        score = held < 4 ? (g === 'O' ? 81 : 59) : g === 'O' ? 53 : 39
      offers.push({ job: 'Mine', target, src, g, n: need, score: score - i * 10 })
      need -= 4 + bonus(f, 'i1')
    }
  }
  // Only age continuously open, unclaimed posts. Keep an explicit Off absolute.
  const key = (o: Offer) => o.job + ':' + o.target.id + ':' + (o.g ?? '')
  const since: Record<string, number> = {}
  for (const offer of offers)
    if (policy[offer.job] && !offer.only) {
      const k = key(offer)
      since[k] = city.waitingSince?.[k] ?? w.tick
    }
  city.waitingSince = since
  const value = (o: Offer) =>
    o.score +
    (policy[o.job] || 0) * 60 +
    Math.min(110, Math.max(0, (w.tick - (since[key(o)] ?? w.tick) - 1200) / 20))
  offers.sort((a, b) => value(b) - value(a))
  // The reserve protects flexible staff. Workers dedicated to a job should
  // take matching posts first, even when all remaining free workers are held.
  let flexible = idle.filter((d) => !d.pinJob && !d.inv.length && !d.draft).length
  for (const offer of offers) {
    const { target, src, g, job, only } = offer
    if (!policy[job] && !only?.inv.length) continue
    let best = Infinity,
      u: E | undefined
    for (const d of idle) {
      if (
        (only && d !== only) ||
        (!only && (d.inv.length || d.firstTrip)) ||
        (!only && (d.pinJob ? d.pinJob !== job : flexible <= (city.reserve || 0)))
      )
        continue
      const distance = dist(d, src || target)
      if (!u || (d.pinJob && !u.pinJob) || (!!d.pinJob === !!u.pinJob && distance < best)) {
        best = distance
        u = d
      }
    }
    if (!u) continue
    let n = offer.n || 0
    if (g) {
      if (store(target))
        n = Math.min(n, remaining[target.id] - (job === 'Mine' && g === 'O' && !only ? 4 : 0))
      if (src)
        n = Math.min(
          n,
          job === 'Mine'
            ? Math.floor(src.stock) - (outgoing[src.id]?.[g] || 0)
            : freeAt(src, g) - locked(src, g),
          capacity(w, u),
        )
      if (n <= 0 || (u.firstTrip && job === 'Mine' && n < 4)) continue
    }
    const phase =
      job === 'Mine'
        ? 'mine'
        : job === 'Operate'
          ? 'operate'
          : job === 'Build'
            ? 'build'
            : src
              ? 'pick'
              : 'deliver'
    delete since[key(offer)]
    if (!u.pinJob && !u.inv.length && !u.draft) flexible--
    u.role = job.toLowerCase()
    u.task = { phase, src: src?.id, dest: target.id, g, n, progress: 0 }
    book(u, u.task)
    idle.splice(idle.indexOf(u), 1)
  }
  for (const d of idle)
    if (!d.inv.length) d.status = d.pinJob ? 'Waiting for ' + d.pinJob : 'Idle · no open request'
}

function dock(w: World, u: E, b: E, t: Task) {
  if (b.kind === 'cache') return true
  const side = store(b) ? 'both' : t.phase
  const queue = ((b.berths ??= {})[side] ??= []) as ID[]
  for (let i = queue.length - 1; i >= 0; i--) {
    const other = unit(w, queue[i])
    if (!other || other.dead || other.task?.berth !== b.id) queue.splice(i, 1)
  }
  if (!queue.includes(u.id)) queue.push(u.id)
  u.task.berth = b.id
  const berths = b.type === 'dock' ? 4 : store(b) ? 2 : 1
  if (queue.indexOf(u.id) >= berths) {
    u.status = 'Queued at ' + b.name
    return false
  }
  t.progress++
  if (t.progress < (t.phase === 'deliver' ? 20 / (1 + bonus(w.factions[u.owner], 'l1') / 100) : 20))
    return false
  queue.splice(queue.indexOf(u.id), 1)
  delete u.task.berth
  t.progress = 0
  return true
}
function receive(w: World, u: E, b: E, g: Good, n: number) {
  const lots = take(u.inv, g, n)
  if (!lots.length) return
  onReceipt(w, u, b, lots)
  for (const l of lots) {
    l.delivered = true
    delete l.batch
    delete l.offset
  }
  put(b.inv, lots)
  report(w, b, 'in', lots)
  const qty = count(lots)
  b.arrival = w.tick
  b.arrivalQty = qty
  b.arrivalGood = g
  b.arrivalID = u.id
  if (u.kind === 'dot') {
    u.loads = (u.loads || 0) + 1
    if (!u.firstDelivery) {
      u.firstDelivery = b.id
      u.history.push('First delivery · ' + qty + ' ' + goods[g] + ' → ' + b.name)
    }
    if (g === 'O' && b.id === w.factions[u.owner].temple && u.firstTrip) {
      delete u.firstTrip
      if (u.owner === 'p') log(w, u.name + ' delivered +' + qty + ' ore', b.id, 'arrival')
    }
  }
}
// A civilian accelerates out of a berth and brakes on final approach.
// Budget by the distance between dock centers, not the empty gap between
// their radii. A large depot therefore does not give free transit.
function approach(w: World, u: E, target: E, speed: number, range: number) {
  const remaining = dist(u, target) - range
  if (remaining < 0.0001) return true
  const task = u.task
  if (task.leg?.to !== target.id) {
    const last = unit(w, u.lastPort)
    const route = last && last !== target && dist(u, last) < last.r + 5 ? dist(last, target) : dist(u, target)
    task.leg = { to: target.id, length: Math.max(route, remaining), gap: remaining, s: 0 }
  }
  const leg = task.leg
  leg.s = Math.min(1, leg.s + speed / 20 / leg.length)
  const p = leg.s
  const ramp = Math.min(0.5, 1 - leg.gap / leg.length)
  const progress =
    ramp < 0.001
      ? p
      : p < ramp
        ? (p * p) / (2 * ramp * (1 - ramp))
        : p > 1 - ramp
          ? 1 - ((1 - p) * (1 - p)) / (2 * ramp * (1 - ramp))
          : (p - ramp / 2) / (1 - ramp)
  return move(u, target, Math.max(0.001, Math.min(speed, 20 * (remaining - leg.gap * (1 - progress)))), range)
}
function drive(w: World, u: E) {
  const t: Task = u.task,
    f = w.factions[u.owner],
    ship = u.kind === 'god'
  const b = unit(w, t.dest),
    src = unit(w, t.src)
  const visitingSource = t.phase === 'pick' || t.phase === 'mine'
  const target = visitingSource ? src : b
  if (
    !b ||
    b.dead ||
    b.paused ||
    !target ||
    target.dead ||
    target.paused ||
    b.owner !== u.owner ||
    (u.manual?.kind === 'build' && u.manual.target === b.id && b.built) ||
    (!ship && u.draft && !u.inv.length)
  ) {
    release(u)
    return
  }
  const d = dist(u, target),
    speed = (ship ? 125 : 55 * haste(w, u)) * (u.inv.length ? transit(w, u) : 1)
  const range = target.r + (ship ? 10 : 3)
  u.status =
    {
      mine: 'Mining ',
      build: 'Building ',
      pick: 'Loading at ',
      deliver: 'Unloading at ',
      operate: 'Operating ',
    }[t.phase] + target.name
  const starter = ship && !!f.kindling && t.phase === 'mine' && starterMine(w, f, src)
  if (ship && u.automatic && f.charge <= 20) return release(u)
  if (ship && d > range + .0001 && !workMana(f, u, .5 / 20, starter)) return
  if (ship) u.speed = Math.min(speed, (u.speed || 0) + 20, Math.sqrt(Math.max(0, d - range) * 720))
  if (ship ? !move(u, target, Math.max(12, u.speed), range) : !approach(w, u, target, speed, range)) return
  u.lastPort = target.id
  if (ship) u.speed = 0
  if (t.phase === 'build') {
    if (b.built || !covers(b.inv, constructionCost(b))) {
      release(u)
      return
    }
    if (b.constructionTick !== w.tick) {
      b.constructionTick = w.tick
      b.helpers = 0
    }
    const effort = [1, 0.7, 0.4][b.helpers++] || 0
    if (!effort) {
      release(u)
      return
    }
    if (ship && !workMana(f, u, 1 / 20)) {
      b.helpers--
      return
    }
    b.work = (b.work || 0) + effort * rate(w, b) * haste(w, u, true)
    if (b.work >= defs[b.type].time * 20 * (1 - bonus(f, 'i5') / 100)) {
      complete(w, b, u)
      release(u)
    }
  } else if (t.phase === 'operate') {
    if (!recipes[b.type] || (b.operator && b.operator !== u.id)) {
      release(u)
      return
    }
    b.operator = u.id
  } else if (t.phase === 'mine' && src) {
    const g = t.g!
    if (src.stock < 1) {
      u.status = 'Waiting for replenishment'
      return
    }
    if (count(u.inv) >= capacity(w, u)) {
      if (ship) {
        release(u)
        u.status = 'Hold full · unload or create a dot'
      } else t.phase = 'deliver'
      return
    }
    t.progress +=
      (ship ? 2 : 1) *
      rate(w, u) *
      (ship ? 1 : haste(w, u)) *
      (g === 'X' || g === 'R' || g === 'Z' ? 0.5 * (1 + bonus(f, 's2') / 100) : 1)
    if (t.progress >= 20) {
      if (ship && !workMana(f, u, 1, starter)) {
        t.progress = 19
        return
      }
      t.progress -= 20
      src.stock--
      src.extracted = (src.extracted || 0) + 1
      u.lastMine = src.id
      const lot = [{ owner: u.owner, origin: u.home, local: true, g, n: 1, source: src.id }]
      put(u.inv, lot)
      record(w, lot, 'extracted', u.id)
      if (starter && count(u.inv, 'O') >= 8) {
        release(u)
        u.status = 'Ready · create your first dot'
      }
      if (!ship && count(u.inv, g) >= t.n) {
        t.phase = 'deliver'
        t.progress = 0
      }
    }
  } else if (t.phase === 'pick' && src) {
    if (ship && f.charge < 1) {
      u.status = 'Loading needs 1 mana'
      return
    }
    if (!dock(w, u, src, t)) return
    const g = t.g!
    const localOnly = b.local && (b.type === 'assembly' || g === 'A' || g === 'O')
    if (proofGood(b, g)) src.inv.sort((a, c) => Number(c.owner === b.owner) - Number(a.owner === b.owner))
    const lots = take(src.inv, g, t.n, (l) =>
      b.retrofit === g
        ? l.owner === b.owner
        : !localOnly || (l.owner === b.owner && l.origin === b.home && (g === 'O' || !!l.local)),
    )
    if (!lots.length) {
      release(u)
      return
    }
    if (ship) payMana(f, 1)
    put(u.inv, lots)
    if (recipes[src.type]?.g === g && !src.firstCarrier) src.firstCarrier = u.id
    if (src.kind === 'cache' && !src.inv.length) src.dead = true
    if (ship) {
      release(u)
      u.status = 'Loaded ' + count(lots) + ' ' + goods[g]
      return
    }
    t.n = count(lots)
    t.phase = 'deliver'
    t.progress = 0
  } else if (t.phase === 'deliver') {
    if (ship && f.charge < 1) {
      u.status = 'Unloading needs 1 mana'
      return
    }
    if (!dock(w, u, b, t)) return
    const held = ship ? count(u.inv) : 0
    for (const g of t.g ? [t.g] : codes) {
      let n = count(u.inv, g)
      if (u.manual) n = Math.min(n, t.n)
      if (store(b)) n = Math.min(n, free(b))
      else if (!b.built) n = Math.min(n, (constructionCost(b)[g] || 0) - count(b.inv, g))
      else if (ship || (!b.request && !recipes[b.type] && !b.upgrading && b.type !== 'workshop')) n = 0
      if (n > 0) receive(w, u, b, g, n)
    }
    if (ship && count(u.inv) < held) payMana(f, 1)
    if (ship && !b.built && covers(b.inv, constructionCost(b))) {
      t.phase = 'build'
      t.g = undefined
      t.n = 0
      return
    }
    release(u)
    if (ship && u.inv.length) u.status = 'Holding remaining cargo'
  }
}
export function tickEconomy(w: World) {
  const all = live(w),
    planning = w.tick % 10 === 0
  const rocks = planning ? all.filter((e) => e.kind === 'resource') : []
  for (const f of Object.values(w.factions)) {
    if (f.state === 'Extinct') continue
    const own = all.filter((e) => e.owner === f.id)
    const buildings = own.filter((b) => b.kind === 'building' && b.built)
    const crew = own.filter((u) => local(u) || (u.kind === 'god' && f.state === 'Alive'))
    // Install before allocating power. Running batches keep their original draw.
    for (const b of buildings) {
      if (!b.upgrading || b.paused || !recipes[b.type]) continue
      const parts = consume(b.inv, refitCost(b))
      if (!parts) continue
      put((b.installed ??= []), parts)
      b.upgrade = b.upgrading
      delete b.upgrading
      delete b.refitCost
      const name = b.upgrade === 'buffer' ? 'Buffer bay' : 'Rapid line'
      if (f.id === 'p') log(w, b.name + ' · ' + name + ' installed', b.id, 'build')
    }
    power(w, buildings)
    for (const u of crew)
      if (u.manual && !u.task && (u.manual.kind === 'move' || planning)) direct(w, u)
    if (planning)
      for (const city of buildings)
        if (city.type === 'temple' || city.type === 'hub') {
          const places = own.filter((b) => here(b, city) && (b.kind === 'building' || b.kind === 'cache'))
          plan(
            w,
            city,
            places,
            // Manually directed workers may be helping a different settlement.
            crew.filter((u) => (u.manual && u.task ? w.entities[u.task.dest]?.home : u.home) === city.id),
            rocks,
          )
        }
    for (const u of crew) {
      if (!u.task) continue
      drive(w, u)
      // A completed trip can reserve the next leg now, without moving twice.
      if (u.manual && !u.task) direct(w, u)
    }
    for (const b of buildings) if (recipes[b.type]) process(w, b)
    for (const e of own) if (e.fab) fabricate(w, e)
  }
}
const actions = [
  'loadShip',
  'mine',
  'birth',
  'unload',
  'assist',
  'cancel',
  'discard',
  'stop',
  'jobs',
  'reserve',
  'pinJob',
  'priority',
  'paused',
  'cool',
  'local',
  'upgrade',
  'band',
  'place',
]
export function cmdEconomy(w: World, f: Faction, a: string, p: any): string | undefined {
  if (!actions.includes(a)) return
  if (f.state !== 'Alive') return 'No authority'
  const ship = w.entities[f.god]
  if (a === 'place') return place(w, f, p.type, p)
  const e = w.entities[p.target]
  if (a === 'mine') {
    if (
      !e ||
      e.kind !== 'resource' ||
      e.dead ||
      !e.surveyed?.[f.id] ||
      !canMine(e.type, f.age)
    )
      return 'Select a surveyed, accessible deposit'
    if (count(ship.inv) >= capacity(w, ship)) return 'Hold full · unload or create a dot'
    release(ship)
    ship.task = { phase: 'mine', src: e.id, dest: ship.id, g: e.type, n: 0, progress: 0 }
    ship.lastMine = e.id
    return ''
  }
  if (a === 'loadShip') {
    if (!e || e.owner !== f.id || e.dead || e.paused || (!store(e) && e.kind !== 'cache'))
      return 'Choose local stock or a cache'
    if (!codes.includes(p.g)) return 'Choose a good'
    const n = Math.min(capacity(w, ship) - count(ship.inv), available(w, e, p.g) - locked(e, p.g))
    if (n < 1) return 'No unclaimed stock or no room aboard'
    release(ship)
    ship.task = { phase: 'pick', src: e.id, dest: ship.id, g: p.g, n, progress: 0 }
    return ''
  }
  if (a === 'unload') {
    if (!ship.inv.length) return 'Hold empty'
    const b =
      e ||
      live(w, f.id)
        .filter((s) => store(s) && room(w, s) > 0)
        .sort((a, b) => dist(a, ship) - dist(b, ship))[0]
    if (!b || b.owner !== f.id || !store(b) || b.paused || room(w, b) <= 0) return 'Choose storage with room'
    release(ship)
    ship.task = { phase: 'deliver', dest: b.id, n: Math.min(count(ship.inv), room(w, b)), progress: 0 }
    return ''
  }
  if (!e || e.owner !== f.id || e.dead) return 'Choose a friendly target'
  if (a === 'birth') return birth(w, e)
  if (a === 'stop') {
    if (e !== ship && !local(e)) return 'Release from service first'
    delete e.manual
    release(e)
    return ''
  }
  if (a === 'pinJob') {
    if (!local(e) || e.draft || (p.value && !Object.hasOwn(defaults, p.value)))
      return 'Select a civilian and a job'
    delete e.manual
    delete e.nextPost
    e.pinJob = p.value || undefined
    if (!e.inv.length) release(e)
    return ''
  }
  if (a === 'discard') {
    const n = Number(p.n)
    if (!codes.includes(p.g) || !Number.isInteger(n) || n <= 0 || available(w, e, p.g) < n)
      return 'Not enough available stock'
    record(w, take(e.inv, p.g, n), 'loss', 'Discarded at ' + e.id)
    return ''
  }
  if (e.kind !== 'building' || e.foundation) return 'Choose a structure'
  if (a === 'cancel') return cancel(w, e)
  if (a === 'assist') {
    if (e.built || e.paused) return 'Choose an active site'
    const cost = constructionCost(e)
    const ready = covers(e.inv, cost)
    if (!ready && !entries(cost).some(([g, n]) => count(e.inv, g) < n && count(ship.inv, g)))
      return 'Mine or load needed materials aboard first'
    release(ship)
    ship.task = { phase: ready ? 'build' : 'deliver', dest: e.id, n: count(ship.inv), progress: 0 }
    return ''
  }
  const value = Number(p.value)
  if (a === 'jobs' || a === 'reserve') {
    if (!['temple', 'hub'].includes(e.type) || !Number.isInteger(value) || value < 0)
      return 'Choose a settlement'
    if (a === 'reserve') e.reserve = value
    else {
      if (!Object.hasOwn(defaults, p.job) || value > 4) return 'Invalid job priority'
      jobs(e)[p.job] = value
      if (!value)
        for (const u of resident(w, e))
          if (local(u) && !u.manual && u.role === p.job.toLowerCase() && !u.inv.length) release(u)
    }
    return ''
  }
  if (a === 'priority' && [1, 2, 3, 4].includes(value)) e.priority = value
  else if (a === 'paused') e.paused = !!p.value
  else if (a === 'cool' && f.age >= 2 && e.type === 'foundry') e.cool = !!p.value
  else if (a === 'local') e.local = !!p.value
  else if (
    a === 'upgrade' &&
    f.age >= 3 &&
    e.built &&
    recipes[e.type] &&
    e.type !== 'collector' &&
    ['rapid', 'buffer'].includes(p.value) &&
    e.upgrade !== p.value &&
    !e.upgrading
  )
    e.upgrading = p.value
  else if (a === 'band' && (store(e) || (f.age >= 2 && recipes[e.type])) && codes.includes(p.g)) {
    const low = Number(p.low),
      high = Number(p.high)
    if (!Number.isInteger(low) || !Number.isInteger(high) || low < 0 || high < low || high > 100000)
      return 'Choose a valid stock range'
    ;(e.target ??= {})[p.g] = [low, high]
  } else return 'Unavailable setting'
  return ''
}
