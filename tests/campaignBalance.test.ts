import { compareCasting } from './castingPolicies'
import { afterAll, describe, expect, it } from 'vitest'
import { castingOptions, countParts, destination, districts, forecastCost, need, sites, strain, type Site } from '../src/campaign'
import { canCast } from '../src/divine'
import { stored } from '../src/economy'
import { contents, isPlant, recipe, total } from '../src/production'
import { dist, type Cost, type Entity } from '../src/model'
import { science } from '../src/curriculum'
import { command } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { supplyByTrade } from './merchant'
import { chains, playOpening } from './playthrough'

const gifts = ['scholar', 'gates', 'alchemy'] as const
const doctrines = ['forge', 'temple', 'passage'] as const
const pairs = doctrines.flatMap((doctrine) => gifts.map((gift) => ({ gift, doctrine })))
const count = Number(process.env.VOTIVE_BALANCE ?? 0)
const seeds = ['first-light', 'candle', 'votive']
const useGift = process.env.VOTIVE_ACTIVE_GIFT === '1'
const merchant = process.env.VOTIVE_MERCHANT === '1'
const passive = process.env.VOTIVE_PASSIVE === '1' || merchant
const mastery = process.env.VOTIVE_MASTERY !== '0' && !merchant
const network = process.env.VOTIVE_NETWORK === '1'
const path = process.env.VOTIVE_EXPEDITION ? 'expedition' : 'peace'
const scenarios = Array.from({ length: count }, (_, i) => {
  const seed = process.env.VOTIVE_SEED || seeds[i] || 'votive-' + i
  const choices = process.env.VOTIVE_BRANCHES && process.env.VOTIVE_MATRIX ? pairs.filter(p=>p.doctrine==='forge') :
    process.env.VOTIVE_MATRIX ? pairs :
    process.env.VOTIVE_PASSIVE === '1' ? pairs.filter(p => p.gift === 'scholar') : [pairs[i % pairs.length]]
  return choices.map((pair) => ({ seed, ...pair }))
}).flat()

