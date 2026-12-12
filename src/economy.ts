import {
  buildings,
  divineWork,
  miningTech,
  discoveries,
  carries,
  goods,
  serviceRadius,
  spawnIron,
  speeds,
  upgradeCost,
  upgradeTime,
  workRates,
} from './data'
import { dist, live, log, move, spawn } from './model'
import type { Cost, Entity, Faction, Good, Point, Task, World } from './model'

const seconds = 1 / 20
const contents = (inv: Cost) => Object.keys(inv) as Good[]
const total = (inv: Cost) => Object.values(inv).reduce((n, amount) => n + amount, 0)
const activeSite = (b: Entity) => b.kind === 'building' && b.owner === 'p' && (!b.built || b.upgrading)
const cost = (b: Entity) => (b.upgrading ? upgradeCost : buildings[b.type].cost)
const needs = (b: Entity, g: Good) => Math.max(0, (cost(b)[g] ?? 0) - (b.inv[g] ?? 0))
const ready = (b: Entity) => contents(cost(b)).every((g) => !needs(b, g))
const useful = (cargo: Cost, b: Entity) => contents(cargo).some((g) => cargo[g] && needs(b, g))
const temple = (w: World) => w.entities[w.factions.p.temple]
const isGod = (e: Entity) => e.kind === 'god'
const finite = (p: Point) =>
  Number.isFinite(p.x) && Number.isFinite(p.y) && Math.max(Math.abs(p.x), Math.abs(p.y)) < 1e12

export function capacity(w: World, u: Entity) {
  return isGod(u) ? divineWork.capacity : carries[w.factions.p.levels.logistics ?? 0]
}

export function placement(w: World, type: string, p: Point) {
  if (typeof type !== 'string' || !Object.hasOwn(buildings, type) || type === 'temple')
    return 'Choose a constructible building'
  if (type === 'station' && !w.factions.p.levels.military) return 'Research Military construction first'
  if (!finite(p)) return 'Choose a position'
  if (dist(p, temple(w)) > serviceRadius) return 'Build inside the temple service area'
  const obstacle = live(w).find(
    (e) => !isGod(e) && e.kind !== 'dot' && dist(p, e) < buildings[type].r + e.r + 9,
  )
  return obstacle ? 'Leave clearance around ' + obstacle.name : ''
}

export function canUpgrade(w: World, e: Entity) {
  if (!e || e.kind !== 'building' || e.owner !== 'p' || e.type !== 'house' || !e.built)
    return 'Choose a completed house'
  if (e.upgraded || e.upgrading) return 'House already expanded or upgrading'
  return w.factions.p.levels.houses ? '' : 'Research Larger houses first'
}

export function canSurvey(w: World, e: Entity) {
  if (!e || w.entities[e.id] !== e || e.kind !== 'resource' || !e.seen) return 'Find a deposit first'
  return e.surveyed ? 'Already surveyed' : ''
}

export function canMine(w: World, e: Entity) {
  if (!e || w.entities[e.id] !== e || e.kind !== 'resource' || !e.seen) return 'Find a deposit first'
  if (e.type === 'N') return 'Black nanite cannot be mined'
  if (!e.surveyed) return 'Survey with God first'
  if (!Object.hasOwn(goods, e.type)) return 'Unknown material'
  const technology = miningTech[e.type as Good]
  return technology && !w.factions.p.levels[technology] ? 'Research ' + discoveries[technology].name : ''
}

export function canRekindle(w: World) {
  const f = w.factions.p
  return (
    f.charge < divineWork.recovery &&
    w.entities[f.god].task?.kind !== 'rekindle' &&
    !live(w, f.id).some((e) => e.kind === 'dot')
  )
}

function assign(u: Entity, task: Task, status: string) {
  u.task = task
  u.status = status
}

function finish(u: Entity, status = 'Idle') {
  delete u.task
  u.status = status
}

