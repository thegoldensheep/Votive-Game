import { World, Entity, Faction, ID, dist, live, log, move, player } from './model'
import { costOfReturn, finishes, military } from './military'
import { beds, cancel, drop, jobs, release } from './economy'

const rule = military.ritual
type Pledge = { id: ID; seq: number; role: string; blocked: number; site?: ID; route?: ID }
export type Ritual = ReturnType<typeof costOfReturn> & {
  tick: number
  remaining: number
  offered: number
  eligible: ID[]
  queue: Pledge[]
  service: number
  losses: Pledge[]
  lost: ID[]
  cause: string
  sequence: number
  returned?: number
}
export const people = (w: World, f: Faction) => live(w, f.id).filter((e) => e.kind === 'dot')
const civilian = (e: Entity) => e.role !== 'soldier'
export const journey = (e: Entity, t: Entity) =>
  Math.ceil((Math.max(0, dist(e, t) - rule.radius - 0.0001) * 20) / rule.speed)
export function forecast(w: World, f: Faction, draftedIds: ID[] = []) {
  const dots = people(w, f),
    draft = new Set(draftedIds),
    t = w.entities[f.temple]
  const times = dots
    .filter((e) => civilian(e) && !draft.has(e.id))
    .map((e) => journey(e, t))
    .sort((a, b) => a - b)
  const price = costOfReturn(times.length, dots.length)
  const arrivals = times.slice(0, price.q)
  const fs = finishes(arrivals.map((time, i) => time + (i + 1) * 20))
  return {
    ...price,
    reach: finishes(arrivals).filter((n) => n <= price.d).length,
    likely: fs.filter((n) => n <= price.d).length,
    finish: fs.at(-1) || 0,
  }
}
function announce(w: World, f: Faction, message: string, kind = 'fall') {
  if (f.id === player) log(w, message, f.temple, kind)
}
function eraseOrders(e: Entity) {
  delete e.draft
  delete e.service
  delete e.company
  delete e.scout
  delete e.commander
  delete e.route
  delete e.flee
  delete e.pinJob
  delete e.nextPost
  delete e.manual
  delete e.focus
  delete e.order
  delete e.scan
  delete e.avoidCombat
  delete e.voyage
}
export function fall(w: World, f: Faction) {
  if (f.state !== 'Alive') return
  const g = w.entities[f.god],
    t = w.entities[f.temple]
  drop(w, g)
  eraseOrders(g)
  f.controlled = f.god
  delete f.recalling
  delete f.kindling
  delete g.automatic
  delete g.retreat
  if (g.nextShot > w.tick) g.shotWait = g.nextShot - w.tick
  g.role = 'god'
  g.dead = true
  g.hp = 0
  g.speed = 0
  f.fields = []
  for (const key in f.cooldowns) f.cooldowns[key] = Math.max(0, f.cooldowns[key] - w.tick)
  if (f.id === player) w.plans = []
  const dots = people(w, f),
    cs = dots.filter(civilian).sort((a, b) => dist(a, t) - dist(b, t))
  const price = costOfReturn(cs.length, dots.length)
  f.state = 'Fallen'
  delete f.restored
  const r: Ritual = (f.ritual = {
    ...price,
    tick: w.tick,
    remaining: price.d,
    offered: 0,
    eligible: cs.map((e) => e.id),
    service: 0,
    queue: [],
    losses: [],
    lost: [],
    cause: '',
    sequence: 0,
  })
  announce(w, f, 'The god has fallen. Choose civilians to pray.')
  if (r.q > r.c) extinct(w, f, 'Too few civilians remain.')
}
export function offer(w: World, f: Faction, id: ID, death: number) {
  const r: Ritual = f.ritual,
    e = w.entities[id]
  if (f.state !== 'Fallen' || death !== r.tick) return 'The procession has ended.'
  if (!r.eligible.includes(id) || e.dead || e.owner !== f.id || !civilian(e))
    return 'This civilian is unavailable.'
  if (r.queue.some((p) => p.id === id)) return 'Already committed.'
  if (r.offered + r.queue.length >= r.q) return 'Every place is taken.'
  r.queue.push({
    id,
    seq: ++r.sequence,
    role: e.role,
    blocked: 0,
    site: e.task?.dest ?? e.civicHost ?? e.service?.ground,
    route: e.route,
  })
  drop(w, e)
  eraseOrders(e)
  e.role = 'offering'
  e.status = 'Walking to the altar'
  return ''
}
function extinct(w: World, f: Faction, cause: string) {
  if (f.state !== 'Fallen') return
  f.state = 'Extinct'
  const r: Ritual = f.ritual,
    t = w.entities[f.temple]
  r.cause = cause
  r.queue = []
  r.service = 0
  t.foundation = true
  const index = f.id.charCodeAt(f.id.length - 1) % military.relics.length
  t.relic = military.relics[index].name
  t.status = 'Silent foundation'
  f.companies = []
  for (const route of w.routes ?? [])
    if (route.f === f.id) {
      route.crew = []
      route.closed = true
    }
  for (const e of live(w, f.id)) {
    if (e.kind === 'dot') {
      e.oldRole = e.role
      release(e)
      eraseOrders(e)
      e.role = 'survivor'
      e.survivor = true
      e.status = 'Awaiting sanctuary'
    } else if (e.kind === 'building') {
      delete e.operator
      delete e.request
      e.paused = true
      e.powered = false
    }
  }
  announce(w, f, cause, 'extinct')
}
function returnGod(w: World, f: Faction, r: Ritual, t: Entity) {
  const g = w.entities[f.god]
  f.state = 'Alive'
  g.dead = false
  g.x = t.x
  g.y = t.y
  g.hp = g.maxHp * 0.4
  g.immune = w.tick + rule.immune
  g.nextShot = w.tick + (g.shotWait || 0)
  delete g.shotWait
  g.status = 'Returned'
  r.returned = w.tick
  for (const key in f.cooldowns) f.cooldowns[key] += w.tick
  f.memorial ??= []
  f.memorial.push({ tick: w.tick, deaths: r.losses.map((a) => a.id), lost: r.lost.slice() })
  g.history.push('Returned at tick ' + w.tick + ' · ' + r.q + ' lives')
  announce(w, f, 'Returned. Lost ' + r.q + ' in prayer · ' + r.lost.length + ' other civilians.', 'return')
}
// Called exactly once, after simultaneous ordinary damage has settled for every faction.
export function altar(w: World, f: Faction) {
  const r: Ritual = f.ritual,
    t = w.entities[f.temple]
  if (f.state === 'Alive') {
    if (!t.dead && t.hp < t.maxHp) t.hp = Math.min(t.maxHp, t.hp + military.buildings.regen / 20)
    if (r?.returned && !f.restored && w.tick % 20 === 0) {
      const vacant = r.losses.find((a) => a.route || a.site)
      const next =
        vacant &&
        people(w, f).find((e) =>
          vacant.route ? e.route === vacant.route : e.task?.dest === vacant.site && e.role === vacant.role,
        )
      if (vacant && next) {
        f.restored = { id: next.id, tick: w.tick, former: vacant.id }
        next.history.push('Took over from ' + w.entities[vacant.id].name + ' · tick ' + w.tick)
        announce(w, f, next.name + ' took over for ' + w.entities[vacant.id].name + '.', 'arrival')
      }
    }
    return
  }
  if (f.state === 'Reviving') {
    if (w.tick >= f.revives) returnGod(w, f, r, t)
    return
  }
  if (f.state !== 'Fallen' || r.tick === w.tick) return
  if (t.hp <= 0) {
    extinct(w, f, 'The original temple fell.')
    return
  }
  const head = r.queue[0]
  const available = r.eligible.filter((id) => !w.entities[id].dead)
  r.lost = r.eligible.filter((id) => w.entities[id].dead && !w.entities[id].offered)
  if (available.length < r.q - r.offered) {
    extinct(w, f, 'Too few civilians remain.')
    return
  }
  r.queue = r.queue.filter((p) => !w.entities[p.id].dead)
  if (f.id !== player && (w.tick - r.tick) % rule.ai === 0) {
    const next = available.find((id) => w.entities[id].role !== 'offering')
    if (next) offer(w, f, next, r.tick)
  }
  for (const p of r.queue) {
    const e = w.entities[p.id],
      before = dist(e, t)
    if (before <= rule.radius + 0.0001) {
      e.status = 'At the altar'
      continue
    }
    e.status = 'Walking to the altar'
    move(e, t, rule.speed, rule.radius)
    p.blocked = dist(e, t) < before - 0.00001 ? 0 : p.blocked + 1
    if (p.blocked >= rule.blocked) {
      e.role = 'auto'
      e.status = 'No path to altar'
      r.queue = r.queue.filter((other) => other !== p)
      announce(w, f, e.name + ' could not reach the altar. Place reopened.', 'alert')
    }
  }
  // Arrival consumes a travel tick. No one inherits service or a tick from a lost head.
  if (head !== r.queue[0]) r.service = 0
  else if (head && w.entities[head.id].status === 'At the altar' && ++r.service === rule.service) {
    const e = w.entities[head.id]
    r.queue.shift()
    r.service = 0
    r.offered++
    r.losses.push(head)
    e.dead = true
    e.offered = true
    e.hp = 0
    e.died = w.tick
    e.status = 'Gave their life'
    e.history.push('Gave their life at the original temple · tick ' + w.tick)
    announce(w, f, e.name + ' gave their life.', 'offer')
    if (r.offered === r.q) {
      f.state = 'Reviving'
      f.revives = w.tick + rule.revive
      return
    }
  }
  if (--r.remaining === 0) extinct(w, f, 'The last moment passed.')
}

