import { it, expect } from 'vitest'
import { command, createWorld, step, spawnStatus, population } from '../src/sim'
import { live, log, spawn, type World } from '../src/model'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { stored } from '../src/production'
import { manaFlow } from '../src/progression'
import { conversionReview } from '../src/education'
import { staffing } from '../src/inspectors'
import { esc } from '../src/ui'
import { reviewPlans } from '../src/upgradePreview'
import { prayerCandidate, faithCandidate } from '../src/faithPrompt'
import { nextOverride, validNext } from '../src/next'
import { recoveryPanel, nextPanel } from '../src/nextUI'
import { foundingTrials, worldWithoutConstruction } from './fixtures'

const reload = (w: World) => decodeSnapshot(encodeSnapshot(w)).world
function settlement() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  const home = w.entities[f.temple]
  expect(command(w, 'hold')).toBe('')
  home.inv.Fe = 2
  expect(command(w, 'birth')).toBe('')
  const worker = live(w, 'p').find((e) => e.kind === 'dot')!
  return { w, f, home, worker }
}

it('D17 and N27 · deducts Keep and all relay installments before Next and restores each claim', () => {
  const { w, home, f, worker } = settlement()
  spawn(w, { kind: 'dot', owner: 'p', home: home.id, x: 0, y: 0 })
  const work = f.work!
  f.age = 2
  f.gift = 'gates'
  work.blueprint = 'exchange'
  work.sites.exchange.open = true
  work.suppliers = { verdant: true }
  work.offerIndex = 2
  home.inv.Fe = 20
  expect(command(w, 'networkKeep', { target: home.id, good: 'Fe', count: 5 })).toBe('')
  expect(command(w, 'work', { op: 'contract', index: 0 })).toBe('')
  expect(work.jobs[0].lots).toBe(3)
  expect(work.jobs[0].crew).toContain(worker.id)
  expect(command(w, 'next', { kind: 'birth' })).toBe('')
  expect(stored(w, 'Fe')).toBe(1)
  expect(spawnStatus(w).iron).toBe(3)
  const copy = reload(w)
  expect(stored(copy, 'Fe')).toBe(1)
  expect(command(copy, 'next', { kind: 'cancel' })).toBe('')
  expect(stored(copy, 'Fe')).toBe(3)
  expect(copy.entities[home.id].inv.Fe).toBe(20)
})

it('D04 · replaces a priority without moving staged iron and rejects stale explicit overrides', () => {
  const { w, f, home, worker } = settlement()
  expect(command(w, 'hold', { actor: worker.id })).toBe('')
  step(w, 400)
  home.inv.Fe = 6
  expect(command(w, 'build', { type: 'hall', x: -75, y: 35, first: 'project' })).toBe('')
  const hall = live(w, 'p').find((e) => e.type === 'hall')!
  hall.inv.Fe = 2
  expect(command(w, 'birth')).toMatch(/Release Next/)
  const overrideNext = nextOverride(w, 'birth', {})
  expect(command(w, 'next', { kind: 'birth' })).toBe('')
  expect(command(w, 'birth', { overrideNext })).toMatch(/Review/)
  expect(command(w, 'next', { kind: 'cancel' })).toBe('')
  expect(spawnStatus(w).autoBlocked).toMatch(/construction/)
  expect(hall.inv.Fe).toBe(2)
  expect(home.inv.Fe).toBe(6)
  expect(command(w, 'next', { kind: 'project', target: hall.id })).toBe('')
  expect(command(w, 'birth', { overrideNext })).toBe('')
  expect(f.next).toBeUndefined()
  expect(home.inv.Fe).toBe(4)
  expect(population(w).dots).toBe(2)
})

