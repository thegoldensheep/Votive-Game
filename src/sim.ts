import { dist, live, log, spawn, type World } from './model'
import { buildings, cooldowns, serviceRadius, spawnIron, spawnMana } from './data'
import { leaveEncounter } from './encounters'
import { nextHome, tickEnergy } from './energy'
import { populate, discover } from './regions'
import { activeSite, needs, reserved } from './construction'
import { cmdEconomy, tickEconomy, spendStock, stored, population } from './economy'
import { ascend, offering, savingOffering } from './ascension'
import { cmdOutpost, tickOutposts } from './outpost'
import { cmdFaithPrompt } from './faithPrompt'
import { recordFocus } from './focus'
import { cmdDivine, tickDivine } from './divine'
import { cmdProgression, tickProgression } from './progression'

export const palette = ['#62e9d5', '#ffba69', '#a794ff', '#ff7886', '#78baff', '#c7ed77', '#ff9adf']
export const hex = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))

export interface Options {
  name?: string
  color?: string
  seed?: string
}

export function createWorld(o: Options = {}): World {
  const home = 'p-home',
    god = 'p-ship'
  const w: World = {
    version: 4,
    revision: 3,
    seed: o.seed || 'first-light',
    tick: 0,
    serial: 0,
    entities: {},
    events: [],
    factions: {
      p: {
        id: 'p',
        age: 1,
        name: o.name || 'Aster',
        color: o.color || palette[0],
        god,
        temple: home,
        charge: 100,
        kindling: 0,
        lastSpawn: null,
        autoSpawn: true,
        levels: {},
        progress: {},
        ponder: '',
      },
    },
  }
  spawn(w, {
    id: home,
    name: 'First Light',
    kind: 'building',
    type: 'temple',
    home,
    owner: 'p',
    x: 0,
    y: 0,
    r: buildings.temple.r,
  })
  spawn(w, {
    id: god,
    name: 'God',
    kind: 'god',
    role: 'god',
    home,
    owner: 'p',
    x: 50,
    y: -10,
    r: 11,
    angle: -0.51,
  })
  populate(w)
  discover(w)
  // This site fits between the temple and the starter deposit across all seed jitter.
  const error = cmdEconomy(w, w.factions.p, 'build', { type: 'ironPlant', x: 57, y: 13 })
  if (error) throw new Error(error)
  return w
}

export { population }

// Both manual and automatic spawning use this precise stock and cooldown calculation.
export function spawnStatus(w: World) {
  const f = w.factions.p,
    g = w.entities[f.god],
    home = w.entities[f.temple]
  const { dots, beds } = population(w)
  const near = dist(g, home) <= serviceRadius
  const cargo = g.inv.Fe ?? 0
  const iron = cargo + (near ? stored(w, 'Fe') : 0)
  const mana = f.charge + (!dots && near ? f.kindling : 0)
  const duration = cooldowns[f.levels.spawn || 0]
  const remaining = f.lastSpawn === null ? 0 : Math.max(0, duration * 20 - (w.tick - f.lastSpawn))
  const blocked = []
  if (g.task?.kind === 'rekindle') blocked.push('Returning to temple')
  if (dots >= beds) blocked.push('Build a house for more beds')
  if (iron < spawnIron)
    blocked.push(
      'Need ' + (spawnIron - iron) + ' more iron ingots' + (near ? '' : ' or return to temple range'),
    )
  if (mana < spawnMana) blocked.push('Need ' + Math.ceil(spawnMana - mana) + ' more mana')
  if (remaining) blocked.push('Ready in ' + Math.ceil(remaining / 20) + 's')
  // Hold construction stock for workers, but never stop the player from
  // explicitly spending it, or prevent the first worker from spawning.
  const hasWorker = dots > 0 && live(w, 'p').some((e) => e.kind === 'dot' && e.dotType === 'worker')
  const site = g.task?.kind === 'assist' && g.task.target && w.entities[g.task.target]
  const inTransit = hasWorker && site && activeSite(site) ? Math.min(cargo, needs(site, 'Fe')) : 0
  const autoCargo = cargo - inTransit
  const construction = near && hasWorker ? reserved(w, 'Fe') : inTransit
  // Ascension spends settlement stock. Carried ingots that aren't already
  // promised to a site can still fund a birth without touching the offering.
  const reserve = near && savingOffering(w) ? offering.Fe : 0
  const protectedIron = construction + reserve
  let autoBlocked = ''
  if (iron >= spawnIron && iron - protectedIron < spawnIron && autoCargo < spawnIron)
    autoBlocked = iron - construction < spawnIron ? 'Iron reserved for construction' : 'Iron reserved for Ascension'
  return {
    autoBlocked,
    autoCargo,
    protectedIron,
    blocked: blocked.join(' · '),
    duration,
    remaining,
    iron,
    near,
    cargo,
    beds,
    dots,
  }
}

