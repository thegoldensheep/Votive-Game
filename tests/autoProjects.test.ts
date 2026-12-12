import { expect, it } from 'vitest'
import { science, faith } from '../src/curriculum'
import { log, spawn, type Entity } from '../src/model'
import { projectList, projectNotice, projectSummary } from '../src/projectPanels'
import { scientistProject } from '../src/progression'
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

it('saves independent countdowns, then starts and reports simultaneous projects after 30 game seconds', () => {
  const { w, f, temple, hall, staff, finishCopper } = settlement()
  const lab = hall()
  staff(temple)
  staff(lab)
  lab.project = 'copper'
  f.ponder = 'revelation'
  f.progress.revelation = faith.revelation.costs[0] - 0.05
  f.progress.education = science.education.costs[0] - 1
  finishCopper()
  expect(projectSummary(w, temple)).toContain('30s')
  expect(projectList(w, 'research', lab.id)).toContain('30s')
  step(w, 599)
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

it('does not start on an initially idle post, an explicit pause, or after a manual selection', () => {
  const { w, f, temple, hall, staff, finishCopper } = settlement()
  const first = hall(), second = hall(), third = hall(), untouched = hall()
  staff(temple)
  const scientist = staff(first)
  for (const h of [second, third, untouched]) staff(h)
  first.project = second.project = third.project = 'copper'
  finishCopper()
  step(w, 599)
  expect(command(w, 'research', { target: first.id, actor: scientist.id, id: 'university' })).toBe('')
  expect(command(w, 'research', { target: second.id, id: '' })).toBe('')
  expect(command(w, 'research', { target: third.id, id: 'rite' })).toBeTruthy()
  step(w)
  expect(scientist.override).toBe('university')
  expect(first.project).toBeUndefined()
  expect(second.project).toBe('')
  expect(third.project).toBe('science')
  expect(untouched.project).toBeUndefined()
  expect(f.ponder).toBe('')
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
  step(w, 600)
  expect([a.project, b.project, f.ponder]).toEqual(['university', 'university', ''])
  expect(w.events.some((e) => e.kind === 'autoProject')).toBe(false)
})

it('fills a vacant junior slot while preserving productive main, fallback and individual choices', () => {
  const { w, f, hall, staff, finishCopper } = settlement()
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
  expect(c.autoProjectAt).toBe(w.tick + 600)
  step(w, 600)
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
  step(w, 600)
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
  step(w, 600)
  expect(lab.autoProjectAt).toBe(w.tick + 100)
  staff(lab)
  step(w, 99)
  expect(lab.project).toBeUndefined()
  step(w)
  expect(lab.project).toBe('education')
})

it('never buys crystal unlocks or bypasses local requirements, but resumes paid projects', () => {
  const { w, f, temple, hall, staff, finishCopper } = settlement()
  const lab = hall()
  const dot = staff(lab)
  f.age = 2
  f.gift = 'alchemy'
  for (const [id, def] of Object.entries(science)) f.levels[id] = def.costs.length
  delete f.levels.copper
  delete f.levels.station
  f.levels.speed = 1
  lab.branch = 'industrial'
  lab.project = 'copper'
  temple.inv.Orange = 6
  dot.level = 3
  finishCopper()
  step(w, 600)
  expect(lab.project).toBeUndefined()
  expect(temple.inv.Orange).toBe(6)
  f.progress.speed = 0
  dot.level = 2
  step(w, 100)
  expect(lab.project).toBeUndefined()
  dot.level = 3
  step(w, 100)
  expect(lab.project).toBe('speed')
  expect(temple.inv.Orange).toBe(6)
  expect(w.events.filter((e) => e.kind === 'autoProject')).toHaveLength(1)
})

it('rejects invalid saved countdowns and timers on non-project entities', () => {
  const { w, temple, staff } = settlement()
  const d = staff(temple)
  for (const deadline of [w.tick, w.tick + 601, w.tick + 1.5]) {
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
