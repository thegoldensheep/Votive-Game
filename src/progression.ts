import { Entity, Faction, World, live, log } from './model'
import { numerals, faithRates, ponderRates, scienceRates, goods } from './data'
import { schoolOrder, staff, tickStaff } from './education'
import { tickSchools } from './admissions'
import { faith, science, type Subject, type Branch } from './curriculum'
import { spells } from './divine'
import { spendStock, stored } from './production'

export * from './education'
export { discoveries } from './curriculum'

type Track = 'research' | 'ponder'
export interface Project {
  id: string
  name: string
  description: string
  cost: number
  blocked: string
  done: boolean
  branch: Branch
  level: number
  age: number
  rate: number
  active: boolean
}

function subject(id: string) {
  if (Object.hasOwn(science, id)) return science[id]
  if (Object.hasOwn(faith, id)) return faith[id]
}

export const maxLevel = (id: string) => subject(id)?.costs.length ?? 0
const label = (id: string) => subject(id)!.name || spells[id].name
const isHall = (b: Entity) =>
  b?.kind === 'building' && b.type === 'hall' && b.owner === 'p' && b.built && !b.dead
const accepts = (hall: Entity, branch: Branch) => branch === 'basic' || branch === hall.branch

function requirement(f: Faction, id: string, def: Subject) {
  const rank = Math.min(f.levels[id] ?? 0, def.costs.length - 1)
  const level = def.levels[rank]
  const age = def.age ?? (level > 2 ? 2 : 1)
  return { rank, level, age, cost: def.costs[rank] }
}

function prerequisite(f: Faction, id: string, def: Subject, age: number) {
  if ((f.levels[id] ?? 0) >= def.costs.length) return 'Complete'
  if (f.age < age) return 'Reach Age ' + numerals[age - 1]
  const missing = def.requires?.find((key) => !f.levels[key])
  return missing ? 'Requires ' + label(missing) : ''
}

export function scientistProject(w: World, dot: Entity, skill = dot.level) {
  if (dot.dotType !== 'scientist' || !dot.post) return ''
  const hall = w.entities[dot.post]
  if (!isHall(hall)) return ''
  const f = w.factions.p
  for (const id of [dot.override, hall.project, hall.fallback]) {
    if (!id || !Object.hasOwn(science, id)) continue
    const def = science[id]
    const { level, age } = requirement(f, id, def)
    if (skill >= level && accepts(hall, def.branch) && !prerequisite(f, id, def, age)) return id
  }
  return ''
}

function rates(w: World, own: Entity[]) {
  const f = w.factions.p
  const research = new Map<string, number>()
  let mana = 0,
    leader = 0,
    ponder = 0
  for (const dot of own) {
    if (dot.kind !== 'dot' || !dot.seated || !dot.post) continue
    if (dot.dotType === 'faith' && dot.post === f.temple) {
      mana += faithRates[dot.level - 1]
      ponder += ponderRates[dot.level - 1]
      leader = Math.max(leader, dot.level)
    }
    if (dot.dotType === 'scientist') {
      const id = scientistProject(w, dot)
      if (id) research.set(id, (research.get(id) ?? 0) + scienceRates[f.levels.science ?? 0])
    }
  }
  if (f.ponder && (!Object.hasOwn(faith, f.ponder) || leader < requirement(f, f.ponder, faith[f.ponder]).level))
    ponder = 0
  return { mana, leader, ponder, research }
}

export const manaRate = (w: World) => rates(w, live(w, 'p')).mana
export const ponderRate = (w: World) => rates(w, live(w, 'p')).ponder
export const scienceRate = (w: World) =>
  Array.from(rates(w, live(w, 'p')).research.values()).reduce((sum, n) => sum + n, 0)

function price(w: World, id: string, level: number) {
  const def = subject(id)!
  const crystal = def.branch === 'industrial' && level >= 3 ? 'Orange' : def.crystal
  if (crystal && w.factions.p.progress[id] === undefined) return { crystal, count: level === 4 ? 6 : 3 }
}

