import { World, Entity, Faction, ID, Point, dist, live, log, move, player, uid } from './model'
import { bonus, blessed, field } from './civic'
import { visible } from './vision'
import { people } from './ritual'
import { Objective, Stance, military as M } from './military'
import { release } from './economy'
import { count, spend } from './stock'

type Order = Point & { objective: Objective; stance: Stance; target?: ID }
export type Company = {
  stage?: Point
  id: ID
  name: string
  members: ID[]
  commander?: ID
  queue: Order[]
  order: Order
  started: number
  initial: number
  losses: number
  phase: string
  quiet: number
  hits: number
  report: string
  combat: number
  serial: number
}
export const companies = (f: Faction): Company[] => (f.companies ??= [])
const note = (w: World, f: Faction, msg: string, id?: ID) => {
  if (f.id === player) log(w, msg, id)
}
const vacant = (e: Entity) =>
  !e.dead &&
  e.kind === 'dot' &&
  !e.service &&
  !e.draft &&
  !e.pinJob &&
  !e.manual &&
  ['auto', 'haul', 'mine', 'build', 'operate', 'recover'].includes(e.role)
export const candidates = (w: World, b: Entity) =>
  live(w, b.owner)
    .filter((e) => e.home === b.home && vacant(e))
    .sort((a, b) => Number(a.role !== 'auto') - Number(b.role !== 'auto') || a.born - b.born)
const functional = (e?: Entity) => e && !e.dead && e.built && !e.paused && e.powered
const troops = (w: World, c: Company) =>
  c.members.map((id) => w.entities[id]).filter((e) => e && !e.dead && e.company === c.id)
