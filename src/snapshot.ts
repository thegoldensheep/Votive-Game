import { validTotals } from './campaignHistory'
import { validHistory } from './economicHistory'
import { validRest } from './energy'
import { validNext, migrateNext } from './next'
import { validProductionState } from './production'
import { migrateTrade13 } from './trade'
import { capacity } from './economy'
import { validGrowth } from './growth'
import { initWork, migrateCampaign9, migrateCombat9, validWork } from './campaign'
import { migrateTrade9 } from './trade'
import { migrateLogistics9, validNetwork } from './network'
import {validFitting} from './fittings'
import {validCareer} from './careers'
import { dist, type Entity, type World, type Cost, type Point, type Task } from './model'
import { assignmentIssue } from './assignmentRules'
import { matchesWorkerTask } from './assignmentPlanner'
import { validFrontier } from './frontier'
import { buildings, goods, divineWork, products, processors, schools, serviceRadius, studyCost } from './data'
import { faithTeaching, isFaithCourse, manaCap } from './faith'
import { isScientistCourse, notesCap } from './university'
import { science, faith, type Subject } from './curriculum'
import {
  nextCourse, validPostSeat, fieldLevel, courses, courseIssue, isEnergyCourse, trainingTicks,
} from './education'
import { assignHomes, beds, conversionTicks, maxEnergy, sleepTicks } from './energy'
import { validFocusKey } from './focus'
import { options, upgradeLimit, siteCost, siteStock, siteTime, validUpgradeQueue } from './construction'
import { formations, guardianHP, ruinRank, ruinStats } from './battle'
import { isFieldCourse, fieldUnlock, fieldCosts, isMilitaryCourse, maxHealth, stationOf } from './military'
import { pouchCapacity, returningCrystals } from './outpost'
import { accepts, price, validProjectQueues } from './projectQueue'
import { spells } from './divine'
import { refreshPledges, storageCapacity, inputLimit, outputLimit } from './production'

export type Snapshot = { format: 'votive'; version: 4; world: World; view: any }
export const maxBytes = 32 * 1024 * 1024
export const bytes = (s: string) => new TextEncoder().encode(s).byteLength

function requireValid(ok: unknown, label: string): asserts ok {
  if (!ok) throw new Error('Invalid save · ' + label)
}

const record = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v)
const string = (v: any) => typeof v === 'string'
const bounded = (v: any, lo: number, hi: number) => Number.isFinite(v) && v >= lo && v <= hi
const natural = (v: any) => Number.isSafeInteger(v) && v >= 0
const id = (v: any) => string(v) && /^[a-z0-9_,.:-]{1,128}$/i.test(v) && !(v in Object.prototype)
const strings = (v: any) => Array.isArray(v) && v.every(string)

// A limit on nesting also bounds validation work for malformed imports.
function walk(node: any, depth = 0) {
  requireValid(depth < 48, 'excessive nesting')
  if (node === null) return
  if (typeof node === 'number') requireValid(Number.isFinite(node), 'numeric value')
  if (string(node)) requireValid(node.length <= 32768, 'text too long')
  if (Array.isArray(node)) {
    requireValid(node.length <= 250000, 'too many entries')
    for (const child of node) walk(child, depth + 1)
  } else if (record(node)) {
    for (const key of Object.keys(node)) {
      requireValid(!(key in Object.prototype) && key !== 'prototype' && key.length <= 256, 'unsafe key')
      walk(node[key], depth + 1)
    }
  }
}

const color = (v: unknown) => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v)
const coord = (v: unknown) => bounded(v, -1e12, 1e12)
const optionalFlag = (v: unknown) => v === undefined || typeof v === 'boolean'

const subjects: Record<string, Subject> = { ...science, ...faith }
const point = (p: Point) => record(p) && coord(p.x) && coord(p.y)
const item = (g: string) => string(g) && Object.hasOwn(goods, g) && g !== 'N'
const inventory = (inv: Cost) =>
  record(inv) &&
  Object.entries(inv).every(([g, n]) => Object.hasOwn(goods, g) && natural(n) && (g !== 'N' || n === 0))

function checkTask(w: World, e: Entity, task: Task | undefined) {
  if (task === undefined) return
  requireValid(
    record(task) && (e.kind === 'god' || (e.kind === 'dot' && e.dotType === 'worker')),
    'job owner',
  )
  requireValid(optionalFlag(task.manual) && optionalFlag(task.returning), 'job options')
  if (task.blockedMana !== undefined)
    requireValid(e.kind === 'god' && task.kind !== 'hold' && task.kind !== 'rekindle' &&
      [divineWork.transfer, divineWork.flightPerSecond / 20, divineWork.constructionPerSecond / 20,
        divineWork.survey / divineWork.surveySeconds / 20, divineWork.miningPerUnit * divineWork.miningRate / 20]
        .includes(task.blockedMana), 'blocked mana payment')
  if (task.reason !== undefined)
    requireValid(e.kind === 'god' && string(task.reason) && task.reason.length <= 150, 'automatic task reason')
  if (task.resumeAt !== undefined)
    requireValid(
      e.kind === 'god' && task.kind === 'hold' && task.manual && natural(task.resumeAt) &&
        task.resumeAt > w.tick && task.resumeAt <= w.tick + divineWork.moveHoldSeconds * 20,
      'automatic work timer',
    )
  const target = task.target && id(task.target) ? w.entities[task.target] : undefined
  if (task.finishUnit !== undefined)
    requireValid((w.revision ?? 0) >= 7 && task.finishUnit === true && task.kind === 'mine' && !task.manual &&
      e.kind === 'dot' && !e.assignment && task === e.task, 'mining interruption')
  if (task.quantity !== undefined || task.district !== undefined || task.staging !== undefined) {
    requireValid((w.revision ?? 0) >= 7 && task === e.task && e.kind === 'dot' && !e.assignment && !task.manual &&
      !task.route && task.good && task.good !== 'N' && (task.kind === 'assist' || task.kind === 'unload') &&
      task.quantity !== undefined && natural(task.quantity) && bounded(task.quantity, 1, capacity(w, e)) &&
      (task.source || (e.inv[task.good] ?? 0) >= task.quantity), 'delivery quantity')
    if (task.district !== undefined)
      requireValid(task.district === true && task.kind === 'unload' && task.staging === undefined && !!target &&
        Object.values(w.factions.p.work?.sites ?? {}).some((s) => s?.id === target.id), 'district delivery')
    if (task.staging !== undefined)
      requireValid((task.staging === 'research' || task.staging === 'caster') && task.kind === 'unload' &&
        (task.good === 'Lime' || task.good === 'Purple' || (task.staging === 'research' && task.good === 'Orange')) &&
        !!target && !!storageCapacity(target), 'crystal delivery')
  }
  requireValid(task.good === undefined || item(task.good), 'cargo type')
  requireValid(
    task.source === undefined ||
      (id(task.source) &&
        task.good !== undefined &&
        (task.kind === 'assist' || task.kind === 'unload') &&
        (w.entities[task.source]?.kind === 'building' || (task.route && task === e.task && task.kind === 'unload'))),
    'pickup point',
  )
  switch (task.kind) {
    case 'move':
      requireValid(coord(task.x) && coord(task.y), 'destination')
      break
    case 'mine':
      requireValid(target?.kind === 'resource' && target.type !== 'N' && target.surveyed, 'mining site')
      break
    case 'survey':
      requireValid(e.kind === 'god' && target?.kind === 'resource', 'survey')
      break
    case 'assist':
    case 'unload':
      // Network shipments may end at a district. validNetwork verifies the full route.
      requireValid(target?.kind === 'building' || ((task.route || task.district) && task === e.task && task.kind === 'unload' &&
        !!target && (target.kind === 'landmark' || target.type === 'N')), 'delivery or construction site')
      break
    case 'rekindle':
      requireValid(e.kind === 'god', 'return to temple')
      break
    case 'hold':
      break
    default:
      requireValid(false, 'unknown job')
  }
  if (task.progress !== undefined)
    requireValid(
      bounded(task.progress, 0, task.kind === 'survey' ? divineWork.surveySeconds : 1),
      'job progress',
    )
}

