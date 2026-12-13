import { it, expect } from 'vitest'
import { worldWithoutConstruction } from './fixtures'
import { createWorld, command, step } from '../src/sim'
import { spawn, type World } from '../src/model'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { destination, districts, sites, wardRelease } from '../src/campaign'
import { manaFlow } from '../src/progression'
import { comparison, delivered, mark, produced, activity } from '../src/economicHistory'
import { manaReserve, resourceHistory, breakdown, chainReport } from '../src/economyUI'
import { calendar, commitments, bill, wardForecast, firstCrew } from '../src/forecast'
import { reviewPlans } from '../src/upgradePreview'
import { permanentReview } from '../src/orderReview'
import { campaignSummary, compare } from '../src/campaignHistory'
import { refreshPledges } from '../src/production'
import { casts } from './policyHelpers'
const reload = (w: World) => decodeSnapshot(encodeSnapshot(w)).world
function city() {
  const w = worldWithoutConstruction(),
    f = w.factions.p,
    a = f.work!
  f.age = 2
  f.gift = 'gates'
  f.autoSpawn = false
  f.charge = 90
  command(w, 'hold')
  a.synced = true
  a.doctrine = 'temple'
  a.blueprint = 'exchange'
  for (const site of sites) {
    a.sites[site].open = true
    destination(w, site).inv = { ...districts[site].recipe }
    spawn(w, { kind: 'dot', owner: 'p', home: f.temple, x: 0, y: 0 })
  }
  return w
}
it('D06 D07 N39 · actual second chamber drain, elapsed reserve, reset on load and zero after completion', () => {
  const w = city()
  expect(command(w, 'work', { op: 'cycle', sites: ['exchange', 'reliquary'] })).toBe('')
  expect(command(w, 'work', { op: 'intervene', site: 'exchange' })).toBe('')
  let count = 0,
    first = 0
  while (w.factions.p.work!.cycle) {
    step(w)
    const flow = manaFlow(w)
    if (flow.assembly) {
      expect(flow.net).toBe(-1)
      count++
      if (!first) {
        first = w.tick
        expect(manaFlow(reload(w)).assembly).toBe(0)
        expect(manaReserve(w)).toContain('30 mana')
      }
    }
  }
  expect([first, count, w.factions.p.charge]).toEqual([1379, 90, 85.5])
  expect(manaFlow(w).assembly).toBe(0)
  expect(manaReserve(w)).not.toMatch(/Infinity|NaN/)
})
it('D10 N06 N08 · keeps output, unloaded goods and policy windows independent across partial samples', () => {
  const w = worldWithoutConstruction(),
    b = w.entities[w.factions.p.temple]
  step(w, 19)
  produced(w, b, 'Fe', 1)
  delivered(w, b, 'Fe', 1)
  delivered(w, b, 'Fe', 1)
  b.inv.Fe = 1
  const copy = reload(w)
  for (const v of [w, copy]) {
    step(v)
    mark(v, 'Priority')
    expect(command(v, 'networkKeep', { target: b.id, good: 'Fe', count: 1 })).toBe('')
    step(v, 20)
    expect(comparison(v, 'Fe', 20)).toMatchObject({
      length: 1,
      before: { produced: 1, delivered: 2 },
      after: { meanFree: 0 },
    })
    expect(breakdown(v, 'Fe')).toMatchObject({ free: 0, stores: 1, keep: 1 })
    expect(resourceHistory(v, 'Fe')).toContain('Produced 1')
  }
  expect(copy.economy).toEqual(w.economy)
  step(w, 6050)
  expect(w.economy!.samples.length).toBe(300)
  expect(w.economy!.markers).toEqual([])
  const invalid = structuredClone(w)
  invalid.economy!.samples[4].tick = 20
  expect(() => encodeSnapshot(invalid)).toThrow(/history/)
})
it('D03 D09 N09 · recipient-specific bills distinguish planned, loaded and missing goods with accessible status', () => {
  const w = city(),
    lens = destination(w, 'reliquary'),
    other = destination(w, 'exchange')
  lens.inv.Purple = 0
  const d = Object.values(w.entities).find((d) => d.kind === 'dot')!
  d.task = { kind: 'unload', target: lens.id, good: 'Purple' }
  d.inv.Purple = 2
  const before = JSON.stringify(w)
  expect(bill(w, lens, { Purple: 4 })[0]).toMatchObject({ loaded: 2, assigned: 0, missing: 2 })
  expect(bill(w, other, { Purple: 4 })[0].missing).toBe(4)
  const panel = commitments(w)
  expect(panel).toContain('aria-live="polite"')
  expect(panel).toContain('Locate ')
  expect(JSON.stringify(w)).toBe(before)
  delete d.task
  d.inv = {}
  for (const n of [2, 4]) {
    lens.inv.Purple = n
    expect(bill(w, lens, { Purple: 4 })[0].missing).toBe(4 - n)
  }
})
it('D11 D18 D36 · optional ward competes for Ice, released floors are atomic and specific', () => {
  const w = city(),
    f = w.factions.p,
    a = f.work!,
    b = w.entities[f.temple]
  a.tide = { kind: 'Guardian', start: 1600, end: 2800, site: 'exchange' }
  b.keep = { Ice: 2, Cu: 2, Fe: 5 }
  b.inv = { Ice: 2, Cu: 1 }
  expect(wardRelease(w, b.id)).toBeUndefined()
  expect(wardForecast(w)?.alert).toBe(true)
  b.inv.Cu = 2
  const release = wardRelease(w, b.id)
  expect(release?.quote).toEqual({ Ice: 2, Cu: 2 })
  const order = { op: 'ward', early: true, forecast: 1600, release }
  b.inv.Cu = 1
  const copy = structuredClone(w)
  expect(command(w, 'work', order)).toMatch(/Review/)
  expect(w).toEqual(copy)
  b.inv.Cu = 2
  expect(command(w, 'work', order)).toBe('')
  expect(b.keep).toEqual({ Fe: 5 })
  expect(b.inv).toMatchObject({ Ice: 0, Cu: 0 })
  expect(a.tide.warded).toBe(true)
  expect(wardForecast(w)).toBeUndefined()
})
it('D11 · optional protection and an outstanding press cannot both use the last Ice', () => {
  const w = city(),
    f = w.factions.p,
    a = f.work!,
    b = w.entities[f.temple]
  a.tide = { kind: 'Resonance', start: 1600, end: 2800, site: 'exchange' }
  b.inv = { Ice: 2, Cu: 2 }
  destination(w, 'reliquary').inv.Ice = 0
  expect(command(w, 'work', { op: 'cycle', sites: ['exchange', 'reliquary'] })).toBe('')
  expect(calendar(w).filter((r) => r.short.Ice)).toHaveLength(0)
  expect(calendar(w).filter((r) => r.withWard.Ice)).toHaveLength(1)
  destination(w, 'reliquary').inv.Ice = 2
  expect(calendar(w).filter((r) => r.withWard.Ice)).toHaveLength(0)
})
it('D12 · First Offering compares actual workers and rejects a changed crew', () => {
  const w = city(),
    f = w.factions.p,
    a = f.work!
  delete a.blueprint
  f.age = 1
  delete f.gift
  w.entities[f.temple].inv.Fe = 4
  const plan = firstCrew(w, true),
    offer = firstCrew(w, false)
  expect(plan.crew).toHaveLength(2)
  expect(offer.crew).toHaveLength(1)
  const copy = structuredClone(w)
  for (const [v, op, review] of [
    [w, 'survey', plan],
    [copy, 'offer', offer],
  ] as const) {
    expect(command(v, 'work', { op, crew: review.crew })).toBe('')
    while (v.factions.p.work!.jobs.length && v.tick < 2000) step(v)
    expect(v.tick).toBe(review.release)
  }
  const stale = city()
  delete stale.factions.p.work!.blueprint
  stale.entities[plan.crew[0]].rest = 5
  expect(command(stale, 'work', { op: 'survey', crew: plan.crew })).toMatch(/crew/)
})
it('D15 N10 · preview identifies conflicts, permits independent edits and rejects stale consent', () => {
  const w = worldWithoutConstruction(),
    f = w.factions.p,
    b = w.entities[f.temple]
  b.inv.Fe = 2
  const orders = [
    { type: 'birth', p: {} },
    { type: 'birth', p: {} },
    { type: 'networkKeep', p: { target: b.id, good: 'Cu', count: 1 } },
  ]
  const before = structuredClone(w)
  const { preview, issues } = reviewPlans(w, orders)
  expect(w).toEqual(before)
  expect(issues[0]).toBe('')
  expect(issues[1]).toBeTruthy()
  expect(issues[2]).toBe('')
  for (const [i, o] of orders.entries()) expect(command(w, o.type, o.p)).toBe(issues[i])
  expect(w).toEqual(preview)
  const store = spawn(w, { type: 'storehouse', kind: 'building', owner: 'p', x: 90, y: 0 })
  const p = { target: store.id, good: 'Cu', confirm: true }
  const decision = permanentReview(w, 'dedicate', p)
  store.keep = { Fe: 1 }
  expect(command(w, 'dedicate', { ...p, permanentReview: decision })).toMatch(/changed/)
  expect(store.dedicated).toBeUndefined()
})
it('D16 N07 D08 · needs two intervals, then distinguishes transport from processing', () => {
  const w = worldWithoutConstruction()
  command(w, 'hold')
  w.factions.p.autoSpawn = false
  const b = spawn(w, { kind: 'building', owner: 'p', type: 'ironPlant', x: 0, y: 0 })
  const seam = Object.values(w.entities).find((b) => b.type === 'O' && b.x > 360)!
  if (seam) seam.surveyed = true
  step(w, 20)
  delivered(w, b, 'O', 1)
  expect(chainReport(w, b)).toContain('Need two completed intervals')
  for (let i = 0; i < 2; i++) {
    step(w, 400)
    delivered(w, b, 'O', 1)
  }
  expect(activity(w, b, 'O').receipts).toHaveLength(3)
  expect(chainReport(w, b)).toContain('Transport limits')
  step(w)
  delivered(w, b, 'O', 100)
  expect(chainReport(w, b)).toContain('Processing limits')
})
it('D49 N45 · archived comparisons retain provenance and fresh replay is clean', () => {
  const w = createWorld({ seed: 'votive' })
  step(w, 2000)
  const fork = reload(w)
  fork.milestones!.sync = w.tick
  const report = compare(campaignSummary(w), campaignSummary(fork))
  expect(report).toContain('Synchronization')
  expect(w.milestones!.sync).toBeUndefined()
  const legacy = structuredClone(w)
  legacy.revision = 9
  const old = reload(legacy)
  expect(compare(campaignSummary(w), campaignSummary(old))).toContain('same seed and rules')
  expect(old.economy).toBeUndefined()
  expect(createWorld({ seed: w.seed }).factions.p.advanceDebt).toBeUndefined()
})
it.each(['forge', 'temple', 'passage'] as const)('D44 N46 · prepared triples win earlier under %s', (doctrine) => {
  const w = city(),
    f = w.factions.p,
    a = f.work!
  delete a.doctrine
  for (const site of sites) {
    const inv = destination(w, site).inv
    for (const g of Object.keys(inv)) inv[g as keyof typeof inv]! *= 4
  }
  const copy = reload(w)
  const ordinary = casts(w, false, false, doctrine, false, false)
  const grand = casts(copy, false, false, doctrine, false, true)
  expect(grand.attempts).toBe(2)
  expect(grand.cycles).toBe(3)
  expect(grand.elapsed).toBeLessThan(ordinary.elapsed)
})

