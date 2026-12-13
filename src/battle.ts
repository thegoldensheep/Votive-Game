import { dist, type Encounter, type Entity, type FieldCourse, type Formation, type Point, type World } from './model'
import { bonus, conserve, earnAP } from './growth'
import { fieldCooldown, fieldCosts, fieldPower, maxHealth, soldierStats } from './military'

export const formations: Formation[] = ['shield', 'assault', 'spread']
const ranks = [
  { name: 'Ancient', hp: 300, damage: 6, escortHP: 0, escortDamage: 0, wave: 0, reward: 5 },
  { name: 'Guarded', hp: 480, damage: 10, escortHP: 60, escortDamage: 2, wave: 4, reward: 8 },
  { name: 'Fortified', hp: 710, damage: 14, escortHP: 90, escortDamage: 3, wave: 8, reward: 12 },
  { name: 'Exalted', hp: 1080, damage: 19, escortHP: 120, escortDamage: 3, wave: 12, reward: 18 },
]

export function ruinRank(w: World, ruin: Entity) {
  const f = w.factions.p
  if (f.encounter?.legacy && f.encounter.ruin === ruin.id) return 1
  const d = dist(ruin, w.entities[f.temple])
  return d < 600 ? 1 : d < 1200 ? 2 : d < 2000 ? 3 : 4
}

export const ruinStats = (w: World, ruin: Entity) => ranks[ruinRank(w, ruin) - 1]
export const guardianHP = (w: World, ruin: Entity) => ruinStats(w, ruin).hp

// Keep the same escort slots after casualties so splash checks match the map.
export function escortPositions(w: World, ruin: Entity): Point[] {
  const count = ruinRank(w, ruin) - 1
  const temple = w.entities[w.factions.p.temple]
  const towards = Math.atan2(temple.y - ruin.y, temple.x - ruin.x)
  return Array.from({ length: count }, (_, i) => {
    const angle = towards + (i - (count - 1) / 2) * 1.1
    return { x: ruin.x + 22 * Math.cos(angle), y: ruin.y + 22 * Math.sin(angle) }
  })
}

export function nextWave(w: World) {
  const fight = w.factions.p.encounter
  if (fight?.engagedAt === undefined) return
  const ruin = w.entities[fight.ruin]
  if (ruin.hp && ruinStats(w, ruin).wave) return (80 - (w.tick - fight.engagedAt) % 80) / 20
}

export function heal(w: World, d: Entity, amount: number) {
  d.hp = Math.min(maxHealth(d), (d.hp ?? maxHealth(d)) + amount)
  d.healedAt = w.tick
}

// Escorts are attacked in slot order, followed by the guardian (index -1).
function enemies(w: World, fight: Encounter, ruin: Entity) {
  const positions = escortPositions(w, ruin)
  const list = positions.flatMap((point, i) => fight.escorts?.[i] ? [{ point, i }] : [])
  if (ruin.hp) list.push({ point: ruin, i: -1 })
  return list
}

function strike(fight: Encounter, ruin: Entity, i: number, amount: number) {
  if (i === -1) ruin.hp = Math.max(0, ruin.hp! - amount)
  else fight.escorts![i] = Math.max(0, fight.escorts![i] - amount)
}

export function battleWon(fight: Encounter, ruin: Entity) {
  return ruin.hp === 0 && !fight.escorts?.some(Boolean)
}

export function soldierAttack(w: World, fight: Encounter, ruin: Entity, d: Entity) {
  const stats = soldierStats(w, d)
  // Accumulate fractions instead of rounding intervals to a whole number of ticks.
  const progress = (d.strikeProgress ?? 0) + stats.attackSpeed / 20
  if (progress < 1 - 1e-8) {
    d.strikeProgress = progress
    return
  }
  d.strikeProgress = Math.max(0, progress - 1)
  d.strikeAt = w.tick
  const formation = fight.formation === 'assault' ? 1.15 : fight.formation === 'spread' ? 0.95 : 0.9
  const blessing = (fight.blessingUntil ?? 0) > w.tick ? 1.15 : 1
  const opening = d.career === 'vanguard' && fight.engagedAt !== undefined && w.tick - fight.engagedAt <= 120
  const damage = stats.damage * formation * blessing * (opening ? 1.5 : 1)
  const [primary, ...others] = enemies(w, fight, ruin)
  strike(fight, ruin, primary.i, damage)
  earnAP(d, 'hit')
  const nearby = others.filter(({ point }) => dist(point, primary.point) <= stats.radius)
  for (const { i } of nearby.slice(0, stats.targets)) strike(fight, ruin, i, damage * stats.splash)
}

function canCast(w: World, d: Entity, id: FieldCourse) {
  const cost = fieldCosts[id]
  return d.fieldSpells?.includes(id) && (d.fieldCooldowns?.[id] ?? 0) <= w.tick &&
    (d.pouch?.[cost.good] ?? 0) >= cost.count
}