// A blocked assignment can outlive a recipe, site or post. Its live job, however,
// must still be an exact leg of an action that the player actually authorized.
function checkAssignment(w: World, d: Entity) {
  const a = d.assignment
  if (a === undefined) return
  requireValid((w.revision ?? 0) >= 5 && d.kind === 'dot' && !d.dead && !d.conversion &&
    record(a) && natural(a.revision) && bounded(a.revision, 1, w.serial), 'assignment owner or revision')
  requireValid(!assignmentIssue(w, d, a, true), 'assignment actions')
  requireValid(!d.training?.post && !d.training?.task && d.training?.override === undefined &&
    !(d.post && schools[w.entities[d.post].type]), 'assignment and school')
  requireValid(a.lastRun === undefined || (Array.isArray(a.lastRun) && a.lastRun.length === a.actions.length &&
    a.lastRun.every((tick) => natural(tick) && tick <= w.tick)), 'assignment history')
  const active = a.actions.find((action) => action.id === a.activeActionId)
  requireValid(a.activeActionId === undefined || (active && !active.missing && !active.completed),
    'active assignment action')
  requireValid(a.postId === d.post && optionalFlag(a.arriving), 'assignment post')
  if (d.dotType === 'worker') {
    const task = d.task
    requireValid(!a.arriving || (active?.kind === 'haul' && task && !task.source && task.kind !== 'move'),
      'interrupted assignment delivery')
    requireValid(!d.post && !task?.manual && !task?.returning, 'assigned worker')
    if (task?.kind === 'move') {
      requireValid(!active && task.x === a.center.x && task.y === a.center.y &&
        task.target === undefined && task.good === undefined, 'assignment destination')
    } else {
      requireValid(task ? active && matchesWorkerTask(active, task) : !active, 'assignment job')
      // A named pickup starts without that good on board. Only after the
      // transfer is the source removed and the cargo committed for delivery.
      if (task?.good)
        requireValid(task.source ? !d.inv[task.good] : d.inv[task.good], 'assignment cargo')
    }
    return
  }
  requireValid(!d.task && a.actions.every((action) => 'post' in action &&
    (d.post ? action.post === d.post : action.missing && !w.entities[action.post])),
    'specialist assignment')
  if (a.arriving) requireValid(d.post && !d.seated && !d.gathering, 'assignment arrival')
  if (d.gathering && !returningCrystals(d))
    requireValid(a.actions.some((action) => action.kind === 'resupply' && !action.missing &&
      action.source === d.gathering && (!active || active === action)), 'assignment resupply')
}

