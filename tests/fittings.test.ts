import { expect, it } from 'vitest'
import { finishUpgrade, siteCost, siteTime } from '../src/construction'
import { fittingPanel, validFitting } from '../src/fittings'
import { spawn, type Entity } from '../src/model'
import { recipe, room, storageCapacity, tickProduction } from '../src/production'
import { processor, stock, storehouse } from '../src/industryPanels'
import { projectList } from '../src/projectPanels'
import { sleepTicks, tickEnergy } from '../src/energy'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { previewUpgrades } from '../src/upgradePreview'
import { worldWithoutConstruction } from './fixtures'

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  f.age = 2
  f.gift = 'gates'
  f.levels = { speed: 2, yield: 2, transmute: 3, university: 1, houses: 1, storage: 1, industrial: 1, military: 1, purple: 1 }
  command(w, 'hold')
  const building = (type: string) => spawn(w, { kind: 'building', type, owner: 'p', x: 100, y: 100, home: f.temple })
  const fit = (b: Entity, fit: string, confirm = true) => command(w, 'fit', { target: b.id, fit, confirm })
  const plant = () => {
    const p = building('ironPlant')
    p.improvements = { speed: 1, yield: 1, transmute: 1 }
    return p
  }
  return { w, f, building, fit, plant }
}

it('requires a permanent choice, then consumes the matching installation materials before activation', () => {
  const { w, f, plant, fit } = setup()
  const p = plant()
  expect(fittingPanel(w, p)).toContain('Locks out Precision, Catalytic')
  expect(fit(p, 'overdrive', false)).toMatch(/Confirm/)
  expect(p.upgrading).toBeUndefined()
  expect(command(w, 'upgrade', { target: p.id, key: 'overdrive' })).toBeTruthy()
  expect(fit(p, 'overdrive')).toBe('')
  expect(fit(p, 'precision')).toMatch(/queue/)
  expect(command(w, 'queueUpgrade', { target: p.id, key: 'yield', tier: 2 })).toBeTruthy()
  expect(siteCost(p)).toEqual({ Fe: 8, Cu: 4, Orange: 2 })
  expect(recipe(p)).toMatchObject({ seconds: 6, ratio: 3 })
  p.materials = { ...siteCost(p) }
  p.work = siteTime(p) - 0.01
  const worker = spawn(w, { kind: 'dot', level: 4, owner: 'p', home: f.temple, x: p.x, y: p.y })
  expect(command(w, 'assist', { actor: worker.id, target: p.id })).toBe('')
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy)
  const installed = copy.entities[p.id]
  expect(recipe(installed)).toMatchObject({ seconds: 4, ratio: 4 })
  expect(installed.fit).toBe('overdrive')
  expect(installed.materials).toBeUndefined()
  expect(command(copy, 'upgrade', { target: p.id, key: 'yield' })).toBeTruthy()
  expect(validFitting(copy, installed)).toBe(true)
  expect(decodeSnapshot(encodeSnapshot(copy)).world.entities[p.id].fit).toBe('overdrive')
})

it('supports different machinery in parallel while preserving already upgraded plants', () => {
  const { w, fit, plant } = setup()
  const p = plant(), q = plant(), old = plant()
  old.improvements = { speed: 2, yield: 2, transmute: 3 }
  expect(fit(p, 'precision')).toBe('')
  expect(fit(q, 'catalytic')).toBe('')
  finishUpgrade(p)
  finishUpgrade(q)
  expect(recipe(p)).toMatchObject({ seconds: 8, ratio: 2 })
  expect(fit(p, 'overdrive')).toMatch(/permanent/)
  expect(recipe(old)).toMatchObject({ seconds: 4, ratio: 2 })
  expect(fit(old, 'precision')).toMatch(/permanent/)
  expect(command(w, 'transmute', { target: p.id, count: 1, good: 'Purple' })).toBeTruthy()
  expect(command(w, 'transmute', { target: q.id, count: 1, good: 'Purple' })).toBe('')
  expect(recipe(q)).toMatchObject({ input: 'Cu', ratio: 4, output: 'Purple' })
  q.inv.Cu = 4
  const loaded = decodeSnapshot(encodeSnapshot(w)).world
  step(loaded, 120)
  expect(loaded.entities[q.id].inv).toMatchObject({ Cu: 0, Purple: 1 })
  q.improvements!.speed = 2
  expect(validFitting(w, q)).toBe(false)
})

