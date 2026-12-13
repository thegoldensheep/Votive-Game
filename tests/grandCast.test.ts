import { readFileSync } from 'node:fs'
import { it, expect } from 'vitest'
import {
  castingOptions,
  destination,
  districts,
  fitsSockets,
  forecastCost,
  grandCost,
  grandProposal,
  grandIssue,
  localCrystal,
  readyCrew,
  sites,
  socketLayout,
  tickWork,
  validWork,
  won,
  type GreatWork,
  type Part,
  type Site,
} from '../src/campaign'
import { assemblyRate, castCrew, pressForecast } from '../src/dispatch'
import { projectCast } from '../src/castForecast'
import { spawn, type World } from '../src/model'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { workPanel, ledger } from '../src/workUI'
import { previewUpgrades } from '../src/upgradePreview'
import { worldWithoutConstruction } from './fixtures'

const reload = (w: World) => decodeSnapshot(encodeSnapshot(w)).world
const work = (w: World) => w.factions.p.work!
const send = (w: World, p: Record<string, unknown>) => command(w, 'work', p)
const pair: Site[] = ['exchange', 'reliquary']
const doctrines = ['forge', 'temple', 'passage'] as const
function settlement(doctrine: GreatWork['doctrine'] = 'forge') {
  const w = worldWithoutConstruction()
  const f = w.factions.p,
    a = work(w)
  f.autoSpawn = false
  f.age = 2
  f.gift = 'gates'
  f.charge = 90
  command(w, 'hold')
  a.blueprint = 'exchange'
  a.synced = true
  a.doctrine = doctrine
  for (const site of sites) {
    a.sites[site].open = true
    destination(w, site).inv = grandCost(site)
    spawn(w, { kind: 'dot', owner: 'p', home: f.temple, x: 0, y: 0 })
  }
  return w
}
function start(w: World) {
  const proposal = grandProposal(w)
  expect(proposal).toBeDefined()
  expect(send(w, proposal!)).toBe('')
  return work(w).cycle!
}
function arrive(w: World, p: Part, progress = 0) {
  delete w.entities[p.crew[0]].mission
  p.crew = []
  p.stage = 'assembly'
  p.progress = progress
  p.timing!.pressed = p.timing!.arrived = w.tick
}

it('N50 exhausts the 90 distributions, including stretched last sockets', () => {
  const a = work(settlement())
  let legal = 0,
    triples = 0,
    singles = 0,
    victories = 0
  for (let i = 0; i <= 8; i++)
    for (let j = 0; j <= 8; j++)
      for (let k = 0; k <= 8; k++) {
        const counts = [i, j, k]
        const possible = (ns: number[]) => ns.reduce((sum, n) => sum + Math.max(2, n), 0) <= 8
        a.installed = sites.flatMap((s, n) => Array(counts[n]).fill(s))
        expect(fitsSockets(a, sites)).toBe(possible(counts.map((n) => n + 1)))
        if (!possible(counts)) continue
        legal++
        if (fitsSockets(a, sites)) triples++
        if (won(a)) victories++
        const ordinary = castingOptions(a)
        expect(ordinary.length === 0).toBe(won(a))
        if (ordinary[0]?.length === 1) singles++
        for (const option of ordinary) expect(fitsSockets(a, option)).toBe(true)
      }
  expect([legal, triples, singles, victories]).toEqual([90, 38, 21, 6])
})

