import { expect, it } from 'vitest'
import { activity } from '../src/economicHistory'
import { buildings } from '../src/data'
import { maxEnergy } from '../src/energy'
import { spawn, type Cost, type Entity } from '../src/model'
import { casterNeeds, casterStock, pouchCapacity, rankedCandidates, reserveFor, supplyIssue, wingReadyIssue } from '../src/outpost'
import { command, step } from '../src/sim'
import { casterPanel } from '../src/outpostPanels'
import { crystalBudget } from '../src/progression'
import { previewUpgrades } from '../src/upgradePreview'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  f.age = 2
  f.gift = 'scholar'
  f.levels = { station: 1, military: 1, revelation: 1, outpost: 1, bolt: 1, mend: 1 }
  command(w, 'hold')
  const home = w.entities[f.temple]
  const base = { x: 180, y: 0, home: f.temple, owner: f.id }
  const build = (type: string, x: number, inv: Cost = {}) => spawn(w, {
    ...base, kind: 'building', type, x, name: buildings[type].name, r: buildings[type].r, inv,
  })
  const station = build('station', 180)
  station.improvements = { outpost: 1 }
  const faith = (extra: Partial<Entity> = {}) => spawn(w, {
    ...base, kind: 'dot', dotType: 'faith', level: 2, fieldSpells: ['violetBolt'], ...extra,
  })
  const caster = (seat = 8) => faith({ post: station.id, seat, seated: true, fieldSpells: ['violetBolt', 'ray'] })
  return { w, f, home, station, build, faith, caster }
}

it('stages and collects only learned colors, even with a spell on cooldown', () => {
  const { w, home, caster } = setup()
  const a = caster(), b = caster(9)
  a.fieldSpells = []
  b.fieldSpells = []
  home.inv = { Lime: 8, Purple: 8 }
  expect(casterNeeds(w)).toEqual([])
  expect(supplyIssue(w, a)).toBe('')
  step(w, 180)
  expect(home.inv).toEqual({ Lime: 8, Purple: 8 })
  a.fieldSpells.push('violetBolt')
  a.fieldCooldowns = { violetBolt: w.tick + 120 }
  step(w, 90)
  expect(a.pouch).toEqual({ Purple: 5 })
  expect(home.inv.Lime).toBe(8)
  expect(supplyIssue(w, a)).toBe('')
  b.fieldSpells.push('ray')
  step(w, 180)
  expect(b.pouch).toEqual({ Lime: 5 })
  expect(home.inv).toEqual({ Purple: 3, Lime: 3 })
})

it('preloads on request, cancels before pickup, and returns surplus physically without earning AP', () => {
  const { w, home, caster } = setup()
  const d = caster()
  d.fieldSpells = []
  const mode = (mode: string, good = 'Lime') => command(w, 'pouchMode', { actor: d.id, good, mode })
  expect(mode('bad')).toBeTruthy()
  expect(mode('preload', 'Orange')).toBeTruthy()
  expect(casterPanel(w, d)).toContain('Preload')
  home.inv = { Purple: 8, Lime: 8 }
  expect(mode('preload')).toBe('')
  step(w, 15)
  expect(d.gathering).toBe(home.id)
  expect(mode('auto')).toBe('')
  step(w, 180)
  expect(home.inv.Lime).toBe(8)
  expect(mode('preload')).toBe('')
  expect(activity(w, home, 'Lime').departed).toBe(0)
  step(w, 180)
  expect(d.pouch).toEqual({ Lime: 5 })
  expect(activity(w, home, 'Lime')).toMatchObject({ departed: 5, delivered: 0 })
  home.inv.Fe = 29
  expect(mode('return')).toBe('')
  step(w, 20)
  expect(supplyIssue(w, d)).toMatch(/Make room/)
  home.inv.Fe = 24
  step(w, 15)
  expect(d.gathering).toBe(home.id)
  expect(home.inv.Lime).toBe(3)
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy, 250)
  expect(copy.entities[home.id].inv).toEqual({ Purple: 8, Lime: 8, Fe: 24 })
  expect(activity(copy, home, 'Lime')).toMatchObject({ departed: 5, delivered: 5 })
  expect(copy.entities[d.id].pouch).toEqual({})
  expect(copy.entities[d.id].growth?.ap.strength).toBeUndefined()
})