export function recruit(w: World, f: Faction, groundId: ID, ids: ID[], minimum: number, companyId?: ID) {
  const b = w.entities[groundId]
  if (f.state !== 'Alive' || f.age < 2 || !functional(b) || b.type !== 'training' || b.owner !== f.id)
    return 'Need a powered training ground.'
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    new Set(ids).size !== ids.length ||
    !Number.isInteger(minimum) ||
    minimum < 0
  )
    return 'Choose an available draft.'
  const ready = candidates(w, b)
  if (ids.some((id) => !ready.some((e) => e.id === id))) return 'Some assignments changed. Review your draft.'
  const local = people(w, f).filter(
    (e) => e.home === b.home && e.role !== 'soldier' && !e.service && !e.draft,
  )
  if (local.length - ids.length < minimum) return 'This draft breaks your workforce reserve.'
  let c = companies(f).find((c) => c.id === companyId)
  if (companyId && !c) return 'Company no longer exists.'
  if (
    ids.length + (c ? c.members.length + people(w, f).filter((e) => e.draft?.company === c?.id).length : 0) >
    M.companySize
  )
    return 'A company can hold 40 people.'
  if (!c) {
    c = {
      id: uid(w),
      name: 'Line ' + (companies(f).length + 1),
      members: [],
      queue: [],
      order: { x: b.x, y: b.y, objective: 'Guard', stance: 'Balanced', target: b.id },
      started: w.tick,
      initial: 0,
      losses: 0,
      quiet: 0,
      hits: 0,
      phase: 'Guard',
      report: '',
      combat: 0,
      serial: 1,
    }
    companies(f).push(c)
  }
  for (const id of ids) {
    const e = w.entities[id]
    e.draft = { company: c.id, ground: b.id }
    if (!count(e.inv)) release(e)
  }
  return ''
}
export function changeService(w: World, f: Faction, id: ID, action: 'release' | 'refit') {
  const e = w.entities[id]
  if (f.state !== 'Alive' || e?.owner !== f.id || e.dead || e.role !== 'soldier' || e.service)
    return 'Unavailable.'
  const grounds = live(w, f.id)
    .filter((v) => v.type === 'training' && v.built)
    .sort((a, b) => dist(a, e) - dist(b, e))
  // Demobilization must still work if every training ground loses power.
  const b = grounds.find(functional) ?? (action === 'release' ? w.entities[f.temple] : grounds[0])
  if (action === 'refit') {
    const next = M.soldier[(e.rank || 0) + 1]
    if (!next || !(e.xp >= next.xp)) return 'Earn more experience first.'
    if (!functional(b) || b.type !== 'training') return 'Power a training ground first.'
    if (b.inCombat > w.tick - 100) return 'Wait for the ground to be safe for five seconds.'
  }
  e.service = { ground: b.id, action, work: 0 }
  return ''
}
function serve(w: World, f: Faction, b: Entity, workers: Entity[]) {
  // Keep two real bays occupied. A frozen occupant never forfeits paid stock.
  if (f.state !== 'Alive') return
  const demand: Record<string, number> = {}
  let bays = workers.filter((u) => u.service?.paid).length
  for (const e of workers) {
    if (b.dead || b.owner !== f.id) {
      delete e.service
      delete e.draft
      if (e.role === 'training') release(e)
      continue
    }
    if (!e.service) {
      if (count(e.inv)) continue
      release(e)
      e.role = 'training'
      e.service = { ground: b.id, action: 'enlist', work: 0 }
    }
    const s = e.service,
      rank = e.rank || 0,
      enlist = s.action === 'enlist',
      leave = s.action === 'release'
    const due = leave ? {} : M.soldier[enlist ? 0 : rank + 1].cost
    const time = enlist ? M.enlist : leave ? M.release : M.refit
    if (!s.paid) for (const [g, n] of Object.entries<number>(due)) demand[g] = (demand[g] || 0) + n
    if (!move(e, b, enlist ? 55 : M.soldier[rank].speed, b.r + 2)) {
      e.status = 'Returning for ' + s.action
      continue
    }
    if (!functional(b)) {
      e.status = 'Waiting for power'
      continue
    }
    if (!leave && !enlist && (b.inCombat > w.tick - 100 || e.inCombat > w.tick - 100)) {
      e.status = 'Waiting for safe refit'
      continue
    }
    if (!s.paid) {
      if (bays >= M.slots) {
        e.status = 'Both bays occupied'
        continue
      }
      if (!spend(w, b.inv, due, s.action)) {
        e.status = 'Waiting for refit materials'
        continue
      }
      for (const [g, n] of Object.entries<number>(due)) demand[g] -= n
      s.paid = true
      bays++
    }
    const rate =
      (enlist ? 100 + bonus(f, 'g2') : 100) * (f.id === player ? 10 : Math.round(w.productivity * 10))
    s.work += rate
    e.status = s.action + ' · ' + Math.ceil(Math.max(0, time * 1000 - s.work) / rate / 20) + 's'
    if (s.work < time * 1000) continue
    delete e.service
    if (leave) {
      e.history.push('Returned to civilian service · tick ' + w.tick)
      e.hp = Math.min(12, (e.hp * 12) / e.maxHp)
      e.maxHp = 12
      e.commander = false
      delete e.company
      e.scout = false
      release(e)
      if (rank === 3) f.veteranReturned = w.tick
    } else {
      if (enlist) {
        const c = companies(f).find((c) => c.id === e.draft.company)!
        e.company = c.id
        e.role = 'soldier'
        e.rank = rank
        if (!e.enlisted) {
          const tutor = w.entities[b.instructor]
          if (
            tutor &&
            !tutor.dead &&
            tutor.owner === f.id &&
            tutor.role === 'soldier' &&
            tutor.rank >= 1 &&
            dist(tutor, b) < 80
          )
            e.xp ??= bonus(f, 'g5')
          e.enlisted = w.tick
        }
        e.xp ??= 0
        c.members.push(e.id)
        c.initial++
        e.history.push('Enlisted · ' + c.name + ' · tick ' + w.tick)
        delete e.draft
      } else {
        e.rank = rank + 1
        e.history.push('Promoted to ' + M.soldier[e.rank].name + ' · tick ' + w.tick)
      }
      const hp = M.soldier[e.rank].hp
      e.hp = Math.min(hp, (e.hp * hp) / e.maxHp)
      e.maxHp = hp
      e.status = 'In formation'
    }
  }
  if (b.type === 'training') b.request = demand
}
export function train(w: World, all: Entity[]) {
  const queues = new Map<ID, Entity[]>()
  // Reserve policy is evaluated before ordering a refit, never when paying.
  // The material still has to travel to the building.
  if (w.tick % 80 === 0)
    for (const b of all) {
      if (
        b.type !== 'training' ||
        b.keepRefit === undefined ||
        !functional(b) ||
        w.factions[b.owner].state !== 'Alive'
      )
        continue
      if (all.some((v) => v.service?.ground === b.id || v.draft?.ground === b.id)) continue
      const candidate = all.find(
        (v) =>
          v.owner === b.owner &&
          v.home === b.home &&
          v.role === 'soldier' &&
          !v.service &&
          v.xp >= M.soldier[(v.rank || 0) + 1]?.xp &&
          !(v.inCombat > w.tick - 100) &&
          dist(v, b) < 360,
      )
      if (!candidate) continue
      const local = all.filter(
        (v) =>
          v.owner === b.owner &&
          v.home === b.home &&
          ['temple', 'hub', 'depot', 'dock', 'training'].includes(v.type) &&
          v.built,
      )
      const due = M.soldier[(candidate.rank || 0) + 1].cost
      const ready = Object.entries(due).every(
        ([g, n]) =>
          local.reduce(
            (s, v) => s + Math.max(0, count(v.inv, g as 'A' | 'B' | 'E') - (v.request?.[g] || 0)),
            0,
          ) >=
          b.keepRefit + n,
      )
      if (ready) changeService(w, w.factions[b.owner], candidate.id, 'refit')
    }
  for (const e of all) {
    if (e.type === 'training' && e.built) e.request = {}
    const id = e.service?.ground || e.draft?.ground
    if (!id) continue
    if (!queues.has(id)) queues.set(id, [])
    queues.get(id)!.push(e)
  }
  for (const [id, workers] of queues) serve(w, w.factions[workers[0].owner], w.entities[id], workers)
}
function begin(w: World, c: Company, o: Order) {
  delete c.stage
  c.order = o
  c.started = w.tick
  c.initial = c.members.length
  c.losses = 0
  c.quiet = 0
  c.hits = 0
  c.combat = 0
  c.serial++
  c.phase = o.objective === 'Assault' ? 'Assemble' : o.objective
}
export function order(
  w: World,
  f: Faction,
  companyId: ID,
  objective: Objective,
  stance: Stance,
  p: Point,
  target?: ID,
  queue = false,
  preview = false,
) {
  const c = companies(f).find((c) => c.id === companyId)
  if (f.state !== 'Alive' || !c || !troops(w, c).length) return 'No one is available for duty.'
  if (
    !Object.hasOwn(M.order, objective) ||
    !Object.hasOwn(M.stance, stance) ||
    !Number.isFinite(p.x) ||
    !Number.isFinite(p.y)
  )
    return 'Choose an objective, stance and location.'
  const e = target && w.entities[target]
  if (objective === 'Escort' && (!e || e.owner !== f.id || e.kind !== 'dot' || e.role === 'soldier'))
    return 'Select a friendly civilian to escort.'
  if (
    objective === 'Assault' &&
    (!e || e.owner === f.id || e.kind !== 'building' || (!f.sightings?.[e.id] && !visible(w, f, e)))
  )
    return 'Select a known rival building.'
  if (preview) return ''
  const o = { x: p.x, y: p.y, objective, stance, target }
  if (queue) c.queue.push(o)
  else {
    c.queue = []
    begin(w, c, o)
  }
  return ''
}
export function credit(w: World, e: Entity, c: Company, protect = false) {
  if (e.dead) return
  const key = c.id + '-' + c.serial
  if ((e.lastXP === key && e.xpAt > w.tick - 1200) || e.xpAt > w.tick - 300) return
  const xp = protect ? 2 : c.order.objective === 'Escort' ? 3 : c.order.objective === 'Assault' ? 8 : 5
  e.xp = (e.xp || 0) + xp
  e.lastXP = key
  e.xpAt = w.tick
}
function finish(w: World, f: Faction, c: Company, why: string, retreat = false) {
  c.report = why + ' · ' + c.members.length + ' remain, ' + c.losses + ' lost, ' + c.hits + ' hits'
  note(w, f, c.name + ' · ' + c.report, c.commander || f.temple)
  const t = w.entities[f.temple]
  if (retreat) c.queue = []
  begin(w, c, c.queue.shift() ?? { x: t.x, y: t.y, target: t.id, objective: 'Rally', stance: 'Cautious' })
}
export function command(
  w: World,
  f: Faction,
  c: Company,
  near: (p: Point, r: number, except?: string) => Entity[],
) {
  const units = troops(w, c)
  c.losses += c.members.filter((id) => w.entities[id]?.dead).length
  c.members = units.map((e) => e.id)
  if (!units.length) {
    c.commander = undefined
    return
  }
  const active = units.filter((e) => !e.service)
  if (!active.length) return
  for (const u of units) if (u.service) u.commander = false
  const captain = active.find((e) => e.id === c.commander) ?? active[0]
  c.commander = captain.id
  const o = c.order,
    kind = o.objective
  const obj = o.target ? w.entities[o.target] : undefined
  const observed = obj && (obj.owner === f.id || visible(w, f, obj))
  let point: Point = observed && obj && !obj.dead ? obj : o
  const threats = near(captain, 132, f.id).filter((v) => v.role === 'soldier')
  if (
    kind !== 'Rally' &&
    (c.losses * 100 >= M.stance[o.stance] * Math.max(1, c.initial) ||
      (threats.length > active.length * 2 && o.stance === 'Cautious') ||
      active.reduce((n, e) => n + e.hp / e.maxHp, 0) < active.length * 0.32)
  ) {
    finish(w, f, c, 'Withdrew to preserve the company', true)
    return
  }
  if (observed && obj?.dead && kind !== 'Rally') {
    finish(w, f, c, 'Objective ended')
    return
  }
  if (
    kind === 'Raid' &&
    (c.hits >= Math.max(2, units.length * 2) || (dist(captain, point) < 40 && ++c.quiet >= 160))
  ) {
    finish(w, f, c, 'Raid complete')
    return
  }
  if (kind === 'Scout' && (threats.length > units.length || (dist(captain, point) < 35 && ++c.quiet >= 30))) {
    finish(w, f, c, threats.length > units.length ? 'Danger reported' : 'Scouting complete')
    return
  }
  if (kind === 'Secure' && dist(captain, point) < 90) {
    c.quiet = threats.length ? 0 : c.quiet + 1
    if (c.quiet >= 300) {
      c.order.objective = 'Guard'
      c.phase = 'Guard'
      note(w, f, c.name + ' secured the perimeter', captain.id)
    }
  }
  if (c.phase === 'Assemble') {
    if (!c.stage) {
      const d = Math.max(1, dist(captain, point)),
        ratio = Math.min(1, 145 / d)
      c.stage = { x: point.x + (captain.x - point.x) * ratio, y: point.y + (captain.y - point.y) * ratio }
    }
    point = c.stage
    if (active.every((u) => dist(u, point) < 70) || w.tick - c.started > 1200) {
      c.phase = 'Advance'
      delete c.stage
    }
  }
  if (kind === 'Guard') {
    let leader: Entity | undefined,
      closest = 150 ** 2
    for (const e of threats) {
      const d = (e.x - point.x) ** 2 + (e.y - point.y) ** 2
      if (d < closest) {
        leader = e
        closest = d
      }
    }
    if (leader) point = leader
  }
  const regroup =
    1 + bonus(f, 'g4') / 100 + (blessed(f, 'Resolve') && dist(captain, w.entities[f.god]) < 110 ? 0.2 : 0)
  const convoy = kind === 'Escort' && obj?.route ? w.routes?.find((r: any) => r.id === obj.route) : undefined
  const carriers: Entity[] =
    convoy?.crew.map((id: ID) => w.entities[id]).filter((v: Entity) => v && !v.dead) ?? []
  const exposed = carriers.find((v) => v.inCombat > w.tick - 100) || carriers.find((v) => v.inv.length)
  active.forEach((e, i) => {
    e.commander = e.id === captain.id
    e.scout = kind === 'Scout'
    e.status = c.phase + ' · ' + c.name
    const push = field(w, e, 'Convergence')
    const center = push || (i % 2 && exposed) || point
    const radius = kind === 'Escort' ? 21 + Math.floor(i / 12) * 7 : i === 0 ? 0 : Math.sqrt(i) * 7
    const angle = kind === 'Escort' ? (obj?.angle || 0) + (i % 2 ? Math.PI : 0) + Math.sin(i * 2.4) : i * 2.4
    const dest = { x: center.x + Math.cos(angle) * radius, y: center.y + Math.sin(angle) * radius }
    const s = M.soldier[e.rank || 0],
      contact = e.inCombat > w.tick - 100
    if (kind === 'Rally' || !contact || dist(e, dest) > s.range + 18 || push)
      move(e, dest, s.speed * (contact ? 1 : regroup), 3)
    if (kind === 'Escort' && !contact && blessed(f, 'Mercy')) {
      e.hp = Math.min(e.maxHp, e.hp + 0.05)
      if (i === 0 && obj && !obj.dead && dist(e, obj) <= 110 && !(obj.inCombat > w.tick - 100))
        obj.hp = Math.min(obj.maxHp, obj.hp + 0.05)
    }
    e.focus = (kind === 'Assault' || kind === 'Raid') && observed ? obj?.id : undefined
    e.avoidCombat = kind === 'Rally' && dist(e, dest) > 30
  })
}
export function militaryAI(w: World, f: Faction, all: Entity[]) {
  if (f.id === player || f.state !== 'Alive' || f.age < 2) return
  const aggression = w.aggression
  if (w.tick % Math.round(480 - 3 * aggression) !== 0) return
  const troops = companies(f)
  const guard = f.personality === 'Guardian'
  const b = all.find((e) => e.owner === f.id && e.type === 'training' && functional(e))
  if (b) {
    const pool = candidates(w, b),
      qty = Math.min(guard ? 4 : 2, pool.length - Math.min(22, (guard ? 7 : 9) + troops.length * 3))
    if (qty > 0) {
      const c = troops.find((v) => v.members.length + qty <= (guard ? 9 : 7))
      recruit(
        w,
        f,
        b.id,
        pool.slice(-qty).map((e) => e.id),
        6,
        c?.id,
      )
    }
  }
  const t = w.entities[f.temple]
  for (const [i, c] of troops.entries()) {
    if (!c.members.length || !c.commander) continue
    const pos = w.entities[c.commander]
    if (!aggression || (guard && i === 0) || c.members.length < 3) {
      if (c.order.objective !== 'Guard') order(w, f, c.id, 'Guard', 'Balanced', t, t.id)
      continue
    }
    if (['Scout', 'Raid', 'Assault'].includes(c.order.objective)) continue
    if (c.order.objective === 'Rally' && dist(pos, t) > 150) continue
    const choices = Object.values<any>(f.sightings || {}).filter(
      (s) => s.kind === 'building' && s.type !== 'temple' && w.tick - s.tick < 6000,
    )
    const target = choices.sort((a, b) => dist(a, pos) - dist(b, pos))[0]
    if (target && c.members.length >= Math.ceil(8 - aggression * 0.05)) {
      order(
        w,
        f,
        c.id,
        aggression > 66 ? 'Assault' : 'Raid',
        aggression > 75 ? 'Committed' : 'Balanced',
        target,
        target.id,
      )
    } else {
      const a = w.tick * 0.0007 + i + f.id.charCodeAt(1)
      order(w, f, c.id, 'Scout', 'Cautious', {
        x: t.x + Math.cos(a) * (900 + aggression * 64),
        y: t.y + Math.sin(a) * (900 + aggression * 64),
      })
    }
  }
}
