import {interference} from './gates'
import { scienceBonus, understudies } from './careers'
import { Entity, Faction, World, live, log } from './model'
import { logProjectStart } from './notices'
import { faithMana, faithPonder, manaCap } from './faith'
import { godDrain } from './economy'
import { numerals, scienceRates, goods } from './data'
import { schoolOrder, staff, tickStaff } from './education'
import { tickSchools } from './admissions'
import { restoreDisplaced } from './displacement'
import { faith, science, type Branch } from './curriculum'
import { spells } from './divine'
import { spendStock } from './production'
import {
  accepts, isHall, prerequisite, price, projectName, requirement, subject, crystalIssue, assignedTier, followsHall,
  laneFor, setQueue, switchedQueue, projectQueueOrder, trimScientistQueue, projectBlocker,
} from './projectQueue'
import { useEnergy } from './energy'

export { maxLevel, price } from './projectQueue'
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

// A temporary project must never hide the assignment that a scientist needs
// to train for, or take priority over a returning contributor's orders.
function assignedScience(w: World, dot: Entity, skill = dot.level, temporary = false) {
  if (dot.dotType !== 'scientist' || !dot.post) return ''
  const hall = w.entities[dot.post]
  if (!isHall(hall) || hall.autoPaused) return ''
  const f = w.factions.p
  if (dot.assignment) {
    const tier = assignedTier(w, dot, skill)
    if (tier) return tier.project
    if (!followsHall(dot) || dot.assignment.arriving) return ''
  }
  for (const id of [!dot.assignment && dot.override, hall.project, hall.fallback, temporary && hall.temporaryProject]) {
    if (!id || !Object.hasOwn(science, id)) continue
    const def = science[id]
    const { level, age } = requirement(f, id, def)
    if (dot.assignment && price(w, id, level)) continue
    if (skill >= level && accepts(hall, def.branch) && !prerequisite(f, id, def, age)) return id
  }
  return ''
}

export function scientistProject(w: World, dot: Entity, skill = dot.level) {
  return assignedScience(w, dot, skill, true)
}

function prayerProject(w: World, leader: number, temporary = true) {
  const f = w.factions.p
  const temple = w.entities[f.temple]
  if (temple.autoPaused) return ''
  for (const id of [f.ponder, temporary && temple.temporaryProject]) {
    if (!id || !Object.hasOwn(faith, id)) continue
    const { level, age } = requirement(f, id, faith[id])
    if (leader >= level && !prerequisite(f, id, faith[id], age)) return id
  }
  return ''
}

function rates(w: World, own: Entity[], onWork?: (dot: Entity, project: string) => void) {
  const f = w.factions.p
  const research = new Map<string, number>()
  let mana = 0,
    leader = 0,
    ponder = 0
  const relief = understudies(w, own)
  for (const dot of relief.length ? own.concat(relief) : own) {
    if (dot.kind !== 'dot' || dot.owner !== f.id || !dot.seated || !dot.post || dot.mission) continue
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
        research.set(id, (research.get(id) ?? 0) + scienceRates[f.levels.science ?? 0] + scienceBonus(dot, id, f))
      }
    }
  }
  const prayer = prayerProject(w, leader)
  return { mana, leader, prayer, ponder: prayer ? ponder : 0, research }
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
  const { prayer } = rates(w, own, (dot, id) => {
    if (dot.dotType === 'scientist') add(dot.post!, id, false)
  })
  add(f.temple, prayer || f.ponder, !prayer)
  for (const hall of own)
    if (isHall(hall) && !bars.has(hall.id)) add(hall.id, hall.project || hall.fallback, true)
  return bars
}

export const manaRate = (w: World) => rates(w, live(w, 'p')).mana
export function manaFlow(w: World) {
  const generated = manaRate(w)
  const work = godDrain(w)
  const f=w.factions.p
  const gates = (f.gates?.filter((g) => g.active).length ?? 0)+(f.gates?.[0]?.active?interference(f,w.tick):0)
  return { generated, work, gates, net: generated - work - gates }
}
export const ponderRate = (w: World) => rates(w, live(w, 'p')).ponder
export const scienceRate = (w: World) =>
  Array.from(rates(w, live(w, 'p')).research.values()).reduce((sum, n) => sum + n, 0)