function consume(w: World, d: Entity, id: FieldCourse) {
  const cost = fieldCosts[id]
  d.pouch![cost.good]! -= conserve(d, cost.count)
  // Award once for the cast, even if multiple targets will be affected.
  earnAP(d, id === 'violetBolt' || id === 'violetBurst' ? 'damageSpell' :
    id === 'ray' || id === 'renewalCircle' ? 'heal' : 'buff')
  d.fieldCooldowns ??= {}
  d.fieldCooldowns[id] = w.tick + fieldCooldown(id, d) * 20
  d.fieldCastAt = w.tick
  d.fieldCast = id
}

const readyToCast = (w: World, d: Entity) => d.fieldCastAt === undefined || w.tick - d.fieldCastAt >= 20

export function marchSpell(w: World, fight: Encounter, ruin: Entity, casters: Entity[]) {
  if (fight.engagedAt !== undefined || (fight.swiftUntil ?? 0) > w.tick) return
  const d = casters.find((d) => readyToCast(w, d) && canCast(w, d, 'swift'))
  if (!d) return
  // Preserve the crystal on very short marches, and never refresh after arrival.
  if (![...fight.units, ...(fight.support ?? [])].some((id) => dist(w.entities[id], ruin) > ruin.r + 100)) return
  consume(w, d, 'swift')
  fight.swiftUntil = w.tick + 400
}

const healthFraction = (d: Entity) => (d.hp ?? maxHealth(d)) / maxHealth(d)
const missing = (d: Entity) => maxHealth(d) - (d.hp ?? maxHealth(d))

export function fieldCast(w: World, fight: Encounter, ruin: Entity, d: Entity, allies: Entity[]) {
  if (!readyToCast(w, d)) return
  const injured = allies.filter((a) => missing(a) > 0).sort((a, b) => healthFraction(a) - healthFraction(b))
  const target = injured[0]
  const nearby = injured.filter((a) => dist(d, a) <= 100)
  const victims = enemies(w, fight, ruin)
  const area = victims.filter(({ point }) => dist(point, ruin) <= 65)
  const ray = target && canCast(w, d, 'ray') && (missing(target) >= 24 || healthFraction(target) < 0.5)
  const circlePower = fieldPower('renewalCircle', d)
  const circle = canCast(w, d, 'renewalCircle') && nearby.length >= 2 &&
    nearby.reduce((total, a) => total + Math.min(circlePower, missing(a)), 0) >= 24
  const emergency = target && healthFraction(target) < 0.5
  const healing = emergency && ray ? 'ray' : circle ? 'renewalCircle' : ray ? 'ray' : undefined
  const attack = area.length > 1 && canCast(w, d, 'violetBurst') ? 'violetBurst' :
    canCast(w, d, 'violetBolt') ? 'violetBolt' : undefined
  const buff = (fight.blessingUntil ?? 0) <= w.tick && canCast(w, d, 'battleBlessing') ? 'battleBlessing' : undefined
  // Re-evaluate after every cast: the next caster can see healed allies, buffs and casualties.
  const id = d.fieldMode === 'attack' ? attack ?? (emergency ? healing : undefined) :
    d.fieldMode === 'support' ? healing ?? buff ?? attack :
    (emergency || circle ? healing : undefined) ?? buff ?? attack ?? healing
  if (!id) return
  consume(w, d, id)
  switch (id) {
    case 'ray':
      heal(w, target, fieldPower(id, d))
      break
    case 'renewalCircle':
      for (const a of nearby) heal(w, a, circlePower)
      break
    case 'battleBlessing':
      fight.blessingUntil = w.tick + 240
      break
    case 'violetBurst':
      for (const { i } of area) strike(fight, ruin, i, fieldPower(id, d))
      break
    case 'violetBolt':
      strike(fight, ruin, victims[0].i, fieldPower(id, d))
      break
  }
}

export function enemyAttack(w: World, battle: Encounter, ruin: Entity, soldiers: Entity[], casters: Entity[]) {
  const elapsed = w.tick - battle.engagedAt!
  if (elapsed <= 0 || elapsed % 20) return
  const stats = ruinStats(w, ruin)
  const escorts = battle.escorts?.filter(Boolean).length ?? 0
  const direct = (ruin.hp ? stats.damage : 0) + escorts * stats.escortDamage
  const wave = ruin.hp && elapsed % 80 === 0 ? stats.wave : 0
  const guard = elapsed >= 80 && soldiers.some((s) => s.career === 'sentinel')
  for (const d of [...soldiers, ...casters]) {
    const blessed = d.career === 'templar' && casters.length > 0
    if (blessed && (d.hp ?? maxHealth(d)) < maxHealth(d)) heal(w, d, 2)
    const front = d === soldiers[0] ? direct * ((battle.formation ?? 'shield') === 'shield' ? 0.75 : 1) : 0
    const resistance = bonus(d, 'defense') - 1
    const area = wave * (battle.formation === 'spread' ? 0.5 : 1) * (1 - resistance)
    if (!front && !area) continue
    const armor = d.dotType === 'military' ? soldierStats(w, d).armor : 0
    const amount = (area + front) * (battle.formation === 'assault' ? 1.1 : 1) * (1 - armor) * (guard ? 0.85 : 1) * (blessed ? 0.8 : 1)
    d.hp = Math.max(0, (d.hp ?? maxHealth(d)) - amount)
    d.hitAt = w.tick
    earnAP(d, 'hurt')
  }
}
