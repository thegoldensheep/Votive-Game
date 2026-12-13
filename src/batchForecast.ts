import { activeTide } from './campaign'
import { science } from './curriculum'
import { goods } from './data'
import { activity } from './economicHistory'
import { capacity, workRate } from './economy'
import { walkingArrival } from './gates'
import { dist, live, type World, type Entity } from './model'
import { outputLimit, productionSlowed, recipe, remainingInput, smeltingRate } from './production'
import { subject } from './projectQueue'
import { renewalSeconds } from './regions'
import { teamPreview } from './scienceTeam'
import { esc } from './ui'

export type SupplyRate = { feed: number; outbound: number; stock: number }

// Feed and outbound rates in physical units per minute. Keep the current
// locked work and advance batch by batch, including alternating Orange heat.
export function batchForecast(w: World, b: Entity, ticks: number, supply: SupplyRate, delay = 0, mastery = false) {
  const machine = { ...b }
  let time = delay,
    spent = 0,
    units = 0
  let starved: number | undefined, blocked: number | undefined
  const receipts: number[] = []
  const rate = mastery ? 1.25 : smeltingRate(w, b)
  const slowdown = productionSlowed(w, b, recipe(b).output) ? (activeTide(w)?.end ?? 0) - w.tick : 0
  const haste = (b.hasteUntil ?? 0) - w.tick
  // Use current speed effects only for their remaining duration.
  function complete(work: number) {
    while (work > 1e-8) {
      const speed = rate * (time < haste ? 2 : 1) * (time + 1 < slowdown ? 0.5 : 1)
      const finish = time + Math.ceil(work / speed - 1e-9)
      const end = Math.min(finish, time < haste ? haste : Infinity, time + 1 < slowdown ? slowdown - 1 : Infinity)
      work -= (end - time) * speed
      time = end
    }
  }
  while (time < ticks && receipts.length < 4096) {
    const r = recipe(machine)
    const input = remainingInput(machine, r)
    const missing = spent + input - supply.stock
    const earliest = missing > 0 ? Math.ceil((missing * 1200) / supply.feed) : 0
    const overflow = units + (b.inv[r.output] ?? 0) + r.quantity - outputLimit
    const dock = overflow > 0 ? Math.ceil((overflow * 1200) / supply.outbound) : 0
    if (earliest > time) starved ??= time
    if (dock > time) blocked ??= time
    time = Math.max(earliest, dock, time)
    if (time >= ticks) break
    complete((1 - (machine.batch ?? 0)) * r.seconds * 20)
    if (time > ticks) break
    units += r.quantity
    spent += input
    receipts.push(time)
    if (r.input === 'R') machine.heat = r.mode === 'recovery' ? undefined : true
    delete machine.lockedBatch
    machine.batch = 0
    if (b.order && receipts.length >= b.order.count) break
  }
  return { units, spent, starved, blocked, receipts }
}

function observedSupply(w: World, b: Entity) {
  const { input, output } = recipe(b)
  const incoming = activity(w, b, input)
  const outgoing = activity(w, b, output)
  const crew = live(w, 'p').filter(
    (d) => d.kind === 'dot' && d.dotType === 'worker' && !d.mission && d.rest === undefined,
  )
  const dot = crew.find((d) => d.task?.target === b.id) ?? crew.find((d) => !d.assignment && !d.task?.manual)
  const source = live(w)
    .filter((e) => e.type === input && e.surveyed && e.seen)
    .sort((a, c) => dist(b, a) - dist(b, c))[0]
  let feed = 0
  const measured = incoming.seconds > 0 && incoming.receipts.length >= 3
  if (measured) feed = (incoming.delivered * 60) / incoming.seconds
  else if (dot && source) {
    const carried = capacity(w, dot)
    const there = walkingArrival(w, { ...dot, x: b.x, y: b.y }, source)
    const back = walkingArrival(w, { ...dot, x: there.x, y: there.y }, b)
    const trip = there.ticks + back.ticks + (20 * carried) / workRate(w, dot, 'mining')
    feed = Math.min((1200 * carried) / trip, 60 / renewalSeconds(source))
  }
  const outbound = outgoing.seconds && outgoing.departed ? (outgoing.departed * 60) / outgoing.seconds : 0
  const note = measured
    ? 'Observed ' + incoming.receipts.length + ' deliveries over ' + incoming.seconds.toFixed(1) + 's'
    : dot && source
      ? 'Projected from one worker and nearest surveyed seam before rest'
      : 'No confirmed ore flow'
  return { feed, outbound, stock: b.inv[input] ?? 0, note }
}

const timeText = (ticks: number) => Math.ceil(ticks / 2) / 10 + 's'
function windows(w: World) {
  const a = w.factions.p.work
  const deadlines = [
    a?.cycle ? a.cycle.start + 2400 : 0,
    a?.jobs.find((j) => j.deadline)?.deadline ?? 0,
    a?.tide?.start ?? 0,
  ]
  const first = Math.min(...deadlines.filter((t) => t > w.tick))
  return Number.isFinite(first) ? [600, first - w.tick, 6000] : [600, 6000]
}

