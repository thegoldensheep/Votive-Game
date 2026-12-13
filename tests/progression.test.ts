import { describe, expect, it } from 'vitest'
import { Entity, spawn } from '../src/model'
import { command, step } from '../src/sim'
import { worldWithoutConstruction } from './fixtures'
import { manaRate, projects, scienceRate, slots, trainingFraction, trainingSeconds } from '../src/progression'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { capacity } from '../src/economy'

function settlement() {
  const w = worldWithoutConstruction()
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
    expect(release(d)).toBeTruthy()
    advance(5)
    expect(temple.inv.O).toBe(4)
    expect(d.inv).toEqual({})
    expect(d.status).toBe('Training')
    expect(manaRate(w)).toBe(0)
    advance(30)
    expect(release(d)).toBe('')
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
    expect(release(soldier)).toBeTruthy()
    advance(33)
    expect(release(soldier)).toBe('')
    expect(assign(soldier, hall)).toBeTruthy()
    expect(assign(soldier, station)).toBe('')
    expect(soldier.history).toHaveLength(1)
  })
})

describe('temple projects', () => {
  it('keeps pondering separate from the mana cap and pauses when its leader leaves', () => {
    const { w, f, temple, worker, assign, release, ponder, advance } = settlement()
    const a = worker(),
      b = worker()
    assign(a, temple)
    assign(b, temple)
    expect(ponder(a.id)).toBeTruthy()
    expect(ponder('revelation')).toBe('')
    advance(32)
    f.charge = 100
    const before = f.progress.revelation
    advance(10)
    expect(f.progress.revelation - before).toBe(20)
    expect(ponder('seats')).toBe('')
    advance(2)
    expect(f.progress.seats).toBe(4)
    expect(ponder('revelation')).toBe('')
    advance(112)
    expect(f.levels.revelation).toBe(1)
    expect(ponder('rite')).toMatch(/level II/)
    a.level = 2
    expect(ponder('rite')).toBe('')
    advance(20)
    expect(f.progress.rite).toBe(50)
    release(a)
    advance(10)
    expect(f.progress.rite).toBe(50)
    expect(manaRate(w)).toBe(1)
    expect(assign(a, temple)).toBe('')
    advance(360) // Includes a sleep cycle for both worshippers.
    expect(f.levels.rite).toBe(1)
    expect(f.charge).toBe(100)
    expect(f.ponder).toBe('devotion') // The next eligible project starts after 15 idle seconds.
  })

  it('requires the longer prayer tiers, qualified leaders and Age II', () => {
    const { w, f, temple, worker, assign, ponder } = settlement()
    const d = worker()
    assign(d, temple)
    step(w, 32 * 20)
    // Measure uninterrupted work so rest and travel do not enter the rate calculation.
    d.infinite = true
    for (const id of ['seats', 'spawn']) {
      for (const [tier, cost] of [243, 729, 1944].entries()) {
        f.age = tier === 2 ? 2 : 1
        d.level = tier + 1
        expect(ponder(id)).toBe('')
        const rate = [1, 1.5, 2][tier]
        step(w, (20 * cost) / rate - 1)
        expect(f.levels[id] ?? 0).toBe(tier)
        step(w)
        expect(f.levels[id]).toBe(tier + 1)
        if (id === 'seats') expect(slots(w, temple)).toBe(6 + tier * 2)
        if (tier === 1) expect(ponder(id)).toMatch(/Age II/)
      }
      expect(ponder(id)).toBeTruthy()
    }
  })

  it('spends stored crystals once, even if the blessing is switched before a tick', () => {
    const { w, f, temple, worker, build, assign, ponder, advance } = settlement()
    const lead = worker()
    assign(lead, temple)
    advance(16)
    f.age = 2
    f.gift = 'alchemy'
    f.levels.revelation = 1
    lead.level = 3
    expect(ponder('haste')).toMatch(/Orange/)
    f.levels.orange = 1
    build('orangePlant').inv.Orange = 3
    expect(ponder('haste')).toMatch(/Store/)
    temple.inv.Orange = 3
    expect(ponder('haste')).toBe('')
    expect(temple.inv.Orange).toBe(0)
    expect(ponder('gate')).toBe('')
    expect(ponder('haste')).toBe('')
    expect(f.progress.haste).toBe(0)
    const copy = decodeSnapshot(encodeSnapshot(w)).world
    step(copy, 430 * 20) // 729 points at two per second plus a sleep cycle.
    expect(copy.factions.p.levels.haste).toBe(1)
    expect(ponder('renewal')).toMatch(/level IV/)
  })
})

