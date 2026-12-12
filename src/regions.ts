import { Entity, Faction, Point, World, dist, spawn } from './model'

export const CHUNK = 1024
export const biomes = [
  'Quiet Belt',
  'Glass Shoals',
  'Pale Drift',
  'Solar Reach',
  'Rift Garden',
  'Hollow Expanse',
] as const
export const regionGuide = {
  'Quiet Belt': 'Iron and copper veins · short approaches · little advanced stock',
  'Glass Shoals': 'Rich clear and Tide crystals · dust cuts sight by 35% for 20 s in every 120',
  'Pale Drift': 'Ice belts · loaded transit slows 30% in the debris band',
  'Solar Reach': '18 power per collector · 30 s eclipses reduce generation by 75%',
  'Rift Garden': 'Rich Ember crystals · flux blooms for 60 s every 90 s · loaded transit slows during flares',
  'Hollow Expanse': 'Long sight lines · few resources',
}
function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  h ^= h >>> 16
  h = Math.imul(h, 0x7feb352d)
  h ^= h >>> 15
  h = Math.imul(h, 0x846ca68b)
  return (h ^ (h >>> 16)) >>> 0
}
export const tile = (x: number) => Math.floor((x + CHUNK / 2) / CHUNK)
export const key = (p: Point) => tile(p.x) + ',' + tile(p.y)
export function biome(w: World, p: Point) {
  const k = key(p)
  return biomes[w.regions?.[k] ?? hash(w.seed + ':region:' + k) % 6]!
}
export function signatures(w: World, p: Point) {
  const b = biome(w, p)
  return b + ' · ' + regionGuide[b]
}
export const eclipse = (w: World) => w.tick % 6000 >= 5400
export const solar = (w: World, p: Point) => (biome(w, p) === 'Solar Reach' ? (eclipse(w) ? 4.5 : 18) : 12)
export const rift = (w: World, _p: Point) => w.tick % 1800 < 1200
export const flare = (w: World) => w.tick % 1800 >= 1100 && w.tick % 1800 < 1320
export function transit(w: World, p: Point) {
  const b = biome(w, p)
  if (b === 'Pale Drift' && Math.abs(p.y - tile(p.y) * CHUNK) <= 130) return 0.7
  return b === 'Rift Garden' && flare(w) ? 0.6 : 1
}
export function sight(w: World, e: Entity) {
  const b = biome(w, e)
  return b === 'Glass Shoals' && w.tick % 2400 < 400 ? 0.65 : b === 'Hollow Expanse' ? 1.3 : 1
}

const names = {
  O: 'Iron ore seam', I: 'Ice belt', X: 'Clear crystal spires', F: 'Flux rift',
  C: 'Copper ore vein', R: 'Ember crystal bloom', Z: 'Tide crystal fan',
}
type Raw = keyof typeof names
const reserve = { O: 1800, I: 900, X: 640, F: 0, C: 360, R: 16, Z: 16 },
  rate = { O: 2, I: 1, X: 0.5, F: 0, C: 0.4, R: 0.025, Z: 0.025 }

