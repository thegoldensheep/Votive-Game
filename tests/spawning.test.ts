import { expect, it } from 'vitest'
import { command, createWorld, population, spawnStatus, step } from '../src/sim'
import { live, spawn } from '../src/model'
import { serviceRadius } from '../src/data'
import { encodeSnapshot, decodeSnapshot } from '../src/snapshot'

function setup() {
  const w = createWorld(),
    f = w.factions.p
  const god = w.entities[f.god],
    home = w.entities[f.temple]
  return { w, f, god, home }
}

it('starts with only the god and temple and only the god can pay for a birth', () => {
  const { w, f, god, home } = setup()
  expect(live(w, 'p')).toEqual([home, god])
  expect(population(w)).toEqual({ dots: 0, beds: 6 })
  expect(f.charge).toBe(100)
  expect(f.autoSpawn).toBe(false)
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
  expect(command(w, 'autoSpawn', { enabled: true })).toBe('')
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

it('waits for resources or an available bed without accumulating extra spawns', () => {
  const { w, f, home } = setup()
  command(w, 'autoSpawn', { enabled: true })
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
  expect(home.inv.Fe).toBe(11)
})

it('reserves construction materials from automatic births and allows a deliberate override', () => {
  const { w, home } = setup()
  home.inv.Fe = 6
  expect(command(w, 'birth')).toBe('')
  expect(command(w, 'autoSpawn', { enabled: true })).toBe('')
  const worker = live(w, 'p').find((e) => e.kind === 'dot')!
  expect(command(w, 'move', { actor: worker.id, x: 1, y: 1 })).toBe('')
  expect(command(w, 'build', { type: 'house', x: -65, y: 15 })).toBe('')
  step(w, 401)
  expect(spawnStatus(w).autoBlocked).toMatch(/construction/)
  expect(population(w).dots).toBe(1)
  expect(command(w, 'birth')).toBe('')
  expect(home.inv.Fe).toBe(2)
})
