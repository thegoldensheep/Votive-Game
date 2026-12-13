import { bonus } from './growth'
import { pilgrimSpeed } from './faith'
import { speeds } from './data'
import { effectiveTide } from './tides'
import { dist, move, type Entity, type Faction, type Gate, type Point, type World } from './model'

export function interference(f: Faction, tick: number) {
  return effectiveTide(f, tick)?.kind === 'Interference' ? 1 : 0
}
export function gateUpkeep(f: Faction, reserve: number, extra = 0) {
  // As with prayer, use eightieths to avoid drifting across a one-mana threshold.
  // Earlier gates have priority if there isn't enough for both.
  let mana = Math.round(f.charge * 80)
  for (const gate of f.gates ?? []) {
    const cost = 4 + (gate === f.gates![0] ? extra * 4 : 0)
    gate.active = gate.enabled && mana >= cost + reserve * 80
    if (gate.active) mana -= cost
  }
  f.charge = mana / 80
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

const travelBonus = (w: World, d: Entity) =>
  (d.kind === 'dot' && d.owner === 'p' && d.dotType === 'worker' ? speeds[w.factions.p.levels.movement ?? 0] : 1) *
  (d.career === 'ranger' ? 1.25 : 1) * bonus(d, 'movement') * pilgrimSpeed(d) * (1 + (d.militaryRanks?.march ?? 0) / 5)
const walkSpeed = 55
const fleetfoot = 1.4

function legSeconds(w: World, u: Entity, distance: number, base: number, start: number) {
  const boosted = Math.max(0, ((u.fleetUntil ?? 0) - start) / 20)
  const speed = base * travelBonus(w, u)
  const fast = Math.min(boosted, distance / (speed * fleetfoot))
  return fast + Math.max(0, distance / speed - fast * fleetfoot)
}

export function walkingSeconds(w: World, u: Entity, destination: Point, base = walkSpeed, range = 0, start = w.tick) {
  const { distance } = walkingRoute(w, u, destination, range)
  return legSeconds(w, u, distance, base, start)
}

export const dockRange = (u: Entity, b: Entity) => u.r + b.r + 1
// Spread workers around the near side of a site instead of stacking an entire
// crew on a single pixel. The same dot keeps its berth across saves and trips.
export function dockApproach(w: World, u: Entity, b: Entity) {
  const range = dockRange(u, b)
  const home = w.entities[w.factions.p.temple]
  if (u.kind === 'god' || b === home || dist(u, b) <= range + 0.0001) return { point: b, range }
  const offset = Math.sin(Number(u.id.slice(1)) * 2.4 || 0)
  const angle = Math.atan2(home.y - b.y, home.x - b.x) + offset
  return { point: { x: b.x + range * Math.cos(angle), y: b.y + range * Math.sin(angle) }, range: 0 }
}

// A jump uses the rest of its tick, even from directly atop the entrance.
// Carry the actual contact point forward when estimating a second leg.
export function walkingArrival(w: World, d: Entity, to: Point & { r?: number }, base = walkSpeed, elapsed = 0, range = (to.r ?? 0) + d.r) {
  let from: Point = d
  let ticks = 0
  const duration = (distance: number) =>
    Math.ceil(legSeconds(w, d, distance, base, w.tick + elapsed + ticks) * 20 - 1e-9)
  for (let hop = 0; hop < 2 && w.factions.p.gates?.length; hop++) {
    const { best } = walkingRoute(w, from, to, range)
    if (!best) break
    ticks += Math.max(1, duration(dist(from, best.entrance)))
    from = best.exit
  }
  const distance = dist(from, to)
  if (distance <= range + 0.0001) return { ticks, x: from.x, y: from.y }
  return {
    ticks: ticks + duration(distance - range),
    x: to.x + (from.x - to.x) * range / distance,
    y: to.y + (from.y - to.y) * range / distance,
  }
}

function speedBonus(w: World, d: Entity) {
  return travelBonus(w, d) * (d.fleetUntil && d.fleetUntil >= w.tick ? fleetfoot : 1)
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
