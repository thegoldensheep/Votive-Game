import { manaCap, prayerDiscounts } from './faith'
import { goods, serviceRadius } from './data'
import { cmdEncounter, damageGuardian, engaged, wounded, tickEncounters } from './encounters'
import { heal } from './battle'
import { gateUpkeep, interference } from './gates'
import { birthReserve } from './spawning'
import { dist, live, log, type Faction, type Good, type Point, type World } from './model'
import { isPlant, operational, spendStock, stored } from './production'
import { reveal } from './regions'

export { travelUnit } from './gates'

interface Spell {
  name: string
  description: string
  aim: 'point' | 'gate' | 'plant' | 'deposit' | 'guardian' | 'soldier'
  mana: number
  cooldown: number
  crystal?: Good
  count?: number
}

export const consecrationRadius = 50
export const spellRadius: Record<string, number> = { revelation: 240, fleetfoot: 130, circle: 100 }
export const spells: Record<string, Spell> = {
  revelation: {
    name: 'Revelation',
    aim: 'point',
    mana: 20,
    cooldown: 45,
    description:
      'Reveal a 240-radius area within 680 of God. With two dots praying, aim at open ground inside temple range to mark a Faith School site.',
  },
  gate: {
    name: 'One-Way Gate',
    aim: 'gate',
    mana: 60,
    cooldown: 90,
    description:
      'Link two known places at least 50 apart. Dots take the shortcut when faster. Each pair drains 1 mana/s and sleeps when empty.',
  },
  fleetfoot: {
    name: 'Fleetfoot',
    aim: 'point',
    mana: 25,
    crystal: 'Lime',
    count: 1,
    cooldown: 60,
    description: 'Nearby dots move 40% faster for 30 seconds.',
  },
  haste: {
    name: 'Forge Haste',
    aim: 'plant',
    mana: 35,
    crystal: 'Orange',
    count: 1,
    cooldown: 90,
    description: 'Double one processor’s speed for 30 seconds.',
  },
  renewal: {
    name: 'Earth’s Renewal',
    aim: 'deposit',
    mana: 45,
    crystal: 'Orange',
    count: 2,
    cooldown: 180,
    description: 'Restore up to a quarter of a deposit’s capacity.',
  },
  bolt: {
    name: 'Divine Bolt',
    aim: 'guardian',
    mana: 20,
    crystal: 'Purple',
    count: 1,
    cooldown: 8,
    description: 'Deal 35 damage to a guardian engaged by your soldiers.',
  },
  burst: {
    name: 'Radiant Burst',
    aim: 'guardian',
    mana: 45,
    crystal: 'Purple',
    count: 3,
    cooldown: 30,
    description: 'Deal 90 damage to a guardian engaged by your soldiers.',
  },
  mend: {
    name: 'Mending Light',
    aim: 'soldier',
    mana: 20,
    crystal: 'Lime',
    count: 1,
    cooldown: 12,
    description: 'Restore 40 health to one military dot.',
  },
  circle: {
    name: 'Circle of Renewal',
    aim: 'point',
    mana: 40,
    crystal: 'Lime',
    count: 2,
    cooldown: 45,
    description: 'Restore 25 health to all nearby military dots.',
  },
}

const validPoint = (p: any): p is Point =>
  Number.isFinite(p?.x) && Number.isFinite(p?.y) && Math.max(Math.abs(p.x), Math.abs(p.y)) < 1e12
const copy = (p: Point) => ({ x: p.x, y: p.y })
const known = (w: World, p: Point) => live(w).some((e) => (e.seen || e.owner === 'p') && dist(e, p) <= 200)
const occupied = (w: World, p: Point, redirect?: number) =>
  live(w).some((e) => e.kind !== 'dot' && e.kind !== 'god' && dist(e, p) < e.r + 10) ||
  w.factions.p.gates?.some((g, i) => dist(g.entrance, p) < 20 || (i !== redirect && dist(g.exit, p) < 20))

export const redirectSpent = (f: Faction) => f.redirectedCycle === (f.work?.cycleIndex ?? 0)

