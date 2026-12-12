import { describe, expect, it } from 'vitest'
import { Entity, spawn } from '../src/model'
import { command, createWorld, step } from '../src/sim'
import { manaRate, projects, scienceRate, slots } from '../src/progression'

function settlement() {
  const w = createWorld()
  const f = w.factions.p
  f.charge = 0
  const base = { owner: 'p', home: f.temple, x: 0, y: 0 }
  const temple = w.entities[f.temple]
  const build = (type: string) => spawn(w, { ...base, kind: 'building', type, x: 100 })
  const worker = () => spawn(w, { ...base, kind: 'dot', name: 'Orion' })
  const act = (a: string, p: object) => command(w, a, p)
  const assign = (dot: Entity, post: Entity, seat?: number) =>
    act('assign', { actor: dot.id, target: post.id, seat, confirm: true })
  const release = (dot: Entity) => act('release', { actor: dot.id })
  const ponder = (id: string) => act('ponder', { id })
  const research = (id: string) => act('research', { id })
  const advance = (seconds: number) => step(w, seconds * 20)
  return { w, f, temple, build, worker, act, assign, release, ponder, research, advance }
}

describe('permanent specialization', () => {
  it('checks post, confirmation, capacity and recovery before converting a worker', () => {
    const { w, temple, worker, build, act, assign } = settlement()
    const first = worker(),
      hall = build('hall')
    expect(slots(w, temple)).toBe(4)
    expect(slots(w, hall)).toBe(2)
    expect(slots(w, build('station'))).toBe(4)
    expect(assign(first, hall)).toContain('restore mana')
    expect(assign(first, build('house'))).toBeTruthy()
    expect(act('assign', { actor: first.id, target: temple.id })).toMatch(/confirm/i)
    expect(first.dotType).toBe('worker')
    expect(assign(first, temple, 3)).toBe('')
    expect(first.dotType).toBe('faith')
    const other = worker()
    expect(assign(other, temple, 3)).toBeTruthy()
    expect(assign(other, temple, 4)).toBeTruthy()
    hall.built = false
    expect(assign(other, hall)).toBeTruthy()
    expect(other.dotType).toBe('worker')
    hall.built = true
    expect(assign(other, hall)).toBe('')
    expect(assign(worker(), hall)).toBe('')
    expect(assign(worker(), hall)).toBeTruthy()
  })

  it('restores carried materials physically and never reverts a released specialist', () => {
    const { w, temple, worker, build, assign, act, release, advance } = settlement()
    const d = worker(),
      hall = build('hall')
    d.x = 240
    d.inv = { O: 4 }
    d.task = { kind: 'mine', target: 'deposit' }
    expect(assign(d, temple)).toBe('')
    expect(d.task).toBeUndefined()
    advance(1)
    expect(manaRate(w)).toBe(0)
    expect(temple.inv.O).toBeUndefined()
    expect(release(d)).toBe('')
    advance(5)
    expect(temple.inv.O).toBe(4)
    expect(d.inv).toEqual({})
    expect(d.dotType).toBe('faith')
    expect(act('auto', { actor: d.id })).toBeTruthy()
    expect(act('move', { actor: d.id, x: 30, y: 50 })).toBeTruthy()
    expect(assign(d, hall)).toBeTruthy()
    expect(act('assign', { actor: d.id, target: temple.id })).toBe('')
    advance(3)
    expect(manaRate(w)).toBe(1)
    const soldier = worker(),
      station = build('station')
    expect(assign(soldier, station)).toBe('')
    expect(soldier.dotType).toBe('military')
    expect(release(soldier)).toBe('')
    expect(assign(soldier, hall)).toBeTruthy()
    expect(assign(soldier, station)).toBe('')
    expect(soldier.history).toHaveLength(1)
  })
})

