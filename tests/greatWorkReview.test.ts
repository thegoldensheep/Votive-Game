import { expect, it } from 'vitest'
import {
  activeTide, destination, districts, forecastCost, hazards, readyCrew, returnSpeed,
  sites, type GreatWork, type Site,
} from '../src/campaign'
import { castCrew, patrolForecast, pressForecast } from '../src/dispatch'
import { interference, travelUnit, walkingArrival, walkingSeconds } from '../src/gates'
import { dist, spawn, type World } from '../src/model'
import { productionSlowed } from '../src/production'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { previewUpgrades } from '../src/upgradePreview'
import { workPanel } from '../src/workUI'
import { worldWithoutConstruction } from './fixtures'

const reload = (w: World) => decodeSnapshot(encodeSnapshot(w)).world
const send = (w: World, op: string, args: Record<string, unknown> = {}) => command(w, 'work', { op, ...args })
const pair: Site[] = ['exchange', 'reliquary']

function settlement(doctrine?: GreatWork['doctrine']) {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  f.age = 2
  f.gift = 'gates'
  command(w, 'hold')
  const a = f.work!
  a.blueprint = 'exchange'
  a.synced = !!doctrine
  a.doctrine = doctrine
  const home = w.entities[f.temple]
  for (const site of sites) {
    a.sites[site].open = true
    destination(w, site).inv = { ...districts[site].recipe }
  }
  const workers = Array.from({ length: 3 }, () =>
    spawn(w, { kind: 'dot', owner: 'p', home: home.id, x: 0, y: 0 }))
  return { w, f, a, home, workers }
}

function station(w: World) {
  const props = { home: w.factions.p.temple, owner: 'p', x: 58, y: 35 }
  const post = spawn(w, { ...props, kind: 'building', type: 'station' })
  for (let i = 0; i < 2; i++) {
    const d = spawn(w, { ...props, kind: 'dot', dotType: 'military' })
    expect(command(w, 'assign', { actor: d.id, target: post.id })).toBe('')
  }
  step(w, 10)
}

it('changes the best provisioning plan under each doctrine without invoking an intervention', () => {
  function run(doctrine: GreatWork['doctrine'], prepared: boolean) {
    const { w, f, a, workers } = settlement(doctrine)
    for (const site of pair) {
      const stock = destination(w, site).inv
      if (prepared) stock.Ice! += 2
    }
    f.charge = prepared ? 30 : 29
    workers.forEach((d) => d.energy = prepared ? 6000 : 2200)
    expect(send(w, 'cycle', { sites: pair })).toBe('')
    const part = a.cycle!.parts[1]
    let pressDone = 0, returned = 0
    while (a.cycle) {
      step(w)
      if (part.stage === 'return' && !pressDone) pressDone = w.tick
      if (part.stage === 'assembly' && !returned) returned = w.tick
    }
    expect(a.installed).toHaveLength(2)
    expect(f.charge).toBe(prepared ? 30 : 29)
    expect(destination(w, 'exchange').inv.Ice).toBe(prepared ? 2 : 0)
    return { pressDone, trip: returned - pressDone, finish: w.tick }
  }
  const forge = run('forge', true), passage = run('passage', true), temple = run('temple', true)
  expect(forge.pressDone).toBeLessThan(run('forge', false).pressDone)
  expect(passage.trip).toBeLessThan(run('passage', false).trip)
  expect(temple.finish).toBeLessThan(run('temple', false).finish)
  expect(forge.pressDone).toBeLessThan(passage.pressDone)
  expect(passage.trip).toBeLessThan(temple.trip)
})

it.each([[0, 55], [3, 88]])('counts Worker Movement %i exactly once on survey, ordinary travel and a crosswind', (rank, speed) => {
  const { w, workers, a, f, home } = settlement()
  const [d] = workers
  f.levels.movement = rank
  delete a.blueprint
  const start = { x: -500, y: 0 }
  Object.assign(d, start)
  expect(send(w, 'survey')).toBe('')
  step(w, 20)
  expect(dist(start, d)).toBeCloseTo(speed)
  const direct = { ...d, ...start }
  for (let i = 0; i < 20; i++) travelUnit(w, direct, home)
  expect(dist(start, direct)).toBeCloseTo(speed)
  expect(walkingSeconds(w, direct, home)).toBeCloseTo(dist(direct, home) / speed)
  send(w, 'cancel', { site: 'reliquary' })
  a.blueprint = 'survey'
  expect(send(w, 'cycle', { sites: pair })).toBe('')
  const c = a.cycle!
  const part = c.parts[0]
  part.stage = 'return'
  c.crosswind = part.site
  const courier = w.entities[part.crew[0]]
  Object.assign(courier, start)
  const forecast = pressForecast(w, courier, part.site, part)
  step(w, 20)
  expect(dist(start, courier)).toBeCloseTo(speed / 2)
  step(w, forecast.arrival - 21)
  expect(part.stage).toBe('return')
  step(w)
  expect(part.stage).toBe('assembly')
})

