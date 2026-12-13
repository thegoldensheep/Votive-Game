import { live, type World, type Cost, type Good, type Entity } from './model'
import { activeSite, siteCost, siteStock } from './construction'
import { shipmentClaims } from './logistics'
import { deliveryForecast, maxEnergy, sleepTicks } from './energy'
import { walkingSeconds } from './gates'
import { capacity } from './economy'
import {
  districts,
  sites,
  destination,
  sourceFor,
  ownsPledge,
  forecastCost,
  readyCrew,
  wardRelease,
  priceTag,
} from './campaign'
import {
  available,
  pledgedAmount,
  contents,
  isPlant,
  productionStatus,
  recipe,
  smeltingRate,
  stored,
} from './production'
import { contractForecast } from './contractForecast'
import { patrolForecast } from './dispatch'
import { btn, esc, focus, nav } from './ui'
import { goods } from './data'

const duration = (ticks: number) => Math.max(0, Math.ceil(ticks / 20)) + 's'
const tie = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
// A contract or the chosen construction project can spend its own reservation.
function reserved(w: World, b: Entity, to: Entity, g: Good) {
  return ownsPledge(w, to) ? pledgedAmount(b, g) : available(b, g, false, to.id) - available(b, g)
}
function eligible(w: World, b: Entity, to: Entity, g: Good) {
  return available(b, g) + reserved(w, b, to, g)
}
function source(w: World, good: Good, to: Entity) {
  const supply = live(w, 'p')
    .filter((b) => eligible(w, b, to, good) > 0)
    .sort((a, b) => walkingSeconds(w, to, a) - walkingSeconds(w, to, b) || tie(a.id, b.id))[0]
  return supply ?? live(w, 'p').find((b) => b.built && isPlant(b) && recipe(b).output === good)
}

type Ledger = ReturnType<typeof shipmentClaims>
export function bill(w: World, b: Entity, cost: Cost, ledger: Ledger = shipmentClaims(w, live(w, 'p'))) {
  const a = w.factions.p.work
  const stock = activeSite(b) ? siteStock(b) : b.inv
  const mission =
    a &&
    [...a.jobs, ...(a.cycle?.parts ?? []).filter((p) => p.stage === 'supply')].find((j) => a.sites[j.site].id === b.id)
  const courier = mission && w.entities[mission.crew[0]]
  return contents(cost).map((g) => {
    const carriers = new Map<string, Entity>()
    let loaded = 0,
      buildingPickups = 0
    for (const d of live(w, 'p')) {
      const t = d.task
      if (
        !t ||
        t.target !== b.id ||
        (t.kind !== 'unload' && t.kind !== 'assist') ||
        (t.good && t.good !== g) ||
        (!t.good && !d.inv[g])
      )
        continue
      if (activeSite(b) && t.kind !== 'assist') continue
      if (t.source && activeSite(b))
        buildingPickups += t.quantity ?? Math.min(capacity(w, d), eligible(w, w.entities[t.source], b, g))
      carriers.set(d.id, d)
      if (!t.source) loaded += Math.min(t.quantity ?? Infinity, d.inv[g] ?? 0)
    }
    let extra = 0
    if (courier?.inv[g] && !carriers.has(courier.id)) {
      carriers.set(courier.id, courier)
      extra = courier.inv[g]!
      loaded += extra
    }
    const required = cost[g]!,
      here = stock[g] ?? 0
    const incoming = activeSite(b) ? loaded + buildingPickups : ledger.incoming(b, g) + extra
    const assigned = Math.max(0, incoming - loaded)
    const missing = Math.max(0, required - here - incoming)
    const from = missing ? source(w, g, b) : undefined
    const crew = [...carriers.values()]
    const arrivals = crew.map((d) => {
      const pickup = d.task?.source && w.entities[d.task.source]
      return deliveryForecast(w, d, pickup ? [pickup, b] : [b]).ticks
    })
    const eta = arrivals.some((n) => n === undefined) ? undefined : Math.max(0, ...(arrivals as number[]))
    return { g, required, here, incoming, loaded, assigned, missing, from, crew, eta }
  })
}
type Line = ReturnType<typeof bill>[number]
export function billDetails(rows: Line[]) {
  return rows
    .map((r) => {
      const b = r.from
      const chain = b && isPlant(b) ? recipe(b) : undefined
      return `<div><strong>${esc(goods[r.g])} · ${r.here} / ${r.required} here</strong>
      <small>${r.loaded} loaded · ${r.assigned} assigned · ${r.missing} still needed${r.eta ? ' · provisional arrival ~' + duration(r.eta) : ''}</small>
      <div class="row">${r.crew.map((d) => focus(d.name, d.id)).join('')}${b ? nav(b.name, 'inspect', b.id) : ''}</div>
      ${chain && b ? `<small>${chain.ratio} ${goods[chain.input]} → ${chain.quantity} ${goods[chain.output]} · ${esc(b.status)}</small>` : ''}
      ${r.missing && !b ? nav('Find supply', 'stock') : ''}</div>`
    })
    .join('')
}