for (const [good, id] of [['Purple', 'burst'], ['Lime', 'circle']] as const) {
  it('protects five stored ' + good + ' plus the final processor output for an eligible teaching', () => {
    const { w, f, home, caster, build, faith } = setup()
    f.levels[good.toLowerCase()] = 1
    faith({ level: 4, post: home.id, seat: 0, seated: true })
    const d = caster()
    home.inv = { [good]: 5 }
    expect(command(w, 'crystalReserve', { good, amount: 0 })).toBe('')
    step(w, 10)
    expect(d.gathering).toBe(home.id)
    expect(command(w, 'queueProject', { target: home.id, id, tier: 1 })).toBe('')
    expect(crystalBudget(w).get(good)).toEqual({ held: 5, required: 6, free: 0 })
    expect(casterStock(w, home, good)).toBe(0)
    expect(supplyIssue(w, d)).toContain('queued projects')
    const plant = build(good.toLowerCase() + 'Plant', 225, { [good]: 1 })
    expect(casterStock(w, plant, good)).toBe(0)
    expect(casterNeeds(w).find(r => r.good === good)?.sources.size).toBe(0)
    step(w, 305)
    expect(d.pouch?.[good]).toBeUndefined()
    expect(home.inv[good]).toBe(5)
    expect(plant.inv[good]).toBe(1)
    spawn(w, { kind: 'dot', x: 0, y: 0, owner: f.id, home: f.temple })
    step(w, 300)
    expect(f.ponder).toBe(id)
    expect(home.inv[good]).toBe(0)
    expect(d.pouch?.[good]).toBeUndefined()
  })
}

it('previews pouch changes and refuses incompatible settings in snapshots', () => {
  const { w, caster } = setup()
  const d = caster()
  const preview = previewUpgrades(w, [{ type: 'pouchMode', p: { actor: d.id, good: 'Purple', mode: 'return' } }])
  expect(preview.entities[d.id].pouchMode?.Purple).toBe('return')
  expect(d.pouchMode).toBeUndefined()
  Object.assign(d, { pouchMode: { Orange: 'preload' } })
  expect(() => encodeSnapshot(w)).toThrow(/pouch setting/)
})

it('orders candidates by spell coverage, knowledge, level, remaining energy and travel time', () => {
  const { w, faith, caster, station, home } = setup()
  const near = faith({ x: 160 })
  const far = faith({ x: 0, post: home.id, seat: 0, seated: true })
  const tired = faith({ energy: 1 })
  const senior = faith({ level: 4 })
  const offensive = faith({ fieldSpells: ['violetBolt', 'violetBurst'] })
  const versatile = faith({ fieldSpells: ['ray', 'violetBolt'] })
  const expert = faith({ fieldSpells: ['ray', 'violetBolt', 'swift'] })
  caster()
  faith({ rest: -1 })
  faith({ training: { post: station.id, seat: 9, course: 'ray', progress: 0 } })
  expect(rankedCandidates(w, station)).toEqual([expert, versatile, offensive, senior, near, far, tired])
})

it('collects at the source, protects storage and resumes an interrupted supply run after saving', () => {
  const { w, home, caster } = setup()
  home.inv = { Purple: 8, Lime: 4 }
  const d = caster()
  step(w, 10)
  expect(d.x).toBeLessThan(180)
  expect(d.gathering).toBe(home.id)
  expect(d.energy).toBeLessThan(maxEnergy(d))
  expect(d.pouch).toBeUndefined()
  expect(wingReadyIssue(w, d)).toMatch(/collect/i)
  expect(home.inv).toEqual({ Purple: 8, Lime: 4 })
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy, 220)
  const restored = copy.entities[d.id]
  expect(restored.pouch).toEqual({ Purple: 5, Lime: 1 })
  expect(copy.entities[home.id].inv).toEqual({ Purple: 3, Lime: 3 })
  expect(wingReadyIssue(copy, restored)).toBe('')
  expect(supplyIssue(copy, restored)).toMatch(/Lime.*reserve/)
  expect(restored.seated).toBe(true)
})

it('uses finished outputs inside the station radius, including alchemy, and never collects raw shards', () => {
  const { w, caster, build } = setup()
  const d = caster()
  const plant = build('purplePlant', 260, { Purple: 5, X: 3 })
  const outside = build('storehouse', -121, { Lime: 5 })
  const edge = build('ironPlant', -120, { Lime: 3 })
  step(w, 5)
  expect(d.gathering).toBe(plant.id)
  step(w, 400)
  expect(d.pouch).toEqual({ Purple: 5, Lime: 3 })
  expect(plant.inv.X).toBe(3)
  expect(edge.inv.Lime).toBe(0)
  expect(outside.inv.Lime).toBe(5)
  expect(supplyIssue(w, d)).toMatch(/No Lime/)
})