it('D47 · protects the offering once, permits one birth and ascends with a separate confirmation', () => {
  const { w, f, home, worker } = settlement()
  expect(command(w, 'hold', { actor: worker.id })).toBe('')
  step(w, 400)
  foundingTrials(w)
  f.levels.rite = 1
  const b = spawn(w, { kind: 'building', owner: 'p', home: home.id, type: 'copperPlant', x: 80, y: 80 })
  b.improvements = { speed: 1 }
  home.inv = { Fe: 20, Cu: 10 }
  expect(command(w, 'next', { kind: 'ascension' })).toBe('')
  expect(stored(w, 'Fe')).toBe(0)
  expect(nextPanel(w)).toContain('birth adds 2 iron')
  expect(command(w, 'next', { kind: 'birth' })).toBe('')
  step(w)
  expect(home.inv.Fe).toBe(18)
  expect(f.next).toBeUndefined()
  home.inv.Fe = 20
  expect(command(w, 'next', { kind: 'ascension' })).toBe('')
  expect(command(w, 'ascend', { gift: 'scholar', confirm: true })).toBe('')
  expect(home.inv).toEqual({ Fe: 0, Cu: 0 })
  expect(f.gift).toBe('scholar')
  expect(f.next).toBeUndefined()
})

it('D40 · no pre-birth advance, no double debt, half prayer until exactly four mana repaid', () => {
  const opening = createWorld()
  opening.factions.p.charge = 0
  expect(command(opening, 'templeAdvance')).toMatch(/first birth/)
  const { w, f, home, worker } = settlement()
  f.charge = 0
  home.inv.Fe = 8
  expect(command(w, 'networkKeep', { target: home.id, good: 'Fe', count: 5 })).toBe('')
  expect(command(w, 'templeAdvance')).toMatch(/uncommitted/)
  expect(command(w, 'networkKeep', { target: home.id, good: 'Fe', count: 4 })).toBe('')
  expect(command(w, 'templeAdvance')).toBe('')
  expect(home.inv.Fe).toBe(4)
  expect(f.charge).toBe(8)
  expect(command(w, 'assign', { actor: worker.id, target: home.id, confirm: true })).toBe('')
  while (!worker.seated && w.tick < 500) step(w)
  expect(f.advanceDebt).toBe(3.975)
  expect(w.events.some((e) => e.text.includes('began praying'))).toBe(true)
  expect(manaFlow(w).repayment).toBe(0.5)
  const saved = reload(w)
  expect(command(saved, 'templeAdvance')).toMatch(/Repay/)
  step(saved, 158)
  expect(saved.factions.p.advanceDebt).toBe(0.025)
  step(saved)
  expect(saved.factions.p.charge).toBe(12)
  expect(saved.factions.p.advanceDebt).toBeUndefined()
  expect(manaFlow(saved).repayment).toBe(0.5)
  step(saved, 20)
  expect(manaFlow(saved).repayment).toBe(0)
  expect(saved.factions.p.charge).toBe(13)
})

it('D05, D30, N10 and D35 · dismissal persists and reviewed conversion preserves history without bonuses', () => {
  const { w, f, home, worker } = settlement()
  expect(prayerCandidate(w)).toBe(worker)
  expect(command(w, 'dismissFaithPrompt', { early: true })).toBe('')
  f.charge = 0
  expect(faithCandidate(w)).toBeUndefined()
  const order = { actor: worker.id, early: true, confirm: true, consent: conversionReview(w, worker).consent }
  worker.courses = ['hauling']
  worker.lastTrade = 'hauling'
  expect(command(w, 'faithPrompt', order)).toMatch(/Review/)
  expect(worker.courses).toEqual(['hauling'])
  expect(recoveryPanel(w)).toContain('Review prayer assignment')
  expect(command(w, 'faithPrompt', { ...order, consent: conversionReview(w, worker).consent })).toBe('')
  expect(worker.post).toBe(home.id)
  expect(worker.courses).toBeUndefined()
  expect(reload(w).entities[worker.id].history.at(-1)).toContain('Portage')
  step(w, 299)
  expect(f.charge).toBe(0)
  step(w, 100)
  expect(f.charge).toBeGreaterThan(0)
  expect(w.events.some((e) => e.text.includes('began praying'))).toBe(true)
})

