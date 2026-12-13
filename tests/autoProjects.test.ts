import { scientistCourses } from '../src/university'
import { expect, it } from 'vitest'
import { science, faith } from '../src/curriculum'
import { log, spawn, type Entity } from '../src/model'
import { projectList, projectNotice, projectSummary } from '../src/projectPanels'
import { crystalNeeds, scientistProject } from '../src/progression'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

function settlement() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  const temple = w.entities[f.temple]
  const base = { owner: 'p', home: f.temple, x: 0, y: 0 }
  const hall = () => spawn(w, { ...base, kind: 'building', type: 'hall', name: 'Science Hall' })
  const staff = (post: Entity, seat = 0) => spawn(w, {
    ...base, kind: 'dot', post: post.id, seat, seated: true,
    dotType: post === temple ? 'faith' : 'scientist',
  })
  function finishCopper() {
    f.progress.copper = science.copper.costs[0] - 0.05
    step(w)
  }
  return { w, f, temple, hall, staff, finishCopper }
}

it('saves independent countdowns, then starts and reports simultaneous projects after 15 game seconds', () => {
  const { w, f, temple, hall, staff, finishCopper } = settlement()
  const lab = hall()
  staff(temple)
  staff(lab)
  lab.project = 'copper'
  f.ponder = 'revelation'
  f.progress.revelation = faith.revelation.costs[0] - 0.05
  f.progress.education = science.education.costs[0] - 1
  finishCopper()
  expect(projectSummary(w, temple)).toContain('15s')
  expect(projectList(w, 'research', lab.id)).toContain('15s')
  step(w, 299)
  expect(f.ponder).toBe('')
  expect(lab.project).toBeUndefined()
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy)
  expect(copy.factions.p.ponder).toBe('devotion')
  expect(copy.entities[lab.id].project).toBe('science')
  expect(copy.factions.p.progress.education).toBe(f.progress.education)
  expect(copy.factions.p.focus).toBeUndefined()
  expect(copy.entities[lab.id].autoProjectAt).toBeUndefined()
  expect(copy.entities[temple.id].autoProjectAt).toBeUndefined()
  expect(copy.events.filter((e) => e.kind === 'autoProject').map((e) => e.target)).toEqual([lab.id, temple.id])
  log(copy, 'Unrelated event')
  expect(projectNotice(copy)).toBe(
    'Temple automatically started Devotion I · Science Hall 1 automatically started Scientific methods I',
  )
  step(copy)
  expect(projectNotice(copy)).toBe('')
  expect(copy.factions.p.progress.science).toBeGreaterThan(0)
})

it('starts initially idle posts while respecting an explicit pause and a manual selection', () => {
  const { w, f, temple, hall, staff, finishCopper } = settlement()
  const first = hall(), second = hall(), third = hall(), untouched = hall()
  staff(temple)
  const scientist = staff(first)
  for (const h of [second, third, untouched]) staff(h)
  first.project = second.project = third.project = 'copper'
  finishCopper()
  step(w, 299)
  expect(command(w, 'research', { target: first.id, actor: scientist.id, id: 'university' })).toBe('')
  expect(command(w, 'research', { target: second.id, id: '' })).toBe('')
  expect(command(w, 'research', { target: third.id, id: 'rite' })).toBeTruthy()
  step(w)
  expect(scientist.override).toBe('university')
  expect(first.project).toBeUndefined()
  expect(second.project).toBe('')
  expect(third.project).toBe('science')
  expect(untouched.project).toBe('science')
  expect(f.ponder).toBe('revelation')
  expect([first, second, third, untouched, temple].every((p) => !p.autoProjectAt)).toBe(true)
})

it('respects manual all-halls orders and a changed temple choice even if paused before the deadline', () => {
  const { w, f, temple, hall, staff, finishCopper } = settlement()
  const a = hall(), b = hall()
  staff(a)
  staff(b)
  staff(temple)
  f.ponder = 'revelation'
  f.progress.revelation = faith.revelation.costs[0] - 0.05
  a.project = b.project = 'copper'
  finishCopper()
  expect(command(w, 'research', { all: true, id: 'university' })).toBe('')
  expect(command(w, 'ponder', { id: 'spawn' })).toBe('')
  expect(command(w, 'ponder', { id: '' })).toBe('')
  step(w, 300)
  expect([a.project, b.project, f.ponder]).toEqual(['university', 'university', ''])
  expect(w.events.some((e) => e.kind === 'autoProject')).toBe(false)
})