function checkBuilding(e: Entity) {
  requireValid(optionalFlag(e.upgraded) && optionalFlag(e.upgrading), 'construction flags')
  requireValid(
    e.branch === undefined || (e.type === 'hall' && ['industrial', 'military'].includes(e.branch)),
    'hall branch',
  )
  // Legacy Faith Schools can retain and finish purchased local improvements.
  const allowed = e.type === 'faithSchool' ? ['seats', 'tuition'] : options(e)
  if (e.improvements !== undefined)
    requireValid(
      record(e.improvements) &&
        (e.built || (e.type === 'ironPlant' && e.born === 0 && e.improvements.speed === 1 &&
          e.improvements.yield === 1 && Object.keys(e.improvements).length === 2)) &&
        Object.entries(e.improvements).every(
          ([k, n]) =>
            allowed.includes(k) &&
            !['houses', 'military', 'industrial'].includes(k) &&
            natural(n) &&
            n > 0 &&
            n <= upgradeLimit(k),
        ),
      'local upgrades',
    )
  requireValid(!e.upgraded || (e.type === 'house' && e.built && !e.upgrading), 'house upgrade')
  if (e.upgrading)
    requireValid(
      e.built &&
        !e.branch &&
        e.upgrade !== undefined &&
        allowed.includes(e.upgrade) &&
        (e.improvements?.[e.upgrade] ?? 0) < upgradeLimit(e.upgrade) &&
        e.materials !== undefined &&
        inventory(e.materials),
      'pending upgrade',
    )
  else requireValid(e.upgrade === undefined && e.materials === undefined, 'unexpected upgrade')
  if (!e.built || e.upgrading) {
    const cost = siteCost(e)
    requireValid(e.work < siteTime(e), 'construction progress')
    requireValid(
      Object.entries(siteStock(e)).every(([k, n]) => n <= (cost[k as keyof Cost] ?? 0)),
      'building materials',
    )
  }
  if (e.pending !== undefined || e.dedicated !== undefined) {
    requireValid(
      e.built &&
        e.type === 'storehouse' &&
        (e.pending === undefined ? item(e.dedicated!) : item(e.pending) && e.dedicated === undefined),
      'specialization',
    )
    if (e.dedicated)
      requireValid(
        Object.entries(e.inv).every(([k, n]) => !n || k === e.dedicated),
        'dedicated stock',
      )
  }
  if (e.built && (e.type === 'storehouse' || e.type === 'temple'))
    requireValid(
      Object.values(e.inv).reduce((sum, n) => sum + n, 0) <= storageCapacity(e),
      'storage capacity',
    )
  if (e.batch !== undefined)
    requireValid(processors[e.type] && bounded(e.batch, 0, 1) && e.batch < 1, 'batch progress')
  if (e.built && processors[e.type]) {
    const raw = processors[e.type]
    const caps: Cost = { [raw]: inputLimit, [products[raw]!]: outputLimit }
    if (e.type === 'ironPlant')
      Object.assign(caps, {
        Fe: inputLimit,
        Cu: inputLimit,
        Orange: outputLimit,
        Purple: outputLimit,
        Lime: outputLimit,
      })
    requireValid(
      Object.entries(e.inv).every(([k, n]) => n <= (caps[k as keyof Cost] ?? 0)),
      'processor inventory',
    )
  }
  if (e.order !== undefined) {
    const order = e.order
    requireValid(
      e.type === 'ironPlant' &&
        e.built &&
        record(order) &&
        ['Cu', 'Orange', 'Purple', 'Lime'].includes(order.good) &&
        natural(order.count) &&
        bounded(order.count, 1, 99),
      'transmutation',
    )
  }
}

// Coverage, home and blessings can all change during sleep. Keep the original
// upper bound for the six starters, allowing for unserved beds beyond them.
function sleepBound(w: World, e: Entity) {
  const starter = Object.values(w.entities).filter(d => d.kind === 'dot' && d.owner === 'p')
    .sort((a, b) => a.born - b.born).slice(0, buildings.temple.beds).includes(e)
  return sleepTicks(e, undefined, !starter && (w.revision ?? 0) >= 9)
}

function checkEnergy(w: World, e: Entity) {
  if (e.kind !== 'dot' || w.revision === undefined) {
    requireValid(
      [e.energy, e.energyRank, e.sleepRank, e.infinite, e.rest, e.conversion].every((n) => n === undefined),
      'unexpected energy state',
    )
    return
  }
  requireValid(
    [e.energyRank, e.sleepRank].every((n) => n === undefined || (natural(n) && n <= w.factions.p.age)) &&
      optionalFlag(e.infinite) &&
      (!e.infinite || (e.energyRank === 2 && e.sleepRank === 2)),
    'energy training',
  )
  requireValid(e.energy === undefined || (natural(e.energy) && e.energy <= maxEnergy(e, w)), 'energy')
  if (e.rest !== undefined) {
    requireValid(
      !e.infinite &&
        e.energy === 0 &&
        !e.seated &&
        !e.inBattle &&
        (e.rest === -1 || (natural(e.rest) && e.rest > 0 && e.rest <= sleepBound(w, e))),
      'rest timer',
    )
  } else requireValid(e.energy !== 0 || e.infinite, 'exhausted dot')
  if (e.conversion !== undefined)
    requireValid(
      natural(e.conversion) &&
        bounded(e.conversion, 1, w.revision >= 4 ? conversionTicks : 600) &&
        e.dotType !== 'worker' && e.level === 1 &&
        (e.post ? !schools[w.entities[e.post]?.type] : w.factions.p.displaced?.jobs.some((j) => j.dot === e.id)) &&
        !e.seated && !e.training && e.rest === undefined &&
        !e.patrol && !e.inBattle && !e.returningHome,
      'conversion training',
    )
}

const crystalSupply = (inv: Cost, cap = Number.MAX_SAFE_INTEGER) =>
  inventory(inv) && Object.entries(inv).every(([key, n]) => (key === 'Purple' || key === 'Lime') && n <= cap)

