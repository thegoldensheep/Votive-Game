import { faithRates, numerals, ponderRates } from './data'
import { understudies } from './careers'
import { live, type Entity, type Faction, type FaithCourse, type World } from './model'

export const faithNames: Record<FaithCourse, string> = {
  devotion: 'Devotion',
  contemplation: 'Contemplation',
  intercession: 'Intercession',
  rhythm: 'Sacred Rhythm',
  grace: 'Pilgrim’s Grace',
}
export const faithCourses = Object.keys(faithNames) as FaithCourse[]
export const isFaithCourse = (course: string): course is FaithCourse => Object.hasOwn(faithNames, course)
export function faithTeaching(course: string) {
  if (course === 'energy') return 'faithEnergy'
  if (course === 'sleep') return 'faithSleep'
  if (course === 'infinite') return 'faithInfinite'
  return course
}

export function faithEffect(course: FaithCourse, rank: number) {
  switch (course) {
    case 'devotion': return '+' + rank / 2 + ' mana/s while praying'
    case 'contemplation': return '+' + rank / 2 + ' pondering points/s while praying'
    case 'intercession': return rank * 10 + '% less mana per spell while praying (highest tier applies)'
    case 'rhythm': return rank * 10 + '% shorter spell cooldowns while praying (highest tier applies)'
    case 'grace': return rank * 20 + '% faster movement'
  }
}

export const faithClassName = (course: FaithCourse, rank: number) =>
  faithNames[course] + ' ' + numerals[rank - 1] + ' · ' + faithEffect(course, rank)

export const reservoirs = [100, 125, 150, 200]
export const sacredHalls = [1, 2, 4, 6]
export const instruction = [0, 20, 40, 60]
export const tuition = [0, 30, 60]
export const manaCap = (f: Faction) => reservoirs[f.levels.reservoir ?? 0]
const worshipBias = (d: Entity) => d.career === 'devotion' ? 1 : d.career === 'revelation' ? -1 : 0
export const faithMana = (d: Entity) =>
  faithRates[d.level - 1] + (d.career === 'pilgrimage' ? 0 : (d.faithRanks?.devotion ?? 0) / 2) + worshipBias(d)
export const faithPonder = (d: Entity) =>
  ponderRates[d.level - 1] + (d.career === 'pilgrimage' ? 0 : (d.faithRanks?.contemplation ?? 0) / 2) - worshipBias(d)
export const pilgrimSpeed = (d: Entity) => 1 + (d.faithRanks?.grace ?? 0) / 5

// Previously installed improvements remain a local minimum, including upgrades
// already under construction in older worlds. They never stack with blessings.
export function schoolSeats(w: World, b: Entity) {
  const f = w.factions.p
  const local = [1, 2, 4][b.improvements?.seats ?? 0]
  const blessed = b.type === 'faithSchool' ? sacredHalls[f.levels.sacredHalls ?? 0] : 0
  return Math.max(local, blessed) + Number(f.gift === 'scholar')
}

export function schoolReduction(w: World | undefined, b: Entity) {
  const local = tuition[b.improvements?.tuition ?? 0]
  const blessed = w && b.type === 'faithSchool' ? instruction[w.factions.p.levels.instruction ?? 0] : 0
  return Math.max(local, blessed)
}

// Relief acts in its covered seat, but energy and AP still belong to the real dot.
export function activePrayer(w: World, own = live(w, 'p'), relief = understudies(w, own)) {
  const temple = w.factions.p.temple
  return (relief.length ? own.concat(relief) : own).filter((d) =>
    d.kind === 'dot' && d.owner === 'p' && d.dotType === 'faith' && d.seated && d.post === temple &&
    !d.mission && !d.conversion && d.rest === undefined)
}

export function prayerDiscounts(w: World) {
  let mana = 0, cooldown = 0
  for (const d of activePrayer(w)) {
    if (d.career === 'pilgrimage') continue
    const weight = d.career === 'revelation' ? 10 : 0
    mana = Math.max(mana, (d.faithRanks?.intercession ?? 0) * 10 + weight)
    cooldown = Math.max(cooldown, (d.faithRanks?.rhythm ?? 0) * 10 + weight)
  }
  return { mana, cooldown }
}
