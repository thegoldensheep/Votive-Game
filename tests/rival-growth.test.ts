import { expect, it } from 'vitest'
import { createWorld, step } from '../src/sim'
import { live, spawn } from '../src/model'
import { audit } from '../src/stock'

it('rivals give up a worker for temple mana and build a real copper supply', () => {
  const w = createWorld({ seed: 'iota', aggression: 0, productivity: 2 })
  const factions = [w.factions.r1, w.factions.r2]
  const wired = (owner: string) => live(w, owner).find((e) => e.type === 'mill' && e.batches >= 1)
  while (w.tick < 6000 && !factions.every((f) => wired(f.id))) step(w)
  for (const f of factions) {
    expect(f.templePrayers).toBeGreaterThan(0)
    expect(f.charge).toBeGreaterThan(0)
    expect(f.charge).toBeLessThanOrEqual(100)
    expect(wired(f.id)).toBeTruthy()
    expect(live(w).some((d) => d.type === 'C' && d.home === f.temple && d.extracted > 0)).toBe(true)
  }
  expect(audit(w).filter((row) => row.difference)).toEqual([])
}, 30_000)

it('a rival without mana or dots returns to its temple and recovers through mining and prayer', () => {
  const w = createWorld({ seed: 'zero-mana', aggression: 0 })
  const f = w.factions.r1
  f.charge = 0
  const g = w.entities[f.god]
  g.x += 360
  while (w.tick < 2400 && !(f.templePrayers && f.charge > 5)) step(w)
  expect(f.firstDot).toBeTruthy()
  expect(f.templePrayers).toBeGreaterThan(0)
  expect(f.charge).toBeGreaterThan(5)
  expect(f.kindling).toBeUndefined()
  expect(audit(w).filter((row) => row.difference)).toEqual([])
})

it('a rival with one remaining soldier demobilizes them for temple prayer', () => {
  const w = createWorld({ seed: 'last-veteran', aggression: 0 })
  const f = w.factions.r2
  const t = w.entities[f.temple]
  f.charge = 0
  const soldier = spawn(w, {
    kind: 'dot',
    owner: f.id,
    home: t.id,
    role: 'soldier',
    rank: 0,
    maxHp: 24,
    x: t.x,
    y: t.y,
  })
  while (w.tick < 600 && !f.templePrayers) step(w)
  expect(soldier.role).toBe('pray')
  expect(soldier.civicHost).toBe(t.id)
  expect(f.charge).toBeGreaterThan(0)
  expect(f.kindling).toBeUndefined()
})