it('fills a vacant junior slot while preserving productive main, fallback and individual choices', () => {
  const { w, f, hall, staff, finishCopper } = settlement()
  for (const id of scientistCourses) f.levels[id] = 1
  const a = hall(), b = hall(), c = hall()
  f.levels.education = f.levels.university = 1
  a.project = 'industrial'
  a.fallback = 'copper'
  const senior = staff(a)
  senior.level = 2
  const junior = staff(a, 1)
  b.project = 'copper'
  b.fallback = 'science'
  const covered = staff(b)
  c.project = 'copper'
  const independent = staff(c)
  independent.level = 2
  independent.override = 'industrial'
  const peer = staff(c, 1)
  finishCopper()
  expect(b.autoProjectAt).toBeUndefined()
  expect(c.autoProjectAt).toBe(w.tick + 300)
  step(w, 300)
  expect(a.fallback).toBe('science')
  expect(scientistProject(w, junior)).toBe('science')
  expect(scientistProject(w, senior)).toBe('industrial')
  expect(scientistProject(w, covered)).toBe('science')
  expect(scientistProject(w, independent)).toBe('industrial')
  expect(scientistProject(w, peer)).toBe('science')
})

it('waits for a returning worshipper even when a level I blessing is otherwise unlocked', () => {
  const { w, f, temple, staff } = settlement()
  const worshipper = staff(temple)
  f.ponder = 'revelation'
  f.progress.revelation = faith.revelation.costs[0] - 0.05
  step(w)
  expect(command(w, 'release', { actor: worshipper.id })).toBe('')
  step(w, 300)
  expect(f.ponder).toBe('')
  expect(temple.autoProjectAt).toBe(w.tick + 100)
  expect(command(w, 'assign', { actor: worshipper.id, target: temple.id })).toBe('')
  step(w, 100)
  expect(f.ponder).toBe('devotion')
})

it('retries after missing staff and uses curriculum order to break equal-cost ties', () => {
  const { w, f, hall, staff, finishCopper } = settlement()
  const lab = hall()
  const dot = staff(lab)
  dot.override = 'copper'
  f.levels.science = 1
  finishCopper()
  expect(command(w, 'release', { actor: dot.id })).toBe('')
  step(w, 300)
  expect(lab.autoProjectAt).toBe(w.tick + 100)
  staff(lab)
  step(w, 99)
  expect(lab.project).toBeUndefined()
  step(w)
  expect(lab.project).toBe('education')
})

it('waits for qualified staff and charges a shared automatic unlock only once', () => {
  const { w, f, temple, hall, staff, finishCopper } = settlement()
  const lab = hall(), second = hall()
  const dot = staff(lab), peer = staff(second)
  f.age = 2
  f.gift = 'alchemy'
  for (const [id, def] of Object.entries(science)) f.levels[id] = def.costs.length
  delete f.levels.copper
  delete f.levels.station
  f.levels.speed = 1
  lab.branch = second.branch = 'industrial'
  lab.project = second.project = 'copper'
  temple.inv.Orange = 6
  dot.level = peer.level = 2
  finishCopper()
  step(w, 300)
  expect(lab.project).toBeUndefined()
  expect(temple.inv.Orange).toBe(6)
  dot.level = peer.level = 3
  step(w, 99)
  expect(lab.project).toBeUndefined()
  step(w)
  expect([lab.project, second.project]).toEqual(['speed', 'speed'])
  expect(temple.inv.Orange).toBe(3)
  expect(f.progress.speed).toBe(0)
  expect(w.events.filter((e) => e.text.includes('spent 3 Orange crystals'))).toHaveLength(1)
  expect(projectNotice(w)).toContain('Processing speed II · spent 3 Orange crystals')
})

it('rejects invalid saved countdowns and timers on non-project entities', () => {
  const { w, temple, staff } = settlement()
  const d = staff(temple)
  for (const deadline of [w.tick, w.tick + 301, w.tick + 1.5]) {
    temple.autoProjectAt = deadline
    expect(() => encodeSnapshot(w)).toThrow(/automatic project timer/)
  }
  delete temple.autoProjectAt
  d.autoProjectAt = w.tick + 300
  expect(() => encodeSnapshot(w)).toThrow(/automatic project timer/)
})