it('takes a shorter gate route and leaves a collector’s processor pickup free of worker claims', () => {
  const { w, f, caster, build } = setup()
  const d = caster()
  const plant = build('limePlant', -90, { Lime: 4 })
  const worker = spawn(w, { kind: 'dot', x: 0, y: 0, owner: f.id, home: f.temple })
  f.gates = [{ active: true, enabled: true, entrance: { x: 163, y: 0 }, exit: { x: -64, y: 0 } }]
  step(w, 5)
  expect(d.gathering).toBe(plant.id)
  expect(worker.task?.source).not.toBe(plant.id)
  step(w, 15)
  expect(d.pouch?.Lime).toBe(4)
  expect(plant.inv.Lime).toBe(0)
  expect(worker.inv.Lime).toBeUndefined()
})

it('can interrupt a trip to attend a lesson, keeping crystals and the station seat', () => {
  const { w, caster, build, home, station } = setup()
  const d = caster()
  d.fieldSpells = ['violetBolt']
  expect(command(w, 'pouchMode', { actor: d.id, good: 'Lime', mode: 'preload' })).toBe('')
  d.pouch = { Purple: 1 }
  home.inv.Lime = 8
  const school = build('faithSchool', 120)
  step(w, 15)
  expect(d.gathering).toBe(home.id)
  expect(command(w, 'assign', { actor: d.id, target: school.id, course: 'ray' })).toBe('')
  expect(d.gathering).toBeUndefined()
  expect(d.training?.post).toBe(station.id)
  expect(wingReadyIssue(w, d)).toMatch(/studying/i)
  step(w, 150)
  expect(home.inv.Lime).toBe(8)
  expect(d.pouch).toEqual({ Purple: 1 })
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy, 400)
  const back = copy.entities[d.id]
  expect(back.post).toBe(station.id)
  expect(back.seat).toBe(8)
  expect(back.pouch).toEqual({ Purple: 1, Lime: 5 })
  expect(back.fieldSpells).toContain('ray')
})

it('reserves each source once and shares the settlement-wide minimum across Storehouses', () => {
  const { w, caster, build, home } = setup()
  const a = caster()
  const b = caster(9)
  const warehouse = build('storehouse', 75, { Purple: 5, Lime: 10 })
  home.inv.Purple = 3
  step(w, 5)
  expect(a.gathering).toBe(warehouse.id)
  expect(b.gathering).toBeUndefined()
  step(w, 250)
  expect(a.pouch).toEqual({ Purple: 5, Lime: 5 })
  expect(b.pouch).toEqual({ Lime: 2 })
  expect(warehouse.inv).toEqual({ Purple: 0, Lime: 3 })
  expect(home.inv.Purple).toBe(3)
})

it('protects a new minimum even when a collector is en route and expands each pouch independently', () => {
  const { w, f, home, caster } = setup()
  const d = caster()
  home.inv = { Purple: 12, Lime: 12 }
  step(w, 10)
  expect(command(w, 'crystalReserve', { good: 'Purple', amount: 11 })).toBe('')
  step(w, 200)
  expect(d.pouch).toEqual({ Purple: 1, Lime: 5 })
  expect(reserveFor(w, 'Purple')).toBe(11)
  expect(reserveFor(w, 'Lime')).toBe(3)
  for (const good of ['Lime', 'Purple']) expect(command(w, 'crystalReserve', { good, amount: 0 })).toBe('')
  for (const cap of [8, 12]) {
    f.levels.pouches = (f.levels.pouches ?? 0) + 1
    step(w, 200)
    expect(pouchCapacity(w)).toBe(cap)
    expect(d.pouch).toEqual({ Purple: cap, Lime: cap })
  }
})

it('keeps supplies through rest and returns every crystal upon release, even with full storage', () => {
  const { w, caster, home } = setup()
  const d = caster()
  d.pouch = { Purple: 2, Lime: 4 }
  home.inv = { Purple: 40 }
  d.energy = 2
  step(w, 25)
  expect(d.rest).toBeDefined()
  expect(d.pouch).toEqual({ Purple: 2, Lime: 4 })
  for (let i = 0; i < 1400 && d.rest !== undefined; i++) step(w)
  expect(d.gathering).toBe(home.id)
  expect(command(w, 'release', { actor: d.id })).toBe('')
  step(w, 10)
  expect(d.pouch).toBeUndefined()
  expect(d.gathering).toBeUndefined()
  const total = (g: 'Purple' | 'Lime') => (d.inv[g] ?? 0) + (home.inv[g] ?? 0)
  expect(total('Purple')).toBe(42)
  expect(total('Lime')).toBe(4)
  home.inv = {}
  step(w, 220)
  expect(d.inv).toEqual({})
  expect(home.inv).toEqual({ Purple: 2, Lime: 4 })
})

