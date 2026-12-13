import { permanentReview } from './orderReview'
import { chooseNext, hasWorker, nextOverride, reconcileNext, refreshNextClaims, releaseNext, takeAdvance } from './next'
import { cmdRest, pruneRest } from './energy'
import { available, stored } from './production'
import { history, mark, consumed, recordOrder, resetPayment, sampleEconomy } from './economicHistory'
import { refreshPledges } from './production'
import { initWork, cmdWork, tickWork } from './campaign'
import { cmdCareer, tickCareers } from './careers'
import { cmdFitting } from './fittings'
import { cmdNetwork } from './network'
import { cmdAssignment } from './assignments'
import { live, log, spawn, type World } from './model'
import { buildings, spawnIron, spawnMana } from './data'
import { leaveEncounter } from './encounters'
import { nextHome, tickEnergy } from './energy'
import { deleteBuilding, restoreDisplaced } from './displacement'
import { populate, discover } from './regions'
import { population, spawnStatus } from './spawning'
import { cmdEconomy, tickEconomy, spendStock } from './economy'
import { ascend } from './ascension'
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
    revision: 14,
    milestones: {},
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
  initWork(w)
  discover(w)
  // This site fits between the temple and the starter deposit across all seed jitter.
  const error = cmdEconomy(w, w.factions.p, 'build', { type: 'ironPlant', x: 57, y: 13 })
  if (error) throw new Error(error)
  const starter = live(w, 'p').find((b) => b.type === 'ironPlant')!
  starter.improvements = { speed: 1, yield: 1 }
  return w
}

export { population, spawnStatus }

function birth(w: World, automatic = false): string {
  const f = w.factions.p,
    g = w.entities[f.god]
  const { blocked, autoBlocked, cargo, autoCargo, dots } = spawnStatus(w)
  if (blocked) return blocked
  if (automatic && autoBlocked) return autoBlocked
  const selected = f.next?.kind === 'birth' && hasWorker(w)
  const held = Math.min(spawnIron, automatic || f.next ? autoCargo : cargo)
  if (held < spawnIron && !spendStock(w, { Fe: spawnIron - held }, false, 'birth')) return 'Need iron ingots'
  if (held) {
    g.inv.Fe = cargo - held
    consumed(w, 'Fe', held)
  }
  mark(w,'Birth',-spawnMana)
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
  if (selected) releaseNext(w, 'Birth paid')
  else if (f.next) refreshNextClaims(w)
  log(w, dot.name + ' spawned', dot.id, 'birth', { subjects: 'workers', action: 'spawned' })
  return ''
}

// Orders are rechecked against the current world, including orders issued while paused.
export function command(w: World, type: string, p: Record<string, any> = {}, faction = 'p'): string {
  if (faction !== 'p' || !p || typeof p !== 'object') return 'Invalid order'
  const f = w.factions.p
  if (p.permanentReview !== undefined && p.permanentReview !== permanentReview(w,type,p))
    return 'Commitments changed. Review this permanent decision again.'
  const review = f.next ? nextOverride(w, type, p) : ''
  if ((review || p.overrideNext !== undefined) && p.overrideNext !== review)
    return review || 'Review the changed priority first'
  // Validate the command at its real point of use. Restore the preference on
  // any failure without logging a cancellation or moving stock.
  const waived = review && f.next
  if (waived) {
    delete f.next
    refreshNextClaims(w)
  }
  const issue = applyOrder(w, type, p)
  if (waived) {
    f.next = waived
    if (issue) refreshNextClaims(w)
    else releaseNext(w, 'Overridden')
  }
  if (!issue && f.next) reconcileNext(w)
  // A second command may run in the same tick (including a paused preview).
  // Every successful mutation must publish its new inventory and cargo claims.
  if (!issue) {
    pruneRest(w)
    refreshPledges(w)
    recordOrder(w,type,p)
  }
  return issue
}

function applyOrder(w: World, type: string, p: Record<string, any>): string {
  const f = w.factions.p
  if (type === 'next') return chooseNext(w, p)
  if (type === 'templeAdvance') return takeAdvance(w)
  if (type === 'work') return cmdWork(w, p)
  if (typeof p.actor === 'string' && w.entities[p.actor]?.mission && type !== 'rename')
    return 'Finish or recall this district order first'
  if (
    type === 'challenge' &&
    f.work?.jobs.some((j) => j.site === 'reliquary') &&
    p.target === f.work.sites.reliquary.id
  )
    return 'Finish the Reliquary order first'
  if (type === 'deleteBuilding') return deleteBuilding(w, p.target, p.confirm)
  if (type === 'birth' || type === 'autoSpawn') {
    if ((p.target !== undefined && p.target !== f.god) || (p.actor !== undefined && p.actor !== f.god))
      return 'Only the god can spawn dots'
    if (type === 'birth') return birth(w)
    if (typeof p.enabled !== 'boolean') return 'Choose an auto-spawn setting'
    f.autoSpawn = p.enabled
    return ''
  }
  if (type === 'ascend') {
    const error = ascend(w, p.gift, p.confirm)
    // Divine Scholar opens school seats even between two orders issued on pause.
    if (!error && f.gift === 'scholar') restoreDisplaced(w)
    return error
  }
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
    cmdRest(w,type,p) ??
    cmdCareer(w, type, p) ??
    cmdFitting(w, type, p) ??
    cmdNetwork(w, type, p) ??
    cmdAssignment(w, type, p) ??
    cmdFaithPrompt(w, type, p) ??
    cmdOutpost(w, type, p) ??
    cmdProgression(w, f, type, p) ??
    cmdDivine(w, f, type, p) ??
    cmdEconomy(w, f, type, p) ??
    'Unknown order'
  if (!error) {
    if (type === 'cast' && f.work?.cycle) f.work.cycle.usedGod = true
    recordFocus(w, type, p)
    if (type === 'release' || type === 'assign' || type === 'faithPrompt') restoreDisplaced(w)
  }
  return error
}

export function step(w: World, ticks = 1) {
  for (let i = 0; i < ticks; i++) {
    if(!w.economy) history(w)
    w.tick++
    resetPayment(w)
    tickCareers(w)
    tickProgression(w)
    tickOutposts(w)
    tickDivine(w)
    tickWork(w)
    tickEconomy(w)
    tickEnergy(w, leaveEncounter)
    restoreDisplaced(w)
    if (w.tick % 5 === 0) discover(w)
    if (w.factions.p.next) {
      reconcileNext(w)
      refreshNextClaims(w)
    }
    if (w.factions.p.autoSpawn) birth(w, true)
    if (w.milestones?.copper!==undefined && w.milestones.spendable===undefined && w.factions.p.work?.firstCopper && stored(w,'Cu')) w.milestones.spendable=w.tick
    sampleEconomy(w,available)
  }
}