function checkMilitary(w: World, e: Entity) {
  const f = w.factions.p
  if (e.crucibleCredit !== undefined)
    requireValid(e.type === 'N' && natural(e.crucibleCredit) && e.crucibleCredit <= 45, 'guardian credit')
  const soldier = e.kind === 'dot' && e.dotType === 'military'
  const priest = e.kind === 'dot' && e.dotType === 'faith'
  const station = stationOf(w, e)
  if (e.unitOrder !== undefined) {
    const order = e.unitOrder
    requireValid(f.age === 2 && e.kind === 'building' && e.type === 'station' && e.built && !e.dead &&
      point(order) && ['move', 'patrol', 'recall'].includes(order.kind) && optionalFlag(order.returning) &&
      (!order.returning || order.kind === 'patrol') && (order.kind !== 'patrol' || f.levels.patrol),
      'unit order')
  }
  if (e.deployed !== undefined)
    requireValid(e.deployed === true && (soldier || station) && e.post && w.entities[e.post]?.unitOrder &&
      !e.seated && !e.conversion && !e.gathering && !e.inBattle && !e.returningHome && !e.patrol, 'deployed unit')
  if (e.militaryRanks !== undefined) {
    requireValid(soldier && f.age === 2 && record(e.militaryRanks) &&
      Object.entries(e.militaryRanks).every(([course, rank]) =>
        isMilitaryCourse(course) && natural(rank) && rank > 0 && rank < e.level), 'military training')
  }
  if (e.fieldSpells !== undefined)
    requireValid(priest && f.age === 2 && strings(e.fieldSpells) &&
      new Set(e.fieldSpells).size === e.fieldSpells.length &&
      e.fieldSpells.every((id) => isFieldCourse(id) && e.level >= fieldLevel(id) && f.levels[fieldUnlock[id]]),
      'field lessons')
  if (e.fieldMode !== undefined)
    requireValid(priest && ['balanced', 'attack', 'support'].includes(e.fieldMode), 'field priority')
  if (e.pouchMode !== undefined)
    requireValid(priest && record(e.pouchMode) && Object.entries(e.pouchMode).every(([g, mode]) =>
      (g === 'Purple' || g === 'Lime') && (mode === 'preload' || mode === 'return')), 'pouch setting')
  if (e.pouch !== undefined)
    requireValid((station || (priest && f.displaced?.jobs.some((j) => j.dot === e.id))) &&
      crystalSupply(e.pouch, pouchCapacity(w)), 'crystal pouch')
  if (e.onDutyAt !== undefined)
    requireValid(station && natural(e.onDutyAt) && e.onDutyAt <= w.tick, 'station duty')
  if (e.gathering !== undefined) {
    const source = w.entities[e.gathering]
    requireValid(station && station.id === e.post && !e.seated && !e.inBattle && !e.returningHome &&
      id(e.gathering) && source?.kind === 'building' && source.built && !source.dead && source.owner === 'p' &&
      (storageCapacity(source) || processors[source.type]) && dist(source, station) <= serviceRadius, 'crystal source')
  }
  if (e.fieldCooldowns !== undefined)
    requireValid(priest && record(e.fieldCooldowns) && Object.entries(e.fieldCooldowns).every(([course, n]) =>
      isFieldCourse(course) && e.fieldSpells?.includes(course) && natural(n) &&
      n <= w.tick + fieldCosts[course].cooldown * 20), 'field cooldown')
  if (e.fieldCast !== undefined)
    requireValid(priest && e.fieldSpells?.includes(e.fieldCast), 'field spell')
  requireValid([e.fieldCastAt, e.strikeAt, e.hitAt, e.healedAt].every((n) =>
    n === undefined || (natural(n) && n <= w.tick)), 'battle effect')
  if (e.strikeProgress !== undefined)
    requireValid(soldier && e.inBattle && bounded(e.strikeProgress, 0, 1) && e.strikeProgress < 1, 'attack interval')
  if (e.hp !== undefined) {
    const maximum = e.type === 'ruin' ? guardianHP(w, e) : soldier || priest ? maxHealth(e) : 0
    requireValid(maximum > 0 && bounded(e.hp, 0, maximum), 'health')
  }
  if (e.inBattle || e.patrol || e.returningHome || e.patrolReturn) {
    requireValid(
      (soldier || (station && !e.patrol && !e.patrolReturn)) &&
        !!e.post && !e.seated && w.entities[e.post]?.type === 'station' &&
        [e.inBattle, e.patrol, e.returningHome].filter(Boolean).length === 1,
      'military dot',
    )
    if (e.patrol !== undefined) requireValid(point(e.patrol), 'patrol')
    if (e.inBattle) {
      const roster = soldier ? f.encounter?.units : f.encounter?.support
      requireValid(roster?.includes(e.id) && !w.entities[e.post].unitOrder, 'expedition member')
    }
  }
}

function checkUniversity(w: World, e: Entity) {
  if (e.teamMode !== undefined)
    requireValid((w.revision ?? 0) >= 8 && e.kind === 'building' && e.type === 'hall' && e.built &&
      (e.teamMode === 'together' || e.teamMode === 'split'), 'research team mode')
  const f = w.factions.p
  if (e.scientistCourses !== undefined)
    requireValid((w.revision ?? 0) >= 8 && e.kind === 'dot' && e.dotType === 'scientist' && !e.conversion &&
      strings(e.scientistCourses) && new Set(e.scientistCourses).size === e.scientistCourses.length &&
      e.scientistCourses.every((name) => isScientistCourse(name) && f.levels[name]), 'scientist courses')
  if (e.labNotes === undefined && e.pendingNotes === undefined) return
  requireValid(e.scientistCourses?.includes('labNotes'), 'Lab Notes training')
  if (e.labNotes !== undefined) requireValid(bounded(e.labNotes, 0, notesCap), 'banked Lab Notes')
  if (e.pendingNotes !== undefined)
    requireValid(record(e.pendingNotes) && record(f.progress) &&
      Object.entries(e.pendingNotes).every(([key, points]) =>
        Object.hasOwn(science, key) && f.progress[key] > 0 && bounded(points, 0, notesCap)), 'pending Lab Notes')
}

