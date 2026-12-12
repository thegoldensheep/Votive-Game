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
export function travelUnit(w: World, u: Entity, destination: Point, speed = 55, range = 0) {
  if (u.kind !== 'dot' || u.owner !== 'p') return move(u, destination, speed, range)
  if (u.fleetUntil && u.fleetUntil >= w.tick) speed *= 1.4
  const gates = w.factions.p.gates
  if (gates?.length) {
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
    if (best) {
      if (!move(u, best.entrance, speed)) return false
      u.x = best.exit.x
      u.y = best.exit.y
      return remaining(u) <= 0.0001
    }
  }
  return move(u, destination, speed, range)
}
