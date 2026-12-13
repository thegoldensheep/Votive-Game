import { assemblyDrain } from './economicHistory'
import { enoughTrials } from './ascension'
import {interference} from './gates'
import { understudies } from './careers'
import { Entity, Faction, type Good, World, live, log } from './model'
import { workAP } from './growth'
import { logProjectStart } from './notices'
import { activePrayer, faithMana, faithPonder, manaCap } from './faith'
import { godDrain } from './economy'
import { numerals, goods } from './data'
import { schoolOrder, staff, tickStaff } from './education'
import { tickSchools } from './admissions'
import { restoreDisplaced } from './displacement'
import { faith, science, type Branch } from './curriculum'
import { spells } from './divine'
import { spendStock, stored } from './production'
import {
  accepts, isHall, prerequisite, price, projectName, requirement, subject, crystalIssue, assignedTier, followsHall,
  laneFor, setQueue, switchedQueue, projectQueueOrder, skipProjectOrder, trimScientistQueue, crystalBudget, readyQueues, type Budget,
} from './projectQueue'
import {
  assignedScience, canSplit, finishNotes, type Researcher, researchProgress, resolveTeam, scientistProject,
} from './scienceTeam'
import { scientistCourses } from './university'
export { canSplit, scientistProject, scientistRate, teamPreview } from './scienceTeam'
import { maxEnergy, useEnergy } from './energy'

export { maxLevel, price, crystalBudget } from './projectQueue'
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

