import { dist, live, type World } from './model'
import { cooldowns, serviceRadius, spawnIron, spawnMana } from './data'
import { beds as bedCount, uncoveredBed } from './energy'
import { activeSite, needs, reserved } from './construction'
import { stored } from './production'
import { offering, savingOffering } from './ascension'

export function population(w: World) {
  let dots = 0,
    beds = 0
  for (const e of live(w, 'p')) {
    if (e.kind === 'dot') dots++
    beds += bedCount(e)
  }
  return { dots, beds }
}

// Both manual and automatic spawning use this precise stock and cooldown calculation.
export function spawnStatus(w: World) {
  const f = w.factions.p,
    g = w.entities[f.god],
    home = w.entities[f.temple]
  const { dots, beds } = population(w)
  const near = dist(g, home) <= serviceRadius
  const cargo = g.inv.Fe ?? 0
  const iron = cargo + (near ? stored(w, 'Fe', false, 'birth') : 0)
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
  const eligible = !blocked.length && !remaining
  if (mana < spawnMana) blocked.push('Need ' + Math.ceil(spawnMana - mana) + ' more mana')
  if (remaining) blocked.push('Ready in ' + Math.ceil(remaining / 20) + 's')
  // Hold construction stock for workers, but never stop the player from
  // explicitly spending it, or prevent the first worker from spawning.
  const hasWorker = dots > 0 && live(w, 'p').some((e) => e.kind === 'dot' && e.dotType === 'worker')
  const site = g.task?.kind === 'assist' && g.task.target && w.entities[g.task.target]
  // A loaded trip remains committed even if the last worker converts
  // during the journey. Only the *unloaded* construction floor yields.
  const inTransit = site && activeSite(site) ? Math.min(cargo, needs(site, 'Fe')) : 0
  const autoCargo = cargo - inTransit
  // Explicit allocations have already been deducted from stored(). Apply
  // only the remaining soft floors and never spend a loaded site delivery.
  const next = f.next
  const birthFirst = next?.kind === 'birth' || (!!next && !hasWorker)
  const siteClaim = next?.kind === 'project' && hasWorker
    ? stored(w, 'Fe', false, next.target) - stored(w, 'Fe') : 0
  const construction = near && hasWorker && !birthFirst ? Math.max(inTransit, reserved(w, 'Fe') - siteClaim) : inTransit
  // Ascension spends settlement stock. Carried ingots that aren't already
  // promised to a site can still fund a birth without touching the offering.
  const reserve = near && !birthFirst && next?.kind !== 'ascension' && savingOffering(w) ? offering.Fe : 0
  const protectedIron = construction + reserve
  let autoBlocked = ''
  if (iron >= spawnIron && iron - protectedIron < spawnIron && autoCargo < spawnIron)
    autoBlocked = iron - construction < spawnIron ? 'Iron reserved for construction' : 'Iron reserved for Ascension'
  if (!autoBlocked && f.coveredBirths && hasWorker && eligible && uncoveredBed(w, dots))
    autoBlocked = 'Auto-spawn waits for a covered bed · manual birth adds 25% sleep'
  return {
    readyExceptMana: eligible && !autoBlocked,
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

// Gates and automatic tasks may spend above this floor. Skip the stock
// checks entirely if the proposed payment would leave ample mana.
export function birthReserve(w: World, payment: number) {
  const f = w.factions.p
  return f.autoSpawn && f.charge < spawnMana + payment && spawnStatus(w).readyExceptMana ? spawnMana : 0
}