export function cmdEconomy(w: World, f: Faction, action: string, p: any): string | undefined {
  const target = w.entities[p.target],
    home = temple(w)
  if (action === 'build') {
    const issue = placement(w, p.type, p)
    if (issue) return issue
    const def = buildings[p.type]
    const site = spawn(w, {
      kind: 'building',
      type: p.type,
      x: p.x,
      y: p.y,
      r: def.r,
      name: def.name,
      built: false,
      home: home.id,
      owner: f.id,
      status: 'Waiting for materials',
    })
    log(w, site.name + ' site marked', site.id)
    return ''
  }
  if (action === 'upgrade') {
    const issue = canUpgrade(w, target)
    if (issue) return issue
    // Keep the original beds available throughout the expansion.
    target.upgrading = true
    target.work = 0
    target.status = 'Waiting for materials'
    return ''
  }
  if (!['rekindle', 'auto', 'move', 'survey', 'mine', 'unload', 'assist'].includes(action)) return
  const u = w.entities[p.actor ?? f.god]
  if (!u || u.owner !== f.id || (u.id !== f.god && !(u.kind === 'dot' && u.dotType === 'worker')))
    return 'Choose God or an ordinary worker'
  if (u.task?.kind === 'rekindle') return 'Returning to temple'
  switch (action) {
    case 'rekindle':
      if (!isGod(u) || !canRekindle(w)) return 'Recovery requires low mana and no dots'
      assign(u, { kind: 'rekindle' }, 'Returning to temple')
      break
    case 'auto':
      finish(u)
      break
    case 'move':
      if (!finite(p)) return 'Choose a destination'
      assign(u, { kind: 'move', x: p.x, y: p.y, manual: true }, 'Moving')
      break
    case 'survey': {
      if (!isGod(u)) return 'Only God can survey'
      const issue = canSurvey(w, target)
      if (issue) return issue
      if (u.task?.kind !== 'survey' || u.task.target !== target.id)
        assign(u, { kind: 'survey', target: target.id }, 'Approaching ' + target.name)
      break
    }
    case 'mine': {
      const issue = canMine(w, target)
      if (issue) return issue
      if (isGod(u) && total(u.inv) >= capacity(w, u)) return 'Hold full · unload at the temple'
      if (u.task?.kind === 'mine' && u.task.target === target.id) u.task.manual = true
      else assign(u, { kind: 'mine', target: target.id, manual: true }, 'Mining ' + target.name)
      break
    }
    case 'assist':
      if (!target || !activeSite(target)) return 'Choose an active construction site'
      assign(u, { kind: 'assist', target: target.id, manual: true }, 'Helping at ' + target.name)
      break
    case 'unload':
      if (p.target && target !== home) return 'Choose your main temple'
      if (!total(u.inv)) return 'No cargo to deliver'
      assign(u, { kind: 'unload', target: home.id, manual: true }, 'Delivering to temple')
      break
  }
  return ''
}

// Only the return tow, a nearby starter seam, and the first spawn can use recovery.
// Travel, research, construction and normal cargo transfers never draw on this pool.
function pay(w: World, u: Entity, amount: number, starter = false) {
  if (!isGod(u)) return true
  const f = w.factions.p
  if (f.charge + (starter ? f.kindling : 0) < amount) {
    u.status = canRekindle(w) ? 'Low mana · rekindle at the temple' : 'Low mana · assign a dot to prayer'
    return false
  }
  // As in prayer accrual, all costs align to exact fortieths of a mana point.
  const fromCharge = Math.min(f.charge, amount)
  f.charge = Math.round((f.charge - fromCharge) * 40) / 40
  f.kindling = Math.round((f.kindling - (amount - fromCharge)) * 40) / 40
  return true
}

function travel(w: World, u: Entity, target: Point, range: number, starter = false) {
  if (dist(u, target) <= range + 0.0001) return true
  if (!pay(w, u, divineWork.flightPerSecond * seconds, starter)) return false
  const speed = isGod(u) ? divineWork.speed : 55 * speeds[w.factions.p.levels.movement ?? 0]
  return move(u, target, speed, range)
}

const dockRange = (u: Entity, b: Entity) => u.r + b.r + 1
// Spread workers around the near side of a site instead of stacking an entire
// crew on a single pixel. The same dot keeps its berth across saves and trips.
function dock(w: World, u: Entity, b: Entity, starter = false) {
  const range = dockRange(u, b)
  const home = temple(w)
  if (isGod(u) || b === home || dist(u, b) <= range + 0.0001) return travel(w, u, b, range, starter)
  const offset = Math.sin(Number(u.id.slice(1)) * 2.4 || 0)
  const angle = Math.atan2(home.y - b.y, home.x - b.x) + offset
  return travel(w, u, { x: b.x + range * Math.cos(angle), y: b.y + range * Math.sin(angle) }, 0)
}

