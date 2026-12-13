import { unavailable, useEnergy } from './energy'
import { march } from './gates'
import { stationOf } from './military'
import { live, type Entity, type Point, type World } from './model'
import { cancelRefill } from './outpost'

// The station is the lasting command target. A student with a reserved seat
// belongs to the school until they actually return to station duty.
export function unitStation(w: World, e?: Entity): Entity | undefined {
  if (!e || e.dead || e.owner !== 'p') return
  const b = e.kind === 'dot' && e.post ? w.entities[e.post] : e
  if (b?.kind !== 'building' || b.type !== 'station' || !b.built || b.dead || b.owner !== 'p') return
  if (e === b || e.dotType === 'military' || stationOf(w, e) === b) return b
}

export function unitRoster(w: World, station: Entity) {
  return live(w, 'p').filter((d) =>
    d.post === station.id && unitStation(w, d) === station && !unavailable(d) &&
    !d.returningHome && (d.hp ?? 100) > 0,
  ).sort((a, b) => a.seat! - b.seat!)
}

export function unitCounts(members: Entity[]) {
  const soldiers = members.filter((d) => d.dotType === 'military').length
  const faith = members.length - soldiers
  return { soldiers, faith, label: soldiers + (soldiers === 1 ? ' soldier' : ' soldiers') + ' · ' + faith + ' Faith' }
}

export function unitIssue(w: World, station: Entity, members = unitRoster(w, station)) {
  if (w.factions.p.age < 2 || unitStation(w, station) !== station) return 'Choose a completed military station'
  if (members.some((d) => d.inBattle)) return 'Already on an expedition'
  if (!members.some((d) => d.dotType === 'military')) return 'Needs an available soldier'
  return ''
}

export function unitStatus(w: World, station: Entity, members = unitRoster(w, station)) {
  const issue = unitIssue(w, station, members)
  if (issue) return issue
  switch (station.unitOrder?.kind) {
    case 'move': return members.every((d) => d.status === 'Holding position') ? 'Holding position' : 'Moving'
    case 'recall': return 'Returning to station'
    case 'patrol': return 'Patrolling'
    default: return members.some((d) => d.patrol) ? 'Patrolling' : 'On duty'
  }
}

export function mobilize(d: Entity) {
  cancelRefill(d)
  if (d.assignment) delete d.assignment.activeActionId
  d.seated = false
}

export function cmdUnit(w: World, action: string, p: Record<string, any>) {
  if (action !== 'move' && action !== 'patrol' && action !== 'recall') return
  const station = unitStation(w, w.entities[p.actor])
  if (!station) return action === 'move' ? undefined : 'Choose a military station'
  const members = unitRoster(w, station)
  if (action === 'recall') {
    if (!station.unitOrder) {
      // Old saves may have a separate patrol alongside an active battle.
      if (!live(w, 'p').some((d) => d.post === station.id && d.patrol)) return 'Unit is already at its station'
      standDown(w, station)
      return ''
    }
    station.unitOrder = { kind: 'recall', x: station.x, y: station.y }
  } else {
    const issue = unitIssue(w, station, members)
    if (issue) return issue
    if (action === 'patrol' && !w.factions.p.levels.patrol) return 'Research patrols first'
    // Leave room for formation offsets within the save coordinate limits.
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || Math.max(Math.abs(p.x), Math.abs(p.y)) >= 1e12 - 100)
      return 'Choose a destination'
    standDown(w, station)
    station.unitOrder = { kind: action, x: p.x, y: p.y }
  }
  for (const d of members) {
    mobilize(d)
    d.deployed = true
    d.status = action === 'patrol' ? 'Patrolling' : action === 'recall' ? 'Returning to station' : 'Moving'
  }
  return ''
}

// Up to two ranks of four soldiers, followed by the Faith wing.
function positions(members: Entity[], destination: Point) {
  const { soldiers, faith } = unitCounts(members)
  const ranks = Math.ceil(soldiers / 4)
  const last = faith ? ranks : ranks - 1
  return members.map((d, i) => {
    const row = d.dotType === 'faith' ? ranks : Math.floor(i / 4)
    const first = row === ranks ? soldiers : row * 4
    const count = row === ranks ? members.length - soldiers : Math.min(4, soldiers - first)
    return {
      x: destination.x + (i - first - (count - 1) / 2) * 12,
      y: destination.y + (row - last / 2) * 12,
    }
  })
}

export function tickUnit(w: World, station: Entity) {
  const order = station.unitOrder!
  const members = unitRoster(w, station)
  const recall = order.kind === 'recall'
  if (!recall && !members.some((d) => d.dotType === 'military')) return
  for (const d of members) {
    if (!d.deployed) {
      mobilize(d)
      d.deployed = true
    }
  }
  const slots = positions(members, order.returning ? station : order)
  const arrived = !members.length || march(w, members, slots)
  for (const d of members) {
    if (!arrived || order.kind === 'patrol') useEnergy(d)
    d.status = recall ? 'Returning to station' : order.kind === 'patrol' ? 'Patrolling' :
      arrived ? 'Holding position' : 'Moving'
  }
  if (!arrived) return
  if (order.kind === 'patrol') order.returning = !order.returning
  if (recall) standDown(w, station)
}

export function standDown(w: World, station: Entity) {
  delete station.unitOrder
  for (const d of live(w, 'p')) {
    if (d.post !== station.id) continue
    delete d.deployed
    if (d.patrol) {
      delete d.patrol
      delete d.patrolReturn
      if (!unavailable(d)) d.status = 'Returning to station'
    }
  }
}