function affected(w: World, id: string, p: Point) {
  return live(w, 'p').filter(
    (d) =>
      d.kind === 'dot' &&
      dist(d, p) <= spellRadius[id] &&
      (id === 'fleetfoot' || wounded(w, d)),
  )
}

// Snapshot the current prayer bonuses at cast time. Existing cooldowns keep
// their original deadline when a worshipper goes to class or falls asleep.
export function spellTerms(w: World, id: string) {
  const base = spells[id]
  const discount = prayerDiscounts(w)
  return {
    mana: Math.ceil(base.mana * (100 - discount.mana) / 100),
    cooldown: base.cooldown * (100 - discount.cooldown) / 100,
  }
}

// Without a target, report spellbook readiness. A single gate endpoint is a
// preview only. The command handler always requires both points before paying.
export function canCast(w: World, id: string, p?: Record<string, any>): string {
  const f = w.factions.p
  if (typeof id !== 'string' || !Object.hasOwn(spells, id)) return 'Choose a spell'
  const s = spells[id]
  if (p?.actor !== undefined && p.actor !== f.god) return 'Only God can cast spells'
  if (s.crystal && f.age < 2) return 'Ascend to unlock crystal spells'
  if (!f.levels[id]) return 'Learn ' + s.name + ' through pondering'
  if (p?.redirect !== undefined) {
    if (id !== 'gate' || f.gift !== 'gates') return 'Only the Keeper of Gates can redirect an exit'
    const index = p.redirect
    const gate = f.gates?.[index]
    if (!Number.isInteger(index) || !gate) return 'Choose an existing gate'
    if (redirectSpent(f)) return 'Redirect available next Great Work cycle'
    if (!validPoint(p) || !known(w, p)) return 'Set the exit within 200 of a known location or unit'
    if (dist(p, gate.exit) < 1) return 'Choose a new exit'
    if (occupied(w, p, index)) return 'Choose clear ground for the exit'
    return dist(p, gate.entrance) < 50 ? 'Separate the gates by at least 50' : ''
  }
  if (id === 'gate' && (f.gates?.length ?? 0) >= (f.gift === 'gates' ? 2 : 1))
    return 'Dismiss a gate pair to make space'
  const wait = (f.cooldowns?.[id] ?? 0) - w.tick
  if (wait > 0) return 'Ready in ' + Math.ceil(wait / 20) + 's'
  const { mana } = spellTerms(w, id)
  if (f.charge < mana) return 'Need ' + mana + ' mana'
  if (s.crystal && stored(w, s.crystal, true) < s.count!)
    return 'Store ' + s.count + ' × ' + goods[s.crystal] + ' in the temple or a storehouse'
  if (!p) return ''
  const target = w.entities[p.target]
  switch (s.aim) {
    case 'gate': {
      const exit = p.exit
      if (!validPoint(p) || !known(w, p)) return 'Set the entrance within 200 of a known location or unit'
      if (occupied(w, p)) return 'Choose clear ground for the entrance'
      if (exit === undefined) return ''
      if (!validPoint(exit) || !known(w, exit)) return 'Set the exit within 200 of a known location or unit'
      if (occupied(w, exit)) return 'Choose clear ground for the exit'
      return dist(p, exit) < 50 ? 'Separate the gates by at least 50' : ''
    }
    case 'point':
      if (!validPoint(p)) return 'Choose a location'
      if (id === 'revelation') return dist(p, w.entities[f.god]) > 680 ? 'Cast within 680 of God' : ''
      if (!affected(w, id, p).length) return id === 'circle' ? 'Choose wounded military dots' : 'Choose dots'
      return ''
    case 'plant':
      return target && operational(target) && isPlant(target) ? '' : 'Choose a completed processor'
    case 'deposit':
      if (target?.kind !== 'resource' || target.dead || !target.seen || target.type === 'N')
        return 'Choose a renewable deposit'
      if (!target.surveyed) return 'Survey the deposit with God first'
      return target.stock >= target.cap ? 'Deposit already full' : ''
    case 'guardian':
      return engaged(w, target).length ? '' : 'Engage the guardian with military dots first'
    case 'soldier':
      return wounded(w, target) ? '' : 'Choose a wounded military dot'
  }
}

