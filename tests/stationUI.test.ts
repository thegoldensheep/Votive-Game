import { expect, it } from 'vitest'
import { command, createWorld } from '../src/sim'
import { inspect, inspectorPanel, people, staffing } from '../src/inspectors'
import { spawn } from '../src/model'
import { fieldNames, militaryNames } from '../src/military'

function settlement() {
  const w = createWorld(), f = w.factions.p
  const god = w.entities[f.god]
  const base = { owner: 'p', home: f.temple, x: 20, y: 50 }
  f.age = 2
  f.levels = { outpost: 1, doctrine: 2, bolt: 1, mend: 1 }
  const station = spawn(w, { ...base, kind: 'building', type: 'station', name: 'Military station' })
  const school = spawn(w, { ...base, kind: 'building', type: 'faithSchool', name: 'Faith School' })
  const academy = spawn(w, { ...base, kind: 'building', type: 'militarySchool', name: 'Military School' })
  const soldier = spawn(w, {
    ...base, kind: 'dot', dotType: 'military', seat: 0, post: station.id, level: 2, seated: true, name: 'Orin',
  })
  const holy = spawn(w, {
    ...base, kind: 'dot', dotType: 'faith', seat: 0, post: f.temple, level: 2, seated: true, name: 'A&B',
  })
  return { w, f, god, base, station, school, academy, soldier, holy }
}

it('unlocks two dedicated positions, ranks candidates and warns before transferring a worshipper', () => {
  const { w, god, station, holy, base } = settlement()
  expect(inspect(w, station, god)).not.toContain('Assign Faith ·')
  station.improvements = { outpost: 1 }
  expect(inspect(w, station, god).match(/Assign Faith ·/g)).toHaveLength(2)
  spawn(w, { ...base, kind: 'dot', dotType: 'worker', name: 'Busy' })
  spawn(w, { ...base, kind: 'dot', dotType: 'faith', level: 4, name: 'Faithful' })
  holy.fieldSpells = ['violetBolt', 'ray']
  const choices = staffing(w, station, undefined, 8)
  expect(choices.indexOf('A&#38;B')).toBeLessThan(choices.indexOf('Faithful'))
  expect(choices).not.toContain('Busy')
  expect(choices).not.toContain('Orin')
  expect(choices).toContain('This transfer stops prayer')
  const confirm = inspectorPanel(w, 'wing', station.id, holy.id, 8)!
  expect(confirm).toContain('This transfer stops prayer')
  expect(confirm).toContain('Confirm transfer')
  expect(confirm).toContain('&#34;seat&#34;:8')
  expect(inspect(w, holy, god)).toContain('Join a Military Faith Outpost')
})

it('keeps the Faith roster, reserve controls and school reservations separate from soldier positions', () => {
  const { w, f, god, station, holy, school } = settlement()
  station.improvements = { outpost: 1 }
  expect(command(w, 'assign', { actor: holy.id, target: station.id, seat: 9, confirm: true })).toBe('')
  holy.seated = true
  holy.pouch = { Purple: 3, Lime: 4 }
  const panel = () => inspect(w, station, god)
  expect(panel()).toContain('Military garrison · 1/4')
  expect(panel()).toContain('Military Faith Outpost · 1/2')
  expect(panel()).toContain('Purple 3/5')
  expect(panel()).toContain('Lime 4/5')
  expect(panel()).toContain('Increase Purple reserve')
  expect(panel()).toContain('Enroll manually')
  expect(panel()).not.toContain('pondering/s')
  expect(command(w, 'fieldMode', { actor: holy.id, mode: 'support' })).toBe('')
  expect(panel()).toMatch(/aria-pressed="true"\s+class="selected">Support/)
  f.levels.pouches = 2
  station.improvements.garrison = 2
  expect(command(w, 'assign', { actor: holy.id, target: school.id, course: 'ray' })).toBe('')
  expect(panel()).toContain('Military garrison · 1/8')
  expect(panel()).toContain('A&#38;B · Faith Military')
  expect(panel()).toContain('Purple 3/12')
  expect(panel()).toContain('Seat reserved')
  expect(staffing(w, station, undefined, 9)).toContain('position is unavailable')
  expect(inspect(w, school, god)).toContain('A&#38;B · Faith Military')
  expect(people(w)).toContain('A&#38;B · Faith Military')
  expect(inspect(w, holy, god)).toContain('Reserved seat')
  expect(command(w, 'release', { actor: holy.id })).toBe('')
  expect(panel()).toContain('A&#38;B · Faith Military')
  expect(command(w, 'release', { actor: holy.id })).toBe('')
  expect(panel()).toContain('Military Faith Outpost · 0/2')
  expect(people(w)).not.toContain('Faith Military')
})

it('shows military doctrine requirements, learned skills and Faith spell costs in the correct schools', () => {
  const { w, god, soldier, holy, school, academy } = settlement()
  academy.improvements = { seats: 2, tuition: 1 }
  const info = inspect(w, academy, god)
  expect(info).toContain('Doctrine III')
  expect(info).toContain('Students · 0/4')
  expect(info).toContain('Military research')
  const lessons = () => inspectorPanel(w, 'courses', academy.id, soldier.id)!
  expect(lessons()).toContain('Complete two different military courses at tier I')
  expect(lessons()).toContain('Enroll · 5.25s')
  soldier.militaryRanks = { masteryArms: 1, sweep: 1 }
  expect(lessons()).toContain('Advance to level III · Veteran')
  expect(lessons()).toContain('Enroll · 10.5s')
  expect(inspect(w, soldier, god)).toContain('Weapon Mastery I · +1 attack damage')
  const spells = inspectorPanel(w, 'courses', school.id, holy.id)!
  for (const name of Object.values(militaryNames)) {
    expect(lessons()).toContain(name)
    expect(spells).not.toContain(name)
  }
  for (const name of Object.values(fieldNames)) {
    expect(spells).toContain(name)
    expect(lessons()).not.toContain(name)
  }
  expect(spells).toContain('3 Purple · 18s cooldown')
  expect(spells).toContain('Ponder Radiant Burst at the Temple first')
  expect(inspect(w, school, god)).toContain('Violet Bolt, Mending Ray')
})
