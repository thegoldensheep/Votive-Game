import { contractForecast } from '../src/contractForecast'
import { activity } from '../src/economicHistory'
import { waitWarning, sourcing } from '../src/tradePanel'
import { prospect } from '../src/regions'
import { products } from '../src/data'
import { restockMerchant } from './merchant'
import { expect, it } from 'vitest'
import { milestones, recordTrialDelivery } from '../src/ascension'
import { destination, districts, offers, readyCrew } from '../src/campaign'
import { science } from '../src/curriculum'
import { spawn, type Cost, type Raw, type World } from '../src/model'
import { routeStock } from '../src/network'
import { networkPanel, editNetwork } from '../src/networkUI'
import { smeltingRate, stored, tickProduction } from '../src/production'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { contracts, nextImports, principal, rotateBoard, supplierBlocker, suppliers, type Supplier } from '../src/trade'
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
    if (reward === districts.exchange.recipe.Lime) {
      expect(stored(copy, 'Lime')).toBe(0)
      expect(copy.factions.p.work!.imports?.[0]).toMatchObject({ remaining: reward, loaded: 0 })
      step(copy, 500)
    }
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

it('D14 D22 N21 N43 · board preference is frozen through recall, rotation and a supplier change', () => {
  const { w, a, site } = board(true)
  a.suppliers = { ember: true, verdant: true }
  expect(principal({ Purple: 2, Cu: 2 })).toBe('Cu')
  site.inv = { Cu: 8, Ice: 2 }
  expect(send(w, 'contract', { index: 0 })).toBe('')
  step(w, 1)
  expect(a.boardExport).toBe('Cu')
  step(w, 240) // The worker must bring the Orange home before taking another order.
  a.offerIndex = 4 // Night passage and Winter stores
  const [varied, repeated] = offers(w)
  expect(varied.bonus).toBe(400)
  expect(repeated.bonus).toBe(0)
  expect(varied.vowDeadline - w.tick).toBe((varied.seconds + 20) * 12)
  expect(send(w, 'contract', { index: 0 })).toBe('')
  expect(send(w, 'contract', { index: 1 })).toMatch(/active contract/)
  const before = structuredClone(a.jobs[0])
  expect(send(w, 'cancel', { site: 'exchange' })).toBe('')
  step(w, 50)
  expect(offers(w)[0]).toEqual(varied)
  expect(send(w, 'contract', { index: 0 })).toBe('')
  expect(a.jobs[0].deadline).toBe(before.deadline)
  a.suppliers.astral = true
  a.expires = w.tick + 1
  step(w)
  expect(reload(w).factions.p.work!.jobs[0]).toMatchObject({
    ticket: before.ticket, deadline: before.deadline, cost: before.cost, reward: before.reward,
  })
})

it('D34 D37 · two stars store one favor, bound to a live ordinary quote', () => {
  const { w, a, site } = board()
  for (let i = 0; i < 2; i++) {
    site.inv = { ...offers(w)[0].cost }
    expect(send(w, 'contract', { index: 0, vow: true })).toBe('')
    expect(send(w, 'favor', { ticket: a.offerIndex, index: 0, deadline: a.jobs[0].deadline })).toBeTruthy()
    step(w)
  }
  expect(a).toMatchObject({ vows: 2, favor: true })
  expect(send(w, 'contract', { index: 0 })).toBe('')
  const args = { ticket: a.offerIndex, index: 0, deadline: a.jobs[0].deadline! }
  expect(send(w, 'favor', { ...args, index: 1 })).toBeTruthy()
  expect(send(w, 'favor', { ...args, deadline: args.deadline + 1 })).toBeTruthy()
  // No supplies reach the site before the last eligible tick.
  const d = w.entities[a.jobs[0].crew[0]]
  w.entities[w.factions.p.temple].inv = {}
  step(w, args.deadline - w.tick)
  expect(send(w, 'favor', args)).toBe('')
  expect(a.favor).toBeUndefined()
  const copy = reload(w)
  const active = copy.factions.p.work!
  expect(active.jobs[0].deadline).toBe(args.deadline + 400)
  expect(send(copy, 'favor', args)).toBeTruthy()
  step(copy, 401)
  expect(active.jobs).toHaveLength(0)
  expect(active.history.filter(h => h.text.includes('Contract expired'))).toHaveLength(1)
  expect(active.history.filter(h => h.text.includes('extended by 20s'))).toHaveLength(1)
  expect(d.mission).toBe('exchange')
  site.inv = { ...a.jobs[0].cost }
  step(w)
  expect(a.history[0].text + a.history[1].text).toContain('Temple favor saved Founding charter')
})