it('skips an unpaid spell and can resume one with a previously paid fee', () => {
  const { w, f, temple, staff } = settlement()
  f.age = 2
  f.gift = 'scholar'
  const d = staff(temple)
  d.level = 3
  for (const [id, def] of Object.entries(faith)) f.levels[id] = def.costs.length
  delete f.levels.haste
  delete f.levels.bolt
  f.levels.orange = f.levels.purple = 1
  temple.inv.Orange = 3
  f.progress.bolt = 0
  temple.autoProjectAt = w.tick + 1
  step(w)
  expect(f.ponder).toBe('bolt')
  expect(temple.inv.Orange).toBe(3)
})

it('uses the cheapest affordable blessing with curriculum order as the tiebreaker', () => {
  const { w, f, temple, staff } = settlement()
  f.age = 2
  f.gift = 'scholar'
  staff(temple).level = 4
  for (const [id, def] of Object.entries(faith)) f.levels[id] = def.costs.length
  for (const id of ['fleetfoot', 'haste', 'bolt', 'renewal']) delete f.levels[id]
  f.levels.orange = f.levels.purple = f.levels.lime = 1
  temple.inv.Orange = 6
  temple.inv.Purple = 3
  step(w, 299)
  expect(crystalNeeds(w)).toEqual({})
  expect(f.ponder).toBe('')
  step(w)
  expect(f.ponder).toBe('haste')
  expect(temple.inv.Orange).toBe(3)
  expect(temple.inv.Purple).toBe(3)
  expect(projectNotice(w)).toContain('spent 3 Orange crystals')
})

it('pays for temporary work once, retains the queue and resumes it as soon as supplies arrive', () => {
  const { w, f, temple, staff } = settlement()
  f.age = 2
  f.gift = 'scholar'
  staff(temple).level = 3
  for (const [id, def] of Object.entries(faith)) f.levels[id] = def.costs.length
  delete f.levels.haste
  delete f.levels.bolt
  f.levels.orange = f.levels.purple = 1
  temple.inv.Orange = 3
  expect(command(w, 'queueProject', { target: temple.id, id: 'bolt', tier: 1 })).toBe('')
  step(w, 300)
  expect(temple.temporaryProject).toBe('haste')
  expect(f.progress.haste).toBe(0)
  expect(temple.inv.Orange).toBe(0)
  expect(crystalNeeds(w)).toEqual({ Purple: 3 })
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  const restored = copy.entities[f.temple]
  step(copy)
  expect(copy.factions.p.progress.haste).toBeGreaterThan(0)
  restored.inv.Purple = 3
  step(copy)
  expect(copy.factions.p.ponder).toBe('bolt')
  expect(restored.temporaryProject).toBeUndefined()
  expect(restored.inv.Purple).toBe(0)
  expect(crystalNeeds(copy)).toEqual({})
})

it('counts idle simulation ticks from the first seated contributor, including after reload', () => {
  const { w, f, temple, hall, staff } = settlement()
  const lab = hall()
  step(w, 450)
  expect([lab.autoProjectAt, temple.autoProjectAt]).toEqual([undefined, undefined])
  staff(temple)
  staff(lab)
  const loaded = decodeSnapshot(encodeSnapshot(w)).world
  step(loaded, 299)
  expect(loaded.factions.p.ponder).toBe('')
  expect(loaded.entities[lab.id].project).toBeUndefined()
  step(loaded)
  expect(loaded.factions.p.ponder).toBe('revelation')
  expect(loaded.entities[lab.id].project).toBe('science')
  expect(f.ponder).toBe('')
})

it('awards AP only for actual work, preserves research fractions and counts prayer at full mana', () => {
  const { w, f, temple, hall, staff } = settlement()
  const lab = hall()
  const scientist = staff(lab)
  const priest = staff(temple)
  f.levels.science = 1
  f.charge = 100
  lab.project = 'copper'
  step(w, 20)
  expect(f.charge).toBe(100)
  expect(f.progress.copper).toBe(1.25)
  expect(scientist.growth?.ap).toEqual({ intelligence: 1 })
  expect(priest.growth?.ap).toEqual({ magic: 1 })
  scientist.growth!.ranks.research = 1
  for (let i = 0; i < 20; ++i) projectList(w, 'research', lab.id)
  expect(scientist.growth?.ap).toEqual({ intelligence: 1 })
  expect(priest.growth?.ap).toEqual({ magic: 1 })
  step(w, 20)
  expect(f.progress.copper).toBe(1.25 + 1.3125)
  expect(command(w, 'projectAuto', { target: lab.id, enabled: false })).toBe('')
  step(w, 20)
  expect(scientist.growth?.ap).toEqual({ intelligence: 2 })
  expect(priest.growth?.ap).toEqual({ magic: 3 })
})

