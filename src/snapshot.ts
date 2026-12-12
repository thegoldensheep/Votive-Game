import type { Entity, World } from './model'
import { buildings, goods, divineWork } from './data'
import { maxLevel, projects, slots, specialistType } from './progression'

export type Snapshot = { format: 'votive'; version: 3; world: World; view: any }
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

function checkTask(w: World, e: Entity) {
  const task = e.task
  if (task === undefined) return
  requireValid(
    record(task) && (e.kind === 'god' || (e.kind === 'dot' && e.dotType === 'worker')),
    'job owner',
  )
  requireValid(optionalFlag(task.manual) && optionalFlag(task.returning), 'job options')
  const target = task.target && id(task.target) ? w.entities[task.target] : undefined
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
  requireValid(
    record(e.inv) &&
      Object.entries(e.inv).every(
        ([g, n]) => Object.hasOwn(goods, g) && natural(n) && (g !== 'N' || n === 0),
      ),
    'inventory',
  )
  if (e.kind === 'resource') {
    requireValid(
      Object.hasOwn(goods, e.type) && natural(e.cap) && natural(e.stock) && e.stock <= e.cap,
      'deposit',
    )
  } else if (e.kind === 'landmark') {
    requireValid(['foreign', 'ruin'].includes(e.type), 'landmark')
  } else {
    requireValid(e.owner === 'p' && e.home === f.temple, 'home reference')
    if (e.kind === 'god') requireValid(key === f.god && !e.dead, 'god')
    else if (e.kind === 'building') {
      requireValid(Object.hasOwn(buildings, e.type) && (e.type !== 'temple' || key === f.temple), 'building')
      requireValid(
        optionalFlag(e.upgraded) &&
          optionalFlag(e.upgrading) &&
          (!(e.upgraded || e.upgrading) || (e.type === 'house' && !(e.upgraded && e.upgrading))),
        'house',
      )
    } else {
      requireValid(
        e.kind === 'dot' && ['worker', 'faith', 'military', 'scientist'].includes(e.dotType),
        'dot type',
      )
      requireValid(natural(e.level) && bounded(e.level, 1, e.dotType === 'faith' ? 4 : 1), 'faith level')
    }
  }
  requireValid(optionalFlag(e.seated), 'seat status')
  if (e.post !== undefined) {
    const post = w.entities[e.post]
    requireValid(e.kind === 'dot' && id(e.post) && post && specialistType(post) === e.dotType, 'post')
    const seat = e.post + ':' + e.seat
    requireValid(
      e.seat !== undefined && natural(e.seat) && e.seat < slots(w, post) && !reserved.has(seat),
      'seat',
    )
    reserved.add(seat)
  } else requireValid(!e.seated && e.seat === undefined, 'unassigned seat')
  checkTask(w, e)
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
      Object.entries(f.levels).every(([key, n]) => natural(n) && maxLevel(key) > 0 && n <= maxLevel(key)),
    'upgrade tiers',
  )
  const reserved = new Set<string>()
  const ids = new Set<string>()
  for (const [key, e] of Object.entries(w.entities)) {
    checkEntity(w, key, e, reserved)
    ids.add(key)
  }
  const costs = new Map<string, number>()
  for (const track of ['research', 'ponder'] as const) {
    const available = projects(w, track).filter((p) => !p.blocked)
    requireValid(f[track] === '' || available.some((p) => p.id === f[track]), track)
    for (const item of available) costs.set(item.id, item.cost)
  }
  requireValid(
    record(f.progress) &&
      Object.entries(f.progress).every(
        ([key, n]) => Number.isFinite(n) && n >= 0 && n < (costs.get(key) ?? 0),
      ),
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

type LegacyMetadata = { version: 1 | 2; tick: number; seed: string; name: string; color: string }
type ArchivedSnapshot = Snapshot | { version: 1 | 2; world: LegacyMetadata }

// Read only enough of older saves to list them. Their original bytes remain available for export.
export function inspectSnapshot(text: string): ArchivedSnapshot {
  requireValid(string(text) && text.length <= maxBytes && bytes(text) <= maxBytes, 'maximum size is 32 MiB')
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Unreadable JSON. Choose a Votive save file.')
  }
  requireValid(data?.format === 'votive' && [1, 2, 3].includes(data.version), 'unsupported save version')
  const { version, world, view } = data
  requireValid(world?.version === version && natural(world.tick) && string(world.seed), 'world header')
  if (version !== 3) {
    const f = world.factions?.p
    requireValid(string(f?.name) && color(f.color), 'legacy civilization')
    return { version, world: { version, tick: world.tick, seed: world.seed, name: f.name, color: f.color } }
  }
  walk(data)
  requireValid(record(view), 'view settings')
  checkWorld(world)
  return { format: 'votive', version: 3, world, view }
}
export function playable(data: ArchivedSnapshot): Snapshot {
  if (data.version !== 3)
    throw new Error('This world needs an earlier version of Votive. Its original file can still be exported.')
  return data
}
export function decodeSnapshot(text: string): Snapshot {
  return playable(inspectSnapshot(text))
}
export function encodeSnapshot(world: World, view: any = {}) {
  const text = JSON.stringify({ format: 'votive', version: 3, world, view }, (_, v) => {
    if (typeof v === 'number') requireValid(Number.isFinite(v), 'non-finite value')
    return v
  })
  decodeSnapshot(text)
  return text
}
