import { expect, it } from 'vitest'
import { live, spawn } from '../src/model'
import { buildings } from '../src/data'
import { buildIssue, placement, plannedSites, schoolCapacity } from '../src/economy'
import { adjacentBlueprint, buildList } from '../src/industryPanels'
import { command, createWorld } from '../src/sim'

it('shows every placeable blueprint once and exposes each lock without enabling placement', () => {
  const w = createWorld()
  const panel = buildList(w)
  const tiles = [...panel.matchAll(/class="blueprint(?: locked)?"\s+aria-label="([^"]+)"/g)]
  const names = Object.entries(buildings).filter(([type]) => type !== 'temple').map(([, b]) => b.name)
  expect(tiles.map((tile) => tile[1]).sort()).toEqual(names.sort())
  expect(panel).toContain('Place Once')
  expect(panel).toContain('Place Multiple')
  const locked = buildList(w, 'copperPlant')
  expect(locked).toContain('Research Copper extraction first')
  expect(locked).toContain('View research')
  expect(locked).not.toContain('Place Once')
  w.factions.p.levels.copper = 1
  expect(buildList(w, 'copperPlant')).toContain('Place Multiple')
})

it('moves across roles and down the unlock stages, skipping missing cells', () => {
  expect(adjacentBlueprint('house', 'arrowright')).toBe('ironPlant')
  expect(adjacentBlueprint('copperPlant', 'arrowdown')).toBe('icePlant')
  expect(adjacentBlueprint('icePlant', 'arrowright')).toBe('hall')
  expect(adjacentBlueprint('faithSchool', 'arrowup')).toBe('university')
  expect(adjacentBlueprint('station', 'arrowright')).toBe('station')
})

it('previews queued sites with the same clearance as an actual build', () => {
  const w = createWorld()
  const p = { type: 'hall', x: -68, y: 20 }
  const planned = plannedSites([
    { type: 'build', p },
    { type: 'build', p: { ...p, type: 'unknown' } },
    { type: 'build', p: { ...p, x: 'NaN' } },
    { type: 'move', p },
  ])
  expect(planned).toHaveLength(1)
  expect(placement(w, 'house', p)).toBe('')
  const issue = placement(w, 'house', p, planned)
  expect(issue).toContain('Science Hall')
  expect(placement(w, 'house', { x: -8, y: -70 }, planned)).toBe('')
  expect(command(w, 'build', p)).toBe('')
  expect(placement(w, 'house', p)).toBe(issue)
})

it('reserves a single consecration even for a paused order', () => {
  const w = createWorld()
  const p = { type: 'faithSchool', x: -68, y: -153 }
  w.factions.p.levels.revelation = 1
  expect(buildList(w, p.type)).toContain('Consecrate site')
  w.factions.p.consecration = { x: p.x, y: p.y }
  const allowed = buildList(w, p.type)
  expect(allowed).toContain('Place Once')
  expect(allowed).not.toContain('Place Multiple')
  const planned = plannedSites([{ type: 'build', p }])
  expect(placement(w, p.type, p, planned)).toContain('already planned')
  expect(buildList(w, p.type, planned)).toContain('View plans')
  expect(command(w, 'build', p)).toBe('')
  expect(w.factions.p.consecration).toBeUndefined()
})

it('limits Worker Training Schools to pairs of living workers, including students and sleepers', () => {
  const w = createWorld()
  const f = w.factions.p
  f.levels.education = 1
  const type = 'workerSchool'
  const site = { type, x: -68, y: 20 }
  const worker = () => spawn(w, { kind: 'dot', owner: 'p', home: f.temple, x: 0, y: 0 })
  const convert = worker()
  expect(command(w, 'build', site)).toContain('Requires 2 workers')
  const sleeper = worker()
  sleeper.rest = 2
  expect(buildList(w, type)).toContain('0/1 schools')
  const plans = plannedSites([{ type: 'build', p: site }])
  expect(buildList(w, type, plans)).toContain('View plans')
  expect(placement(w, type, { x: 0, y: -70 }, plans)).toContain('Requires 4 workers')
  expect(command(w, 'build', site)).toBe('')
  const school = live(w).find((e) => e.type === type)!
  expect(command(w, 'build', { ...site, x: 90 })).toContain('1/1 schools')
  school.built = true
  expect(command(w, 'assign', { actor: convert.id, target: f.temple, confirm: true })).toBe('')
  expect(buildIssue(w, type)).toContain('1/0 schools')
  expect(school.dead).toBe(false)
  expect(command(w, 'assign', { actor: worker().id, target: school.id })).toBe('')
  worker()
  expect(buildIssue(w, type)).toContain('1/1 schools')
  const fourth = worker()
  expect(buildIssue(w, type)).toBe('')
  fourth.dead = true
  expect(buildIssue(w, type)).toContain('1/1 schools')
})

it('grants one University per completed hall, including specialized halls, and keeps existing schools', () => {
  const w = createWorld()
  const f = w.factions.p
  f.levels.university = 1
  const type = 'university'
  const hall = spawn(w, { kind: 'building', type: 'hall', built: false, x: 90, y: 100, owner: 'p' })
  expect(buildIssue(w, type)).toContain('Requires 1 completed Science Hall')
  hall.built = true
  hall.branch = 'industrial'
  const site = { type, x: -68, y: 20 }
  expect(buildIssue(w, type, plannedSites([{ type: 'build', p: site }]))).toContain('1/1 schools')
  expect(command(w, 'build', site)).toBe('')
  expect(buildList(w, type)).not.toContain('Place Once')
  const other = spawn(w, { kind: 'building', type: 'hall', branch: 'military', x: 0, y: 100, owner: 'p' })
  expect(schoolCapacity(w, type)).toMatchObject({ used: 1, limit: 2 })
  other.dead = hall.dead = true
  expect(buildIssue(w, type)).toContain('1/0 schools')
})
