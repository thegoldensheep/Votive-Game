import { Entity, Point, Raw, World, dist, live, spawn } from './model'
import { goods } from './data'

const size = 960
const tile = (n: number) => Math.floor(n / size + 0.5)
const reserve: Record<Raw, number> = { O: 1800, C: 360, I: 900, R: 80, X: 80, Z: 80, N: 0 }
const localReserve: Record<Raw, number> = { O: 240, C: 120, I: 90, R: 24, X: 24, Z: 24, N: 0 }
const localRate: Record<Raw, number> = { O: 4, C: 8, I: 6, R: 30, X: 30, Z: 30, N: Infinity }
const remoteRate: Record<Raw, number> = { O: 1, C: 3, I: 2, R: 8, X: 8, Z: 8, N: Infinity }
const local = (e: Point) => Math.hypot(e.x, e.y) <= 360
export function renewalSeconds(e: Entity) {
  const seconds = (local(e) ? localRate : remoteRate)[e.type as Raw]
  return e.favoredSeam ? Math.round(seconds * 0.8) : seconds
}

// Exploration hints use the nearest seam. Its stock stays hidden until survey.
export function prospect(w: World, raw: Raw): Entity | undefined {
  const home = w.entities[w.factions.p.temple]
  return live(w).filter(e => e.kind === 'resource' && e.type === raw)
    .sort((a, b) => dist(a, home) - dist(b, home) || a.id.localeCompare(b.id))[0]
}
const foreignColors = ['#ff7886', '#a794ff', '#62e9d5', '#ffba69']
const names = ['Vesper', 'Orison', 'Solace', 'Cinder']

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  h ^= h >>> 16
  h = Math.imul(h, 0x7feb352d)
  h ^= h >>> 15
  h = Math.imul(h, 0x846ca68b)
  return (h ^ (h >>> 16)) >>> 0
}

export function neighborColor(seed: string, playerColor: string) {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const player = rgb(playerColor)
  const distinct = foreignColors.filter(
    (color) => Math.hypot(...rgb(color).map((n, i) => n - player[i])) > 100,
  )
  return distinct[hash(seed) % distinct.length] ?? foreignColors[0]
}

