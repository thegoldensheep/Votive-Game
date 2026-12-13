import { supplied } from './frontier'
import { buildings } from './data'
import { dockApproach, travelUnit, walkingArrival } from './gates'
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

const serviceBuilding = (b: Entity) => b?.owner === 'p' && b.kind === 'building' && !b.dead && b.built &&
  (b.fit === 'retreat' || b.fit === 'waystation')

function eligibleResident(w: World, b: Entity, id: string) {
  const d = w.entities[id]
  if (!serviceBuilding(b) || !d || d.owner !== 'p' || d.kind !== 'dot' || d.dead || d.infinite ||
      !w.entities[d.home] || dist(b, w.entities[d.home]) > restRange) return false
  return !live(w, 'p').filter(e => e.kind === 'dot').sort((a, b) => a.born - b.born)
    .slice(0, buildings.temple.beds).includes(d)
}

// A temporary interruption in local iron supply suspends a nomination without erasing it.
export function cmdRest(w: World, type: string, p: Record<string, unknown>) {
  if (type === 'coveredBirths') {
    if (typeof p.enabled !== 'boolean') return 'Choose a birth policy'
    w.factions.p.coveredBirths = p.enabled
    return ''
  }
  if (type !== 'restPolicy') return
  const b = typeof p.target === 'string' ? w.entities[p.target] : undefined
  if (!b || !serviceBuilding(b) || typeof p.resident !== 'string') return 'Choose a Retreat or Waystation'
  if (p.resident === '') delete b.restResident
  else {
    if (!eligibleResident(w, b, p.resident)) return 'Choose a local resident outside Temple service'
    if (live(w, 'p').some(e => e !== b && e.restResident === p.resident)) return 'Release the other nomination first'
    b.restResident = p.resident
  }
  return ''
}

export function validRest(w: World) {
  const policy = w.factions.p.coveredBirths
  if (policy !== undefined && ((w.revision ?? 0) < 12 || typeof policy !== 'boolean')) return false
  const seen = new Set<string>()
  for (const b of Object.values(w.entities)) {
    const id = b.restResident
    if (id === undefined) continue
    if ((w.revision ?? 0) < 12 || typeof id !== 'string' || seen.has(id) || !eligibleResident(w, b, id)) return false
    seen.add(id)
  }
  return true
}

export function pruneRest(w: World) {
  for (const b of Object.values(w.entities))
    if (b.restResident && !eligibleResident(w, b, b.restResident)) delete b.restResident
}

export function restCoverage(w: World, preview?: { facility: string; resident: string }) {
  const own = live(w, 'p')
  const dots = own.filter(d => d.kind === 'dot').sort((a, b) => a.born - b.born)
  const covered = new Set(dots.slice(0, buildings.temple.beds).map(d => d.id))
  const facilities = own.filter(b => (b.built && b.fit === 'retreat') || isRestStop(w, b))
  const pairs = facilities.flatMap(b => dots.filter(d => !d.infinite && !covered.has(d.id))
    .map(d => ({ b, d, distance: dist(b, w.entities[d.home]) })).filter(p => p.distance <= restRange))
  const priority = (b: Entity, d: Entity) => Number((preview?.facility === b.id ? preview.resident : b.restResident) === d.id)
  pairs.sort((a, b) => priority(b.b, b.d) - priority(a.b, a.d) || a.distance - b.distance || a.d.id.localeCompare(b.d.id) || a.b.id.localeCompare(b.b.id))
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
    if (d.restResident) {
      const nominated = w.entities[d.restResident]
      if (!nominated || nominated.dead || nominated.infinite || dist(w.entities[nominated.home], d) > restRange)
        delete d.restResident
    }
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
      const interrupted = d.mission || d.training?.course || d.task?.route ||
        (d.task?.target && w.entities[d.task.target]?.name) || (d.post && w.entities[d.post]?.name)
      if (interrupted) {
        const prior = d.history.filter(entry => entry.startsWith('Rest interrupted · '))
        if (prior.length >= 4) d.history.splice(d.history.indexOf(prior[0]), 1)
        d.history.push('Rest interrupted · ' + interrupted + ' · tick ' + w.tick)
      }
      d.rest = -1
      d.status = 'Returning home'
    }
  }
}