// Vary the offering and logistics strategy while keeping the same research,
// gifts, production chain and doctrine choices. Use only player orders.
function run({ seed, gift, doctrine }: (typeof scenarios)[number]) {
  const opening = playOpening(seed, gift, network || merchant, undefined, merchant ? 'industry' : 'lines', mastery)
  const {
    w,
    f,
    order,
    own,
    deposit,
    until,
    build,
    research,
    milestones,
    checkpoint,
    builder,
    a,
    b,
    school,
    university,
    workers,
    assign,
  } = opening
  const work = f.work!
  const matched = process.env.VOTIVE_MASTERY !== undefined
  if (matched) order('projectAuto', { target: opening.hall.id, enabled: false })
  const sample = (name: string) => {
    if (gift === 'scholar' && doctrine === 'forge' && path === 'peace' && !useGift) checkpoint(name)
  }
  // Recheck when the last assigned worker is returning, carrying cargo or asleep.
  function send(op: string, p: Record<string, unknown> = {}) {
    const deadline = w.tick + 180 * 20
    while (true) {
      const issue = command(w, 'work', { op, ...p })
      if (!issue) return
      if (w.tick >= deadline) throw new Error(op + ' failed at ' + w.tick / 20 + 's · ' + issue)
      opening.advance(20)
    }
  }
  build('house', 58, 61)
  if (!work.blueprint) send('survey')
  const gates = useGift && gift === 'gates'
  if (gates && !f.levels.gate) order('ponder', { id: 'gate' })
  until('trained', () => [a, b, builder].every((d) => d.level >= 3))
  for (const s of [school, university]) order('schoolAuto', { target: s.id, enabled: false })
  function formExpedition() {
    const hall = build('hall', -155, -145)
    if (!f.levels.military) research('military')
    until('military research', () => hall.built && !!f.levels.military)
    order('upgrade', { target: hall.id, key: 'military' })
    until('staff ready', () => hall.branch === 'military' && !!a.seated && !!b.seated)
    for (const actor of [a, b]) {
      order('release', { actor: actor.id })
      assign(actor, hall)
    }
    order('research', { target: hall.id, id: 'station' })
    until('military construction', () => !!f.levels.station)
    const station = build('station', -136, -7)
    const recruits = () =>
      workers().filter((d) => d !== builder && d.rest === undefined && !d.training && !d.mission)
    until('station ready', () => station.built && recruits().length >= 4)
    const party = recruits()
      .sort((x, y) => (y.energy ?? 6000) - (x.energy ?? 6000))
      .slice(0, 4)
    for (const dot of party) assign(dot, station)
    until('expedition ready', () => party.every((d) => !!d.seated))
    return station
  }
  const station = path === 'expedition' ? formExpedition() : undefined
  let iceStore: Entity
  const contracts = merchant ? supplyByTrade(opening) : 0
  if (!merchant) for (const [tech, raw, product, x, y] of chains) {
    const rock = deposit(raw)
    if (!f.levels[tech]) {
      if (station) order('research', { target: a.post, id: tech })
      else research(tech)
    }
    if (!rock.surveyed) order('survey', { target: rock.id })
    const store = build('storehouse', x < 0 ? x - 48 : x + 48, y + 8)
    if (tech === 'ice') iceStore = store
    until(tech + ' storage', () => store.built)
    order('dedicate', { target: store.id, good: product, confirm: true })
    until(tech + ' research', () => !!f.levels[tech] && rock.surveyed)
    if (matched) order('projectAuto', { target: opening.hall.id, enabled: false })
    if (useGift && gift === 'alchemy' && tech === 'orange') {
      const iron = own().find((e) => e.type === 'ironPlant')!
      order('transmute', { target: iron.id, good: product, count: 2 })
      until('transmutation', () => !iron.order)
    }
    const processor = build(tech + 'Plant', x, y)
    until(tech + ' production', () => processor.built && stored(w, product, true) >= 5)
    if (tech === 'ice') until('blueprint', () => !!work.blueprint)
    if (gates && (tech === 'orange' || tech === 'purple')) {
      until('portal ready', () => !canCast(w, 'gate'))
      const exit = tech === 'orange' ? { x: 180, y: -300 } : { x: -54, y: -265 }
      order('cast', { id: 'gate', x: tech === 'orange' ? 40 : -40, y: tech === 'orange' ? -110 : 110, exit })
    }
    const site = ({ ice: undefined, orange: 'exchange', purple: 'reliquary', lime: 'crucible' } as const)[tech]
    if (site) {
      if (site === 'reliquary' && station) {
        const ruin = destination(w, site)
        order('challenge', { target: ruin.id, actor: station.id })
        until('beacon', () => !!ruin.beacon)
      }
      send('found', { site, path })
      until(site, () => {
        const j = work.jobs.find(j => j.kind === 'expedition' && j.site === 'crucible')
        if (j && (j.attackTicks ?? 0) % 160 >= 120 && !j.braced) order('work', { op: 'brace', site })
        return work.sites[site].open
      })
    }
  }

  if (network) {
    for (const site of sites) {
      const bill: Cost = districts[site].recipe
      for (const good of contents({ ...bill, Ice: 1 })) {
        const supply = (bill[good] ?? 0) + (good === 'Ice' ? 2 : 0)
        // A dedication may still be waiting for workers to clear incompatible stock.
        const sources = own().filter((e) => {
          if (!e.built) return false
          if (isPlant(e)) return recipe(e).output === good
          if (e.dedicated === good) return true
          const general = e.type === 'temple' || (e.type === 'storehouse' && !e.dedicated && !e.pending)
          return general && (good === 'Fe' || good === 'Cu')
        })
        expect(sources.length, good + ' supplier').toBeGreaterThan(0)
        for (const source of sources)
          order('networkRoute', { source: source.id, target: destination(w, site).id, good, supply, priority: 1 })
      }
    }
  }
  sample('Votive-Districts')

  // Prefer the least represented component. Repeat a shortfall after a missed cycle.
  function stage(site: Site) {
    const ready = () => !total(need(destination(w, site).inv, forecastCost(w, site)))
    if (!network && !ready()) send('stage', { site })
    until('staged ' + site, ready)
  }
  // Break equal costs in map order so the first pair stays Exchange + Reliquary.
  const installed = (batch: Site[]) => batch.reduce((n, s) => n + countParts(work, s), 0)
  const mapOrder = (batch: Site[]) => batch.reduce((n, s) => n + sites.indexOf(s), 0)
  let interventions = 0
  while (!work.wonAt && work.cycleIndex < 12) {
    const [pair] = castingOptions(work).sort((x, y) => installed(x) - installed(y) || mapOrder(x) - mapOrder(y))
    pair.sort((x, y) => countParts(work, x) - countParts(work, y))
    if (gates && work.cycleIndex === 1) order('cast', { id: 'gate', redirect: 1, x: 294, y: 15 })
    for (const site of pair) stage(site)
    const slow = strain(work)
    const useForge = pair.includes(slow) && !work.sites[slow].cold
    // Spend real Ice on the strained press, or bring God home before the cycle.
    if (!passive && work.doctrine === 'forge' && useForge) {
      const target = destination(w, slow)
      const supply = (forecastCost(w, slow).Ice ?? 0) + 2
      if (!network) order('networkRoute', { source: iceStore!.id, target: target.id, good: 'Ice', supply, priority: 1 })
      until('Ice delivered', () => (target.inv.Ice ?? 0) >= supply)
      if (!network) order('networkRemove', { id: f.network!.routes.at(-1)!.id })
    }
    if (!passive && work.doctrine === 'temple') {
      order('move', { x: 0, y: 0 })
      until('home', () => dist(w.entities[f.god], w.entities[f.temple]) <= 60)
      order('hold')
    }
    send('cycle', { sites: pair })
    if (!passive && work.doctrine && (doctrine !== 'forge' || useForge)) {
      send('intervene', { site: pair.includes(slow) ? slow : pair[0] })
      interventions++
    }
    until('cycle ' + work.cycleIndex, () => !work.cycle)
    if (work.synced && !work.doctrine) {
      milestones.sync = w.tick / 20
      sample('Votive-Convergence')
      if (process.env.VOTIVE_BRANCHES) compareCasting(w,merchant,network)
      order('work', { op: 'doctrine', doctrine, confirm: true })
    }
  }
  expect(work.wonAt, JSON.stringify(work.history.slice(0, 10))).toBeTruthy()
  expect(work.installed.length).toBeGreaterThanOrEqual(8)
  if (merchant) {
    expect(f.levels.industrial).toBeUndefined()
    for (const [tech] of chains) expect(f.levels[tech]).toBeUndefined()
    expect(work.suppliers).toEqual({ ember: true, verdant: true, astral: true })
  }
  if (passive) expect(interventions).toBe(0)
  else expect(interventions).toBeGreaterThan(0)
  for (const site of sites) expect(countParts(work, site)).toBeGreaterThanOrEqual(2)
  const minutes = (seconds: number) => +(seconds / 60).toFixed(2)
  const result = {
    copper: minutes(milestones['copper ingot']),
    ascension: minutes(milestones.ready),
    district: minutes(milestones.exchange),
    sync: minutes(milestones.sync),
    victory: minutes(work.wonAt! / 20),
    cycles: work.cycleIndex,
    interventions, contracts,
    ...opening.stats,
    sciencePoints: Object.entries(science).reduce((sum, [id, def]) =>
      sum + def.costs.slice(0, f.levels[id] ?? 0).reduce((n, points) => n + points, 0), 0),
    suppliers: Object.keys(work.suppliers ?? {}).length,
  }
  console.log(JSON.stringify({ seed, gift, doctrine, path, useGift, network, mastery, passive, merchant, ...result }))
  if (matched) expect(!!f.levels.mastery).toBe(mastery)
  const restored = decodeSnapshot(encodeSnapshot(w)).world.factions.p
  expect(restored.gift).toBe(gift)
  expect(restored.work?.doctrine).toBe(doctrine)
  expect(restored.work?.wonAt).toBe(work.wonAt)
  if (network) {
    expect(restored.network?.routes.length).toBeGreaterThanOrEqual(10)
    expect(restored.network?.routes).toEqual(f.network?.routes)
  }

  sample('Votive-Victory')
  return result
}

describe.skipIf(!count)('Great Work playthroughs', () => {
  const rows: ReturnType<typeof run>[] = []
  it.each(scenarios)(
    '$seed · $gift · $doctrine',
    (scenario) => {
      rows.push(run(scenario))
    },
    process.env.VOTIVE_BRANCHES ? 1_200_000 : 300_000,
  )

  afterAll(() => {
    if (!rows.length) return
    for (const key of Object.keys(rows[0]) as (keyof (typeof rows)[number])[]) {
      const sorted = rows.map((r) => r[key]).sort((a, b) => a - b)
      const quantile = (p: number) => sorted[Math.ceil(p * rows.length) - 1]
      console.log(key, { n: rows.length, median: quantile(0.5), p90: quantile(0.9), max: quantile(1) })
    }
  })
})