function materialTime(w: World, g: Good, amount: number) {
  const lacking = amount - stored(w, g)
  if (lacking <= 0) return 0
  const times = live(w, 'p').flatMap((b) => {
    if (!b.built || !isPlant(b)) return []
    const r = recipe(b)
    if (r.output !== g || (b.inv[r.input] ?? 0) < lacking * r.ratio || productionStatus(w, b).reason !== 'running')
      return []
    const rate = smeltingRate(w, b) * (productionStatus(w, b).slowed ? 0.5 : 1)
    return [Math.ceil(((lacking - (b.batch ?? 0)) * r.seconds * 20) / rate)]
  })
  return times.length ? Math.min(...times) : undefined
}
export function wardForecast(w: World) {
  const a = w.factions.p.work,
    t = a?.tide
  if (!a || a.quiet || !t || t.warded || t.suppressedUntil || w.tick >= t.end) return
  const early = w.tick < t.start,
    cutoff = early ? t.start : t.end
  const patrol = patrolForecast(w, t.site, t.end)
  const cu = materialTime(w, 'Cu', 2),
    ice = materialTime(w, 'Ice', 2)
  const lastWard = cu === undefined || ice === undefined ? undefined : cutoff - 1 - Math.max(cu, ice)
  const lastPatrol = patrol.ticks ? t.end - 1 - patrol.ticks : undefined
  const alert =
    early &&
    (t.start - w.tick <= 1800 ||
      (lastPatrol !== undefined && lastPatrol <= w.tick + 200) ||
      (lastWard !== undefined && lastWard <= w.tick + 200 && Math.max(cu ?? 0, ice ?? 0) > 0))
  return { t, early, cutoff, lastWard, lastPatrol, alert, patrol }
}
export function wardOptions(w: World) {
  const info = wardForecast(w)
  if (!info) return ''
  const { t, early, lastWard, lastPatrol, patrol } = info
  const left = (tick: number) => (tick < w.tick ? 'insufficient time' : duration(tick - w.tick) + ' left to start')
  const protectedOrders = live(w, 'p')
    .filter((b) => b.keep?.Ice || b.keep?.Cu)
    .map((b) => {
      const release = wardRelease(w, b.id)
      return !release
        ? ''
        : btn(
            'Pay ward · release ' +
              priceTag(release.quote) +
              ' at ' +
              b.name +
              ' · new Keep ' +
              (release.after.Ice ?? 0) +
              ' Ice, ' +
              (release.after.Cu ?? 0) +
              ' copper',
            'work',
            { op: 'ward', release, forecast: t.start, early },
          )
    })
    .join('')
  return `<small>${early ? 'Full ward' : 'Suppression'} · ${
    lastWard === undefined
      ? 'missing ' +
        Math.max(0, 2 - stored(w, 'Ice')) +
        ' Ice, ' +
        Math.max(0, 2 - stored(w, 'Cu')) +
        ' copper · supply time unknown'
      : left(lastWard) + ' at current production'
  }.</small>
    <small>Patrol · ${esc(patrol.error || (lastPatrol !== undefined ? left(lastPatrol) : 'Check crew'))}</small>${protectedOrders}`
}