it('D13 D46 N02 only pays a fully reviewed proposal and leaves an ordinary pair available', () => {
  const w = settlement(),
    a = work(w)
  a.pressPass = true
  const proposal = grandProposal(w)!
  const stale = (p: object) => {
    const before = structuredClone(w)
    expect(send(w, { ...proposal, ...p })).toBeTruthy()
    expect(w).toEqual(before)
  }
  stale({ targets: [...proposal.targets].reverse() })
  stale({ bills: sites.map((s) => districts[s].recipe) })
  stale({ sites: [...sites].reverse() })
  stale({ doctrine: 'temple' })
  stale({ cycle: 1 })
  stale({ crew: { ...proposal.crew, crucible: proposal.crew.exchange } })
  stale({ pass: false })
  destination(w, 'crucible').inv.Orange!--
  stale({})
  expect(workPanel(w, false)).toContain('Stage for Grand Cast')
  const copy = reload(w)
  expect(send(copy, { op: 'cycle', sites: pair })).toBe('')
  expect(send(w, { op: 'stage', site: 'crucible', grand: true })).toBe('')
  expect(a.jobs[0].cost).toEqual(grandCost('crucible'))
  expect(send(w, { op: 'cancel', site: 'crucible' })).toBe('')
  destination(w, 'crucible').inv.Orange!++
  expect(grandIssue(w, proposal)).toBe('')
  const preview = previewUpgrades(w, [{ type: 'work', p: proposal }])
  expect(work(preview).cycle?.grand).toBe(true)
  expect(a.cycle).toBeUndefined()
  expect(send(w, proposal)).toBe('')
  expect(a.pressPass).toBeUndefined()
  expect(a.cycle!.parts.map((p) => p.stage)).toEqual(['press', 'press', 'press'])
  for (const site of sites) expect(destination(w, site).inv[localCrystal[site]]).toBe(0)
  expect(work(reload(w)).cycle).toEqual(a.cycle)
  const broken = structuredClone(w)
  work(broken).cycle!.parts[1].crew = work(broken).cycle!.parts[0].crew
  expect(validWork(broken)).toBe(false)
  delete a.cycle!.grand
  expect(validWork(w)).toBe(false)
})

it.each(doctrines)(
  'p57 N31 · best of all 120 legal assignments for %s, then run the real chapter',
  (doctrine) => {
    const w = decodeSnapshot(readFileSync('tests/fixtures/Votive-Convergence-r9.json', 'utf8')).world
    expect(send(w, { op: 'doctrine', doctrine, confirm: true })).toBe('')
    for (const s of sites) destination(w, s).inv = { ...districts[s].recipe }
    const crew = readyCrew(w)
    expect(crew).toHaveLength(6)
    const plans = []
    for (const x of crew)
      for (const y of crew)
        for (const z of crew) {
          if (new Set([x, y, z]).size < 3) continue
          const dots = [x, y, z]
          const arrivals = sites.map((s, i) => pressForecast(w, dots[i], s).arrival).sort((x, y) => x - y)
          const finish = (period: number) =>
            arrivals.reduce((t, n) => Math.max(t, n - 1) + Math.ceil(period / assemblyRate(w)), 0)
          plans.push({ long: finish(600), short: finish(400), total: arrivals.reduce((x, y) => x + y, 0) })
        }
    expect(plans).toHaveLength(120)
    const best = plans.sort((x, y) => x.short - y.short || x.total - y.total)[0]
    const expected = { forge: [133.95, 103.95], temple: [118.95, 94.05], passage: [132.85, 102.85] }
    expect([Math.min(...plans.map((p) => p.long)) / 20, best.short / 20]).toEqual(expected[doctrine])
    const result = castCrew(w, [...sites])!
    expect([result.finish, result.total]).toEqual([best.short, best.total])
    for (const s of sites) destination(w, s).inv = grandCost(s)
    const projected = projectCast(w, grandProposal(w)!.crew)!
    start(w)
    const began = w.tick
    while (work(w).cycle && w.tick < began + 2400) step(w)
    expect(work(w).installed).toHaveLength(3)
    expect(work(w).reports![0].parts.every((p) => p.timing?.arrived && p.timing?.installed)).toBe(true)
    expect(projected.late).toBe(0)
    expect(work(reload(w)).installed).toEqual(work(w).installed)
  },
  30000,
)

