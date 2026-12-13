import { activeTide, destination, forecastCost, need, readyCrew, sourceFor, strain,
  type GreatWork, type Part, type Site } from './campaign'
import { capacity } from './economy'
import { maxEnergy, restDestination, sleepTicks } from './energy'
import { walkingArrival } from './gates'
import type { Entity, World } from './model'
import { available, contents } from './production'

export function pressTicks(a: GreatWork, site: Site) {
  return a.sites[site].cold ? 300 : site === strain(a) && !a.pressPass ? 1100 : 800
}

// Before payment, exclude the recipe itself from the preview of spare Ice.
export function pressRate(w: World, d: Entity, site: Site, unpaidIce = 0) {
  const spare = (destination(w, site).inv.Ice ?? 0) - unpaidIce
  const bonus = w.factions.p.work?.doctrine === 'forge' && spare >= 2
  return (d.career === 'engineer' ? 1.25 : 1) * (bonus ? 1.2 : 1)
}
export const assemblyRate = (w: World) =>
  w.factions.p.work?.doctrine === 'temple' && w.factions.p.charge >= 30 ? 1.2 : 1

const energy = (w: World, d: Entity) => d.infinite ? Infinity : d.energy ?? maxEnergy(d, w)
export const restedCourier = (w: World, d: Entity, elapsed = 0) =>
  w.factions.p.work?.doctrine === 'passage' && energy(w, d) - elapsed >= 2400

export function returnSpeed(a: GreatWork, site: Site, swift = a.cycle?.parts.find((p) => p.site === site)?.swift) {
  if (a.cycle?.intervention === site && a.doctrine === 'passage') return 220
  if (a.scouted === site) return 110
  return (a.cycle?.crosswind === site ? 27.5 : 55) * (swift ? 1.5 : 1)
}

export function patrolForecast(w: World, site: Site, end: number) {
  const crew = readyCrew(w, true).slice(0, 2)
  const a = w.factions.p.work!
  if (a.jobs.some((j) => j.site === site) || a.cycle?.parts.some((p) => p.site === site))
    return { error: 'This district is already committed', ticks: 0 }
  if (crew.length < 2) return { error: 'Seat two available soldiers for a patrol', ticks: 0 }
  const target = destination(w, site)
  const service = crew.some((d) => d.career === 'ranger' || d.career === 'engineer') ? 400 : 500
  // The first service tick coincides with the last arrival. Both soldiers
  // spend energy throughout, even if one arrives before the other.
  const arrival = Math.max(1, ...crew.map((d) => walkingArrival(w, d, target).ticks))
  let ticks = arrival - 1 + service
  for (const d of crew) {
    if (energy(w, d) >= arrival - 1 + service) continue
    const home = restDestination(w, d, target)
    const bed = walkingArrival(w, { ...d, x: target.x, y: target.y }, home, 55, energy(w, d))
    const pause = bed.ticks + sleepTicks(d, w)
    const back = walkingArrival(w, { ...d, x: bed.x, y: bed.y }, target, 55, energy(w, d) + pause)
    ticks += pause + back.ticks
  }
  return { ticks, error: w.tick + ticks >= end ? 'Patrol would finish too late' : '' }
}

