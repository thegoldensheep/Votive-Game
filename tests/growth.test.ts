import { expect, it } from 'vitest'
import { bonus, conserve, earnAP, growthPanel, spendAP, workAP } from '../src/growth'
import { maxEnergy, sleepTicks, tickEnergy, useEnergy } from '../src/energy'
import { spawn, type DotType } from '../src/model'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

function setup(dotType: DotType = 'worker') {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  const d = spawn(w, { kind: 'dot', dotType, x: 0, y: 0, home: f.temple, owner: 'p' })
  return { w, d, f }
}

it('earns on completed actions and productive seconds, retaining partial seconds through saves', () => {
  const { w, d, f } = setup()
  for (let i = 0; i < 19; i++) workAP(d, 'mine')
  workAP(d, 'build')
  earnAP(d, 'delivery')
  earnAP(d, 'class')
  expect(d.growth?.ap).toEqual({ strength: 1, intelligence: 1 })
  const copy = decodeSnapshot(encodeSnapshot(w)).world.entities[d.id]
  workAP(copy, 'mine')
  expect(copy.growth?.ap).toEqual({ strength: 2, intelligence: 1 })
  expect(copy.growth?.ticks.build).toBe(1)
  d.rest = 1
  workAP(d, 'mine')
  earnAP(d, 'delivery')
  expect(d.growth?.ap.strength).toBe(1)
  const god = w.entities[f.god]
  workAP(god, 'build')
  earnAP(god, 'hit')
  expect(god.growth).toBeUndefined()
})

it('spends once immediately before waking, upgrading the next sleep and this energy refill', () => {
  const { w, d } = setup('scientist')
  for (let i = 0; i < 6000; i++) workAP(d, 'research')
  expect(d.growth?.ap.intelligence).toBe(300)
  d.rest = 2
  d.energy = 0
  tickEnergy(w, () => {})
  expect(d.growth?.ranks).toEqual({})
  const saved = decodeSnapshot(encodeSnapshot(w)).world
  const scientist = saved.entities[d.id]
  tickEnergy(saved, () => {})
  expect(scientist.growth?.last).toEqual(['research', 'energy', 'sleep'])
  expect(scientist.growth?.ap.intelligence).toBe(0)
  expect(maxEnergy(scientist)).toBe(6300)
  expect(scientist.energy).toBe(6300)
  expect(sleepTicks(scientist)).toBe(1140)
  expect(bonus(scientist, 'research')).toBe(1.05)
  expect(decodeSnapshot(encodeSnapshot(saved)).world).toEqual(saved)
})

it('tireless dots count active ticks once, even with multiple uses in a tick, and keep missing HP', () => {
  const { w, d, f } = setup('military')
  f.age = 2
  f.gift = 'gates'
  Object.assign(d, { hp: 75, infinite: true, energyRank: 2, sleepRank: 2 })
  for (let i = 0; i < 12; i++) earnAP(d, 'hurt')
  for (let i = 0; i < 5999; i++) {
    useEnergy(d)
    useEnergy(d)
    tickEnergy(w, () => {})
  }
  tickEnergy(w, () => {})
  expect(d.growth?.active).toBe(5999)
  expect(d.hp).toBe(75)
  const saved = decodeSnapshot(encodeSnapshot(w)).world
  const soldier = saved.entities[d.id]
  useEnergy(soldier)
  tickEnergy(saved, () => {})
  expect(soldier.growth?.active).toBe(0)
  expect(soldier.growth?.last).toEqual(['hp'])
  expect(soldier.hp).toBe(80)
})

it('chooses according to recent work, keeps unused class AP and preserves ranks when changing careers', () => {
  const { d, w, f } = setup()
  for (let i = 0; i < 100; i++) {
    earnAP(d, 'delivery')
    earnAP(d, 'class')
  }
  const before = structuredClone(d.growth)
  expect(growthPanel(d)).toContain('Carrying capacity I')
  expect(d.growth).toEqual(before)
  spendAP(d)
  expect(d.growth?.last).toEqual(['carry'])
  expect(d.growth?.ap).toEqual({ strength: 80, intelligence: 100 })
  expect(growthPanel(d)).toContain('+1 Carrying capacity')
  const home = { x: 0, y: 0, home: f.temple, owner: 'p' }
  spawn(w, { ...home, kind: 'dot' })
  const hall = spawn(w, { ...home, kind: 'building', type: 'hall' })
  expect(command(w, 'assign', { actor: d.id, target: hall.id, confirm: true })).toBe('')
  step(w, 320)
  expect(d.dotType).toBe('scientist')
  expect(d.conversion).toBeUndefined()
  spendAP(d)
  expect(bonus(d, 'carry')).toBe(1)
  expect(d.growth?.ranks.research).toBe(1)
  expect(d.growth?.ap).toEqual({ strength: 80, intelligence: 40 })
})

it('gives a non-scientist exactly one Intelligence AP on graduation', () => {
  const { d, w, f } = setup()
  const school = spawn(w, { x: 0, y: 0, home: f.temple, owner: 'p', kind: 'building', type: 'workerSchool' })
  expect(command(w, 'assign', { actor: d.id, target: school.id })).toBe('')
  d.seated = true
  step(w, 299)
  expect(d.growth?.ap.intelligence).toBeUndefined()
  step(w, 2)
  expect(d.level).toBe(2)
  expect(d.growth?.ap.intelligence).toBe(1)
})

it('caps each upgrade at rank five and each spending cycle at three purchases', () => {
  const { d } = setup()
  earnAP(d, 'delivery')
  d.growth!.ap.strength = 50000
  spendAP(d)
  expect(d.growth?.last.length).toBe(3)
  expect(d.growth?.ap.strength).toBe(50000 - 20 - 100 - 180)
  for (let i = 0; i < 6; i++) spendAP(d)
  expect(d.growth?.ranks).toEqual({ carry: 5, movement: 5, mining: 5 })
  expect(d.growth?.last).toEqual([])
  expect(bonus(d, 'movement')).toBe(1.2)
  expect(bonus(d, 'mining')).toBe(1.25)
})

it('gains Magic and Fighting AP for damaging spells and conserves crystals across reloads', () => {
  const { w, d } = setup('faith')
  for (let i = 0; i < 20 * 57; i++) workAP(d, 'pray')
  earnAP(d, 'heal')
  earnAP(d, 'damageSpell')
  earnAP(d, 'buff')
  expect(d.growth?.ap).toEqual({ fighting: 1, magic: 60 })
  spendAP(d)
  expect(d.growth?.last).toEqual(['efficiency'])
  for (let i = 0; i < 6; i++) expect(conserve(d, 3)).toBe(3)
  const copy = decodeSnapshot(encodeSnapshot(w)).world.entities[d.id]
  expect(conserve(copy, 2)).toBe(1)
  expect(conserve(d, 2)).toBe(1)
  expect(copy.growth?.saved).toBe(0)
})

it('rejects invalid balances, upgrades and counters in snapshots', () => {
  const { w, d } = setup()
  earnAP(d, 'class')
  for (const changes of [
    { ranks: { energy: 6 } }, { ap: { magic: -1 } }, { ranks: { sleep: 0.1 } },
    { last: ['hp'] }, { ticks: { pray: 20 } }, { active: 6000 }, { saved: 100 }, { recent: { fake: 1 } },
  ]) {
    const save = JSON.parse(encodeSnapshot(w))
    Object.assign(save.world.entities[d.id].growth, changes)
    expect(() => decodeSnapshot(JSON.stringify(save))).toThrow(/personal growth/)
  }
})
