import { chooseNext } from './next'
import { consumed, delivered, departed, mark } from './economicHistory'
import { claimIssue, supplyFrontier, type Frontier } from './frontier'
import { dockApproach, dockRange, walkingSeconds } from './gates'
import { bonus, earnAP, workAP } from './growth'
import { driveDistrict } from './campaign'
import { casterStock } from './outpost'
import { dispatch } from './logistics'
import { cargoBonus, dispatchAdvice, recordConstruction, workerRate } from './careers'
import { awaitingCarrier, driveRoute, tickNetwork, updateRefills, usefulDelivery } from './network'
import {
  buildings,
  divineWork,
  miningTech,
  products,
  carries,
  goods,
  schools,
  serviceRadius,
  spawnIron,
  workRates,
} from './data'
import { travelUnit, consecrationRadius } from './divine'
import { birthReserve, population } from './spawning'
import { unavailable, useEnergy } from './energy'
import { science } from './curriculum'
import { buildingsPlural } from './notices'
import { godPriorities } from './focus'
import { activeWorkerAction, completeAssignedSite, demand, miningDemand, planAssignment } from './assignmentPlanner'
import { dist, live, log, move, spawn } from './model'
import type { Entity, Faction, Good, Point, Task, World } from './model'
import {
  cmdProduction,
  feedingPaused,
  remainingInput,
  haulable,
  refreshPledges,
  available,
  isPlant,
  operational,
  storageCapacity,
  contents,
  total,
  room,
  tickProduction,
  recipe,
  outputLimit,
  stored,
} from './production'
import {
  activeSite,
  siteLevel,
  siteCost,
  siteTime,
  siteStock,
  needs,
  ready,
  useful,
  finishUpgrade,
  upgradeName,
  editUpgradeQueue,
  orderUpgrade,
  startQueuedUpgrade,
} from './construction'
export { siteLevel, siteCost, siteTime, siteStock, canUpgrade, upgrades, reserved } from './construction'
export { stored, spendStock } from './production'
export { population }

const seconds = 1 / 20
const temple = (w: World) => w.entities[w.factions.p.temple]
const isGod = (e: Entity) => e.kind === 'god'
const onWorkerDuty = (e: Entity) =>
  e.kind === 'dot' && e.dotType === 'worker' && !e.post && !unavailable(e)
export const availableWorker = (e: Entity) => onWorkerDuty(e) && !e.assignment
const finite = (p: Point) =>
  Number.isFinite(p.x) && Number.isFinite(p.y) && Math.max(Math.abs(p.x), Math.abs(p.y)) < 1e12

export function capacity(w: World, u: Entity) {
  return isGod(u)
    ? divineWork.capacity
    : carries[w.factions.p.levels.logistics ?? 0] + (u.courses?.includes('hauling') ? 2 : 0) + cargoBonus(u) + bonus(u, 'carry')
}

export type PlannedSite = Point & { type: string; r: number; name: string; beacon?: string }

// Orders may have come from an imported view. Draw only recognized, finite sites.
export function plannedSites(orders: { type: string; p: Record<string, unknown> }[]) {
  const sites: PlannedSite[] = []
  for (const { type, p } of orders) {
    if (type !== 'build' || typeof p.type !== 'string' || p.type === 'temple' || !Object.hasOwn(buildings, p.type))
      continue
    if (typeof p.x !== 'number' || typeof p.y !== 'number' || !finite({ x: p.x, y: p.y })) continue
    const { r, name } = buildings[p.type]
    sites.push({ type: p.type, x: p.x, y: p.y, r, name,
      ...(typeof p.beacon === 'string' ? { beacon: p.beacon } : {}) })
  }
  return sites
}

// Only completed halls grant capacity. A placed school consumes its slot immediately.
export function schoolCapacity(w: World, type: string, planned: PlannedSite[] = []) {
  if (type !== 'workerSchool' && type !== 'university') return
  const own = live(w, 'p')
  const used = own.filter((e) => e.kind === 'building' && e.type === type).length +
    planned.filter((site) => site.type === type).length
  const university = type === 'university'
  const count = own.filter((e) => university
    ? e.kind === 'building' && e.type === 'hall' && e.built
    : e.kind === 'dot' && e.dotType === 'worker').length
  const limit = university ? count : Math.floor(count / 2)
  const requirement = university
    ? 'Requires ' + (used + 1) + ' completed Science Hall' + (used ? 's' : '')
    : 'Requires ' + (used + 1) * 2 + ' workers'
  return { used, limit, text: used + '/' + limit + ' schools · ' + requirement + ' for the next school' }
}

export function buildIssue(w: World, type: string, planned: PlannedSite[] = []) {
  if (typeof type !== 'string' || !Object.hasOwn(buildings, type) || type === 'temple')
    return 'Choose a constructible building'
  const tech = buildings[type].tech
  if (tech && !w.factions.p.levels[tech])
    return tech === 'revelation' ? 'Ponder Revelation first' : 'Research ' + science[tech].name + ' first'
  const cap = schoolCapacity(w, type, planned)
  if (cap && cap.used >= cap.limit) return cap.text
  if (type === 'faithSchool' && !w.factions.p.consecration) return 'Cast Revelation to consecrate a site'
  if (type === 'faithSchool' && planned.some((site) => site.type === type)) return 'Faith School already planned'
  return ''
}

export function placement(w: World, type: string, p: Point & Partial<Frontier>, planned: PlannedSite[] = []) {
  const issue = buildIssue(w, type, planned)
  if (issue) return issue
  if (type === 'faithSchool' && dist(w.factions.p.consecration!, p) > consecrationRadius)
    return 'Place on consecrated ground'
  if (!finite(p)) return 'Choose a position'
  if (p.beacon !== undefined || p.fit !== undefined) {
    if (type !== 'storehouse' || !p.beacon || !p.fit) return 'Select a frontier storehouse and beacon'
    const issue = claimIssue(w, p, { beacon: p.beacon, fit: p.fit })
    if (issue) return issue
    if (planned.some(b => b.beacon === p.beacon)) return 'A base is already planned at this beacon'
  } else if (dist(p, temple(w)) > serviceRadius) return 'Build inside the temple service area'
  for (const gate of w.factions.p.gates ?? []) {
    if (Math.min(dist(gate.entrance, p), dist(gate.exit, p)) < buildings[type].r + 10)
      return 'Leave clearance around the gate'
  }
  const overlaps = (e: Point & { r: number }) => dist(p, e) < buildings[type].r + e.r + 9
  const obstacle = live(w).find((e) => !isGod(e) && e.kind !== 'dot' && overlaps(e)) ?? planned.find(overlaps)
  return obstacle ? 'Leave clearance around ' + obstacle.name : ''
}