it('N15 N25 N30 · relay quote follows actual payments and the physical return, including a full store', () => {
  const { w, a, site, home } = board(true)
  a.suppliers = { verdant: true }
  a.offerIndex = 2
  const quote = offers(w)[0]
  site.inv.Fe = 11
  expect(contractForecast(w, quote).finish).toBeUndefined()
  site.inv.Fe = 12
  const plan = contractForecast(w, quote)
  expect(plan.finish).toBe(900)
  expect(plan.receipt).toBeGreaterThan(900)
  expect(send(w, 'contract', { index: 0 })).toBe('')
  step(w, 600)
  const partial = reload(w)
  const middle = partial.factions.p.work!
  expect(middle.jobs[0].lots).toBe(1)
  expect(workPanel(partial, false)).toContain('already spent 8 Iron ingot')
  expect(send(partial, 'cancel', { site: 'exchange' })).toBe('')
  expect(destination(partial, 'exchange').inv.Fe).toBe(4)
  expect(middle.imports).toBeUndefined()
  step(w, 300)
  const stocked = reload(w)
  step(stocked, plan.receipt! - stocked.tick - 1)
  expect(stored(stocked, 'Lime')).toBe(0)
  step(stocked)
  expect(stored(stocked, 'Lime')).toBe(4)
  home.inv.Fe = 40
  step(w, 240)
  expect(a.imports?.[0]).toMatchObject({ loaded: 4, remaining: 0 })
  expect(stored(w, 'Lime')).toBe(0)
  const copy = reload(w)
  const trip = copy.factions.p.work!.imports![0]
  expect(copy.entities[trip.carrier].inv.Lime).toBe(4)
  copy.entities[home.id].inv.Fe = 36
  step(copy, 240)
  expect(stored(copy, 'Lime')).toBe(4)
  expect(copy.factions.p.work!.imports).toBeUndefined()
  expect(copy.entities[trip.carrier].mission).toBeUndefined()
  const invalid = structuredClone(w)
  invalid.factions.p.work!.imports![0].loaded = 3
  expect(() => reload(invalid)).toThrow()
})

it('N11 · waiting compares the departure margin to the actual end of the tide', () => {
  const { w, a, site } = board(true)
  site.inv = { Fe: 14, Cu: 4 }
  expect(send(w, 'contract', { index: 1 })).toBe('')
  a.tide = { start: 3000, end: 4200, kind: 'Resonance', site: 'exchange' }
  expect(waitWarning(w, a)).toContain('Bridge repairs')
  a.tide.start = 300
  a.tide.end = 1500
  expect(waitWarning(w, a)).toContain('no known deadline lost')
})

it('D21 N22 · survey and supplier paths remain visible when no suitable quote is on the board', () => {
  const { w, a } = board(true)
  for (const b of Object.values(w.entities)) if (b.type === 'X') b.seen = false
  const hint = sourcing(w, 'reliquary', { Purple: 4 })
  expect(hint).toContain('Explore for Purple shards')
  expect(hint).toContain('Secure Ember and Verdant')
  a.suppliers = { ember: true, verdant: true, astral: true }
  expect(nextImports(w, 'Purple')!.tick).toBeGreaterThan(w.tick)
  expect(sourcing(w, 'reliquary', { Purple: 4 })).toContain('Temple glass in')
})

it('N03 · every seed has independent local extraction and noncircular supplier access', () => {
  for (let i = 0; i < 100; i++) {
    const w = worldWithoutConstruction('trade-' + i)
    const a = w.factions.p.work!
    a.blueprint = 'exchange'
    a.sites.exchange.open = true
    const local = new Set(['copper'])
    for (const [raw, material] of Object.entries(products)) {
      expect(prospect(w, raw as Raw)?.stock).toBeGreaterThan(0)
      if (material === 'Fe' || material === 'Cu') continue
      const technology = material.toLowerCase()
      if (science[technology].requires?.every(k => local.has(k))) local.add(technology)
    }
    expect(local.size).toBe(5)
    const merchant = new Set(['Fe', 'Cu'])
    const canBuy = (cost: Cost) => Object.keys(cost).every(g => merchant.has(g))
    const bridge = nextImports(w, 'Ice')?.offer
    expect(bridge?.name).toBe('Bridge repairs')
    const first = offers(w).find(c => c.reward.Ice && canBuy(c.cost))
    expect(first?.name).toBe('Bridge repairs')
    merchant.add('Ice')
    a.sites.reliquary.open = canBuy(districts.reliquary.cost)
    for (const key of ['ember', 'verdant', 'astral'] as const) {
      a.exchangeContracts = Math.max(a.exchangeContracts ?? 0, suppliers[key].contracts)
      expect(supplierBlocker(a, key)).toBe('')
      expect(canBuy(suppliers[key].cost)).toBe(true)
      ;(a.suppliers ??= {})[key] = true
      const item = suppliers[key].good
      expect(contracts.some(c => c.supplier === key && c.reward[item] && canBuy(c.cost))).toBe(true)
      merchant.add(item)
    }
    expect(merchant.size).toBe(6)
  }
})