export function firstCrew(w: World, survey: boolean) {
  const crew = readyCrew(w).slice(0, survey ? 2 : 1)
  const target = destination(w, survey ? 'reliquary' : 'exchange')
  const service = survey ? (crew.some((d) => d.career === 'engineer' || d.career === 'ranger') ? 720 : 900) : 0
  const paths = crew.map((d) => {
    if (survey) return deliveryForecast(w, d, [target])
    let left = 4 - (target.inv.Fe ?? 0)
    const taken = new Map<Entity, number>(),
      path: Entity[] = []
    const actor = { ...d }
    while (left > 0) {
      const b = sourceFor(w, actor, 'Fe', false, taken)
      if (!b) return
      const amount = Math.min(left, capacity(w, d), available(b, 'Fe') - (taken.get(b) ?? 0))
      if (amount <= 0) return
      taken.set(b, (taken.get(b) ?? 0) + amount)
      path.push(b, target)
      left -= amount
      actor.x = target.x
      actor.y = target.y
    }
    return deliveryForecast(w, d, [...path, target])
  })
  const arrival = Math.max(1, ...paths.map((p) => p?.ticks ?? 0))
  const release = arrival + Math.max(0, service - 1)
  const unavailable = crew.length < (survey ? 2 : 1) || paths.some((p) => !p?.ticks)
  const text = crew
    .map((d, i) => {
      const tired = survey && !d.infinite && (d.energy ?? maxEnergy(d, w)) < release
      const duty = d.task?.target && w.entities[d.task.target]?.name
      return (
        esc(d.name) +
        (unavailable
          ? ' · awaiting supply'
          : tired
            ? ' · rest may add ' + duration(sleepTicks(d, w)) + ' plus travel'
            : ' · ~' + duration(release) + ' away') +
        (duty ? ' · delays ' + esc(duty) : '') +
        (paths[i]?.sleep ? ' · includes rest' : '')
      )
    })
    .join('<br>')
  return {
    crew: crew.map((d) => d.id),
    release: unavailable ? undefined : release,
    service,
    html: '<small>' + text + (text ? '<br>Released on site' : '') + '</small>',
  }
}

