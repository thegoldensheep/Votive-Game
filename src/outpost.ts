import { serviceRadius } from './data'
import { delivered, departed } from './economicHistory'
import { maxEnergy, unavailable, useEnergy } from './energy'
import { travelUnit, walkingSeconds } from './gates'
import { fieldCosts, fieldCourses, fieldUnlock, stationOf } from './military'
import { dist, live, type Entity, type Good, type World } from './model'
import { available, operational, refreshPledges, room, storageCapacity, stored } from './production'
import { crystalBudget, type Budget } from './projectQueue'

const colors = ['Purple', 'Lime'] as const
type Crystal = typeof colors[number]
export const pouchCapacity = (w: World) => [5, 8, 12][w.factions.p.levels.pouches ?? 0]
export const reserveFor = (w: World, good: Crystal) => w.factions.p.crystalReserve?.[good] ?? 3

// Cooldowns are temporary. Training and explicit player orders determine which
// colors to stage, advertise as shortages and physically collect.
export function pouchDemand(w: World, d: Entity, good: Crystal) {
  const mode = d.pouchMode?.[good]
  if (mode === 'return' || (!mode && !d.fieldSpells?.some(id => fieldCosts[id].good === good))) return 0
  return Math.max(0, pouchCapacity(w) - (d.pouch?.[good] ?? 0))
}
const returning = (d: Entity, good: Crystal) => d.pouchMode?.[good] === 'return' ? d.pouch?.[good] ?? 0 : 0
export const returningCrystals = (d: Entity) => colors.some(g => returning(d, g))

export function cmdOutpost(w: World, action: string, p: Record<string, unknown>): string | undefined {
  if (action === 'fieldMode' || action === 'pouchMode') {
    const d = typeof p.actor === 'string' && w.entities[p.actor]
    if (!d || d.dead || d.owner !== 'p' || d.kind !== 'dot' || !stationOf(w, d))
      return 'Choose a Faith Military dot'
    if (action === 'pouchMode') {
      if (p.good !== 'Purple' && p.good !== 'Lime') return 'Choose Purple or Lime crystals'
      if (p.mode !== 'auto' && p.mode !== 'preload' && p.mode !== 'return') return 'Choose a pouch setting'
      cancelRefill(d)
      d.pouchMode ??= {}
      if (p.mode === 'auto') delete d.pouchMode[p.good]
      else d.pouchMode[p.good] = p.mode
      return ''
    }
    if (p.mode !== 'balanced' && p.mode !== 'attack' && p.mode !== 'support') return 'Choose a casting priority'
    d.fieldMode = p.mode
    return ''
  }
  if (action === 'crystalReserve') {
    if (p.good !== 'Purple' && p.good !== 'Lime') return 'Choose Purple or Lime crystals'
    if (typeof p.amount !== 'number' || !Number.isSafeInteger(p.amount) || p.amount < 0)
      return 'Choose a whole number of crystals, zero or more'
    const f = w.factions.p
    f.crystalReserve ??= {}
    f.crystalReserve[p.good] = p.amount
    return ''
  }
}

export function cancelRefill(dot: Entity) {
  if (dot.gathering && dot.assignment) delete dot.assignment.activeActionId
  delete dot.gathering
}

// The ordinary cargo handler unloads released supplies as storage becomes available.
export function releaseWing(dot: Entity) {
  cancelRefill(dot)
  delete dot.onDutyAt
  for (const g of colors) {
    const n = dot.pouch?.[g]
    if (n) dot.inv[g] = (dot.inv[g] ?? 0) + n
  }
  delete dot.pouch
  delete dot.pouchMode
}

export function rankedCandidates(w: World, station: Entity) {
  const f = w.factions.p
  const versatile = (d: Entity) => Number(colors.every((g) => d.fieldSpells?.some((id) => fieldCosts[id].good === g)))
  const energy = (d: Entity) => d.infinite ? Infinity : d.energy ?? maxEnergy(d, w)
  return live(w, f.id).filter((d) =>
    d.kind === 'dot' && d.dotType === 'faith' && !d.assignment && !unavailable(d) && !d.inBattle && !d.deployed && !d.returningHome &&
    (!d.post || d.post === f.temple) && !stationOf(w, d),
  ).sort((a, b) =>
    versatile(b) - versatile(a) || (b.fieldSpells?.length ?? 0) - (a.fieldSpells?.length ?? 0) ||
    b.level - a.level || energy(b) - energy(a) || walkingSeconds(w, a, station) - walkingSeconds(w, b, station),
  )
}

