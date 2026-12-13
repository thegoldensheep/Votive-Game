import { serviceRadius } from './data'
import { maxEnergy, unavailable, useEnergy } from './energy'
import { travelUnit, walkingSeconds } from './gates'
import { fieldCosts, fieldCourses, fieldUnlock, stationOf } from './military'
import { dist, live, type Entity, type World } from './model'
import { available, storageCapacity, stored } from './production'

const colors = ['Purple', 'Lime'] as const
type Crystal = typeof colors[number]
export const pouchCapacity = (w: World) => [5, 8, 12][w.factions.p.levels.pouches ?? 0]
export const reserveFor = (w: World, good: Crystal) => w.factions.p.crystalReserve?.[good] ?? 3

export function cmdOutpost(w: World, action: string, p: Record<string, unknown>): string | undefined {
  if (action === 'fieldMode') {
    const d = typeof p.actor === 'string' && w.entities[p.actor]
    if (!d || d.dead || d.owner !== 'p' || d.kind !== 'dot' || !stationOf(w, d))
      return 'Choose a Faith Military dot'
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
}

export function rankedCandidates(w: World, station: Entity) {
  const f = w.factions.p
  const versatile = (d: Entity) => Number(colors.every((g) => d.fieldSpells?.some((id) => fieldCosts[id].good === g)))
  const energy = (d: Entity) => d.infinite ? Infinity : d.energy ?? maxEnergy(d)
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
  if (dot.gathering) return 'Collecting crystals'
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

export function supplyIssue(w: World, dot: Entity): string {
  const station = stationOf(w, dot)
  if (!station) return ''
  const sources = live(w, 'p').filter((b) => b.kind === 'building' && dist(b, station) <= serviceRadius)
  return colors.flatMap((g) => {
    if ((dot.pouch?.[g] ?? 0) >= pouchCapacity(w)) return []
    const permitted = dot.assignment ? sources.filter((b) => refillAction(dot, b, g)) : sources
    if (dot.assignment && !permitted.length) return ['No assigned ' + g + ' crystal source']
    const stocked = permitted.filter((b) => available(b, g))
    if (dot.assignment && !stocked.length) return ['Waiting for ' + g + ' crystals at assigned source']
    if (!stocked.length) return ['No ' + g + ' crystals within ' + serviceRadius]
    if (stocked.every(storageCapacity) && stored(w, g, true) <= reserveFor(w, g))
      return [g + ' protected by reserve of ' + reserveFor(w, g)]
    return []
  }).join(' · ')
}

export function tickOutposts(w: World) {
  if (w.factions.p.age < 2) return
  const own = live(w, 'p')
  const cap = pouchCapacity(w)
  const crew = own.filter((d) => d.kind === 'dot' && d.dotType === 'faith' && !unavailable(d) &&
    !d.inBattle && !d.deployed && !d.returningHome && d.post && stationOf(w, d)?.id === d.post &&
    (!d.assignment || (!d.assignment.arriving && d.assignment.actions.some((a) => a.kind === 'resupply' && !a.missing))) &&
    (d.gathering || (d.seated && w.tick % 5 === 0 && colors.some((g) => (d.pouch?.[g] ?? 0) < cap))))
  if (!crew.length) return

  // Rebuild reservations from live trips. Stock stays physically at the source
  // until pickup, so a canceled trip or a player spending crystals loses nothing.
  const claimed = new Set<string>()
  for (const d of own) {
    const t = d.task
    if (t?.source && (t.good === 'Purple' || t.good === 'Lime')) claimed.add(t.source)
  }
  const surplus = {
    Purple: Math.max(0, stored(w, 'Purple', true) - reserveFor(w, 'Purple')),
    Lime: Math.max(0, stored(w, 'Lime', true) - reserveFor(w, 'Lime')),
  }
  const sources = own.filter((b) => b.kind === 'building' && colors.some((g) => available(b, g)))
  // Honor trips already underway before dispatching another collector.
  crew.sort((a, b) => Number(!!b.gathering) - Number(!!a.gathering))
  for (const d of crew) {
    const station = w.entities[d.post!]
    const plan = d.assignment
    const amount = (b: Entity, g: Crystal) => plan && !refillAction(d, b, g) ? 0 :
      Math.min(cap - (d.pouch?.[g] ?? 0), available(b, g), storageCapacity(b) ? surplus[g] : Infinity)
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
          (d.pouch?.[a.good] ?? 0) < cap)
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
      if (storageCapacity(source)) surplus[g] -= n
      if (!docked || !n) continue
      source.inv[g]! -= n
      d.pouch ??= {}
      d.pouch[g] = (d.pouch[g] ?? 0) + n
    }
    if (docked) {
      cancelRefill(d)
      d.status = 'Returning to station'
    }
  }
}
