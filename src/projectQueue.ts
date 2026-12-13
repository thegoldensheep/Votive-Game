import { live, type Entity, type Faction, type Good, type QueuedProject, type World } from './model'
import { activePrayer } from './faith'
import { faith, science, type Subject, type Branch } from './curriculum'
import { goods, numerals } from './data'
import { stored } from './production'
import { spells } from './spells'
import { dotName } from './military'

export function subject(id: string) {
  if (Object.hasOwn(science, id)) return science[id]
  if (Object.hasOwn(faith, id)) return faith[id]
}

export const maxLevel = (id: string) => subject(id)?.costs.length ?? 0
const label = (id: string) => subject(id)!.name || spells[id].name
export const projectName = (id: string, rank: number) =>
  label(id) + (maxLevel(id) > 1 ? ' ' + numerals[rank + Number(id === 'doctrine')] : '')
export const isHall = (b: Entity) =>
  b?.kind === 'building' && b.type === 'hall' && b.owner === 'p' && b.built && !b.dead
export const accepts = (hall: Pick<Entity, 'branch' | 'fit' | 'upgrade'>, branch: Branch) =>
  branch === 'university'
    ? hall.branch !== 'military' && hall.fit !== 'logistics' && hall.upgrade !== 'military' && hall.upgrade !== 'logistics'
    : branch === 'basic' || branch === hall.branch

export function requirement(f: Faction, id: string, def: Subject, rank = Math.min(f.levels[id] ?? 0, def.costs.length - 1)) {
  const level = def.levels[rank]
  const age = def.ages?.[rank] ?? def.age ?? (level > 2 ? 2 : 1)
  return { rank, level, age, cost: def.costs[rank] }
}

export function prerequisite(f: Faction, id: string, def: Subject, age: number) {
  if ((f.levels[id] ?? 0) >= def.costs.length) return 'Complete'
  if (f.age < age) return 'Reach Age ' + numerals[age - 1]
  const missing = def.requires?.find((key) => !f.levels[key])
  if (missing) return 'Requires ' + label(missing)
  if (id === 'faithInfinite' && (f.levels.faithEnergy !== 2 || f.levels.faithSleep !== 2))
    return 'Requires Energy Reserves II and Efficient Sleep II'
  return ''
}

export function price(w: World, id: string, level: number, rank = w.factions.p.levels[id] ?? 0) {
  const def = subject(id)!
  if (id === 'storage' && rank < 2) return
  const crystal = def.branch === 'industrial' && level >= 3 ? 'Orange' : def.crystal
  if (crystal && (rank !== (w.factions.p.levels[id] ?? 0) || w.factions.p.progress[id] === undefined))
    return { crystal, count: level === 4 ? 6 : 3 }
}

// Named tiers have priority over general hall duty. Recheck shared progress:
// another scientist may have finished a tier while this dot was away.
export function assignedTier(w: World, d: Entity, skill = d.level) {
  const plan = d.assignment
  const hall = d.post && w.entities[d.post]
  if (!plan || !hall || !isHall(hall) || plan.arriving) return
  const f = w.factions.p
  let best: Extract<typeof plan.actions[number], { kind: 'research' }> | undefined
  let fraction = -1
  for (const a of plan.actions) {
    if (a.kind !== 'research' || a.missing || a.completed || a.post !== hall.id) continue
    const def = science[a.project]
    if (!def || !accepts(hall, def.branch) || (f.levels[a.project] ?? 0) + 1 !== a.tier) continue
    const { level, age, cost } = requirement(f, a.project, def)
    if (skill < level || prerequisite(f, a.project, def, age) || price(w, a.project, level)) continue
    if (a.id === plan.activeActionId) return a
    const progress = (f.progress[a.project] ?? 0) / cost
    if (progress > fraction) {
      best = a
      fraction = progress
    }
  }
  return best
}

export const followsHall = (dot: Entity) => !dot.assignment ||
  dot.assignment.actions.some((a) => a.kind === 'hallDuty' && a.post === dot.post && !a.missing)