it('protects inventories and stock policies on downsizing, including deliveries during construction', () => {
  const { w, building, fit } = setup()
  const b = building('storehouse')
  b.inv.Fe = 81
  expect(fit(b, 'depot')).toMatch(/Move 1/)
  b.inv.Fe = 79
  b.keep = { Cu: 90 }
  expect(fit(b, 'depot')).toMatch(/protected stock/)
  b.keep = {}
  expect(fit(b, 'depot')).toBe('')
  expect(room(b, 'Cu')).toBe(1)
  finishUpgrade(b)
  expect(storageCapacity(b)).toBe(80)
  const vault = building('storehouse')
  expect(fit(vault, 'vault')).toBe('')
  expect(storageCapacity(vault)).toBe(160)
  finishUpgrade(vault)
  expect(storageCapacity(vault)).toBe(320)
  vault.keep = { Fe: 9 }
  vault.inv.Fe = 12
  expect(stock(w)).toContain('82 free · 9 protected')
  expect(storehouse(w, vault, w.entities[w.factions.p.god])).toContain('Increase this Storehouse to 480 items.')
  expect(fit(vault, 'depot')).toMatch(/permanent/)
  const stop = building('storehouse')
  expect(fit(stop, 'waystation')).toBe('')
  expect(command(w, 'dedicate', { target: stop.id, good: 'Fe', confirm: true })).toMatch(/Waystation/)
  finishUpgrade(stop)
  expect(command(w, 'dedicate', { target: stop.id, good: 'Fe', confirm: true })).toMatch(/Waystation/)
  expect(() => encodeSnapshot(w)).not.toThrow()
})

it('permanently specializes a plain hall and prevents bypassing the choice in a paused queue', () => {
  const { w, building, fit } = setup()
  const hall = building('hall')
  const preview = previewUpgrades(w, [
    { type: 'fit', p: { target: hall.id, fit: 'logistics', confirm: true } },
    { type: 'upgrade', p: { target: hall.id, key: 'industrial' } },
  ])
  expect(preview.entities[hall.id].upgrade).toBe('logistics')
  expect(hall.upgrade).toBeUndefined()
  expect(fit(hall, 'logistics')).toBe('')
  finishUpgrade(hall)
  expect(command(w, 'upgrade', { target: hall.id, key: 'military' })).toMatch(/specialization/)
  expect(fit(hall, 'logistics')).toBeTruthy()
  expect(validFitting(w, hall)).toBe(true)
  hall.branch = 'industrial'
  expect(validFitting(w, hall)).toBe(false)
})

it('compares permanent branches separately from researching the technologies', () => {
  const { w, f } = setup()
  f.levels.speed = 1
  const panel = projectList(w, 'research')
  expect(panel).toContain('Compare building specializations')
  expect(panel).toContain('Needs Processing speed II')
  expect(panel).toContain('Researched Extraction efficiency II')
  expect(panel).toContain('Catalytic · Iron only')
  expect(panel).toContain('View specializations')
  expect(panel).not.toContain('Confirm Overdrive')
})

it('uses Waystations as temporary rest stops without giving up the resident’s Retreat', () => {
  const { w, building, fit } = setup()
  const house = building('house'), stop = building('storehouse')
  house.x = -200
  expect(fit(house, 'retreat')).toBe('')
  expect(fit(stop, 'waystation')).toBe('')
  finishUpgrade(house)
  finishUpgrade(stop)
  expect(fit(house, 'tenement')).toMatch(/permanent/)
  const d = spawn(w, { kind: 'dot', owner: 'p', home: house.id, x: stop.x, y: stop.y, rest: -1, energy: 0 })
  tickEnergy(w, () => {})
  expect(d.home).toBe(house.id)
  expect(d.rest).toBe(sleepTicks(d, w))
  expect(d.rest).toBe(600)
  expect(() => encodeSnapshot(w)).not.toThrow()
})

it('shows actual Thermal surge timing and wards restore production immediately', () => {
  const { w, f, building } = setup()
  const p = building('copperPlant')
  p.inv = { C: 8 }
  const work = f.work!
  const district = w.entities[work.sites.exchange.id]
  p.x = district.x
  p.y = district.y
  w.tick = 10
  work.tide = { site: 'exchange', kind: 'Thermal surge', start: 1, end: 500 }
  for (let i = 0; i < 160; i++) {
    w.tick++
    tickProduction(w, [p])
  }
  expect(p.batch).toBeCloseTo(.5)
  expect(processor(w, p, w.entities[f.god])).toContain('16s per batch · Black Tide')
  work.tide.warded = true
  for (let i = 0; i < 80; i++) {
    w.tick++
    tickProduction(w, [p])
  }
  expect(p.inv.Cu).toBe(1)
  expect(processor(w, p, w.entities[f.god])).toContain('8s per batch')
})
