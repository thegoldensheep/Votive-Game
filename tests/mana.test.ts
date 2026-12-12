import { describe, expect, it } from 'vitest'
import { command, createWorld, step } from '../src/sim'
import { canRekindle, manaCap, manaRate, spellStats } from '../src/mana'
import { tickCivic } from '../src/civic'
import { tickWar } from '../src/war'
import { dist, live, spawn, Good } from '../src/model'
import { count, audit, put, record } from '../src/stock'
import { encodeSnapshot, decodeSnapshot } from '../src/snapshot'

function setup() {
  const w = createWorld({ seed: 'rekindled', aggression: 0 })
  const f = w.factions.p, t = w.entities[f.temple], g = w.entities[f.god]
  const dot = () => spawn(w, { kind: 'dot', owner: f.id, home: t.id, x: t.r + 8, y: 0, maxHp: 12 })
  const lot = (g: Good, n: number) => ({g, n, owner: f.id, origin: t.id})
  const add = (where: typeof g, good: Good, n: number) => {
    const lots = [lot(good, n)]
    put(where.inv, lots)
    record(w, lots, 'made', 'fixture')
  }
  const order = (type: string, target: string, extra = {}) => command(w, type, {target, ...extra})
  const pass = (n: number) => { while (n-- > 0) step(w) }
  const pray = (n: number) => {
    while (n-- > 0) {
      w.tick++
      tickCivic(w)
    }
  }
  return {w, f, t, g, add, order, pass, pray, dot}
}

describe('Divine work', () => {
  it('only restores mana from physically present active temple worshippers, with diminishing returns', () => {
    const {f, t, dot, order, pray} = setup()
    f.charge = 0
    pray(20)
    expect(f.charge).toBe(0)
    for (const [i, rate] of [2, 3, 3.5, 4].entries()) {
      const d = dot()
      const angle = i * Math.PI / 2
      d.x = (t.r + 8) * Math.cos(angle)
      d.y = (t.r + 8) * Math.sin(angle)
      expect(order('pray', d.id)).toBe('')
      const start = f.charge
      pray(20)
      expect(manaRate(f)).toBe(rate)
      expect(f.charge).toBe(start + rate)
    }
    expect(f.devotion).toBe(0)
    t.jobs.Pray = 0
    pray(1)
    expect(manaRate(f)).toBe(0)
    t.jobs.Pray = 2
    f.age = 2
    pray(200)
    expect(f.devotion).toBe(4)
  })
  it('recovers at zero mana with a full hold and no workers, without losing goods or allowing free travel', () => {
    const {w, f, g, t, order, add, pass} = setup()
    g.x = 500
    add(g, 'X', 24)
    f.charge = 0
    expect(command(w, 'rekindle')).toBe('')
    expect(command(w, 'move', {x:600,y:0})).toBeTruthy()
    pass(250)
    expect(dist(g,t)).toBeLessThanOrEqual(36.001)
    expect(f.kindling).toBe(20)
    expect(count(live(w).find(e => e.kind === 'cache')!.inv)).toBe(24)
    const x = g.x
    command(w,'move',{x:700,y:0})
    pass(5)
    expect(g.x).toBe(x)
    const ore = live(w).find(e => e.type === 'O' && dist(e,t) < 300 && e.surveyed.p)!
    expect(order('mine', ore.id)).toBe('')
    pass(200)
    expect(count(g.inv,'O')).toBe(8)
    expect(order('birth',g.id)).toBe('')
    expect(canRekindle(w,f)).toBe(false)
    pass(42)
    expect(live(w, f.id).filter(e => e.kind === 'dot')).toHaveLength(1)
    expect(canRekindle(w,f)).toBe(false)
    expect(f.kindling).toBeUndefined()
    expect(audit(w).filter(v => v.difference)).toEqual([])
  })
  it('can restart interrupted recovery and never spends ore on a rejected birth', () => {
    const {w,f,g,add,order} = setup()
    f.kindling = .1
    f.charge = 0
    add(g, 'O', 8)
    expect(order('birth',g.id)).toBeTruthy()
    expect(count(g.inv,'O')).toBe(8)
    expect(command(w,'rekindle')).toBe('')
  })
  it('charges movement, mining, pickup and delivery only when they occur', () => {
    const {w, f, g, t, order, add, pass} = setup()
    g.x = t.r + 10
    g.y = 0
    expect(order('loadShip',t.id,{g:'X'})).toBeTruthy()
    expect(f.charge).toBe(100)
    add(t, 'X', 4)
    expect(order('loadShip',t.id,{g:'X'})).toBe('')
    pass(20)
    expect(f.charge).toBe(99)
    expect(order('unload', t.id)).toBe('')
    pass(20)
    expect(f.charge).toBe(98)
    expect(count(t.inv, 'X')).toBe(4)
    expect(command(w,'move',{x:333,y:0})).toBe('')
    pass(20)
    expect(f.charge).toBe(97.5)
    const ore = live(w).find(e=>e.type==='O' && e.surveyed.p)!
    g.x = ore.x
    g.y = ore.y
    expect(order('mine',ore.id)).toBe('')
    pass(20)
    expect(f.charge).toBe(95.5)
  })
  it('delivers both kinds of upgrades once and suspends a conduit without power', () => {
    const {w,f,t,order,add,dot,pray} = setup()
    f.age = 5
    f.charge = 40
    expect(order('manaUpgrade', t.id, {upgrade:'reservoir'})).toBe('')
    pray(2)
    expect(t.request).toMatchObject({B:4,Z:2})
    add(t,'B',4)
    add(t,'Z',2)
    pray(1)
    expect(manaCap(f)).toBe(125)
    expect(f.charge).toBe(40)
    expect(order('manaUpgrade', t.id, {upgrade:'celestial'})).toBe('')
    add(t,'T',6)
    add(t,'E',4)
    add(t,'Z',4)
    pray(1)
    expect(manaCap(f)).toBe(150)
    const court = spawn(w,{kind:'building',type:'court',x:75,y:5,owner:f.id,home:t.id})
    expect(order('manaUpgrade', court.id, {upgrade:'conduit'})).toBe('')
    add(court,'W',4)
    add(court,'X',2)
    add(court,'B',2)
    expect(order('pray',dot().id)).toBe('')
    pray(20)
    expect(f.charge).toBe(42.5)
    court.powered = false
    pray(20)
    expect(f.charge).toBe(44.5)
    expect(audit(w).filter(v => v.difference)).toEqual([])
  })
})
describe('Divine combat', () => {
  it('uses one shared cooldown across control changes, and guards without spending the last 20 mana', () => {
    const {w,f,g,dot,order} = setup()
    expect([30,31,60,95,96].map(d=>spellStats(f,d).damage)).toEqual([36,12,8,3,0])
    const foe = w.entities[w.factions.r1.god]
    foe.x = g.x + 20
    foe.y = g.y
    foe.avoidCombat = true
    const d = dot()
    expect(order('attack',foe.id)).toBe('')
    tickWar(w)
    expect(foe.hp).toBe(284)
    expect(f.charge).toBe(92)
    expect(order('control',d.id)).toBe('')
    w.tick = 15
    tickWar(w)
    expect(foe.hp).toBe(284)
    w.tick++
    tickWar(w)
    expect(foe.hp).toBe(272)
    expect(g.shot.spell).toBe('tide')
    f.charge = 24
    w.tick += 16
    tickWar(w)
    expect(foe.hp).toBe(272)
  })
  it('finishes an order, returns home and breaks off to recover, handing control back instantly', () => {
    const {w,f,t,g,order,pass,dot} = setup()
    expect(command(w,'move',{x:290,y:0})).toBe('')
    expect(order('control',dot().id)).toBe('')
    pass(30)
    expect(g.x).toBeGreaterThan(140)
    pass(120)
    expect(dist(g,t)).toBeLessThan(45)
    g.hp = 110
    g.x = 180
    pass(2)
    expect(g.retreat).toBe(t.id)
    expect(g.dest).toBeTruthy()
    expect(order('control',g.id)).toBe('')
    expect(f.controlled).toBe(g.id)
    expect(g.dest).toBeUndefined()
    expect(g.retreat).toBeUndefined()
  })
  it('charges knowledge and delivered crystals only once, keeping civic requirements independent', () => {
    const {w,f,t,order,add,pray} = setup()
    f.knowledge = 500
    expect(order('learn','ember2')).toBeTruthy()
    f.age=3
    expect(order('learn','ember3')).toBeTruthy()
    expect(order('learn','ember2')).toBe('')
    expect(order('learn','ember3')).toBe('')
    expect(order('earlier','ember3')).toBeTruthy()
    pray(2)
    expect(f.tech).toEqual(['ember2'])
    expect(t.request.R).toBe(2)
    expect(f.knowledge).toBe(440)
    add(t,'R',2)
    pray(1)
    expect(f.knowledge).toBe(320)
    expect(f.proof?.learn2).toBeUndefined()
    expect(f.proof?.learn3).toBeUndefined()
    expect(count(t.inv,'R')).toBe(0)
    const restored = decodeSnapshot(encodeSnapshot(w)).world
    expect(spellStats(restored.factions.p, 25)).toMatchObject({rank:3,damage:48,chains:1})
    expect(audit(w).filter(v => v.difference)).toEqual([])
  })
})

