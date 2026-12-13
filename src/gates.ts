import { pilgrimSpeed } from './faith'
import { dist, move, type Entity, type Faction, type Gate, type Point, type World } from './model'

export function gateUpkeep(f: Faction) {
  // As with prayer, use fortieths to avoid drifting across a one-mana threshold.
  // Earlier gates have priority if there isn't enough for both.
  let mana = Math.round(f.charge * 40)
  for (const gate of f.gates ?? []) {
    gate.active = gate.enabled && mana >= 2
    if (gate.active) mana -= 2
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

const travelBonus = (d: Entity) => pilgrimSpeed(d) * (1 + (d.militaryRanks?.march ?? 0) / 5)
const walkSpeed = 55
const fleetfoot = 1.4

export function walkingSeconds(w: World, u: Entity, destination: Point) {
  const { distance } = walkingRoute(w, u, destination)
  const boosted = Math.max(0, ((u.fleetUntil ?? 0) - w.tick) / 20)
  const speed = walkSpeed * travelBonus(u)
  const fast = Math.min(boosted, distance / (speed * fleetfoot))
  return fast + Math.max(0, distance / speed - fast * fleetfoot)
}

export function travelUnit(w: World, u: Entity, destination: Point, speed = walkSpeed, range = 0) {
  if (u.kind !== 'dot' || u.owner !== 'p') return move(u, destination, speed, range)
  speed *= travelBonus(u)
  if (u.fleetUntil && u.fleetUntil >= w.tick) speed *= fleetfoot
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
