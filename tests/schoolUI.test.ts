import { expect, it } from 'vitest'
import { command, createWorld } from '../src/sim'
import { spawn, type DotType, type World } from '../src/model'
import { inspect, inspectorPanel, people, projectList, staffing } from '../src/inspectors'

function dot(w: World, dotType: DotType, post?: string) {
  return spawn(w, {
    kind: 'dot', dotType, owner: 'p', home: w.factions.p.temple, post, seat: post ? 0 : undefined,
    name: 'A&B', x: 10, y: 10,
  })
}

it('exposes auto-assign on blueprints and completed schools, leaving older schools manual', () => {
  const w = createWorld()
  const god = w.entities[w.factions.p.god]
  for (const type of ['workerSchool', 'university', 'faithSchool']) {
    const school = spawn(w, { kind: 'building', type, x: 10, y: 50, owner: 'p', built: false, autoAssign: true })
    const panel = () => inspect(w, school, god)
    expect(panel()).toContain('role="switch" aria-checked="true" data-a="schoolAuto"')
    school.built = true
    expect(panel()).toContain('Auto-assign students · On')
    delete school.autoAssign
    expect(panel()).toContain('Auto-assign students · Off')
    expect(panel()).toContain('Enroll · 1')
  }
})

it('shows each eligible dot’s queue control before the first school, including every type of hall', () => {
  const w = createWorld()
  const temple = w.entities[w.factions.p.temple]
  const priest = dot(w, 'faith', temple.id)
  const worker = dot(w, 'worker')
  const hall = spawn(w, { kind: 'building', type: 'hall', x: -50, y: 50, owner: 'p' })
  dot(w, 'scientist', hall.id)
  dot(w, 'military')
  const bump = 'Bump in school queue'
  expect(people(w).match(/Bump in school queue/g)).toHaveLength(3)
  expect(inspect(w, temple, worker)).toContain(bump)
  expect(staffing(w, temple)).toContain(bump)
  expect(inspect(w, priest, worker)).toContain('Training for A&#38;B')
  for (const branch of [undefined, 'industrial', 'military'] as const) {
    hall.branch = branch
    expect(inspect(w, hall, worker)).toContain(bump)
    expect(projectList(w, 'research', hall.id)).toContain(bump)
  }
})

it('shows role-specific queue positions and Undo until admission, then the reason in school', () => {
  const w = createWorld()
  const first = dot(w, 'worker')
  const second = dot(w, 'worker')
  const school = spawn(w, { kind: 'building', type: 'workerSchool', x: 20, y: 50, owner: 'p' })
  w.factions.p.schoolQueue = [first.id, dot(w, 'faith').id, second.id]
  const panel = () => inspect(w, second, second)
  expect(panel()).toContain('School queue · #2')
  expect(panel()).toContain('>Undo</button>')
  expect(inspectorPanel(w, 'enroll', school.id)).toContain('School queue · #2')
  expect(command(w, 'assign', { actor: second.id, target: school.id })).toBe('')
  second.training!.reason = 'Queued for training'
  expect(panel()).not.toContain('data-a="schoolQueue"')
  expect(inspect(w, school, first)).toContain('Queued for training')
  expect(people(w)).not.toContain('School queue · #2')
})
