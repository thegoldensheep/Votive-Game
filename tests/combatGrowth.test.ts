import { expect, it } from 'vitest'
import { enemyAttack, fieldCast, marchSpell, soldierAttack } from '../src/battle'
import { destination } from '../src/campaign'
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

it('credits whole strikes in a Crucible expedition, preserving partial intervals across saves', () => {
  const { w, f, d, member } = encounter()
  const site = destination(w, 'crucible')
  const squad = [d, ...[1, 2, 3].map((seat) => spawn(w, { ...member, dotType: 'military', seat }))]
  for (const s of squad) Object.assign(s, { x: site.x, y: site.y })
  f.work!.blueprint = 'exchange'
  expect(command(w, 'work', { op: 'found', site: 'crucible', path: 'expedition' })).toBe('')
  step(w, 19)
  expect(d.growth).toBeUndefined()
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy, 182)
  expect(copy.entities[d.id].growth?.recent).toEqual({ hit: 10, hurt: 1 })
  expect(copy.entities[squad[1].id].growth?.recent).toEqual({ hit: 10 })
})
