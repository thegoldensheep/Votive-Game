import { buildings, schools, upgradeCost, upgradeTime } from './data'
import { live, type Cost, type Entity, type Good, type World } from './model'
import { contents, isPlant, operational } from './production'

interface Upgrade {
  key: string
  name: string
  level: number
  cost: Cost
  time: number
  blocked: string
}

export function options(b: Entity) {
  if (b.type === 'house') return ['houses']
  if (b.type === 'station') return ['garrison', 'outpost']
  if (b.type === 'storehouse') return ['storage']
  if (b.type === 'hall') return ['industrial', 'military']
  if (b.type === 'faithSchool') return []
  if (Object.hasOwn(schools, b.type)) return ['seats', 'tuition']
  if (isPlant(b)) return b.type === 'ironPlant' ? ['speed', 'yield', 'transmute'] : ['speed', 'yield']
  return []
}

const names: Record<string, string> = {
  houses: 'Larger houses',
  industrial: 'Industrial Science Hall',
  military: 'Military Science Hall',
  garrison: 'Garrison expansion',
  storage: 'Storehouse capacity',
  outpost: 'Military Faith Outpost',
  seats: 'Class capacity',
  militarySeats: 'Military classrooms',
  militaryTuition: 'Accelerated instruction',
  tuition: 'Faster training',
  speed: 'Processing speed',
  yield: 'Extraction efficiency',
  transmute: 'Transmutation',
}

export function improvementTech(b: Entity, key: string) {
  if (b.type === 'militarySchool') return key === 'seats' ? 'militarySeats' : 'militaryTuition'
  return key === 'seats' ? 'schoolSeats' : key
}

export const upgradeLimit = (key: string) =>
  key === 'transmute' || key === 'storage' ? 3 : ['houses', 'military', 'industrial', 'outpost'].includes(key) ? 1 : 2

function quote(b: Entity, key: string) {
  if (key === 'outpost') return { cost: { Fe: 10, Cu: 6 }, time: 210, level: 2 }
  if (key === 'houses') return { cost: upgradeCost, time: upgradeTime, level: 2 }
  if (key === 'industrial' || key === 'military') return { cost: { Fe: 8, Cu: 4 }, time: 120, level: 2 }
  const rank = (b.improvements?.[key] ?? 0) + 1
  const cost: Cost = { Fe: 4 * rank, Cu: 2 * rank }
  if (key === 'storage') {
    if (rank === 3) cost.Orange = 4
    return { cost, time: upgradeTime * rank, level: rank + 1 }
  }
  if (rank >= 2 && key !== 'garrison') cost.Orange = 2 * (rank - 1)
  return {
    cost,
    time: upgradeTime * rank,
    level: Math.max(buildings[b.type].level, rank === 1 ? 2 : key === 'garrison' ? 3 : 4),
  }
}

export function canUpgrade(w: World, b: Entity, key = 'houses') {
  if (!b || !operational(b) || !options(b).includes(key)) return 'Choose a compatible completed building'
  if (b.upgrading) return 'Upgrade already in progress'
  if (b.upgraded || b.branch) return 'Already upgraded'
  const rank = b.improvements?.[key] ?? 0
  if (rank >= upgradeLimit(key)) return 'Fully upgraded'
  const tech = improvementTech(b, key)
  if ((w.factions.p.levels[tech] ?? 0) <= rank) return 'Research ' + (names[tech] ?? names[key]) + ' first'
  return ''
}

export function upgrades(w: World, b: Entity): Upgrade[] {
  return options(b).map((key) => ({
    key,
    name: names[improvementTech(b, key)] ?? names[key],
    blocked: canUpgrade(w, b, key),
    ...quote(b, key),
  }))
}

export function finishUpgrade(b: Entity) {
  const key = b.upgrade!
  if (key === 'houses') {
    b.upgraded = true
    b.name = 'Larger house'
  } else if (key === 'military' || key === 'industrial') {
    b.branch = key
    b.name = names[key]
  } else {
    b.improvements ??= {}
    b.improvements[key] = (b.improvements[key] ?? 0) + 1
  }
  delete b.upgrade
  delete b.upgrading
  delete b.materials
}

export const activeSite = (b: Entity) =>
  b.kind === 'building' && b.owner === 'p' && !b.dead && (!b.built || b.upgrading)

export const siteCost = (b: Entity): Cost => (b.upgrade ? quote(b, b.upgrade).cost : buildings[b.type].cost)
export const siteLevel = (b: Entity) => (b.upgrade ? quote(b, b.upgrade).level : buildings[b.type].level)
export const siteTime = (b: Entity) => (b.upgrade ? quote(b, b.upgrade).time : buildings[b.type].time)
export const siteStock = (b: Entity) => (b.upgrading ? b.materials! : b.inv)
export const needs = (b: Entity, g: Good) => Math.max(0, (siteCost(b)[g] ?? 0) - (siteStock(b)[g] ?? 0))
export const ready = (b: Entity) => contents(siteCost(b)).every((g) => !needs(b, g))
export const useful = (cargo: Cost, b: Entity) => contents(cargo).some((g) => cargo[g] && needs(b, g))
export function reserved(w: World, g: Good) {
  return live(w, 'p')
    .filter(activeSite)
    .reduce((sum, b) => sum + needs(b, g), 0)
}