it('forecasts two one-way gates, expiring Fleetfoot and Movement III with the same contact range as travel', () => {
  const { w, f, home, workers: [d] } = settlement()
  d.x = -1000
  d.fleetUntil = w.tick + 12
  f.levels.movement = 3
  f.gates = [
    { entrance: { x: -1000, y: 0 }, exit: { x: -600, y: 100 }, active: true, enabled: true },
    { entrance: { x: -600, y: 125 }, exit: { x: -150, y: 0 }, active: true, enabled: true },
  ]
  const prediction = walkingArrival(w, d, home, 27.5)
  for (let tick = 1; tick <= prediction.ticks; tick++) {
    w.tick++
    expect(travelUnit(w, d, home, 27.5, d.r + home.r)).toBe(tick === prediction.ticks)
  }
  expect(d.x).toBeCloseTo(prediction.x)
  expect(d.y).toBeCloseTo(prediction.y)
})

it('chooses a local Engineer on merit, respects overrides and validates the entire crew before committing', () => {
  const { w, workers, a } = settlement()
  const [engineer, distant, local] = workers
  const e = destination(w, 'exchange'), r = destination(w, 'reliquary')
  Object.assign(engineer, { x: e.x, y: e.y, energy: 3600, career: 'engineer', level: 2 })
  Object.assign(distant, { x: -1600, y: 0, energy: 6000 })
  Object.assign(local, { x: r.x, y: r.y })
  a.pressPass = true
  expect(castCrew(w, pair)?.workers.map((p) => p.dot.id)).toEqual([engineer.id, local.id])
  expect(workPanel(w, false)).toContain('Exchange operator')
  const bad = { exchange: distant.id, reliquary: distant.id }
  expect(send(w, 'cycle', { sites: pair, crew: bad })).toBeTruthy()
  expect(a.pressPass).toBe(true)
  expect(readyCrew(w)).toHaveLength(3)
  const p = { op: 'cycle', sites: pair, crew: { exchange: distant.id, reliquary: local.id } }
  const preview = previewUpgrades(w, [{ type: 'work', p }])
  expect(preview.factions.p.work?.cycle?.parts[0].crew).toEqual([distant.id])
  distant.rest = 10
  expect(command(w, 'work', p)).toBeTruthy()
  expect(a.cycle).toBeUndefined()
  delete distant.rest
  expect(command(w, 'work', p)).toBe('')
  expect(a.cycle!.parts[0].crew).toEqual([distant.id])
  expect(send(w, 'relieve', { site: 'exchange', actor: distant.id, replacement: engineer.id })).toBe('')
  expect(a.cycle!.parts[0].crew).toEqual([engineer.id])
})

it('removes a stranded chart during migration and spends the next feasible route only once', () => {
  const { w, a } = settlement('passage')
  station(w)
  a.installed = ['exchange', 'exchange', 'exchange', 'exchange', 'crucible', 'crucible']
  expect(send(w, 'scout', { site: 'exchange' })).toMatch(/socket/)
  a.scouted = 'exchange'
  w.revision = 8
  const copy = reload(w)
  const work = copy.factions.p.work!
  expect(work.scouted).toBeUndefined()
  expect(workPanel(copy, false).match(/Scout return route/g)).toHaveLength(1)
  expect(send(copy, 'scout', { site: 'reliquary' })).toBe('')
  step(copy, 1100)
  expect(work.scouted).toBe('reliquary')
  const discard = reload(copy)
  expect(send(discard, 'discardChart', { site: 'reliquary' })).toBe('')
  expect(discard.factions.p.work?.scouted).toBeUndefined()
  expect(send(copy, 'cycle', { sites: ['reliquary'] })).toBe('')
  expect(returnSpeed(work, 'reliquary')).toBe(110)
  step(copy, 2400)
  expect(work.scouted).toBeUndefined()
  expect(returnSpeed(work, 'reliquary')).toBe(55)
  expect(work.installed).toHaveLength(7)
})

it.each([599, 597])('credits both paid synchronization pieces on a miss at %i assembly ticks', (progress) => {
  const { w, a } = settlement()
  expect(send(w, 'cycle', { sites: pair })).toBe('')
  step(w, 300)
  for (const p of a.cycle!.parts) {
    expect(p.stage).toBe('press')
    delete w.entities[p.crew[0]].mission
    p.crew = []
    p.stage = 'assembly'
    p.progress = p.site === 'exchange' ? progress : 0
  }
  w.tick = 2398
  step(w, 2)
  expect(a.installed).toEqual([])
  expect(a.synced).toBe(false)
  const copy = reload(w)
  for (const s of pair) {
    expect(forecastCost(copy, s)).toEqual({ Ice: 1 })
    destination(copy, s).inv = { Ice: 1 }
  }
  expect(send(copy, 'cycle', { sites: pair })).toBe('')
  step(copy, 2400)
  expect(copy.factions.p.work?.synced).toBe(true)
  expect(copy.factions.p.work?.installed).toEqual([])
})