export function recovery(w: World, f: Faction) {
  if (f.state !== 'Alive' || !f.ritual?.returned) return 'Available after a return.'
  if (f.emergency) {
    for (const [id, state] of Object.entries<any>(f.emergency)) {
      const e = w.entities[id]
      if (e && !e.dead && e.owner === f.id) e.jobs = state
    }
    for (const r of w.routes ?? []) if (r.f === f.id && f.pausedExports?.includes(r.id)) r.paused = false
    delete f.emergency
    delete f.pausedExports
  } else {
    f.emergency = {}
    f.pausedExports = []
    for (const r of w.routes ?? [])
      if (r.f === f.id && !r.paused && !r.founding && w.entities[r.a]?.home !== w.entities[r.b]?.home) {
        r.paused = true
        f.pausedExports.push(r.id)
      }
    for (const e of live(w, f.id).filter((e) => e.type === 'temple' || e.type === 'hub')) {
      const j = jobs(e)
      f.emergency[e.id] = { ...j }
      for (const key of ['Mine', 'Haul', 'Build', 'Repair']) if (j[key]) j[key] = 4
      for (const key of ['Research', 'Pray']) j[key] = 0
    }
  }
  return ''
}
export function inherit(w: World, f: Faction, e: Entity, salvage = false) {
  if (f.state !== 'Alive' || !e || w.factions[e.owner]?.state !== 'Extinct' || e.dead)
    return 'This is not an abandoned site.'
  if (dist(w.entities[f.god], e) > 80) return 'Move the ship within 80 first.'
  if (e.foundation && e.type === 'temple') {
    if (e.investigator) return 'Relic already claimed.'
    e.investigator = f.id
    ;(f.relics ??= []).push({ name: e.relic, from: e.owner, tick: w.tick })
    log(w, e.relic + ' recovered from ' + w.factions[e.owner].name, e.id)
  } else if (e.survivor) {
    if (e.destination) return 'Already travelling to sanctuary.'
    const home = live(w, f.id)
      .filter((b) => ['hub', 'temple'].includes(b.type) && b.built && beds(w, b) > 0)
      .sort((a, b) => dist(a, e) - dist(b, e))[0]
    if (!home) return 'Open a bed first.'
    e.destination = home.id
    e.home = home.id
    e.role = 'sanctuary'
  } else if (e.kind === 'building' && e.built && e.type !== 'hub') {
    if (e.claimant) return 'A restoration is already underway.'
    const home = live(w, f.id).find((b) => ['hub', 'temple'].includes(b.type) && b.built && dist(b, e) <= 360)
    const worker =
      home &&
      people(w, f).find(
        (u) => u.home === home.id && u.role === 'auto' && !u.manual && !u.pinJob && !u.draft && !u.task && !u.inv.length,
      )
    if (!worker) return 'Needs an idle local civilian and a city within 360.'
    e.claimant = worker.id
    e.salvage = salvage
    e.restore = 0
    worker.role = 'sanctuary'
    worker.status = salvage ? 'Salvaging ' + e.name : 'Restoring ' + e.name
  } else return 'Not a recoverable structure.'
  return ''
}
export function survivors(w: World, all: Entity[]) {
  for (const e of all) {
    if (e.survivor && e.destination) {
      const b = w.entities[e.destination]
      if (!b || b.dead || w.factions[b.owner].state === 'Extinct') {
        delete e.destination
        e.role = 'survivor'
        continue
      }
      if (w.factions[b.owner].state === 'Alive' && move(e, b, 55, b.r)) {
        e.history.push('Found sanctuary in ' + b.name + ' · tick ' + w.tick)
        e.owner = b.owner
        e.home = b.id
        e.role = 'auto'
        e.maxHp = 12
        e.hp = Math.min(12, e.hp)
        delete e.survivor
        delete e.destination
        if (e.owner === player) log(w, e.name + ' joined ' + b.name, e.id)
      }
    }
    if (e.claimant) {
      const u = w.entities[e.claimant]
      if (!u || u.dead || u.role !== 'sanctuary') {
        delete e.claimant
        continue
      }
      if (
        w.factions[u.owner].state !== 'Alive' ||
        all.some((v) => v.owner !== u.owner && v.role === 'soldier' && dist(e, v) < 120)
      )
        continue
      if (move(u, e, 55, e.r) && ++e.restore >= 240) {
        e.owner = u.owner
        e.home = u.home
        e.paused = false
        delete e.claimant
        u.role = 'auto'
        // A pre-existing fabrication is paid by its old owner. Never
        // complete it into the wrong city's housing on transfer.
        delete e.fab
        if (e.salvage) {
          cancel(w, e)
          u.history.push('Salvaged ' + e.name)
          if (e.owner === player) log(w, e.name + ' salvaged by ' + u.name, u.id)
        } else {
          u.history.push('Restored ' + e.name)
          if (e.owner === player) log(w, e.name + ' restored by ' + u.name, e.id)
        }
      }
    }
  }
}