// A personal order always wins. For a hall follower, return all available
// choices in preference order so Split can try both seat arrangements.
export function researchChoices(w: World, dot: Entity, hall: Entity, skill: number, temporary: boolean, junior = hall.fallback) {
  if (hall.autoPaused || dot.dotType !== 'scientist') return []
  const f = w.factions.p
  if (dot.assignment) {
    const tier = assignedTier(w, dot, skill)
    if (tier) return [tier.project]
    if (!followsHall(dot) || dot.assignment.arriving) return []
  }
  const projects: string[] = []
  const personal = !dot.assignment && dot.override
  for (const id of [personal, hall.project, junior, temporary && hall.temporaryProject]) {
    if (!id || !Object.hasOwn(science, id)) continue
    const def = science[id]
    const { level, age } = requirement(f, id, def)
    if (dot.assignment && price(w, id, level)) continue
    if (skill < level || !accepts(hall, def.branch) || prerequisite(f, id, def, age)) continue
    if (id === personal) return [id]
    projects.push(id)
  }
  return projects
}

export function crystalIssue(w: World, fee: NonNullable<ReturnType<typeof price>>) {
  const missing = fee.count - stored(w, fee.crystal, true)
  if (missing <= 0) return ''
  const name = goods[fee.crystal]
  return 'Store ' + fee.count + ' ' + name + 's at the Temple or a Storehouse. ' +
    missing + ' more processed ' + name + (missing === 1 ? '' : 's') + ' needed'
}

// A scientist's personal orders travel with the scientist during class.
// Main, junior and personal orders remain independent of temporary assignments.
export function laneFor(w: World, post: Entity, dot?: Entity, junior = false) {
  const owner = dot ?? post
  const key = junior ? 'juniorQueue' : 'projectQueue'
  const active = dot ? dot.override : junior ? post.fallback :
    post.id === w.factions.p.temple ? w.factions.p.ponder : post.project
  return { post, dot, junior, owner, key, active, queue: owner[key] ?? [] } as const
}
type Lane = ReturnType<typeof laneFor>

export function setQueue(lane: Lane, queue: QueuedProject[]) {
  if (queue.length) lane.owner[lane.key] = queue
  else delete lane.owner[lane.key]
}

export function nextTier(w: World, lane: Lane, id: string) {
  return 1 + (w.factions.p.levels[id] ?? 0) + Number(lane.active === id) +
    lane.queue.filter((item) => item.id === id).length
}

export function queueIssue(w: World, lane: Lane, item: QueuedProject) {
  const { id, tier } = item
  const def = subject(id)
  if (!def || !Number.isInteger(tier) || tier <= 0 || tier > def.costs.length) return 'Choose an unfinished tier'
  const temple = lane.post.id === w.factions.p.temple
  if (temple ? def.branch !== 'faith' : !accepts(lane.post, def.branch)) return 'Choose a compatible building'
  if (tier !== nextTier(w, lane, id)) return 'Queue tiers in order'
  const { age } = requirement(w.factions.p, id, def, tier - 1)
  return prerequisite(w.factions.p, id, def, age)
}

// Recheck sequence after each move, removal, transfer or import. A later
// tier must always have a predecessor in this same queue or active slot.
function validOrders(w: World, lane: Lane, orders: QueuedProject[]) {
  return Array.isArray(orders) && orders.length <= 3 && orders.every((item, i) =>
    item && typeof item.id === 'string' && !queueIssue(w, { ...lane, queue: orders.slice(0, i) }, item))
}

function scientistLane(w: World, dot: Entity): Lane | undefined {
  const current = dot.post && w.entities[dot.post]
  if (current && isHall(current)) return laneFor(w, current, dot)
  const former = dot.training?.post && w.entities[dot.training.post]
  if (former && isHall(former)) return { ...laneFor(w, former, dot), active: dot.training?.override }
  const waiting = w.factions.p.displaced?.jobs.find((job) => job.dot === dot.id)
  if (waiting) return { ...laneFor(w, { ...dot, branch: waiting.branch }, dot), active: waiting.override }
}