export function canSurvey(w: World, e: Entity) {
  if (!e || w.entities[e.id] !== e || e.kind !== 'resource' || !e.seen) return 'Find a deposit first'
  return e.surveyed ? 'Already surveyed' : ''
}

export function canMine(w: World, e: Entity) {
  if (!e || w.entities[e.id] !== e || e.kind !== 'resource' || !e.seen) return 'Find a deposit first'
  if (e.type === 'N') return 'Black nanite cannot be mined'
  if (!e.surveyed) return 'Survey with God first'
  if (!Object.hasOwn(products, e.type)) return 'Unknown material'
  const technology = miningTech[e.type as Good]
  return technology && !w.factions.p.levels[technology] ? 'Research ' + science[technology].name : ''
}

export function canRekindle(w: World) {
  const f = w.factions.p
  return (
    f.charge < divineWork.recovery &&
    w.entities[f.god].task?.kind !== 'rekindle' &&
    !live(w, f.id).some((e) => e.kind === 'dot')
  )
}

export function workerTrade(task?: Task): Entity['lastTrade'] {
  if (task?.kind === 'mine') return 'mining'
  if (task?.kind === 'assist') return task.good || task.source ? 'hauling' : 'craft'
  if (task?.kind === 'unload') return 'hauling'
}

function assign(u: Entity, task: Task, status: string) {
  // Retain the worker's duty across idle time and level training.
  if (u.kind === 'dot') u.lastTrade = workerTrade(task) ?? u.lastTrade
  u.task = task
  u.status = status
}

function finish(u: Entity, status = 'Idle') {
  if (u.assignment) delete u.assignment.activeActionId
  delete u.task
  u.status = status
}

export function cmdEconomy(w: World, f: Faction, action: string, p: any): string | undefined {
  const target = w.entities[p.target],
    home = temple(w)
  const special = cmdProduction(w, action, p)
  if (special !== undefined) return special
  if (action === 'build') {
    if (p.first !== undefined && p.first !== 'birth' && p.first !== 'project') return 'Choose a valid priority'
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
    if (schools[p.type]) site.autoAssign = true
    if (p.type === 'faithSchool') delete f.consecration
    if (p.beacon) {
      site.frontier = { beacon: p.beacon, fit: p.fit }
      site.name = p.fit === 'waystation' ? 'Frontier Waystation' : 'Frontier Exchange Depot'
    }
    if (p.type === 'storehouse') {
      const taken = new Set(live(w, f.id).filter((b) => b.type === 'storehouse')
        .map((b) => Number(b.name.match(/\d+$/)?.[0])))
      let index = 1
      while (taken.has(index)) index++
      site.name += ' ' + String(index).padStart(2, '0')
    }
    if (p.first) {
      chooseNext(w, { kind: p.first, target: site.id })
      mark(w, 'Next · ' + (p.first === 'birth' ? 'One birth' : site.name))
    }
    log(w, site.name + ' site marked', site.id, 'info', { subjects: buildingsPlural(site), action: 'marked for construction' })
    return ''
  }
  if (action === 'upgrade' || action === 'queueUpgrade')
    return orderUpgrade(w, target, p.key ?? 'houses', p.tier, action === 'queueUpgrade')
  if (action === 'editUpgradeQueue') return editUpgradeQueue(w, target, p, p.move)
  if (!['rekindle', 'auto', 'hold', 'move', 'survey', 'mine', 'unload', 'assist'].includes(action)) return
  const u = w.entities[p.actor ?? f.god]
  if (
    !u ||
    u.dead ||
    u.owner !== f.id ||
    (u.id !== f.god && !onWorkerDuty(u))
  )
    return 'Choose God or an ordinary worker'
  if (u.assignment) return 'Clear this assignment before giving a direct order'
  if (u.task?.kind === 'rekindle') return 'Returning to temple'
  switch (action) {
    case 'rekindle':
      if (!isGod(u) || !canRekindle(w)) return 'Recovery requires low mana and no dots'
      assign(u, { kind: 'rekindle' }, 'Returning to temple')
      break
    case 'hold':
      assign(u, { kind: 'hold', manual: true }, 'Holding position')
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
      if (u.task?.kind === 'survey' && u.task.target === target.id) {
        u.task.manual = true
        delete u.task.finishUnit
        delete u.task.reason
      } else assign(u, { kind: 'survey', target: target.id, manual: true }, 'Approaching ' + target.name)
      break
    }
    case 'mine': {
      const issue = canMine(w, target)
      if (issue) return issue
      if (isGod(u) && total(u.inv) >= capacity(w, u)) return 'Hold full · deliver your cargo'
      if (u.task?.kind === 'mine' && u.task.target === target.id) {
        u.task.manual = true
        delete u.task.finishUnit
        delete u.task.reason
      } else assign(u, { kind: 'mine', target: target.id, manual: true }, 'Mining ' + target.name)
      break
    }
    case 'assist':
      if (!target || !activeSite(target)) return 'Choose an active construction site'
      assign(u, { kind: 'assist', target: target.id, manual: true }, 'Helping at ' + target.name)
      break
    case 'unload':
      if (!total(u.inv)) return 'No cargo to deliver'
      const destination = p.target ? target : delivery(w, u)
      if (!destination || !contents(u.inv).some((g) => u.inv[g] && room(destination, g)))
        return 'Choose storage or a processor with room for this cargo'
      assign(u, { kind: 'unload', target: destination.id, manual: true }, 'Delivering to ' + destination.name)
      break
  }
  return ''
}

