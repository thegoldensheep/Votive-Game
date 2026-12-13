import { expect, it } from 'vitest'
import { milestones, recordTrialDelivery } from '../src/ascension'
import { destination, districts, offers, readyCrew } from '../src/campaign'
import { science } from '../src/curriculum'
import { spawn, type World } from '../src/model'
import { routeStock } from '../src/network'
import { networkPanel, editNetwork } from '../src/networkUI'
import { smeltingRate, stored, tickProduction } from '../src/production'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { supplierBlocker, suppliers, type Supplier } from '../src/trade'
import { previewUpgrades } from '../src/upgradePreview'
import { workPanel } from '../src/workUI'
import { foundingTrials, worldWithoutConstruction } from './fixtures'

const reload = (w: World) => decodeSnapshot(encodeSnapshot(w)).world
const send = (w: World, op: string, args = {}) => command(w, 'work', { op, ...args })

function board(exchange = false) {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  command(w, 'hold')
  const a = f.work!
  a.blueprint = 'exchange'
  a.expires = 3600
  if (exchange) {
    f.age = 2
    f.gift = 'gates'
    a.sites.exchange.open = true
  }
  const site = destination(w, 'exchange')
  const base = { x: site.x, y: site.y, owner: 'p', home: f.temple }
  spawn(w, { ...base, kind: 'dot' })
  return { w, f, a, site, base, home: w.entities[f.temple] }
}

it('01 · ten paused recalls preserve both offers, the market clock, inventory and crew', () => {
  const { w, home } = board()
  home.inv.Fe = 6
  const initial = offers(w)
  const orders = Array.from({ length: 10 }, () => [
    { type: 'work', p: { op: 'contract', index: 0, ticket: 0, quote: initial[0].quote } },
    { type: 'work', p: { op: 'cancel', site: 'exchange' } },
  ]).flat()
  const preview = previewUpgrades(w, orders)
  for (const order of orders) expect(command(w, order.type, order.p)).toBe('')
  for (const world of [w, preview, reload(w)]) {
    expect(offers(world)).toEqual(initial)
    expect(world.factions.p.work).toMatchObject({ offerIndex: 0, expires: 3600, jobs: [] })
    expect(readyCrew(world)).toHaveLength(1)
    expect(stored(world, 'Fe')).toBe(6)
  }
})

it('01 · reaccepting keeps the deadline, fulfillment rotates once and stale orders fail', () => {
  const { w, a, site } = board()
  expect(send(w, 'contract', { index: 0 })).toBe('')
  step(w, 100)
  expect(send(w, 'cancel', { site: 'exchange' })).toBe('')
  expect(offers(reload(w))[0].deadline).toBe(2400)
  expect(send(w, 'contract', { index: 0 })).toBe('')
  expect(a.jobs[0].deadline).toBe(2400)
  site.inv.Fe = 6
  step(w)
  expect(a).toMatchObject({ offerIndex: 1, expires: w.tick + 3600, completed: 1 })
  expect(a.exchangeContracts).toBeUndefined()
  expect(send(w, 'contract', { index: 0, ticket: 0 })).toBeTruthy()
  expect(send(w, 'contract', { index: 0, quote: 'exchange/Founding charter' })).toBeTruthy()
  a.expires = w.tick + 1
  expect(send(w, 'contract', { index: 0, ticket: 1 })).toBe('')
  step(w)
  expect(a.offerIndex).toBe(2)
  site.inv.Cu = 4
  step(w)
  expect(a.completed).toBe(2)
  expect(a.offerIndex).toBe(2)
})