function checkEntity(w: World, key: string, e: Entity, reserved: Set<string>) {
  const f = w.factions.p
  requireValid(e?.id === key && id(key), 'entity identifier')
  requireValid(
    [e.name, e.owner, e.home, e.type, e.role, e.status].every(string) && strings(e.history),
    'identity',
  )
  requireValid(
    [e.built, e.dead, e.seen, e.surveyed].every((v) => typeof v === 'boolean'),
    'entity state',
  )
  requireValid(coord(e.x) && coord(e.y) && bounded(e.r, 0, 10000) && Number.isFinite(e.angle), 'position')
  requireValid(natural(e.born) && Number.isFinite(e.work) && e.work >= 0, 'entity progress')
  requireValid(e.color === undefined || color(e.color), 'color')
  requireValid(inventory(e.inv), 'inventory')
  requireValid(
    [e.fleetUntil, e.hasteUntil].every((t) => t === undefined || natural(t)),
    'effect timer',
  )
  requireValid(
    [e.inBattle, e.beacon, e.defeated, e.returningHome, e.patrolReturn].every(optionalFlag),
    'expedition',
  )
  if (e.growth !== undefined)
    requireValid((w.revision ?? 0) >= 7 && e.kind === 'dot' && e.owner === 'p' && validGrowth(e.growth), 'personal growth')
  if (e.waitingSince !== undefined)
    requireValid((w.revision ?? 0) >= 7 && (e.kind === 'building' || e.kind === 'landmark' || e.type === 'N') &&
      record(e.waitingSince) && Object.entries(e.waitingSince).every(([g,t]) => item(g) && natural(t) && t <= w.tick),
      'supply wait')
  requireValid(validFrontier(w, e), 'frontier base')
  checkMilitary(w, e)
  checkUniversity(w, e)
  if (e.kind === 'resource') {
    requireValid(
      (e.type === 'N' || Object.hasOwn(products, e.type)) &&
        natural(e.cap) &&
        natural(e.stock) &&
        e.stock <= e.cap,
      'deposit',
    )
  } else if (e.kind === 'landmark') {
    requireValid(['foreign', 'ruin'].includes(e.type), 'landmark')
  } else {
    requireValid(
      e.owner === 'p' && (e.home === f.temple || (e.kind === 'dot' && w.revision !== undefined)),
      'home reference',
    )
    if (e.kind === 'god') requireValid(key === f.god && !e.dead, 'god')
    else if (e.kind === 'building') {
      requireValid(Object.hasOwn(buildings, e.type) && (e.type !== 'temple' || key === f.temple), 'building')
      checkBuilding(e)
    } else {
      requireValid(
        e.kind === 'dot' && ['worker', 'faith', 'military', 'scientist'].includes(e.dotType),
        'dot type',
      )
      requireValid(natural(e.level) && bounded(e.level, 1, f.age === 2 ? 4 : 2), 'profession level')
    }
  }
  checkEnergy(w, e)
  if (e.upgradeQueue !== undefined)
    requireValid(e.upgradeQueue?.length && validUpgradeQueue(w, e, e.upgradeQueue), 'upgrade queue')
  if (e.completedAt !== undefined)
    requireValid(
      e.kind === 'building' && e.type === 'house' && e.built &&
        natural(e.completedAt) && bounded(e.completedAt, e.born, w.tick),
      'house completion time',
    )
  if (e.autoProjectAt !== undefined)
    requireValid(
      e.kind === 'building' && e.built && (e.type === 'hall' || key === f.temple) &&
        natural(e.autoProjectAt) && e.autoProjectAt > w.tick && e.autoProjectAt <= w.tick + ((w.revision ?? 0) >= 3 ? 300 : 600),
      'automatic project timer',
    )
  if (e.faithRanks !== undefined)
    requireValid(
      (w.revision ?? 0) >= 2 && e.kind === 'dot' && e.dotType === 'faith' && record(e.faithRanks) &&
        Object.entries(e.faithRanks).every(([course, n]) =>
          isFaithCourse(course) && natural(n) && n > 0 && n <= (f.levels[course] ?? 0) &&
          (n < 3 || f.age === 2)),
      'faith training',
    )
  if (e.autoAssign !== undefined)
    requireValid(e.kind === 'building' && schools[e.type] && optionalFlag(e.autoAssign), 'school automation')
  requireValid(optionalFlag(e.seated), 'seat status')
  if (e.post !== undefined) {
    const post = w.entities[e.post]
    requireValid(e.kind === 'dot' && id(e.post) && post && e.seat !== undefined &&
      validPostSeat(w, post, e, e.seat), 'post')
    requireValid(!e.task, 'posted dot job')
    const seat = e.post + ':' + e.seat
    requireValid(!reserved.has(seat), 'seat')
    reserved.add(seat)
  } else requireValid(!e.seated && e.seat === undefined, 'unassigned seat')
  if (e.lastTrade !== undefined)
    requireValid(
      e.kind === 'dot' && e.dotType === 'worker' && ['mining', 'craft', 'hauling'].includes(e.lastTrade),
      'worker trade',
    )
  if (e.courses !== undefined) {
    requireValid(
      e.kind === 'dot' &&
        e.dotType === 'worker' &&
        strings(e.courses) &&
        e.courses.every((name) => Object.hasOwn(courses, name) && ['craft', 'mining', 'hauling'].includes(name) && f.levels[name]) &&
        new Set(e.courses).size === e.courses.length,
      'completed courses',
    )
  }
  if (e.training !== undefined) {
    const tr = e.training
    requireValid(
      e.kind === 'dot' &&
        record(tr) &&
        string(tr.course) &&
        Object.hasOwn(courses, tr.course) &&
        (!isScientistCourse(tr.course) || (w.revision ?? 0) >= 8) &&
        (!isEnergyCourse(tr.course) || w.revision !== undefined),
      'course',
    )
    // Before revision 2 all energy classes followed the worker curriculum.
    const legacyEnergy = w.revision === 1 && e.dotType === 'faith' && isEnergyCourse(tr.course)
    requireValid(
      ((w.revision ?? 0) >= 2 ? Number.isFinite(tr.progress) && tr.progress >= 0 : natural(tr.progress)) &&
        tr.progress < trainingTicks(e, tr.course) &&
        !courseIssue(f, legacyEnergy ? { ...e, dotType: 'worker' } : e, tr.course),
      'course progress',
    )
    if (tr.reason !== undefined)
      requireValid(string(tr.reason) && tr.reason.length <= 150, 'training reason')
    if (tr.post !== undefined) {
      const oldPost = w.entities[tr.post]
      requireValid(
        id(tr.post) &&
          oldPost &&
          !schools[oldPost.type] &&
          tr.seat !== undefined && validPostSeat(w, oldPost, e, tr.seat),
        'previous assignment',
      )
      if (tr.reserved || (oldPost.type === 'station' && e.dotType === 'faith')) {
        requireValid((e.post ? schools[w.entities[e.post]?.type] : f.displaced?.classes.includes(e.id)) &&
          (oldPost.type === 'hall' || oldPost.type === 'station'), 'absent student')
        const seat = tr.post + ':' + tr.seat
        requireValid(!reserved.has(seat), 'reserved seat')
        reserved.add(seat)
      }
    }
    requireValid(tr.post !== undefined || tr.seat === undefined, 'previous seat')
    requireValid(tr.reserved === undefined || (tr.reserved === true && tr.post && (w.revision ?? 0) >= 4), 'reserved post')
    checkTask(w, e, tr.task)
  }
  if (e.post && schools[w.entities[e.post].type]) requireValid(e.training, 'missing training')
  checkTask(w, e, e.task)
}