// HUD only. Sum the continuous costs paid this tick, including work begun on arrival.
const drain = new WeakMap<World, number>()
export function godDrain(w: World): number {
  return drain.get(w) ?? 0
}

function payRate(w: World, u: Entity, perSecond: number, starter: boolean) {
  if (!isGod(u)) return true
  if (!pay(w, u, perSecond / 20, starter)) return false
  drain.set(w, godDrain(w) + perSecond)
  return true
}

// Check at the point of payment: a batch can finish mid-trip, and a new
// reservation must also suspend work that was affordable when it began.
function savingForBirth(w: World, god: Entity, cost: number) {
  return !god.task?.manual && birthReserve(w, cost) > 0
}

// Recovery covers the first iron processor and birth, but cannot fund unrelated jobs.
function pay(w: World, u: Entity, amount: number, starter = false) {
  if (!isGod(u)) return true
  const f = w.factions.p
  // Keep mixed payments and the last affordable work tick exact.
  const charge = Math.round(f.charge * 80)
  const reserve = Math.round(f.kindling * 80)
  const cost = Math.round(amount * 80)
  if (savingForBirth(w, u, amount)) {
    u.status = 'Saving mana for auto-spawn'
    return false
  }
  if (charge + (starter ? reserve : 0) < cost) {
    if (u.task) u.task.blockedMana = cost / 80
    u.status = canRekindle(w) ? 'Low mana · rekindle at the temple' : 'Low mana · assign a dot to prayer'
    return false
  }
  const fromCharge = Math.min(charge, cost)
  if (amount === divineWork.transfer) {
    const paidByReserve=cost-fromCharge
    mark(w, 'Transfer'+(paidByReserve?' · '+paidByReserve/80+' kindling':''), -fromCharge/80)
  }
  f.charge = (charge - fromCharge) / 80
  f.kindling = (reserve - (cost - fromCharge)) / 80
  return true
}

function travel(w: World, u: Entity, target: Point, range: number, starter = false) {
  // Each working tick reaches travel, either moving or already docked to do the work.
  // Waiting for stock, holding position and unloading before school are free.
  if (!isGod(u) && u.task) useEnergy(u)
  if (dist(u, target) <= range + 0.0001) return true
  if (!payRate(w, u, divineWork.flightPerSecond, starter)) return false
  return isGod(u) ? move(u, target, divineWork.speed, range) : travelUnit(w, u, target, 55, range)
}

function dock(w: World, u: Entity, b: Entity, starter = false) {
  const { point, range } = dockApproach(w, u, b)
  return travel(w, u, point, range, starter)
}

export function workRate(w: World, u: Entity, course: 'mining' | 'craft', withAdvice = true) {
  if (isGod(u)) return course === 'craft' ? divineWork.constructionRate : divineWork.miningRate
  return workRates[w.factions.p.levels.efficiency ?? 0] * (u.courses?.includes(course) ? 1.25 : 1) * workerRate(w, u, course, withAdvice) *
    (course === 'mining' ? bonus(u, 'mining') : 1)
}

const opening = (w: World, u: Entity) =>
  isGod(u) && w.factions.p.lastSpawn === null && !live(w, 'p').some((e) => e.kind === 'dot')

// Account for ore already deposited in the first plant and completed batches.
function starterOre(w: World, u: Entity, e: Entity) {
  if (e.type !== 'O' || !opening(w, u) || dist(temple(w), e) > serviceRadius) return false
  const sites = live(w, 'p').filter((b) => b.type === 'ironPlant')
  // Temple stock can supply construction, but a god still needs to carry
  // ore to a completed plant. Ore sunk into an unrelated site is not usable.
  const plants = sites.filter((b) => b.built)
  if (!plants.length) {
    const ratio = sites.length ? recipe(sites[0]).ratio : 4
    return (u.inv.O ?? 0) + (temple(w).inv.O ?? 0) < buildings.ironPlant.cost.O! + ratio * spawnIron
  }
  return plants.every((b) =>
    (u.inv.O ?? 0) + (b.inv.O ?? 0) < (spawnIron - (b.inv.Fe ?? 0)) * recipe(b).ratio)
}

// Within each priority choose the closest destination. A processor can receive
// ore directly, avoiding a trip through a warehouse in the opening.
function destinationFor(
  w: World, places: Entity[], u: Entity, g: Good, storageOnly = false, reserved?: (b: Entity, g: Good) => boolean,
) {
  let best: Entity | undefined
  let score = Infinity
  for (const b of places) {
    if (b.frontier || b === u || (storageOnly && !storageCapacity(b)) || !room(b, g) || reserved?.(b, g)) continue
    if (feedingPaused(w, b)) continue
    const priority = isPlant(b) ? 0 : b.dedicated ? 1 : b.type === 'storehouse' ? 2 : 3
    const d = dist(u, b)
    const rank = priority + d / (1 + d)
    if (rank < score) {
      best = b
      score = rank
    }
  }
  return best
}

export function delivery(w: World, u: Entity) {
  const buildings = live(w, 'p').filter(operational)
  for (const g of contents(u.inv)) {
    if (!u.inv[g]) continue
    const b = destinationFor(w, buildings, u, g)
    if (b) return b
  }
}

export function unload(w: World, u: Entity, b = delivery(w, u)): boolean {
  if (!total(u.inv)) return true
  if (!b || !contents(u.inv).some((g) => u.inv[g] && room(b, g))) {
    u.status = 'Waiting for storage space'
    return false
  }
  u.status = 'Delivering to ' + b.name
  const starter = b.type === 'ironPlant' && !!u.inv.O && opening(w, u)
  if (!dock(w, u, b, starter) || !pay(w, u, divineWork.transfer, starter)) return false
  const manifest: string[] = []
  for (const g of contents(u.inv)) {
    const n = Math.min(room(b, g), u.inv[g]!)
    if (!n) continue
    delivered(w,b,g,n)
    b.inv[g] = (b.inv[g] ?? 0) + n
    u.inv[g]! -= n
    if (!u.inv[g]) delete u.inv[g]
    manifest.push(n + ' ' + goods[g])
  }
  if (manifest.length) {
    refreshPledges(w)
    earnAP(u, 'delivery')
  }
  if (!isGod(u) && !u.history.some((item) => item.startsWith('First delivery')))
    u.history.push('First delivery · ' + manifest.join(', ') + ' to ' + b.name)
  return !total(u.inv)
}