// Extend the original seeded sequence without renumbering a single old landmark.
// During migration only, avoid structures that were built before these deposits existed.
export function populate(w: World, cx: number, cy: number, settled?: Faction, occupied?: Entity[]) {
  const k = cx + ',' + cy
  if (!occupied) {
    if (w.chunks[k] > 0) return
    w.chunks[k] = 1
  }
  let n = 0
  const rand = () => hash(w.seed + ':v1:' + k + ':' + ++n) / 4294967296
  const jitter = (m: number) => Math.round((rand() - 0.5) * 2 * m)
  const x = cx * CHUNK,
    y = cy * CHUNK
  const b = biome(w, { x, y })
  let i = 0, extra = false
  function add(type: Raw, dx: number, dy: number, m = 1, r = 20) {
    const factor = m * (settled && settled.id !== 'p' ? w.abundance : 1)
    const cap = Math.round(reserve[type] * factor)
    const id = 'd' + k + ':' + ++i,
      angle = rand() * 6.28
    if (w.entities[id] || (occupied && !extra)) return
    let point = { x: x + dx, y: y + dy }
    if (occupied) {
      for (let j = 0; occupied.some((e) => dist(e, point) < e.r + r + 12); j++) {
        if (j >= 120) return
        const a = angle + j * 2.4
        const radius = 175 + (j % 16) * 11
        point = { x: x + Math.round(Math.cos(a) * radius), y: y + Math.round(Math.sin(a) * radius) }
      }
    }
    const deposit = spawn(w, {
      id,
      kind: 'resource',
      ...point,
      type,
      stock: cap,
      cap,
      regen: rate[type] * factor,
      surveyed: {},
      scanned: {},
      seen: {},
      name: names[type],
      r,
      home: settled?.temple ?? '',
      born: 0,
      angle,
    })
    if (occupied) {
      deposit.migrated = true
      occupied.push(deposit)
    }
  }
  if (settled) {
    add('O', 102 + jitter(7), -38 + jitter(8), 1, 19)
    add('O', -172 + jitter(20), 92 + jitter(22), 0.75, 24)
    add('I', 275 + jitter(15), -172 + jitter(12), 0.7, 23)
    add('X', -291 + jitter(12), -131 + jitter(18), 0.7, 18)
    extra = true
    add('C', -90 + jitter(7), -122 + jitter(7), 1, 17)
    add('O', 171 + jitter(10), 95 + jitter(8), 0.55, 16)
    add('I', -12 + jitter(18), 224 + jitter(13), 0.45, 17)
    add('X', 114 + jitter(12), -213 + jitter(17), 0.45, 14)
    add('C', 148 + jitter(18), 256 + jitter(15), 0.8, 15)
    add('O', -304 + jitter(13), 42 + jitter(17), 0.6, 18)
    add('R', -16 + jitter(20), -311 + jitter(13), 1, 16)
    add('Z', -195 + jitter(16), 242 + jitter(15), 1, 17)
    return
  }
  if (b === 'Hollow Expanse') {
    add('O', jitter(380), jitter(380), 0.35, 14)
    return
  }
  add('O', -113 + jitter(36), 48 + jitter(55), b === 'Rift Garden' ? 2 : 1, 23)
  add('I', 142 + jitter(55), -93 + jitter(43), b === 'Pale Drift' ? 2 : 0.65, 21)
  if (b === 'Rift Garden') {
    add('F', 98 + jitter(32), 123 + jitter(36), 1, 31)
  }
  add('X', -180 + jitter(72), -198 + jitter(57), b === 'Glass Shoals' ? 2 : 0.6, 18)
  const c = b === 'Pale Drift' ? 'I' : b === 'Glass Shoals' ? 'X' : 'O'
  add(c, 316 + jitter(76), 197 + jitter(124), 0.8, 16)
  add('O', -348 + jitter(60), 284 + jitter(110), 0.8, 21)
  extra = true
  add('C', -215 + jitter(10), -54 + jitter(10), b === 'Solar Reach' ? 2 : 1, 18)
  if (b === 'Rift Garden') add('R', 196 + jitter(22), -250 + jitter(16), 4, 21)
  if (b === 'Glass Shoals') add('Z', 56 + jitter(20), -265 + jitter(18), 4, 21)
}
export function homeland(w: World, f: Faction) {
  const t = w.entities[f.temple],
    cx = tile(t.x),
    cy = tile(t.y)
  w.regions ??= {}
  w.chunks ??= {}
  for (const [x, y, i] of [
    [0, 0, 0],
    [1, 0, 3],
    [0, -1, 4],
    [-1, 0, 1],
    [0, 1, 2],
  ]) {
    const k = cx + x + ',' + (cy + y)
    if (!w.chunks[k]) w.regions[k] = i
  }
  populate(w, cx, cy, f)
}
