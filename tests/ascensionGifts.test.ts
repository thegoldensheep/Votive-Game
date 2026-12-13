import { expect, it } from 'vitest'
import { milestones, savingOffering } from '../src/ascension'
import { aimPanel, spellbook, spellParams } from '../src/divineUI'
import { batch } from '../src/industryPanels'
import { live, spawn } from '../src/model'
import { recipe, stored } from '../src/production'
import { command, createWorld, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { foundingTrials } from './fixtures'

function settlement() {
  const w = createWorld()
  const f = w.factions.p
  const base = { x: 0, y: 0, owner: 'p', home: f.temple }
  const home = w.entities[f.temple]
  f.autoSpawn = false
  command(w, 'hold')
  const hall = foundingTrials(w)
  const copper = spawn(w, { ...base, kind: 'building', type: 'copperPlant', improvements: { speed: 1 } })
  Object.assign(f.levels, { speed: 1, copper: 1, mastery: 1, rite: 1 })
  home.inv = { Fe: 20, Cu: 10 }
  return { w, f, base, home, hall, copper }
}

it.each(['training', 'plant', 'deliveries', 'supply lines'])(
  'allows Ascension without %s, while insisting on the Rite and three current trials',
  (skip) => {
    const { w, f, base, home, copper } = settlement()
    if (skip === 'plant') delete copper.improvements
    if (skip === 'deliveries') f.work!.completed = 2
    if (skip === 'supply lines') delete f.work!.lineTrial
    if (skip !== 'training') {
      expect(savingOffering(w)).toBe(false)
      for (const dotType of ['worker', 'scientist', 'faith'] as const)
        spawn(w, { ...base, kind: 'dot', dotType, level: 2 })
    }
    const ascend = () => command(w, 'ascend', { gift: 'scholar', confirm: true })
    expect(milestones(w)).toMatchObject({ completed: 3, done: 5, ready: true })
    delete f.levels.rite
    expect(ascend()).toMatch(/Rite/)
    expect(savingOffering(w)).toBe(false)
    f.levels.rite = 1
    expect(savingOffering(w)).toBe(true)
    expect(ascend()).toBe('')
    expect(home.inv).toEqual({ Fe: 0, Cu: 0 })
  },
)

it('caps completed trials at three and checks both installed structures live', () => {
  const { w, f, base, hall } = settlement()
  for (const dotType of ['worker', 'scientist', 'faith'] as const)
    spawn(w, { ...base, kind: 'dot', dotType, level: 2 })
  expect(milestones(w)).toMatchObject({ completed: 4, done: 5 })
  delete hall.branch
  expect(milestones(w)).toMatchObject({ completed: 3, done: 5 })
  f.work!.completed = 2
  expect(milestones(w)).toMatchObject({ completed: 2, done: 4, ready: false })
})

it('redirects one existing exit per cycle, without spending a cast or resetting cooldowns', () => {
  const { w, f } = settlement()
  expect(command(w, 'ascend', { gift: 'gates', confirm: true })).toBe('')
  f.levels.gate = 1
  const entrance = { x: -70, y: 0 }
  const exit = { x: 180, y: 0 }
  expect(command(w, 'cast', { id: 'gate', ...entrance, exit })).toBe('')
  const cooldown = f.cooldowns?.gate
  const aim = { params: { type: 'spell', spell: 'gate', redirect: 0 }, pos: { x: 150, y: 50 } }
  expect(spellbook(w)).toContain('Redirect exit')
  expect(aimPanel(w, aim)).toContain('Choose a new exit')
  const params = spellParams(aim)
  expect(command(w, 'cast', { ...params, x: 0, y: 0 })).toMatch(/clear/)
  expect(command(w, 'cast', { ...params, x: -70, y: 20 })).toMatch(/50/)
  expect(command(w, 'cast', { ...params, x: 5000 })).toMatch(/known/)
  expect(command(w, 'cast', { ...params, redirect: 1 })).toMatch(/existing/)
  expect(command(w, 'cast', params)).toBe('')
  expect(f.gates).toEqual([{ entrance, exit: aim.pos, enabled: true, active: true }])
  expect(f.charge).toBe(40)
  expect(f.cooldowns?.gate).toBe(cooldown)
  expect(spellbook(w)).toContain('Redirect next cycle')
  const restored = decodeSnapshot(encodeSnapshot(w)).world
  expect(command(restored, 'cast', { ...params, ...exit })).toMatch(/next Great Work cycle/)
  restored.factions.p.work!.cycleIndex++
  expect(command(restored, 'cast', { ...params, ...exit })).toBe('')
  expect(restored.factions.p.gates![0].exit).toEqual(exit)
})

it('limits iron substitution to a single researched crystal order and preserves it on reload', () => {
  const { w, f, base } = settlement()
  expect(command(w, 'ascend', { gift: 'alchemy', confirm: true })).toBe('')
  const plant = live(w, 'p').find((p) => p.type === 'ironPlant')!
  plant.built = true
  plant.inv = { Fe: 10 }
  const other = spawn(w, { ...base, kind: 'building', type: 'ironPlant', inv: { Cu: 2 } })
  const order = { target: plant.id, count: 1, good: 'Orange', substitute: true }
  expect(command(w, 'transmute', order)).toMatch(/discovery/)
  f.levels.orange = 1
  expect(batch(w, plant, 'Orange')).toContain('10 iron ingots instead of 2 copper')
  expect(command(w, 'transmute', order)).toBe('')
  expect(stored(w, 'Fe')).toBe(0)
  expect(recipe(plant)).toMatchObject({ input: 'Fe', ratio: 10, output: 'Orange' })
  expect(command(w, 'transmute', { ...order, target: other.id })).toMatch(/active substitution/)
  expect(command(w, 'transmute', { target: other.id, count: 1, good: 'Orange' })).toBe('')
  // The starter has Processing speed I. Reload one tick before its six-second batch completes.
  expect(recipe(plant).seconds).toBe(6)
  expect(recipe(other).seconds).toBe(8)
  step(w, 6 * 20 - 1)
  const restored = decodeSnapshot(encodeSnapshot(w)).world
  expect(restored.entities[plant.id].inv.Fe).toBe(10)
  step(restored)
  expect(restored.entities[plant.id].inv).toMatchObject({ Fe: 0, Orange: 1 })
  expect(restored.entities[other.id].inv.Cu).toBe(2)
  step(restored, 2 * 20)
  expect(restored.entities[other.id].inv).toMatchObject({ Cu: 0, Orange: 1 })
  expect(command(restored, 'transmute', order)).toBe('')
  expect(command(restored, 'cancelTransmute', { target: plant.id })).toBe('')
  expect(command(restored, 'transmute', { ...order, target: other.id })).toBe('')
})

it('rejects forged Keeper and Alchemist orders on another gift', () => {
  const { w, f, base } = settlement()
  expect(command(w, 'ascend', { gift: 'scholar', confirm: true })).toBe('')
  f.levels.gate = f.levels.orange = 1
  const plant = spawn(w, { ...base, kind: 'building', type: 'ironPlant' })
  expect(command(w, 'cast', { id: 'gate', redirect: 0, x: 120, y: 35 })).toMatch(/Keeper/)
  expect(command(w, 'transmute', { target: plant.id, count: 1, good: 'Orange', substitute: true })).toBeTruthy()
  plant.order = { count: 1, good: 'Orange', substitute: true }
  expect(() => decodeSnapshot(encodeSnapshot(w))).toThrow(/substitution/)
  delete plant.order
  f.redirectedCycle = 0
  expect(() => decodeSnapshot(encodeSnapshot(w))).toThrow(/redirection/)
})
