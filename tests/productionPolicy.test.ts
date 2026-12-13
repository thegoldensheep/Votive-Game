import { expect, it } from 'vitest'
import { batchForecast, compareMastery, fittingForecast } from '../src/batchForecast'
import { destination } from '../src/campaign'
import { processor, stock } from '../src/industryPanels'
import { live, spawn, type Cost } from '../src/model'
import {
  feedingPaused,
  productionStatus,
  recipe,
  remainingInput,
  targetProgress,
  validProductionState,
} from '../src/production'
import { supplyOptions } from '../src/productionPreview'
import { renewalSeconds } from '../src/regions'
import { command, createWorld, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

function setup(type: string, inv: Cost = {}) {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  command(w, 'hold')
  const home = w.entities[f.temple]
  const base = { x: 60, y: 0, owner: 'p', home: f.temple }
  const b = spawn(w, { ...base, kind: 'building', type, inv })
  const mode = (mode: string) => command(w, 'productionMode', { target: b.id, mode })
  return { w, f, b, home, base, mode }
}

it('D01 D19 • recovery alternates normal, accelerated, normal with a single paid premium through reload', () => {
  const { w, b, mode } = setup('orangePlant', { R: 13 })
  expect(mode('recovery')).toBe('')
  expect(recipe(b)).toMatchObject({ seconds: 8, ratio: 4, quantity: 1 })
  step(w, 160)
  expect(b.inv).toMatchObject({ Orange: 1, R: 9 })
  expect(b.heat).toBe(true)
  expect(recipe(b)).toMatchObject({ seconds: 6, ratio: 5, mode: 'recovery' })
  step(w)
  expect(b.inv.R).toBe(8)
  expect(b.heat).toBeUndefined()
  expect(remainingInput(b)).toBe(4)
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  for (const world of [w, copy]) {
    const plant = world.entities[b.id]
    step(world, 118)
    expect(plant.inv.Orange).toBe(1)
    step(world)
    expect(plant.inv).toMatchObject({ Orange: 2, R: 4 })
    expect(plant.heat).toBeUndefined()
    step(world, 160)
    expect(plant.inv).toMatchObject({ Orange: 3, R: 0 })
    expect(plant.heat).toBe(true)
    expect(world.economy!.samples.reduce((n, s) => n + (s.consumed.R ?? 0), 0)).toBe(13)
  }
  expect(copy.entities[b.id]).toEqual(b)
})

it('N23 • paired output needs two spaces and keeps the paid terms through a last-tick mode change', () => {
  const { w, b, f, mode } = setup('limePlant', { Z: 16, Lime: 7 })
  expect(mode('pair')).toBe('')
  expect(productionStatus(w, b).reason).toBe('output')
  step(w, 20)
  expect(b.batch).toBeUndefined()
  b.inv.Lime = 6
  step(w, 279)
  expect(mode('normal')).toBe('')
  expect(recipe(b)).toMatchObject({ seconds: 14, quantity: 2, ratio: 8 })
  expect(processor(w, b, w.entities[f.god])).toContain('→ 2 lime crystal')
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  b.lockedBatch!.quantity = 3
  expect(validProductionState(w)).toBe(false)
  step(copy)
  const current = copy.entities[b.id]
  expect(current.inv).toMatchObject({ Z: 8, Lime: 8 })
  expect(recipe(current)).toMatchObject({ quantity: 1, seconds: 8, ratio: 4 })
  expect(copy.economy!.samples.at(-1)!.produced.Lime).toBe(2)
})

it('D08 N42 • a stopped machine keeps its cause during Resonance and Precision disables a redundant slow mode', () => {
  const { w, b, f, mode } = setup('purplePlant', { X: 8, Purple: 8 })
  expect(mode('conserve')).toBe('')
  f.age = 2
  f.gift = 'gates'
  f.work!.tide = { kind: 'Resonance', site: 'exchange', start: 0, end: 900 }
  expect(productionStatus(w, b)).toMatchObject({ reason: 'output', slowed: true })
  b.inv.Purple = 7
  expect(productionStatus(w, b).reason).toBe('running')
  expect(recipe(b)).toMatchObject({ seconds: 12, ratio: 3 })
  step(w, 479)
  expect(b.inv.X).toBe(8)
  step(w)
  expect(b.inv.X).toBe(5)
  expect(mode('normal')).toBe('')
  b.fit = 'precision'
  b.improvements = { yield: 2 }
  expect(mode('conserve')).toBeTruthy()
  expect(recipe(b).ratio).toBe(2)
})

it('D27 • named output counts a booked pickup once, finishes active work and pauses on deletion', () => {
  const { w, b, base, home } = setup('ironPlant', { O: 16 })
  const store = spawn(w, { ...base, kind: 'building', type: 'storehouse' })
  const target = (destination: string, count: number) =>
    command(w, 'productionTarget', { target: b.id, destination, count })
  expect(target(home.id, 41)).toBeTruthy()
  expect(target(store.id, 3)).toBe('')
  step(w, 40)
  store.inv.Fe = 3
  expect(feedingPaused(w, b)).toBe(true)
  step(w, 240)
  expect(b.inv.Fe).toBe(1)
  expect(productionStatus(w, b).reason).toBe('target')
  store.inv.Fe = 1
  step(w)
  expect(b.batch).toBeGreaterThan(0)
  const worker = spawn(w, {
    ...base,
    kind: 'dot',
    task: { kind: 'unload', source: b.id, target: store.id, good: 'Fe', quantity: 1 },
  })
  expect(targetProgress(w, b)).toMatchObject({ stored: 1, ready: 0, inbound: 1, paused: undefined })
  delete worker.task
  expect(command(w, 'deleteBuilding', { target: store.id, confirm: true })).toBe('')
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy, 161)
  expect(productionStatus(copy, copy.entities[b.id]).reason).toBe('destination')
  expect(target(home.id, 0)).toBe('')
  expect(feedingPaused(w, b)).toBe(false)
})

