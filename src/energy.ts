import { buildings } from './data'
import { travelUnit } from './gates'
import { bonus, cycleDue, spendAP } from './growth'
import { maxHealth } from './military'
import { dist, live, type Entity, type World } from './model'

export const conversionTicks = 15 * 20
export const energySeconds = [300, 450, 600]
export const sleepSeconds = [60, 45, 30]
export const maxEnergy = (d: Entity) => Math.round(
  (d.restPath === 'endurance' ? 900 : energySeconds[d.energyRank ?? 0]) * 20 * bonus(d, 'energy'))
export const sleepTicks = (d: Entity, w?: World) => Math.round(
  (d.restPath === 'restoration' ? 15 : sleepSeconds[d.sleepRank ?? 0]) *
  (w?.entities[d.home]?.fit === 'retreat' ? 10 : 20) * bonus(d, 'sleep'))
export const unavailable = (d: Entity) => d.rest !== undefined || !!d.conversion || !!d.mission
export const energyFraction = (d: Entity) => d.infinite ? 1 : (d.energy ?? maxEnergy(d)) / maxEnergy(d)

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
      stops ??= own.filter((e) => e.built && e.fit === 'waystation')
      const home = stops.reduce((near, e) => dist(e, d) - e.r < dist(near, d) - near.r ? e : near, w.entities[d.home])
      if (travelUnit(w, d, home, 55, home.r + d.r)) {
        d.rest = sleepTicks(d, w)
        d.status = 'Sleeping'
      }
    } else if (d.rest !== undefined) {
      if (--d.rest > 0) continue
      delete d.rest
      grow(d)
      d.energy = maxEnergy(d)
      if (d.returningHome) d.status = 'Returning to recover'
      else if (d.patrol) d.status = 'Patrolling'
      else if (d.post) d.status = 'Returning to post'
      else d.status = d.task?.kind === 'hold' ? 'Holding position' : 'Rested'
    } else if (active.delete(d)) {
      d.energy = (d.energy ?? maxEnergy(d)) - 1
      if (d.energy > 0) continue
      if (d.inBattle) leaveEncounter(w, d)
      d.seated = false
      d.rest = -1
      d.status = 'Returning home'
    }
  }
}
