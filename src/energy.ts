import { supplied } from './frontier'
import { buildings } from './data'
import { travelUnit } from './gates'
import { bonus, cycleDue, spendAP } from './growth'
import { maxHealth } from './military'
import { dist, live, type Entity, type Point, type World } from './model'

export const conversionTicks = 15 * 20
export const energySeconds = [300, 450, 600]
export const sleepSeconds = [60, 45, 30]
function blessing(d: Entity, w: World | undefined, id: string) {
  return d.dotType === 'faith' ? w?.factions.p.levels[id] ?? 0 : 0
}
export const maxEnergy = (d: Entity, w?: World) => Math.round(
  (d.restPath === 'endurance' ? 900 : energySeconds[d.energyRank ?? 0]) * 20 * bonus(d, 'energy') *
  (1 + 0.05 * blessing(d, w, 'faithEnergy')))
// Allocate coverage at rest start. Residents already sleeping finish the time
// they were quoted, even if their home changes or a service goes offline.
export const restRange = 150
export const restSlots = 12
export const isRestStop = (w: World, b: Entity) => b.built && b.fit === 'waystation' && supplied(w, b)

export function restCoverage(w: World) {
  const own = live(w, 'p')
  const dots = own.filter(d => d.kind === 'dot').sort((a, b) => a.born - b.born)
  const covered = new Set(dots.slice(0, buildings.temple.beds).map(d => d.id))
  const facilities = own.filter(b => (b.built && b.fit === 'retreat') || isRestStop(w, b))
  const pairs = facilities.flatMap(b => dots.filter(d => !d.infinite && !covered.has(d.id))
    .map(d => ({ b, d, distance: dist(b, w.entities[d.home]) })).filter(p => p.distance <= restRange))
  pairs.sort((a, b) => a.distance - b.distance || a.d.id.localeCompare(b.d.id) || a.b.id.localeCompare(b.b.id))
  const loads = new Map<string, number>()
  for (const { b, d } of pairs) {
    const used = loads.get(b.id) ?? 0
    if (covered.has(d.id) || used >= restSlots) continue
    covered.add(d.id)
    loads.set(b.id, used + 1)
  }
  return { covered, loads, facilities }
}

export function spareService(w: World, point: Point) {
  const { facilities, loads } = restCoverage(w)
  return facilities.reduce((n, b) => n + (dist(b, point) <= restRange ? restSlots - (loads.get(b.id) ?? 0) : 0), 0)
}

export const sleepTicks = (d: Entity, w?: World, delayed = w && !restCoverage(w).covered.has(d.id)) => Math.round(
  (d.restPath === 'restoration' ? 15 : sleepSeconds[d.sleepRank ?? 0]) *
  (w?.entities[d.home]?.fit === 'retreat' ? 10 : 20) * bonus(d, 'sleep') *
  (1 - 0.05 * blessing(d, w, 'faithSleep')) *
  (delayed ? 1.25 : 1))
export const unavailable = (d: Entity) => d.rest !== undefined || !!d.conversion || !!d.mission
export const energyFraction = (d: Entity, w?: World) => d.infinite ? 1 : (d.energy ?? maxEnergy(d, w)) / maxEnergy(d, w)

function residences(own: Entity[]) {
  return own
    .filter(beds)
    .sort((a, b) => Number(b.type === 'temple') - Number(a.type === 'temple') ||
      (a.completedAt ?? a.born) - (b.completedAt ?? b.born))
}

export const beds = (b: Entity) =>
  b.kind === 'building' && b.built ? buildings[b.type].beds * (b.upgraded ? 2 : 1) : 0

// Existing residents keep their homes, including after an older house is expanded.
export function vacantBeds(w: World) {
  const own = live(w, 'p')
  const sheltered = new Set(w.factions.p.displaced?.homes)
  const used = new Map<string, number>()
  for (const d of own) if (d.kind === 'dot' && !sheltered.has(d.id)) used.set(d.home, (used.get(d.home) ?? 0) + 1)
  return residences(own).flatMap((b) => Array<string>(Math.max(0, beds(b) - (used.get(b.id) ?? 0))).fill(b.id))
}

export function nextHome(w: World) {
  return vacantBeds(w)[0]
}

// Old worlds used the temple ID for every dot regardless of bed capacity.
export function assignHomes(w: World) {
  const own = live(w, 'p')
  const dots = own.filter((d) => d.kind === 'dot').sort((a, b) => a.born - b.born)
  let i = 0
  for (const b of residences(own)) {
    for (let n = 0; n < beds(b) && i < dots.length; n++) dots[i++].home = b.id
  }
}

// A dot can arrive and start work in the same tick. Debit that tick only once.
const active = new WeakSet<Entity>()
export function useEnergy(d: Entity) {
  if (d.kind === 'dot' && d.rest === undefined && !d.conversion) active.add(d)
}

function grow(d: Entity) {
  const hp = maxHealth(d)
  spendAP(d)
  if (d.hp !== undefined) d.hp += maxHealth(d) - hp
}

export function restDestination(w: World, dot: Entity, from: Point = dot,
    stops = live(w, 'p').filter(e => isRestStop(w, e))) {
  return stops.reduce((near, e) =>
    dist(e, from) - e.r < dist(near, from) - near.r ? e : near, w.entities[dot.home])
}

export function tickEnergy(w: World, leaveEncounter: (w: World, d: Entity) => void) {
  const own = live(w, 'p')
  let stops: Entity[] | undefined
  for (const d of own) {
    if (d.kind !== 'dot') continue
    if (d.infinite) {
      if (active.delete(d) && cycleDue(d)) grow(d)
      continue
    }
    if (d.rest === -1) {
      stops ??= own.filter((e) => isRestStop(w, e))
      const home = restDestination(w, d, d, stops)
      const speed = 55 * (1 + 0.1 * blessing(d, w, 'faithInfinite'))
      if (travelUnit(w, d, home, speed, home.r + d.r)) {
        d.rest = sleepTicks(d, w)
        d.status = 'Sleeping'
      }
    } else if (d.rest !== undefined) {
      if (--d.rest > 0) continue
      delete d.rest
      grow(d)
      d.energy = maxEnergy(d, w)
      if (d.returningHome) d.status = 'Returning to recover'
      else if (d.patrol) d.status = 'Patrolling'
      else if (d.post) d.status = 'Returning to post'
      else d.status = d.task?.kind === 'hold' ? 'Holding position' : 'Rested'
    } else if (active.delete(d)) {
      d.energy = (d.energy ?? maxEnergy(d, w)) - 1
      if (d.energy > 0) continue
      if (d.inBattle) leaveEncounter(w, d)
      d.seated = false
      d.rest = -1
      d.status = 'Returning home'
    }
  }
}