function birth(w: World, automatic = false): string {
  const f = w.factions.p,
    g = w.entities[f.god]
  const { blocked, autoBlocked, cargo, autoCargo, dots } = spawnStatus(w)
  if (blocked) return blocked
  if (automatic && autoBlocked) return autoBlocked
  const held = Math.min(spawnIron, automatic ? autoCargo : cargo)
  if (held < spawnIron && !spendStock(w, { Fe: spawnIron - held })) return 'Need iron ingots'
  if (held) g.inv.Fe = cargo - held
  f.charge = Math.max(0, f.charge - spawnMana)
  f.kindling = 0
  f.lastSpawn = w.tick
  if (!g.task) g.status = 'Idle'
  const dot = spawn(w, {
    name: 'Dot ' + String(dots + 1).padStart(2, '0'),
    owner: 'p',
    home: nextHome(w),
    kind: 'dot',
    x: g.x + g.r + 5,
    y: g.y,
    r: 4,
    history: ['Spawned by God'],
  })
  log(w, dot.name + ' spawned', dot.id, 'birth')
  return ''
}

// Orders are rechecked against the current world, including orders issued while paused.
export function command(w: World, type: string, p: Record<string, any> = {}, faction = 'p'): string {
  if (faction !== 'p' || !p || typeof p !== 'object') return 'Invalid order'
  const f = w.factions.p
  if (type === 'birth' || type === 'autoSpawn') {
    if ((p.target !== undefined && p.target !== f.god) || (p.actor !== undefined && p.actor !== f.god))
      return 'Only the god can spawn dots'
    if (type === 'birth') return birth(w)
    if (typeof p.enabled !== 'boolean') return 'Choose an auto-spawn setting'
    f.autoSpawn = p.enabled
    return ''
  }
  if (type === 'ascend') return ascend(w, p.gift, p.confirm)
  if (type === 'rename') {
    const e = w.entities[p.target]
    const name = typeof p.name === 'string' && p.name.trim()
    if (e?.kind !== 'dot' || e.owner !== f.id || !name || name.length > 36) return 'Choose a dot and a name'
    if (e.name !== name) {
      e.history.push('Renamed from ' + e.name)
      e.name = name
    }
    return ''
  }
  const error =
    cmdFaithPrompt(w, type, p) ??
    cmdOutpost(w, type, p) ??
    cmdProgression(w, f, type, p) ??
    cmdDivine(w, f, type, p) ??
    cmdEconomy(w, f, type, p) ??
    'Unknown order'
  if (!error) recordFocus(w, type, p)
  return error
}

export function step(w: World, ticks = 1) {
  for (let i = 0; i < ticks; i++) {
    w.tick++
    tickProgression(w)
    tickOutposts(w)
    tickDivine(w)
    tickEconomy(w)
    tickEnergy(w, leaveEncounter)
    if (w.tick % 5 === 0) discover(w)
    if (w.factions.p.autoSpawn) birth(w, true)
  }
}
