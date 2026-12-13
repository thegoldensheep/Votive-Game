import type { Mission } from './campaign'
import { maxEnergy } from './energy'
import { walkingSeconds } from './gates'
import { earnAP } from './growth'
import { soldierStats } from './military'
import type { Entity, World } from './model'

const pulseTicks = 160
const guardianHP = 720
export const crucibleFight = (j: Mission) => j.kind === 'expedition' && j.site === 'crucible'
export const untilPulse = (j: Mission) => pulseTicks - (j.attackTicks ?? 0) % pulseTicks
export const canBrace = (j: Mission) => crucibleFight(j) && !j.legacyCrucible && !j.braced && untilPulse(j) <= 40
export const milestones = (damage: number) => Math.min(45, Math.floor((damage + 1e-8) / 16))

export function validCrucible(j: Mission, tick: number) {
  if (!crucibleFight(j))
    return [j.attackTicks, j.braced, j.braceTicks, j.legacyCrucible].every(v => v === undefined)
  const elapsed = j.attackTicks === undefined ? 0 : j.attackTicks
  return j.duration === guardianHP && j.progress < guardianHP &&
    Number.isSafeInteger(elapsed) && elapsed >= 0 && elapsed <= tick &&
    (j.legacyCrucible === undefined || j.legacyCrucible === true) &&
    (j.braced === undefined || (j.braced === true && !j.legacyCrucible && untilPulse(j) <= 40)) &&
    (j.braceTicks === undefined || (!j.legacyCrucible && Number.isSafeInteger(j.braceTicks) &&
      j.braceTicks > 0 && j.braceTicks <= 20 &&
      (j.braced || (elapsed >= pulseTicks && elapsed % pulseTicks + j.braceTicks < 20))))
}

const output = (w: World, d: Entity) => {
  const { damage, attackSpeed } = soldierStats(w, d)
  return damage * attackSpeed
}
const injury = (armor: number, damage: number) => Math.ceil(damage * (1 - armor))

// Unassisted estimate. The slowest arrival sets the start of combat. Every
// soldier spends energy on the march, while waiting and during the fight.
export function crucibleForecast(w: World, site: Entity, crew: Entity[]) {
  if (crew.length !== 4) return
  const travel = Math.max(...crew.map(d => Math.ceil(20 * walkingSeconds(w, d, site, 55, site.r + d.r))))
  const ticks = Math.ceil(guardianHP * 20 / crew.reduce((sum, d) => sum + output(w, d), 0))
  const pulses = Math.floor((ticks - 1) / pulseTicks)
  let lethalPulse = Infinity
  const minimumHP = Math.min(...crew.map(d => {
    const stats = soldierStats(w, d)
    const hp = d.hp ?? stats.hp
    const damage = injury(stats.armor, 20)
    lethalPulse = Math.min(lethalPulse, Math.ceil(hp / damage))
    return hp - pulses * damage
  }))
  const exhausted = crew.some(d => !d.infinite && (d.energy ?? maxEnergy(d)) < Math.max(0, travel - 1) + ticks)
  return { seconds: Math.ceil(ticks / 20), pulses, minimumHP, exhausted, retreatAt: lethalPulse * pulseTicks / 20 }
}

// Called once per active tick, only when the whole party is on site.
export function fightCrucible(w: World, site: Entity, j: Mission) {
  const crew = j.crew.map(id => w.entities[id])
  const before = Math.floor(j.progress / 160)
  j.attackTicks = (j.attackTicks ?? 0) + 1
  if (j.braceTicks) {
    if (!--j.braceTicks) delete j.braceTicks
  } else {
    j.progress += crew.reduce((sum, d) => sum + output(w, d), 0) / 20
    if (j.progress >= guardianHP - 1e-8) j.progress = guardianHP
  }

  // Credit belongs to the deposit, not the attempt or the roster. Retaliation
  // never awards extra AP, so repeating a fight cannot improve on a clean win.
  const reached = milestones(j.progress)
  for (let n = site.crucibleCredit ?? 0; n < reached; n++)
    for (const d of crew) earnAP(d, 'hit')
  site.crucibleCredit = Math.max(reached, site.crucibleCredit ?? 0)

  const strike = (d: Entity, damage: number) => {
    const stats = soldierStats(w, d)
    d.hp = Math.max(0, (d.hp ?? stats.hp) - injury(stats.armor, damage))
    d.hitAt = w.tick
  }
  if (j.legacyCrucible) {
    if (Math.floor(j.progress / 160) > before) strike(crew[before % crew.length], 18)
  } else if (j.progress < guardianHP && j.attackTicks % pulseTicks === 0) {
    for (const d of crew) strike(d, j.braced ? 5 : 20)
    delete j.braced
  }
  return crew.every(d => d.hp !== 0)
}