it('keeps secondary spell hits local, hostile and limited to combatants', () => {
  const {w,f,g,order,dot} = setup()
  f.tech = ['ember2', 'ember3', 'ember4', 'ember5']
  const enemy = w.factions.r1
  const foe = w.entities[enemy.god]
  foe.x = g.x + 22
  foe.y = g.y
  foe.avoidCombat = true
  const ally = dot()
  const targets = [1, 2, 3, 4].map(n => spawn(w, {kind:'dot', x:foe.x + n, y:foe.y,
    role:n === 1 ? 'auto' : 'soldier', owner:enemy.id, home:enemy.temple, maxHp:24, avoidCombat:true}))
  expect(order('attack', foe.id)).toBe('')
  tickWar(w)
  expect(foe.hp).toBe(260)
  expect(ally.hp).toBe(12)
  expect(targets.map(d => d.hp)).toEqual([24,9,9,24])
  expect(g.shot.chains).toHaveLength(2)
  expect(f.charge).toBe(92)
})

it('combines temple crystal bills and releases only the canceled spell claim', () => {
  const {w,t,f,order,pray,add} = setup()
  f.age = 3
  f.tech = ['tide2']
  f.knowledge = 120
  expect(order('manaUpgrade', t.id, {upgrade:'reservoir'})).toBe('')
  expect(order('learn', 'tide3')).toBe('')
  expect(t.request.Z).toBe(4)
  add(t,'Z',2)
  expect(order('unlearnQueue', 'tide3')).toBe('')
  expect(t.request.Z).toBe(2)
  expect(count(t.inv,'Z')).toBe(2)
  add(t,'B',4)
  pray(1)
  expect(manaCap(f)).toBe(125)
  expect(t.request.Z).toBeUndefined()
  expect(audit(w).filter(v => v.difference)).toEqual([])
})
