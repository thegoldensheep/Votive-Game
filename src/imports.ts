import type { GreatWork, Mission } from './campaign'
import { goods } from './data'
import { delivered, departed } from './economicHistory'
import { useEnergy } from './energy'
import { capacity } from './economy'
import { travelUnit, walkingSeconds } from './gates'
import { earnAP } from './growth'
import { shipmentClaims } from './logistics'
import { live, log, type Entity, type Good, type World } from './model'
import { contents, room, storageCapacity, total } from './production'
import { effectiveTide } from './tides'
import { contracts, type ImportTrip } from './trade'

// External goods are not district inventory. The manifest is the only owner
// until pickup. Loaded units live on the worker and are never minted again.
export function beginImport(w: World, j: Mission) {
  const quote = contracts.find((c) => c.name === j.terms?.name)
  if (!quote?.supplier) return
  const a = w.factions.p.work!
  const good = contents(j.reward!)[0]
  const d = w.entities[j.crew[0]]
  ;(a.imports ??= []).push({
    name: quote.name,
    ticket: j.ticket!,
    site: j.site,
    carrier: d.id,
    good,
    remaining: j.reward![good]!,
    loaded: 0,
  })
  // The district is free. Retain just this courier on the independent return.
  j.crew = []
  d.status = 'Collecting ' + goods[good] + ' from ' + quote.name
}

export function returnStore(w: World, d: Entity, g: Good, space: (b: Entity) => number) {
  return live(w, 'p')
    .filter((b) => !b.frontier && storageCapacity(b) && space(b) > 0)
    .sort((x, y) => walkingSeconds(w, d, x) - walkingSeconds(w, d, y))[0]
}

export function advanceImports(w: World, a: GreatWork) {
  for (const t of [...a.imports!]) {
    const d = w.entities[t.carrier]
    const site = w.entities[a.sites[t.site].id]
    if (d.rest !== undefined) continue
    const g = t.good
    if (!t.loaded) {
      const tide = effectiveTide(w.factions.p, w.tick)
      if (tide?.kind === 'Guardian' && tide.site === t.site) {
        d.status = 'Import waiting for guardian to leave'
        continue
      }
      useEnergy(d)
      d.status = 'Collecting ' + goods[g] + ' from ' + t.name
      if (!travelUnit(w, d, site, 55, site.r + d.r)) continue
      t.loaded = Math.min(t.remaining, capacity(w, d))
      t.remaining -= t.loaded
      departed(w, site, g, t.loaded)
      d.inv[g] = t.loaded
      // No second travel leg on this tick.
      continue
    }
    // Recompute after a dedication, demolition or another carrier's arrival.
    // Exclude this trip from incoming so it can use its own booked space.
    const prior = t.target
    delete t.target
    const claims = shipmentClaims(w, live(w, 'p'))
    const space = (b: Entity) => room(b, g, claims.loads(b))
    const previous = prior && w.entities[prior]
    const b = previous && space(previous) > 0 ? previous : returnStore(w, d, g, space)
    if (!b) {
      d.status = 'Free settlement storage for ' + goods[g]
      continue
    }
    t.target = b.id
    d.status = 'Returning ' + goods[g] + ' to ' + b.name
    useEnergy(d)
    if (!travelUnit(w, d, b, 55, b.r + d.r)) continue
    const n = Math.min(t.loaded, space(b))
    b.inv[g] = (b.inv[g] ?? 0) + n
    t.loaded -= n
    if (t.loaded) d.inv[g] = t.loaded
    else delete d.inv[g]
    delete t.target
    earnAP(d, 'delivery')
    delivered(w, b, g, n)
    if (t.loaded || t.remaining) continue
    log(w, t.name + ' · ' + goods[g] + ' received at ' + b.name, b.id, 'age')
    delete d.mission
    d.status = 'Returning to duty'
    a.imports!.splice(a.imports!.indexOf(t), 1)
  }
  if (!a.imports?.length) delete a.imports
}

export function validImports(w: World, a: GreatWork, members: Set<string>) {
  if (a.imports === undefined) return true
  const tickets = new Set<number>()
  const natural = (n: number) => Number.isSafeInteger(n) && n >= 0
  return (
    Array.isArray(a.imports) &&
    a.imports.every((t: ImportTrip) => {
      const c = contracts.find((q) => q.name === t?.name)
      if (
        !c?.supplier ||
        !a.suppliers?.[c.supplier] ||
        !Object.hasOwn(a.sites, t.site) ||
        !a.sites[t.site].open ||
        t.good !== contents(c.reward)[0] ||
        !natural(t.ticket) ||
        t.ticket >= a.offerIndex ||
        tickets.has(t.ticket) ||
        !natural(t.remaining) ||
        !natural(t.loaded) ||
        (!t.remaining && !t.loaded) ||
        t.remaining + t.loaded > c.reward[t.good]!
      )
        return false
      const d = w.entities[t.carrier]
      if (
        typeof t.carrier !== 'string' ||
        members.has(t.carrier) ||
        d?.kind !== 'dot' ||
        d.dead ||
        d.dotType !== 'worker' ||
        d.mission !== t.site ||
        d.owner !== 'p' ||
        d.task ||
        d.assignment ||
        d.training ||
        d.seated ||
        d.post ||
        d.deployed ||
        d.inBattle ||
        total(d.inv) !== t.loaded ||
        (d.inv[t.good] ?? 0) !== t.loaded ||
        (t.target !== undefined &&
          (!t.loaded ||
            typeof t.target !== 'string' ||
            !w.entities[t.target] ||
            !storageCapacity(w.entities[t.target]) ||
            w.entities[t.target].frontier))
      )
        return false
      tickets.add(t.ticket)
      members.add(t.carrier)
      return true
    })
  )
}