it('D27 • a one-ingot target waits for both the first worker and a replacement after prayer', () => {
  const w = createWorld()
  const b = live(w, 'p').find((e) => e.type === 'ironPlant')!
  while (!b.built && w.tick < 1000) step(w)
  const destination = w.factions.p.temple
  expect(command(w, 'productionTarget', { target: b.id, destination, count: 1 })).toBe('')
  expect(targetProgress(w, b)?.protectingBirth).toBe(true)
  while (!w.factions.p.lastSpawn && w.tick < 1600) step(w)
  const first = live(w, 'p').find((e) => e.kind === 'dot')!
  expect(first).toBeDefined()
  expect(command(w, 'assign', { actor: first.id, target: destination, confirm: true })).toBe('')
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  const plant = copy.entities[b.id]
  expect(targetProgress(copy, plant)?.protectingBirth).toBe(true)
  step(copy, 1200)
  expect(live(copy, 'p').filter((e) => e.kind === 'dot')).toHaveLength(2)
  expect(plant.outputTarget).toEqual({ destination, count: 1 })
  expect(productionStatus(copy, plant).reason).toBe('target')
})

it('D27 • a missing endpoint is bypassed just until Next has two ingots, even with auto-spawn off', () => {
  const { w, b, base } = setup('ironPlant', { O: 16 })
  const store = spawn(w, { ...base, kind: 'building', type: 'storehouse' })
  expect(command(w, 'productionTarget', { target: b.id, destination: store.id, count: 1 })).toBe('')
  expect(command(w, 'deleteBuilding', { target: store.id, confirm: true })).toBe('')
  expect(feedingPaused(w, b)).toBe(true)
  expect(command(w, 'next', { kind: 'birth' })).toBe('')
  expect(feedingPaused(w, b)).toBe(false)
  step(w, 500)
  expect(b.inv.Fe).toBe(2)
  expect(productionStatus(w, b).reason).toBe('destination')
  expect(command(w, 'birth')).toBe('')
  expect(b.inv.Fe).toBe(0)
  expect(feedingPaused(w, b)).toBe(true)
})

