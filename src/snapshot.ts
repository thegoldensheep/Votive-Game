import type { Entity, World, Cost, Point, Task } from './model'
import { buildings, goods, divineWork, products, processors, schools } from './data'
import { science, faith, type Subject } from './curriculum'
import { nextCourse, slots, specialistType, courses, trainingTicks } from './education'
import { validFocusKey } from './focus'
import { options, siteCost, siteStock } from './construction'
import { spells } from './divine'
import { storageCapacity, inputLimit, outputLimit } from './production'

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
  if (task.reason !== undefined)
    requireValid(e.kind === 'god' && string(task.reason) && task.reason.length <= 150, 'automatic task reason')
  if (task.resumeAt !== undefined)
    requireValid(
      e.kind === 'god' && task.kind === 'hold' && task.manual && natural(task.resumeAt) &&
        task.resumeAt > w.tick && task.resumeAt <= w.tick + divineWork.moveHoldSeconds * 20,
      'automatic work timer',
    )
  const target = task.target && id(task.target) ? w.entities[task.target] : undefined
  requireValid(task.good === undefined || item(task.good), 'cargo type')
  requireValid(
    task.source === undefined ||
      (id(task.source) &&
        task.good !== undefined &&
        (task.kind === 'assist' || task.kind === 'unload') &&
        w.entities[task.source]?.kind === 'building'),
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
      requireValid(target?.kind === 'building', 'delivery or construction site')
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

function checkBuilding(e: Entity) {
  requireValid(optionalFlag(e.upgraded) && optionalFlag(e.upgrading), 'construction flags')
  requireValid(
    e.branch === undefined || (e.type === 'hall' && ['industrial', 'military'].includes(e.branch)),
    'hall branch',
  )
  const allowed = options(e)
  if (e.improvements !== undefined)
    requireValid(
      e.built &&
        record(e.improvements) &&
        Object.entries(e.improvements).every(
          ([k, n]) =>
            allowed.includes(k) &&
            !['houses', 'military', 'industrial'].includes(k) &&
            natural(n) &&
            n > 0 &&
            n <= (k === 'transmute' ? 3 : 2),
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
        (e.improvements?.[e.upgrade] ?? 0) < (e.upgrade === 'transmute' ? 3 : 2) &&
        e.materials !== undefined &&
        inventory(e.materials),
      'pending upgrade',
    )
  else requireValid(e.upgrade === undefined && e.materials === undefined, 'unexpected upgrade')
  if (!e.built || e.upgrading) {
    const cost = siteCost(e)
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
  if (e.hp !== undefined) {
    const maximum = e.type === 'ruin' ? 300 : e.kind === 'dot' && e.dotType === 'military' ? 100 : 0
    requireValid(maximum > 0 && bounded(e.hp, 0, maximum), 'health')
  }
  if (e.inBattle || e.patrol || e.returningHome || e.patrolReturn) {
    requireValid(
      e.kind === 'dot' &&
        e.dotType === 'military' &&
        !!e.post &&
        !e.seated &&
        w.entities[e.post]?.type === 'station' &&
        [e.inBattle, e.patrol, e.returningHome].filter(Boolean).length === 1,
      'military dot',
    )
    if (e.patrol !== undefined) requireValid(point(e.patrol), 'patrol')
    if (e.inBattle) requireValid(f.encounter?.units?.includes(e.id), 'expedition member')
  }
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
    requireValid(e.owner === 'p' && e.home === f.temple, 'home reference')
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
  if (e.autoAssign !== undefined)
    requireValid(e.kind === 'building' && schools[e.type] && optionalFlag(e.autoAssign), 'school automation')
  requireValid(optionalFlag(e.seated), 'seat status')
  if (e.post !== undefined) {
    const post = w.entities[e.post]
    requireValid(e.kind === 'dot' && id(e.post) && post && specialistType(post) === e.dotType, 'post')
    requireValid(!e.task, 'posted dot job')
    const seat = e.post + ':' + e.seat
    requireValid(
      e.seat !== undefined && natural(e.seat) && e.seat < slots(w, post) && !reserved.has(seat),
      'seat',
    )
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
        e.courses.every((name) => Object.hasOwn(courses, name) && name !== 'level' && f.levels[name]) &&
        new Set(e.courses).size === e.courses.length,
      'completed courses',
    )
  }
  if (e.training !== undefined) {
    const tr = e.training
    requireValid(
      e.kind === 'dot' &&
        e.dotType !== 'military' &&
        record(tr) &&
        string(tr.course) &&
        Object.hasOwn(courses, tr.course),
      'course',
    )
    requireValid(
      natural(tr.progress) &&
        tr.progress < trainingTicks(e, tr.course) &&
        (tr.course === 'level'
          ? e.level < (f.age === 1 ? 2 : 4)
          : e.dotType === 'worker' && f.levels[tr.course] && !e.courses?.includes(tr.course)),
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
          specialistType(oldPost) === e.dotType &&
          tr.seat !== undefined &&
          natural(tr.seat) &&
          tr.seat < slots(w, oldPost),
        'previous assignment',
      )
    }
    requireValid(tr.post !== undefined || tr.seat === undefined, 'previous seat')
    checkTask(w, e, tr.task)
  }
  if (e.post && schools[w.entities[e.post].type]) requireValid(e.training, 'missing training')
  checkTask(w, e, e.task)
}

function checkDivine(w: World) {
  const f = w.factions.p
  requireValid(optionalFlag(f.autoIce), 'temple settings')
  requireValid(f.consecration === undefined || point(f.consecration), 'consecration site')
  if (f.cooldowns !== undefined)
    requireValid(
      record(f.cooldowns) &&
        Object.entries(f.cooldowns).every(([k, n]) => Object.hasOwn(spells, k) && natural(n)),
      'spell cooldown',
    )
  if (f.loot !== undefined)
    requireValid(
      inventory(f.loot) &&
        Object.entries(f.loot).every(([k, n]) => ['Orange', 'Purple', 'Lime'].includes(k) && n <= 5),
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
        fight.units.length <= 4 &&
        new Set(fight.units).size === fight.units.length &&
        fight.units.every((key) => id(key) && w.entities[key]?.inBattle && !w.entities[key].dead),
      'guardian encounter',
    )
  }
}

function checkWorld(w: World) {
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
  requireValid(bounded(f.charge, 0, 100) && bounded(f.kindling, 0, divineWork.recovery), 'mana')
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
  requireValid(
    f.age === 1 ? f.gift === undefined : f.age === 2 && ['gates', 'scholar', 'alchemy'].includes(f.gift!),
    'age and divine gift',
  )
  checkDivine(w)
  const reserved = new Set<string>()
  const ids = new Set<string>()
  for (const [key, e] of Object.entries(w.entities)) {
    checkEntity(w, key, e, reserved)
    ids.add(key)
  }
  requireValid(optionalFlag(f.faithPromptDone), 'prayer notification')
  if (f.schoolQueue !== undefined)
    requireValid(
      Array.isArray(f.schoolQueue) &&
        new Set(f.schoolQueue).size === f.schoolQueue.length &&
        f.schoolQueue.every((key) => id(key) && w.entities[key] && nextCourse(w, w.entities[key])),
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
        (science[key].branch === 'basic' || hall.branch === science[key].branch),
      'assigned project',
    )
  }
  for (const e of Object.values(w.entities)) {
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
        (event.target === undefined || id(event.target)),
      'history entry',
    )
    ids.add(event.id)
  }
  for (const key of ids)
    if (/^e\d+$/.test(key)) requireValid(Number(key.slice(1)) <= w.serial, 'identifier sequence')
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