it('requires an affordable spell and validates field mode and reserve commands', () => {
  const { w, caster, faith } = setup()
  const d = caster()
  const actor = d.id
  d.fieldSpells = ['violetBurst', 'battleBlessing']
  d.pouch = { Purple: 2, Lime: 1 }
  expect(wingReadyIssue(w, d)).toMatch(/3 Purple or 2 Lime/)
  d.pouch.Lime = 2
  expect(wingReadyIssue(w, d)).toBe('')
  expect(wingReadyIssue(w)).toBeTruthy()
  expect(command(w, 'fieldMode', { actor, mode: 'support' })).toBe('')
  expect(command(w, 'fieldMode', { actor, mode: 'unknown' })).toBeTruthy()
  expect(d.fieldMode).toBe('support')
  expect(command(w, 'fieldMode', { actor: faith().id, mode: 'attack' })).toBeTruthy()
  for (const amount of [-1, 0.5, Infinity, '3', NaN]) {
    expect(command(w, 'crystalReserve', { good: 'Lime', amount })).toBeTruthy()
  }
  expect(command(w, 'crystalReserve', { good: 'Orange', amount: 3 })).toBeTruthy()
})

it('stages only the shortfall after local collections and shares the reserve across distant sources', () => {
  const { w, caster, build, home } = setup()
  const a = caster()
  const b = caster(9)
  a.pouch = { Purple: 3, Lime: 5 }
  b.pouch = { Lime: 5 }
  const close = build('purplePlant', 230, { Purple: 2 })
  const far = build('storehouse', 600, { Purple: 5 })
  far.keep = { Purple: 2 }
  build('storehouse', 900, { Purple: 4 })
  home.inv.Purple = 1
  a.gathering = close.id
  const [need] = casterNeeds(w)
  expect(need.target).toBe(home)
  expect(need.good).toBe('Purple')
  expect(need.amount).toBe(4)
  expect(need.sources.has(close.id)).toBe(false)
  expect([...need.sources.values()].reduce((n, x) => n + x, 0)).toBe(4)
  expect(casterStock(w, far, 'Purple')).toBe(3)
  command(w, 'crystalReserve', { good: 'Purple', amount: 8 })
  expect(casterStock(w, far, 'Purple')).toBe(0)
  expect(casterNeeds(w)[0].sources.size).toBe(0)
})

it('stages into only named stores and never moves a neighboring wing’s own allocation', () => {
  const { w, caster, faith, build, station } = setup()
  const d = caster()
  const named = build('storehouse', 230)
  const other = build('station', 850)
  other.improvements = { outpost: 1 }
  faith({ post: other.id, seat: 8, seated: true })
  const far = build('storehouse', 950, { Purple: 8, Lime: 8 })
  d.assignment = { center: { x: station.x, y: station.y }, radius: 100, revision: 1, actions: [
    { kind: 'resupply', post: station.id, id: 'refill', source: named.id, good: 'Purple' },
  ] }
  const [need] = casterNeeds(w)
  expect(need.good).toBe('Purple')
  expect(need.target).toBe(named)
  expect(need.sources.size).toBe(0)
  far.inv.Purple = 12
  expect(casterNeeds(w)[0].sources.get(far.id)).toBe(4)
  named.dedicated = 'Lime'
  expect(casterNeeds(w)).toEqual([])
})

it('uses a worker to stage distant crystals and lets the caster collect them after a reload', () => {
  const { w, f, caster, build, home } = setup()
  const d = caster()
  d.pouch = { Lime: 5, Purple: 1 }
  const far = build('storehouse', 860, { Purple: 7 })
  const worker = spawn(w, { kind: 'dot', x: 0, y: 0, owner: f.id, home: f.temple })
  step(w, 10)
  expect(worker.task).toMatchObject({
    staging: 'caster', source: far.id, target: home.id, quantity: 4, good: 'Purple',
  })
  expect(far.inv.Purple).toBe(7)
  expect(d.gathering).toBeUndefined()
  step(w, 340)
  expect(worker.inv.Purple).toBe(4)
  expect(d.pouch.Purple).toBe(1)
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy, 600)
  expect(copy.entities[d.id].pouch?.Purple).toBe(5)
  expect(copy.entities[far.id].inv.Purple).toBe(3)
  expect(copy.entities[worker.id].inv.Purple ?? 0).toBe(0)
  expect(copy.entities[home.id].inv.Purple ?? 0).toBe(0)
})