it('02 · only fulfilled Exchange contracts and paid supplier deliveries unlock the crystal board', () => {
  const { w, a, site } = board(true)
  a.completed = 8 // Earlier salvage and survey credit is not supplier reputation.
  expect(send(w, 'supplier', { supplier: 'ember' })).toMatch(/3 Exchange/)
  expect(workPanel(w, false)).toContain('Secure Ember')
  expect(send(w, 'contract', { index: 1 })).toBe('')
  expect(send(w, 'cancel', { site: 'exchange' })).toBe('')
  expect(a.exchangeContracts).toBeUndefined()
  for (let i = 0; i < 6; i++) {
    const choices = offers(w)
    expect(choices.every((c) => c.reward.Ice)).toBe(true)
    const index = choices.findIndex((c) => c.name === 'Bridge repairs')
    site.inv = { ...choices[index].cost }
    expect(send(w, 'contract', { index })).toBe('')
    step(w)
    expect(a.exchangeContracts).toBe(i + 1)
    expect(!supplierBlocker(a, 'ember')).toBe(i >= 2)
    expect(!supplierBlocker(a, 'verdant')).toBe(i >= 5)
  }
  function sign(key: Supplier) {
    expect(send(w, 'supplier', { supplier: key })).toBe('')
    expect(a.jobs[0].cost).toEqual(suppliers[key].cost)
    expect(reload(w).factions.p.work!.jobs[0].supplier).toBe(key)
    expect(a.suppliers?.[key]).toBeUndefined()
    site.inv = { ...suppliers[key].cost }
    step(w)
    expect(a.suppliers?.[key]).toBe(true)
    expect(Object.values(site.inv).every((n) => !n)).toBe(true)
    expect(send(w, 'supplier', { supplier: key })).toBeTruthy()
  }
  sign('ember')
  sign('verdant')
  expect(send(w, 'supplier', { supplier: 'astral' })).toMatch(/Reliquary/)
  a.sites.reliquary.open = true
  sign('astral')
  const copy = reload(w)
  const rewards = new Set<string>()
  for (let index = 0; index < 7; index++) {
    copy.factions.p.work!.offerIndex = index
    for (const offer of offers(copy)) rewards.add(Object.keys(offer.reward)[0])
  }
  expect(rewards).toEqual(new Set(['Orange', 'Purple', 'Lime', 'Ice']))
})

it('protects every unpaid relay lot from births and outbound routes until recall', () => {
  const { w, home, a, site } = board(true)
  a.suppliers = { verdant: true }
  a.offerIndex = 2
  home.inv.Fe = 12
  expect(send(w, 'contract', { index: 0 })).toBe('')
  expect(a.jobs[0].lots).toBe(3)
  expect(stored(w, 'Fe')).toBe(0)
  expect(command(w, 'birth')).toMatch(/iron/)

  // Compare just-in-time supply with a fully staged delivery at the same deadline.
  for (const amount of [4, 12]) {
    home.inv.Fe = 12 - amount
    site.inv.Fe = amount
    const copy = reload(w)
    const target = copy.entities[site.id]
    expect(routeStock(copy, target, 'Fe')).toBe(0)
    step(copy, 300)
    expect(copy.factions.p.work!.jobs[0].lots).toBe(2)
    expect(target.inv.Fe).toBe(amount - 4)
    expect(stored(copy, 'Fe')).toBe(0)
    expect(routeStock(copy, target, 'Fe')).toBe(0)
    expect(send(copy, 'cancel', { site: 'exchange' })).toBe('')
    expect(stored(copy, 'Fe') + routeStock(copy, target, 'Fe')).toBe(8)
  }
})

it('pays one Living Conduit’s Lime for a new relay and honors an earlier accepted reward', () => {
  const { w, a, site } = board(true)
  a.suppliers = { verdant: true }
  a.offerIndex = 2
  site.inv.Fe = 12
  expect(send(w, 'contract', { index: 0 })).toBe('')
  const legacy = structuredClone(w)
  legacy.revision = 8
  const accepted = legacy.factions.p.work!.jobs[0]
  accepted.reward = { Lime: 3 }
  delete accepted.ticket
  for (const [copy, reward] of [[reload(w), districts.exchange.recipe.Lime], [reload(legacy), 3]] as const) {
    step(copy, 899)
    expect(stored(copy, 'Lime')).toBe(0)
    step(copy)
    expect(stored(copy, 'Lime')).toBe(reward)
    expect(copy.factions.p.work!.completed).toBe(1)
  }
})

it('03 · two separate long routes must record three receipts each in a rolling two minutes', () => {
  const { w, f, home, base } = board()
  const dest = (x: number) => spawn(w, { ...base, kind: 'building', type: 'storehouse', x, y: 0 })
  const short = dest(119)
  const left = dest(-120)
  const right = dest(120)
  const deliver = (world: World, id: string) => recordTrialDelivery(world, world.entities[f.temple], world.entities[id])
  for (let i = 0; i < 3; i++) {
    deliver(w, short.id)
    deliver(w, left.id)
  }
  expect(milestones(w).choices[3].name).toContain('3/3 and 0/3')
  expect(networkPanel(w)).toContain('119 units · needs 120 units for Ascension')
  editNetwork(w, { field: 'target', value: left.id })
  expect(networkPanel(w)).toContain('120 units · Ascension · 3/3 deliveries in 120s')
  w.tick = 2401
  const copy = reload(w)
  for (let i = 0; i < 3; i++) deliver(copy, right.id)
  expect(milestones(copy).choices[3].done).toBe(false)
  for (let i = 0; i < 3; i++) deliver(copy, left.id)
  copy.tick += 2500
  expect(milestones(reload(copy)).choices[3].done).toBe(true)
  expect(w.entities[home.id].inv).toEqual({})
})