it.each([0, 1, 2])('D48 N37 D50 · recover a triple with %i installed and no refunds', (count) => {
  const w = settlement()
  const c = start(w)
  w.tick = 2400 - count * 400 - (count ? 0 : 1)
  if (count) for (const p of c.parts) arrive(w, p)
  step(w, 2400 - w.tick)
  const original = socketLayout(work(w))
  const copy = reload(w),
    a = work(copy)
  expect(a.installed.length).toBe(count)
  expect(socketLayout(a)).toEqual(original)
  expect(original.size).toBe(count)
  expect([...original.values()].every((s) => !s.outline)).toBe(true)
  for (const s of sites) {
    expect(destination(copy, s).inv[localCrystal[s]]).toBe(0)
    if (!a.installed.includes(s)) expect(forecastCost(copy, s)).toEqual({ Ice: 1 })
  }
  expect(grandIssue(copy, grandProposal(copy))).toBeTruthy()
  const cold = sites.filter((s) => a.sites[s].cold)
  const retry = [...cold, ...a.installed].slice(0, 2)
  for (const s of retry) destination(copy, s).inv = forecastCost(copy, s)
  expect(send(copy, { op: 'cycle', sites: retry })).toBe('')
  expect(a.cycle!.parts[0].duration).toBe(300)
  step(copy, 2400)
  expect(a.installed.length).toBe(count + 2)
  if (!count) expect(a.sites.crucible.cold).toBe(true)
  expect(validWork(copy)).toBe(true)
})

it('D39 N36 N40 · exactly one protected courier without changing the tide or normal work', () => {
  const w = settlement(),
    a = work(w)
  start(w)
  w.tick = 2399
  step(w)
  a.tide = { site: 'exchange', kind: 'Guardian', start: w.tick, end: w.tick + 1200 }
  const tide = structuredClone(a.tide)
  const b = w.entities[w.factions.p.temple]
  b.inv.Ice = 2
  const pass = { op: 'restage', site: 'exchange', cycle: a.cycleIndex }
  expect(send(w, pass)).toBe('')
  expect(send(w, pass)).toBeTruthy()
  const copy = reload(w)
  expect(send(copy, pass)).toBeTruthy()
  step(copy, 599)
  expect(destination(copy, 'exchange').inv.Ice).toBe(1)
  expect(send(copy, { op: 'cycle', sites: pair })).toMatch(/restaging/)
  step(copy)
  expect(work(copy).tide).toEqual(tide)
  expect(send(copy, { op: 'cycle', sites: pair })).toBe('')
  expect(work(copy).recovery).toBeUndefined()
})

it('N49 · names a withheld material and persists an eight-report account beyond graph retention', () => {
  const w = settlement()
  destination(w, 'exchange').inv.Ice = 0
  expect(send(w, { op: 'cycle', sites: pair })).toBe('')
  step(w)
  w.tick = 2399
  step(w)
  w.tick += 6200
  const copy = reload(w)
  expect(work(copy).reports![0].parts[0].timing!.shortages.Ice).toBe(3)
  expect(ledger(copy)).toMatch(/peak shortage 3 .*Ice/i)
  work(copy).reports![0].parts[0].timing!.arrived = 99999
  expect(validWork(copy)).toBe(false)
})

it.each(doctrines)(
  'D43 · %s can save a component or spend its intervention without improving the finish',
  (doctrine) => {
    for (const useful of [true, false]) {
      const w = settlement(doctrine),
        a = work(w)
      const target = destination(w, 'exchange')
      target.inv.Ice! += 2
      const [first, second, third] = start(w).parts
      // Two presses have already returned. Is the intervention on the
      // remaining leg actually needed? Both branches start from the same save.
      w.tick = 1300
      arrive(w, third, 399)
      arrive(w, second, doctrine === 'temple' && useful ? 0 : 399)
      for (let i = 0; i < 2; i++) {
        w.tick++
        tickWork(w)
      }
      const courier = w.entities[first.crew[0]]
      if (doctrine === 'forge') {
        first.progress = useful ? 700 : 1099
        Object.assign(courier, { x: target.x, y: target.y })
      } else if (doctrine === 'passage') {
        first.stage = 'return'
        first.timing!.pressed = w.tick
        first.progress = 0
        Object.assign(courier, { x: useful ? 550 : 0, y: 0 })
      } else arrive(w, first)
      const baseline = projectCast(w)!
      const alternate = projectCast(w, undefined, 'exchange')!
      if (useful) expect(alternate.finish).toBeLessThan(baseline.finish)
      else expect(alternate.finish).toBe(baseline.finish)
      const remaining = useful ? Math.floor((baseline.finish + alternate.finish) / 2) : baseline.finish + 40
      w.tick = 2400 - remaining
      const passive = reload(w)
      expect(send(w, { op: 'intervene', site: 'exchange', cycle: a.cycleIndex })).toBe('')
      expect(send(w, { op: 'intervene', site: 'exchange', cycle: a.cycleIndex })).toBeTruthy()
      const active = reload(w)
      for (const branch of [active, passive]) step(branch, remaining)
      expect(work(active).installed.length).toBe(3)
      expect(work(passive).installed.length).toBe(useful ? 2 : 3)
      if (!useful) expect(work(active).reports![0].end).toBe(work(passive).reports![0].end)
    }
  },
)