function cast(w: World, f: Faction, p: Record<string, any>) {
  const id: string = p.id
  const issue = canCast(w, id, p)
  if (issue) return issue
  if (p.redirect !== undefined) {
    f.gates![p.redirect].exit = { x: p.x, y: p.y }
    f.redirectedCycle = f.work?.cycleIndex ?? 0
    log(w, 'Gate ' + (p.redirect + 1) + ' · exit redirected', f.god, 'spell')
    return ''
  }
  if (id === 'gate' && !p.exit) return 'Choose both gate endpoints'
  const s = spells[id]
  if (s.crystal && !spendStock(w, { [s.crystal]: s.count }, true)) return 'Insufficient crystals'
  const { mana, cooldown } = spellTerms(w, id)
  f.charge = Math.round((f.charge - mana) * 40) / 40
  f.cooldowns ??= {}
  f.cooldowns[id] = w.tick + Math.round(20 * cooldown)
  const point = { x: p.x, y: p.y }
  const target = w.entities[p.target]
  let message = s.name
  switch (id) {
    case 'revelation':
      reveal(w, point, spellRadius.revelation)
      if (
        dist(w.entities[f.temple], point) <= serviceRadius &&
        live(w, 'p').filter((d) => d.dotType === 'faith' && d.seated && d.post === f.temple).length >= 2
      ) {
        f.consecration = point
        message += ' · Faith School site consecrated'
      }
      break
    case 'gate':
      f.gates ??= []
      f.gates.push({ entrance: point, exit: copy(p.exit), enabled: true, active: f.charge >= 0.05 })
      break
    case 'fleetfoot':
      for (const dot of affected(w, id, point)) dot.fleetUntil = w.tick + 600
      break
    case 'haste':
      target.hasteUntil = w.tick + 600
      break
    case 'renewal':
      target.stock = Math.min(target.cap, target.stock + Math.ceil(target.cap / 4))
      break
    case 'bolt':
    case 'burst':
      damageGuardian(w, target, id === 'bolt' ? 35 : 90)
      break
    case 'mend':
      heal(w, target, 40)
      break
    case 'circle':
      for (const d of affected(w, id, point)) heal(w, d, 25)
      break
  }
  log(w, message, target?.id ?? f.god, 'spell')
  return ''
}

function refuel(w: World, f: Faction) {
  if (f.charge >= manaCap(f)) return 'Mana already full'
  if (!spendStock(w, { Ice: 1 }, true)) return 'Store Pure Ice in the temple or a storehouse'
  f.charge = Math.min(manaCap(f), f.charge + 25)
  return ''
}

export function cmdDivine(w: World, f: Faction, a: string, p: Record<string, any>): string | undefined {
  if (a === 'cast') return cast(w, f, p)
  if (a === 'autoIce' || a === 'ice') {
    if (f.age < 2) return 'Ascend to use Pure Ice'
    if (a === 'ice') return refuel(w, f)
    if (typeof p.enabled !== 'boolean') return 'Choose an auto-refuel setting'
    f.autoIce = p.enabled
    return ''
  }
  if (a === 'toggleGate' || a === 'dismissGate') {
    if (!Number.isInteger(p.index) || !f.gates?.[p.index]) return 'Choose an existing gate'
    const gate = f.gates[p.index]
    if (a === 'dismissGate') f.gates.splice(p.index, 1)
    else {
      gate.enabled = !gate.enabled
      gate.active = gate.enabled && f.charge >= 0.05
    }
    return ''
  }
  return cmdEncounter(w, a, p)
}

export function tickDivine(w: World) {
  const f = w.factions.p
  if (f.gates?.length) {
    const extra=interference(f,w.tick)
    gateUpkeep(f, birthReserve(w, (f.gates.length+extra) / 20),extra)
  }
  if (f.autoIce && f.charge < 25 && f.age === 2) refuel(w, f)
  tickEncounters(w)
}