export function wingReadyIssue(w: World, dot?: Entity): string {
  const station = dot && stationOf(w, dot)
  if (!dot || dot.dead || dot.owner !== 'p' || dot.kind !== 'dot' || !station)
    return 'Assign a Faith dot to a Military Faith Outpost'
  if (dot.inBattle) return 'Already on an expedition'
  if (dot.returningHome || (dot.hp ?? 100) <= 0) return 'Recovering at the temple'
  if (unavailable(dot)) return 'Resting'
  if (dot.post !== station.id) return dot.post ? 'Studying' : 'Training paused'
  if (dot.gathering) return returningCrystals(dot) ? 'Returning surplus crystals' : 'Collecting crystals'
  if (!dot.seated) return 'Traveling to the station'
  if (!dot.fieldSpells?.length) {
    if (!fieldCourses.some((c) => w.factions.p.levels[fieldUnlock[c]])) return 'Ponder a field spell at the temple'
    if (dot.assignment) return 'Clear this assignment to study a field spell'
    const schools = live(w, 'p').filter((b) => b.type === 'faithSchool' && b.built)
    if (!schools.length) return 'Build a Faith School'
    return schools.some((b) => b.autoAssign) ? 'Waiting for a field lesson' : 'Enroll at a Faith School'
  }
  const costs = dot.fieldSpells.map((c) => fieldCosts[c])
  if (costs.some(({ good, count }) => (dot.pouch?.[good] ?? 0) >= count)) return ''
  const options = colors.flatMap((g) => {
    const amounts = costs.filter((cost) => cost.good === g).map((cost) => cost.count)
    return amounts.length ? [Math.min(...amounts) + ' ' + g] : []
  })
  return 'Carry ' + options.join(' or ') + ' to cast'
}

// For an assigned dot, station duty alone does not grant crystal pickup. Each
// source and color must be named, including when picking up at a mixed store.
function refillAction(dot: Entity, source: Entity, good: Crystal) {
  const plan = dot.assignment
  if (!plan || dist(plan.center, source) > plan.radius) return
  return plan.actions.find((a) => a.kind === 'resupply' && !a.missing &&
    a.post === dot.post && a.source === source.id && a.good === good)
}

// A queued fee and the station floor both protect stored stock from casters.
// Leave enough finished output to deliver any unpaid shortfall to storage.
const pool = (b: Entity) => storageCapacity(b) ? 'storage' : 'output'
function surplusFor(w: World, good: Crystal, budget: Budget) {
  const order = budget.get(good)
  const stock = stored(w, good, true)
  const missing = order ? order.required - order.held : 0
  return {
    storage: Math.max(0, stock - Math.max(order?.held ?? 0, reserveFor(w, good))),
    output: missing ? Math.max(0, stored(w, good) - stock - missing) : Infinity,
  }
}

// Recheck the settlement-wide minimum at the dock. A new reserve or player
// purchase can change what was free while the carrier was walking.
export function casterStock(w: World, source: Entity, good: Good) {
  if (good !== 'Purple' && good !== 'Lime') return 0
  return Math.min(available(source, good), surplusFor(w, good, crystalBudget(w))[pool(source)])
}

type Staging = { target: Entity; good: Crystal; amount: number; sources: Map<string, number> }

