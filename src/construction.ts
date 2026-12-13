import { outpostQuote } from './frontier'
import { science } from './curriculum'
import { buildings, numerals, schools, upgradeCost, upgradeTime } from './data'
import { live, type Cost, type Entity, type Good, type UpgradeOrder, type World } from './model'
import { logInstallation } from './notices'
import { fittings, fittingOptions, isFitting, replacesTier } from './fittingRules'
import { contents, isPlant, operational } from './production'

interface Upgrade extends UpgradeOrder {
  name: string
  level: number
  cost: Cost
  time: number
  blocked: string
}

function ordinaryOptions(b: Entity) {
  if (b.type === 'house') return ['houses']
  if (b.type === 'station') return ['garrison', 'outpost']
  if (b.type === 'storehouse') return ['storage']
  if (b.type === 'hall') return ['industrial', 'military']
  if (b.type === 'faithSchool') return []
  if (Object.hasOwn(schools, b.type)) return ['seats', 'tuition']
  if (isPlant(b)) return b.type === 'ironPlant' ? ['speed', 'yield', 'transmute'] : ['speed', 'yield']
  return []
}

// Includes confirmed local specializations for assignment and save validation.
export function options(b: Entity) {
  return [...ordinaryOptions(b), ...fittingOptions(b)]
}

const names: Record<string, string> = {
  houses: 'Larger houses',
  industrial: 'Industrial Science Hall',
  military: 'Military Science Hall',
  garrison: 'Garrison expansion',
  storage: 'Storehouse capacity',
  outpost: 'Military Faith Outpost',
  seats: 'Class capacity',
  universitySeats: 'Lecture Halls',
  universityTuition: 'Accelerated Instruction',
  militarySeats: 'Military classrooms',
  militaryTuition: 'Accelerated instruction',
  tuition: 'Faster training',
  speed: 'Processing speed',
  yield: 'Extraction efficiency',
  transmute: 'Transmutation',
}

export function improvementTech(b: Entity, key: string) {
  if (b.type === 'university') return key === 'seats' ? 'universitySeats' : 'universityTuition'
  if (b.type === 'militarySchool') return key === 'seats' ? 'militarySeats' : 'militaryTuition'
  return key === 'seats' ? 'schoolSeats' : key
}

export const upgradeLimit = (key: string) =>
  isFitting(key) ? 1 : key === 'transmute' || key === 'storage' ? 3 : ['houses', 'military', 'industrial', 'outpost'].includes(key) ? 1 : 2

const nextTier = (b: Entity, key: string) => (b.improvements?.[key] ?? 0) + 1

export function upgradeName(b: Entity, key: string, tier = nextTier(b, key)) {
  if (isFitting(key)) return fittings[key].name
  const name = names[improvementTech(b, key)] ?? names[key]
  return name + (upgradeLimit(key) > 1 ? ' ' + numerals[tier - 1] : '')
}

