import type { World } from './model'
import { buildings, goods } from './data'

export type Snapshot = { format: 'votive'; version: 1; world: World; view: any }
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
    // Includes staged lots and buffers, not just visible inventories.
    if ('g' in node && 'n' in node && ('origin' in node || 'owner' in node)) {
      requireValid(
        ['O', 'I', 'X', 'F', 'A', 'K', 'B', 'E'].includes(node.g) &&
          natural(node.n) &&
          string(node.origin) &&
          string(node.owner),
        'cargo lot',
      )
    }
  }
}

function checkWorld(w: World) {
  requireValid(w?.version === 1, 'unrecognized world version')
  requireValid(
    string(w.seed) && w.seed.length <= 512 && natural(w.tick) && natural(w.serial),
    'seed or clock',
  )
  requireValid(
    bounded(w.aggression, 0, 100) && bounded(w.productivity, 0.5, 2) && bounded(w.abundance, 0.5, 2),
    'rival settings',
  )
  requireValid(record(w.entities) && record(w.factions) && record(w.factions.p), 'entities or factions')
  requireValid(
    natural(w.seq) && Array.isArray(w.plans) && w.plans.every((o: any) => string(o?.type) && record(o.p)),
    'pending commands',
  )
  requireValid(record(w.chunks) && record(w.regions), 'universe generation')
  const ids = new Set<string>()
  const has = (key: any) => id(key) && !!w.entities[key]
  const roster = (list: any) =>
    Array.isArray(list) &&
    list.every((i) => has(i) && w.entities[i].kind === 'dot') &&
    new Set(list).size === list.length
  const gods = new Set<string>()
  for (const [key, e] of Object.entries(w.entities)) {
    requireValid(id(key) && e?.id === key && !ids.has(e.id), 'entity identifier')
    ids.add(key)
    requireValid(['building', 'god', 'dot', 'resource', 'cache', 'relic'].includes(e.kind), 'entity kind')
    requireValid(
      [e.name, e.owner, e.home, e.type, e.role, e.status].every(string) && strings(e.history),
      'identity',
    )
    requireValid(
      [e.built, e.dead, e.paused, e.powered].every((x) => typeof x === 'boolean'),
      'entity state',
    )
    requireValid(
      [e.hp, e.maxHp, e.angle, e.priority].every(Number.isFinite) &&
        natural(e.born) &&
        bounded(e.r, 0, 10000) &&
        bounded(e.x, -1e12, 1e12) &&
        bounded(e.y, -1e12, 1e12),
      'entity coordinates or values',
    )
    requireValid(
      Array.isArray(e.inv) && e.inv.every((l) => record(l) && 'n' in l && 'g' in l && 'origin' in l),
      'inventory',
    )
    if (e.kind === 'building')
      requireValid(Object.hasOwn(buildings, e.type) && id(e.owner) && has(e.home), 'building')
    if (e.kind === 'resource')
      requireValid(
        ['O', 'I', 'X', 'F'].includes(e.type) &&
          natural(e.stock) &&
          natural(e.cap) &&
          record(e.seen) &&
          record(e.scanned) &&
          record(e.surveyed),
        'resource',
      )
    if (e.kind === 'dot' || e.kind === 'god') requireValid(id(e.owner) && has(e.home), 'home reference')
    if (e.kind === 'dot' && e.rank !== undefined) requireValid(natural(e.rank) && e.rank <= 3, 'rank')
    if (e.service)
      requireValid(
        has(e.service.ground) && ['enlist', 'release', 'refit'].includes(e.service.action),
        'training ground',
      )
    if (e.owner) requireValid(id(e.owner) && w.factions[e.owner], 'faction reference')
    if (e.kind === 'god') {
      requireValid(!gods.has(e.owner) && w.factions[e.owner]?.god === key, 'god identity')
      gods.add(e.owner)
    }
  }
  for (const [key, f] of Object.entries(w.factions)) {
    requireValid(id(key) && f?.id === key && !ids.has(key), 'faction identifier')
    ids.add(key)
    requireValid(
      string(f.name) && /^#[\da-f]{6}$/i.test(f.color) && natural(f.age) && bounded(f.age, 1, 5),
      'civilization',
    )
    requireValid(
      ['Alive', 'Fallen', 'Extinct', 'Reviving'].includes(f.state) &&
        strings(f.tech) &&
        Number.isFinite(f.devotion) &&
        Number.isFinite(f.knowledge),
      'progress',
    )
    requireValid(
      gods.has(key) &&
        has(f.temple) &&
        w.entities[f.temple].type === 'temple' &&
        w.entities[f.temple].owner === key &&
        w.entities[f.god].dead === (f.state !== 'Alive'),
      'original temple or god reference',
    )
    if (f.state === 'Fallen' || f.state === 'Reviving') {
      const r = f.ritual
      requireValid(
        record(r) &&
          natural(r.tick) &&
          natural(r.remaining) &&
          natural(r.service) &&
          natural(r.offered) &&
          roster(r.eligible) &&
          roster(r.lost) &&
          Array.isArray(r.queue) &&
          roster(r.queue.map((p: any) => p?.id)) &&
          Array.isArray(r.losses) &&
          roster(r.losses.map((p: any) => p?.id)),
        'altar queue',
      )
    }
    requireValid(f.companies === undefined || Array.isArray(f.companies), 'companies')
    for (const c of f.companies ?? []) {
      requireValid(
        id(c?.id) && !ids.has(c.id) && roster(c.members) && record(c.order) && Array.isArray(c.queue),
        'company',
      )
      ids.add(c.id)
    }
  }
  requireValid(Array.isArray(w.routes), 'trade routes')
  for (const r of w.routes) {
    requireValid(
      id(r?.id) &&
        !ids.has(r.id) &&
        id(r.f) &&
        w.factions[r.f] &&
        has(r.a) &&
        has(r.b) &&
        roster(r.crew) &&
        Object.hasOwn(goods, r.g) &&
        natural(r.goal) &&
        Array.isArray(r.shots),
      'trade route',
    )
    ids.add(r.id)
  }
  requireValid(Array.isArray(w.events), 'history')
  for (const event of w.events) {
    requireValid(
      id(event?.id) && !ids.has(event.id) && natural(event.tick) && string(event.text) && string(event.kind),
      'history entry',
    )
    ids.add(event.id)
  }
  for (const key of ids)
    if (/^e\d+$/.test(key)) requireValid(Number(key.slice(1)) <= w.serial, 'identifier sequence')
}

// Forward-incompatible formats fail without opening a write transaction.
export function decodeSnapshot(text: string): Snapshot {
  requireValid(string(text) && text.length <= maxBytes && bytes(text) <= maxBytes, 'maximum size is 32 MiB')
  let data: Snapshot
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Unreadable JSON. Choose a Votive save file.')
  }
  requireValid(data?.format === 'votive' && data.version === 1, 'unsupported save version')
  walk(data)
  checkWorld(data.world)
  requireValid(record(data.view), 'view settings')
  return data
}
export function encodeSnapshot(world: World, view: any = {}) {
  const text = JSON.stringify({ format: 'votive', version: 1, world, view }, (_, v) => {
    if (typeof v === 'number') requireValid(Number.isFinite(v), 'non-finite value')
    return v
  })
  decodeSnapshot(text)
  return text
}