// A carrier brings crystals to storage. Only the caster can fill the pouch.
// Allocate local stock across all wings before offering any excess to a
// distant station, so two wings cannot keep sending the same crystals back.
export function casterNeeds(w: World): Staging[] {
  if (w.factions.p.age < 2) return []
  const own = live(w, 'p')
  const wings = own.flatMap(d => {
    if (d.kind !== 'dot' || d.dotType !== 'faith' || !d.post) return []
    const station = stationOf(w, d)
    return station?.id === d.post ? [{ d, station }] : []
  }).sort((a, b) => Number(!!b.d.gathering) - Number(!!a.d.gathering) ||
    Number(!!b.d.assignment) - Number(!!a.d.assignment))
  if (!wings.length) return []
  const buildings = own.filter(b => !b.frontier && operational(b))
  const budget = crystalBudget(w, own)
  const needs: Staging[] = []
  for (const good of colors) {
    const stock = new Map(buildings.map(b => [b, available(b, good)]))
    const surplus = surplusFor(w, good, budget)
    const requests = new Map<Entity, number>()
    for (const { d, station } of wings) {
      let missing = pouchDemand(w, d, good)
      if (missing <= 0) continue
      const local = buildings.filter(b => dist(b, station) <= serviceRadius &&
        (!d.assignment || refillAction(d, b, good)))
        .sort((a, b) => Number(b.id === d.gathering) - Number(a.id === d.gathering) ||
          dist(a, station) - dist(b, station))
      for (const b of local) {
        const n = Math.min(missing, stock.get(b)!, surplus[pool(b)])
        surplus[pool(b)] -= n
        stock.set(b, stock.get(b)! - n)
        missing -= n
        if (!missing) break
      }
      for (const b of local) {
        if (!missing) break
        if (!storageCapacity(b)) continue
        // The dispatcher reserves shared storage only when a shipment can
        // actually depart. An unavailable color must not block the other.
        const free = room(b, good) - (requests.get(b) ?? 0)
        if (!free) continue
        const n = Math.min(missing, free)
        requests.set(b, (requests.get(b) ?? 0) + n)
        missing -= n
      }
    }
    if (!requests.size) continue
    // Leave the protected minimum at the most distant stores.
    const targets = [...requests.keys()]
    const candidates = [...stock].filter(([, qty]) => qty).map(([b, qty]) =>
      ({ b, qty, distance: Math.min(...targets.map(target => dist(b, target))) }))
    const sources = new Map<string, number>()
    for (const { b, qty } of candidates.sort((a, b) => a.distance - b.distance)) {
      const n = Math.min(qty, surplus[pool(b)])
      if (!n) continue
      sources.set(b.id, n)
      surplus[pool(b)] -= n
    }
    for (const [target, amount] of requests) needs.push({ target, good, amount, sources })
  }
  return needs
}

export function supplyIssue(w: World, dot: Entity): string {
  const station = stationOf(w, dot)
  if (!station) return ''
  const own = live(w, 'p')
  const sources = own.filter((b) => b.kind === 'building' && !b.frontier && dist(b, station) <= serviceRadius)
  const budget = crystalBudget(w, own)
  return colors.flatMap((g) => {
    if (returning(dot, g)) return [sources.some(b => storageCapacity(b) && room(b, g))
      ? 'Returning ' + g + ' to storage' : 'Make room for ' + g + ' near the station']
    if (!pouchDemand(w, dot, g)) return []
    const permitted = dot.assignment ? sources.filter((b) => refillAction(dot, b, g)) : sources
    if (dot.assignment && !permitted.length) return ['No assigned ' + g + ' crystal source']
    const incoming = own.reduce((sum, carrier) => {
      const t = carrier.task
      return t?.staging === 'caster' && t.good === g && permitted.some(b => b.id === t.target)
        ? sum + (t.source ? t.quantity ?? 0 : carrier.inv[g] ?? 0) : sum
    }, 0)
    if (incoming) return [g + ' crystals · ' + incoming + ' incoming']
    const stocked = permitted.filter((b) => available(b, g))
    if (dot.assignment && !stocked.length) return ['Waiting for ' + g + ' crystals at assigned source']
    if (!stocked.length) return ['No ' + g + ' crystals within ' + serviceRadius +
      (permitted.some(b => storageCapacity(b) && room(b, g)) ? '' : ' · No compatible storage nearby')]
    if (budget.has(g)) {
      const surplus = surplusFor(w, g, budget)
      if (stocked.every(b => !surplus[pool(b)])) return [g + ' reserved for queued projects']
    }
    if (stocked.every(storageCapacity) && stored(w, g, true) <= reserveFor(w, g))
      return [g + ' protected by reserve of ' + reserveFor(w, g)]
    return []
  }).join(' · ')
}

// A return is an explicit delivery, never an automatic pickup permission.
// Leave the crystals in the pouch until docking, even through interruptions.
function returnSurplus(w: World, d: Entity, station: Entity, own: Entity[]) {
  const eligible = (b: Entity) => !b.frontier && storageCapacity(b) && dist(station, b) <= serviceRadius &&
    colors.some(g => returning(d, g) && room(b, g))
  const target = d.gathering && w.entities[d.gathering]
  const store = target && eligible(target) ? target :
    own.filter(eligible).sort((a, b) => walkingSeconds(w, d, a) - walkingSeconds(w, d, b))[0]
  if (!store) {
    cancelRefill(d)
    d.status = 'Waiting for crystal storage'
    return
  }
  if (d.assignment) delete d.assignment.activeActionId
  d.gathering = store.id
  d.seated = false
  d.status = 'Returning crystals to ' + store.name
  useEnergy(d)
  if (!travelUnit(w, d, store, 55, store.r + d.r + 1)) return
  for (const g of colors) {
    const n = Math.min(returning(d, g), room(store, g))
    if (!n) continue
    store.inv[g] = (store.inv[g] ?? 0) + n
    delivered(w, store, g, n)
    d.pouch![g]! -= n
    if (!d.pouch![g]) delete d.pouch![g]
  }
  refreshPledges(w)
  cancelRefill(d)
  d.status = 'Returning to station'
}