it('D11 D09 · uses the project’s own reserved stock and distinguishes upgrade supplies from ordinary stock deliveries', () => {
  const w = worldWithoutConstruction()
  const b = w.entities[w.factions.p.temple]
  b.inv.Fe = 12
  const d = spawn(w, { kind: 'dot', owner: 'p', home: b.id, x: 0, y: 0 })
  expect(command(w, 'build', { type: 'hall', x: -75, y: 35, first: 'project' })).toBe('')
  const site = Object.values(w.entities).find((b) => b.type === 'hall')!
  const row = calendar(w).find((row) => row.target.id === site.id)!
  expect(row.short).toEqual({})
  expect(row.tick).toBeGreaterThan(w.tick)
  expect(row.lines[0].from).toBe(b)
  const depot = spawn(w, {
    type: 'storehouse',
    kind: 'building',
    owner: 'p',
    x: 64,
    y: 0,
    upgrading: true,
    upgrade: 'storage',
    materials: { Fe: 1 },
  })
  d.inv = { Fe: 2 }
  d.task = { kind: 'unload', good: 'Fe', target: depot.id }
  expect(bill(w, depot, { Fe: 4 })[0]).toMatchObject({ here: 1, incoming: 0, missing: 3 })
  d.task.kind = 'assist'
  expect(bill(w, depot, { Fe: 4 })[0]).toMatchObject({ here: 1, incoming: 2, missing: 1 })
})