export function uncoveredBed(w: World, dots: number) {
  if (dots < buildings.temple.beds) return false
  const home = w.entities[nextHome(w)]
  return !!home && !spareService(w, home)
}

// Current sleepers keep their original wake time. Future shifts assume
// continuous work, present gate service and the current home assignment.
export function shiftForecast(w: World, d: Entity, covered = restCoverage(w).covered.has(d.id)) {
  const energy = d.infinite ? Infinity : d.energy ?? maxEnergy(d, w)
  const capacity = maxEnergy(d, w)
  const rest = d.infinite ? 0 : sleepTicks(d, w, !covered)
  const home = restDestination(w, d)
  const returning = d.rest === -1
  const sleeping = d.rest !== undefined && d.rest >= 0
  const trip = sleeping || d.infinite ? 0 :
    Math.max(1, walkingArrival(w, d, home, 55 * (1 + .1 * blessing(d, w, 'faithInfinite')), energy).ticks)
  const untilRest = sleeping || returning ? 0 : energy
  const wake = w.tick + untilRest + trip + (sleeping ? d.rest! : rest)
  return { rest, trip, wake, energy, productive: 60 * capacity / (capacity + rest + trip) }
}

// Project the carrier's interrupted path without altering its task or energy.
// Use actual contact radii and the current gates. A depleted carrier walks to
// a rest stop, sleeps and then resumes from that stop, even mid-shipment.
export function deliveryForecast(w: World, d: Entity, destinations: Entity[]) {
  const carrier = { ...d }
  let energy = d.infinite ? Infinity : d.energy ?? maxEnergy(d, w)
  let elapsed = 0, sleep = 0
  function recover() {
    let duration = carrier.rest
    if (duration === undefined || duration < 0) {
      const home = restDestination(w, carrier)
      const leg = walkingArrival(w, carrier, home, 55 * (1 + .1 * blessing(d, w, 'faithInfinite')), elapsed)
      carrier.x = leg.x
      carrier.y = leg.y
      elapsed += Math.max(1, leg.ticks)
      duration = sleepTicks(d, w)
    }
    elapsed += duration
    sleep += duration
    energy = maxEnergy(d, w)
    delete carrier.rest
  }
  if (carrier.rest !== undefined) recover()
  for (const to of destinations) {
    // A district courier approaches any edge. Supply lines use the same
    // assigned berth as the actual worker, including after a rest detour.
    const approach = () => d.task?.route ? dockApproach(w, carrier, to) : { point: to, range: carrier.r + to.r }
    function arrival() {
      const { point, range } = approach()
      return walkingArrival(w, carrier, point, 55, elapsed, range)
    }
    let leg = arrival()
    if (energy < Math.max(1, leg.ticks)) {
      // Advance just the partial leg using the travel rules and a private traveler.
      const projected = { ...w }
      for (let i = 1; i <= energy; i++) {
        projected.tick = w.tick + elapsed + i
        const { point, range } = approach()
        if (travelUnit(projected, carrier, point, 55, range)) {
          leg = { ticks: i, x: carrier.x, y: carrier.y }
          break
        }
      }
      if (Math.max(1, leg.ticks) > energy) {
        elapsed += energy
        recover()
        leg = arrival()
        if (Math.max(1, leg.ticks) > energy) return { ticks: undefined, sleep }
      }
    }
    const cost = Math.max(1, leg.ticks)
    elapsed += cost
    energy -= cost
    carrier.x = leg.x
    carrier.y = leg.y
  }
  return { ticks: elapsed, sleep }
}