describe('science', () => {
  it('pools work across halls with fallback projects and personal assignments', () => {
    const { w, f, temple, worker, build, assign, release, research, act, advance } = settlement()
    expect(research('copper')).toBeTruthy()
    const hall = build('hall'),
      other = build('hall')
    const a = worker(),
      b = worker(),
      c = worker()
    assign(worker(), temple)
    assign(a, hall)
    assign(b, hall)
    assign(c, other)
    advance(19)
    expect(research('ice')).toMatch(/Age II/)
    expect(research('spawn')).toBeTruthy()
    expect(research('university')).toMatch(/Copper/)
    expect(research('copper')).toBe('')
    expect(act('research', { target: other.id, id: 'copper' })).toBe('')
    advance(90)
    expect(f.progress.copper).toBe(270)
    release(c)
    expect(scienceRate(w)).toBe(2)
    advance(67.5)
    expect(f.levels.copper).toBe(1)
    expect(hall.project).toBeUndefined()
    expect(other.project).toBeUndefined()
    f.levels.education = f.levels.university = 1
    a.level = 2
    expect(research('industrial')).toBe('')
    expect(act('research', { target: hall.id, id: 'science', slot: 'fallback' })).toBe('')
    advance(10)
    expect(f.progress.science).toBe(10)
    expect(f.progress.industrial).toBe(10)
    const override = (actor: Entity, id: string) => act('research', { target: hall.id, actor: actor.id, id })
    expect(override(b, 'industrial')).toMatch(/level II/)
    expect(override(c, 'science')).toBeTruthy()
    expect(override(a, 'science')).toBe('')
    advance(55.75)
    expect(f.levels.science).toBe(1)
    expect(hall.fallback).toBeUndefined()
    expect(a.override).toBeUndefined()
    advance(10)
    expect(f.progress.industrial).toBe(22.5)
    expect(projects(w, 'research').find((p) => p.id === 'industrial')?.rate).toBe(1.25)
  })

  it('retains basic projects in both branches and enforces local hall and upgrade gates', () => {
    const { w, f, temple, worker, build, assign, research, act, advance } = settlement()
    const hall = build('hall'),
      other = build('hall')
    assign(worker(), temple)
    const dot = worker()
    assign(dot, hall)
    dot.level = 2
    f.levels.industrial = 1
    expect(research('speed')).toMatch(/Industrial/)
    hall.branch = 'industrial'
    expect(research('mastery')).toMatch(/speed/)
    expect(research('speed')).toBe('')
    advance(585) // Conversion, 486 seconds of research and a sleep cycle.
    expect(f.levels.speed).toBe(1)
    expect(research('speed')).toMatch(/Age II/)
    expect(research('mastery')).toBe('')
    expect(research('copper')).toBe('')
    f.age = 2
    f.levels.military = 1
    other.branch = 'military'
    expect(research('station')).toMatch(/Military/)
    expect(act('research', { target: other.id, id: 'station' })).toBe('')
    expect(act('research', { target: other.id, id: 'copper' })).toBe('')
    expect(act('research', { target: other.id, id: 'yield' })).toMatch(/Industrial/)
    expect(research('speed')).toMatch(/Store/)
    temple.inv.Orange = 3
    expect(research('speed')).toBe('')
    expect(research('speed')).toBe('')
    expect(temple.inv.Orange).toBe(0)
    advance(10)
    expect(f.progress.speed).toBe(0)
    dot.level = 3
    advance(10)
    expect(dot.growth?.ranks.research).toBe(1)
    expect(f.progress.speed).toBe(10.5)
    expect(projects(w, 'research', hall).find((p) => p.id === 'speed')?.level).toBe(3)
  })
})