function checkDivine(w: World) {
  const f = w.factions.p
  if (f.redirectedCycle !== undefined)
    requireValid(f.gift === 'gates' && natural(f.redirectedCycle) && f.redirectedCycle <= (f.work?.cycleIndex ?? 0),
      'gate redirection')
  requireValid(optionalFlag(f.autoIce), 'temple settings')
  requireValid(f.consecration === undefined || point(f.consecration), 'consecration site')
  if (f.cooldowns !== undefined)
    requireValid(
      record(f.cooldowns) &&
        Object.entries(f.cooldowns).every(([k, n]) => Object.hasOwn(spells, k) && natural(n)),
      'spell cooldown',
    )
  if (f.formation !== undefined) requireValid(formations.includes(f.formation), 'formation')
  if (f.crystalReserve !== undefined) requireValid(crystalSupply(f.crystalReserve), 'crystal reserves')
  if (f.loot !== undefined)
    requireValid(
      inventory(f.loot) &&
        Object.entries(f.loot).every(([k, n]) => ['Orange', 'Purple', 'Lime'].includes(k) && n <= 18),
      'guardian rewards',
    )
  if (f.gates !== undefined)
    requireValid(
      Array.isArray(f.gates) &&
        f.gates.length <= (f.gift === 'gates' ? 2 : 1) &&
        f.gates.every(
          (g) =>
            record(g) &&
            point(g.entrance) &&
            point(g.exit) &&
            typeof g.enabled === 'boolean' &&
            typeof g.active === 'boolean',
        ),
      'one-way gates',
    )
  if (f.encounter !== undefined) {
    const fight = f.encounter
    requireValid(
      record(fight) &&
        id(fight.ruin) &&
        f.age === 2 &&
        w.entities[fight.ruin]?.kind === 'landmark' &&
        w.entities[fight.ruin].type === 'ruin' &&
        !w.entities[fight.ruin].defeated &&
        strings(fight.units) &&
        fight.units.length > 0 &&
        fight.units.length <= 8 &&
        new Set(fight.units).size === fight.units.length &&
        fight.units.every((key) => id(key) && w.entities[key]?.inBattle && !w.entities[key].dead &&
          w.entities[key].dotType === 'military'),
      'guardian encounter',
    )
    const support = fight.support ?? []
    const escorts = fight.escorts ?? []
    const ruin = w.entities[fight.ruin]
    requireValid(ruin.hp !== undefined && (ruin.hp > 0 || (Array.isArray(escorts) && escorts.some(Boolean))), 'battle targets')
    requireValid(optionalFlag(fight.legacy) && (fight.formation === undefined || formations.includes(fight.formation)) &&
      [fight.blessingUntil, fight.swiftUntil].every((n) => n === undefined || natural(n)) &&
      (fight.engagedAt === undefined || (natural(fight.engagedAt) && fight.engagedAt <= w.tick)), 'battle state')
    requireValid(strings(support) && support.length <= 2 && new Set(support).size === support.length &&
      support.every((key) => id(key) && w.entities[key]?.inBattle && !w.entities[key].dead &&
        stationOf(w, w.entities[key])), 'expedition support')
    // Older saves can contain mixed expeditions of up to four soldiers.
    if (fight.units.length > 4)
      requireValid(!fight.legacy && [...fight.units, ...support].every((key) =>
        w.entities[key].post === w.entities[fight.units[0]].post), 'expanded garrison')
    if ((w.revision ?? 0) >= 3 && !fight.legacy) {
      requireValid(Array.isArray(escorts) && escorts.length === ruinRank(w, ruin) - 1 &&
        escorts.every((hp) => bounded(hp, 0, ruinStats(w, ruin).escortHP)), 'guardian escorts')
    } else requireValid(!support.length && !escorts.length, 'legacy expedition')
  }
}

// Original version 4 timings. Migrate only validated data, and leave the
// original archived bytes intact until the player saves the resumed world.
const oldBuildTimes: Record<string, number> = {
  ironPlant: 6, storehouse: 8, house: 8, hall: 20, copperPlant: 12, workerSchool: 16,
  university: 20, faithSchool: 16, station: 14, icePlant: 18, orangePlant: 24, purplePlant: 24, limePlant: 24,
}

function migrateWork(w: World) {
  const f = w.factions.p
  for (const [key, n] of Object.entries(f.progress)) {
    const scaled = studyCost(n)
    requireValid(scaled < subjects[key].costs[f.levels[key] ?? 0], 'project progress')
    f.progress[key] = scaled
  }
  for (const e of Object.values(w.entities)) {
    if (e.kind !== 'building' || (e.built && !e.upgrading)) continue
    const duration = !e.upgrade
      ? oldBuildTimes[e.type]
      : e.type === 'hall' ? 15 : 8 * (1 + (e.improvements?.[e.upgrade] ?? 0))
    requireValid(e.work < duration, 'construction progress')
    e.work = (e.work / duration) * siteTime(e)
  }
  assignHomes(w)
  w.revision = 1
}

// Retain completed perks. An interrupted energy lesson gets its unlock and
// keeps its exact progress, ready to resume at a Faith School.
function migrateFaith(w: World) {
  const f = w.factions.p
  for (const d of Object.values(w.entities)) {
    if (d.kind !== 'dot' || d.dotType !== 'faith' || !d.training || !isEnergyCourse(d.training.course)) continue
    const course = d.training.course
    const id = faithTeaching(course)
    const rank = course === 'energy' ? d.energyRank : course === 'sleep' ? d.sleepRank : 0
    f.levels[id] = Math.max(f.levels[id] ?? 0, (rank ?? 0) + 1)
    if (d.post && w.entities[d.post].type === 'workerSchool') {
      delete d.post
      delete d.seat
      d.seated = false
      d.role = 'idle'
      d.status = 'Resume training at a Faith School'
    }
  }
  if (f.schoolQueue) f.schoolQueue = f.schoolQueue.filter((key) => nextCourse(w, w.entities[key]))
  w.revision = 2
}

function checkHomes(w: World) {
  const occupants = new Map<string, number>()
  const sheltered = new Set(w.factions.p.displaced?.homes)
  for (const e of Object.values(w.entities)) {
    if (e.kind !== 'dot') continue
    const home = w.entities[e.home]
    requireValid(
      id(e.home) && home?.kind === 'building' && home.built && !home.dead && beds(home) > 0,
      'home reference',
    )
    if (e.dead || sheltered.has(e.id)) continue
    const count = (occupants.get(e.home) ?? 0) + 1
    requireValid(count <= beds(home), 'home capacity')
    occupants.set(e.home, count)
  }
}