function survey(w: World, u: Entity, e: Entity, t: Task) {
  if (!isGod(u) || canSurvey(w, e)) return finish(u)
  const starter = starterOre(w, u, e)
  u.status = 'Approaching ' + e.name
  if (!travel(w, u, e, e.r + 30, starter)) return
  if (!payRate(w, u, divineWork.survey / divineWork.surveySeconds, starter)) return
  t.progress = Math.min(divineWork.surveySeconds, (t.progress ?? 0) + seconds)
  u.status = 'Surveying ' + e.name
  if (t.progress < divineWork.surveySeconds) return
  e.surveyed = true
  log(w, e.name + ' surveyed', e.id, 'discover')
  finish(u, 'Survey complete')
}

function mine(w: World, u: Entity, e: Entity, t: Task) {
  const issue = canMine(w, e)
  if (issue) return finish(u, issue)
  const g = e.type as Good
  const full = total(u.inv) >= capacity(w, u)
  if (isGod(u) && full) return finish(u, 'Hold full · deliver your cargo')
  if (!isGod(u) && (t.returning || full || (!e.stock && total(u.inv)))) {
    if (!t.manual) return finish(u)
    t.returning = true
    if (!unload(w, u)) return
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
  if (!payRate(w, u, divineWork.miningPerUnit * divineWork.miningRate, starter)) return
  workAP(u, 'mine')
  const progress = (t.progress ?? 0) + seconds * workRate(w, u, 'mining')
  if (progress < 1 - 1e-9) {
    t.progress = progress
    return
  }
  t.progress = Math.max(0, progress - 1)
  e.stock--
  departed(w, e, g, 1)
  u.inv[g] = (u.inv[g] ?? 0) + 1
  if (t.finishUnit && !u.assignment && !t.manual) return finish(u)
  if (starter && !starterOre(w, u, e)) return finish(u, 'Build and supply an Iron Processor')
  if (isGod(u) && total(u.inv) >= capacity(w, u)) finish(u, 'Hold full · deliver your cargo')
}

// Assignment transfers are intentionally narrower than ordinary unload and
// assist. Move only the authorized good. Never search for another destination,
// exchange unrelated cargo or start building as a side effect of supplying.
function driveAssignment(w: World, u: Entity, t: Task) {
  const area = u.assignment!
  if (t.kind === 'move' || area.arriving) {
    u.status = 'Going to assignment center'
    if (travel(w, u, area.center, 0)) {
      if (area.arriving) delete area.arriving // edited during a named delivery
      else finish(u, 'At assignment center')
    }
    return
  }
  const a = activeWorkerAction(w, area, t)
  if (!a) return finish(u, 'Assignment target unavailable')
  const b = w.entities[t.target!]
  if (a.kind === 'mine') {
    const g = b.type as Good
    if (miningDemand(w, area, g).amount <= (u.inv[g] ?? 0)) return finish(u, 'Waiting for assigned delivery')
    return mine(w, u, b, t)
  }
  if (a.kind === 'build') {
    if (!ready(b)) return finish(u, 'Waiting for supplies at ' + b.name)
    return assist(w, u, b, t)
  }
  if (t.source) return pickup(w, u, t, b, !!a.site)
  const g = a.good
  if (!u.inv[g]) return finish(u)
  const n = Math.min(demand(b, a), u.inv[g]!)
  if (!n) {
    const status = 'Waiting for space at ' + b.name + ' · cargo retained'
    if (a.kind === 'haul') u.status = status
    else finish(u, status)
    return
  }
  u.status = 'Delivering ' + goods[g] + ' to ' + b.name
  if (!dock(w, u, b)) return
  const useful = a.site || usefulDelivery(w, b, g, a.kind === 'haul' ? w.entities[a.source] : undefined)
  const stock = a.site ? siteStock(b) : b.inv
  delivered(w,b,g,n)
  stock[g] = (stock[g] ?? 0) + n
  u.inv[g]! -= n
  if (!u.inv[g]) delete u.inv[g]
  if (!a.site) refreshPledges(w)
  if (useful) earnAP(u, 'delivery')
  if (a.site && ready(b)) b.status = 'Ready to build · worker level ' + siteLevel(b)
  if (!u.history.some((item) => item.startsWith('First delivery')))
    u.history.push('First delivery · ' + n + ' ' + goods[g] + ' to ' + b.name)
  if (a.kind !== 'haul' || !u.inv[g]) finish(u, 'Delivered ' + goods[g])
}

function drive(w: World, u: Entity, t: Task) {
  if (t.blockedMana !== undefined) delete t.blockedMana
  if (u.assignment) return driveAssignment(w, u, t)
  if (t.district) return driveDistrict(w, u, t, capacity(w, u), dock)
  if (t.route) return driveRoute(w, u, t, capacity(w, u), dock)
  const target = w.entities[t.target ?? '']
  switch (t.kind) {
    case 'rekindle': {
      const f = w.factions.p,
        home = temple(w)
      if (!isGod(u)) return finish(u)
      if (move(u, home, 75, dockRange(u, home))) {
        f.kindling = Math.max(0, divineWork.recovery - f.charge)
        finish(u, 'Rekindled')
      }
      break
    }
    case 'move':
      u.status = 'Moving'
      if (travel(w, u, { x: t.x!, y: t.y! }, 0)) {
        const hold: Task = { kind: 'hold', manual: true }
        if (isGod(u)) hold.resumeAt = w.tick + divineWork.moveHoldSeconds * 20
        assign(u, hold, isGod(u) ? 'Auto in ' + divineWork.moveHoldSeconds + 's' : 'Holding position')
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
      haul(w, u, t, target)
      break
  }
}

export function tickEconomy(w: World) {
  drain.set(w, 0)
  const own = live(w, 'p')
  // Frontier stores are explicitly supplied by routes and local assignments.
  for (const b of own) if (b.frontier) supplyFrontier(w, b)
  const places = own.filter(b => !b.frontier && operational(b))
  tickProduction(w, places)
  updateRefills(w)
  const crew = own.filter((u) => isGod(u) || onWorkerDuty(u))
  const god = w.entities[w.factions.p.god]
  const resumeAt = god.task?.kind === 'hold' ? god.task.resumeAt : undefined
  const resume = resumeAt !== undefined && w.tick >= resumeAt
  if (resume) finish(god)
  else if (resumeAt !== undefined) god.status = 'Auto in ' + Math.ceil((resumeAt - w.tick) / 20) + 's'
  // Mining can finish between regular planning ticks. Only switch after
  // completing the paid unit so fractional work is never thrown away.
  const mined = god.task?.kind === 'mine' && !god.task.manual && god.task.progress === 0
  if (resume || mined || w.tick % 5 === 0) {
    const sites = own.filter(activeSite)
    const gathering = new Set(own.flatMap((d) => d.gathering && !unavailable(d) ? [d.gathering] : []))
    if (!god.task || (!god.task.manual && god.task.kind === 'mine' && !god.task.progress))
      planGod(w, god, crew, places, sites, gathering)
    if (w.tick % 5 === 0 && crew.some((u) => !isGod(u) && (!u.task || u.task.kind === 'mine' || u.task.kind === 'assist'))) {
      // An unfunded automatic pickup must not prevent a worker from
      // taking the load. Cargo already collected stays with God.
      const stalled = god.task?.good && !god.task.manual &&
        (w.factions.p.charge < divineWork.transfer || savingForBirth(w, god, divineWork.transfer))
      const carriers = stalled ? crew.filter((d) => d !== god) : crew
      if (stalled && god.task?.source) finish(god)
      const claims = reservations(w, carriers, gathering)
      for (const u of carriers) {
        if (!u.assignment) continue
        if (u.task?.kind === 'mine') {
          const g = w.entities[u.task.target!].type as Good
          if ((u.inv[g] ?? 0) >= claims.limit(u)) finish(u)
        }
        if (u.task) continue
        const task = planAssignment(w, u, capacity(w, u), claims, canMine)
        if (task) {
          assign(u, task, 'Starting assigned work')
          claims.reserve(u)
        }
      }
      tickNetwork(w, carriers, claims)
      if (carriers.some((u) => !isGod(u) && !u.assignment && !u.task?.manual)) {
        const needed = dispatch(w, own, carriers, places, sites, gathering, claims)
        const deposits = live(w).filter((e) => e.kind === 'resource' && e.stock >= 1 && !canMine(w, e))
        for (const u of carriers) {
          if (isGod(u) || u.assignment || u.task) continue
          plan(w, u, carriers, places, sites, deposits, claims, needed)
          claims.reserve(u)
        }
      }
    }
  }
  dispatchAdvice(w, own, (site) => ({ ...constructionCrew(w, site, false), workLeft: siteTime(site) - site.work }))
  for (const u of crew) if (u.task) drive(w, u, u.task)
}

// Pickup and delivery are separate physical trips. Recheck demand, limits and
// stock at each dock in case another carrier arrived or an order was changed.
function pickup(w: World, u: Entity, t: Task, b: Entity, site: boolean) {
  const source = w.entities[t.source!]
  const g = t.good!
  const free = capacity(w, u) - total(u.inv)
  const exchange = !isGod(u) && !u.assignment && storageCapacity(source) && !source.dedicated && !source.pending
  const stock = t.staging === 'caster' ? casterStock(w, source, g) : u.assignment ? haulable(source, g, site ? b.id : undefined) : available(source, g, false, site ? b.id : undefined)
  const n = Math.min(stock, t.quantity ?? Infinity, exchange ? capacity(w, u) : free, site ? needs(b, g) : room(b, g))
  if (n <= 0) return finish(u)
  u.status = 'Fetching ' + goods[g] + ' from ' + source.name + ' for ' + b.name
  const starter = b.type === 'ironPlant' && g === 'O' && opening(w, u)
  if (!dock(w, u, source, starter) || !pay(w, u, divineWork.transfer, starter)) return
  source.inv[g]! -= n
  departed(w, source, g, n)
  // A full worker at a full general store can exchange its stranded cargo
  // for construction materials in one trip, keeping both inventories bounded.
  let swap = n - free
  for (const held of contents(u.inv)) {
    if (swap <= 0) break
    const count = Math.min(swap, u.inv[held]!)
    u.inv[held]! -= count
    source.inv[held] = (source.inv[held] ?? 0) + count
    delivered(w,source,held,count)
    swap -= count
  }
  u.inv[g] = (u.inv[g] ?? 0) + n
  if (n > free) refreshPledges(w) // exchanged cargo just became available in storage
  if (t.quantity) t.quantity = n
  delete t.source
}

const assistingAt = (u: Entity, b: Entity) =>
  u.task?.kind === 'assist' && u.task.target === b.id && (!u.assignment || !u.task.good) &&
  dist(u, b) <= dockRange(u, b) + 0.0001

function hasBuilder(crew: Entity[], b: Entity) {
  const level = siteLevel(b)
  return crew.some((u) => onWorkerDuty(u) && u.level >= level && assistingAt(u, b))
}

// Quote the current crew only. Deliveries and builders still en route don't affect the estimate.
export function constructionCrew(w: World, b: Entity, withAdvice = true) {
  if (!ready(b)) return { count: 0, divine: false, rate: 0, eta: null }
  const level = siteLevel(b)
  const workers = live(w, 'p').filter((u) => onWorkerDuty(u) && u.level >= level && assistingAt(u, b))
  const f = w.factions.p
  const god = w.entities[f.god]
  const mana = f.charge + (b.type === 'ironPlant' && !b.built && opening(w, god) ? f.kindling : 0)
  const divine =
    (level === 1 || workers.length > 0) && assistingAt(god, b) &&
    mana >= divineWork.constructionPerSecond / 20 && !savingForBirth(w, god, divineWork.constructionPerSecond / 20)
  const rate = workers.reduce((n, u) => n + workRate(w, u, 'craft', withAdvice), divine ? divineWork.constructionRate : 0)
  return { count: workers.length, divine, rate, eta: rate ? Math.ceil((siteTime(b) - b.work) / rate - 1e-9) : null }
}

function assist(w: World, u: Entity, b: Entity, t: Task) {
  if (!b || !activeSite(b)) return finish(u)
  const starter = b.type === 'ironPlant' && !b.built && opening(w, u)
  if (ready(b)) {
    const level = siteLevel(b)
    if (!isGod(u) && u.level < level) return finish(u, 'Needs a level ' + level + ' worker')
    u.status = 'Building ' + b.name
    if (!dock(w, u, b, starter)) return
    if (isGod(u) && level > 1 && !hasBuilder(live(w, 'p'), b)) {
      if (!t.manual) return finish(u)
      u.status = 'Waiting for a level ' + level + ' worker'
      return
    }
    if (!payRate(w, u, divineWork.constructionPerSecond, starter)) return
    b.status = 'Under construction'
    const duration = siteTime(b)
    if (!isGod(u)) u.lastTrade = 'craft'
    workAP(u, 'build')
    recordConstruction(w, u, b)
    b.work += seconds * workRate(w, u, 'craft')
    if (b.work < duration - 1e-9) return
    b.work = duration
    const upgrade = b.upgrade && upgradeName(b, b.upgrade)
    for (const g of contents(siteCost(b))) consumed(w,g,siteCost(b)[g]!)
    completeAssignedSite(w, b)
    if (b.upgrading) {
      for (const advisor of live(w, 'p')) if (advisor.advicePin === b.id) delete advisor.advicePin
      finishUpgrade(b)
    }
    else {
      b.inv = {}
      if (b.frontier) b.fit = b.frontier.fit
      if (b.type === 'house') b.completedAt = w.tick
    }
    b.built = true
    b.status = 'Complete'
    const action = upgrade ? 'completed upgrade' : 'completed construction'
    log(w, b.name + ' ' + action + (upgrade ? ' · ' + upgrade : ''), b.id, 'build', {
      subjects: buildingsPlural(b), action, detail: upgrade,
    })
    if (upgrade) startQueuedUpgrade(w, b)
    finish(u)
    return
  }
  if (t.quantity && t.good && !needs(b, t.good)) return finish(u)
  if (t.quantity && t.source) return pickup(w, u, t, b, true)
  if (useful(u.inv, b)) {
    u.status = 'Supplying ' + b.name
    if (!dock(w, u, b, starter) || !pay(w, u, divineWork.transfer, starter)) return
    const stock = siteStock(b)
    for (const g of contents(siteCost(b))) {
      if (t.quantity && t.good !== g) continue
      const n = Math.min(needs(b, g), u.inv[g] ?? 0, t.quantity ?? Infinity)
      if (!n) continue
      delivered(w,b,g,n)
  stock[g] = (stock[g] ?? 0) + n
      u.inv[g]! -= n
      if (!u.inv[g]) delete u.inv[g]
    }
    earnAP(u, 'delivery')
    if (ready(b)) {
      b.status = 'Ready to build · worker level ' + siteLevel(b)
      delete t.good
      delete t.source
      delete t.quantity
    } else if (!t.manual) finish(u)
    return
  }
  if (t.source) return pickup(w, u, t, b, true)
  if (!t.manual) return finish(u)
  if (total(u.inv) >= capacity(w, u)) {
    unload(w, u)
    return
  }
  const places = live(w, 'p').filter(operational)
  const missing = contents(siteCost(b)).filter((g) => needs(b, g))
  const source = places.find((s) => missing.some((g) => available(s, g, false, b.id)))
  if (!source) {
    u.status = 'Waiting for ' + goods[missing[0]]
    return
  }
  u.status = 'Fetching supplies from ' + source.name
  if (!dock(w, u, source, starter) || !pay(w, u, divineWork.transfer, starter)) return
  for (const g of missing) {
    const n = Math.min(available(source, g, false, b.id), capacity(w, u) - total(u.inv), needs(b, g))
    if (!n) continue
    source.inv[g]! -= n
    departed(w, source, g, n)
    u.inv[g] = (u.inv[g] ?? 0) + n
  }
}

function haul(w: World, u: Entity, t: Task, b: Entity) {
  if (t.source) return pickup(w, u, t, b, false)
  if (!contents(u.inv).some((g) => u.inv[g] && room(b, g)))
    return finish(u, 'Destination full · cargo retained')
  if (t.quantity && t.good) {
    const g = t.good
    const n = Math.min(t.quantity, u.inv[g] ?? 0, room(b, g))
    if (!n) return finish(u, 'Destination changed · cargo retained')
    u.status = 'Delivering ' + n + ' ' + goods[g] + ' to ' + b.name
    if (!dock(w, u, b)) return
    delivered(w,b,g,n)
    b.inv[g] = (b.inv[g] ?? 0) + n
    u.inv[g]! -= n
    if (!u.inv[g]) delete u.inv[g]
    refreshPledges(w)
    earnAP(u, 'delivery')
    if (!u.history.some((s) => s.startsWith('First delivery')))
      u.history.push('First delivery · ' + n + ' ' + goods[g] + ' to ' + b.name)
    return finish(u, 'Delivered')
  }
  if (unload(w, u, b)) finish(u, 'Delivered')
}

// Reconsider automatic mining between loads so a new site can interrupt it.
// Leave manual orders, deliveries and work already in progress alone.
function planGod(w: World, u: Entity, crew: Entity[], places: Entity[], sites: Entity[], gathering: Set<string>) {
  const f = w.factions.p
  const free = capacity(w, u) - total(u.inv)
  const solo = crew.length === 1
  const starter = opening(w, u)
  if (!f.charge && !(starter && f.kindling)) return

  const gather = (g: Good, reason = '') => {
    if (!free || !products[g]) return false
    const tech = miningTech[g]
    if (tech && !f.levels[tech]) return false
    const deposits = live(w).filter(
      (e) => e.kind === 'resource' && e.type === g && e.seen && e.stock >= 1 && dist(e, temple(w)) <= serviceRadius,
    )
    deposits.sort((a, b) => Number(b.surveyed) - Number(a.surveyed) || dist(u, a) - dist(u, b))
    const e = deposits[0]
    if (!e) return false
    if (u.task?.target !== e.id)
      assign(u, { kind: e.surveyed ? 'mine' : 'survey', target: e.id, reason }, 'Approaching ' + e.name)
    else u.task.reason = reason
    return true
  }

  const plants = places.filter(isPlant)
  const { dots, beds } = population(w)
  const needBirth = solo && f.autoSpawn && dots < beds
  const { claimed, booked } = reservations(w, crew, gathering)
  const sourceFor = (g: Good, owner?: string) => places.find((s) => available(s, g, false, owner) && !booked(s, g))
  // The initial production run supplies two workers in case the first
  // goes straight to prayer. Rekindled mana may only cover the first.
  const openingSupplied = starter && needBirth && plants.some((b) => {
    if (b.type !== 'ironPlant') return false
    const readyIron = (u.inv.Fe ?? 0) + stored(w, 'Fe')
    return readyIron + (b.inv.O ?? 0) / recipe(b).ratio >= spawnIron * (f.kindling ? 1 : 2)
  })

  for (const goal of godPriorities(w, sites, plants, starter, needBirth)) {
    const { building: b, reason } = goal
    if (!goal.feed) {
      if (ready(b)) {
        if (siteLevel(b) === 1 || hasBuilder(crew, b))
          return assign(u, { kind: 'assist', target: b.id, reason }, 'Building ' + b.name)
        continue
      }
      // Use cargo and stock before mining. Leave iron for a replacement
      // worker if the only available worker has taken a permanent post.
      for (const g of contents(siteCost(b))) {
        const need = needs(b, g)
        if (!need || claimed(b, g) || (needBirth && g === 'Fe')) continue
        const held = u.inv[g] ?? 0
        const source = sourceFor(g, b.id)
        if (held && (held >= need || !free || source || !products[g]))
          return assign(u, { kind: 'assist', target: b.id, good: g, reason }, 'Supplying ' + b.name)
        if (free && source)
          return assign(u, { kind: 'assist', target: b.id, source: source.id, good: g, reason }, 'Fetching ' + goods[g])
        if (gather(g, reason)) return
      }
      continue
    }

    if (feedingPaused(w, b)) continue
    const { input, output, quantity } = recipe(b)
    const ratio = remainingInput(b)
    const space = room(b, input)
    if (openingSupplied || !space || (b.inv[output] ?? 0) + quantity > outputLimit || claimed(b, input)) continue
    const held = u.inv[input] ?? 0
    const load = ratio * spawnIron
    if (held && (!free || held >= Math.min(space, load) || !u.task))
      return assign(u, { kind: 'unload', target: b.id, good: input, reason }, 'Delivering to ' + b.name)
    // Keep processors running even without an urgent order. A batch on
    // hand or already on its way leaves God free for the next job.
    const incoming = crew.reduce((sum, d) => {
      if (isGod(d)) return sum
      if (d.task?.kind === 'mine' && w.entities[d.task.target!]?.type === input)
        return sum + capacity(w, d)
      return d.task ? sum : sum + (d.inv[input] ?? 0)
    }, 0)
    if ((b.inv[input] ?? 0) + incoming >= (solo ? load : ratio)) continue
    const source = sourceFor(input)
    if (free && source)
      return assign(u, { kind: 'unload', target: b.id, source: source.id, good: input, reason }, 'Fetching ' + goods[input])
    if (gather(input, reason)) return
  }
  // Pre-blueprint saves may still need ore while the player places a site.
  if (starter && !plants.some((b) => b.type === 'ironPlant') && !sites.some((b) => b.type === 'ironPlant')) {
    const ore = (u.inv.O ?? 0) + (temple(w).inv.O ?? 0)
    if (ore < buildings.ironPlant.cost.O! + 4 * spawnIron && gather('O')) return
  }
  if (u.task) finish(u)
  if (total(u.inv)) {
    for (const good of contents(u.inv)) {
      if (!u.inv[good]) continue
      const b = destinationFor(w, places.filter((p) => !claimed(p, good)), u, good)
      if (b) return assign(u, { kind: 'unload', target: b.id, good }, 'Delivering to ' + b.name)
    }
    return
  }
  // Auto-spawn draws directly from plant output. Leave its ingots in
  // place rather than paying two transfer fees just to move them home.
  moveToStorage(w, u, places, (b, g) =>
    (needBirth && isPlant(b) && g === 'Fe' && (b.inv.Fe ?? 0) <= spawnIron) || booked(b, g))
}

function moveToStorage(w: World, u: Entity, places: Entity[], booked: (source: Entity, good: Good) => boolean) {
  // A pending dedication accepts only its chosen item. Other goods remain
  // in place until workers can move them into compatible storage.
  for (const from of places) {
    if (!from.pending && !isPlant(from)) continue
    for (const g of contents(from.inv)) {
      if (!available(from, g) || from.pending === g || booked(from, g)) continue
      if (isPlant(from) && awaitingCarrier(w, from, g)) continue
      const to = destinationFor(w, places, from, g, true)
      if (to) {
        assign(u, { kind: 'unload', target: to.id, source: from.id, good: g }, 'Fetching ' + goods[g])
        return true
      }
    }
  }
}

// Rebuild once per planning pass, then index each new task as it is chosen.
// A linked miner needs a destination before starting a load: otherwise two
// miners can take the last input slot and leave no carrier free for output.
function reservations(w: World, crew: Entity[], gathering: Set<string>) {
  const incoming = new Set<string>(), outgoing = new Set<string>()
  const assigned = new Map<string, Entity>(), limits = new Map<Entity, number>()
  const reserved = (b: Entity, g: Good) => assigned.size > 0 && assigned.has(b.id + ':' + g)
  const claimed = (b: Entity, g: Good, actor?: Entity) => {
    const key = b.id + ':' + g
    return incoming.has(key) || (assigned.has(key) && assigned.get(key) !== actor)
  }
  const booked = (b: Entity, g: Good) =>
    ((g === 'Purple' || g === 'Lime') && gathering.has(b.id)) || outgoing.has(b.id + ':' + g)
  function project(d: Entity, g: Good) {
    const { amount, target } = miningDemand(w, d.assignment!, g, { claimed, booked })
    if (target) assigned.set(target.id + ':' + g, d)
    return amount
  }
  function reserve(d: Entity) {
    const t = d.task
    if (!t?.target) return
    if (t.kind === 'mine' && d.assignment) {
      limits.set(d, project(d, w.entities[t.target].type as Good))
      return
    }
    if (t.source && t.good) outgoing.add(t.source + ':' + t.good)
    if (t.good) {
      const key = t.target + ':' + t.good
      incoming.add(key)
      if (d.assignment) assigned.set(key, d)
    }
    if (!d.assignment) for (const g of contents(d.inv)) if (d.inv[g]) incoming.add(t.target + ':' + g)
  }
  // Cargo already on its way has priority over projected mining demand.
  for (const d of crew) if (!d.assignment || d.task?.kind !== 'mine') reserve(d)
  // Between finishing a load and dispatching it the worker has no task.
  for (const d of crew) if (d.assignment && !d.task)
    for (const g of contents(d.inv)) if (d.inv[g]) project(d, g)
  for (const d of crew) if (d.assignment && d.task?.kind === 'mine') reserve(d)
  // A mining assignment can reserve a future load before the dot has cargo.
  // Delivery tasks themselves already appear in the shipment ledger.
  const projected = (b: Entity, g: Good) => {
    const d = assigned.get(b.id + ':' + g)
    if (!d || d.task?.good) return 0
    return d.task?.kind === 'mine'
      ? Math.min(limits.get(d) ?? 0, capacity(w, d) - total(d.inv) + (d.inv[g] ?? 0))
      : d.inv[g] ?? 0
  }
  return { claimed, booked, reserved, projected, reserve, limit: (d: Entity) => limits.get(d) ?? Infinity }
}

function plan(
  w: World, u: Entity, crew: Entity[], places: Entity[], sites: Entity[], deposits: Entity[],
  { claimed, booked, reserved }: ReturnType<typeof reservations>, needed: Set<Good>,
) {
  const mineCount = (g: Good) =>
    crew.reduce(
      (sum, d) =>
        sum +
        (!isGod(d) && d.task?.kind === 'mine' && w.entities[d.task.target!]?.type === g ? capacity(w, d) : 0),
      0,
    )
  const free = capacity(w, u) - total(u.inv)
  const sourceFor = (g: Good) =>
    places.find(
      (b) =>
        available(b, g) && !booked(b, g) && !awaitingCarrier(w, b, g) && (free > 0 || (storageCapacity(b) && !b.dedicated && !b.pending)),
    )
  const haulFrom = (source: Entity, target: Entity, g: Good) =>
    assign(
      u,
      { kind: 'unload', target: target.id, source: source.id, good: g },
      'Fetching ' + goods[g],
    )
  const build = sites.find((b) => ready(b) && u.level >= siteLevel(b))
  if (build) return assign(u, { kind: 'assist', target: build.id }, 'Building ' + build.name)
  if (total(u.inv)) {
    for (const g of contents(u.inv)) {
      if (!u.inv[g]) continue
      const b = destinationFor(w, places, u, g, false, reserved)
      if (b) return assign(u, { kind: 'unload', target: b.id, good: g }, 'Delivering to ' + b.name)
    }
  }
  const plants = places.filter(b => isPlant(b) && !feedingPaused(w, b))
  for (const b of plants) {
    const { input, output, quantity } = recipe(b)
    if ((b.inv[input] ?? 0) < remainingInput(b) || !room(b, input) || claimed(b, input) || (b.inv[output] ?? 0) + quantity > outputLimit) continue
    const from = sourceFor(input)
    if (from) return haulFrom(from, b, input)
  }
  if (total(u.inv)) {
    u.status = 'Waiting for storage space'
    return
  }
  if (moveToStorage(w, u, places, booked)) return

  let best: Entity | undefined
  let score = Infinity
  for (const e of deposits) {
    const g = e.type as Good
    const product = products[g]!
    const mining = mineCount(g)
    const stores = places.reduce((sum, b) => sum + available(b, g), 0)
    const demand = sites.reduce((sum, b) => sum + needs(b, g), 0)
    const intake = plants.reduce((sum, b) => sum + ((b.inv[product] ?? 0) < outputLimit ? room(b, g) : 0), 0)
    // Leave free carrying and storage space to recover from a full stockpile.
    const stocking = places.some((b) =>
      b.dedicated === g
        ? room(b, g) >= mining + capacity(w, u)
        : storageCapacity(b) && room(b, g) >= capacity(w, u) && stores + mining < 8,
    )
    if (demand + intake <= mining + stores && !stocking) continue
    let priority = 3
    if (demand > mining + stores || (needed.has(g) && intake > mining + stores)) priority = 0
    else if (intake > mining + stores) priority = sites.some((b) => needs(b, product)) ? 1 : 2
    const d = walkingSeconds(w, u, e)
    const value = priority + d / (1 + d)
    if (value < score) {
      best = e
      score = value
    }
  }
  if (best) assign(u, { kind: 'mine', target: best.id }, 'Mining ' + best.name)
  else u.status = deposits.length ? 'Waiting for work' : 'Waiting for an accessible deposit'
}