describe('school attendance', () => {
  it('keeps carried goods and lets students attend class when every store is full', () => {
    const { temple, worker, build, assign, advance } = settlement()
    temple.inv = { Fe: 40 }
    const d = worker()
    d.inv = { O: 4 }
    expect(assign(d, build('workerSchool'))).toBe('')
    advance(95)
    expect(d.level).toBe(2)
    expect(d.inv).toEqual({ O: 4 })
    expect(temple.inv).toEqual({ Fe: 40 })
    temple.inv.Fe = 36
    advance(5)
    expect(temple.inv).toEqual({ Fe: 36, O: 4 })
    expect(d.inv).toEqual({})
  })

  it('pauses worker jobs, retains partial study, upgrades timing and gates advanced levels', () => {
    const { w, f, worker, build, assign, act, release, advance } = settlement()
    const d = worker(),
      school = build('workerSchool')
    d.task = { kind: 'move', x: -100, y: 0, manual: true }
    expect(assign(d, build('university'))).toMatch(/scientist/)
    expect(assign(d, school)).toBe('')
    expect(d.dotType).toBe('worker')
    expect(d.task).toBeUndefined()
    expect(assign(worker(), school)).toBeTruthy()
    expect(act('move', { actor: d.id, x: 0, y: 0 })).toBeTruthy()
    advance(10)
    const fraction = trainingFraction(d)
    expect(fraction).toBeGreaterThan(0.5)
    expect(fraction).toBeLessThan(2 / 3)
    const copy = decodeSnapshot(encodeSnapshot(w)).world
    step(copy, 27 * 20)
    expect(copy.entities[d.id].level).toBe(2)
    expect(copy.entities[d.id].x).toBe(-100)
    release(d)
    advance(5)
    expect(trainingFraction(d)).toBe(fraction)
    school.improvements = { seats: 1, tuition: 2 }
    expect(slots(w, school)).toBe(2)
    expect(trainingSeconds(d, school)).toBe(6)
    expect(assign(d, school)).toBe('')
    advance(14)
    expect(d.post).toBeUndefined()
    expect(d.level).toBe(2)
    expect(assign(d, school)).toMatch(/Age II/)
    f.age = 2
    f.gift = 'scholar'
    school.improvements.seats = 2
    expect(slots(w, school)).toBe(5)
    expect(assign(d, school)).toBe('')
    advance(16)
    expect(d.level).toBe(3)
    expect(assign(d, school)).toBe('')
    advance(16)
    expect(d.level).toBe(4)
    expect(assign(d, school)).toMatch(/Maximum/)
  })

  it('requires course research and limits trade courses to the chosen specialty', () => {
    const { w, f, worker, build, act } = settlement()
    const school = build('workerSchool')
    const students = []
    for (const [course,path] of Object.entries({craft:'artisan', mining:'prospector', hauling:'porter'})) {
      const d = worker()
      d.level = 2
      students.push(d)
      const enroll = () => act('assign', { actor: d.id, target: school.id, course })
      expect(enroll()).toMatch(/Research/)
      f.levels[course] = 1
      expect(enroll()).toMatch(/specialty/)
      expect(act('career', {actor:d.id, path, confirm:true})).toBe('')
      expect(enroll()).toBe('')
      d.seated = true
      step(w, 7.5 * 20 - 1)
      expect(d.training?.course).toBe(course)
      step(w)
      expect(enroll()).toMatch(/completed/)
    }
    expect(students.map((d) => d.courses)).toEqual([['craft'], ['mining'], ['hauling']])
    expect(capacity(w, students[2])).toBe(10)
    expect(act('assign', { actor: students[2].id, target: school.id, course:'craft' })).toMatch(/Locked by Porter/)
  })

  it('takes scholars and priests off duty and sends graduates back to an available seat', () => {
    const { w, f, temple, worker, build, assign, research, advance } = settlement()
    const hall = build('hall'),
      school = build('university'),
      chapel = build('faithSchool')
    const a = worker(),
      b = worker()
    assign(a, temple)
    assign(b, hall)
    expect(research('copper')).toBe('')
    advance(19)
    const initial = f.progress.copper
    expect(assign(a, chapel)).toBe('')
    expect(assign(b, school)).toBe('')
    advance(7.5)
    expect(manaRate(w)).toBe(0)
    expect(scienceRate(w)).toBe(0)
    expect(f.progress.copper).toBe(initial)
    expect(assign(worker(), hall, 0)).toBe('')
    advance(35)
    expect(b.post).toBe(hall.id)
    expect(b.seat).toBe(1)
    expect(b.level).toBe(2)
    expect(a.post).toBe(temple.id)
    expect(a.level).toBe(2)
    expect(manaRate(w)).toBe(1.5)
    expect(scienceRate(w)).toBe(2)
  })
})
