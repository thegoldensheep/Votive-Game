import { expect, it } from 'vitest'
import { createWorld, command, step } from '../src/sim'
import { spawn } from '../src/model'
import { inspect, inspectorPanel } from '../src/inspectors'

function settlement() {
  const w = createWorld()
  const f = w.factions.p
  const god = w.entities[f.god]
  const temple = w.entities[f.temple]
  const base = { owner: 'p', home: f.temple, x: 0, y: 0 }
  const school = spawn(w, { ...base, kind: 'building', type: 'faithSchool', name: 'Faith School' })
  const workerSchool = spawn(w, { ...base, kind: 'building', type: 'workerSchool', name: 'Worker Training School' })
  const priest = spawn(w, {
    ...base, kind: 'dot', dotType: 'faith', post: temple.id, seat: 0, seated: true, name: 'Sage',
  })
  return { w, f, god, temple, school, workerSchool, priest }
}

it('keeps Faith School controls and enrollment separate from worker research and training', () => {
  const { w, f, god, school, workerSchool, priest } = settlement()
  f.levels = { revelation: 1, instruction: 2, sacredHalls: 2, devotion: 1, faithEnergy: 1 }
  const panel = inspect(w, school, god)
  expect(panel).toContain('Ponder upgrades')
  expect(panel).toContain('Sacred Halls II')
  expect(panel).toContain('Students · 0/4')
  expect(panel).toContain('40% shorter classes')
  expect(panel).toContain('Unlocked classes · Devotion I')
  expect(panel).toContain('Energy Reserves I')
  expect(panel).toContain('Core classes · Role training, Energy reserves, Efficient sleep')
  expect(panel).not.toMatch(/Research upgrades|Building upgrades|Industrial/)
  expect(inspect(w, priest, god)).not.toContain('Worker Training School')
  expect(inspect(w, workerSchool, god)).toContain('Research upgrades')
  expect(inspectorPanel(w, 'enroll', workerSchool.id)).not.toContain('Sage')
  const worker = spawn(w, { kind: 'dot', owner: 'p', home: f.temple, x: 0, y: 0, name: 'Builder' })
  expect(inspectorPanel(w, 'courses', workerSchool.id, worker.id)).not.toContain('Devotion')
  expect(inspectorPanel(w, 'enroll', school.id)).not.toContain('Builder')
})

it('shows the next effect, reduced durations, locked teachings and already learned tiers', () => {
  const { w, f, god, school, priest } = settlement()
  f.levels = { revelation: 1, instruction: 1, devotion: 2, faithSleep: 1, grace: 1 }
  priest.faithRanks = { devotion: 1 }
  const choices = inspectorPanel(w, 'courses', school.id, priest.id)!
  expect(choices).toContain('Devotion II · +1 mana/s')
  expect(choices).toContain('Learned tier I')
  expect(choices).toContain('Enroll · 12s')
  expect(choices).toContain('Enroll · 6s')
  expect(choices).toContain('Ponder Contemplation I at the Temple first')
  expect(choices).not.toContain('Ponder Energy reserves I at the Temple first')
  expect(choices).toContain('Efficient sleep I')
  expect(choices).toContain('Ponder upgrades')
  expect(command(w, 'assign', { actor: priest.id, target: school.id, course: 'grace' })).toBe('')
  priest.seated = true
  expect(inspect(w, school, god)).toContain('Pilgrim’s Grace I · 20% faster movement · 6s left')
})

it('reflects seated bonuses, work drain and the current reservoir in both mana panels', () => {
  const { w, f, god, temple, priest } = settlement()
  f.levels = { reservoir: 2, devotion: 1, contemplation: 2, intercession: 1, rhythm: 2 }
  priest.faithRanks = { devotion: 1, contemplation: 2, intercession: 1, rhythm: 2 }
  expect(command(w, 'move', { actor: god.id, x: 100, y: 0 })).toBe('')
  step(w)
  for (const e of [god, temple]) {
    const panel = inspect(w, e, god)
    expect(panel).toContain('100 / 150 mana · +0.5/s net')
    expect(panel).toContain('Prayer +1.5/s · Work −1/s')
    expect(panel).toContain('Intercession · 10% less mana per spell')
    expect(panel).toContain('Sacred Rhythm · 20% shorter spell cooldowns')
  }
  expect(inspect(w, temple, god)).toContain('Level I · +1.5 mana/s · +2 pondering/s')
  expect(inspect(w, god, god)).toContain('1.5 mana per pickup or delivery')
  priest.seated = false
  expect(inspect(w, god, god)).not.toContain('Intercession')
  expect(inspect(w, priest, god)).toContain('Intercession I')
})