export function upgradeQuote(b: Entity, key: string, rank = nextTier(b, key)) {
  if (isFitting(key)) {
    const { cost, time, level } = fittings[key]
    return { cost, time, level }
  }
  if (key === 'outpost') return { cost: { Fe: 10, Cu: 6 }, time: 210, level: 2 }
  if (key === 'houses') return { cost: upgradeCost, time: upgradeTime, level: 2 }
  if (key === 'industrial' || key === 'military') return { cost: { Fe: 8, Cu: 4 }, time: 120, level: 2 }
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

// A higher tier needs every earlier tier installed or ahead of it. Only
// the active installation owns materials and reserves goods for delivery.
function plannedTier(b: Entity, key: string, ahead: UpgradeOrder[]) {
  return nextTier(b, key) + Number(b.upgrade === key) + ahead.filter((item) => item.key === key).length
}

const universityStudy = (id?: string) => !!id && science[id]?.branch === 'university'

// A permanent specialization cannot strand an active order or invalidate
// a returning student's personal queue. Shared progress survives switching.
export function universityConflict(w: World, hall: Entity) {
  if (universityStudy(hall.project) || universityStudy(hall.fallback))
    return 'Switch or finish University research in this hall first'
  if (hall.projectQueue?.some((p) => universityStudy(p.id)) || hall.juniorQueue?.some((p) => universityStudy(p.id)))
    return 'Finish or remove queued University research first'
  for (const dot of live(w, 'p')) {
    if (dot.post !== hall.id && dot.training?.post !== hall.id) continue
    if (universityStudy(dot.override) || universityStudy(dot.training?.override) ||
        dot.projectQueue?.some((p) => universityStudy(p.id)) ||
        dot.assignment?.actions.some((a) => a.kind === 'research' && !a.completed && universityStudy(a.project)))
      return 'Finish or clear individual University research orders first'
  }
  return ''
}

function upgradeIssue(w: World, b: Entity, key: string, tier: number, ahead: UpgradeOrder[], existing = false) {
  if (!b || !operational(b) || !ordinaryOptions(b).includes(key)) return 'Choose a compatible completed building'
  const branch = b.upgrade ?? b.branch ?? b.fit
  if (b.fit === 'retreat' || b.upgrade === 'retreat') return 'A Retreat cannot become a Tenement'
  if ((b.fit === 'overdrive' || b.upgrade === 'overdrive') && key === 'yield') return 'Overdrive needs four raw units'
  if ((b.fit === 'precision' || b.upgrade === 'precision') && key === 'speed') return 'Precision uses eight-second batches'
  if (b.type === 'hall' && branch && branch !== key) return 'This hall can have only one specialization'
  if (b.upgraded || b.branch || nextTier(b, key) > upgradeLimit(key)) return 'Fully upgraded'
  if (tier !== plannedTier(b, key, ahead)) return 'Keep upgrade tiers in order'
  if (tier > upgradeLimit(key))
    return ahead.some((item) => item.key === key) ? 'Already queued' : 'Upgrade in progress'
  const tech = improvementTech(b, key)
  if ((w.factions.p.levels[tech] ?? 0) < tier) return 'Research ' + upgradeName(b, key, tier) + ' first'
  // Previously authorized high-tier projects may finish on imported worlds.
  // Every new branch commitment must go through the explicit fit order.
  if (replacesTier(key, tier) && (!existing || b.fit || isFitting(b.upgrade)))
    return 'Confirm a permanent specialization instead'
  if (key === 'military') return universityConflict(w, b)
  if (ahead.length >= 3) return 'Queue full'
  return ''
}

export function canUpgrade(w: World, b: Entity, key = 'houses') {
  if (b?.upgrading) return 'Upgrade already in progress'
  return upgradeIssue(w, b, key, b ? nextTier(b, key) : 1, [])
}

export function upgrades(w: World, b: Entity): Upgrade[] {
  const ahead = b.upgradeQueue ?? []
  return ordinaryOptions(b).filter((key) => !replacesTier(key, plannedTier(b, key, ahead))).map((key) => {
    const next = plannedTier(b, key, ahead)
    const tier = Math.min(next, upgradeLimit(key))
    return {
      key, tier, name: upgradeName(b, key, tier),
      blocked: upgradeIssue(w, b, key, next, ahead),
      ...upgradeQuote(b, key, tier),
    }
  })
}

export function validUpgradeQueue(w: World, b: Entity, queue: UpgradeOrder[]) {
  return b.upgrading && Array.isArray(queue) && queue.length <= 3 &&
    queue.every((order, i) => order && !upgradeIssue(w, b, order.key, order.tier, queue.slice(0, i), true))
}

export function startUpgrade(w: World, b: Entity, key: string) {
  if ((key === 'military' || key === 'logistics') && universityStudy(b.temporaryProject)) delete b.temporaryProject
  b.upgrade = key
  b.materials = {}
  b.upgrading = true
  b.work = 0
  b.status = 'Waiting for materials'
  logInstallation(w, b, upgradeName(b, key))
}

// The queue is validated at entry, on every edit and on load. Technology
// and installed tiers cannot be lost during the lifetime of a building.
export function startQueuedUpgrade(w: World, b: Entity) {
  const order = b.upgradeQueue?.shift()
  if (!order) return
  if (!b.upgradeQueue?.length) delete b.upgradeQueue
  startUpgrade(w, b, order.key)
}

export function editUpgradeQueue(w: World, b: Entity, order: UpgradeOrder, move: number) {
  const queue = b?.upgradeQueue?.slice() ?? []
  const index = queue.findIndex((item) => item.key === order.key && item.tier === order.tier)
  if (index < 0 || ![-1, 0, 1].includes(move) || !queue[index + move]) return 'Choose a queued upgrade'
  const [item] = queue.splice(index, 1)
  if (move) queue.splice(index + move, 0, item)
  if (!validUpgradeQueue(w, b, queue)) return 'Keep upgrade tiers in order'
  if (queue.length) b.upgradeQueue = queue
  else delete b.upgradeQueue
  return ''
}

export function orderUpgrade(w: World, b: Entity, key: string, tier: number | undefined, queue: boolean) {
  if (typeof key !== 'string') return 'Choose an upgrade'
  if (queue) {
    if (!b?.upgrading) return 'Choose an upgrade in progress'
    const ahead = b.upgradeQueue ?? []
    if (tier === undefined) return 'Choose an upgrade tier'
    const issue = upgradeIssue(w, b, key, tier, ahead)
    if (issue) return issue
    b.upgradeQueue = [...ahead, { key, tier }]
  } else {
    const issue = canUpgrade(w, b, key)
    if (issue) return issue
    if (tier !== undefined && tier !== nextTier(b, key)) return 'Choose the next upgrade tier'
    startUpgrade(w, b, key)
  }
  return ''
}

export function finishUpgrade(b: Entity) {
  const key = b.upgrade!
  if (isFitting(key)) {
    b.fit = key
    if (key === 'precision' && b.productionMode === 'conserve') delete b.productionMode
    if (key === 'overdrive' || key === 'precision' || key === 'catalytic') {
      b.improvements ??= {}
      b.improvements[fittings[key].tech] = 2
    }
    if (key === 'tenement') b.upgraded = true
    if (key === 'retreat' || key === 'tenement' || key === 'logistics') b.name = fittings[key].name
  } else if (key === 'houses') {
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

const constructionQuote = (b: Entity) => b.frontier ? outpostQuote : buildings[b.type]
export const siteCost = (b: Entity): Cost => (b.upgrade ? upgradeQuote(b, b.upgrade).cost : constructionQuote(b).cost)
export const siteLevel = (b: Entity) => (b.upgrade ? upgradeQuote(b, b.upgrade).level : constructionQuote(b).level)
export const siteTime = (b: Entity) => (b.upgrade ? upgradeQuote(b, b.upgrade).time : constructionQuote(b).time)
export const siteStock = (b: Entity) => (b.upgrading ? b.materials! : b.inv)
export const needs = (b: Entity, g: Good) => Math.max(0, (siteCost(b)[g] ?? 0) - (siteStock(b)[g] ?? 0))
export const ready = (b: Entity) => contents(siteCost(b)).every((g) => !needs(b, g))
export const useful = (cargo: Cost, b: Entity) => contents(cargo).some((g) => cargo[g] && needs(b, g))
export function reserved(w: World, g: Good) {
  return live(w, 'p')
    .filter(activeSite)
    .reduce((sum, b) => sum + needs(b, g), 0)
}