export function fittingForecast(w: World, b: Entity, fit: string) {
  if ((fit !== 'precision' && fit !== 'overdrive') || b.order) return ''
  const projected: Entity = {
    ...b,
    fit,
    improvements: { ...b.improvements, [fit === 'precision' ? 'yield' : 'speed']: 2 },
  }
  const next = recipe({ ...projected, lockedBatch: undefined })
  const supply = observedSupply(w, b)
  const perMinute = (r: ReturnType<typeof recipe>) => (60 * r.ratio * smeltingRate(w, b)) / r.seconds
  const demand = perMinute(next)
  const current = perMinute(recipe({ ...b, lockedBatch: undefined }))
  const lost = fit === 'precision' ? 'Speed' : 'Yield'
  const disabled = fit === 'precision' && b.productionMode === 'conserve'
  const rows = windows(w).map((ticks) => {
    const output = batchForecast(w, projected, ticks, supply)
    const old = batchForecast(w, b, ticks, supply)
    const limit =
      output.blocked !== undefined && output.blocked <= (output.starved ?? Infinity)
        ? 'dock fills at ' + timeText(output.blocked)
        : output.starved !== undefined
          ? 'needs more ore at ' + timeText(output.starved)
          : 'processing limits output'
    return (
      '<small>' +
      timeText(ticks) +
      ' · ' +
      old.units +
      ' → ' +
      output.units +
      ' output for ' +
      output.spent +
      ' ore · ' +
      limit +
      '</small>'
    )
  })
  return (
    '<details><summary>Compare output after installation</summary><p>' +
    lost +
    ' I is superseded. ' +
    (disabled ? 'Conserve switches off at two ore. ' : '') +
    next.ratio +
    ' ' +
    goods[next.input] +
    ' → ' +
    next.quantity +
    ' in ' +
    timeText((next.seconds * 20) / smeltingRate(w, b)) +
    ' · ' +
    current.toFixed(1) +
    ' → ' +
    demand.toFixed(1) +
    ' ore/min at full speed.</p>' +
    rows.join('') +
    '<small>' +
    supply.note +
    ' · ' +
    supply.feed.toFixed(1) +
    ' in/min · ' +
    supply.outbound.toFixed(1) +
    ' out/min. Unobserved departures excluded.</small></details>'
  )
}

// Compare investment-first with immediate production using the same service
// rates. The first equally fast or earlier matching batch is the crossover.
export function compareMastery(w: World, b: Entity, ticks: number, delay: number, supply: SupplyRate) {
  const plain = batchForecast(w, b, ticks, supply)
  const upgraded = batchForecast(w, b, ticks, supply, delay, true)
  const catchup = upgraded.receipts.find((tick, i) => i < plain.receipts.length && tick <= plain.receipts[i])
  return { plain, upgraded, catchup }
}

export function masteryPreview(w: World, b: Entity) {
  const f = w.factions.p
  if (b.order || !['ironPlant', 'copperPlant'].includes(b.type) || f.levels.mastery || !f.levels.speed) return ''
  const halls = live(w, 'p').filter((h) => h.type === 'hall' && h.built && h.branch === 'industrial' && !h.autoPaused)
  const options = halls
    .map((hall) => {
      const team = teamPreview(w, { ...hall, project: 'mastery' }, 'together', undefined, false)
      const rate = team.reduce((n, member) => n + (member.project === 'mastery' ? member.rate : 0), 0)
      let points = 0
      const ids = new Set<string>()
      for (const item of [hall.project, ...(hall.projectQueue ?? []).map((q) => q.id), 'mastery']) {
        if (!item || ids.has(item)) continue
        const cost = subject(item)?.costs[f.levels[item] ?? 0]
        if (cost) points += Math.max(0, cost - (f.progress[item] ?? 0))
        ids.add(item)
        if (item === 'mastery') break
      }
      return { hall, rate, delay: Math.ceil((20 * points) / rate) }
    })
    .filter((x) => x.rate > 0)
    .sort((a, c) => a.delay - c.delay)
  const option = options[0]
  if (!option)
    return (
      '<small>Seat an eligible scientist at an Industrial Hall to estimate Mastery (' +
      science.mastery.costs[0] +
      ' points).</small>'
    )
  const supply = observedSupply(w, b)
  const measurements = [...new Set([...windows(w), 36000])].map((ticks) => {
    const { plain, upgraded, catchup } = compareMastery(w, b, ticks, option.delay, supply)
    const verdict =
      upgraded.units > plain.units ? 'Mastery leads' : plain.units > upgraded.units ? 'Start now' : 'Same output'
    const why =
      plain.blocked !== undefined && plain.blocked <= (plain.starved ?? Infinity)
        ? 'dock limited'
        : plain.starved !== undefined
          ? 'ore limited'
          : 'research delay'
    return (
      '<small>' +
      timeText(ticks) +
      ' · ' +
      plain.units +
      ' now or ' +
      upgraded.units +
      ' after Mastery · ' +
      verdict +
      (catchup !== undefined ? ' · catches up at ' + timeText(catchup) : ' · ' + why) +
      '</small>'
    )
  })
  return (
    '<details><summary>Mastery · +25% smelting</summary><p>' +
    esc(option.hall.name) +
    ' · research and queue ~' +
    timeText(option.delay) +
    ' at ' +
    option.rate.toFixed(2) +
    ' points/s. Compare starting now with waiting for Mastery first.</p>' +
    measurements.join('') +
    '<small>' +
    supply.note +
    '. Assumes steady staff and no new orders.</small></details>'
  )
}