export function projects(w: World, kind: Track, hall?: Entity): Project[] {
  const f = w.factions.p
  const own = live(w, 'p')
  const { research, ponder, leader } = rates(w, own)
  const halls = (hall ? [hall] : own).filter(isHall)
  const active = new Set<string | undefined>()
  if (kind === 'ponder') active.add(f.ponder)
  else
    for (const entity of own) {
      if (isHall(entity)) {
        active.add(entity.project)
        active.add(entity.fallback)
      } else if (entity.override) active.add(entity.override)
    }
  return Object.entries(kind === 'research' ? science : faith).map(([id, def]) => {
    const { rank, level, age, cost } = requirement(f, id, def)
    const done = (f.levels[id] ?? 0) >= def.costs.length
    const name = label(id) + (def.costs.length > 1 ? ' ' + numerals[rank] : '')
    let description =
      typeof def.description === 'string'
        ? def.description || spells[id].description
        : def.description(rank + 1)
    let blocked = prerequisite(f, id, def, age)
    if (kind === 'research') {
      if (!done && !halls.length) blocked = 'Build a Science Hall'
      if (!blocked && !halls.some((h) => accepts(h, def.branch)))
        blocked = 'Requires ' + (def.branch === 'military' ? 'a Military' : 'an Industrial') + ' Science Hall'
    } else {
      if (!blocked && level > 1 && leader < level)
        blocked = 'Seat a level ' + numerals[level - 1] + ' faith dot at the temple'
    }
    const fee = price(w, id, level)
    if (!done && fee) {
      const amount = fee.count + ' ' + goods[fee.crystal] + 's'
      description += ' Unlock for ' + amount + '.'
      if (!blocked && stored(w, fee.crystal, true) < fee.count) blocked = 'Store ' + amount + ' first'
    }
    const rate = kind === 'research' ? (research.get(id) ?? 0) : f.ponder === id ? ponder : 0
    return {
      id,
      name,
      description,
      cost,
      blocked,
      done,
      branch: def.branch,
      level,
      age,
      rate,
      active: active.has(id),
    }
  })
}

function payUnlock(w: World, item: Project) {
  const fee = price(w, item.id, item.level)
  if (!fee) return true
  if (!spendStock(w, { [fee.crystal]: fee.count }, true)) return false
  // A zero balance records the purchase even if switched before the next tick.
  w.factions.p.progress[item.id] = 0
  return true
}

function researchOrder(w: World, p: any) {
  const hall = p.target === undefined ? live(w, 'p').find(isHall) : w.entities[p.target]
  if (!hall || !isHall(hall)) return 'Choose a completed Science Hall'
  if (p.slot !== undefined && p.slot !== 'primary' && p.slot !== 'fallback') return 'Unknown project slot'
  const dot = p.actor === undefined ? undefined : w.entities[p.actor]
  if (
    p.actor !== undefined &&
    (!dot ||
      dot.dead ||
      dot.kind !== 'dot' ||
      dot.post !== hall.id ||
      dot.dotType !== 'scientist' ||
      dot.owner !== 'p')
  )
    return 'Choose a scientist at this hall'
  if (p.id !== '') {
    const item = projects(w, 'research', hall).find((item) => item.id === p.id)
    if (!item) return 'Unknown project'
    if (item.blocked) return item.blocked
    if (dot && dot.level < item.level) return 'Train this scientist to level ' + numerals[item.level - 1]
    if (!payUnlock(w, item)) return 'Store crystals first'
  }
  if (dot) dot.override = p.id
  else if (p.slot === 'fallback') hall.fallback = p.id
  else hall.project = p.id
  return ''
}

export function cmdProgression(w: World, f: Faction, a: string, p: any): string | undefined {
  if (a === 'schoolAuto' || a === 'schoolQueue') return schoolOrder(w, f, a, p)
  if (a === 'assign' || a === 'release') return staff(w, f, a, p)
  if (a === 'research') return researchOrder(w, p)
  if (a === 'ponder') {
    if (p.id !== '') {
      const item = projects(w, a).find((item) => item.id === p.id)
      if (!item) return 'Unknown project'
      if (item.blocked) return item.blocked
      if (!payUnlock(w, item)) return 'Store crystals first'
    }
    f.ponder = p.id
    return ''
  }
}

const accrue = (value: number, rate: number) => (Math.round(value * 40) + rate * 2) / 40

function contribute(w: World, own: Entity[], id: string, rate: number) {
  if (!id || !rate) return
  const f = w.factions.p
  const def = subject(id)!
  const { cost, rank, age } = requirement(f, id, def)
  if (prerequisite(f, id, def, age)) return
  f.progress[id] = accrue(f.progress[id] ?? 0, rate)
  if (f.progress[id] < cost) return
  f.levels[id] = rank + 1
  delete f.progress[id]
  const prayer = def.branch === 'faith'
  if (prayer) f.ponder = ''
  else
    for (const e of own) {
      if (e.project === id) delete e.project
      if (e.fallback === id) delete e.fallback
      if (e.override === id) delete e.override
      if (e.training?.override === id) delete e.training.override
    }
  const name = label(id) + (def.costs.length > 1 ? ' ' + numerals[rank] : '')
  log(w, name + ' complete', prayer ? f.temple : undefined, prayer ? 'ponder' : 'research')
}

export function tickProgression(w: World) {
  const f = w.factions.p
  const own = live(w, f.id)
  tickStaff(w, own)
  tickSchools(w, own, scientistProject)
  const { mana, research, ponder } = rates(w, own)
  if (mana) f.charge = Math.min(100, accrue(f.charge, mana))
  contribute(w, own, f.ponder, ponder)
  for (const [id, rate] of research) contribute(w, own, id, rate)
}
