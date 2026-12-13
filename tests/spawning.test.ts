import { expect, it } from 'vitest'
import { command, createWorld, population, spawnStatus, step } from '../src/sim'
import { live, spawn } from '../src/model'
import { serviceRadius } from '../src/data'
import { encodeSnapshot, decodeSnapshot } from '../src/snapshot'
import { foundingTrials } from './fixtures'

function setup() {
  const w = createWorld(),
    f = w.factions.p
  const god = w.entities[f.god],
    home = w.entities[f.temple]
  return { w, f, god, home }
}

it('starts with God, temple and blueprint and only God can pay for a birth', () => {
  const { w, f, god, home } = setup()
  expect(live(w, 'p')).toEqual([home, god, expect.objectContaining({ type: 'ironPlant', built: false })])
  expect(population(w)).toEqual({ dots: 0, beds: 6 })
  expect(f.charge).toBe(100)
  expect(f.autoSpawn).toBe(true)
  god.inv.O = 16
  expect(command(w, 'birth')).toMatch(/ingots/)
  god.inv.Fe = 1
  home.inv.Fe = 10
  for (const target of [home.id, 'workshop', 'hub', 'hall']) {
    expect(command(w, 'birth', { target })).toBeTruthy()
    expect(command(w, 'autoSpawn', { target, enabled: true })).toBeTruthy()
  }
  expect(command(w, 'birth', { target: god.id })).toBe('')
  expect(god.inv.Fe).toBe(0)
  expect(home.inv.Fe).toBe(9)
  expect(god.inv.O).toBe(16)
  expect(f.charge).toBe(92)
  const dot = live(w, 'p').find((e) => e.kind === 'dot')!
  expect(dot.dotType).toBe('worker')
  expect(dot.home).toBe(home.id)
  expect(command(w, 'birth', { actor: dot.id })).toBeTruthy()
})

it('does not spend partially or consume remote stock and can use cargo alone anywhere', () => {
  const { w, f, god, home } = setup()
  home.inv.Fe = 8
  god.x = serviceRadius + 1
  god.inv.Fe = 1
  expect(command(w, 'birth')).toMatch(/iron/)
  god.inv.Fe = 2
  f.charge = 7
  expect(command(w, 'birth')).toMatch(/mana/)
  expect(god.inv.Fe).toBe(2)
  expect(f.lastSpawn).toBeNull()
  f.charge = 8
  expect(command(w, 'birth')).toBe('')
  expect(home.inv.Fe).toBe(8)
  expect(f.charge).toBe(0)
})

it('shares the exact cooldown across toggles, saves, manual and automatic spawning', () => {
  const { w, home } = setup()
  home.inv.Fe = 12
  expect(command(w, 'birth')).toBe('')
  step(w, 399)
  expect(spawnStatus(w).remaining).toBe(1)
  expect(command(w, 'birth')).toBeTruthy()
  const restored = decodeSnapshot(encodeSnapshot(w)).world
  step(restored)
  expect(population(restored).dots).toBe(2)
  expect(command(restored, 'autoSpawn', { enabled: false })).toBe('')
  step(restored, 399)
  expect(command(restored, 'birth')).toBeTruthy()
  step(restored)
  expect(command(restored, 'birth')).toBe('')
  expect(restored.factions.p.lastSpawn).toBe(800)
})

it('auto-spawns by default and waits for resources or a bed without accumulating extra spawns', () => {
  const { w, f, home } = setup()
  command(w, 'hold')
  step(w, 500)
  expect(f.charge).toBe(100)
  home.inv.Fe = 25
  step(w)
  expect(population(w).dots).toBe(1)
  f.levels.spawn = 3
  step(w, 5 * 12 * 20)
  expect(population(w).dots).toBe(6)
  step(w, 500)
  expect(home.inv.Fe).toBe(13)
  expect(f.charge).toBe(52)
  const house = spawn(w, {
    x: 55,
    y: 72,
    kind: 'building',
    type: 'house',
    owner: 'p',
    home: f.temple,
    built: false,
  })
  step(w)
  expect(spawnStatus(w).blocked).toMatch(/beds/)
  house.built = true
  step(w)
  expect(population(w)).toEqual({ dots: 7, beds: 12 })
  const residents = live(w, f.id).filter((e) => e.kind === 'dot')
  expect(residents.filter((d) => d.home === home.id)).toHaveLength(6)
  expect(residents.filter((d) => d.home === house.id)).toHaveLength(1)
  expect(home.inv.Fe).toBe(11)
})

