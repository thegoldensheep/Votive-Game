import { expect, it } from 'vitest'
import { buildings } from '../src/data'
import { placement, plannedSites } from '../src/economy'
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