const workRate = (w: World, u: Entity) =>
  isGod(u) ? divineWork.output : workRates[w.factions.p.levels.efficiency ?? 0]

function unload(w: World, u: Entity) {
  const b = temple(w)
  u.status = 'Delivering to temple'
  if (!dock(w, u, b)) return false
  if (total(u.inv) && !pay(w, u, divineWork.transfer)) return false
  if (!isGod(u) && total(u.inv) && !u.history.some((item) => item.startsWith('First delivery'))) {
    const manifest = contents(u.inv)
      .filter((g) => u.inv[g])
      .map((g) => u.inv[g] + ' ' + goods[g])
      .join(', ')
    u.history.push('First delivery · ' + manifest + ' to ' + b.name)
  }
  for (const g of contents(u.inv)) b.inv[g] = (b.inv[g] ?? 0) + u.inv[g]!
  u.inv = {}
  return true
}

function starterOre(w: World, u: Entity, e: Entity) {
  const home = temple(w)
  return (
    isGod(u) &&
    e.type === 'O' &&
    dist(home, e) <= serviceRadius &&
    (u.inv.O ?? 0) + (home.inv.O ?? 0) < spawnIron &&
    !live(w, 'p').some((other) => other.kind === 'dot')
  )
}

function survey(w: World, u: Entity, e: Entity, t: Task) {
  if (!isGod(u) || canSurvey(w, e)) return finish(u)
  const starter = starterOre(w, u, e)
  if (!travel(w, u, e, e.r + 30, starter)) return
  t.progress = Math.min(divineWork.surveySeconds, (t.progress ?? 0) + seconds)
  u.status = 'Surveying ' + e.name
  if (t.progress < divineWork.surveySeconds || !pay(w, u, divineWork.survey, starter)) return
  e.surveyed = true
  log(w, e.name + ' surveyed', e.id, 'discover')
  finish(u, 'Survey complete')
}

function mine(w: World, u: Entity, e: Entity, t: Task) {
  const issue = canMine(w, e)
  if (issue) return finish(u, issue)
  const g = e.type as Good
  const full = total(u.inv) >= capacity(w, u)
  if (isGod(u) && full) return finish(u, 'Hold full · unload or spawn')
  if (!isGod(u) && (t.returning || full || (!e.stock && total(u.inv)))) {
    t.returning = true
    if (!unload(w, u)) return
    if (!t.manual) return finish(u)
    t.returning = false
    t.progress = 0
    return
  }
  if (e.stock < 1) {
    if (!t.manual) return finish(u)
    u.status = 'Waiting for replenishment'
    return
  }
  const starter = starterOre(w, u, e)
  u.status = 'Mining ' + goods[g]
  if (!dock(w, u, e, starter)) return
  const progress = (t.progress ?? 0) + seconds * workRate(w, u)
  if (progress < 1 - 1e-9) {
    t.progress = progress
    return
  }
  if (!pay(w, u, divineWork.miningPerUnit, starter)) return
  t.progress = Math.max(0, progress - 1)
  e.stock--
  u.inv[g] = (u.inv[g] ?? 0) + 1
  if (starter && !starterOre(w, u, e)) return finish(u, 'Ready to spawn your first dot')
  if (isGod(u) && total(u.inv) >= capacity(w, u)) finish(u, 'Hold full · unload or spawn')
}

// Recompute shortages at the dock. A different carrier may have arrived or the
// god may have spent temple stock since this trip started.
function transfer(w: World, u: Entity, b: Entity, loading: boolean) {
  const from = loading ? temple(w) : u
  const to = loading ? u : b
  let room = loading ? capacity(w, u) - total(u.inv) : total(u.inv)
  let paid = false
  for (const g of contents(cost(b))) {
    const n = Math.min(room, needs(b, g), from.inv[g] ?? 0)
    if (!n) continue
    if (!paid && !pay(w, u, divineWork.transfer)) return false
    paid = true
    to.inv[g] = (to.inv[g] ?? 0) + n
    from.inv[g]! -= n
    room -= n
  }
  return paid
}

