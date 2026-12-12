import { World, Faction, Entity, Point, dist, log, live, move } from './model'
import { tickEconomy, cmdEconomy, release } from './economy'
import { cmdDirect } from './direct'
import { tickCivic, cmdCivic } from './civic'
import { tickSteward, cmdSteward } from './steward'
import { control, rekindle, pilot } from './pilot'
import { workMana } from './mana'
import { tickRivals } from './rivals'
import { tickFrontier, cmdFrontier } from './frontier'
import { visible } from './vision'
import { tickWar, cmdWar } from './war'
export interface Options {
  seed?: string
  name?: string
  color?: string
  aggression?: number
  productivity?: number
  abundance?: number
}
import { foundFaction, palette, rivalColors } from './factions'
export { palette, hex, rivalColors } from './factions'
export function createWorld(o: Options = {}): World {
  const w: World = {
    version: 2,
    seed: o.seed || 'first-light',
    tick: 0,
    serial: 0,
    entities: {},
    factions: {},
    events: [],
    aggression: o.aggression ?? 40,
    productivity: o.productivity ?? 1,
    abundance: o.abundance ?? 1,
    seq: 0,
    plans: [],
  }
  const color = o.color || palette[0],
    [red, blue] = rivalColors(color)
  foundFaction(w, 'p', o.name || 'Aster', color, 0, 0)
  foundFaction(w, 'r1', 'Vesper', red, 3072, -1024)
  foundFaction(w, 'r2', 'Orison', blue, -3072, 1024)
  return w
}
export function cmdCore(w: World, f: Faction, a: string, p: any): string | undefined {
  if (a === 'control') return control(w, f, p.target)
  if (a === 'rekindle') return rekindle(w, f)
  if (f.recalling && (['move','mine','loadShip','unload','assist','attack','survey','cast'].includes(a) ||
    (a === 'birth' && p.target === f.god))) return 'Returning to temple.'
  if (a === 'move') {
    const g = w.entities[f.god]
    if (g.dead || f.state !== 'Alive' || !validPoint(p)) return 'Cannot travel there'
    release(g)
    g.dest = { x: p.x, y: p.y }
    g.status = 'In flight'
    return ''
  }
  if (a === 'sliders') {
    if (!(
      p.aggression >= 0 &&
      p.aggression <= 100 &&
      p.productivity >= 0.5 &&
      p.productivity <= 2 &&
      p.abundance >= 0.5 &&
      p.abundance <= 2
    ))
      return 'Outside supported range'
    w.aggression = +p.aggression
    w.productivity = +p.productivity
    w.abundance = +p.abundance
    return ''
  }
}
const validPoint = (p: Point) =>
  Number.isFinite(p.x) && Number.isFinite(p.y) && Math.max(Math.abs(p.x), Math.abs(p.y)) < 1e12
export interface Order {
  seq: number
  tick: number
  faction: string
  type: string
  p: any
}
export function execute(w: World, o: Order) {
  const f = w.factions[o.faction],
    a = o.type,
    p = o.p
  if (o.seq !== w.seq + 1 || o.tick !== w.tick || !f || typeof a !== 'string' || !p) return 'Expired order'
  w.seq = o.seq
  if (f.state !== 'Alive' && !(f.state === 'Fallen' && a === 'offer')) return 'No authority in this state'
  if (('x' in p || 'y' in p) && !validPoint(p)) return 'Invalid location'
  const t = w.entities[p.target]
  if (t && t.owner && t.owner !== f.id && !visible(w, f, t)) return 'Target outside sight'
  for (const fn of [cmdCore, cmdDirect, cmdEconomy, cmdSteward, cmdFrontier, cmdCivic, cmdWar]) {
    const result = fn(w, f, a, p)
    if (result !== undefined) {
      if (!result && ['move','mine','loadShip','unload','assist','survey'].includes(a) && (!p.actor || p.actor === f.god)) {
        const g = w.entities[f.god]
        delete g.automatic
        if (a !== 'move') delete g.focus
      }
      return result
    }
  }
  return 'Unknown action · ' + a
}
export function command(w: World, type: string, p: any = {}, faction = 'p') {
  return execute(w, { seq: w.seq + 1, tick: w.tick, faction, type, p })
}
function fly(w: World, g: Entity) {
  if (!g.dest || g.dead || g.task || g.role === 'survey') return
  const p = g.dest,
    dx = p.x - g.x,
    dy = p.y - g.y,
    d = Math.hypot(dx, dy)
  if (d < 0.2) {
    release(g)
    g.speed = 0
    return
  }
  if (!workMana(w.factions[g.owner], g, .5 / 20)) return
  let target = p,
    nearest = Infinity
  for (const b of Object.values(w.entities)) {
    if (b.dead || !(b.kind === 'building' || b.kind === 'resource')) continue
    const x = b.x - g.x,
      y = b.y - g.y,
      m = (dx * x + dy * y) / d,
      off = (x * dy - y * dx) / d,
      r = b.r + 6
    if (m <= 0 || m > Math.min(90, d) || m >= nearest || Math.abs(off) > r || dist(p, b) <= r) continue
    nearest = m
    const side = off < 0 ? 1 : -1
    target = { x: b.x + (side * (r + 5) * dy) / d, y: b.y - (side * (r + 5) * dx) / d }
  }
  g.speed = Math.min(125, (g.speed ?? 0) + 19, Math.sqrt(760 * d))
  if (move(g, target, g.speed) && target === p) {
    release(g)
    g.speed = 0
  }
}
export function step(w: World) {
  if (w.factions.p.state === 'Extinct') return
  for (const order of w.plans.splice(0)) {
    const error = command(w, order.type, order.p)
    if (error) log(w, order.type + ' · ' + error, undefined, 'alert')
  }
  w.tick++
  tickRivals(w)
  for (const f of Object.values(w.factions)) if (f.state === 'Alive') {
    pilot(w, f)
    if (!f.recalling) fly(w, w.entities[f.god])
  }
  tickSteward(w)
  tickEconomy(w)
  tickFrontier(w)
  tickWar(w)
  tickCivic(w)
}
