import {
  destination,
  grandCost,
  interventionAllowed,
  sites,
  strain,
  type GreatWork,
  type Part,
  type Site,
} from './campaign'
import { assemblyTicks, pressForecast, pressTicks, type CrewPicks } from './dispatch'
import { dist, live, type World } from './model'
import { shipmentClaims } from './logistics'
import { contents } from './production'

// A light read-only projection. Freeze other traffic, energy coverage, gate
// status and income. Include the exact local debit before testing the Ice bonus.
function projectWorld(w: World, picks?: CrewPicks, action?: Site) {
  const f = w.factions.p
  const a: GreatWork = { ...f.work! }
  const entities = { ...w.entities }
  const draft: World = { ...w, entities, factions: { ...w.factions, p: { ...f, work: a } } }
  if (!a.cycle) {
    if (!picks || !sites.every((s) => picks[s] && entities[picks[s]!])) return
    const parts = sites.map((site): Part => {
      const b = destination(w, site)
      const cost = grandCost(site)
      const inv = { ...b.inv }
      for (const g of contents(cost)) inv[g] = Math.max(0, (inv[g] ?? 0) - cost[g]!)
      entities[b.id] = { ...b, inv }
      return { site, cost, duration: pressTicks(a, site), stage: 'press', crew: [picks[site]!], progress: 0 }
    })
    a.cycle = { start: w.tick, strain: strain(a), parts, grand: true }
    a.cycleIndex++
  }
  const cycle = { ...a.cycle, parts: a.cycle.parts.map((p) => ({ ...p })) }
  a.cycle = cycle
  if (action) {
    const part = cycle.parts.find((p) => p.site === action)
    if (!part || !interventionAllowed(a, part)) return
    if (a.doctrine === 'forge') {
      const b = destination(draft, action)
      const claims = shipmentClaims(w, live(w, 'p')).outgoing(destination(w, action), 'Ice')
      if ((b.inv.Ice ?? 0) < claims + 2 + (part.stage === 'supply' ? (part.cost.Ice ?? 0) : 0)) return
      entities[b.id] = { ...b, inv: { ...b.inv, Ice: b.inv.Ice! - 2 } }
      part.duration = 800
    }
    if (a.doctrine === 'temple' && dist(entities[f.temple], entities[f.god]) > 65) return
    cycle.intervention = action
  }
  return { draft, a, cycle }
}

export function projectCast(w: World, picks?: CrewPicks, action?: Site) {
  const projection = projectWorld(w, picks, action)
  if (!projection) return
  const { draft, a, cycle } = projection
  const f = draft.factions.p
  const god = draft.entities[f.god]
  const temple = a.doctrine === 'temple'
  const parallel =
    temple && cycle.intervention && dist(god, draft.entities[f.temple]) <= 65 && (action || god.task?.kind === 'hold')
  const flights = []
  for (const part of cycle.parts) {
    if (part.stage === 'installed') continue
    const d = draft.entities[part.crew[0]]
    if (d?.rest !== undefined) return
    const route = d && pressForecast(draft, d, part.site, part)
    if (route?.shortage) return
    flights.push({
      site: part.site,
      arrival: route?.arrival ?? (part.timing?.arrived ?? w.tick) - w.tick,
      progress: route ? 0 : part.progress,
      route,
      done: 0,
    })
  }
  const midpoint = cycle.start + 1200 - w.tick
  if (midpoint > 0) {
    const abroad = flights.filter((p) => p.arrival >= midpoint)
    const hit = abroad[(a.cycleIndex + w.seed.length) % abroad.length]
    if (hit?.route && hit.route.speed < 110) hit.arrival += Math.min(hit.route.returnTicks, hit.arrival - midpoint + 1)
  }
  flights.sort((x, y) => y.progress - x.progress || x.arrival - y.arrival)
  const goal = assemblyTicks(cycle.grand) * 20
  const cutoff = cycle.start + 2400 - w.tick
  let charge = Math.round(f.charge * 80),
    paid = 0
  let finish = 0,
    last: Site | undefined,
    critical: Site | undefined
  // Integer work units avoid drifting over the live tick's 0.05 precision.
  for (const p of flights) p.progress = Math.round(p.progress * 20)
  for (let t = 1; t <= 6000; t++) {
    let active = 0
    for (const p of flights) {
      if (p.done || p.arrival > t) continue
      if (++active === 1) {
        if (t === p.arrival || !critical) critical = p.site
        p.progress += temple && charge >= 2400 ? 24 : 20
      } else {
        if (active > 2 || !parallel || charge < 4) break
        charge -= 4
        if (t <= cutoff) paid++
        p.progress += 20
      }
      if (p.progress >= goal) {
        p.done = finish = t
        last = p.site
      }
    }
    if (flights.every((p) => p.done)) break
  }
  if (!last || flights.some((p) => !p.done)) return
  return {
    finish,
    last,
    critical,
    paid: paid / 20,
    cutoff,
    late: flights.filter((p) => p.done > cutoff).length,
    arrivals: flights.map((p) => ({ site: p.site, tick: p.arrival })),
  }
}
