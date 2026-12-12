import { it, expect } from 'vitest'
import { createWorld, step, command } from '../src/sim'
import { live, spawn } from '../src/model'
import { count } from '../src/stock'
import { planDetail, panelSteward, previewPlan, tickSteward } from '../src/steward'
import { settleFrontier } from '../src/rivals'
import { encodeSnapshot, decodeSnapshot } from '../src/snapshot'

it('copies construction settings, leaves lots untouched and omits blocked sites', () => {
  const w = createWorld({ seed: 'cluster' })
  const f = w.factions.p
  f.age = 3
  const t = w.entities[f.temple]
  const s = spawn(w, {
    kind: 'building',
    owner: 'p',
    home: t.id,
    type: 'depot',
    x: -64,
    y: 0,
    r: 14,
    priority: 4,
    target: { O: [4, 15] },
    inv: [{ origin: t.id, owner: 'p', n: 8, g: 'O' }],
  })
  spawn(w, {
    kind: 'building',
    owner: 'p',
    home: t.id,
    type: 'foundry',
    x: -64,
    y: 52,
    r: 15,
    cool: true,
    upgrade: 'rapid',
  })
  expect(command(w, 'savePlan', { target: s.id, radius: 70 })).toBe('')
  expect(previewPlan(w, f, 0, s).every((site) => site.error)).toBe(true)
  expect(command(w, 'plan', { x: s.x, y: s.y, index: 0 })).toBeTruthy()
  expect(planDetail(w, f, 0, { x: 0, y: -52 })).toContain('1 / 2 valid')
  expect(command(w, 'plan', { x: 0, y: -52, index: 0 })).toBe('')
  const copies = live(w, 'p').filter((e) => !e.built)
  expect(copies.length).toBe(1)
  const copy = copies[0]
  expect(copy.target.O).toEqual([4, 15])
  expect(copy.priority).toBe(4)
  copy.target.O[0] = 0
  expect(s.target.O[0]).toBe(4)
  expect(f.plans[0].sites[0].targetBands.O[0]).toBe(4)
  expect(copy.inv.length).toBe(0)
  expect(count(s.inv)).toBe(8)
})

it('local fabrication uses real ore, honors retention, freezes on loss of authority and preserves one birth', () => {
  const w = createWorld({ seed: 'workforce' })
  const f = w.factions.p,
    t = w.entities[f.temple]
  const target = t.id
  t.inv = [{ owner: 'p', origin: t.id, n: 9, g: 'O' }]
  expect(command(w, 'census', { target, value: 1 })).toBeTruthy()
  f.age = 2
  expect(command(w, 'census', { target, value: 1 })).toBe('')
  expect(command(w, 'keepOre', { target, value: 2 })).toBe('')
  tickSteward(w)
  expect(t.fab).toBeUndefined()
  expect(command(w, 'keepOre', { target, value: 1 })).toBe('')
  f.state = 'Fallen'
  tickSteward(w)
  expect(t.fab).toBeUndefined()
  f.state = 'Alive'
  tickSteward(w)
  expect(count(t.inv)).toBe(1)
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  for (let i = 0; i < 400; i++) step(copy)
  const roster = live(copy, 'p').filter((d) => d.kind === 'dot')
  expect(roster).toHaveLength(1)
  expect(command(copy, 'rename', { target: roster[0].id, value: '<Iris>' })).toBe('')
  const html = panelSteward({
    w: copy,
    f: copy.factions.p,
    city: copy.entities[t.id],
    e: roster[0],
    panel: 'inspect',
    selected: roster[0].id,
    q: '',
    filter: '',
    view: {},
  })
  expect(html).not.toContain('<Iris>')
  expect(html).toContain('&#60;Iris&#62;')
})

it('starts a new rival only on physical approach with the same zero-inventory bootstrap', () => {
  const w = createWorld({ seed: 'remote', abundance: 1.5 })
  settleFrontier(w)
  expect(Object.keys(w.factions)).toHaveLength(3)
  const god = w.entities[w.factions.p.god]
  god.x = 8192
  settleFrontier(w)
  const faction = w.factions.r1_0
  expect(faction).toBeTruthy()
  expect(live(w, faction.id).map((e) => e.kind)).toEqual(['building', 'god'])
  const fields = live(w).filter((d) => d.kind === 'resource' && d.home === faction.temple)
  expect(fields.find((d) => d.type === 'O')?.cap).toBe(2700)
  expect(count(w.entities[faction.temple].inv)).toBe(0)
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  settleFrontier(copy)
  expect(Object.keys(copy.factions)).toHaveLength(4)
  for (let i = 0; i < 440; i++) step(copy)
  expect(copy.factions[faction.id].firstDot).toBeTruthy()
  expect(copy.factions[faction.id].proof.ore).toHaveLength(1)
})

it('rival productivity scales work and leaves starting stock and first military strength unchanged', () => {
  const a = createWorld({ seed: 'work', productivity: 0.5 })
  const b = createWorld({ seed: 'work', productivity: 2 })
  expect(a.entities).toEqual(b.entities)
  for (let i = 0; i < 150; i++) {
    step(a)
    step(b)
  }
  expect(a.factions.r1.firstDot).toBeUndefined()
  expect(b.factions.r1.firstDot).toBeTruthy()
  expect(live(b, 'r1').some((e) => e.role === 'soldier')).toBe(false)
  expect(a.entities[a.factions.r1.god].hp).toBe(b.entities[b.factions.r1.god].hp)
})

it('reports an observed contact once and never reports an unseen approach', () => {
  const w = createWorld()
  const other = w.entities[w.factions.r1.god]
  tickSteward(w)
  expect(w.events.some((e) => e.kind === 'alert')).toBe(false)
  other.x = 150
  other.y = 40
  w.tick = 20
  tickSteward(w)
  w.tick = 40
  tickSteward(w)
  expect(w.events.filter((e) => e.kind === 'alert')).toHaveLength(1)
  expect(w.events[0].text).toContain('Vesper')
})