function assist(w: World, u: Entity, b: Entity, t: Task) {
  if (!b || !activeSite(b)) return finish(u)
  t.returning = false
  if (ready(b)) {
    u.status = 'Building ' + b.name
    b.status = 'Under construction'
    if (!dock(w, u, b) || !pay(w, u, divineWork.constructionPerSecond * seconds)) return
    const duration = b.upgrading ? upgradeTime : buildings[b.type].time
    b.work += seconds * workRate(w, u)
    if (b.work < duration - 1e-9) return
    b.work = duration
    b.inv = {}
    if (b.upgrading) {
      b.upgraded = true
      delete b.upgrading
      b.name = 'Larger house'
    }
    b.built = true
    b.status = 'Complete'
    log(w, b.name + ' completed', b.id, 'build')
    finish(u)
    return
  }
  if (useful(u.inv, b)) {
    u.status = 'Supplying ' + b.name
    if (dock(w, u, b) && transfer(w, u, b, false) && ready(b)) b.status = 'Ready to build'
    return
  }
  if (total(u.inv) >= capacity(w, u)) {
    t.returning = true
    unload(w, u)
    return
  }
  const home = temple(w)
  if (useful(home.inv, b)) {
    t.returning = true
    u.status = 'Fetching supplies for ' + b.name
    if (dock(w, u, home)) transfer(w, u, b, true)
    return
  }
  if (!t.manual) return finish(u)
  const missing = contents(cost(b)).find((g) => needs(b, g))!
  u.status = 'Waiting for ' + goods[missing]
}

function plan(w: World, u: Entity, sites: Entity[], deposits: Entity[]) {
  const home = temple(w)
  const job = sites.find((b) => useful(u.inv, b)) ?? sites.find((b) => ready(b) || useful(home.inv, b))
  if (job) return assign(u, { kind: 'assist', target: job.id }, 'Helping at ' + job.name)
  if (total(u.inv)) return assign(u, { kind: 'unload', target: home.id }, 'Delivering to temple')

  // Prioritize unfinished buildings, then balance ordinary stock between
  // surveyed materials. At equal demand shorter trips win.
  let best: Entity | undefined,
    score = Infinity
  for (const e of deposits) {
    const g = e.type as Good
    const needed = sites.some((b) => needs(b, g))
    const distance = dist(u, e)
    const priority = (needed ? 0 : 1 + (home.inv[g] ?? 0)) + distance / (1 + distance)
    if (priority < score) {
      best = e
      score = priority
    }
  }
  if (best) assign(u, { kind: 'mine', target: best.id }, 'Mining ' + best.name)
  else u.status = 'Waiting for an accessible deposit'
}

function drive(w: World, u: Entity, t: Task) {
  const target = w.entities[t.target ?? '']
  switch (t.kind) {
    case 'rekindle': {
      const f = w.factions.p,
        home = temple(w)
      if (!isGod(u)) return finish(u)
      if (move(u, home, 75, dockRange(u, home))) {
        f.kindling = Math.max(0, divineWork.recovery - f.charge)
        finish(u, 'Rekindled · survey nearby iron and spawn your first dot')
      }
      break
    }
    case 'move':
      if (travel(w, u, { x: t.x!, y: t.y! }, 0)) {
        if (isGod(u)) finish(u)
        else assign(u, { kind: 'hold', manual: true }, 'Holding position')
      }
      break
    case 'survey':
      survey(w, u, target, t)
      break
    case 'mine':
      mine(w, u, target, t)
      break
    case 'assist':
      assist(w, u, target, t)
      break
    case 'unload':
      if (unload(w, u)) finish(u, 'Delivered')
      break
  }
}

export function tickEconomy(w: World) {
  const crew = live(w, 'p').filter((u) => isGod(u) || (u.kind === 'dot' && u.dotType === 'worker'))
  if (w.tick % 5 === 0 && crew.some((u) => !isGod(u) && !u.task)) {
    const all = live(w)
    const deposits = all.filter((e) => e.kind === 'resource' && e.stock >= 1 && !canMine(w, e))
    const sites = all.filter(activeSite)
    for (const u of crew) if (!isGod(u) && !u.task) plan(w, u, sites, deposits)
  }
  for (const u of crew) if (u.task) drive(w, u, u.task)
}