export function validProjectQueues(w: World, e: Entity) {
  if (e.skipJunior !== undefined && ((w.revision ?? 0) < 12 || typeof e.skipJunior !== 'boolean' || !isHall(e))) return false
  if (e.skipProject !== undefined && ((w.revision ?? 0) < 12 || typeof e.skipProject !== 'boolean' || e.dead ||
    e.owner !== 'p' || !(isHall(e) || e.id === w.factions.p.temple || (e.kind === 'dot' && e.dotType === 'scientist'))))
    return false
  if (e.juniorQueue !== undefined && (!isHall(e) || !validOrders(w, laneFor(w, e, undefined, true), e.juniorQueue)))
    return false
  if (e.projectQueue === undefined) return true
  if (e.dead || e.owner !== 'p') return false
  const lane = e.id === w.factions.p.temple || isHall(e) ? laneFor(w, e) :
    e.kind === 'dot' && e.dotType === 'scientist' && scientistLane(w, e)
  return !!lane && validOrders(w, lane, e.projectQueue)
}

export function trimScientistQueue(w: World, dot: Entity) {
  if (!dot.projectQueue) return
  const lane = scientistLane(w, dot)
  if (!lane) {
    delete dot.projectQueue
    return
  }
  const remaining: QueuedProject[] = []
  for (const item of lane.queue)
    if (!queueIssue(w, { ...lane, queue: remaining }, item)) remaining.push(item)
  setQueue(lane, remaining)
}

// A direct switch promotes the selected entry if present. Keep the old
// tier in front of any successors so the player never loses a planned path.
export function switchedQueue(w: World, lane: Lane, id: string) {
  const { active, queue } = lane
  if (active === id) return queue
  const remaining = queue.filter((item) => item.id !== id || item.tier !== (w.factions.p.levels[id] ?? 0) + 1)
  if (active && remaining.some((item) => item.id === active))
    remaining.unshift({ id: active, tier: (w.factions.p.levels[active] ?? 0) + 1 })
  return remaining.length <= 3 ? remaining : undefined
}

export function editedQueue(w: World, lane: Lane, index: number, edit: string) {
  const queue = lane.queue.slice()
  if (!Number.isInteger(index) || !queue[index]) return
  if (edit === 'remove') queue.splice(index, 1)
  else {
    const other = edit === 'up' ? index - 1 : edit === 'down' ? index + 1 : -1
    if (!queue[other]) return
    ;[queue[index], queue[other]] = [queue[other], queue[index]]
  }
  return validOrders(w, lane, queue) ? queue : undefined
}

export function skipProjectOrder(w: World, p: Record<string, unknown>) {
  const post = typeof p.target === 'string' ? w.entities[p.target] : undefined
  const dot = typeof p.actor === 'string' ? w.entities[p.actor] : undefined
  if (typeof p.enabled !== 'boolean' || !post || !(isHall(post) || post.id === w.factions.p.temple) ||
      (p.slot !== undefined && p.slot !== 'primary' && p.slot !== 'fallback') ||
      (p.slot === 'fallback' && !isHall(post))) return 'Choose a research lane'
  if (p.actor !== undefined && (!dot || dot.dead || dot.kind !== 'dot' || dot.owner !== 'p' ||
      dot.dotType !== 'scientist' || dot.post !== post.id || !isHall(post) ||
      dot.assignment || p.slot === 'fallback')) return 'Choose an individual scientist at this hall'
  const owner = dot ?? post
  owner[p.slot === 'fallback' ? 'skipJunior' : 'skipProject'] = p.enabled
  return ''
}