it('N10 · conversion consent belongs to one post, profession and seat', () => {
  const { w, worker, home } = settlement()
  const base = { owner: 'p', home: home.id, x: 100, y: 10 }
  spawn(w, { ...base, kind: 'dot' })
  const hall = spawn(w, { ...base, kind: 'building', type: 'hall' })
  const second = spawn(w, { ...base, kind: 'building', type: 'hall', y: 110 })
  const consent = conversionReview(w, worker, hall, 1).consent
  const p = { target: hall.id, actor: worker.id, confirm: true, seat: 1, consent }
  expect(staffing(w, hall, worker.id, 1)).toContain(esc(JSON.stringify(consent)))
  expect(command(w, 'assign', { ...p, target: second.id })).toMatch(/Review/)
  expect(command(w, 'assign', { ...p, seat: 0 })).toMatch(/Review/)
  expect(command(w, 'assign', { ...p, consent: conversionReview(w, worker).consent })).toMatch(/Review/)
  expect(worker.dotType).toBe('worker')
  worker.x += 1
  expect(command(w, 'assign', p)).toBe('')
  expect(worker).toMatchObject({ dotType: 'scientist', seat: 1, post: hall.id })
})

it('N10 · changing an implicit seat in a paused plan requires a new review', () => {
  const { w, home, worker } = settlement()
  const base = { owner: 'p', home: home.id, x: 100, y: 10 }
  const first = spawn(w, { ...base, kind: 'dot' })
  spawn(w, { ...base, kind: 'dot' })
  const hall = spawn(w, { ...base, kind: 'building', type: 'hall' })
  const orders = [first, worker].map((dot) => ({
    type: 'assign',
    p: { target: hall.id, actor: dot.id, confirm: true, consent: conversionReview(w, dot, hall).consent },
  }))
  const { issues, preview } = reviewPlans(w, orders)
  expect(issues[0]).toBe('')
  expect(issues[1]).toMatch(/Review/)
  expect(preview.entities[worker.id].dotType).toBe('worker')
  expect(first.dotType).toBe('worker')
  for (const [i, order] of orders.entries()) expect(command(w, order.type, order.p)).toBe(issues[i])
  expect(command(w, 'assign', { ...orders[1].p, consent: conversionReview(w, worker, hall).consent })).toBe('')
  expect(worker.seat).toBe(1)
})

it('N38 and N47 · Rekindle and renewal recover a stranded start, invalid targets fail validation', () => {
  const w = createWorld()
  const f = w.factions.p
  f.charge = 0
  const ore = w.entities['d0-0-0']
  ore.surveyed = true
  ore.stock = 0
  expect(recoveryPanel(w)).toContain('renews one ore')
  expect(command(w, 'rekindle')).toBe('')
  for (let i = 0; i < 600 && population(w).dots === 0; i++) step(w, 5)
  expect(population(w).dots).toBe(1)
  f.next = { kind: 'project', target: 'nonexistent' }
  expect(validNext(w)).toBe(false)
  expect(() => reload(w)).toThrow()
})

it('D40 · a booked pickup and a Temple advance cannot spend the same iron', () => {
  const { w, f, home, worker } = settlement()
  f.charge = 0
  home.inv.Fe = 6
  expect(command(w, 'build', { type: 'house', x: -75, y: 35 })).toBe('')
  const site = live(w, 'p').find((b) => b.type === 'house')!
  worker.task = { kind: 'assist', good: 'Fe', source: home.id, target: site.id, quantity: 4 }
  expect(command(w, 'templeAdvance')).toMatch(/uncommitted/)
  expect(home.inv.Fe).toBe(6)
  home.inv.Fe = 8
  expect(command(w, 'templeAdvance')).toBe('')
  expect(home.inv.Fe).toBe(4)
})

it('N39 · pausing gate upkeep retains the gate and exposes the change in travel', () => {
  const { w, f, home, worker } = settlement()
  f.gates = [{ entrance: { x: 300, y: 0 }, exit: { x: 20, y: 0 }, enabled: true, active: true }]
  worker.x = 300
  worker.y = 0
  worker.task = { kind: 'unload', target: home.id, good: 'O', quantity: 1 }
  worker.inv.O = 1
  expect(manaFlow(w).net).toBe(-1)
  expect(recoveryPanel(w)).toContain('Delays ' + worker.name)
  expect(command(w, 'toggleGate', { index: 0 })).toBe('')
  expect(manaFlow(w).net).toBe(0)
  expect(f.gates).toHaveLength(1)
  expect(f.gates[0].active).toBe(false)
})