it('N44 · three returns cannot purchase a third chamber or spend more than one mana per second', () => {
  const w = settlement('temple'),
    a = work(w)
  const c = start(w)
  w.tick = 1450
  for (const part of c.parts) arrive(w, part)
  expect(send(w, { op: 'intervene', site: 'exchange' })).toBe('')
  step(w, 90)
  expect(w.factions.p.charge).toBe(85.5)
  expect(c.parts.map((p) => p.progress)).toEqual([108, 90, 0])
  w.factions.p.charge = 0
  step(w, 1)
  expect(c.parts.map((p) => p.progress)).toEqual([109, 90, 0])
  const copy = reload(w)
  step(copy, 300)
  expect(work(copy).installed.length).toBe(1)
  expect(work(copy).cycle!.parts[1].progress).toBe(99)
  expect(work(copy).cycle!.parts[2].progress).toBe(0)
  expect(a.cycle!.parts[0].progress).toBe(109)
})

it('N14 D50 · overlapping flex claims stay at their exact preview positions through an out-of-order return', () => {
  const w = settlement()
  const a = work(w)
  a.installed = ['exchange', 'exchange', 'reliquary', 'reliquary']
  const layout = socketLayout(a, sites)
  const c = start(w)
  w.tick = 1700
  arrive(w, c.parts[1], 399)
  step(w)
  const copy = reload(w)
  for (const [slot, item] of layout) {
    const actual = socketLayout(work(copy)).get(slot)!
    expect(actual.site).toBe(item.site)
    if (item.site === 'reliquary') expect(actual.outline).toBe(false)
  }
  step(copy, 699)
  expect(socketLayout(work(copy)).size).toBe(5)
  expect(work(copy).sites.exchange.cold).toBe(true)
  expect(work(copy).sites.crucible.cold).toBe(true)
})

it('N31 · a single preferred Engineer can hold exactly one press and overrides remain binding', () => {
  const w = settlement()
  const [engineer, second, third] = readyCrew(w)
  engineer.career = 'engineer'
  for (const site of sites)
    expect(pressForecast(w, engineer, site).arrival).toBeLessThan(pressForecast(w, second, site).arrival)
  const crew = castCrew(w, [...sites], { exchange: third.id, reliquary: engineer.id })!
  expect(crew.workers.map((p) => p.dot.id)).toEqual([third.id, engineer.id, second.id])
  expect(castCrew(w, [...sites], { exchange: engineer.id, reliquary: engineer.id })).toBeUndefined()
})

it('N02 N36 · unattended wealth never launches a cast or moves a tide', () => {
  const rich = settlement(),
    normal = reload(rich)
  for (const site of sites) destination(rich, site).inv.Ice = 50
  for (const w of [rich, normal]) {
    for (let i = 0; i < 2; i++) {
      w.tick++
      tickWork(w)
      w.tick = work(w).tide!.end
    }
    expect(work(w).cycleIndex).toBe(0)
    expect(work(w).cycle).toBeUndefined()
  }
  expect(work(rich).tide).toEqual(work(normal).tide)
  work(rich).tide = { kind: 'Guardian', site: 'crucible', start: rich.tick + 10, end: rich.tick + 1210 }
  expect(workPanel(rich, false)).toContain('Crucible trip overlaps Guardian')
  rich.tick += 10
  const before = structuredClone(rich)
  expect(send(rich, grandProposal(rich)!)).toMatch(/Guardian/)
  expect(rich).toEqual(before)
})
