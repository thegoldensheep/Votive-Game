export type ID = string
export type Good = 'O' | 'I' | 'X' | 'F' | 'A' | 'K' | 'B' | 'E' | 'C' | 'W' | 'R' | 'Z' | 'T'
export type Cost = Partial<Record<Good, number>>
export type Lot = {
  g: Good
  n: number
  origin: ID
  owner: ID
  batch?: ID
  local?: boolean
  via?: ID
  delivered?: boolean
  [k: string]: any
}
export type Inventory = Lot[]
export interface Point {
  x: number
  y: number
}
export type Kind = 'god' | 'dot' | 'building' | 'resource' | 'cache' | 'relic'
export interface Entity extends Point {
  id: ID
  kind: Kind
  name: string
  owner: ID
  home: ID
  inv: Inventory
  r: number
  hp: number
  maxHp: number
  born: number
  history: string[]
  type: string // building key, resource Good or empty
  built: boolean
  dead: boolean
  powered: boolean
  role: string // god, auto, mine, haul, build, operate, study, pray, soldier, route, ...
  angle: number
  status: string
  priority: number
  paused: boolean
  [k: string]: any
}
export interface Faction {
  id: ID
  name: string
  color: string
  god: ID
  temple: ID
  age: number
  state: 'Alive' | 'Fallen' | 'Extinct' | 'Reviving'
  devotion: number
  knowledge: number
  tech: string[]
  [k: string]: any
}
export interface World {
  version: number
  seed: string
  tick: number
  serial: number
  entities: Record<ID, Entity>
  factions: Record<ID, Faction>
  aggression: number
  productivity: number
  abundance: number
  events: { id: string; tick: number; text: string; target?: ID; kind: string }[]
  [k: string]: any
}
export const player = 'p'
export const dist = (a: Point, b: Point) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2)
export const uid = (w: World) => 'e' + ++w.serial
// Cache enumeration order only. Every query rechecks liveness and ownership,
// including deaths, returns and transfers in the current tick. All insertions
// go through spawn. Reloaded worlds have fresh maps and cannot share the cache.
const enumeration = new WeakMap<Record<ID, Entity>, Entity[]>()
export function invalidate(w: World) {
  enumeration.delete(w.entities)
}
export function spawn(w: World, p: Partial<Entity> & Point & { kind: Kind }): Entity {
  const id = p.id ?? uid(w)
  enumeration.delete(w.entities)
  return (w.entities[id] = {
    id,
    name: id,
    owner: '',
    home: '',
    inv: [],
    r: 3,
    hp: p.maxHp ?? 100,
    maxHp: 100,
    born: w.tick,
    history: [],
    type: '',
    built: true,
    dead: false,
    powered: true,
    role: 'auto',
    angle: 0,
    status: 'Idle',
    priority: 1,
    paused: false,
    ...p,
  })
}
export function live(w: World, owner?: ID) {
  let all = enumeration.get(w.entities)
  if (!all) enumeration.set(w.entities, (all = Object.values(w.entities)))
  const result: Entity[] = []
  for (const e of all) if (!e.dead && (owner === undefined || e.owner === owner)) result.push(e)
  return result
}
export function log(w: World, text: string, target?: ID, kind = 'info') {
  w.events.unshift({ id: uid(w), tick: w.tick, text, target, kind })
  if (w.events.length > 200) w.events.pop()
}
export function move(e: Entity, p: Point, speed = 55, range = 0) {
  const d = dist(e, p)
  if (d <= range + 0.0001) return true
  e.angle = Math.atan2(p.y - e.y, p.x - e.x)
  const s = Math.min(d - range, speed / 20) / d
  e.x += (p.x - e.x) * s
  e.y += (p.y - e.y) * s
  return d - range <= speed / 20
}