function checkDisplaced(w: World) {
  const { displaced: q, temple, levels, age } = w.factions.p
  if (q === undefined) return
  const dot = (key: string) => id(key) && w.entities[key]?.kind === 'dot' && !w.entities[key].dead
  requireValid((w.revision ?? 0) >= 4 && record(q) && Array.isArray(q.jobs) &&
    Array.isArray(q.homes) && Array.isArray(q.classes), 'displacement queues')
  requireValid(new Set(q.homes).size === q.homes.length &&
    q.homes.every((key) => dot(key) && w.entities[key].home === temple), 'temporary shelter')
  requireValid(new Set(q.classes).size === q.classes.length && q.classes.every((key) => {
    const d = w.entities[key]
    return dot(key) && !d.assignment && d.training && !(d.post && schools[w.entities[d.post]?.type])
  }), 'displaced classes')
  const waiting = new Set<string>()
  for (const job of q.jobs) {
    requireValid(record(job) && dot(job.dot) && !waiting.has(job.dot), 'displaced job')
    waiting.add(job.dot)
    const d = w.entities[job.dot]
    requireValid(!d.assignment && !d.training?.post && (!d.post || schools[w.entities[d.post]?.type]), 'displaced post')
    if (d.dotType === 'scientist') {
      requireValid(job.branch === undefined || ['industrial', 'military'].includes(job.branch), 'displaced hall')
      if (job.override !== undefined) {
        const key = job.override
        requireValid(id(key) && Object.hasOwn(science, key) && science[key].costs[levels[key] ?? 0] &&
          accepts(job, science[key].branch), 'displaced project')
      }
    } else requireValid(age === 2 && ['military', 'faith'].includes(d.dotType) &&
      job.branch === undefined && job.override === undefined, 'displaced garrison')
  }
}

function checkWorld(w: World) {
  requireValid(w.revision === undefined || (natural(w.revision) && bounded(w.revision, 1, 14)), 'unsupported world revision')
  requireValid(w.seed.length <= 512 && natural(w.serial), 'seed or clock')
  requireValid(record(w.entities) && record(w.factions) && record(w.factions.p), 'entities or player')
  const f = w.factions.p
  requireValid(f.id === 'p' && string(f.name) && color(f.color), 'civilization')
  const home = w.entities[f.temple]
  requireValid(
    id(f.temple) &&
      home?.kind === 'building' &&
      home.type === 'temple' &&
      home.built &&
      !home.dead &&
      id(f.god) &&
      w.entities[f.god]?.kind === 'god',
    'temple or god',
  )
  requireValid(
    typeof f.autoSpawn === 'boolean' &&
      (f.lastSpawn === null || (natural(f.lastSpawn) && f.lastSpawn <= w.tick)),
    'spawning',
  )
  requireValid(
    record(f.levels) &&
      Object.entries(f.levels).every(
        ([key, n]) => natural(n) && Object.hasOwn(subjects, key) && n <= subjects[key].costs.length,
      ),
    'upgrade tiers',
  )
  // Shared school improvements used to authorize installations at both schools.
  // Copy completed tiers before checking queued University work. Unfinished
  // research and orders remain on their original Worker School subjects.
  if ((w.revision ?? 0) < 8) {
    if (f.levels.schoolSeats) f.levels.universitySeats = f.levels.schoolSeats
    if (f.levels.tuition) f.levels.universityTuition = f.levels.tuition
  }
  requireValid(
    f.age === 1 ? f.gift === undefined : f.age === 2 && ['gates', 'scholar', 'alchemy'].includes(f.gift!),
    'age and divine gift',
  )
  requireValid(bounded(f.charge, 0, manaCap(f)) && bounded(f.kindling, 0, divineWork.recovery), 'mana')
  checkDivine(w)
  checkDisplaced(w)
  const reserved = new Set<string>()
  const ids = new Set<string>()
  let substitution = false
  for (const [key, e] of Object.entries(w.entities)) {
    checkEntity(w, key, e, reserved)
    requireValid(validCareer(w,e), 'career')
    requireValid(validFitting(w,e), 'building specialization')
    if (e.order?.substitute !== undefined) {
      requireValid(!substitution && e.kind === 'building' && e.order.substitute === true && f.gift === 'alchemy' &&
        e.order.good !== 'Cu' && f.levels[e.order.good.toLowerCase()], 'crystal substitution')
      substitution = true
    }
    ids.add(key)
  }
  requireValid(optionalFlag(f.faithPromptDone), 'prayer notification')
  if ((w.revision ?? 0)<6 && w.revision!==1 && Array.isArray(f.schoolQueue))
    f.schoolQueue=f.schoolQueue.filter(key=>!w.entities[key] || !!nextCourse(w,w.entities[key]))
  if (f.schoolQueue !== undefined)
    requireValid(
      Array.isArray(f.schoolQueue) &&
        new Set(f.schoolQueue).size === f.schoolQueue.length &&
        f.schoolQueue.every((key) => {
          const d = w.entities[key]
          return id(key) && d && !d.assignment && (nextCourse(w, d) ||
            (w.revision === 1 && d.kind === 'dot' && d.dotType === 'faith' && !d.dead &&
              !(d.post && schools[w.entities[d.post].type]) && !d.infinite))
        }),
      'school queue',
    )
  if (f.focus !== undefined)
    requireValid(
      Array.isArray(f.focus) &&
        f.focus.length <= 32 &&
        f.focus.every((entry) =>
          record(entry) && natural(entry.tick) && entry.tick <= w.tick &&
          string(entry.key) && validFocusKey(w, entry.key),
        ),
      'recent orders',
    )
  // Incomplete work survives an interruption even when no qualified dot
  // remains, or when a requisite material has run out since the last tick.
  function cost(key: string) {
    return Object.hasOwn(subjects, key) ? (subjects[key].costs[f.levels[key] ?? 0] ?? 0) : 0
  }
  requireValid(
    f.ponder === '' || (id(f.ponder) && Object.hasOwn(faith, f.ponder) && cost(f.ponder)),
    'temple project',
  )
  function checkProject(key: string | undefined, hall?: Entity) {
    if (key === undefined || key === '') return
    requireValid(
      id(key) &&
        Object.hasOwn(science, key) &&
        hall?.kind === 'building' &&
        hall.built &&
        hall.type === 'hall' &&
        cost(key) > 0 &&
        accepts(hall, science[key].branch),
      'assigned project',
    )
  }
  for (const e of Object.values(w.entities)) {
    checkAssignment(w, e)
    if (e.autoPaused !== undefined || e.temporaryProject !== undefined) {
      requireValid(e.built && e.kind === 'building' && (e.type === 'hall' || e.id === f.temple) &&
        optionalFlag(e.autoPaused) && (!e.autoPaused || (!e.temporaryProject && e.autoProjectAt === undefined)),
        'project automation')
    }
    const key = e.temporaryProject
    if (key !== undefined) {
      requireValid(e.autoProjectAt === undefined && id(key) && cost(key) > 0 && (e.id === f.temple ? Object.hasOwn(faith, key) : Object.hasOwn(science, key)),
        'temporary project')
      if (e.type === 'hall') checkProject(key, e)
      requireValid(!price(w, key, subjects[key].levels[f.levels[key] ?? 0]), 'temporary project fee')
    }
    requireValid(validProjectQueues(w, e), 'project queue')
    checkProject(e.project, e)
    checkProject(e.fallback, e)
    checkProject(e.override, e.post ? w.entities[e.post] : undefined)
    checkProject(e.training?.override, e.training?.post ? w.entities[e.training.post] : undefined)
  }
  requireValid(
    record(f.progress) &&
      Object.entries(f.progress).every(([key, n]) => Number.isFinite(n) && n >= 0 && n < cost(key)),
    'project progress',
  )
  requireValid(Array.isArray(w.events), 'history')
  for (const event of w.events) {
    requireValid(
      id(event?.id) &&
        !ids.has(event.id) &&
        natural(event.tick) &&
        string(event.text) &&
        string(event.kind) &&
        (event.group === undefined || id(event.group)) &&
        (event.summary === undefined || (
          record(event.summary) && string(event.summary.subjects) && string(event.summary.action) &&
          (event.summary.detail === undefined || string(event.summary.detail))
        )) &&
        (event.target === undefined || id(event.target)),
      'history entry',
    )
    ids.add(event.id)
  }
  for (const key of ids)
    if (/^e\d+$/.test(key)) requireValid(Number(key.slice(1)) <= w.serial, 'identifier sequence')
  if (w.revision === undefined) migrateWork(w)
  if (w.revision === 1) migrateFaith(w)
  if (w.revision === 2) {
    for (const e of Object.values(w.entities)) {
      if (e.autoProjectAt !== undefined) e.autoProjectAt = Math.min(e.autoProjectAt, w.tick + 300)
      // Old retreats left a full-health guardian at 300 HP, even at distant ruins.
      if (e.type === 'ruin' && !e.defeated && e.id !== f.encounter?.ruin && e.hp !== undefined)
        e.hp = guardianHP(w, e)
    }
    if (f.encounter) f.encounter.legacy = true
    w.revision = 3
  }
  if (w.revision === 3) {
    // Classes store fractional progress in legacy units. Only conversion saves remaining ticks.
    for (const e of Object.values(w.entities)) {
      if (e.conversion !== undefined) e.conversion = Math.ceil(e.conversion / 2)
    }
    w.revision = 4
  }
  // Assignments are optional. Earlier worlds retain every existing job.
  if (w.revision === 4) w.revision = 5
  if (w.revision === 5) {
    initWork(w,true)
    w.revision = 6
  }
  // A missing growth record represents zero ranks and balances, even on first load.
  if (w.revision === 6) w.revision = 7
  if (w.revision === 7) w.revision = 8
  if (w.revision === 8) {
    // Validate legacy references before releasing obsolete missions or repairing routes.
    requireValid(validWork(w), 'Great Work')
    requireValid(validNetwork(w, false), 'network')
    migrateTrade9(w)
    migrateCampaign9(w)
    migrateCombat9(w)
    migrateLogistics9(w)
    w.revision = 9
  }
  // Leave unknown milestones blank. Never infer times from the current tick.
  if (w.revision === 9) {
    w.milestones = {legacy:true}
    delete w.economy
    w.revision = 10
  }
  if (w.revision === 10) {
    migrateNext(w)
    w.revision = 11
  }
  // Absent refill policies use Supply minus one and preserve old route identities.
  if (w.revision === 11) w.revision = 12
  if (w.revision === 12) {
    migrateTrade13(w)
    w.revision = 13
  }
  if (w.revision === 13) w.revision = 14
  requireValid(validTotals(w) && validHistory(w), 'economic history')
  requireValid(validRest(w), 'rest coverage')
  requireValid(validNext(w), 'next allocation')
  requireValid(validProductionState(w), 'processing policy')
  requireValid(validWork(w),'Great Work')
  requireValid(validNetwork(w),'network')
  refreshPledges(w)
  checkHomes(w)
}

