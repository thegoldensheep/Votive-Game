import { expect, it } from 'vitest'
import { command, step } from '../src/sim'
import { spawn, type World } from '../src/model'
import { destination, districts, sites } from '../src/campaign'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { stored } from '../src/production'
import { previewUpgrades } from '../src/upgradePreview'
import { worldWithoutConstruction } from './fixtures'

function fixture(age: 1 | 2 = 1) {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  command(w, 'hold')
  const home = w.entities[f.temple]
  const crew = Array.from({ length: 4 }, () => spawn(w, { kind: 'dot', owner: 'p', home: home.id, x: 0, y: 0 }))
  const a = f.work!
  if (age === 2) {
    f.age = age
    f.gift = 'gates'
    a.blueprint = 'exchange'
    for (const s of sites) {
      a.sites[s].open = true
      destination(w, s).inv = { ...districts[s].recipe }
    }
  }
  return { w, home, crew, a }
}
const reload = (w: World) => decodeSnapshot(encodeSnapshot(w)).world
const send = (w: World, op: string, p: Record<string, unknown> = {}) => command(w, 'work', { op, ...p })

it('pledges the four ingots once and physically delivers them, including after reload', () => {
  const { w, home, crew } = fixture()
  home.inv.Fe = 4
  w.factions.p.autoSpawn = true
  expect(send(w, 'offer')).toBe('')
  expect(command(w, 'birth')).toBeTruthy()
  expect(stored(reload(w), 'Fe')).toBe(0)
  const preview = previewUpgrades(w, [{ type: 'ponder', p: { id: 'revelation' } }])
  expect(stored(preview, 'Fe')).toBe(0)
  expect(send(w, 'survey')).toBeTruthy()
  expect(command(w, 'move', { actor: crew[0].id, x: 7, y: 22 })).toBeTruthy()
  step(w, 1)
  expect(crew[0].inv.Fe).toBe(4)
  expect(home.inv.Fe).toBe(0)
  expect(w.factions.p.work!.blueprint).toBeUndefined()
  const copy = reload(w)
  step(copy, 180)
  expect(copy.factions.p.work).toMatchObject({ completed: 1, blueprint: 'exchange', jobs: [] })
  expect(copy.entities[crew[0].id].mission).toBeUndefined()
  expect(stored(copy, 'Fe')).toBe(0)
})

it('honors Keep, releases pledges on recall and preserves in-flight cargo', () => {
  const { w, home, crew } = fixture()
  home.inv.Fe = 5
  expect(command(w, 'networkKeep', { target: home.id, good: 'Fe', count: 2 })).toBe('')
  expect(send(w, 'offer')).toBe('')
  expect(stored(w, 'Fe')).toBe(0)
  expect(send(w, 'cancel', { site: 'exchange' })).toBe('')
  expect(stored(w, 'Fe')).toBe(3)
  expect(send(w, 'offer')).toBe('')
  step(w, 2)
  expect(send(w, 'cancel', { site: 'exchange' })).toBe('')
  expect(home.inv.Fe).toBe(2)
  expect(crew[0].inv.Fe).toBe(3)
  expect(reload(w).factions.p.work?.jobs).toEqual([])
})

it('trains no substitutes automatically when a civilian expedition needs relief', () => {
  const { w, crew, a } = fixture()
  expect(send(w, 'survey')).toBe('')
  crew[0].energy = 2
  step(w, 3)
  expect(crew[0].rest).toBeDefined()
  expect(send(w, 'relieve', { site: 'reliquary', actor: crew[0].id, replacement: crew[2].id })).toBe('')
  expect(a.jobs[0].crew).toContain(crew[2].id)
  expect(crew[0].mission).toBeUndefined()
  step(w, 1100)
  expect(a.blueprint).toBe('survey')
  expect(a.jobs).toHaveLength(0)
})

it('expires a short contract without awarding the vow or taking partial supplies twice', () => {
  const { w, home, a } = fixture()
  a.blueprint = 'survey'
  home.inv.Fe = 3
  expect(send(w, 'contract', { index: 0, vow: true })).toBe('')
  step(w, 1450)
  expect(a.jobs).toEqual([])
  expect(a.vows).toBe(0)
  expect(destination(w, 'exchange').inv.Fe).toBe(3)
  expect(a.completed).toBe(0)
  home.inv.Fe = 3
  expect(send(w, 'contract', { index: 1, vow: true })).toBe('')
  step(w, 480)
  expect(a.vows).toBe(1)
  expect(home.inv.Cu).toBe(2)
})

it('keeps an installed star after the other chamber misses its deadline and allows reheating', () => {
  const { w, a } = fixture(2)
  a.synced = true
  a.doctrine = 'forge'
  expect(send(w, 'cycle', { sites: ['exchange', 'exchange'] })).toBeTruthy()
  expect(send(w, 'cycle', { sites: ['exchange', 'reliquary'] })).toBe('')
  step(w, 450)
  const worker = w.entities[a.cycle!.parts[0].crew[0]]
  worker.energy = 1
  step(w, 1950)
  expect(a.cycle).toBeUndefined()
  expect(a.installed).toEqual(['reliquary'])
  expect(a.sites.exchange.cold).toBe(true)
  destination(w, 'exchange').inv.Ice = 1
  destination(w, 'crucible').inv = { ...districts.crucible.recipe }
  expect(send(w, 'cycle', { sites: ['exchange', 'crucible'] })).toBe('')
  const copy = reload(w)
  step(copy, 2400)
  expect(copy.factions.p.work!.installed).toHaveLength(3)
  expect(copy.factions.p.work!.sites.exchange.cold).toBeUndefined()
})

