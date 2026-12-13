import { expect, it } from 'vitest'
import { enemyAttack, fieldCast, marchSpell, soldierAttack } from '../src/battle'
import { destination } from '../src/campaign'
import { crucibleForecast } from '../src/crucible'
import { workPanel } from '../src/workUI'
import type { Growth } from '../src/growth'
import { fieldEffect, maxHealth, soldierStats } from '../src/military'
import { type Encounter, spawn } from '../src/model'
import { casterPanel } from '../src/outpostPanels'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

const growth = (ranks: Growth['ranks']): Growth =>
  ({ ranks, ap: {}, ticks: {}, recent: {}, saved: 0, active: 0, last: [] })

function encounter() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.age = 2
  f.gift = 'scholar'
  f.autoSpawn = false
  f.levels = { military: 1, station: 1, militarySchool: 1, doctrine: 1, outpost: 1 }
  const base = { owner: 'p', home: f.temple, x: 100, y: 0 }
  const station = spawn(w, { ...base, kind: 'building', type: 'station', improvements: { outpost: 1 } })
  const member = { ...base, kind: 'dot' as const, post: station.id, seated: true }
  const d = spawn(w, { ...member, dotType: 'military', seat: 0 })
  const c = spawn(w, { ...member, dotType: 'faith', seat: 8, level: 3, pouch: { Purple: 5, Lime: 5 } })
  const ruin = spawn(w, { kind: 'landmark', x: 650, y: 0, type: 'ruin', hp: 480, seen: true })
  const fight: Encounter = { units: [d.id], support: [c.id], ruin: ruin.id, escorts: [60], engagedAt: 0 }
  return { w, f, d, c, ruin, fight, member }
}

it('credits one successful strike including splash, with growth applied after training', () => {
  const { w, d, fight, ruin } = encounter()
  d.level = 2
  d.militaryRanks = { masteryArms: 1, conditioning: 1, sweep: 1 }
  d.growth = growth({ attack: 1, hp: 1 })
  expect(maxHealth(d)).toBe(136.5)
  expect(soldierStats(w, d).damage).toBe(5.775)
  for (let i = 0; i < 19; i++) soldierAttack(w, fight, ruin, d)
  expect(d.growth.ap).toEqual({})
  soldierAttack(w, fight, ruin, d)
  expect(fight.escorts![0]).toBeCloseTo(60 - 5.775 * 0.9)
  expect(ruin.hp).toBeCloseTo(480 - 5.775 * 0.9 * 0.25)
  expect(d.growth.ap).toEqual({ fighting: 1 })
})

it('resists only the wave component of an incoming hit and credits each injured dot once', () => {
  const { w, d, c, fight, ruin } = encounter()
  d.growth = growth({ defense: 5 })
  c.growth = growth({ defense: 2 })
  w.tick = 20
  enemyAttack(w, fight, ruin, [d], [c])
  expect(d.hp).toBe(91)
  expect(c.growth.ap).toEqual({})
  w.tick = 80
  enemyAttack(w, fight, ruin, [d], [c])
  expect(d.hp).toBe(91 - 9 - 3)
  expect(c.hp).toBeCloseTo(96.4)
  expect(d.growth.ap).toEqual({ fighting: 2 })
  expect(c.growth.ap).toEqual({ fighting: 1 })
})

it('counts one cast and one hit across multiple targets and conserves crystals through cooldowns', () => {
  const { w, c, fight, ruin } = encounter()
  c.fieldSpells = ['violetBurst', 'violetBolt']
  c.growth = growth({ magic: 2, efficiency: 5 })
  c.pouch!.Purple = 0
  fieldCast(w, fight, ruin, c, [c])
  expect(c.growth.ap).toEqual({})
  expect(c.growth.saved).toBe(0)
  c.pouch!.Purple = 5
  fieldCast(w, fight, ruin, c, [c])
  expect(ruin.hp).toBeCloseTo(480 - 32 * 1.12)
  expect(fight.escorts![0]).toBeCloseTo(60 - 32 * 1.12)
  expect(c.growth.ap).toEqual({ fighting: 1, magic: 1 })
  expect(c.pouch!.Purple).toBe(2)
  fieldCast(w, fight, ruin, c, [c])
  expect(c.growth.saved).toBe(75)
  w.tick = 20
  fieldCast(w, fight, ruin, c, [c])
  expect(c.growth.ap).toEqual({ fighting: 2, magic: 2 })
  expect(c.pouch!.Purple).toBe(2)
  expect(c.growth.saved).toBe(0)
  expect(fight.escorts![0]).toBeCloseTo(60 - 50 * 1.12)
})

it('credits a march buff once, then amplifies both healing spells using caster defense', () => {
  const { w, d, c, fight, ruin } = encounter()
  c.career = 'pilgrimage'
  c.fieldSpells = ['swift', 'ray', 'renewalCircle']
  c.growth = growth({ defense: 2 })
  delete fight.engagedAt
  marchSpell(w, fight, ruin, [c])
  marchSpell(w, fight, ruin, [c])
  expect(c.growth.ap).toEqual({ magic: 1 })
  w.tick = fight.engagedAt = 20
  d.hp = 10
  fieldCast(w, fight, ruin, c, [d, c])
  expect(d.hp).toBeCloseTo(49.6)
  expect(fieldEffect('ray', c)).toContain('39.6 HP')
  expect(casterPanel(w, c, true)).toContain('Mending Ray · Restore 39.6 HP')
  c.hp = 65
  w.tick += 20
  fieldCast(w, fight, ruin, c, [d, c])
  expect(d.hp).toBeCloseTo(76)
  expect(c.hp).toBeCloseTo(91.4)
  expect(c.growth.ap).toEqual({ magic: 3 })
  expect(d.growth).toBeUndefined()
})

