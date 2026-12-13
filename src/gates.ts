import { bonus } from './growth'
import { pilgrimSpeed } from './faith'
import { dist, move, type Entity, type Faction, type Gate, type Point, type World } from './model'

export function interference(f: Faction, tick: number) {
  const t = f.work?.tide
  return t?.kind === 'Interference' && !t.warded && t.start <= tick && tick < t.end ? 1 : 0
}
export function gateUpkeep(f: Faction, reserve: number, extra = 0) {
  // As with prayer, use fortieths to avoid drifting across a one-mana threshold.
  // Earlier gates have priority if there isn't enough for both.
  let mana = Math.round(f.charge * 40)
  for (const gate of f.gates ?? []) {
    const cost = 2 + (gate === f.gates![0] ? extra * 2 : 0)
    gate.active = gate.enabled && mana >= cost + reserve * 40
    if (gate.active) mana -= cost
  }
  f.charge = mana / 40
}

// Plan over the direct path and at most two one-way gates. Re-evaluate each
// tick so dismissing a gate mid-trip never invalidates a task or its cargo.
function walkingRoute(w: World, u: Point, destination: Point, range = 0) {
  const gates = w.factions.p.gates ?? []
  const remaining = (p: Point) => Math.max(0, dist(p, destination) - range)
  let distance = remaining(u)
  let best: Gate | undefined
  for (const gate of gates) {
    if (!gate.active) continue
    let onward = remaining(gate.exit)
    for (const second of gates) {
      if (second !== gate && second.active)
        onward = Math.min(onward, dist(gate.exit, second.entrance) + remaining(second.exit))
    }
    const via = dist(u, gate.entrance) + onward
    if (via + 0.0001 < distance) {
      best = gate
      distance = via
    }
  }
  return { distance, best }
}

const travelBonus = (d: Entity) =>
  (d.career === 'ranger' ? 1.25 : 1) * bonus(d, 'movement') * pilgrimSpeed(d) * (1 + (d.militaryRanks?.march ?? 0) / 5)
const walkSpeed = 55
const fleetfoot = 1.4

export function walkingSeconds(w: World, u: Entity, destination: Point) {
  const { distance } = walkingRoute(w, u, destination)
  const boosted = Math.max(0, ((u.fleetUntil ?? 0) - w.tick) / 20)
  const speed = walkSpeed * travelBonus(u)
  const fast = Math.min(boosted, distance / (speed * fleetfoot))
  return fast + Math.max(0, distance / speed - fast * fleetfoot)
}

function speedBonus(w: World, d: Entity) {
  return travelBonus(d) * (d.fleetUntil && d.fleetUntil >= w.tick ? fleetfoot : 1)
}

export function travelUnit(w: World, u: Entity, destination: Point, speed = walkSpeed, range = 0) {
  if (u.kind !== 'dot' || u.owner !== 'p') return move(u, destination, speed, range)
  return walk(w, u, destination, speed * speedBonus(w, u), range)
}

function walk(w: World, u: Entity, destination: Point, speed: number, range = 0) {
  if (w.factions.p.gates?.length) {
    const { best } = walkingRoute(w, u, destination, range)
    if (best) {
      if (!move(u, best.entrance, speed)) return false
      u.x = best.exit.x
      u.y = best.exit.y
      return dist(u, destination) <= range + 0.0001
    }
  }
  return move(u, destination, speed, range)
}

// Rally around the member closest to their slot so a reinforcement from
// home joins the others without drawing them back to the station.
export function march(w: World, members: Entity[], slots: Point[], speed = walkSpeed) {
  let lead = 0
  for (let i = 1; i < members.length; i++) {
    if (dist(members[i], slots[i]) + 0.001 < dist(members[lead], slots[lead])) lead = i
  }
  const anchor = members[lead]
  let together = true
  for (const [i, d] of members.entries()) {
    if (i === lead) continue
    const position = {
      x: anchor.x + (slots[i].x - slots[lead].x),
      y: anchor.y + (slots[i].y - slots[lead].y),
    }
    if (!travelUnit(w, d, position, speed)) together = false
  }
  if (!together) return false

  // Take a single route at the slowest member's pace, including gate jumps.
  const { x, y } = anchor
  const pace = speed * Math.min(...members.map((d) => speedBonus(w, d)))
  const arrived = walk(w, anchor, slots[lead], pace)
  for (const d of members) {
    if (d === anchor) continue
    d.x += anchor.x - x
    d.y += anchor.y - y
    d.angle = anchor.angle
  }
  return arrived
}