it('rejects a stale or already-arrived Passage target without spending the boost', () => {
  const { w, a } = settlement('passage')
  send(w, 'cycle', { sites: pair })
  const c = a.cycle!
  while (c.parts[1].stage !== 'assembly' && w.tick < 1200) step(w)
  expect(c.parts[1].stage).toBe('assembly')
  expect(workPanel(w, false).match(/>The Great Passage<\/button>/g)).toHaveLength(1)
  const p = { op: 'intervene', site: 'reliquary', cycle: a.cycleIndex }
  expect(previewUpgrades(w, [{ type: 'work', p }]).factions.p.work?.cycle?.intervention).toBeUndefined()
  expect(command(w, 'work', p)).toBeTruthy()
  expect(command(w, 'work', { ...p, site: 'exchange', cycle: 0 })).toBeTruthy()
  expect(c.intervention).toBeUndefined()
  expect(command(w, 'work', { ...p, site: 'exchange' })).toBe('')
  expect(returnSpeed(a, 'exchange')).toBe(220)
})

it.each(hazards)('provides one temporary late ward against %s, including across reload', (kind) => {
  const { w, a, home } = settlement()
  home.inv = { Cu: 4, Ice: 4 }
  a.tide = { site: 'exchange', kind, start: 1, end: 1201 }
  step(w)
  expect(activeTide(w)?.kind).toBe(kind)
  expect(send(w, 'ward', { early: true })).toBeTruthy()
  expect(send(w, 'ward')).toBe('')
  expect(home.inv).toEqual({ Cu: 2, Ice: 2 })
  const copy = reload(w)
  const site = destination(copy, 'exchange')
  expect(interference(copy.factions.p, copy.tick)).toBe(0)
  expect(productionSlowed(copy, site, 'Orange')).toBe(false)
  step(copy, 299)
  expect(activeTide(copy)).toBeUndefined()
  step(copy)
  expect(activeTide(copy)?.kind).toBe(kind)
  expect(interference(copy.factions.p, copy.tick)).toBe(kind === 'Interference' ? 1 : 0)
  expect(productionSlowed(copy, site, 'Orange')).toBe(['Thermal surge', 'Resonance'].includes(kind))
  expect(send(copy, 'ward')).toBeTruthy()
  expect(copy.entities[home.id].inv).toEqual({ Cu: 2, Ice: 2 })
})

it('checks patrol travel and service, binds to a forecast and immediately releases resolved crews', () => {
  const { w, a, home } = settlement()
  station(w)
  const start = w.tick + 1800, end = start + 1200
  a.tide = { site: 'exchange', kind: 'Guardian', start, end }
  const estimate = patrolForecast(w, 'exchange', end)
  expect(estimate.ticks).toBeGreaterThan(500)
  const order = { path: 'expedition', forecast: start }
  expect(send(w, 'ward', order)).toBe('')
  expect(a.jobs[0].forecastStart).toBe(start)
  const legacy = structuredClone(w)
  legacy.revision = 8
  delete legacy.factions.p.work!.jobs[0].forecastStart
  delete legacy.factions.p.work!.jobs[0].forecastEnd
  expect(reload(legacy).factions.p.work!.jobs[0].forecastStart).toBe(start)
  legacy.factions.p.work!.tide!.warded = true
  expect(reload(legacy).factions.p.work!.jobs).toHaveLength(0)
  const copy = reload(w)
  step(copy, estimate.ticks)
  expect(copy.factions.p.work!.tide!.warded).toBe(true)
  expect(copy.factions.p.work!.jobs).toHaveLength(0)
  const stale = reload(w)
  stale.factions.p.work!.tide = { site: 'exchange', kind: 'Guardian', start: start + 3000, end: end + 3000 }
  step(stale)
  expect(stale.factions.p.work!.jobs).toHaveLength(0)
  expect(stale.factions.p.work!.tide!.warded).toBeUndefined()
  home.inv = { Ice: 2, Cu: 2 }
  expect(send(w, 'ward')).toBe('')
  expect(a.jobs).toEqual([])
  expect(send(w, 'cycle', { sites: pair })).toBe('')
  const late = settlement()
  station(late.w)
  late.a.tide = { site: 'exchange', kind: 'Guardian', start: 1, end: late.w.tick + 20 }
  expect(send(late.w, 'ward', { path: 'expedition' })).toMatch(/too late/)
  expect(readyCrew(late.w, true)).toHaveLength(2)
})

it('expires a delayed patrol without letting it resolve a later threat', () => {
  const { w, a } = settlement()
  station(w)
  const start = w.tick
  a.tide = { site: 'exchange', kind: 'Guardian', start, end: start + 1200 }
  expect(send(w, 'ward', { path: 'expedition' })).toBe('')
  const soldiers = a.jobs[0].crew.map((id) => w.entities[id])
  soldiers[0].energy = 1
  step(w, 1000)
  const covered = reload(w)
  covered.entities[covered.factions.p.temple].inv = { Cu: 2, Ice: 2 }
  expect(send(covered, 'ward')).toBe('')
  expect(covered.factions.p.work!.jobs).toHaveLength(0)
  step(w, 200)
  expect(a.jobs).toEqual([])
  expect(soldiers.every((d) => d.mission === undefined)).toBe(true)
  expect(a.tide?.warded).toBeUndefined()
  expect(send(w, 'ward', { path: 'expedition', forecast: start })).toMatch(/forecast/)
})