it('keeps auto-spawn disabled across a save until explicitly re-enabled', () => {
  const { w, home } = setup()
  home.inv.Fe = 2
  expect(command(w, 'autoSpawn', { enabled: false })).toBe('')
  const restored = decodeSnapshot(encodeSnapshot(w)).world
  step(restored)
  expect(population(restored).dots).toBe(0)
  expect(command(restored, 'autoSpawn', { enabled: true })).toBe('')
  step(restored)
  expect(population(restored).dots).toBe(1)
})

it('reserves construction materials after the first worker and allows a deliberate override', () => {
  const { w, home } = setup()
  command(w, 'hold')
  expect(command(w, 'build', { type: 'hall', x: -65, y: 15 })).toBe('')
  home.inv.Fe = 6
  step(w)
  expect(population(w).dots).toBe(1)
  const worker = live(w, 'p').find((e) => e.kind === 'dot')!
  expect(command(w, 'move', { actor: worker.id, x: 1, y: 1 })).toBe('')
  step(w, 401)
  expect(spawnStatus(w).autoBlocked).toMatch(/construction/)
  expect(population(w).dots).toBe(1)
  expect(command(w, 'birth')).toBe('')
  expect(home.inv.Fe).toBe(2)
})

it('auto-spawns from surplus stock without consuming an incoming construction delivery', () => {
  const { w, god, home } = setup()
  spawn(w, { kind: 'dot', owner: 'p', home: home.id, x: 0, y: 0 })
  expect(command(w, 'build', { type: 'house', x: -65, y: 15 })).toBe('')
  const site = live(w, 'p').find((e) => e.type === 'house')!
  god.inv.Fe = 4
  expect(command(w, 'assist', { target: site.id })).toBe('')
  step(w)
  expect(spawnStatus(w).autoBlocked).toMatch(/construction/)
  expect(population(w).dots).toBe(1)
  home.inv.Fe = 2
  step(w)
  expect(population(w).dots).toBe(2)
  expect(home.inv.Fe).toBe(0)
  expect(god.inv.Fe).toBe(4)
})

it('reserves the offering only after the final milestones, while allowing surplus and manual births', () => {
  const { w, god, f, home } = setup()
  foundingTrials(w)
  command(w, 'hold')
  const plant = spawn(w, { kind: 'building', owner: 'p', home: home.id, type: 'copperPlant', x: -60, y: 0 })
  home.inv = { Fe: 20, Cu: 9 }
  f.levels.mastery = 1
  expect(spawnStatus(w).protectedIron).toBe(0)
  plant.improvements = { speed: 1 }
  expect(spawnStatus(w).protectedIron).toBe(0)
  f.levels.rite = 1
  expect(spawnStatus(w).autoBlocked).toMatch(/Ascension/)
  step(w)
  expect(population(w).dots).toBe(0)
  home.inv.Fe = 21
  step(w)
  expect(population(w).dots).toBe(0)
  god.inv.Fe = 1
  step(w)
  expect(population(w).dots).toBe(1)
  expect(home.inv).toEqual({ Fe: 20, Cu: 9 })
  expect(god.inv.Fe).toBe(0)
  step(w, 400)
  expect(population(w).dots).toBe(1)
  expect(command(w, 'birth')).toBe('')
  expect(home.inv.Fe).toBe(18)
  home.inv = { Fe: 20, Cu: 10 }
  expect(command(w, 'ascend', { gift: 'scholar', confirm: true })).toBe('')
  expect(spawnStatus(w).protectedIron).toBe(0)
})