// Cell-local random streams keep generation independent of the order of exploration.
// Deposits and landmarks are persistent, so the first one doubles as a cell marker.
export function populate(w: World, cx = 0, cy = 0) {
  const prefix = 'd' + cx + '-' + cy + '-'
  if (w.entities[prefix + '0']) return
  let draw = 0,
    index = 0
  const rand = () => hash(w.seed + ':' + prefix + ++draw) / 4294967296
  const jitter = (n: number) => Math.round((rand() * 2 - 1) * n)
  function add(type: Raw | 'ruin' | 'foreign', x: number, y: number, r: number, favored = false) {
    const base = {
      id: prefix + index++,
      type,
      x: x + size * cx,
      y: y + size * cy,
      angle: rand() * 2 * Math.PI,
      r,
      born: 0,
    }
    if (type === 'ruin' || type === 'foreign') {
      const n = Math.floor(rand() * names.length)
      const color = neighborColor(cx || cy ? w.seed + prefix : w.seed, w.factions.p.color)
      const name = type === 'ruin' ? 'Ruined temple' : names[n] + ' temple'
      spawn(w, { ...base, kind: 'landmark', name, color })
    } else {
      const cap = local(base) ? localReserve[type] : Math.round(reserve[type] * (0.8 + 0.4 * rand()))
      const seam = spawn(w, { ...base, kind: 'resource', name: goods[type], stock: cap, cap })
      if (favored) seam.favoredSeam = true
    }
  }
  if (!cx && !cy) {
    // Provide room to build near the temple and a short, reliable first trip.
    add('O', 98 + jitter(5), -26 + jitter(6), 18)
    add('C', -98 + jitter(7), -90 + jitter(7), 18)
    add('O', -135 + jitter(7), 63 + jitter(8), 22)
    add('O', 207 + jitter(10), 76 + jitter(10), 15)
    add('O', 110 + jitter(18), 296 + jitter(14), 20)
    add('C', -85 + jitter(13), 239 + jitter(12), 19)
    const advanced: Raw[] = ['I', 'R', 'X', 'Z']
    const [x, y] = [[64, 86], [-198, -44], [167, -98], [25, -208]][hash(w.seed + ':site') % 4]
    add(advanced[hash(w.seed + ':near') % 4], x + jitter(7), y + jitter(6), 16, true)
    add('N', 293 + jitter(8), -50 + jitter(25), 15)
    add('ruin', -105 + jitter(8), -251 + jitter(12), 29)
    add('foreign', 177 + jitter(7), -245 + jitter(11), 28)
    // Keep the guaranteed frontier inside this cell, beyond both starting
    // sight circles. Every advanced chain remains reachable on every seed.
    const rim: (Raw | 'ruin' | 'foreign')[] = [...advanced, 'O', 'C', 'ruin', 'foreign', 'N']
    const offset = rand() * Math.PI * 2
    for (let i = 0; rim.length; i++) {
      const [type] = rim.splice(Math.floor(rand() * rim.length), 1)
      const theta = offset + i * Math.PI * 2 / 9
      const radius = 430 + jitter(8)
      add(type, Math.round(Math.cos(theta) * radius), Math.round(Math.sin(theta) * radius),
        type === 'ruin' || type === 'foreign' ? 29 : 18)
    }
    return
  }

  // Sample separate grid squares with padding so neighboring cells can never overlap.
  const cells = Array.from({ length: 16 }, (_, i) => i)
  function scatter(type: Raw | 'ruin' | 'foreign', r: number) {
    const [cell] = cells.splice(Math.floor(rand() * cells.length), 1)
    add(
      type,
      (((cell % 4) - 1.5) * size) / 4 + jitter(75),
      ((Math.floor(cell / 4) - 1.5) * size) / 4 + jitter(75),
      r,
    )
  }
  const materials: Raw[] = ['O', 'O', 'C', 'I', 'R', 'X', 'Z']
  for (let i = 0; i < 9; i++)
    scatter(materials[Math.floor(rand() * materials.length)], 13 + Math.round(rand() * 10))
  if (rand() < 0.12) scatter('N', 15)
  if (rand() < 0.52) scatter(rand() < 0.3 ? 'foreign' : 'ruin', 29)
}

// Revealing terrain never surveys deposits or advances resource regeneration.
function expose(w: World, sensors: { e: Point; radius: number }[]) {
  for (const { e, radius } of sensors) {
    for (let x = tile(e.x - radius); x <= tile(e.x + radius); x++)
      for (let y = tile(e.y - radius); y <= tile(e.y + radius); y++) populate(w, x, y)
  }
  for (const e of live(w)) {
    if (e.kind !== 'resource' && e.kind !== 'landmark') continue
    if (!e.seen && sensors.some((s) => dist(s.e, e) <= s.radius)) e.seen = true
  }
}

export function reveal(w: World, e: Point, radius: number) {
  expose(w, [{ e, radius }])
}

export function discover(w: World) {
  const sensors = live(w)
    .filter((e) => (e.owner === 'p' && e.built) || e.beacon)
    .map((e) => ({
      e,
      radius: e.beacon
        ? 450
        : e.kind === 'god'
          ? 340
          : e.kind === 'dot'
            ? (e.patrol || (e.deployed && w.entities[e.post!].unitOrder?.kind === 'patrol')) && e.rest === undefined
              ? (w.factions.p.levels.scouting ? 176 : 88) * (1 + (e.militaryRanks?.pathfinding ?? 0) / 5) * (e.career === 'ranger' ? 1.5 : 1)
              : 88
            : e.type === 'temple'
              ? 360
              : 64,
    }))
  expose(w, sensors)
  if (!w.tick || w.tick % 20) return
  for (const e of live(w)) {
    if (e.kind === 'resource' && e.stock < e.cap && w.tick % (20 * renewalSeconds(e)) === 0) e.stock++
  }
}
