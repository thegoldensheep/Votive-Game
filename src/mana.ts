// Divine work and combat share one pool. At 20 Hz, 1/160 holds even the
// fractional tick from three worshippers and a powered conduit exactly.
import { World, Faction, Entity, Cost, dist, live } from './model'
import { count } from './stock'

const units = (n: number) => Math.round(n * 160)
export const manaCap = (f: Faction) => 100 + 25 * (f.reservoir || 0)
export const shipBirthCost = (_f: Faction) => 8
export const autoPilot = (f: Faction) => f.id === 'p' && !!f.controlled && f.controlled !== f.god
export const manaRate = (f: Faction) =>
  f.state === 'Alive' ? [0, 2, 3, 3.5, 4][Math.min(4, f.templePrayers || 0)] * (f.conducting ? 1.25 : 1) : 0

export function prayTick(f: Faction) {
  f.charge = Math.min(manaCap(f), (units(f.charge ?? 100) + units(manaRate(f) / 20)) / 160)
}

export function canRekindle(w: World, f: Faction) {
  if (f.state !== 'Alive' || f.charge >= 20 || f.recalling) return false
  const ship = w.entities[f.god], missing = Math.max(0, 8 - count(ship.inv, 'O'))
  if (f.kindling && count(ship.inv) + missing <= 24 &&
      f.charge + f.kindling >= 8 + missing + (missing ? 1 : 0)) return false
  return !live(w, f.id).some(e => e.kind === 'dot' || e.fab)
}

export function starterMine(w: World, f: Faction, target?: Entity) {
  return !!target && target.type === 'O' && dist(w.entities[f.temple], target) <= 300 &&
    count(w.entities[f.god].inv, 'O') < 8
}

// A restricted allowance never pays for attacks, scouting or ordinary travel.
export function payMana(f: Faction, price: number, starter = false) {
  const charge = units(f.charge ?? 100)
  const reserve = starter ? units(f.kindling || 0) : 0
  if (charge + reserve < units(price)) return false
  const paid = Math.min(charge, units(price))
  f.charge = (charge - paid) / 160
  if (reserve) f.kindling = (reserve - units(price) + paid) / 160
  return true
}

export function workMana(f: Faction, g: Entity, amount: number, starter = false) {
  if (payMana(f, amount, starter)) return true
  g.status = 'Low mana · assign temple prayer' + (f.kindling ? ' or mine nearby ore' : '')
  g.speed = 0
  return false
}

export const spellPaths = ['ember', 'tide'] as const
export type School = typeof spellPaths[number]
export const isSpell = (id: string) => /^(ember|tide)[2-5]$/.test(id)
export function spellLesson(id: string) {
  const rank = +id.slice(-1), school = id.slice(0, -1) as School
  const crystal = school === 'ember' ? 'R' : 'Z'
  const quantity = [0, 0, 0, 2, 4, 8][rank]
  const cost: Cost = quantity ? { [crystal]: quantity } : {}
  return {
    name: (school === 'ember' ? 'Ember' : 'Tide') + ' ' + ['', 'I', 'II', 'III', 'IV', 'V'][rank],
    school, rank, cost, knowledge: [0, 0, 60, 120, 240, 400][rank],
    requires: rank > 2 ? school + (rank - 1) : '',
  }
}
export function spellRank(f: Faction, school: School) {
  for (let i = 5; i > 1; i--) if (f.tech.includes(school + i)) return i
  return 1
}

export const closeRange = 30, farRange = 95
export function spellStats(f: Faction, distance: number) {
  const spell: School = distance <= closeRange && !autoPilot(f) ? 'ember' : 'tide'
  const rank = spellRank(f, spell)
  const fraction = Math.max(0, Math.min(1, (distance - closeRange) / (farRange - closeRange)))
  const damage = spell === 'ember' ? 30 + 6 * rank : Math.round(10 + 2 * rank - fraction * (8 + rank))
  return {
    spell, damage: distance > farRange ? 0 : damage, price: spell === 'ember' ? 8 : 5,
    rank, chains: Math.floor((rank - 1) / 2),
  }
}

export const upgrades: Record<string, { name: string; age: number; cost: Cost; benefit: string }> = {
  reservoir: { name: 'Reservoir', age: 3, cost: { B: 4, Z: 2 }, benefit: '+25 maximum mana' },
  celestial: { name: 'Celestial Reservoir', age: 5, cost: { T: 6, E: 4, Z: 4 }, benefit: '+25 maximum mana' },
  conduit: { name: 'Conduit', age: 3, cost: { W: 4, X: 2, B: 2 }, benefit: '+25% temple prayer while powered · once' },
}
export function nextUpgrade(f: Faction, b: Entity) {
  if (b.owner !== f.id || b.dead || !b.built) return
  if (b.type === 'court' && !b.conduit) return 'conduit'
  if (b.id === f.temple && (f.reservoir || 0) < 2) return f.reservoir ? 'celestial' : 'reservoir'
}

// A queued spell and a reservoir may both need Tide at the same temple.
// Recompute the sum at each queue transition. Preserve unrelated requests.
export function divineDemand(w: World, f: Faction) {
  const temple = w.entities[f.temple]
  const due: Cost = {}
  const first = f.learnQueue?.[0]
  if (isSpell(first)) Object.assign(due, spellLesson(first).cost)
  const work = f.manaWork
  if (work && Object.hasOwn(upgrades, work.id)) {
    const b = w.entities[work.site]
    const cost = upgrades[work.id].cost
    if (b === temple) {
      for (const [g, n] of Object.entries(cost)) {
        const key = g as keyof Cost
        due[key] = (due[key] || 0) + n
      }
    } else if (b && b.type === 'court') Object.assign(b.request ??= {}, cost)
  }
  for (const g of ['B', 'Z', 'T', 'E', 'R'] as const) {
    const requested = (temple.request?.[g] ?? 0) - (f.divineDemand?.[g] ?? 0)
    const total = Math.max(0, requested) + (due[g] ?? 0)
    if (total) (temple.request ??= {})[g] = total
    else if (temple.request) delete temple.request[g]
  }
  f.divineDemand = due
}
