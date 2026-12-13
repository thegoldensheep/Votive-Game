import { expect, it } from 'vitest'
import { agePanel, goalsButton } from '../src/ages'
import { faith, science } from '../src/curriculum'
import { leaveEncounter } from '../src/encounters'
import { maxEnergy, tickEnergy } from '../src/energy'
import { live, spawn, type Entity } from '../src/model'
import { projects, researchBars } from '../src/progression'
import { projectList, projectSummary } from '../src/projectPanels'
import { command, step } from '../src/sim'
import { foundingTrials, worldWithoutConstruction } from './fixtures'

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
  expect(goalsButton(w)).toContain('0/5')
  expect(agePanel(w)).toContain('Requirements for Ascension')
  spawn(w, { ...base, kind: 'building', type: 'copperPlant', improvements: { speed: 1 } })
  foundingTrials(w)
  Object.assign(f.levels, { mastery: 1, rite: 1 })
  temple.inv = { Fe: 20, Cu: 10 }
  expect(goalsButton(w)).toContain('5/5')
  expect(goalsButton(w)).toContain('class="ready"')
  expect(agePanel(w).match(/class="done"/g)).toHaveLength(5)
  expect(agePanel(w)).toContain('Optional')
  expect(agePanel(w)).not.toContain('disabled')
  temple.inv.Fe--
  expect(goalsButton(w)).toContain('4/5')
  expect(agePanel(w)).toContain('19/20')
  expect(agePanel(w)).toContain('disabled')
  temple.inv.Fe++
  expect(command(w, 'ascend', { gift: 'gates', confirm: true })).toBe('')
  expect(goalsButton(w)).toContain('Age II')
  expect(agePanel(w)).toContain('Keeper of Gates')
  expect(agePanel(w)).not.toContain('Requirements for Ascension')
  f.work!.synced = true
  expect(goalsButton(w)).toContain('Age III')
  expect(agePanel(w)).toContain('Choose a final doctrine')
  f.work!.doctrine = 'forge'
  expect(agePanel(w)).toContain('two from each district')
  f.work!.wonAt = 100
  expect(agePanel(w)).toContain('The Great Work is complete')
})

it('shows every project exactly once in the same scrollable catalog, including school shortcuts', () => {
  const { w, hall, temple, staff } = settlement()
  hall('industrial')
  hall('military')
  staff(temple)
  const research = projectList(w, 'research', undefined, 'militarySchool')
  const ponder = projectList(w, 'ponder', undefined, 'faithSchool')
  expect(research.match(/class="project-group"/g)).toHaveLength(9)
  expect(ponder.match(/class="project-group"/g)).toHaveLength(10)
  const itemIds = (html: string) => [...html.matchAll(/id="project-(\w+)"/g)].map((m) => m[1]).sort()
  expect(itemIds(research)).toEqual(Object.keys(science).sort())
  expect(itemIds(ponder)).toEqual(Object.keys(faith).sort())
  expect(ponder).not.toContain('Blessings &amp; spells')
  expect(ponder).not.toContain('>Faith School</button>')
  expect(ponder).toContain('id="projects-faithSchool"')
  expect(ponder).toContain('id="projects-fieldMagic"')
  expect(ponder).toContain('Teaches Violet Bolt at the Faith School.')
  expect(ponder).toContain('Requires Revelation')
  expect(research).toContain('id="projects-university"')
  expect(research).toContain('id="projects-militarySchool"')
  expect(research).toContain('Doctrine II')
})

it('orders each category by active, ready, blocked and compact completed projects', () => {
  const { w, f, hall, staff } = settlement()
  const lab = hall()
  staff(lab)
  f.age = 2
  f.gift = 'alchemy'
  f.levels.copper = 1
  lab.project = 'science'
  const panel = projectList(w, 'research', lab.id)
  const group = panel.slice(panel.indexOf('id="projects-science"'), panel.indexOf('id="projects-workers"'))
  expect(group).toMatch(/project-science" class="active".*project-ice" class="ready".*project-orange" class="blocked".*project-copper" class="complete"/s)
  expect(group).toContain('Requires Ice extraction')
  expect(group.slice(group.indexOf('project-copper'))).not.toContain('meter')
})

it('requires Orange crystals only on the last Storehouse research tier and applies one fee across halls', () => {
  const { w, f, temple, hall, staff, all } = settlement()
  f.age = 2
  f.gift = 'alchemy'
  f.levels.industrial = 1
  const lab = hall('industrial')
  const other = hall('industrial')
  staff(lab).level = 4
  for (const rank of [0, 1]) {
    expect(all('storage')).toBe('')
    f.progress.storage = science.storage.costs[rank] - 0.05
    step(w)
    expect(f.levels.storage).toBe(rank + 1)
  }
  temple.inv.R = 9
  expect(all('storage')).toContain('Store 6 Orange crystals')
  temple.inv.Orange = 6
  expect(all('storage')).toBe('')
  expect([lab.project, other.project]).toEqual(['storage', 'storage'])
  expect(temple.inv.Orange).toBe(0)
  expect(all('storage')).toBe('')
})

it('uses rank II through IV on Doctrine selections and completion notices', () => {
  const { w, f, hall, staff } = settlement()
  f.age = 2
  f.gift = 'scholar'
  f.levels.militarySchool = 1
  const lab = hall('military')
  staff(lab).level = 4
  for (const [rank, numeral] of ['II', 'III', 'IV'].entries()) {
    const item = projects(w, 'research', lab).find((p) => p.id === 'doctrine')!
    expect(item.name).toBe('Doctrine ' + numeral)
    expect(command(w, 'research', { id: 'doctrine', target: lab.id })).toBe('')
    f.progress.doctrine = science.doctrine.costs[rank] - 0.05
    step(w)
    expect(w.events.some((e) => e.text === item.name + ' complete')).toBe(true)
  }
})