function rates(w: World, own: Entity[], onWork?: (dot: Entity, project: string) => void, relief = understudies(w, own)) {
  const f = w.factions.p
  const research = new Map<string, number>()
  const contributors = new Map<string, Researcher[]>()
  const teams = new Map<string, Entity[]>()
  let mana = 0,
    leader = 0,
    ponder = 0
  for (const dot of activePrayer(w, own, relief)) {
    onWork?.(dot, f.ponder)
    mana += faithMana(dot)
    ponder += faithPonder(dot)
    leader = Math.max(leader, dot.level)
  }
  for (const dot of relief.length ? own.concat(relief) : own) {
    if (dot.kind !== 'dot' || dot.owner !== f.id || !dot.seated || !dot.post || dot.mission) continue
    if (dot.dotType === 'scientist' && isHall(w.entities[dot.post])) {
      const team = teams.get(dot.post) ?? []
      team.push(dot)
      teams.set(dot.post, team)
    }
  }
  for (const [post, team] of teams) {
    for (const member of resolveTeam(w, w.entities[post], team)) {
      const { dot, project, rate } = member
      if (!project) continue
      const active = contributors.get(project) ?? []
      active.push(member)
      contributors.set(project, active)
      research.set(project, (research.get(project) ?? 0) + rate)
      onWork?.(dot, project)
    }
  }
  const prayer = prayerProject(w, leader)
  return { mana, leader, prayer, ponder: prayer ? ponder : 0, research, contributors }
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
// Show the amount actually withheld on the last tick, even on a final
// fractional installment. A newly loaded world shows the next payment.
const lastPayment = new WeakMap<World, {tick:number,amount:number}>()
export function manaFlow(w: World) {
  const generated = manaRate(w)
  const work = godDrain(w)
  const f=w.factions.p
  const gates = (f.gates?.filter((g) => g.active).length ?? 0)+(f.gates?.[0]?.active?interference(f,w.tick):0)
  const assembly = assemblyDrain(w)
  const recent=lastPayment.get(w)
  const repayment = recent?.tick===w.tick ? recent.amount : Math.min(generated / 2, (f.advanceDebt ?? 0) * 20)
  return { generated, work, gates, assembly, repayment, net: generated - work - gates - assembly - repayment }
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
  const hallCount: Record<Branch, number> = { basic: 0, university: 0, industrial: 0, military: 0, faith: 0 }
  const assignments = new Map<string, number>()
  const active = new Set<string | undefined>()
  if (kind === 'ponder') {
    active.add(f.ponder)
    active.add(prayer)
  } else
    for (const entity of own) {
      if (isHall(entity)) {
        hallCount.basic++
        if (accepts(entity, 'university')) hallCount.university++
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
      const branch = def.branch === 'university' ? 'a standard or Industrial' :
        def.branch === 'military' ? 'a Military' : 'an Industrial'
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

function payUnlock(w: World, item: Pick<Project, 'id' | 'level'>, automatic = false) {
  const fee = price(w, item.id, item.level)
  if (!fee) return true
  if (automatic && (crystalBudget(w).get(fee.crystal)?.free ?? Infinity) < fee.count) return false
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
    if (!payUnlock(w, item, automatic)) return 'Store crystals first'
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
    if (!payUnlock(w, item, automatic)) return 'Store crystals first'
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
  if (a === 'teamMode') {
    const hall = w.entities[p.target]
    if (!isHall(hall)) return 'Choose a completed Science Hall'
    if (p.mode !== 'split' && p.mode !== 'together') return 'Choose Together or Split'
    if (p.junior !== undefined && (p.mode !== 'split' || typeof p.junior !== 'string'))
      return 'Choose a Junior project for Split'
    if (p.mode === 'split' && !canSplit(w, hall, p.junior)) return 'Choose two projects this team can research'
    if (p.junior !== undefined) {
      const issue = researchOrder(w, { target: hall.id, slot: 'fallback', id: p.junior }, false)
      if (issue) return issue
    }
    hall.teamMode = p.mode
    return ''
  }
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
  if (a === 'skipProject') return skipProjectOrder(w, p)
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
      if (!payUnlock(w, item, automatic)) return 'Store crystals first'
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

type Choice = { id: string; level: number; cost: number; fee: ReturnType<typeof price> }

// Both dispatch and project starts use the same candidate. Never spend during
// a query. A tie keeps the earlier subject in curriculum order.
function automaticChoice(w: World, post: Entity, level: number, own: Entity[], budget?: Budget): Choice | undefined {
  const prayer = post.id === w.factions.p.temple
  // Temporary work may fill idle seats but may not jump ahead in a player's queue.
  const waiting = new Set<string>()
  for (const owner of own) {
    if (owner.assignment || (owner !== post && owner.post !== post.id)) continue
    for (const queue of [owner.projectQueue, owner.juniorQueue])
      for (const item of queue ?? []) waiting.add(item.id)
  }
  const eligible: Choice[] = []
  const f = w.factions.p
  for (const [id, def] of Object.entries(prayer ? faith : science)) {
    if (waiting.has(id) || (!prayer && !accepts(post, def.branch))) continue
    if (id === 'mastery' && f.age === 1 && f.levels.speed && enoughTrials(w)) continue
    const req = requirement(f, id, def)
    if (req.level > level || prerequisite(f, id, def, req.age)) continue
    eligible.push({ id, level: req.level, cost: req.cost, fee: price(w, id, req.level) })
  }
  eligible.sort((a, b) => a.cost - b.cost)
  // Let the first elective fit the team. Once any is learned, keep cheap
  // optional subjects from postponing available Ascension projects.
  if (!prayer && f.age === 1 && f.levels.university) {
    const first = !scientistCourses.some((id) => f.levels[id])
    const team = own.filter((d) => d.post === post.id && d.seated && !d.mission)
    const divided = post.teamMode === 'split' || team.some((d) => assignedScience(w, d))
    const course = team.length < 2 ? 'independentStudy' : divided ? 'crossDiscipline' : 'peerReview'
    const ongoing = first && scientistCourses.find((id) => f.progress[id] !== undefined ||
      own.some((e) => e.project === id || e.fallback === id || e.override === id || e.temporaryProject === id))
    const goals = first ? [ongoing || course] : ['education', 'industrial', 'speed']
    for (const id of goals) {
      const next = eligible.find((p) => p.id === id && !p.fee)
      if (next && (id !== 'speed' || !f.levels.speed)) return next
    }
  }
  const free = eligible.find((p) => !p.fee)
  if (free) return free
  // Idle work can use only the unreserved balance. If it needs a delivery,
  // don't stage a competing fee for a crystal the player is already saving.
  const reserved = budget ?? crystalBudget(w, own)
  const stock: Partial<Record<Good, number>> = {}
  return eligible.find(({ fee }) =>
    fee && (stock[fee.crystal] ??= reserved.get(fee.crystal)?.free ?? stored(w, fee.crystal, true)) >= fee.count)
    ?? eligible.find(({ fee }) => fee && !reserved.has(fee.crystal))
}

export function autoProjectBlocker(w: World, post: Entity, list: Project[]) {
  const own = live(w, 'p')
  const staff = post.id === w.factions.p.temple ? activePrayer(w, own) :
    own.filter((d) => d.kind === 'dot' && d.post === post.id && d.seated)
  if (isHall(post) && staff.length && !staff.some(followsHall))
    return 'Assign a scientist to follow hall projects or choose another research tier.'
  const prayer = post.id === w.factions.p.temple
  const available = vacancy(w, post, staff)
  if (!available?.level) return prayer ? 'Seat a worshipper at the Temple.' : 'Seat a scientist in this hall.'
  const next = automaticChoice(w, post, available.level, own)
  if (next) {
    const issue = next.fee && crystalIssue(w, next.fee)
    return issue ? projectName(next.id, w.factions.p.levels[next.id] ?? 0) + ' · ' + issue + '.' : ''
  }
  const remaining = list.filter((p) => !p.done && (prayer || accepts(post, p.branch))).sort((a, b) => a.cost - b.cost)
  const pending = remaining.find((p) => !p.blocked) ?? remaining[0]
  if (!pending) return 'All compatible projects are complete.'
  const fee = price(w, pending.id, pending.level)
  if (fee && crystalBudget(w, own).has(fee.crystal)) return 'Saving crystals for queued projects.'
  const obstacle = pending.blocked || 'Train a scientist to level ' + numerals[pending.level - 1]
  return pending.name + ' · ' + obstacle + '.'
}

function autoProject(w: World, post: Entity, staff: Entity[], own: Entity[]) {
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
  const next = automaticChoice(w, post, level, own)
  if (!next) return
  if (temporary) {
    if (!payUnlock(w, next, true)) return
    post.temporaryProject = next.id
    delete post.autoProjectAt
  } else {
    const order = prayer ? { id: next.id } : { id: next.id, target: post.id, slot: junior ? 'fallback' : 'primary' }
    if (cmdProgression(w, w.factions.p, track, order, true)) return
  }
  const name = projectName(next.id, w.factions.p.levels[next.id] ?? 0)
  logProjectStart(w, post, name, temporary ? 'temporary' : 'automatic', next.fee)
}

// A 5% bonus on a quarter point per second is 1/1600 point per tick.
const accrue = (value: number, rate: number) => Math.round(value * 1600 + rate * 80) / 1600

function contribute(w: World, own: Entity[], id: string, rate: number, members?: Researcher[]) {
  if (!id || !rate) return
  const f = w.factions.p
  const def = subject(id)!
  const { cost, rank, age } = requirement(f, id, def)
  if (prerequisite(f, id, def, age)) return
  f.progress[id] = members ? researchProgress(w, id, cost, members, rate) : accrue(f.progress[id] ?? 0, rate)
  if (f.progress[id] < cost) return
  // Keep spent energy unchanged when raising the group's maximum mid-shift.
  const spent = id === 'faithEnergy' ? own.filter((d) =>
    d.kind === 'dot' && d.dotType === 'faith' && d.energy !== undefined && d.rest === undefined
  ).map((d) => [d, maxEnergy(d, w) - d.energy!] as const) : []
  f.levels[id] = rank + 1
  for (const [d, used] of spent) d.energy = maxEnergy(d, w) - used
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

// Only processed crystals in the Temple or a Storehouse can fund research.
export function crystalNeeds(w: World): Partial<Record<Good, number>> {
  const own = live(w, 'p')
  const budget = crystalBudget(w, own)
  const totals: Partial<Record<Good, number>> = {}
  for (const [good, { required }] of budget) totals[good] = required
  const counted = new Set<string>()
  for (const post of own) {
    if (post.autoPaused || post.autoProjectAt === undefined || post.temporaryProject) continue
    const staff = post.id === w.factions.p.temple ? activePrayer(w, own) :
      own.filter((d) => d.kind === 'dot' && d.post === post.id && d.seated)
    const available = staff.length && vacancy(w, post, staff)
    if (!available) continue
    const next = automaticChoice(w, post, available.level, own, budget)
    if (!next?.fee || counted.has(next.id) || budget.has(next.fee.crystal) || !crystalIssue(w, next.fee)) continue
    counted.add(next.id)
    const { crystal, count } = next.fee
    totals[crystal] = (totals[crystal] ?? 0) + count
  }
  for (const good of Object.keys(totals) as Good[]) {
    const missing = totals[good]! - stored(w, good, true)
    if (missing > 0) totals[good] = missing
    else delete totals[good]
  }
  return totals
}

// The Temple and staffed halls get a full pass before any idle spending.
// If an earlier order has only a partial fee, later lanes can still start
// projects using other materials or resume tiers which were already paid.
function startQueued(w: World, seated: Map<string, Entity[]>) {
  let saving: Set<Good> | undefined
  let pending: Map<string, NonNullable<ReturnType<typeof price>>> | undefined
  for (const [postId, staff] of seated) {
    const post = w.entities[postId]
    if (post.autoPaused || (!post.projectQueue && !post.juniorQueue && !staff.some((d) => d.projectQueue))) continue
    for (const { lane, id, tier, level, fee, index, reserve } of readyQueues(w, post, staff)) {
      if (fee && reserve) {
        (pending ??= new Map()).set(id, fee)
        continue
      }
      if (fee && saving?.has(fee.crystal)) continue
      if (fee && pending?.size) {
        let required = fee.count
        for (const [project, held] of pending)
          if (project !== id && held.crystal === fee.crystal) required += held.count
        if (stored(w, fee.crystal, true) < required) continue
      }
      if (!payUnlock(w, { id, level })) {
        if (fee) (saving ??= new Set()).add(fee.crystal)
        continue
      }
      pending?.delete(id)
      setQueue(lane, lane.queue.filter((_, i) => i !== index))
      if (lane.dot) lane.dot.override = id
      else if (lane.junior) post.fallback = id
      else if (post.id === w.factions.p.temple) w.factions.p.ponder = id
      else post.project = id
      resetAutomation(post)
      logProjectStart(w, post, projectName(id, tier - 1), 'queued', fee)
    }
  }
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
  const relief = understudies(w, own)
  const praying = activePrayer(w, own, relief)
  if (praying.length) seated.set(f.temple, praying)
  for (const d of own) {
    // A graduate's old seat might have been taken while they studied.
    if (d.kind === 'dot' && d.projectQueue && !d.post && !d.training) trimScientistQueue(w, d)
    if (d.assignment) specialistStatus(w, d)
    if (!d.seated || !d.post || !isHall(w.entities[d.post])) continue
    const staff = seated.get(d.post)
    if (staff) staff.push(d)
    else seated.set(d.post, [d])
  }
  // Returning staff and newly delivered crystals take priority over
  // temporary work. Completion can free another slot in the same tick.
  startQueued(w, seated)
  const { mana, research, contributors, prayer, ponder } = rates(w, own, (d) => {
    const actor = w.entities[d.id]
    if (actor !== d && d.post) actor.status = 'Covering ' + w.entities[d.post].name
    workAP(actor, d.dotType === 'faith' ? 'pray' : 'research')
    useEnergy(actor)
  }, relief)
  if (mana) {
    // Gross prayer is a multiple of 0.5 mana/s. Eightieths exactly preserve
    // half a tick of that rate, even with simultaneous gate and work drains.
    const owed = Math.round((f.advanceDebt ?? 0) * 80)
    const payment = Math.min(owed, Math.round(mana * 2))
    if (payment) {
      lastPayment.set(w,{tick:w.tick,amount:payment/4})
      if (owed === payment) {
        delete f.advanceDebt
        log(w, 'Temple advance repaid · full prayer income restored', f.temple)
      } else f.advanceDebt = (owed - payment) / 80
    }
    f.charge = Math.min(manaCap(f), accrue(f.charge, mana - payment / 4))
    if (f.prayerWatch) {
      const d = praying.find(d => d.id === f.prayerWatch)
      if (d) {
        const flow = manaFlow(w)
        log(w, d.name + ' began praying · +' + faithMana(d) + ' mana/s gross · ' +
          Number(flow.net.toFixed(3)) + ' net · birth needs 8 mana', f.god, 'prayer')
        delete f.prayerWatch
      }
    }
  }
  if (f.prayerWatch && w.entities[f.prayerWatch]?.post !== f.temple) delete f.prayerWatch
  let finished = contribute(w, own, prayer, ponder)
  const completed: string[] = []
  for (const [id, rate] of research) {
    if (contribute(w, own, id, rate, contributors.get(id))) completed.push(id)
  }
  // Settle every project before releasing credit. A former contributor may
  // now be working at a different hall later in this same tick.
  if (completed.length) {
    finished = true
    for (const d of own) if (d.pendingNotes) for (const id of completed) finishNotes(d, id)
  }
  if (finished) startQueued(w, seated)
  for (const post of own)
    if (post.id === f.temple || isHall(post)) autoProject(w, post, seated.get(post.id) ?? [], own)
}