type Agenda = {
  blocked?: boolean
  name: string
  target: Entity
  lines: Line[]
  tick?: number
  arrival?: number
  optional?: boolean
  response: string
}
export function calendar(w: World) {
  const a = w.factions.p.work!,
    rows: Agenda[] = [],
    own = live(w, 'p'),
    ledger = shipmentClaims(w, own)
  const cycle = a.cycle
  for (const b of own.filter(activeSite)) {
    const lines = bill(w, b, siteCost(b), ledger)
    const choice = w.factions.p.next
    const selected = choice?.kind === 'project' && choice.target === b.id
    // Already assigned couriers move concurrently. Project the remaining
    // pickups in sequence on one worker, so a second good costs another trip.
    const carrier = readyCrew(w).find((d) => !d.task?.source && !lines.some((l) => l.crew.includes(d)))
    const stops: Entity[] = []
    let known = lines.every((l) => l.eta !== undefined)
    if (selected)
      for (const l of lines) {
        let left = l.missing
        if (left && !carrier) {
          known = false
          break
        }
        if (!left || !carrier) continue
        for (const depot of own
          .slice()
          .sort((x, y) => walkingSeconds(w, b, x) - walkingSeconds(w, b, y) || tie(x.id, y.id))) {
          const n = Math.min(left, eligible(w, depot, b, l.g) - ledger.outgoing(depot, l.g))
          if (n <= 0) continue
          for (let i = 0; i < n; i += capacity(w, carrier)) stops.push(depot, b)
          left -= n
          if (!left) break
        }
        if (left) known = false
      }
    const service = stops.length && carrier ? deliveryForecast(w, carrier, stops).ticks : 0
    const funding =
      selected && known && service !== undefined ? Math.max(service, ...lines.map((l) => l.eta ?? 0)) : undefined
    if (lines.some((l) => l.here < l.required))
      rows.push({
        name: b.name,
        target: b,
        lines,
        tick: funding !== undefined ? w.tick + funding : undefined,
        response: selected
          ? funding !== undefined
            ? 'Estimated funding · check assigned carriers'
            : 'Funding time unknown · check crew and stock'
          : 'Supply the building',
      })
  }
  for (const site of sites) {
    const target = destination(w, site),
      job = a.jobs.find((j) => j.site === site)
    const part = cycle?.parts.find((p) => p.site === site)
    const cost: Cost = job ? { ...job.cost } : part && part.stage !== 'supply' ? {} : forecastCost(w, site)
    if (job?.lots) for (const g of contents(cost)) cost[g]! *= job.lots
    if (!job && !part && (!a.sites[site].open || a.wonAt)) continue
    const lines = bill(w, target, cost, ledger)
    const contract = job?.kind === 'contract' ? contractForecast(w, job) : undefined
    rows.push({
      name: districts[site].name + ' · ' + (job?.kind ?? districts[site].component),
      target,
      lines,
      tick: job?.deadline ?? (part && cycle ? cycle.start + 2400 : undefined),
      arrival: contract?.finish,
      blocked: !!contract?.blocker,
      response: contract?.blocker ?? (part ? 'Casting cutoff · check crew and press' : 'Check local supply'),
    })
  }
  const ward = wardForecast(w)
  if (ward)
    rows.push({
      name: ward.t.kind + ' · ' + districts[ward.t.site].name,
      target: destination(w, ward.t.site),
      lines: [],
      tick: ward.cutoff,
      optional: true,
      response: ward.early ? 'Optional ward · 2 Ice + 2 copper' : 'Optional suppression · 2 Ice + 2 copper',
    })
  // The payment is optional. Compare both scenarios against the same
  // starting quantities, drawing local stock first and never reusing a load.
  rows.sort((x, y) => (x.tick ?? Infinity) - (y.tick ?? Infinity) || tie(x.target.id, y.target.id))
  const balances: Cost = {},
    protectedBalances: Cost = {}
  // Booked but not yet collected material is already counted as incoming.
  // Back each booked load with its own pledge first, then with the shared pool.
  const goodsInUse = new Set<Good>(['Ice', 'Cu', ...rows.flatMap((r) => r.lines.map((l) => l.g))])
  for (const g of goodsInUse) {
    let free = stored(w, g)
    const heldByTarget = new Map<Entity, number>()
    for (const b of own) {
      const target = b.task?.target && w.entities[b.task.target]
      if (target && b.task?.source && b.task.good === g) {
        const origin = w.entities[b.task.source]
        if (!origin || origin.frontier || !eligible(w, origin, target, g)) continue
        const booked = b.task.quantity ?? Math.min(capacity(w, b), eligible(w, origin, target, g))
        const held = heldByTarget.get(target) ?? own.reduce((n, s) => n + reserved(w, s, target, g), 0)
        heldByTarget.set(target, Math.max(0, held - booked))
        free -= Math.max(0, booked - held)
      }
    }
    balances[g] = protectedBalances[g] = Math.max(0, free)
  }
  const take = (pool: Cost, g: Good, n: number) => {
    const free = pool[g] ?? 0
    pool[g] = Math.max(0, free - n)
    return Math.max(0, n - free)
  }
  return rows
    .map((row) => {
      const short: Cost = {},
        withWard: Cost = {}
      const request: Cost = row.optional ? { Ice: 2, Cu: 2 } : {}
      for (const l of row.lines)
        if (l.missing) {
          const held = own.reduce((n, b) => n + reserved(w, b, row.target, l.g), 0)
          request[l.g] = Math.max(0, l.missing - Math.max(0, held - l.assigned))
        }
      let late = row.arrival !== undefined && row.tick !== undefined && row.arrival > row.tick
      for (const g of contents(request)) {
        const alternate = take(protectedBalances, g, request[g]!)
        const missing = row.optional ? alternate : take(balances, g, request[g]!)
        if (missing) short[g] = missing
        if (alternate > missing) withWard[g] = alternate
      }
      if (row.tick !== undefined) late ||= row.lines.some((l) => l.eta !== undefined && w.tick + l.eta > row.tick!)
      return { ...row, short, withWard, late }
    })
    .sort((x, y) => Number(y.late) - Number(x.late) || Number(!!y.blocked) - Number(!!x.blocked))
}
export function commitments(w: World) {
  const rows = calendar(w)
  if (!rows.length) return ''
  const warnings = rows.filter((r) => r.late || r.blocked || (r.tick !== undefined && contents(r.short).length))
  const display = rows.map((r) => {
    const loss = priceTag(r.short)
    const state = r.late
      ? '◆ Projected miss'
      : contents(r.short).length
        ? '△ Short ' + loss
        : r.blocked
          ? '△ Check delivery'
          : r.optional
            ? 'Optional'
            : 'On plan'
    const time =
      r.tick !== undefined && r.response.startsWith('Estimated funding')
        ? 'Arrival in ' + duration(r.tick - w.tick)
        : r.tick === undefined
          ? 'No deadline'
          : duration(r.tick - w.tick) + ' remaining'
    return `<div class="commitment ${r.late ? 'miss' : contents(r.short).length ? 'warning' : ''}">
      <strong>${esc(r.name)}</strong> · ${esc(state)}
      ${contents(r.withWard).length ? '<small>△ If ward paid, short ' + esc(priceTag(r.withWard)) + '</small>' : ''}<small>${time} · ${esc(r.response)}</small>
      ${focus('Locate ' + r.target.name, r.target.id)}${billDetails(r.lines)}</div>`
  })
  return `<details class="commitments" id="commitments"><summary>Shortages & timing · ${rows.length} objectives</summary>
    <p>Projected misses and blocked deliveries first. The ward is optional. Estimates assume current travel and supply.</p>
    ${display.join('')}</details><span class="sr-only" role="status" aria-live="polite">${esc(warnings.map((r) => r.name + ' · ' + (r.late ? 'late' : r.blocked ? 'check delivery' : 'short')).join(', '))}</span>`
}
