import { workMana } from './mana'
import { military } from './military'
import { Entity, Faction, ID, Point, World, dist, live, log, move, invalidate } from './model'
import { key, biome, homeland, populate, regionGuide, sight, tile } from './regions'
import { blessed, bonus, onSite } from './civic'
import { release } from './economy'
import { buildings } from './data'

type Field = { e: Entity; r: number }
const cache = new WeakMap<World, Map<ID, { tick: number; grid: Map<string, Field[]>; all: Field[] }>>()
const cell = (x: number) => Math.floor(x / 200)
function sensors(w: World, f: Faction) {
  if (!cache.has(w)) cache.set(w, new Map())
  const saved = cache.get(w)!.get(f.id)
  if (saved?.tick === w.tick) return saved
  const grid = new Map<string, Field[]>(),
    all: Field[] = []
  const watchRadius = f.relics?.some((r: { name: string }) => r.name === military.relics[1].name)
    ? military.relics[1].radius
    : 275
  for (const e of live(w, f.id)) {
    const base =
      e.kind === 'god'
        ? 340 * (blessed(f, 'Clarity') ? 1.25 : 1)
        : e.kind === 'dot'
          ? e.scout
            ? 255
            : 88
          : e.kind !== 'building' || !e.built
            ? 0
            : e.type === 'temple'
              ? 360 * (1 + bonus(f, 'g1') / 100)
              : e.type === 'hub'
                ? 360
                : e.type === 'relay'
                  ? 220
                  : e.type === 'tower' && e.powered
                    ? 480
                    : e.type === 'watch' && e.powered
                      ? watchRadius
                      : 64
    if (!base) continue
    const field = { e, r: base * sight(w, e) }
    all.push(field)
    for (let x = cell(e.x - field.r); x <= cell(e.x + field.r); x++)
      for (let y = cell(e.y - field.r); y <= cell(e.y + field.r); y++) {
        const k = x + ',' + y
        if (!grid.has(k)) grid.set(k, [])
        grid.get(k)!.push(field)
      }
  }
  const current = { tick: w.tick, grid, all }
  cache.get(w)!.set(f.id, current)
  return current
}
export function visible(w: World, f: Faction, p: Point) {
  return (
    sensors(w, f)
      .grid.get(cell(p.x) + ',' + cell(p.y))
      ?.some(
        ({ e, r }) => !e.dead && Math.abs(e.x - p.x) <= r && Math.abs(e.y - p.y) <= r && dist(e, p) <= r,
      ) ?? false
  )
}
const mark = (p: Point) => Math.floor(p.x / 64) + ',' + Math.floor(p.y / 64)
export function known(w: World, f: Faction, p: Point) {
  if ((p as Entity).kind === 'resource') return (p as Entity).seen?.[f.id] !== undefined || visible(w, f, p)
  return !!f.chart?.[mark(p)] || visible(w, f, p)
}
export function site(w: World, f: Faction, e: Entity, requested?: Point): Point | undefined {
  if (!e || e.kind !== 'resource' || e.type !== 'O' || !e.regen || !e.scanned?.[f.id]) return
  const around = live(w).filter((b) => b.kind === 'building' || b.kind === 'resource')
  const clear = (p: Point) =>
    around.every(
      (b) =>
        dist(b, p) >=
        (b.owner === f.id && ['temple', 'hub'].includes(b.type) ? 720 : b.r + buildings.hub.r + 16),
    )
  const custom = requested ?? (f.outpost?.ore === e.id ? f.outpost : undefined)
  if (custom)
    return dist(custom, e) <= 360 && known(w, f, custom) && clear(custom)
      ? { x: custom.x, y: custom.y }
      : undefined
  for (let i = 0; i < 12; i++) {
    const p = {
      x: e.x + Math.round(Math.cos((i * Math.PI) / 6) * 96),
      y: e.y + Math.round(Math.sin((i * Math.PI) / 6) * 96),
    }
    if (clear(p)) return p
  }
}
function finish(w: World, f: Faction, e: Entity) {
  e.scanned[f.id] = true
  e.surveyed[f.id] = true
  if (f.id === 'p') log(w, e.name + ' surveyed · ' + biome(w, e), e.id, 'discover')
  if (site(w, f, e)) onSite(w, f, e)
}
export function survey(w: World, f: Faction, id: ID) {
  const e = w.entities[id],
    u = w.entities[f.god]
  if (!e || e.kind !== 'resource' || e.dead || e.seen?.[f.id] === undefined)
    return 'Find a resource within sensor range.'
  if (e.scanned[f.id]) return 'Site already surveyed.'
  if (f.state !== 'Alive' || u.dead) return 'Requires a living pilot.'
  release(u)
  delete u.dest
  u.role = 'survey'
  u.scan = id
  u.progressScan = 0
  u.status = 'Approaching ' + e.name
  return ''
}
function discover(w: World, f: Faction) {
  f.chart ??= {}
  f.biomes ??= {}
  f.sightings ??= {}
  const { all } = sensors(w, f)
  for (const { e, r } of all) {
    for (let x = tile(e.x - r); x <= tile(e.x + r); x++)
      for (let y = tile(e.y - r); y <= tile(e.y + r); y++) {
        const k = x + ',' + y
        if (!(w.chunks[k] > 0)) populate(w, x, y)
        w.chunks[k] = w.tick + 1
      }
    if (e.x === e.mappedX && e.y === e.mappedY && r === e.mappedR && e.mappedBy === f.id) continue
    e.mappedX = e.x
    e.mappedY = e.y
    e.mappedR = r
    e.mappedBy = f.id
    for (let x = Math.floor((e.x - r) / 64); x <= Math.floor((e.x + r) / 64); x++)
      for (let y = Math.floor((e.y - r) / 64); y <= Math.floor((e.y + r) / 64); y++) {
        if ((x * 64 + 32 - e.x) ** 2 + (y * 64 + 32 - e.y) ** 2 <= r * r) f.chart[x + ',' + y] = 1
      }
    const b = biome(w, e)
    if (!f.biomes[b]) {
      f.biomes[b] = 1
      if (f.id === 'p' && w.tick) log(w, b + ' · ' + regionGuide[b], e.id, 'discover')
    }
  }
  const scouts = all.filter((v) => v.e.scout)
  for (const e of live(w)) {
    if (e.owner === f.id || !visible(w, f, e)) continue
    if (e.kind === 'resource') {
      e.seen ??= {}
      e.surveyed ??= {}
      e.scanned ??= {}
      e.seen[f.id] = w.tick
      if (e.type === 'I' || e.type === 'O' || e.type === 'C') e.surveyed[f.id] = true
      if (e.surveyed[f.id]) {
        e.lastStock ??= {}
        e.lastStock[f.id] = e.stock
      }
      if (!e.scanned[f.id] && scouts.some((v) => dist(v.e, e) <= 85)) {
        e.scoutScan ??= {}
        e.scoutScan[f.id] = (e.scoutScan[f.id] ?? 0) + 5
        if (e.scoutScan[f.id] >= 20) finish(w, f, e)
      }
    } else if (e.kind === 'building' || e.kind === 'god') {
      f.sightings[e.id] = {
        id: e.id,
        tick: w.tick,
        owner: e.owner,
        name: e.name,
        x: e.x,
        y: e.y,
        kind: e.kind,
        type: e.type,
      }
    }
  }
  for (const s of Object.values<any>(f.sightings))
    if (s.tick !== w.tick && visible(w, f, s)) delete f.sightings[s.id]
}
export function startFrontier(w: World, f: Faction) {
  w.routes ??= []
  homeland(w, f)
  discover(w, f)
}
export function tickVision(w: World) {
  if (w.tick % 20 === 0)
    for (const e of live(w)) {
      if (e.kind !== 'resource' || !e.regen || e.stock >= e.cap) continue
      e.regenPart = (e.regenPart ?? 0) + Math.round(e.regen * 1000)
      const n = Math.min(e.cap - e.stock, Math.floor(e.regenPart / 1000))
      e.regenPart %= 1000
      e.stock += n
      e.recovered = (e.recovered ?? 0) + n
    }
  for (const f of Object.values(w.factions)) {
    if (f.state === 'Extinct') continue
    const u = w.entities[f.god]
    if (u && !u.dead && u.role === 'survey' && f.state === 'Alive') {
      const target = w.entities[u.scan]
      if (!target || target.scanned[f.id]) release(u)
      else if ((dist(u, target) <= target.r + 30.0001 || workMana(f, u, .5 / 20)) &&
               move(u, target, 95, target.r + 30)) {
        const scanTicks = f.relics?.some((r: { name: string }) => r.name === military.relics[0].name)
          ? military.relics[0].duration
          : 40
        u.progressScan++
        u.status = 'Survey ' + Math.ceil((u.progressScan / scanTicks) * 100) + '%'
        if (u.progressScan >= scanTicks) {
          if (!workMana(f, u, 3)) u.progressScan = scanTicks - 1
          else {
            finish(w, f, target)
            release(u)
            u.status = 'Survey complete'
          }
        }
      }
    }
    if (w.tick % 5 === 0) discover(w, f)
  }
  // Evict untouched features outside all sensor margins. Discovered terrain
  // stays addressable by ID for jobs, landmarks, bookmarks and old sightings.
  // A negative timestamp sentinel prevents a rival claiming visited terrain.
  if (w.tick % 600 === 0 && w.tick > 1200) {
    let dirty = false
    for (const e of live(w)) {
      if (
        e.kind !== 'resource' ||
        e.home ||
        e.migrated ||
        e.stock !== e.cap ||
        Object.keys(e.seen).length ||
        e.extracted ||
        e.recovered
      )
        continue
      const k = key(e)
      if (w.tick - w.chunks[k] < 1200) continue
      w.chunks[k] = -1
      delete w.entities[e.id]
      dirty = true
    }
    if (dirty) invalidate(w)
  }
  if (w.tick % 6000 === 4200) {
    const homes = live(w, 'p').filter((e) => e.built && e.type === 'solar' && biome(w, e) === 'Solar Reach')
    if (homes.length)
      log(
        w,
        'Eclipse in 60 s · 30 s at −75% · ' + homes.length * 13.5 + ' power at risk',
        homes[0].id,
        'alert',
      )
  }
}