it('honors explicit Pause through reload, keeps assignments, and resumes immediately', () => {
  const { w, f, temple, hall, staff } = settlement()
  const lab = hall()
  const d = staff(lab)
  staff(temple)
  f.ponder = 'spawn'
  lab.project = 'education'
  lab.fallback = 'science'
  d.override = 'copper'
  step(w)
  for (const p of [temple, lab])
    expect(command(w, 'projectAuto', { target: p.id, enabled: false })).toBe('')
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy, 900)
  expect(copy.factions.p.progress).toEqual(f.progress)
  expect(projectSummary(copy, copy.entities[lab.id])).toContain('Resume projects')
  expect(projectList(copy, 'ponder')).toContain('Resume pondering')
  for (const p of [temple, lab])
    expect(command(copy, 'projectAuto', { target: p.id, enabled: true })).toBe('')
  step(copy)
  expect(copy.factions.p.progress.spawn).toBeGreaterThan(f.progress.spawn)
  expect(copy.factions.p.progress.copper).toBeGreaterThan(f.progress.copper)
  expect(copy.entities[lab.id]).toMatchObject({ project: 'education', fallback: 'science' })
  expect(command(w, 'projectAuto', { target: d.id, enabled: true })).toBeTruthy()
  expect(command(w, 'projectAuto', { target: lab.id, enabled: 1 })).toBeTruthy()
})

it('temporarily fills stalled hall and Temple work and returns to the selected projects immediately', () => {
  const { w, f, temple, hall, staff } = settlement()
  for (const id of scientistCourses) f.levels[id] = 1
  const lab = hall()
  const junior = staff(lab)
  const priest = staff(temple)
  Object.assign(f.levels, { education: 1, university: 1, science: 1, revelation: 1 })
  f.ponder = 'rite'
  lab.project = 'industrial'
  lab.fallback = 'science'
  step(w, 299)
  expect(lab.temporaryProject).toBeUndefined()
  expect(temple.temporaryProject).toBeUndefined()
  step(w)
  expect(projectNotice(w)).toContain('temporarily started')
  expect(lab.temporaryProject).toBe('copper')
  expect(temple.temporaryProject).toBe('devotion')
  expect(projectSummary(w, lab)).toContain('Temporary · Copper extraction')
  expect(projectList(w, 'ponder')).toContain('Temporary · Devotion I')
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  const progress = copy.factions.p.progress
  step(copy)
  expect(progress).toMatchObject({ devotion: 0.05, copper: 0.0625 })
  expect(copy.factions.p.ponder).toBe('rite')
  expect(copy.entities[lab.id]).toMatchObject({ project: 'industrial', fallback: 'science' })
  copy.entities[junior.id].level = copy.entities[priest.id].level = 2
  step(copy)
  expect(progress).toMatchObject({ devotion: 0.05, copper: 0.0625, industrial: 0.0625, rite: 0.075 })
  expect(copy.entities[temple.id].temporaryProject).toBeUndefined()
  expect(copy.entities[lab.id].temporaryProject).toBeUndefined()
})

it('retains a stalled selection when temporary work finishes, then waits a fresh 15s', () => {
  const { w, f, temple, hall, staff } = settlement()
  for (const id of scientistCourses) f.levels[id] = 1
  const lab = hall()
  staff(lab)
  staff(temple)
  f.levels.revelation = 1
  f.levels.education = f.levels.university = 1
  lab.project = 'industrial'
  f.ponder = 'rite'
  step(w, 300)
  f.progress.devotion = faith.devotion.costs[0] - 0.05
  f.progress.science = science.science.costs[0] - 0.05
  step(w)
  expect(temple.autoProjectAt).toBe(w.tick + 300)
  expect(lab.autoProjectAt).toBe(w.tick + 300)
  expect(f.ponder).toBe('rite')
  expect(lab.project).toBe('industrial')
  expect(lab.fallback).toBeUndefined()
  step(w, 300)
  expect(temple.temporaryProject).toBe('contemplation')
  expect(lab.temporaryProject).toBe('copper')
})

