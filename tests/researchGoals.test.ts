import { expect, it } from 'vitest'
import { agePanel, goalsButton } from '../src/ages'
import { faith, science } from '../src/curriculum'
import { leaveEncounter } from '../src/encounters'
import { maxEnergy, tickEnergy } from '../src/energy'
import { live, spawn, type Entity } from '../src/model'
import { projects, researchBars } from '../src/progression'
import { projectList, projectSummary } from '../src/projectPanels'
import { command, step } from '../src/sim'
import { worldWithoutConstruction } from './fixtures'

function settlement() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  const temple = w.entities[f.temple]
  const base = { x: 0, y: 0, owner: 'p', home: temple.id }
  const hall = (branch?: Entity['branch']) => spawn(w, { ...base, kind: 'building', type: 'hall', branch })
  const staff = (post: Entity, seat = 0) =>
    spawn(w, {
      ...base, kind: 'dot', post: post.id, seat, seated: true,
      dotType: post === temple ? 'faith' : 'scientist',
    })
  const all = (id: string) => command(w, 'research', { all: true, id })
  return { w, f, temple, base, hall, staff, all }
}

it('switches only compatible main projects and charges a single unlock for all halls', () => {
  const { w, f, temple, hall, staff, all } = settlement()
  const a = hall('industrial'), b = hall('industrial'), c = hall('military')
  const site = hall('industrial')
  site.built = false
  const scientist = staff(a)
  scientist.override = 'science'
  a.fallback = 'education'
  Object.assign(f.levels, { industrial: 1, speed: 1 })
  f.age = 2
  expect(all('copper')).toBe('')
  f.progress.copper = 50
  expect(all('speed')).toContain('Store')
  expect(a.project).toBe('copper')
  temple.inv.Orange = 6
  expect(projectList(w, 'research', c.id)).toContain('All halls · 2')
  expect(all('speed')).toBe('')
  expect([a.project, b.project, c.project, site.project]).toEqual(['speed', 'speed', 'copper', undefined])
  expect(a.fallback).toBe('education')
  expect(scientist.override).toBe('science')
  expect(f.progress.copper).toBe(50)
  expect(all('speed')).toBe('')
  expect(temple.inv.Orange).toBe(3)
  expect(all('')).toBeTruthy()
  expect(all('rite')).toBeTruthy()
  expect(command(w, 'research', { all: true, id: 'science', slot: 'fallback' })).toBeTruthy()
  expect(a.project).toBe('speed')
  expect(projectList(w, 'research', a.id, 'fallback')).not.toContain('All halls ·')
})

it('shows shared progress once per local study and distinguishes idle halls and paused prayers', () => {
  const { w, f, temple, hall, staff, all } = settlement()
  const a = hall(), b = hall()
  const x = staff(a), y = staff(a, 1), priest = staff(temple)
  expect(all('copper')).toBe('')
  f.progress.copper = 202.5
  f.ponder = 'revelation'
  f.progress.revelation = 81
  const bars = () => researchBars(w, live(w))
  expect(bars().get(a.id)).toEqual([{ id: 'copper', fraction: 0.5, stalled: false }])
  expect(bars().get(b.id)).toEqual([{ id: 'copper', fraction: 0.5, stalled: true }])
  expect(bars().get(f.temple)).toEqual([{ id: 'revelation', fraction: 1 / 3, stalled: false }])
  expect(projectSummary(w, a)).toMatch(/Copper extraction.*50%.*102s left/s)
  priest.seated = false
  expect(bars().get(f.temple)?.[0].stalled).toBe(true)
  y.override = 'science'
  expect(bars().get(a.id)?.map((bar) => bar.id)).toEqual(['copper', 'science'])
  expect(projectSummary(w, a)).toContain('Individual · Scientific methods')
  tickEnergy(w, leaveEncounter)
  expect(x.energy ?? maxEnergy(x)).toBe(maxEnergy(x))
  priest.seated = true
  step(w)
  expect(x.energy).toBe(maxEnergy(x) - 1)
  expect(priest.energy).toBe(maxEnergy(priest) - 1)
  expect(f.progress.copper).toBe(202.55)
  expect(f.progress.revelation).toBe(81.05)
})

it('increases science and faith point costs by 35% without changing prayer output', () => {
  const { w, temple, staff } = settlement()
  expect(science.science.costs).toEqual([121.5, 324, 648])
  expect(science.speed.costs).toEqual([486, 729])
  expect(science.garrison.costs).toEqual([486, 972])
  expect(faith.spawn.costs).toEqual([243, 729, 1944])
  expect(faith.renewal.costs).toEqual([1944])
  staff(temple)
  expect(command(w, 'ponder', { id: 'revelation' })).toBe('')
  expect(projects(w, 'ponder').find((p) => p.id === 'revelation')).toMatchObject({ cost: 243, rate: 1 })
})

it('keeps Goals and the gift buttons in sync as stock changes and after Ascension', () => {
  const { w, f, temple, base } = settlement()
  expect(goalsButton(w)).toContain('0/4')
  expect(agePanel(w)).toContain('Requirements for Ascension')
  spawn(w, { ...base, kind: 'building', type: 'copperPlant', improvements: { speed: 1 } })
  f.levels = { mastery: 1, rite: 1 }
  temple.inv = { Fe: 20, Cu: 10 }
  expect(goalsButton(w)).toContain('4/4')
  expect(goalsButton(w)).toContain('class="ready"')
  expect(agePanel(w).match(/class="done"/g)).toHaveLength(4)
  expect(agePanel(w)).not.toContain('disabled')
  temple.inv.Fe--
  expect(goalsButton(w)).toContain('3/4')
  expect(agePanel(w)).toContain('19/20')
  expect(agePanel(w)).toContain('disabled')
  temple.inv.Fe++
  expect(command(w, 'ascend', { gift: 'gates', confirm: true })).toBe('')
  expect(goalsButton(w)).toContain('Age II')
  expect(agePanel(w)).toContain('Keeper of Gates')
  expect(agePanel(w)).not.toContain('Requirements for Ascension')
})