// Estimate each candidate once per press. The estimate assumes current
// stock, routes and primary chamber terms. Unknown future stock is flagged.
export function pressForecast(w: World, d: Entity, site: Site, part?: Part) {
  const a = w.factions.p.work!
  const target = destination(w, site)
  const home = w.entities[w.factions.p.temple]
  let elapsed = 0, shortage = false, pressing = 0, sleep = 0
  const courier = { ...d }
  function visit(to: Entity) {
    const leg = walkingArrival(w, courier, to, 55, elapsed)
    elapsed += Math.max(1, leg.ticks)
    courier.x = leg.x
    courier.y = leg.y
  }
  if (part?.stage !== 'return') {
    const unpaid = !part || part.stage === 'supply'
    const cost = part?.cost ?? forecastCost(w, site)
    if (unpaid) {
      const missing = need(target.inv, cost)
      for (const g of contents(missing)) {
        let amount = missing[g]! - (d.inv[g] ?? 0)
        const taken = new Map<Entity, number>()
        if (d.inv[g]) visit(target)
        while (amount > 0) {
          const source = sourceFor(w, courier, g, false, taken)
          if (!source || amount > 100) {
            shortage = true
            break
          }
          const booked = taken.get(source) ?? 0
          const volume = Math.min(available(source, g) - booked, capacity(w, d), amount)
          taken.set(source, booked + volume)
          visit(source)
          visit(target)
          amount -= volume
        }
      }
    }
    visit(target)
    const units = part ? Math.max(0, part.duration - part.progress) : pressTicks(a, site)
    pressing = Math.ceil(units / pressRate(w, d, site, unpaid ? cost.Ice : 0))
    const tide = activeTide(w)
    if (tide?.kind === 'Thermal surge' && tide.site === site &&
        !(a.doctrine === 'forge' && a.cycle?.intervention === site))
      pressing += Math.min(pressing, Math.max(0, Math.floor((tide.end - w.tick - elapsed) / 2)))
    // Arrival starts pressing in the same tick and the final press tick
    // already moves the courier toward home.
    elapsed += Math.max(1, pressing) - 2
  }
  if (elapsed >= energy(w, d)) {
    sleep = sleepTicks(d, w)
    const bed = restDestination(w, d, courier)
    visit(bed)
    elapsed += sleep
    visit(target)
  }
  const swift = part?.stage === 'return' ? !!part.swift :
    sleep ? a.doctrine === 'passage' : restedCourier(w, d, elapsed)
  const speed = returnSpeed(a, site, swift)
  const returnTicks = Math.max(1, walkingArrival(w, courier, home, speed, elapsed).ticks)
  let arrival = elapsed + returnTicks
  if (!sleep && arrival > energy(w, d)) {
    sleep = sleepTicks(d, w)
    arrival += sleep
  }
  return { dot: d, arrival, pressing, resting: sleep > 0, sleep, shortage, speed, returnTicks }
}

export type CrewPicks = Partial<Record<Site, string>>
type Projection = ReturnType<typeof pressForecast>

export function assemblyTicks(grand = false) {
  return grand ? 400 : 600
}

export function chamberOrder(parts: Part[]) {
  // Never preempt a part that has already started. Arrival is the queue's
  // tiebreaker when two parts are waiting for a single chamber.
  return parts.filter(p => p.stage === 'assembly')
    .sort((x, y) => y.progress - x.progress || (x.timing?.arrived ?? 0) - (y.timing?.arrived ?? 0))
}

export function castCrew(w: World, pair: Site[], picks: CrewPicks = {}) {
  if (!pair.length || pair.length > 3 || new Set(pair).size !== pair.length ||
      !picks || typeof picks !== 'object' || Array.isArray(picks) ||
      Object.keys(picks).some((s) => !pair.includes(s as Site) || typeof picks[s as Site] !== 'string')) return
  const crew = readyCrew(w)
  const candidates = pair.map((site) => crew
    .filter((d) => picks[site] === undefined || picks[site] === d.id)
    .map((d) => pressForecast(w, d, site))
    .sort((x, y) => x.arrival - y.arrival || x.dot.id.localeCompare(y.dot.id))
    // At most n-1 candidates can already be used. Earlier arrivals cannot
    // delay serial assembly, so at most n^n assignments need checking.
    .slice(0, pair.length))
  const period = Math.ceil(assemblyTicks(pair.length === 3) / assemblyRate(w))
  let best: { workers: Projection[]; finish: number; total: number; ids: string; bottleneck: Site } | undefined
  function choose(workers: Projection[]) {
    if (workers.length !== pair.length) {
      for (const worker of candidates[workers.length])
        if (!workers.some(other => other.dot.id === worker.dot.id)) choose([...workers, worker])
      return
    }
    const arrivals = workers.map((p, i) => ({ site: pair[i], arrival: p.arrival })).sort((x, y) => x.arrival - y.arrival)
    let finish = 0, bottleneck = arrivals[0].site
    for (const { arrival, site } of arrivals) {
      if (arrival - 1 > finish) bottleneck = site
      finish = Math.max(finish, arrival - 1) + period
    }
    const total = workers.reduce((sum, p) => sum + p.arrival, 0)
    const ids = workers.map(p => p.dot.id).join('/')
    if (!best || finish < best.finish || (finish === best.finish &&
        (total < best.total || (total === best.total && ids.localeCompare(best.ids) < 0))))
      best = { workers, finish, total, ids, bottleneck }
  }
  choose([])
  return best
}