it('04 · ordinary smelting recoups a 729-point delay on a sustained metal run, never boosting conversions', () => {
  function finish(mastery: boolean) {
    const { w, f, base } = board()
    if (mastery) f.levels.mastery = 1
    const plant = (type: string) => spawn(w, { ...base, kind: 'building', type })
    const iron = plant('ironPlant'), copper = plant('copperPlant')
    expect(smeltingRate(w, plant('limePlant'))).toBe(1)
    expect(smeltingRate(w, { ...iron, order: { count: 1, good: 'Cu' } })).toBe(1)
    let pairs = 0
    while (pairs < 200 && w.tick < 40_000) {
      w.tick++
      iron.inv.O = copper.inv.C = 4
      tickProduction(w, [iron, copper])
      if (iron.inv.Fe && copper.inv.Cu) {
        iron.inv.Fe = copper.inv.Cu = 0
        pairs++
      }
    }
    expect(pairs).toBe(200)
    return w.tick / 20
  }
  const without = finish(false)
  const withMastery = finish(true)
  expect(without / withMastery).toBe(1.25)
  expect(withMastery + science.mastery.costs[0] / 3).toBeLessThan(without)
})

it('04 · idle research leaves optional Mastery for the player once three trials are complete', () => {
  const { w, f, base } = board()
  const hall = foundingTrials(w)
  spawn(w, { ...base, kind: 'building', type: 'copperPlant', improvements: { speed: 1 } })
  spawn(w, { ...base, kind: 'dot', dotType: 'scientist', level: 2, post: hall.id, seat: 0, seated: true })
  for (const [id, def] of Object.entries(science)) f.levels[id] = def.costs.length
  delete f.levels.mastery
  expect(milestones(w).completed).toBe(3)
  step(w, 400)
  expect(hall.project).not.toBe('mastery')
  expect(command(w, 'research', { target: hall.id, id: 'mastery' })).toBe('')
})

it('preserves earned Mastery credit and active legacy contracts with their original prices', () => {
  const { w, f } = board()
  f.levels.mastery = 1
  expect(milestones(w).choices[3].done).toBe(false)
  w.revision = 8
  expect(milestones(reload(w)).choices[3].done).toBe(true)
  const old = board(true)
  old.w.revision = 8
  expect(send(old.w, 'contract', { index: 1 })).toBe('')
  delete old.a.jobs[0].ticket
  old.a.jobs[0].cost = { Fe: 13, Cu: 4 }
  const migrated = reload(old.w).factions.p.work!
  expect(migrated.suppliers).toEqual({ ember: true, verdant: true, astral: true })
  expect(migrated.jobs[0]).toMatchObject({ cost: { Fe: 13, Cu: 4 }, deadline: 3600 })
})

it.each([false, true])('10 · no profitable short metal round trips with Analyst = %s', (analyst) => {
  const { w, a, f, base } = board()
  const hall = spawn(w, { ...base, kind: 'building', type: 'hall' })
  if (analyst) spawn(w, { ...base, kind: 'dot', dotType: 'scientist', post: hall.id, seated: true, career: 'analyst' })
  const [buy, sell] = offers(w)
  for (let purchases = 1; purchases <= 8; purchases++) {
    for (let sales = 1; sales <= 8; sales++) {
      for (const copperCost of [buy.cost.Fe!, 4]) { // two copper via trade or best plant
        const iron = sales * sell.reward.Fe! - purchases * copperCost
        const copper = purchases * buy.reward.Cu! - sales * sell.cost.Cu!
        expect(iron < 0 || copper < 0 || iron + copper === 0).toBe(true)
      }
    }
  }
  f.age = 2
  f.gift = 'gates'
  a.sites.exchange.open = true
  expect(offers(w)[0].serviceSeconds).toBe(analyst ? 36 : 45)
  expect(send(w, 'contract', { index: 0 })).toBe('')
  expect(a.jobs[0].duration).toBe((analyst ? 36 : 45) * 20)
})