it('protects Keep stock, requests only the shortfall and buys on the five-second retry', () => {
  const { w, f, temple, hall, staff } = settlement()
  f.age = 2
  f.gift = 'alchemy'
  for (const [id, def] of Object.entries(science)) f.levels[id] = def.costs.length
  f.levels.storage = 2
  const lab = hall()
  lab.branch = 'industrial'
  staff(lab).level = 4
  temple.inv.Orange = 6
  temple.keep = { Orange: 1 }
  step(w, 300)
  expect(temple.inv.Orange).toBe(6)
  expect(projectList(w, 'research', lab.id)).toContain('1 more processed Orange crystal needed')
  expect(crystalNeeds(w)).toEqual({ Orange: 1 })
  expect(lab.autoProjectAt).toBe(w.tick + 100)
  temple.inv.Orange++
  expect(crystalNeeds(w)).toEqual({})
  step(w, 99)
  expect(lab.project).toBeUndefined()
  step(w)
  expect(lab.project).toBe('storage')
  expect(temple.inv.Orange).toBe(1)
  expect(projectNotice(w)).toContain('Storehouse capacity III · spent 6 Orange crystals')
})

it('preserves old countdowns up to 15 seconds and caps longer deadlines', () => {
  const { w, temple, hall } = settlement()
  const lab = hall()
  const json = JSON.parse(encodeSnapshot(w))
  json.world.revision = 2
  json.world.entities[temple.id].autoProjectAt = w.tick + 550
  json.world.entities[lab.id].autoProjectAt = w.tick + 42
  const copy = decodeSnapshot(JSON.stringify(json)).world
  expect(copy.entities[temple.id].autoProjectAt).toBe(w.tick + 300)
  expect(copy.entities[lab.id].autoProjectAt).toBe(w.tick + 42)
})

it('keeps productive individual assignments running while an unqualified peer gets temporary work', () => {
  const { w, f, hall, staff } = settlement()
  for (const id of scientistCourses) f.levels[id] = 1
  const lab = hall()
  const senior = staff(lab)
  const junior = staff(lab, 1)
  senior.level = 2
  senior.override = 'copper'
  f.levels.education = f.levels.university = 1
  lab.project = 'industrial'
  step(w, 300)
  expect(lab.temporaryProject).toBe('science')
  expect(scientistProject(w, senior)).toBe('copper')
  expect(scientistProject(w, junior)).toBe('science')
  expect(f.progress.copper).toBe(15)
  const before = f.progress.copper
  junior.level = 2
  step(w)
  expect(f.progress.industrial).toBeGreaterThan(0)
  expect(f.progress.copper).toBeGreaterThan(before)
  expect(lab.temporaryProject).toBeUndefined()
  expect(senior.override).toBe('copper')
})

it('can pause a pending countdown and wait indefinitely, even across a save', () => {
  const { w, f, temple, staff } = settlement()
  staff(temple)
  step(w, 299)
  expect(command(w, 'projectAuto', { target: temple.id, enabled: false })).toBe('')
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy, 1500)
  expect(copy.factions.p.ponder).toBe('')
  expect(copy.entities[f.temple].autoProjectAt).toBeUndefined()
  expect(command(copy, 'projectAuto', { target: temple.id, enabled: true })).toBe('')
  step(copy, 299)
  expect(copy.factions.p.ponder).toBe('')
  step(copy)
  expect(copy.factions.p.ponder).toBe('revelation')
})

it('has a worker physically stage the last crystals for idle pondering before spending them', () => {
  const { w, f, temple, staff } = settlement()
  f.age = 2
  f.gift = 'scholar'
  staff(temple).level = 3
  command(w, 'hold')
  for (const [id, def] of Object.entries(faith)) f.levels[id] = def.costs.length
  delete f.levels.bolt
  f.levels.purple = 1
  const own = { owner: 'p', home: f.temple, y: 0 }
  const plant = spawn(w, { ...own, kind: 'building', type: 'purplePlant', x: 250, inv: { Purple: 3 } })
  const worker = spawn(w, { ...own, kind: 'dot', x: -400 })
  step(w, 5)
  expect(worker.task).toMatchObject({ staging: 'research', source: plant.id, target: temple.id, quantity: 3 })
  expect(plant.inv.Purple).toBe(3)
  step(w, 295)
  expect(worker.inv.Purple).toBe(3)
  expect(f.ponder).toBe('')
  const restored = decodeSnapshot(encodeSnapshot(w)).world
  step(restored, 100)
  expect(restored.factions.p.ponder).toBe('bolt')
  expect(restored.entities[temple.id].inv.Purple).toBe(0)
  expect(restored.entities[worker.id].growth?.ap.strength).toBe(1)
  expect(restored.events.filter(e => e.text.includes('spent 3 Purple crystals'))).toHaveLength(1)
})
