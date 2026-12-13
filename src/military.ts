import type { Entity, FieldCourse, MilitaryCourse, World } from './model'

export type { FieldCourse, MilitaryCourse } from './model'
export const militaryTitles = ['Recruit', 'Soldier', 'Veteran', 'Elite']
export const militaryNames: Record<MilitaryCourse, string> = {
  march: 'Forced March',
  masteryArms: 'Weapon Mastery',
  sweep: 'Sweeping Strikes',
  conditioning: 'Conditioning',
  armor: 'Fortification',
  rhythmArms: 'Combat Rhythm',
  pathfinding: 'Pathfinding',
  recovery: 'Recuperation',
}
export const militaryCourses = Object.keys(militaryNames) as MilitaryCourse[]
export const isMilitaryCourse = (course: string): course is MilitaryCourse => Object.hasOwn(militaryNames, course)
const healing = [2, 3, 4, 6]
const splash = [0, 25, 40, 50]
const radius = [0, 25, 45, 65]

export function militaryEffect(course: MilitaryCourse, rank: number) {
  switch (course) {
    case 'march': return '+' + rank * 20 + '% movement speed'
    case 'masteryArms': return '+' + rank + ' attack damage'
    case 'sweep': return splash[rank] + '% damage to ' + rank + ' additional nearby target' + (rank === 1 ? '' : 's') + ' within ' + radius[rank]
    case 'conditioning': return '+' + rank * 20 + ' maximum health'
    case 'armor': return rank * 5 + '% less damage taken'
    case 'rhythmArms': return '+' + rank * 10 + '% attack speed'
    case 'pathfinding': return '+' + rank * 20 + '% patrol sight radius'
    case 'recovery': return healing[rank] + ' HP/s at the temple'
  }
}

export const maxHealth = (d: Entity) => d.dotType === 'military'
  ? 100 + (d.level - 1) * 10 + (d.militaryRanks?.conditioning ?? 0) * 20
  : 100

export function soldierStats(w: World, d: Entity) {
  const r = d.militaryRanks
  const targets = r?.sweep ?? 0
  return {
    hp: maxHealth(d),
    damage: 4 + (d.level - 1) / 2 + (r?.masteryArms ?? 0) + (w.factions.p.levels.tactics ?? 0),
    attackSpeed: 1 + (r?.rhythmArms ?? 0) / 10,
    armor: (r?.armor ?? 0) / 20,
    targets, radius: radius[targets], splash: splash[targets] / 100,
    healing: healing[r?.recovery ?? 0],
  }
}

export const fieldNames: Record<FieldCourse, string> = {
  violetBolt: 'Violet Bolt', violetBurst: 'Violet Burst', ray: 'Mending Ray',
  renewalCircle: 'Renewal Circle', swift: 'Swift Passage', battleBlessing: 'Battle Blessing',
}
export const fieldCourses = Object.keys(fieldNames) as FieldCourse[]
export const isFieldCourse = (course: string): course is FieldCourse => Object.hasOwn(fieldNames, course)
export const fieldUnlock: Record<FieldCourse, string> = {
  violetBolt: 'bolt', violetBurst: 'burst', ray: 'mend', renewalCircle: 'circle',
  swift: 'fleetfoot', battleBlessing: 'blessing',
}
export const fieldCosts: Record<FieldCourse, {good: 'Purple' | 'Lime'; count: number; cooldown: number}> = {
  violetBolt: { good: 'Purple', count: 1, cooldown: 6 },
  violetBurst: { good: 'Purple', count: 3, cooldown: 18 },
  ray: { good: 'Lime', count: 1, cooldown: 8 },
  renewalCircle: { good: 'Lime', count: 2, cooldown: 18 },
  swift: { good: 'Lime', count: 1, cooldown: 30 },
  battleBlessing: { good: 'Lime', count: 2, cooldown: 24 },
}
export function fieldEffect(course: FieldCourse) {
  switch (course) {
    case 'violetBolt': return 'Deal 18 damage to one enemy.'
    case 'violetBurst': return 'Deal 32 damage to enemies within 65 units.'
    case 'ray': return 'Restore 24 HP to one ally.'
    case 'renewalCircle': return 'Restore 16 HP to nearby allies.'
    case 'swift': return 'Increase expedition movement speed by 25% for 20 seconds.'
    case 'battleBlessing': return 'Increase allied attack damage by 15% for 12 seconds.'
  }
}

export const soldierSeats = (b: Entity) => 4 + 2 * (b.improvements?.garrison ?? 0)
// Stable seat numbers keep the attachment independent of both garrison upgrades.
export const isWingSeat = (seat?: number) => seat === 8 || seat === 9
export function stationOf(w: World, d: Entity): Entity | undefined {
  if (d.dotType !== 'faith') return
  const id = isWingSeat(d.seat) ? d.post : isWingSeat(d.training?.seat) ? d.training?.post : undefined
  const b = id && w.entities[id]
  if (b && b.type === 'station' && b.improvements?.outpost && b.built && !b.dead) return b
}
export const dotName = (w: World, d: Entity) => (d.assignment ? 'Assigned ' : '') + d.name + (stationOf(w, d) ? ' · Faith Military' : '')