it('D11 · exposes genuinely missing promised stock and clears only the funded amount', () => {
  const w = city(),
    f = w.factions.p,
    work = f.work!
  work.suppliers = { verdant: true }
  work.offerIndex = 2
  const home = w.entities[f.temple]
  home.inv.Fe = 12
  const exchange = destination(w, 'exchange')
  exchange.inv = {}
  expect(command(w, 'work', { op: 'contract', index: 0 })).toBe('')
  const contract = () => calendar(w).find((r) => r.target === exchange)!
  expect(contract().short.Fe).toBeUndefined()
  home.inv.Fe = 10
  refreshPledges(w)
  expect(contract().short.Fe).toBe(2)
  expect(contract().blocked).toBe(true)
})

it('D49 D10 · leaves earlier milestones unknown and discards a partial first observation on migration', () => {
  const w = city()
  w.tick = 25
  w.revision = 9
  w.factions.p.work!.firstCopper = true
  const old = reload(w),
    home = old.entities[old.factions.p.temple]
  home.inv.Cu = 4
  step(old)
  produced(old, home, 'Cu', 2)
  step(old, 34)
  expect(old.milestones).toEqual({ legacy: true })
  expect(old.economy!.samples.map((s) => s.tick)).toEqual([60])
  expect(campaignSummary(old).rows['Spendable copper']).toBe('Unavailable')
})

it('D06 · receipts for one-off mana actions report only the charge actually received before the cap', () => {
  const w = city(),
    f = w.factions.p
  f.charge = 99
  w.entities[f.temple].inv.Ice = 1
  expect(command(w, 'ice')).toBe('')
  expect(w.economy?.transactions.at(-1)).toMatchObject({ label: 'Pure Ice', mana: f.charge - 99 })
  expect(w.economy?.pending.consumed.Ice).toBe(1)
})
