import { activeSite, needs, ready, siteLevel } from './construction'
import { goods } from './data'
import { walkingSeconds } from './gates'
import { dist, live, type AssignmentAction, type DotAssignment, type Entity, type Good, type Task, type World } from './model'
import { haulable, contents, isPlant, operational, outputLimit, recipe, room, total } from './production'

type WorkerAction = Extract<AssignmentAction, { kind: 'mine' | 'deliver' | 'haul' | 'build' }>
type Delivery = Extract<WorkerAction, { kind: 'deliver' | 'haul' }>
type Reservations = {
  claimed: (b: Entity, g: Good, actor?: Entity) => boolean
  booked: (b: Entity, g: Good) => boolean
}

export function matchesWorkerTask(a: AssignmentAction, t: Task) {
  if (t.manual || t.returning || a.completed || a.missing) return false
  switch (a.kind) {
    case 'mine': return t.kind === 'mine' && t.target === a.resource && !t.good && !t.source
    case 'build': return t.kind === 'assist' && t.target === a.target && !t.good && !t.source
    case 'haul':
    case 'deliver':
      return t.kind === (a.site ? 'assist' : 'unload') && t.target === a.target && a.good === t.good &&
        (!t.source || (a.kind === 'haul' && a.source === t.source))
    default: return false
  }
}

function sameSite(b: Entity, a: AssignmentAction) {
  return (a.kind === 'build' || ((a.kind === 'deliver' || a.kind === 'haul') && a.site)) &&
    a.target === b.id && a.upgrade === b.upgrade &&
    (!a.upgrade || a.tier === (b.improvements?.[a.upgrade] ?? 0) + 1)
}

// Close the exact project before a queued upgrade can reuse the same building.
export function completeAssignedSite(w: World, b: Entity) {
  for (const d of live(w, 'p')) {
    const area = d.assignment
    if (!area) continue
    for (const a of area.actions) {
      if (a.completed || !sameSite(b, a)) continue
      a.completed = true
      if (area.activeActionId !== a.id) continue
      delete area.activeActionId
      delete area.arriving
      delete d.task
      if (d.rest === undefined) d.status = 'Site complete · ' + b.name
    }
  }
}

function local(area: DotAssignment, e?: Entity) {
  return !!e && !e.dead && dist(area.center, e) <= area.radius
}

// Recheck both endpoints while traveling. A changed recipe or full destination
// can block a trip temporarily without changing which action owns its cargo.
function valid(w: World, area: DotAssignment, a: AssignmentAction): a is WorkerAction {
  if (a.completed || a.missing) return false
  if (a.kind === 'mine') return local(area, w.entities[a.resource])
  if (a.kind !== 'build' && a.kind !== 'deliver' && a.kind !== 'haul') return false
  if (a.kind === 'haul') {
    const source = w.entities[a.source]
    if (!local(area, source) || !operational(source)) return false
  }
  const b = w.entities[a.target]
  if (!local(area, b)) return false
  return a.kind === 'build' || a.site ? !!activeSite(b) && !!sameSite(b, a) : operational(b)
}

export function activeWorkerAction(w: World, area: DotAssignment, t: Task) {
  const a = area.actions.find((a) => a.id === area.activeActionId)
  if (a && matchesWorkerTask(a, t) && valid(w, area, a)) return a
}

export const demand = (b: Entity, a: Delivery) => a.site ? needs(b, a.good) : room(b, a.good)
const backedUp = (b: Entity) => isPlant(b) && (b.inv[recipe(b).output] ?? 0) >= outputLimit
const starving = (b: Entity, g: Good) =>
  isPlant(b) && recipe(b).input === g && (b.inv[g] ?? 0) < recipe(b).ratio

// A mine-only instruction may fill the pack. A linked mine should wait for
// real demand, leaving room to clear the plant's output when it backs up.
export function miningDemand(w: World, area: DotAssignment, g: Good, claims?: Reservations) {
  let linked = false, amount = 0, urgent = false
  let target: Entity | undefined
  for (const a of area.actions) {
    if (a.kind !== 'deliver' || a.good !== g) continue
    linked = true
    if (!valid(w, area, a)) continue
    const b = w.entities[a.target]
    if (claims?.claimed(b, g) || (!a.site && backedUp(b))) continue
    const n = demand(b, a)
    const priority = !!a.site || starving(b, g)
    if (!n || (urgent && !priority) || (priority === urgent && n <= amount)) continue
    amount = n
    target = b
    urgent = priority
  }
  return { amount: linked ? amount : Infinity, urgent, target }
}