it('banks intelligence only on class completion even for a soldier', () => {
  const { w, d, member } = encounter()
  const school = spawn(w, { kind: 'building', type: 'militarySchool', owner: 'p', home: member.home, x: 100, y: 0 })
  expect(command(w, 'assign', { actor: d.id, target: school.id, course: 'level' })).toBe('')
  d.seated = true
  step(w, 299)
  expect(d.growth?.ap.intelligence).toBeUndefined()
  step(w, 2)
  expect(d.growth?.ap).toEqual({ intelligence: 1 })
})

function crucible() {
  const { w, f, d, member } = encounter()
  const site = destination(w, 'crucible')
  site.seen = true
  const squad = [d, ...[1, 2, 3].map((seat) => spawn(w, { ...member, dotType: 'military', seat }))]
  for (const s of squad) Object.assign(s, { x: site.x, y: site.y })
  f.work!.blueprint = 'exchange'
  const order = (op: string) => command(w, 'work', { op, site: 'crucible', path: 'expedition' })
  return { w, f, work: f.work!, site, d, squad, order }
}

it('credits damage milestones in a Crucible expedition, preserving partial intervals across saves', () => {
  const { w, d, squad, order } = crucible()
  expect(order('found')).toBe('')
  step(w, 19)
  expect(d.growth).toBeUndefined()
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy, 182)
  expect(copy.entities[d.id].growth?.recent).toEqual({ hit: 10 })
  expect(copy.entities[squad[1].id].growth?.recent).toEqual({ hit: 10 })
})

it('telegraphs pulses, punishes unprepared parties and resolves the trained squad faster', () => {
  const { w, site, squad, work, order } = crucible()
  expect(crucibleForecast(w, site, squad)).toMatchObject({ seconds: 45, pulses: 5, minimumHP: 0 })
  expect(workPanel(w, false)).toContain('Brace or train to survive')
  expect(order('found')).toBe('')
  step(w, 119)
  expect(order('brace')).toBeTruthy()
  step(w)
  expect(workPanel(w, false)).toContain('Brace · 75% less damage')
  step(w, 40)
  expect(squad.map(d => d.hp)).toEqual([80, 80, 80, 80])
  expect(order('brace')).toBeTruthy()
  step(w, 640)
  expect(work.jobs).toHaveLength(0)
  expect(work.sites.crucible.open).toBe(false)
  expect(squad.every(d => d.returningHome)).toBe(true)

  const trained = crucible()
  trained.f.levels.tactics = 2
  expect(crucibleForecast(trained.w, trained.site, trained.squad)).toMatchObject({ seconds: 30, pulses: 3, minimumHP: 40 })
  expect(trained.order('found')).toBe('')
  step(trained.w, 600)
  expect(trained.work.sites.crucible.open).toBe(true)
  expect(trained.d.hp).toBe(40)
  expect(trained.d.growth?.ap.fighting).toBe(45)

  const tired = crucible()
  tired.d.energy = 30
  expect(crucibleForecast(tired.w, tired.site, tired.squad)?.exhausted).toBe(true)
  expect(tired.order('found')).toBe('')
  step(tired.w, 31)
  expect(tired.work.jobs).toHaveLength(0)
  expect(tired.squad.every(d => !d.mission)).toBe(true)
})

it('saves the pending brace and charges exactly a second of attacks, including a last-tick brace', () => {
  const { w, d, order } = crucible()
  expect(order('found')).toBe('')
  step(w, 159)
  expect(order('brace')).toBe('')
  expect(order('brace')).toBeTruthy()
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy)
  expect(copy.entities[d.id].hp).toBe(95)
  expect(decodeSnapshot(encodeSnapshot(copy)).world.factions.p.work!.jobs[0].braceTicks).toBe(19)
  step(copy, 759)
  expect(copy.factions.p.work!.sites.crucible.open).toBe(false)
  step(copy)
  expect(copy.factions.p.work!.sites.crucible.open).toBe(true)
  expect(copy.entities[d.id].hp).toBe(15)
})

it('keeps per-deposit credit after two identical recalls and a save, capped at one clean win', () => {
  const { w, site, order, squad, work } = crucible()
  for (let i = 0; i < 2; i++) {
    expect(order('found')).toBe('')
    step(w, 120)
    expect(order('brace')).toBe('')
    step(w, 763)
    expect(work.jobs[0].progress).toBeCloseTo(690.4)
    expect(order('cancel')).toBe('')
    expect(site.crucibleCredit).toBe(43)
    for (const d of squad) {
      expect(d.growth?.ap.fighting).toBe(43)
      Object.assign(d, { hp: 100, returningHome: false, seated: true })
    }
  }
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  expect(command(copy, 'work', { op: 'found', site: 'crucible', path: 'expedition' })).toBe('')
  step(copy, 120)
  expect(command(copy, 'work', { op: 'brace', site: 'crucible' })).toBe('')
  step(copy, 800)
  for (const d of squad) expect(copy.entities[d.id].growth?.ap.fighting).toBe(45)
})

it('grandfathers an active revision 8 encounter and rejects malformed pulse state', () => {
  const { w, site, order, d, work } = crucible()
  expect(order('found')).toBe('')
  step(w, 120)
  w.revision = 8
  delete site.crucibleCredit
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  expect(copy.entities[site.id].crucibleCredit).toBe(6)
  expect(copy.factions.p.work!.jobs[0].legacyCrucible).toBe(true)
  step(copy, 40)
  expect(copy.entities[d.id].hp).toBeUndefined()
  step(copy, 50)
  expect(copy.entities[d.id].hp).toBe(82)
  w.revision = 9
  work.jobs[0].braceTicks = 21
  expect(() => encodeSnapshot(w)).toThrow(/Great Work/)
})