it('D02 · replacing the sole worker never takes an in-flight construction load', () => {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  const god = w.entities[f.god]
  const home = w.entities[f.temple]
  const worker = spawn(w, { kind: 'dot', owner: 'p', home: home.id, x: 0, y: 0 })
  expect(command(w, 'build', { type: 'house', x: -75, y: 35 })).toBe('')
  const house = live(w, 'p').find((b) => b.type === 'house')!
  god.inv.Fe = 2
  expect(command(w, 'assist', { actor: god.id, target: house.id })).toBe('')
  expect(command(w, 'assign', { actor: worker.id, target: home.id, confirm: true })).toBe('')
  expect(command(w, 'next', { kind: 'birth' })).toBe('')
  expect(spawnStatus(w).autoCargo).toBe(0)
  step(w)
  expect(god.inv.Fe).toBe(2)
  expect(god.task?.target).toBe(house.id)
  expect(population(w).dots).toBe(1)
  expect(f.next?.kind).toBe('birth')
  home.inv.Fe = 2
  step(w)
  expect(population(w).dots).toBe(2)
  expect(god.inv.Fe).toBe(2)
  expect(home.inv.Fe).toBe(0)
  expect(f.next?.kind).toBe('birth')
  step(w, 100)
  expect(house.inv.Fe).toBe(2)
})

it('D40 · a project earmark and a booked pickup at another store count once', () => {
  const { w, f, home, worker } = settlement()
  f.charge = 0
  home.inv.Fe = 4
  const store = spawn(w, { kind: 'building', owner: 'p', type: 'storehouse', x: 100, y: 0 })
  store.inv.Fe = 4
  expect(command(w, 'build', { type: 'house', x: -75, y: 35, first: 'project' })).toBe('')
  const house = live(w, 'p').find((e) => e.type === 'house')!
  worker.task = { kind: 'assist', source: store.id, target: house.id, good: 'Fe', quantity: 4 }
  expect(command(w, 'templeAdvance')).toBe('')
  expect(home.inv.Fe).toBe(0)
  expect(store.inv.Fe).toBe(4)
  expect(stored(w, 'Fe')).toBe(0)
  expect(stored(w, 'Fe', false, house.id)).toBe(4)
})

it('N47 · distinguishes short housing, material and unpaid relief exits', () => {
  const { w, f, home } = settlement()
  for (let i = 1; i < 6; i++) spawn(w, { kind: 'dot', owner: 'p', home: home.id, x: i, y: 0 })
  expect(recoveryPanel(w)).toContain('Add beds')
  expect(command(w, 'build', { type: 'house', x: -75, y: 35 })).toBe('')
  expect(recoveryPanel(w)).toContain('Check materials · House')
  f.charge = 0
  home.inv.Fe = 4
  expect(command(w, 'templeAdvance')).toBe('')
  const help = recoveryPanel(reload(w))
  expect(help).toContain('Temple debt')
  expect(help).toContain('Fork a checkpoint')
  expect(help).not.toContain('Advance · 4 iron')
})

it('D05 · prayer notices survive a same-tick reload without changing future worker IDs', () => {
  const { w, f, home, worker } = settlement()
  expect(command(w, 'assign', { actor: worker.id, target: home.id, confirm: true })).toBe('')
  const muted = reload(w)
  delete muted.factions.p.prayerWatch
  step(w, 400)
  step(muted, 400)
  expect(w.events.some((event) => event.kind === 'prayer')).toBe(true)
  expect(muted.events.some((event) => event.kind === 'prayer')).toBe(false)
  log(w, 'Prayer update', f.god, 'prayer')
  const copy = reload(w)
  log(copy, 'Another prayer update', f.god, 'prayer')
  const restored = reload(copy)
  expect(new Set(restored.events.map((event) => event.id)).size).toBe(restored.events.length)
  expect(restored.serial).toBe(muted.serial)
  const newborn = (world: World) => spawn(world, { kind: 'dot', owner: 'p', home: home.id, x: 0, y: 0 })
  expect(newborn(restored).id).toBe(newborn(muted).id)
})