export function projectQueueOrder(w: World, action: string, p: any) {
  if (typeof p.id !== 'string' || !subject(p.id) || !Number.isInteger(p.tier)) return 'Choose a project tier'
  const item: QueuedProject = { id: p.id, tier: p.tier }
  const branch = subject(item.id)!.branch
  if (p.slot !== undefined && p.slot !== 'primary' && p.slot !== 'fallback') return 'Choose a project slot'
  const junior = p.slot === 'fallback'
  const changes: Lane[] = []
  if (p.all === true) {
    if (action !== 'queueProject' || junior || p.actor !== undefined || p.target !== undefined || branch === 'faith')
      return 'Choose a main project for all halls'
    for (const hall of live(w, 'p')) {
      if (!isHall(hall) || !accepts(hall, branch)) continue
      const lane = laneFor(w, hall)
      if (nextTier(w, lane, p.id) <= p.tier) changes.push(lane)
    }
    if (!changes.length) return 'No compatible hall needs this tier'
  } else {
    const post = w.entities[p.target]
    if (!post || (!isHall(post) && post.id !== w.factions.p.temple)) return 'Choose the Temple or a completed Science Hall'
    if (junior && !isHall(post)) return 'Choose a Science Hall for junior work'
    const dot = p.actor === undefined ? undefined : w.entities[p.actor]
    if (p.actor !== undefined && (junior || !isHall(post) || !dot || dot.dead || dot.owner !== 'p' ||
      dot.kind !== 'dot' || dot.dotType !== 'scientist' || dot.post !== post.id)) return 'Choose a scientist at this hall'
    if (dot?.assignment) return 'Edit or clear this scientist’s assignment first'
    const lane = laneFor(w, post, dot, junior)
    if (action === 'editProjectQueue') {
      const old = lane.queue[p.index]
      if (!old || old.id !== p.id || old.tier !== p.tier) return 'Queue changed. Choose the project again'
      const updated = editedQueue(w, lane, p.index, p.edit)
      if (!updated) return 'Keep required tiers in order'
      setQueue(lane, updated)
      return ''
    }
    changes.push(lane)
  }
  for (const lane of changes) {
    const issue = queueIssue(w, lane, item)
    if (issue) return issue
    if (lane.queue.length >= 3) return 'Project queue full. Remove a waiting project first'
  }
  for (const lane of changes) {
    setQueue(lane, [...lane.queue, { ...item }])
    if (lane.post.temporaryProject === item.id) delete lane.post.temporaryProject
  }
  return ''
}

// Local staff matter even if another hall is contributing to the same tier.
// Higher-priority assignments reserve their qualified scientists first.
export function projectBlocker(w: World, lane: Lane, item: QueuedProject, staff: Entity[], checkStock = true) {
  const { id, tier } = item
  const def = subject(id)!
  const f = w.factions.p
  const { age, level } = requirement(f, id, def, tier - 1)
  const locked = prerequisite(f, id, def, age)
  if (locked) return locked
  const paid = checkStock && price(w, id, level, tier - 1)
  const missing = paid && crystalIssue(w, paid)
  if (missing) return missing
  const rank = numerals[level - 1]
  const ready = staff.filter((d) => d.seated && d.post === lane.post.id && d.level >= level)
  if (def.branch === 'faith') return ready.length ? '' : 'Seat a level ' + rank + ' worshipper at the Temple'
  if (lane.dot?.assignment) return 'Personal orders paused during assignment'
  if (lane.dot) return ready.includes(lane.dot) ? '' : 'Seat ' + dotName(w, lane.dot) + ' at level ' + rank + ' in this hall'
  if (!ready.length) return 'Seat a level ' + rank + ' scientist in this hall'
  if (lane.junior && lane.post.teamMode === 'split' && lane.post.project && lane.post.project !== id) {
    // In Split mode the main project only reserves one seat. Try each
    // eligible junior, keeping individual orders in both seats intact.
    const candidates = staff.filter((d) => d.seated && d.post === lane.post.id && !d.mission)
      .map((d) => researchChoices(w, d, lane.post, d.level, false, id))
    if (candidates.some((ids, i) => ids.includes(id) &&
      candidates.some((other, j) => i !== j && other.includes(lane.post.project!)))) return ''
  }
  const busy = (key: string | undefined, dot: Entity) => key && dot.level >= requirement(f, key, science[key]).level
  if (ready.some((dot) =>
    (dot.assignment ? followsHall(dot) && !assignedTier(w, dot) : !busy(dot.override, dot)) &&
    !(lane.junior && busy(lane.post.project, dot)))) return ''
  return 'Free a level ' + rank + ' scientist from ' + (lane.junior ? 'main or individual work' : 'individual work')
}