it('D23 N13 • fitting and research payoffs change with available ore and deadline', () => {
  const { w, b } = setup('ironPlant', { O: 16 })
  const short = { stock: 16, feed: 0, outbound: 60 }
  for (const [fit, speed, efficiency] of [
    ['overdrive', 2, 1],
    ['precision', 1, 2],
  ] as const) {
    const copy = { ...b, fit, improvements: { speed, yield: efficiency } }
    expect(batchForecast(w, copy, 320, short).units).toBe(fit === 'overdrive' ? 4 : 2)
    expect(batchForecast(w, copy, 1600, short).units).toBe(fit === 'overdrive' ? 4 : 8)
    expect(fittingForecast(w, b, fit)).toContain('Compare output')
  }
  const continuous = { stock: 16, feed: 100, outbound: 60 }
  const shortRun = compareMastery(w, b, 2400, 4860, continuous)
  expect(shortRun.plain.units).toBeGreaterThan(shortRun.upgraded.units)
  const sustained = compareMastery(w, b, 32000, 4860, continuous)
  expect(sustained.catchup).toBeDefined()
  expect(sustained.plain.receipts[199] - sustained.upgraded.receipts[199]).toBe(77 * 20)
})

it('N01 N04 N24 • keeps unresearched conversions out of comparisons and revises arrival for missing input', () => {
  const { w, f, b, base, home } = setup('limePlant', { Z: 8 })
  f.age = 2
  f.gift = 'alchemy'
  f.work!.sites.exchange.open = true
  f.work!.blueprint = 'exchange'
  const target = destination(w, 'exchange')
  Object.assign(b, { x: target.x, y: target.y })
  spawn(w, { ...base, kind: 'dot' })
  spawn(w, { ...base, kind: 'building', type: 'ironPlant', inv: { Fe: 10, Cu: 2 } })
  home.inv.Fe = 20
  const comparison = () => supplyOptions(w, 'exchange', 'Lime', 1).result
  expect(comparison().some((o) => o.route.startsWith('Convert'))).toBe(false)
  f.levels.lime = 1
  expect(comparison().some((o) => o.route.startsWith('Convert'))).toBe(true)
  const before = structuredClone(w)
  expect(stock(w)).toContain('Living Conduit')
  expect(stock(w)).toContain('+1 Grand')
  expect(w).toEqual(before)
  const ready = comparison().find((o) => o.plant === b.id)
  expect(ready?.eta).toBeDefined()
  b.inv.Z = 0
  expect(comparison()[0].route.startsWith('Convert')).toBe(true)
  b.inv.Lime = 8
  expect(comparison()[0].route).toBe('Deliver existing stock')
})

it('N24 • the same supplier price beats a local line after its available inputs run out', () => {
  const { w, f, b, base } = setup('limePlant', { Z: 8 })
  f.age = 2
  f.gift = 'gates'
  const a = f.work!
  a.sites.exchange.open = true
  a.blueprint = 'exchange'
  a.suppliers = { verdant: true }
  a.offerIndex = 2
  const site = destination(w, 'exchange')
  site.inv.Fe = 12
  spawn(w, { ...base, kind: 'dot' })
  const options = () => supplyOptions(w, 'exchange', 'Lime', 1).result
  const original = options()
  expect(original[0].route.startsWith('Process')).toBe(true)
  expect(original[1].route).toContain('Rolling delivery')
  b.inv.Z = 0
  expect(options()[0]).toEqual(original[1])
})

it('D41 • favors exactly one nearby advanced seam and retains every remote alternative across 100 seeds', () => {
  const types = new Set<string>()
  for (let i = 0; i < 100; i++) {
    const w = createWorld({ seed: 'favored-' + i })
    const seams = live(w).filter((e) => e.favoredSeam)
    expect(seams).toHaveLength(1)
    const seam = seams[0]
    types.add(seam.type)
    expect(renewalSeconds(seam)).toBe(seam.type === 'I' ? 5 : 24)
    expect(renewalSeconds(w.entities['d0-0-0'])).toBe(4)
    expect(
      live(w)
        .filter((e) => !e.seen)
        .map((e) => e.type),
    ).toEqual(expect.arrayContaining(['I', 'R', 'X', 'Z']))
  }
  expect(types.size).toBe(4)
})
