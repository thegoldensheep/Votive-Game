import { describe, it, expect } from 'vitest'
import { createWorld } from '../src/sim'
import { hallOverview } from '../src/civicPanel'
import { spawn, Good, Lot, Entity } from '../src/model'
import {
  onBuild,
  onBatch,
  onReceipt,
  onBirth,
  onSite,
  onManifest,
  cmdCivic,
  tickCivic,
  evidence,
  bonus,
  haste,
  rawBudget,
  landmarks,
  way,
} from '../src/civic'
import {
  prerequisite,
  pathTo,
  pathCost,
  bills,
  stageBill,
  prayers,
  devotionCosts,
  rows,
  prices,
} from '../src/discoveries'

function society() {
  const w = createWorld({ seed: 'mariner' }),
    f = w.factions.p,
    home = f.temple,
    t = w.entities[home]
  const make = (type: string, city = home, x = 30) =>
    spawn(w, { kind: type === 'dot' ? 'dot' : 'building', type, owner: 'p', home: city, x, y: 0 })
  const lot = (g: Good, n: number, extra: Partial<Lot> = {}): Lot => ({
    g,
    n,
    origin: home,
    owner: 'p',
    local: true,
    ...extra,
  })
  const issue = (cmd: string, target: string, extra: Record<string, unknown> = {}) =>
    cmdCivic(w, f, cmd, { ...extra, target })
  const tick = (times = 1) => {
    for (let i = 0; i < times; i++) {
      w.tick++
      tickCivic(w)
    }
  }
  const dot = make('dot'),
    hub = make('hub', '', 820)
  hub.home = hub.id
  const resident = make('dot', hub.id, 820)
  spawn(w, { kind: 'resource', type: 'O', regen: 2, x: 900, y: 10 })
  const a = make('foundry')
  const smelt = (batch: string, local = false, cooled = false) => {
    const b = local ? make('foundry', hub.id, 820) : a
    const all = lot('A', 2, { origin: b.home, batch })
    onBatch(w, b, [lot('O', 4, { origin: b.home })], [all], cooled)
    return all
  }
  return { w, f, t, hub, make, lot, dot, resident, smelt, issue, tick }
}
describe('capability evidence', () => {
  it.each(['depot', 'habitat', 'relay'])(
    '%s alternative counts after a split delivery, save, worker loss and replay',
    (type) => {
      const { w, f, t, make, lot, dot, smelt, tick } = society()
      onReceipt(w, dot, t, [lot('O', 4)])
      onBuild(w, make(type), [])
      const first = smelt('1'),
        second = smelt('2')
      onReceipt(w, dot, t, [first])
      onReceipt(w, dot, t, [first])
      onReceipt(w, dot, t, [{ ...second, n: 1 }])
      onReceipt(w, dot, t, [{ ...second, n: 1, delivered: true }])
      tick()
      expect(f.age).toBe(1)
      const next = structuredClone(w),
        d = next.entities[dot.id]
      onReceipt(next, d, next.entities[t.id], [{ ...second, n: 1 }])
      expect(next.factions.p.proof.alloy).toHaveLength(1)
      onReceipt(next, d, next.entities[t.id], [{ ...second, n: 1, offset: 1 }])
      d.dead = true
      tickCivic(next)
      expect(next.factions.p.age).toBe(2)
      expect(next.factions.p.proof.alloy).toHaveLength(2)
    },
  )
  it.each(['cool', 'research', 'devotion'])('III via %s without other alternatives', (route) => {
    const { w, f, t, make, lot, dot, smelt, tick, issue } = society()
    f.age = 2
    const k = lot('K', 2, { batch: 'cold' })
    onBatch(w, make('condenser'), [lot('I', 3)], [k])
    onReceipt(w, dot, t, [lot('X', 1), k])
    if (route === 'cool') for (let i = 0; i < 3; i++) smelt(String(i), false, true)
    if (route === 'research') {
      f.knowledge = 800
      f.tech = ['g1', 's1']
      issue('learn', 'i2')
      issue('learn', 'g2')
    }
    if (route === 'devotion') {
      f.devotion = 20
      issue('bless', 'Pulse')
    }
    tick(2)
    expect(f.age).toBe(3)
    expect(evidence(w, f, 3).choice.filter((c) => c.met)).toHaveLength(1)
  })
  it.each(['support', 'research', 'manifest'])('IV via %s with a domestic circuit check', (route) => {
    const { w, f, make, lot, tick, issue } = society()
    f.age = 3
    const dock = make('dock')
    onBuild(w, dock, [lot('B', 3), lot('B', 1, { owner: 'r2' })])
    onSite(w, f, make('survey'))
    if (route === 'support') onBuild(w, make('tower'), [lot('B', 5)])
    if (route === 'research') {
      f.knowledge = 2500
      f.tech = ['g2', 's2']
      issue('learn', 'l3')
      issue('learn', 's3')
    }
    if (route === 'manifest') onManifest(w, dock)
    tick(2)
    expect(f.age).toBe(3)
    onBuild(w, dock, [lot('B', 4)])
    tick()
    expect(f.age).toBe(4)
    expect(evidence(w, f, 4).choice.filter((c) => c.met)).toHaveLength(1)
  })
  it.each(['industry', 'exchange'])('V via %s only in active city with its own birth and alloy', (route) => {
    const { w, f, t, make, lot, dot, hub, resident, smelt, tick } = society()
    f.age = 4
    onBuild(w, hub, [])
    onReceipt(w, resident, hub, [smelt('1', true)])
    onBuild(w, make('accumulator'), [lot('E', 2)])
    const watch = make('watch', hub.id)
    const ore = lot('O', 10, { origin: hub.id }),
      alloy = lot('A', 4, { origin: hub.id })
    onBuild(w, watch, [ore, { ...alloy, local: false }])
    if (route === 'industry') onBuild(w, watch, [ore, alloy])
    if (route === 'exchange') {
      const incoming = lot('I', 6, { origin: hub.id, via: 'long' })
      onReceipt(w, dot, t, [incoming])
      expect(evidence(w, f, 5).choice[0].value).toBe(0)
      const condenser = make('condenser')
      for (const batch of ['x', 'x', 'y']) {
        if (batch === 'y') expect(evidence(w, f, 5).choice[0].value).toBe(1)
        onBatch(w, condenser, [{ ...incoming, n: 3 }], [lot('K', 2, { batch })])
      }
    }
    onBirth(w, resident, [ore, lot('O', 1)])
    tick()
    expect(f.age).toBe(4)
    expect(evidence(w, f, 5).choice.filter((c) => c.met)).toHaveLength(1)
    t.inv.push(lot('O', 80))
    resident.dead = true
    onBirth(w, resident, [{ ...ore, n: 8 }])
    tick()
    expect(f.age).toBe(4)
    make('dot', hub.id)
    tick(20)
    expect(f.age).toBe(5)
    hub.dead = true
    tick(20)
    expect(f.age).toBe(5)
  })
  it('retrofits the exact foreign subset and leaves a finite physical cache', () => {
    const { w, f, lot, make, tick, issue } = society()
    f.age = 3
    const b = make('dock')
    b.installed = [lot('B', 1), lot('B', 3, { owner: 'r1' })]
    expect(issue('retrofit', b.id)).toBe('')
    b.inv.push(lot('B', 2))
    tick()
    expect(f.proof?.dock).toBeUndefined()
    b.inv.push(lot('B', 1))
    tick()
    expect(f.proof.dock).toHaveLength(1)
    expect(b.inv).toHaveLength(0)
    expect(b.installed).toEqual([lot('B', 4)])
    const cache = Object.values(w.entities).find((e) => e.kind === 'cache')!
    expect(cache.inv).toEqual([lot('B', 3, { owner: 'r1' })])
  })
  it('rejects imports that came from the receiving city', () => {
    const { w, f, lot, make, hub } = society()
    onBuild(w, hub, [])
    onBatch(w, make('condenser'), [lot('I', 3, { via: 'return' })], [lot('K', 2, { batch: 'a' })])
    expect(evidence(w, f, 5).choice[0].value).toBe(0)
  })
})
describe('civic life', () => {
  it('shows shared research progress and queue controls separately from each hall’s staff', () => {
    const { w, f, t, make, dot, issue, tick } = society()
    const west = make('hall'), east = make('hall')
    const inspect = (e: Entity, view = {}) =>
      hallOverview({ w, f, e, city: t, panel: 'inspect', selected: e.id, q: '', filter: '', view })
    f.age = 2
    dot.name = 'Reed <A>'
    expect(inspect(west)).toContain('No active research')
    expect(issue('learn', 'i1')).toBe('')
    expect(issue('learn', 'i2')).toBe('')
    expect(issue('learn', 's1')).toBe('')
    expect(inspect(west)).toContain('No active researchers')
    expect(issue('study', dot.id, { site: west.id })).toBe('')
    tick(20)
    f.knowledge = 5
    const body = inspect(west)
    expect(body).toContain('Efficient holds')
    expect(body).toContain('+1 worker capacity')
    expect(body).toContain('5/20 knowledge · +0.5/s')
    expect(body).toContain('width:25%')
    expect(body).toContain('30 s left')
    expect(body).toContain('3/3 including current')
    expect(body).toContain('Move Smelting rhythm earlier')
    expect(body).toContain('Remove Shared quarters')
    expect(body).toContain('Browse research')
    expect(body).toContain('Reed &#60;A&#62;')
    expect(body).toContain('Release to Auto')
    expect(inspect(east)).not.toContain('Release to Auto')
    expect(inspect(east)).toContain('All researchers · 1')
    expect(inspect(east, { allResearchers: east.id })).toContain('Reed &#60;A&#62;')
    expect(issue('unlearnQueue', 'i1')).toBe('')
    expect(inspect(east)).toContain('Needs Efficient holds')
    expect(f.knowledge).toBe(5)
  })
  it('shows missing temple crystals instead of predicting a spell will complete without them', () => {
    const { w, f, t, make, issue, lot } = society()
    const e = make('hall')
    f.age = 3
    f.knowledge = 120
    f.tech = ['ember2']
    expect(issue('learn', 'ember3')).toBe('')
    const inspect = () =>
      hallOverview({ w, f, e, city: t, panel: 'inspect', selected: e.id, q: '', filter: '', view: {} })
    expect(inspect()).toContain('Ember III')
    expect(inspect()).toContain('48 damage')
    expect(inspect()).toContain('0/2 Ember crystal at temple')
    expect(inspect()).not.toContain('No active researchers')
    t.inv.push(lot('R', 2))
    expect(inspect()).toContain('Ready')
  })
  it('finds least-cost backfill and grants four full paths', () => {
    expect(pathCost(pathTo('g5', []))).toBe(8270)
    expect(pathTo('g3', ['l2', 'i2'])).toEqual(['g3'])
    expect(prerequisite('s3', ['l2', 'g1'])).toBe(false)
    const { f, tick, issue } = society()
    f.age = 5
    for (const r of rows) {
      for (let i = 1; i <= 5; i++) {
        const id = r + i
        f.knowledge = prices[i]
        expect(issue('learn', id)).toBe('')
        tick()
        expect(f.knowledge).toBe(0)
        expect(bonus(f, id)).toBeGreaterThan(0)
      }
    }
    expect(f.tech.length).toBe(20)
  })
  it('takes 160 s of arrived study for two starters and keeps old focus through interruption', () => {
    const { t, f, dot, tick, issue } = society()
    dot.x = dot.y = (t.r + 8) * Math.SQRT1_2
    expect(issue('study', dot.id)).toBe('')
    issue('learn', 'i1')
    issue('learn', 's1')
    tick(3199)
    expect(f.tech).toEqual(['i1'])
    tick()
    expect(f.tech).toEqual(['i1', 's1'])
    issue('refocus', 'i1')
    expect(bonus(f, 'i1')).toBe(2)
    issue('refocus', 's1')
    tick(1199)
    issue('unpost', dot.id)
    tick(10)
    expect(bonus(f, 'i1')).toBe(2)
    issue('study', dot.id)
    tick()
    expect(bonus(f, 'i1')).toBe(1)
    expect(bonus(f, 's1')).toBe(3)
  })
  it('requires 200 seconds of living prayer, charges once and cuts off fields on a fall', () => {
    const { w, f, dot, t, tick, issue } = society()
    f.age = 2
    dot.x = t.r + 8
    expect(issue('pray', dot.id)).toBe('')
    tick(3999)
    expect(f.devotion).toBe(19)
    tick()
    expect(issue('bless', 'Hasten')).toBe('')
    expect(issue('cast', 'Hasten')).toBe('')
    expect(issue('cast', 'Hasten')).not.toBe('')
    expect(haste(w, dot)).toBe(1.35)
    f.state = 'Fallen'
    tick(200)
    expect(haste(w, dot)).toBe(1)
    expect(f.devotion).toBe(0)
    expect(f.charge).toBe(65)
    expect(issue('pray', dot.id)).not.toBe('')
    f.state = 'Alive'
    tick()
    expect(issue('cast', 'Hasten')).not.toBe('')
  })
  it('honors prior ranks and costs for each branch', () => {
    const { f, issue } = society()
    f.age = 5
    f.devotion = devotionCosts.reduce((a, b) => a + b) * 3
    expect(issue('bless', 'Refuge')).not.toBe('')
    for (const branch of prayers) for (const node of branch) expect(issue('bless', node)).toBe('')
    expect(f.devotion).toBe(0)
    expect(f.equipped).toHaveLength(2)
  })
})
describe('dedication', () => {
  it('expands net stock once before rounding', () => {
    expect(rawBudget(bills[0], {})).toEqual({
      raw: { O: 760, I: 84, X: 80, F: 95, C: 160, R: 0, Z: 0 }, smelts: 190,
    })
    expect(rawBudget(bills[1], {})).toEqual({
      raw: { O: 612, I: 219, X: 65, F: 75, C: 132, R: 0, Z: 0 }, smelts: 153,
    })
    expect(rawBudget(bills[0], { E: 80, B: 120, A: 269, T: 30 }).raw)
      .toEqual({ O: 4, I: 0, X: 0, F: 0, C: 0, R: 0, Z: 0 })
  })
  it.each([0, 1, 2])('advances work %i in three separately funded stages', (i) => {
    const { w, f, t, make, lot, issue, dot, tick, hub } = society()
    f.age = 5
    const host = make('assembly', t.id, 120)
    expect(issue('startWork', host.id, { other: hub.id, x: 170, y: 0, i })).toBe('')
    dot.x = 188
    expect(issue('project', dot.id, { site: host.id })).toBe('')
    const m = landmarks(w)[0]
    for (let stage = 0; stage < 3; stage++) {
      for (const [key, n] of Object.entries(stageBill(i, stage))) host.inv.push(lot(key as Good, n))
      host.powered = false
      tick(10)
      host.powered = true
      tick(2399)
      expect(way(w, t.id, hub.id)).toBe(1)
      expect(m.stage).toBe(stage)
      tick()
      expect(m.stage).toBe(stage + 1)
    }
    expect(w.ledger.spent).toEqual(bills[i])
    expect(way(w, t.id, hub.id)).toBe(i === 1 ? 1.25 : 1)
  })
})