it('counts installations completing on the exact deadline and rejects a one-tick miss', () => {
  for (const late of [0, 1]) {
    const { w, a } = fixture(2)
    a.synced = true
    a.doctrine = 'forge'
    send(w, 'cycle', { sites: ['exchange', 'crucible'] })
    step(w, 200)
    const c = a.cycle!
    w.tick = 2399
    for (const part of c.parts) {
      delete w.entities[part.crew[0]].mission
      part.crew = []
      part.stage = 'assembly'
      part.progress = 599 - late
    }
    step(w)
    expect(a.installed.length).toBe(1 - late)
    expect(a.cycle).toBeUndefined()
  }
})

it('shelters a migrated world until acknowledged, forecasts a wave and lets the player ward it', () => {
  const { w, home } = fixture(2)
  w.revision = 5
  delete w.factions.p.work
  const copy = reload(w),
    a = copy.factions.p.work!
  expect(copy.revision).toBe(14)
  step(copy, 20)
  expect(a.tide).toBeUndefined()
  expect(a.blueprint).toBe('exchange')
  expect(send(copy, 'ack')).toBe('')
  step(copy)
  expect(a.tide!.start - copy.tick).toBeGreaterThanOrEqual(1800)
  copy.entities[home.id].inv = { Ice: 2, Cu: 2 }
  expect(send(copy, 'ward')).toBe('')
  expect(send(copy, 'ward')).toBeTruthy()
  expect(reload(copy).factions.p.work!.tide!.warded).toBe(true)
})

it('rejects invalid district references and duplicate crew on import', () => {
  const { w, a } = fixture()
  send(w, 'survey')
  a.jobs[0].crew[1] = a.jobs[0].crew[0]
  expect(() => reload(w)).toThrow('Great Work')
  a.sites.exchange.id = 'missing'
  expect(() => reload(w)).toThrow('Great Work')
})

it('allows only castings that fit and finishes a lone remaining socket after reload', () => {
  const { w, a } = fixture(2)
  a.synced = true
  a.doctrine = 'passage'
  a.installed = ['exchange', 'crucible', 'exchange', 'exchange', 'crucible', 'crucible', 'reliquary']
  expect(send(w, 'cycle', { sites: ['crucible', 'exchange'] })).toMatch(/socket/)
  expect(send(w, 'cycle', { sites: ['reliquary'] })).toBe('')
  const copy = reload(w)
  step(copy, 2400)
  expect(copy.factions.p.work!.wonAt).toBeTruthy()
  expect(destination(copy, 'crucible').inv).toEqual(districts.crucible.recipe)
})

it('repairs a beacon for one automatic press bypass and completes a rolling delivery in three lots', () => {
  const { w, a, home } = fixture(2)
  a.suppliers = { ember: true, verdant: true, astral: true }
  a.offerIndex = 1
  destination(w, 'reliquary').inv = { Fe: 4, Orange: 2 }
  expect(send(w, 'contract', { index: 0 })).toBe('')
  step(w, 1200)
  expect(a.pressPass).toBe(true)
  expect(send(w, 'cycle', { sites: ['exchange', 'crucible'] })).toBe('')
  expect(a.pressPass).toBeUndefined()
  expect(a.cycle!.parts[0].duration).toBe(800)
  step(w, 2400)
  a.offerIndex = 3
  destination(w, 'exchange').inv = { Fe: 12 }
  expect(send(w, 'contract', { index: 0 })).toBe('')
  step(w, 500)
  expect(a.jobs[0].lots).toBe(2)
  const copy = reload(w)
  step(copy, 800)
  expect(destination(copy, 'exchange').inv.Fe).toBe(0)
  expect(copy.entities[home.id].inv.Lime).toBe(4)
})

it('defers a winter delivery until six unreserved iron are available at home', () => {
  const { w, a, home } = fixture(2)
  a.suppliers = { ember: true, verdant: true, astral: true }
  a.offerIndex = 5
  home.inv.Fe = 5
  destination(w, 'crucible').inv = { Ice: 3, Cu: 4 }
  expect(send(w, 'contract', { index: 0 })).toBe('')
  step(w, 600)
  expect(a.jobs.length).toBe(1)
  home.inv.Fe = 6
  step(w, 300)
  expect(home.inv.Orange).toBe(4)
  expect(home.inv.Fe).toBe(6)
})

it('sends a military scouting party to protect a single return during Convergence', () => {
  const { w, a, home } = fixture(2)
  a.synced = true
  a.doctrine = 'temple'
  const station = spawn(w, { kind: 'building', type: 'station', owner: 'p', home: home.id, x: 58, y: 35 })
  for (let i = 0; i < 2; i++) {
    const d = spawn(w, { kind: 'dot', dotType: 'military', owner: 'p', home: home.id, x: 58, y: 35 })
    expect(command(w, 'assign', { actor: d.id, target: station.id })).toBe('')
  }
  step(w, 10)
  expect(send(w, 'scout', { site: 'exchange' })).toBe('')
  step(w, 300)
  const copy = reload(w)
  step(copy, 700)
  const work = copy.factions.p.work!
  expect(work.scouted).toBe('exchange')
  expect(send(copy, 'scout', { site: 'crucible' })).toBeTruthy()
  expect(send(copy, 'cycle', { sites: ['exchange', 'reliquary'] })).toBe('')
  step(copy, 2400)
  expect(work.scouted).toBeUndefined()
  expect(work.installed.length).toBe(2)
})