describe('temple projects', () => {
  it('shares pondering while mana is capped, retains progress, and upgrades only the chosen faith dot', () => {
    const { w, f, temple, worker, assign, release, ponder, advance } = settlement()
    const a = worker(),
      b = worker()
    expect(assign(a, temple)).toBe('')
    expect(assign(b, temple)).toBe('')
    advance(2)
    f.charge = 100
    expect(ponder('science')).toBeTruthy()
    expect(ponder(a.id)).toBe('')
    advance(10)
    expect(f.progress[a.id]).toBe(20)
    expect(ponder('seats')).toBe('')
    advance(2)
    expect(f.progress.seats).toBe(4)
    expect(ponder(a.id)).toBe('')
    advance(20)
    expect(a.level).toBe(2)
    expect(b.level).toBe(1)
    expect(f.ponder).toBe('')
    expect(f.charge).toBe(100)
    expect(release(a)).toBe('')
    f.charge = 0
    advance(10)
    expect(f.charge).toBe(10)
    expect(assign(a, temple)).toBe('')
    advance(2)
    expect(manaRate(w)).toBe(3)
    expect(ponder(a.id)).toBe('')
    advance(60)
    expect(manaRate(w)).toBe(5)
    expect(ponder(a.id)).toBe('')
    advance(96)
    expect(manaRate(w)).toBe(9)
    expect(ponder(a.id)).toBeTruthy()
  })

  it('unlocks all prayer seats and cooldown tiers in order', () => {
    const { w, f, temple, worker, assign, ponder, advance } = settlement()
    assign(worker(), temple)
    advance(2)
    for (const id of ['seats', 'spawn']) {
      for (const [tier, seconds] of [60, 180, 480].entries()) {
        expect(ponder(id)).toBe('')
        advance(seconds - 1)
        expect(f.levels[id] ?? 0).toBe(tier)
        advance(1)
        expect(f.levels[id]).toBe(tier + 1)
        if (id === 'seats') expect(slots(w, temple)).toBe(6 + tier * 2)
      }
      expect(ponder(id)).toBeTruthy()
    }
  })
})

describe('science', () => {
  it('enforces prerequisite technologies and keeps paused progress independent from faith', () => {
    const { w, f, temple, worker, build, assign, release, ponder, research, advance } = settlement()
    expect(research('copper')).toBeTruthy()
    const a = worker(),
      b = worker(),
      hall = build('hall')
    assign(a, temple)
    assign(b, hall)
    advance(4)
    expect(research('shards')).toBeTruthy()
    expect(research('ice')).toBeTruthy()
    expect(research('houses')).toBeTruthy()
    expect(research('military')).toBeTruthy()
    expect(research('spawn')).toBeTruthy()
    expect(research('copper')).toBe('')
    expect(ponder('spawn')).toBe('')
    advance(60)
    expect(f.levels.spawn).toBe(1)
    expect(f.progress.copper).toBe(60)
    expect(release(b)).toBe('')
    expect(scienceRate(w)).toBe(0)
    advance(20)
    expect(f.progress.copper).toBe(60)
    expect(assign(b, hall)).toBe('')
    expect(scienceRate(w)).toBe(0)
    advance(120)
    expect(f.levels.copper).toBeUndefined()
    advance(4)
    expect(f.levels.copper).toBe(1)
    expect(research('copper')).toBeTruthy()
    for (const [id, seconds] of Object.entries({ military: 120, houses: 180, ice: 240, shards: 360 })) {
      expect(research(id)).toBe('')
      advance(seconds)
      expect(f.levels[id]).toBe(1)
    }
  })

  it('applies scientific methods immediately to existing and future scientists', () => {
    const { w, f, temple, worker, build, assign, research, advance } = settlement()
    const hall = build('hall')
    assign(worker(), temple)
    assign(worker(), hall)
    advance(4)
    for (const [tier, seconds] of [90, 160, 240].entries()) {
      expect(research('science')).toBe('')
      advance(seconds)
      expect(scienceRate(w)).toBe([1.5, 2, 3][tier])
    }
    expect(assign(worker(), hall)).toBe('')
    advance(4)
    expect(scienceRate(w)).toBe(6)
    for (const id of ['movement', 'efficiency', 'logistics']) {
      for (const seconds of [15, 40, 80]) {
        expect(research(id)).toBe('')
        advance(seconds)
      }
      expect(f.levels[id]).toBe(3)
      expect(projects(w, 'research').find((p) => p.id === id)?.done).toBe(true)
    }
  })
})