export const canSkip = (lane: Lane) => lane.junior ? lane.owner.skipJunior : lane.owner.skipProject

// Price the strict heads first, even when they have only part of a fee.
// A skipped item stays in position. Later tiers cannot leapfrog their predecessor.
export function queueCandidate(w: World, lane: Lane, staff: Entity[], strict = false) {
  // A running alternative occupies the lane but leaves the head's fee
  // protected. Strict lanes keep their original idle-only reservation.
  if (lane.post.autoPaused || (lane.active && !(strict && canSkip(lane)))) return
  const skip = !strict && canSkip(lane)
  for (let index = 0; index < (skip ? lane.queue.length : 1); index++) {
    const item = lane.queue[index]
    if (!item || item.tier !== (w.factions.p.levels[item.id] ?? 0) + 1 ||
        projectBlocker(w, lane, item, staff, false)) continue
    const { id, tier } = item
    const level = subject(id)!.levels[tier - 1]
    const fee = price(w, id, level)
    if (fee && skip) {
      if (crystalIssue(w, fee)) continue
      if (index > 0 && (crystalBudget(w).get(fee.crystal)?.free ?? Infinity) < fee.count) continue
    }
    return { lane, id, tier, level, fee, index }
  }
}

// Recheck readiness as each lane starts. An individual order can occupy
// the last available scientist before the hall's main or junior order.
export function* readyQueues(w: World, post: Entity, staff: Entity[], strict = false) {
  const lanes = staff.filter((d) => !d.assignment && d.projectQueue?.length).map((d) => laneFor(w, post, d))
  if (post.projectQueue?.length) lanes.push(laneFor(w, post))
  if (post.juniorQueue?.length) lanes.push(laneFor(w, post, undefined, true))
  for (const lane of lanes) {
    const candidate = queueCandidate(w, lane, staff, strict)
    if (!strict && canSkip(lane) && candidate?.index !== 0) {
      const head = queueCandidate(w, lane, staff, true)
      if (head?.fee) yield { ...head, reserve: true }
    }
    if (candidate) yield { ...candidate, reserve: false }
  }
}

export type Budget = Map<Good, { required: number; held: number; free: number }>

// Reservations are derived, so changing staff, removing an order or pausing
// the last eligible hall releases a fee immediately. A tier is paid only once.
export function crystalBudget(w: World, own = live(w, 'p')): Budget {
  const budget: Budget = new Map()
  if (!own.some((e) => e.projectQueue?.length || e.juniorQueue?.length)) return budget
  const counted = new Set<string>()
  for (const post of own) {
    if (post.autoPaused || (post.id !== w.factions.p.temple && !isHall(post))) continue
    const staff = post.id === w.factions.p.temple ? activePrayer(w, own) :
      own.filter((d) => d.kind === 'dot' && d.post === post.id && d.seated)
    for (const { id, fee } of readyQueues(w, post, staff, true)) {
      if (!fee || counted.has(id)) continue
      counted.add(id)
      const good = fee.crystal
      const entry = budget.get(good) ?? { required: 0, held: 0, free: stored(w, good, true) }
      const held = Math.min(fee.count, entry.free)
      entry.required += fee.count
      entry.held += held
      entry.free -= held
      budget.set(good, entry)
    }
  }
  return budget
}