export function tickOutposts(w: World) {
  if (w.factions.p.age < 2) return
  const own = live(w, 'p')
  const crew: Entity[] = []
  for (const d of own) {
    if (d.kind !== 'dot' || d.dotType !== 'faith' || unavailable(d) || d.inBattle || d.deployed ||
        d.returningHome || d.assignment?.arriving || !d.post || stationOf(w, d)?.id !== d.post) continue
    if (!d.gathering && (!d.seated || w.tick % 5)) continue
    if (returningCrystals(d)) {
      returnSurplus(w, d, w.entities[d.post], own)
      continue
    }
    if (d.assignment && !d.assignment.actions.some(a => a.kind === 'resupply' && !a.missing)) continue
    if (d.gathering || colors.some(g => pouchDemand(w, d, g))) crew.push(d)
  }
  if (!crew.length) return

  // Rebuild reservations from live trips. Stock stays physically at the source
  // until pickup, so a canceled trip or a player spending crystals loses nothing.
  const claimed = new Set<string>()
  for (const d of own) {
    const t = d.task
    if (t?.source && (t.good === 'Purple' || t.good === 'Lime')) claimed.add(t.source)
  }
  const budget = crystalBudget(w, own)
  const surplus = { Purple: surplusFor(w, 'Purple', budget), Lime: surplusFor(w, 'Lime', budget) }
  const sources = own.filter((b) => b.kind === 'building' && colors.some((g) => available(b, g)))
  // Honor trips already underway before dispatching another collector.
  crew.sort((a, b) => Number(!!b.gathering) - Number(!!a.gathering))
  for (const d of crew) {
    const station = w.entities[d.post!]
    const plan = d.assignment
    const amount = (b: Entity, g: Crystal) => plan && !refillAction(d, b, g) ? 0 :
      Math.min(pouchDemand(w, d, g), available(b, g), surplus[g][pool(b)])
    const eligible = (b: Entity) =>
      !claimed.has(b.id) && dist(station, b) <= serviceRadius && colors.some((g) => amount(b, g) > 0)

    let source = d.gathering ? w.entities[d.gathering] : undefined
    if (!source || !eligible(source)) {
      const choices = plan ? plan.actions.flatMap((a) =>
        a.kind === 'resupply' && !a.missing && w.entities[a.source] ? [w.entities[a.source]] : []) : sources
      source = choices.filter(eligible).sort((a, b) => walkingSeconds(w, d, a) - walkingSeconds(w, d, b))[0]
    }
    if (!source) {
      if (d.gathering) {
        cancelRefill(d)
        d.status = 'Returning to station'
      } else if (plan && !plan.activeActionId) {
        const waiting = plan.actions.find((a) => a.kind === 'resupply' && !a.missing &&
          (a.good === 'Purple' || a.good === 'Lime') && pouchDemand(w, d, a.good))
        if (waiting?.kind === 'resupply') {
          const b = w.entities[waiting.source]
          d.status = 'Waiting for ' + waiting.good + ' crystals at ' + b.name
        } else d.status = 'On duty · Assigned supplies full'
      }
      continue
    }
    claimed.add(source.id)
    d.gathering = source.id
    if (plan) {
      const color = colors.find((g) => amount(source!, g) > 0)!
      plan.activeActionId = refillAction(d, source, color)?.id
    }
    d.seated = false
    d.status = 'Gathering crystals from ' + source.name
    useEnergy(d)
    const docked = travelUnit(w, d, source, 55, source.r + d.r + 1)
    for (const g of colors) {
      const n = amount(source, g)
      surplus[g][pool(source)] -= n
      if (!docked || !n) continue
      source.inv[g]! -= n
      departed(w, source, g, n)
      d.pouch ??= {}
      d.pouch[g] = (d.pouch[g] ?? 0) + n
    }
    if (docked) {
      cancelRefill(d)
      d.status = 'Returning to station'
    }
  }
}