export function projects(w: World, kind: Track, hall?: Entity): Project[] {
  const f = w.factions.p
  const own = live(w, 'p')
  const local = new Set<string>()
  const noteLocal = (dot: Entity, id: string) => {
    if (dot.post === hall?.id) local.add(id)
  }
  const { research, ponder, prayer, leader } = rates(w, own, hall ? noteLocal : undefined)
  const hallCount: Record<Branch, number> = { basic: 0, industrial: 0, military: 0, faith: 0 }
  const assignments = new Map<string, number>()
  const active = new Set<string | undefined>()
  if (kind === 'ponder') {
    active.add(f.ponder)
    active.add(prayer)
  } else
    for (const entity of own) {
      if (isHall(entity)) {
        hallCount.basic++
        if (entity.branch) hallCount[entity.branch]++
        if (entity.project) assignments.set(entity.project, (assignments.get(entity.project) ?? 0) + 1)
        active.add(entity.project)
        active.add(entity.fallback)
        active.add(entity.temporaryProject)
      } else if (entity.assignment && entity.dotType === 'scientist') {
        active.add(assignedTier(w, entity)?.project)
      } else if (entity.override) active.add(entity.override)
    }
  return Object.entries(kind === 'research' ? science : faith).map(([id, def]) => {
    const { rank, level, age, cost } = requirement(f, id, def)
    const done = (f.levels[id] ?? 0) >= def.costs.length
    const name = projectName(id, rank)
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
      if (!blocked) blocked = crystalIssue(w, fee)
    }
    const availableHalls = blocked ? 0 : hallCount[def.branch]
    if (!blocked && kind === 'research' && (!availableHalls || (hall && !accepts(hall, def.branch)))) {
      const branch = def.branch === 'military' ? 'a Military' : 'an Industrial'
      blocked = (availableHalls ? 'Choose ' : 'Requires ') + branch + ' Science Hall'
    }
    const rate = kind === 'research' ? (research.get(id) ?? 0) : prayer === id ? ponder : 0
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

function payUnlock(w: World, item: Pick<Project, 'id' | 'level'>) {
  const fee = price(w, item.id, item.level)
  if (!fee) return true
  if (!spendStock(w, { [fee.crystal]: fee.count }, true)) return false
  // A zero balance records the purchase even if switched before the next tick.
  w.factions.p.progress[item.id] = 0
  return true
}

function resetAutomation(post: Entity, paused = false) {
  delete post.autoProjectAt
  delete post.temporaryProject
  if (paused) post.autoPaused = true
  else delete post.autoPaused
}

const switchIssue = 'Remove a queued tier first to keep this project ahead of its next tier'

function researchOrder(w: World, p: any, automatic: boolean) {
  if (p.all === true) {
    if (p.actor !== undefined || p.target !== undefined || (p.slot !== undefined && p.slot !== 'primary'))
      return 'Choose a main project for all halls'
    const item = projects(w, 'research').find((item) => item.id === p.id)
    if (!item) return 'Unknown project'
    if (item.blocked) return item.blocked
    const changes = live(w, 'p').filter((b) => isHall(b) && accepts(b, item.branch)).map((post) => {
      const lane = laneFor(w, post)
      return { lane, queue: switchedQueue(w, lane, item.id) }
    })
    if (changes.some((entry) => !entry.queue)) return switchIssue
    if (!payUnlock(w, item)) return 'Store crystals first'
    for (const { lane, queue } of changes) {
      const hall = lane.post
      setQueue(lane, queue!)
      if (hall.project !== item.id) logProjectStart(w, hall, item.name, 'manual')
      hall.project = item.id
      resetAutomation(hall)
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
  if (dot?.assignment) return 'Edit or clear this scientist’s assignment first'
  const lane = laneFor(w, hall, dot, !dot && p.slot === 'fallback')
  const queue = switchedQueue(w, lane, p.id)
  if (!queue) return switchIssue
  if (p.id !== '') {
    const item = projects(w, 'research', hall).find((item) => item.id === p.id)
    if (!item) return 'Unknown project'
    if (item.blocked) return item.blocked
    if (dot && dot.level < item.level) return 'Train this scientist to level ' + numerals[item.level - 1]
    if (!payUnlock(w, item)) return 'Store crystals first'
    if (!automatic) logProjectStart(w, hall, item.name, 'manual')
  }
  setQueue(lane, queue)
  if (dot) dot.override = p.id
  else if (p.slot === 'fallback') hall.fallback = p.id
  else hall.project = p.id
  resetAutomation(hall, !dot && p.slot !== 'fallback' && p.id === '')
  return ''
}

export function cmdProgression(w: World, f: Faction, a: string, p: any, automatic = false): string | undefined {
  if (a === 'projectAuto') {
    const post = w.entities[p.target]
    if (!post || (!isHall(post) && post.id !== f.temple) || typeof p.enabled !== 'boolean')
      return 'Choose the Temple or a completed Science Hall'
    resetAutomation(post, !p.enabled)
    return ''
  }
  if (a === 'schoolAuto' || a === 'schoolQueue') return schoolOrder(w, f, a, p)
  if (a === 'assign' || a === 'release') {
    const issue = staff(w, f, a, p)
    if (!issue) trimScientistQueue(w, w.entities[p.actor])
    return issue
  }
  if (a === 'queueProject' || a === 'editProjectQueue') return projectQueueOrder(w, a, p)
  if (a === 'research') return researchOrder(w, p, automatic)
  if (a === 'ponder') {
    const lane = laneFor(w, w.entities[f.temple])
    const queue = switchedQueue(w, lane, p.id)
    if (!queue) return switchIssue
    if (p.id !== '') {
      const item = projects(w, a).find((item) => item.id === p.id)
      if (!item) return 'Unknown project'
      if (item.blocked) return item.blocked
      if (!payUnlock(w, item)) return 'Store crystals first'
      if (!automatic) logProjectStart(w, w.entities[f.temple], item.name, 'manual')
    }
    setQueue(lane, queue)
    f.ponder = p.id
    resetAutomation(w.entities[f.temple], p.id === '')
    return ''
  }
}

const autoDelay = 15 * 20
const retryDelay = 5 * 20

// Resolve orders first. A spare slot is safe to fill only if doing so cannot
// displace existing work. A stalled selection gets a temporary substitute.
function vacancy(w: World, post: Entity, staff: Entity[]) {
  if (post.id === w.factions.p.temple) {
    const level = Math.max(0, ...staff.map((d) => d.level))
    if (prayerProject(w, level, false)) return
    return { level, temporary: !!w.factions.p.ponder || !!post.projectQueue?.length, junior: false }
  }
  const idle = staff.filter((d) => followsHall(d) && !assignedScience(w, d))
  if (!idle.length) return
  const junior = !!post.project && staff.some((d) => assignedScience(w, d) === post.project)
  const temporary = !!post.fallback || (!!post.project && !junior) || !!post.projectQueue?.length ||
    !!post.juniorQueue?.length || idle.some((d) => !d.assignment && (!!d.override || !!d.projectQueue?.length))
  return { level: Math.max(...idle.map((d) => d.level)), temporary, junior }
}

function automaticChoice(w: World, post: Entity, level: number, list: Project[]) {
  const prayer = post.id === w.factions.p.temple
  if (!level) return { reason: prayer ? 'Seat a worshipper at the Temple.' : 'Seat a scientist in this hall.' }
  // Stable sorting breaks ties by curriculum order. Never buy an unlock
  // automatically. Previously paid projects can resume without another fee.
  const remaining = list.filter((p) => !p.done && (prayer || accepts(post, p.branch))).sort((a, b) => a.cost - b.cost)
  // Temporary work may fill idle seats but may not jump ahead in a player's queue.
  const waiting = new Set<string>()
  for (const owner of live(w, 'p')) {
    if (owner.assignment || (owner !== post && owner.post !== post.id)) continue
    for (const queue of [owner.projectQueue, owner.juniorQueue])
      for (const item of queue ?? []) waiting.add(item.id)
  }
  const eligible = remaining.filter((p) => !p.blocked && p.level <= level && !waiting.has(p.id))
  const next = eligible.find((p) => !price(w, p.id, p.level))
  if (next) return { next, reason: '' }
  const manual = eligible[0]
  if (manual) {
    const fee = price(w, manual.id, manual.level)!
    return { reason: 'Start ' + manual.name + ' manually to spend ' + fee.count + ' ' + goods[fee.crystal] + 's.' }
  }
  const pending = remaining.find((p) => !p.blocked) ?? remaining[0]
  if (!pending) return { reason: 'All compatible projects are complete.' }
  const obstacle = pending.blocked || 'Train a scientist to level ' + numerals[pending.level - 1]
  return { reason: pending.name + ' · ' + obstacle + '.' }
}

export function autoProjectBlocker(w: World, post: Entity, list: Project[]) {
  const staff = live(w, 'p').filter((d) => d.kind === 'dot' && d.post === post.id && d.seated)
  if (isHall(post) && staff.length && !staff.some(followsHall))
    return 'Assign a scientist to follow hall projects or choose another research tier.'
  const available = vacancy(w, post, staff)
  return automaticChoice(w, post, available?.level ?? 0, list).reason
}

function autoProject(w: World, post: Entity, staff: Entity[]) {
  if (post.autoPaused) return
  if (!staff.length) {
    if (post.autoProjectAt !== undefined && post.autoProjectAt <= w.tick)
      post.autoProjectAt = w.tick + retryDelay
    return
  }
  const available = vacancy(w, post, staff)
  if (!available) {
    if (post.autoProjectAt !== undefined || post.temporaryProject) resetAutomation(post)
    return
  }
  const { level, temporary, junior } = available
  const prayer = post.id === w.factions.p.temple
  if (post.temporaryProject) {
    if (prayer ? prayerProject(w, level) : staff.some((d) => scientistProject(w, d) === post.temporaryProject))
      return
    delete post.temporaryProject
  }
  // Count the current idle tick. Completion itself is a working tick and
  // schedules the full 300-tick wait in contribute().
  post.autoProjectAt ??= w.tick + autoDelay - 1
  if (post.autoProjectAt > w.tick) return
  post.autoProjectAt = w.tick + retryDelay
  const track = prayer ? 'ponder' : 'research'
  const list = projects(w, track, prayer ? undefined : post)
  const { next } = automaticChoice(w, post, level, list)
  if (!next) return
  if (temporary) {
    post.temporaryProject = next.id
    delete post.autoProjectAt
  } else {
    const order = prayer ? { id: next.id } : { id: next.id, target: post.id, slot: junior ? 'fallback' : 'primary' }
    if (cmdProgression(w, w.factions.p, track, order, true)) return
  }
  logProjectStart(w, post, next.name, temporary ? 'temporary' : 'automatic')
}

// A quarter point per second is one eightieth per simulation tick.
const accrue = (value: number, rate: number) => (Math.round(value * 80) + rate * 4) / 80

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
  // Completion is settlement-wide, including plans at paused halls and
  // absent scientists' personal orders. Never roll an order to a new tier.
  for (const owner of own) {
    if (owner.assignment) {
      for (const a of owner.assignment.actions) {
        if (a.kind !== 'research' || a.project !== id || a.tier !== rank + 1 || a.missing) continue
        a.completed = true
        if (owner.assignment.activeActionId === a.id) delete owner.assignment.activeActionId
      }
    }
    for (const key of ['projectQueue', 'juniorQueue'] as const) {
      if (!owner[key]) continue
      const remaining = owner[key].filter((entry) => entry.id !== id || entry.tier !== rank + 1)
      if (remaining.length) owner[key] = remaining
      else delete owner[key]
    }
  }
  for (const job of f.displaced?.jobs ?? []) if (job.override === id) delete job.override
  const prayer = def.branch === 'faith'
  const affected = new Set<Entity>()
  if (prayer) {
    if (f.ponder === id) f.ponder = ''
    delete w.entities[f.temple].temporaryProject
    affected.add(w.entities[f.temple])
  } else {
    for (const e of own) {
      if (e.project === id || e.fallback === id || e.temporaryProject === id) affected.add(e)
      if (e.temporaryProject === id) delete e.temporaryProject
      if (e.override === id && e.post) affected.add(w.entities[e.post])
      if (e.training?.override === id && e.training.post) affected.add(w.entities[e.training.post])
      if (e.project === id) delete e.project
      if (e.fallback === id) delete e.fallback
      if (e.override === id) delete e.override
      if (e.training?.override === id) delete e.training.override
    }
  }
  for (const post of affected)
    if (!post.autoPaused && !post.temporaryProject) post.autoProjectAt ??= w.tick + autoDelay
  const name = projectName(id, rank)
  log(w, name + ' complete', prayer ? f.temple : undefined, prayer ? 'ponder' : 'research')
  return true
}

function startQueued(w: World, post: Entity, staff: Entity[]) {
  if (post.autoPaused || !staff.length) return
  function start(lane: ReturnType<typeof laneFor>) {
    const item = lane.queue[0]
    if (lane.active || !item || projectBlocker(w, lane, item, staff)) return
    const { id, tier } = item
    if (tier !== (w.factions.p.levels[id] ?? 0) + 1) return
    const level = subject(id)!.levels[tier - 1]
    if (!payUnlock(w, { id, level })) return
    setQueue(lane, lane.queue.slice(1))
    if (lane.dot) lane.dot.override = id
    else if (lane.junior) post.fallback = id
    else if (post.id === w.factions.p.temple) w.factions.p.ponder = id
    else post.project = id
    resetAutomation(post)
    logProjectStart(w, post, projectName(id, tier - 1), 'queued')
  }
  for (const dot of staff) if (!dot.assignment && dot.projectQueue?.length) start(laneFor(w, post, dot))
  if (post.projectQueue?.length) start(laneFor(w, post))
  if (post.juniorQueue?.length) start(laneFor(w, post, undefined, true))
}

// Resolve the displayed action during the simulation, never from render-time
// rate queries. Deployment, sleep and return trips own their own statuses.
function specialistStatus(w: World, d: Entity) {
  const plan = d.assignment
  if (!plan || !d.post || d.dotType === 'worker' || d.gathering) return
  if (!d.seated || plan.arriving) {
    delete plan.activeActionId
    return
  }
  const post = w.entities[d.post]
  if (d.dotType === 'scientist') {
    const project = scientistProject(w, d)
    if (project) {
      plan.activeActionId = assignedTier(w, d)?.id ?? plan.actions.find((a) => a.kind === 'hallDuty')?.id
      d.status = 'Researching ' + projectName(project, w.factions.p.levels[project] ?? 0)
    } else {
      delete plan.activeActionId
      d.status = post.autoPaused ? 'Hall projects paused' :
        plan.actions.every((a) => a.completed) ? 'Assigned projects complete' : 'Waiting for an eligible project'
    }
    return
  }
  const kind = post.type === 'temple' ? 'pray' : 'stationDuty'
  plan.activeActionId = plan.actions.find((a) => a.kind === kind && a.post === d.post && !a.missing)?.id
  if (!plan.activeActionId && plan.actions.every((a) => a.missing))
    d.status = 'Assignment needs a replacement supply source'
}

export function tickProgression(w: World) {
  const f = w.factions.p
  const own = live(w, f.id)
  tickStaff(w, own)
  restoreDisplaced(w)
  tickSchools(w, own, assignedScience)
  const seated = new Map<string, Entity[]>()
  for (const d of own) {
    // A graduate's old seat might have been taken while they studied.
    if (d.kind === 'dot' && d.projectQueue && !d.post && !d.training) trimScientistQueue(w, d)
    if (d.assignment) specialistStatus(w, d)
    if (!d.seated || !d.post || (d.post !== f.temple && !isHall(w.entities[d.post]))) continue
    const staff = seated.get(d.post)
    if (staff) staff.push(d)
    else seated.set(d.post, [d])
  }
  // Returning staff and newly delivered crystals take priority over
  // temporary work. Completion can free another slot in the same tick.
  for (const [id, staff] of seated) startQueued(w, w.entities[id], staff)
  const { mana, research, prayer, ponder } = rates(w, own, (d) => {
    const actor = w.entities[d.id]
    if (actor !== d && d.post) actor.status = 'Covering ' + w.entities[d.post].name
    useEnergy(actor)
  })
  if (mana) f.charge = Math.min(manaCap(f), accrue(f.charge, mana))
  let finished = contribute(w, own, prayer, ponder)
  for (const [id, rate] of research) if (contribute(w, own, id, rate)) finished = true
  for (const post of own)
    if (post.id === f.temple || isHall(post)) {
      const staff = seated.get(post.id) ?? []
      if (finished) startQueued(w, post, staff)
      autoProject(w, post, staff)
    }
}
