import { activeTide, courierCargo, destination, districts, priceTag, readyCrew, type Site } from './campaign'
import { contractForecast } from './contractForecast'
import { goods, processors, products } from './data'
import { capacity, workRate } from './economy'
import { maxEnergy } from './energy'
import { walkingArrival } from './gates'
import { shipmentClaims } from './logistics'
import { dist, live, type Entity, type Good, type World } from './model'
import {
  available,
  cmdProduction,
  feedingPaused,
  isPlant,
  operational,
  outputLimit,
  productionSlowed,
  recipe,
  remainingInput,
  smeltingRate,
  total,
} from './production'
import { crystalBudget } from './projectQueue'
import { nextImports } from './trade'
import { esc, nav } from './ui'

const seconds = (ticks: number) => Math.ceil(ticks / 2) / 10 + 's'
const byDistance = (from: Entity) => (a: Entity, b: Entity) => dist(a, from) - dist(b, from)
const eligible = (w: World) => live(w, 'p').filter((b) => operational(b) && isPlant(b))

// Compare the same-sized delivery on all three paths. Never use a settlement
// receipt as the arrival time at a district.
type Option = { route: string; details: string; eta?: number; plant?: string }
export function supplyOptions(w: World, site: Site, good: Good, required: number) {
  const recipient = destination(w, site)
  const quote = nextImports(w, good)?.offer
  const count = Math.min(required, quote?.reward[good] ?? required, outputLimit)
  const worker = readyCrew(w)[0]
  const result: Option[] = []
  const tide = activeTide(w)
  const ledger = shipmentClaims(w, live(w, 'p'))
  const block = !worker
    ? 'Free a courier'
    : total(recipient.inv) + ledger.volume(recipient) + total(courierCargo(w, recipient)) + count > 100
      ? 'Free space at the district'
      : tide?.kind === 'Guardian' && tide.site === site
        ? 'Guardian blocks this district'
        : ''
  if (block) return { count, result, block }
  const load = capacity(w, worker)
  const energy = worker.infinite ? Infinity : (worker.energy ?? maxEnergy(worker, w))
  const plants = eligible(w)
  function trip() {
    let elapsed = 0
    const courier = { ...worker }
    function visit(to: Entity) {
      const leg = walkingArrival(w, courier, to, 55, elapsed)
      elapsed += Math.max(1, leg.ticks)
      Object.assign(courier, { x: leg.x, y: leg.y })
    }
    function haul(from: Entity, to: Entity, amount: number, mining = false) {
      for (let n = amount; n > 0; n -= load) {
        visit(from)
        if (mining) elapsed += Math.ceil((20 * Math.min(load, n)) / workRate(w, worker, 'mining'))
        visit(to)
      }
    }
    return {
      visit,
      haul,
      wait(ticks: number) {
        elapsed += ticks
      },
      get ticks() {
        return elapsed
      },
    }
  }
  const dispatch = trip()
  let outstanding = count
  for (const source of live(w, 'p')
    .filter((s) => available(s, good))
    .sort(byDistance(recipient))) {
    const n = Math.min(outstanding, available(source, good) - ledger.outgoing(source, good))
    if (n <= 0) continue
    dispatch.haul(source, recipient, n)
    outstanding -= n
    if (!outstanding) break
  }
  if (!outstanding && dispatch.ticks <= energy)
    result.push({
      route: 'Deliver existing stock',
      eta: dispatch.ticks,
      details: count + ' free · ' + seconds(dispatch.ticks) + ' courier time',
    })
  function plantOption(b: Entity, converting: boolean) {
    const route = (converting ? 'Convert at ' : 'Process at ') + b.name
    const unavailable = (details: string) => result.push({ route, details, plant: b.id })
    if (!converting && feedingPaused(w, b)) return unavailable('Change this plant’s output target')
    const t = trip()
    const work = { ...b }
    const input = recipe(work).input
    let needed = 0,
      batches = 0,
      units = 0
    while (units < count) {
      const r = recipe(work)
      needed += remainingInput(work, r)
      const rate = smeltingRate(w, work) * (productionSlowed(w, work, good) ? 0.5 : 1)
      batches += Math.ceil(((1 - (work.batch ?? 0)) * r.seconds * 20) / rate - 1e-8)
      units += r.quantity
      if (good === 'Orange') work.heat = r.mode === 'recovery' ? undefined : true
      delete work.lockedBatch
      work.batch = 0
    }
    if ((b.inv[good] ?? 0) + units > outputLimit) return unavailable('Clear the output dock')
    let missing = Math.max(0, needed - (b.inv[input] ?? 0))
    for (const source of live(w, 'p')
      .filter((s) => s.id !== b.id && available(s, input))
      .sort(byDistance(b))) {
      const n = Math.min(missing, available(source, input) - ledger.outgoing(source, input))
      if (n <= 0) continue
      t.haul(source, b, n)
      missing -= n
      if (!missing) break
    }
    if (missing && !converting) {
      const seam = live(w)
        .filter((s) => s.type === input && s.seen && s.surveyed && s.stock >= missing)
        .sort(byDistance(b))[0]
      if (seam) {
        t.haul(seam, b, missing, true)
        missing = 0
      }
    }
    if (missing) return unavailable('Need ' + missing + ' more free ' + goods[input])
    const feed = t.ticks
    t.wait(batches)
    t.haul(b, recipient, count)
    const away = t.ticks - batches
    if (away > energy) return unavailable('Rest before dispatch')
    result.push({
      route,
      plant: b.id,
      eta: t.ticks,
      details:
        needed +
        ' ' +
        goods[input] +
        ' · ' +
        seconds(away) +
        ' courier time' +
        (feed ? ' including feed' : '') +
        (converting ? ' · iron production pauses' : ''),
    })
  }
  for (const b of plants) {
    if (products[processors[b.type]] === good && !b.order) plantOption(b, false)
    if (b.type !== 'ironPlant' || !['Lime', 'Orange', 'Purple', 'Cu'].includes(good)) continue
    for (const substitute of [false, true]) {
      const copy = { ...b }
      // Run the real legality checks on an isolated machine. In particular,
      // an iron substitution still needs discovery and its one free order.
      const preview = { ...w, entities: { ...w.entities, [b.id]: copy } }
      if (!cmdProduction(preview, 'transmute', { target: b.id, count, good, ...(substitute ? { substitute } : {}) }))
        plantOption(copy, true)
    }
  }
  if (quote) {
    const prediction = contractForecast(w, quote)
    const route = 'Import · ' + quote.name
    if (!prediction.target || prediction.receipt === undefined || prediction.finish! > quote.deadline) {
      result.push({ route, details: prediction.blocker || 'Delivery would miss the deadline' })
    } else {
      const t = trip()
      t.wait(prediction.receipt - w.tick)
      // The returning supplier courier is already at the receipt store.
      if (quote.supplier) {
        const store = prediction.target
        const leg = walkingArrival(w, { ...worker, x: store.x, y: store.y }, recipient, 55, t.ticks)
        t.wait(Math.max(1, leg.ticks))
        if (count > load) t.haul(store, recipient, count - load)
      } else t.haul(prediction.target, recipient, count)
      const away = t.ticks - Math.max(0, quote.start - w.tick)
      result.push({
        route,
        eta: away > energy ? undefined : t.ticks,
        details:
          (quote.service === 'relay' ? '3 × ' : '') +
          priceTag(quote.cost) +
          ' pledged · ' +
          prediction.target.name +
          ' · ' +
          seconds(away) +
          ' away' +
          (away > energy ? ' · rest needed' : ''),
      })
    }
  }
  result.sort((a, b) => (a.eta ?? Infinity) - (b.eta ?? Infinity))
  return { count, block, result }
}

export function sourcingComparison(w: World, site: Site, good: Good, count: number) {
  if (count < 1) return ''
  const options = supplyOptions(w, site, good, count)
  const fee = crystalBudget(w).get(good)?.required
  return (
    '<details><summary>Compare delivery of ' +
    options.count +
    ' ' +
    goods[good] +
    ' to ' +
    districts[site].name +
    '</summary><small>' +
    esc(options.block || 'Estimates assume one courier, current speeds and no interruptions.') +
    (fee ? ' · Research needs ' + fee + ' too.' : '') +
    '</small>' +
    options.result
      .map(
        (o) =>
          '<p>' +
          (o.plant ? nav(o.route, 'inspect', o.plant) : esc(o.route)) +
          (o.eta === undefined ? '' : ' · ~' + seconds(o.eta)) +
          '<small>' +
          esc(o.details) +
          '</small></p>',
      )
      .join('') +
    (!options.block && !options.result.length ? '<small>No eligible processor or import yet.</small>' : '') +
    '</details>'
  )
}