it('N05 · all rotations preserve a positive resource bound before or after a favor', () => {
  // Positive weights are a proof against reciprocal sequences of ANY length.
  // Charge every installment and include the full uncollected return.
  const value = (bill: Cost) => Object.entries(bill).reduce((n, [g, units]) => n + (g === 'Cu' ? 2 : 1) * units, 0)
  for (const suppliers of [{}, { ember: true }, { verdant: true }, { ember: true, verdant: true, astral: true }]) {
    const { w, a } = board(true)
    a.suppliers = suppliers
    for (let i = 0; i < contracts.length; i++) {
      a.lastExport = i % 2 ? 'Cu' : 'Fe'
      rotateBoard(a, i)
      for (const c of offers(w)) {
        expect(value(c.reward)).toBeLessThanOrEqual(value(c.cost) * (c.service === 'relay' ? 3 : 1))
        expect(c.reward).toEqual(contracts.find(q => q.name === c.name)!.reward)
      }
    }
  }
})

it('D21 · post-sync merchant resupply counts deliveries already staged and waits for a real return', () => {
  const { w, a, site, home } = board(true)
  a.suppliers = { verdant: true }
  a.offerIndex = 2
  home.inv.Fe = 12
  site.inv.Lime = 1
  expect(restockMerchant(w, { Lime: 1 })).toBe(0)
  expect(restockMerchant(w, { Lime: 5 })).toBe(1)
  expect(stored(w, 'Lime')).toBe(4)
})

it('N05 · two charters across a reload and Copper tools return exactly eight iron', () => {
  const { w, site } = board()
  site.inv.Fe = 12
  for (let i = 0; i < 2; i++) {
    const index = offers(w).findIndex(c => c.name === 'Founding charter')
    expect(send(w, 'contract', { index })).toBe('')
    step(w)
  }
  const copy = reload(w)
  expect(stored(copy, 'Cu')).toBe(4)
  const index = offers(copy).findIndex(c => c.name === 'Copper tools')
  expect(send(copy, 'contract', { index })).toBe('')
  step(copy, 500)
  expect(stored(copy, 'Cu')).toBe(0)
  expect(stored(copy, 'Fe')).toBe(8)
  expect(copy.factions.p.work!.completed).toBe(3)
})

it('N25 · Temple glass requires repeat trips and survives a save between loads', () => {
  const { w, a, site } = board(true)
  a.suppliers = { ember: true, verdant: true, astral: true }
  a.offerIndex = 6
  const c = offers(w)[0]
  expect(c.name).toBe('Temple glass')
  site.inv = { ...c.cost }
  const estimate = contractForecast(w, c)
  expect(send(w, 'contract', { index: 0 })).toBe('')
  step(w, 2)
  expect(a.imports![0]).toMatchObject({ remaining: 1, loaded: 4 })
  expect(activity(w, site, 'Purple').departed).toBe(4)
  const copy = reload(w)
  step(copy, estimate.receipt! - 3)
  expect(stored(copy, 'Purple')).toBe(4)
  step(copy)
  expect(stored(copy, 'Purple')).toBe(5)
  expect(activity(copy, site, 'Purple').departed).toBe(5)
  expect(copy.factions.p.work!.imports).toBeUndefined()
})

it('N25 · current saves cannot drop contract terms or skip relay service to obtain a direct payout', () => {
  const { w, a, site } = board(true)
  a.suppliers = { verdant: true }
  a.offerIndex = 2
  site.inv.Fe = 12
  expect(send(w, 'contract', { index: 0 })).toBe('')
  const job = a.jobs[0]
  delete job.terms
  job.duration = 0
  expect(() => reload(w)).toThrow(/Great Work/)
  job.duration = 300
  expect(() => reload(w)).toThrow(/Great Work/)
  job.legacyContract = true
  expect(() => reload(w)).toThrow(/Great Work/)
  delete job.legacyContract
  rotateBoard(a, w.tick)
  expect(() => reload(w)).toThrow(/Great Work/)
})

it('N15 · validate each active installment and preserve a migrated partial relay through a second load', () => {
  const { w, a, site } = board(true)
  a.suppliers = { verdant: true }
  a.offerIndex = 2
  site.inv.Fe = 12
  expect(send(w, 'contract', { index: 0 })).toBe('')
  step(w, 405)
  const job = a.jobs[0]
  expect(job).toMatchObject({ progress: 105, lots: 2, duration: 300 })
  for (const progress of [-1, 0.1, 300, 301]) {
    job.progress = progress
    expect(() => reload(w)).toThrow(/Great Work/)
  }
  job.progress = 105
  job.duration = 240
  expect(() => reload(w)).toThrow(/Great Work/)
  job.duration = 300
  const restored = reload(w)
  w.revision = 12
  delete a.accepted
  delete job.terms
  const classic = reload(reload(w))
  expect(classic.factions.p.work!.jobs[0]).toMatchObject({ legacyContract: true, progress: 105, lots: 2 })
  step(classic, 495)
  step(restored, 495)
  expect(stored(classic, 'Lime')).toBe(4)
  expect(classic.factions.p.work!.imports).toBeUndefined()
  expect(stored(restored, 'Lime')).toBe(0)
  expect(restored.factions.p.work!.imports?.[0]?.remaining).toBe(4)
})