// Choose at job boundaries rather than interrupting journeys or fractional
// work every planning tick. Reservations are the same live tasks used by God
// and unassigned workers. No independent claims need saving or releasing.
export function planAssignment(
  w: World, d: Entity, capacity: number, claims: Reservations, canMine: (w: World, e: Entity) => string,
) {
  const area = d.assignment!
  const free = capacity - total(d.inv)
  const lastRun = area.lastRun ??= area.actions.map(() => w.tick)
  let best: { index: number; task: Task; score: number; carried: boolean } | undefined
  let waiting = ''
  function offer(index: number, task: Task, priority: number, travel: number, carried = false) {
    // Age one priority step every 30 game seconds. Carried cargo retains
    // absolute priority; among equivalent actions prefer the shorter trip.
    const age = (w.tick - lastRun[index]) / 600
    const score = priority - age + travel / (1 + travel)
    if (!best || (carried !== best.carried ? carried : score < best.score))
      best = { index, task, score, carried }
  }

  area.actions.forEach((a, index) => {
    if (!valid(w, area, a)) return
    if (a.kind === 'mine') {
      const deposit = w.entities[a.resource]
      if (!free || canMine(w, deposit)) return
      const g = deposit.type as Good
      const { amount, urgent } = miningDemand(w, area, g, claims)
      if (deposit.stock < 1 || amount <= (d.inv[g] ?? 0)) {
        waiting ||= deposit.stock < 1 ? 'Waiting for replenishment' : 'Waiting for ' + goods[g] + ' demand'
        return
      }
      offer(index, { kind: 'mine', target: a.resource }, urgent ? 4 : 5, walkingSeconds(w, d, deposit))
      return
    }
    const b = w.entities[a.target]
    const travel = walkingSeconds(w, d, b)
    if (a.kind === 'build') {
      if (ready(b) && d.level >= siteLevel(b)) offer(index, { kind: 'assist', target: b.id }, 2, travel)
      else waiting ||= 'Waiting for supplies at ' + b.name
      return
    }
    const g = a.good
    const task: Task = { kind: a.site ? 'assist' : 'unload', target: b.id, good: g }
    if (!demand(b, a) || claims.claimed(b, g, d)) {
      waiting ||= 'Waiting for space at ' + b.name
      return
    }
    const priority = a.site ? 2 : starving(b, g) ? 1 : 5
    if (a.kind === 'deliver') {
      if (d.inv[g]) offer(index, task, priority, travel, true)
      else waiting ||= 'Waiting for ' + goods[g] + ' to deliver to ' + b.name
      return
    }
    // A named haul cannot relabel preexisting cargo as a pickup from its
    // source. The same task owns both legs until the chosen delivery succeeds.
    const source = w.entities[a.source]
    if (!free || d.inv[g] || (!a.site && backedUp(b))) return
    if (!haulable(source, g, a.site ? b.id : undefined) || claims.booked(source, g)) {
      waiting ||= 'Waiting for ' + goods[g] + ' from ' + source.name
      return
    }
    const clearing = isPlant(source) && recipe(source).output === g
    const rank = clearing && backedUp(source) ? 0 : clearing ? Math.min(priority, 3) : priority
    task.source = source.id
    const pickup = walkingSeconds(w, d, source)
    offer(index, task, rank, pickup +
      walkingSeconds(w, { ...d, x: source.x, y: source.y }, b, 55, 0, w.tick + pickup * 20))
  })
  if (best) {
    area.activeActionId = area.actions[best.index].id
    lastRun[best.index] = w.tick
    return best.task
  }
  const held = contents(d.inv).find((g) => d.inv[g])
  const missing = area.actions.find((a) => a.missing)
  d.status = missing ? 'Assignment needs a replacement for ' + missing.missing
    : held ? 'Holding ' + goods[held] + ' · waiting for assigned delivery'
    : waiting || (area.actions.every((a) => a.completed) ? 'Assignment complete' : 'Waiting for assigned work')
}
