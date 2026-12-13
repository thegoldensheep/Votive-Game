import { afterEach, expect, it, vi } from 'vitest'
import { chronicle } from '../src/display'
import { log, spawn } from '../src/model'
import { eventGroups, logInstallation, logProjectStart, visibleNotices } from '../src/notices'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

afterEach(() => vi.restoreAllMocks())

function setup() {
  const w = worldWithoutConstruction()
  w.events = []
  const base = { x: 0, y: 0, owner: 'p', home: w.factions.p.temple }
  const hall = (branch?: 'industrial' | 'military') =>
    spawn(w, { ...base, kind: 'building', type: 'hall', branch })
  return { w, hall, base }
}

it.each([1, 4])('updates the initial notice for one real second at %i× speed', (speed) => {
  const { w, hall } = setup()
  const clock = vi.spyOn(performance, 'now').mockReturnValue(10)
  logProjectStart(w, hall('military'), 'Tactics II', 'automatic')
  const first = eventGroups(w.events)
  expect(first[0].text).toBe('Military Science Hall 1 automatically started Tactics II')
  const shown = visibleNotices([], first, 10)
  clock.mockReturnValue(1009)
  w.tick += 19 * speed
  log(w, 'Another event')
  logProjectStart(w, hall('military'), 'Tactics II', 'queued')
  const changed = eventGroups(w.events, first[0].id)
  const updated = visibleNotices(shown, changed, 1009)
  expect(updated.map((n) => n.text)).toEqual(['2 Military Science Halls started researching Tactics II', 'Another event'])
  expect(updated[0].id).toBe(shown[0].id)
  clock.mockReturnValue(1010)
  w.tick = 20 * speed
  logProjectStart(w, hall('military'), 'Tactics II', 'automatic')
  expect(eventGroups(w.events).map((g) => g.members.length)).toEqual([1, 2, 1])
  expect(visibleNotices(updated, [], 4209)).toEqual([])
})

it('keeps individual targets under an expandable persisted Chronicle summary', () => {
  const { w, hall } = setup()
  const a = hall(), b = hall()
  expect(command(w, 'research', { id: 'copper', all: true })).toBe('')
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  const html = chronicle(copy)
  expect(html.match(/<summary>/g)).toHaveLength(1)
  expect(html).toContain('2 Science Halls started researching Copper extraction')
  expect(html).toContain('Science Hall 1 started researching Copper extraction')
  expect(html).toContain('Science Hall 2 started researching Copper extraction')
  expect(html.match(/data-a="panel"/g)).toHaveLength(2)
  delete copy.entities[b.id]
  expect(chronicle(copy).match(/data-a="panel"/g)).toHaveLength(1)
  logProjectStart(copy, copy.entities[a.id], 'Copper extraction', 'automatic')
  expect(eventGroups(copy.events)).toHaveLength(2)
})

it('distinguishes tiers, specializations, temporary work and upgrade paths', () => {
  const { w, hall, base } = setup()
  logProjectStart(w, hall('military'), 'Tactics I', 'automatic')
  logProjectStart(w, hall('military'), 'Tactics II', 'automatic')
  logProjectStart(w, hall('military'), 'Tactics I', 'temporary')
  logProjectStart(w, hall('industrial'), 'Tactics I', 'automatic')
  const university = () => spawn(w, { ...base, kind: 'building', type: 'university' })
  logInstallation(w, university(), 'Class capacity I')
  logInstallation(w, university(), 'Class capacity II')
  logInstallation(w, university(), 'Faster training I')
  logInstallation(w, university(), 'Class capacity I')
  expect(eventGroups(w.events)).toHaveLength(7)
  expect(eventGroups(w.events)[0].text).toBe('2 Scientist Universities started upgrading Class capacity I')
})

it('groups simultaneous class completions by course and dot type', () => {
  const { w, base } = setup()
  const school = spawn(w, { ...base, kind: 'building', type: 'workerSchool' })
  for (let seat = 0; seat < 3; seat++)
    spawn(w, { ...base, kind: 'dot', post: school.id, seated: true, seat, training: { course: 'craft', progress: 0 } })
  step(w, 150)
  expect(eventGroups(w.events)[0].text).toBe('3 workers completed Masonry')
})

it('coalesces identical routine messages while keeping urgent alerts immediately visible', () => {
  const { w } = setup()
  log(w, 'Critical', undefined, 'alert')
  log(w, 'Critical', undefined, 'alert')
  log(w, 'Done')
  log(w, 'Done')
  const groups = eventGroups(w.events)
  expect(groups.map((g) => g.text)).toEqual(['2 × Done', 'Critical', 'Critical'])
  expect(visibleNotices([], groups, 0).map((n) => n.text)).toEqual(['Critical', 'Critical'])
  w.events[0].group = '<bad>'
  expect(() => encodeSnapshot(w)).toThrow('history entry')
})