type LegacyMetadata = { version: 1 | 2 | 3; tick: number; seed: string; name: string; color: string }
type ArchivedSnapshot = Snapshot | { version: 1 | 2 | 3; world: LegacyMetadata }

// Read only enough of older saves to list them. Their original bytes remain available for export.
export function inspectSnapshot(text: string): ArchivedSnapshot {
  requireValid(string(text) && text.length <= maxBytes && bytes(text) <= maxBytes, 'maximum size is 32 MiB')
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Unreadable JSON. Choose a Votive save file.')
  }
  requireValid(data?.format === 'votive' && [1, 2, 3, 4].includes(data.version), 'unsupported save version')
  const { version, world, view } = data
  requireValid(world?.version === version && natural(world.tick) && string(world.seed), 'world header')
  if (version !== 4) {
    const f = world.factions?.p
    requireValid(string(f?.name) && color(f.color), 'legacy civilization')
    return { version, world: { version, tick: world.tick, seed: world.seed, name: f.name, color: f.color } }
  }
  walk(data)
  requireValid(record(view), 'view settings')
  checkWorld(world)
  return { format: 'votive', version: 4, world, view }
}
export function playable(data: ArchivedSnapshot): Snapshot {
  if (data.version !== 4)
    throw new Error('This world needs an earlier version of Votive. Its original file can still be exported.')
  return data
}
export function decodeSnapshot(text: string): Snapshot {
  return playable(inspectSnapshot(text))
}
export function encodeSnapshot(world: World, view: any = {}) {
  const text = JSON.stringify({ format: 'votive', version: 4, world, view }, (_, v) => {
    if (typeof v === 'number') requireValid(Number.isFinite(v), 'non-finite value')
    return v
  })
  decodeSnapshot(text)
  return text
}
