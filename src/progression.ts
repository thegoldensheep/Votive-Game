import { Entity, Faction, World, live, log } from './model'
import { faithMana, faithPonder, manaCap } from './faith'
import { godDrain } from './economy'
import { numerals, scienceRates, goods } from './data'
import { schoolOrder, staff, tickStaff } from './education'
import { tickSchools } from './admissions'
import { faith, science, type Subject, type Branch } from './curriculum'
import { spells } from './divine'
import { spendStock, stored } from './production'
import { useEnergy } from './energy'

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
  contributing: boolean
  availableHalls: number
  assignedHalls: number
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
  const age = def.ages?.[rank] ?? def.age ?? (level > 2 ? 2 : 1)
  return { rank, level, age, cost: def.costs[rank] }
}

function prerequisite(f: Faction, id: string, def: Subject, age: number) {
  if ((f.levels[id] ?? 0) >= def.costs.length) return 'Complete'
  if (f.age < age) return 'Reach Age ' + numerals[age - 1]
  const missing = def.requires?.find((key) => !f.levels[key])
  if (missing) return 'Requires ' + label(missing)
  if (id === 'faithInfinite' && (f.levels.faithEnergy !== 2 || f.levels.faithSleep !== 2))
    return 'Requires Energy Reserves II and Efficient Sleep II'
  return ''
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

function rates(w: World, own: Entity[], onWork?: (dot: Entity, project: string) => void) {
  const f = w.factions.p
  const research = new Map<string, number>()
  let mana = 0,
    leader = 0,
    ponder = 0
  for (const dot of own) {
    if (dot.kind !== 'dot' || dot.owner !== f.id || !dot.seated || !dot.post) continue
    if (dot.dotType === 'faith' && dot.post === f.temple) {
      onWork?.(dot, f.ponder)
      mana += faithMana(dot)
      ponder += faithPonder(dot)
      leader = Math.max(leader, dot.level)
    }
    if (dot.dotType === 'scientist') {
      const id = scientistProject(w, dot)
      if (id) {
        onWork?.(dot, id)
        research.set(id, (research.get(id) ?? 0) + scienceRates[f.levels.science ?? 0])
      }
    }
  }
  if (f.ponder && (!Object.hasOwn(faith, f.ponder) || leader < requirement(f, f.ponder, faith[f.ponder]).level))
    ponder = 0
  return { mana, leader, ponder, research }
}

// A hall can split its two seats between different studies. Show each local
// activity once, using the settlement's shared progress for the current rank.
export function researchBars(w: World, own: Entity[]) {
  const f = w.factions.p
  const bars = new Map<string, { id: string; fraction: number; stalled: boolean }[]>()
  function add(post: string, id: string | undefined, stalled: boolean) {
    if (!id) return
    const cost = subject(id)?.costs[f.levels[id] ?? 0]
    if (!cost) return
    const list = bars.get(post) ?? []
    if (list.some((bar) => bar.id === id)) return
    list.push({ id, fraction: (f.progress[id] ?? 0) / cost, stalled })
    bars.set(post, list)
  }
  const { ponder } = rates(w, own, (dot, id) => {
    if (dot.dotType === 'scientist') add(dot.post!, id, false)
  })
  add(f.temple, f.ponder, !ponder)
  for (const hall of own)
    if (isHall(hall) && !bars.has(hall.id)) add(hall.id, hall.project || hall.fallback, true)
  return bars
}

export const manaRate = (w: World) => rates(w, live(w, 'p')).mana
export function manaFlow(w: World) {
  const generated = manaRate(w)
  const work = godDrain(w)
  const gates = w.factions.p.gates?.filter((g) => g.active).length ?? 0
  return { generated, work, gates, net: generated - work - gates }
}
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
  const local = new Set<string>()
  const noteLocal = (dot: Entity, id: string) => {
    if (dot.post === hall?.id) local.add(id)
  }
  const { research, ponder, leader } = rates(w, own, hall ? noteLocal : undefined)
  const hallCount: Record<Branch, number> = { basic: 0, industrial: 0, military: 0, faith: 0 }
  const assignments = new Map<string, number>()
  const active = new Set<string | undefined>()
  if (kind === 'ponder') active.add(f.ponder)
  else
    for (const entity of own) {
      if (isHall(entity)) {
        hallCount.basic++
        if (entity.branch) hallCount[entity.branch]++
        if (entity.project) assignments.set(entity.project, (assignments.get(entity.project) ?? 0) + 1)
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
      if (!done && !hallCount.basic) blocked = 'Build a Science Hall'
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
    const availableHalls = blocked ? 0 : hallCount[def.branch]
    if (!blocked && kind === 'research' && (!availableHalls || (hall && !accepts(hall, def.branch)))) {
      const branch = def.branch === 'military' ? 'a Military' : 'an Industrial'
      blocked = (availableHalls ? 'Choose ' : 'Requires ') + branch + ' Science Hall'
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
      contributing: hall ? local.has(id) : rate > 0,
      availableHalls,
      assignedHalls: assignments.get(id) ?? 0,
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
  if (p.all === true) {
    if (p.actor !== undefined || p.target !== undefined || (p.slot !== undefined && p.slot !== 'primary'))
      return 'Choose a main project for all halls'
    const item = projects(w, 'research').find((item) => item.id === p.id)
    if (!item) return 'Unknown project'
    if (item.blocked) return item.blocked
    if (!payUnlock(w, item)) return 'Store crystals first'
    for (const hall of live(w, 'p')) {
      if (!isHall(hall) || !accepts(hall, item.branch)) continue
      hall.project = item.id
      delete hall.autoProjectAt
    }
    return ''
  }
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
  delete hall.autoProjectAt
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
    delete w.entities[f.temple].autoProjectAt
    return ''
  }
}

// Undefined means that another assignment already covers the vacancy. Zero
// means there is space, but nobody is seated and ready to start yet.
function autoLevel(w: World, own: Entity[], post: Entity) {
  const staff = own.filter((dot) => dot.kind === 'dot' && dot.post === post.id)
  if (post.id === w.factions.p.temple) {
    if (w.factions.p.ponder) return
    return Math.max(0, ...staff.filter((d) => d.seated).map((d) => d.level))
  }
  if (!isHall(post) || (post.project && post.fallback)) return
  const idle = staff.filter((d) => !scientistProject(w, d))
  if (staff.length && !idle.length) return
  // Inserting a main project would supersede an existing junior assignment.
  if (post.fallback && staff.some((d) => !d.override && scientistProject(w, d))) return
  return Math.max(0, ...idle.filter((d) => d.seated).map((d) => d.level))
}

function autoProject(w: World, own: Entity[], post: Entity) {
  const level = autoLevel(w, own, post)
  if (level === undefined) {
    delete post.autoProjectAt
    return
  }
  // A successful order clears the timer. Otherwise try again in five seconds.
  post.autoProjectAt = w.tick + 5 * 20
  if (!level) return
  const prayer = post.id === w.factions.p.temple
  const track = prayer ? 'ponder' : 'research'
  // Stable sort keeps curriculum order on ties. Only a player may spend
  // crystals, but previously paid unlocks can resume automatically.
  const next = projects(w, track, prayer ? undefined : post)
    .filter((p) => !p.blocked && p.level <= level && !price(w, p.id, p.level))
    .sort((a, b) => a.cost - b.cost)[0]
  if (!next) return
  const slot = post.project ? 'fallback' : 'primary'
  const order = prayer ? { id: next.id } : { id: next.id, target: post.id, slot }
  // Use the normal assignment checks without recording a player focus order.
  if (cmdProgression(w, w.factions.p, track, order)) return
  const place = prayer ? 'Temple' : 'Science Hall ' + (own.filter(isHall).indexOf(post) + 1)
  log(w, place + ' automatically started ' + next.name, post.id, 'autoProject')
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
  const affected = new Set<Entity>()
  if (prayer) {
    f.ponder = ''
    affected.add(w.entities[f.temple])
  } else {
    for (const e of own) {
      if (e.project === id || e.fallback === id) affected.add(e)
      if (e.override === id && e.post) affected.add(w.entities[e.post])
      if (e.training?.override === id && e.training.post) affected.add(w.entities[e.training.post])
      if (e.project === id) delete e.project
      if (e.fallback === id) delete e.fallback
      if (e.override === id) delete e.override
      if (e.training?.override === id) delete e.training.override
    }
  }
  for (const post of affected)
    if (autoLevel(w, own, post) !== undefined) post.autoProjectAt = w.tick + 30 * 20
  const name = label(id) + (def.costs.length > 1 ? ' ' + numerals[rank] : '')
  log(w, name + ' complete', prayer ? f.temple : undefined, prayer ? 'ponder' : 'research')
}

export function tickProgression(w: World) {
  const f = w.factions.p
  const own = live(w, f.id)
  tickStaff(w, own)
  tickSchools(w, own, scientistProject)
  const { mana, research, ponder } = rates(w, own, useEnergy)
  if (mana) f.charge = Math.min(manaCap(f), accrue(f.charge, mana))
  contribute(w, own, f.ponder, ponder)
  for (const [id, rate] of research) contribute(w, own, id, rate)
  for (const post of own)
    if (post.autoProjectAt !== undefined && post.autoProjectAt <= w.tick) autoProject(w, own, post)
}
