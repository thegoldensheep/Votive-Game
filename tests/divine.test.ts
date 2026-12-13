import { describe, expect, it } from 'vitest'
import { canCast, travelUnit } from '../src/divine'
import { live, spawn } from '../src/model'
import { stored } from '../src/production'
import { command, createWorld, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'

function settlement(age: 1 | 2 = 2) {
  const w = createWorld()
  command(w, 'hold') // Isolate spell costs from automatic construction and mining.
  const f = w.factions.p
  f.age = age
  if (age === 2) f.gift = 'gates'
  const base = { owner: 'p', home: f.temple, x: 0, y: 0 }
  const home = w.entities[f.temple]
  const build = (type: string) => spawn(w, { ...base, kind: 'building', type, x: -80 })
  const dot = () => spawn(w, { ...base, kind: 'dot' })
  const act = (a: string, p = {}) => command(w, a, p)
  const cast = (id: string, params = {}) => act('cast', { id, ...params })
  const restore = () => decodeSnapshot(encodeSnapshot(w)).world
  const ruin = live(w).find((e) => e.type === 'ruin')!
  const soldiers = (count: number) => {
    const station = build('station')
    return Array.from({ length: count }, (_, seat) =>
      spawn(w, { ...base, kind: 'dot', dotType: 'military', seated: true, post: station.id, seat }),
    )
  }
  return { w, f, home, build, dot, act, cast, restore, ruin, soldiers }
}

describe('Divine magic', () => {
  it('reveals a distant region without surveying, then consecrates a single school site with two prayers', () => {
    const { w, f, dot, cast, act } = settlement(1)
    expect(cast('revelation', { x: 500, y: 0 })).toBeTruthy()
    f.levels.revelation = 1
    const iron = spawn(w, { kind: 'resource', type: 'O', x: 610, y: 80, stock: 10, cap: 20 })
    expect(cast('revelation', { x: 590, y: 0 })).toBe('')
    expect(iron.seen).toBe(true)
    expect(iron.surveyed).toBe(false)
    expect(f.consecration).toBeUndefined()
    const point = { x: 0, y: 110 }
    expect(cast('revelation', point)).toContain('45s')
    expect(f.charge).toBe(80)
    for (let i = 0; i < 2; i++)
      expect(act('assign', { actor: dot().id, target: f.temple, confirm: true })).toBe('')
    step(w, 900)
    expect(cast('revelation', point)).toBe('')
    expect(f.consecration).toEqual(point)
    expect(act('build', { type: 'faithSchool', x: 0, y: -110 })).toBeTruthy()
    expect(act('build', { type: 'faithSchool', ...point })).toBe('')
    expect(f.consecration).toBeUndefined()
  })

  it('validates and charges gates once, preserves task and cargo, and never sends God or a return trip through', () => {
    const { w, f, dot, cast, act, restore } = settlement(1)
    const entrance = { x: -70, y: 0 },
      exit = { x: 180, y: 0 }
    f.levels.gate = 1
    expect(canCast(w, 'gate', entrance)).toBe('')
    expect(cast('gate', entrance)).toBeTruthy()
    expect(cast('gate', { ...entrance, exit: { x: 0, y: 0 } })).toBeTruthy()
    expect(cast('gate', { ...entrance, exit: { x: Infinity, y: 0 } })).toBeTruthy()
    expect(f.charge).toBe(100)
    expect(cast('gate', { ...entrance, exit })).toBe('')
    const d = dot()
    Object.assign(d, entrance)
    d.inv = { O: 4 }
    expect(act('move', { actor: d.id, x: 210, y: 0 })).toBe('')
    step(w)
    expect(d.x).toBe(exit.x)
    expect(d.inv.O).toBe(4)
    expect(d.task?.kind).toBe('move')
    travelUnit(w, d, entrance)
    expect(d.x).toBeCloseTo(177.25)
    const god = Object.assign(w.entities[f.god], entrance)
    travelUnit(w, god, exit)
    expect(god.x).toBeCloseTo(-67.25)
    step(w, 19)
    expect(f.charge).toBe(39)
    expect(restore().factions.p.gates).toEqual(f.gates)
    expect(cast('gate', { ...entrance, exit })).toBeTruthy()
    f.charge = 0
    f.kindling = 40
    step(w)
    expect(f.gates![0].active).toBe(false)
    expect(f.kindling).toBe(40)
    f.charge = 1
    step(w)
    expect(f.gates![0].active).toBe(true)
    expect(act('toggleGate', { index: 0 })).toBe('')
    step(w)
    expect(f.charge).toBe(0.95)
    expect(act('dismissGate', { index: 0 })).toBe('')
    expect(f.gates).toHaveLength(0)
  })

  it('supports a second pair only with the gift and checks cooldown before spending', () => {
    const { w, f, cast } = settlement()
    f.levels.gate = 1
    const params = { x: -70, y: 0, exit: { x: 180, y: 0 } }
    expect(cast('gate', params)).toBe('')
    expect(cast('gate', params)).toContain('90s')
    step(w, 1800)
    f.charge = 100
    f.gift = 'alchemy'
    expect(cast('gate', params)).toBeTruthy()
    f.gift = 'gates'
    expect(cast('gate', { x: 0, y: 110, exit: { x: 0, y: -110 } })).toBe('')
    step(w, 20)
    expect(f.charge).toBe(38)
  })

  it('uses two linked shortcuts on the same journey, rerouting if one is dismissed', () => {
    const { w, f, dot, act } = settlement()
    f.gates = [
      { entrance: { x: 0, y: 0 }, exit: { x: 0, y: 200 }, active: true, enabled: true },
      { entrance: { x: 0, y: 230 }, exit: { x: 100, y: 0 }, active: true, enabled: true },
    ]
    const d = dot(),
      destination = { x: 110, y: 0 }
    travelUnit(w, d, destination)
    expect(d.y).toBe(200)
    expect(act('dismissGate', { index: 1 })).toBe('')
    travelUnit(w, d, destination)
    expect(d.y).toBeLessThan(200)
    expect(d.x).toBeGreaterThan(0)
  })

  it('uses stored Pure Ice for optional refueling below 25, never processor output', () => {
    const { w, f, build, home, act } = settlement()
    f.charge = 25
    build('icePlant').inv.Ice = 1
    expect(act('ice')).toBeTruthy()
    home.inv.Ice = 2
    expect(act('autoIce', { enabled: true })).toBe('')
    step(w)
    expect(f.charge).toBe(25)
    f.charge = 24
    step(w)
    expect(f.charge).toBe(49)
    expect(home.inv.Ice).toBe(1)
    expect(act('ice')).toBe('')
    expect(f.charge).toBe(74)
  })

  it('charges crystal spells only on valid casts and applies timed haste, movement and renewal', () => {
    const { w, f, build, dot, home, cast, restore } = settlement()
    f.levels = { haste: 1, fleetfoot: 1, renewal: 1 }
    const plant = build('ironPlant')
    plant.inv.O = 4
    const ore = live(w).find((e) => e.type === 'O')!
    ore.stock = 0
    home.inv = { Orange: 3, Lime: 1 }
    expect(cast('renewal', { target: ore.id })).toContain('Survey')
    expect(cast('haste', { target: home.id })).toBeTruthy()
    expect(home.inv.Orange).toBe(3)
    expect(cast('haste', { target: plant.id })).toBe('')
    step(w, 80)
    expect(plant.inv.Fe).toBe(1)
    const d = dot()
    expect(cast('fleetfoot', { x: 0, y: 0 })).toBe('')
    travelUnit(w, d, { x: 50, y: 0 })
    expect(d.x).toBeCloseTo(3.85)
    expect(restore().entities[d.id].fleetUntil).toBe(d.fleetUntil)
    ore.surveyed = true
    expect(cast('renewal', { target: ore.id })).toBeTruthy()
    expect(home.inv.Orange).toBe(2)
    f.charge = 45
    const old = ore.stock
    expect(cast('renewal', { target: ore.id })).toBe('')
    expect(ore.stock).toBe(old + Math.ceil(ore.cap / 4))
    expect(home.inv.Orange).toBe(0)
    expect(f.charge).toBe(0)
  })
})

describe('Military expeditions', () => {
  it('patrols safely, explores without surveys, and returns to the reserved post when recalled', () => {
    const { w, f, soldiers, act, restore } = settlement()
    const [d] = soldiers(1)
    const route = { actor: d.id, x: 640, y: 0 }
    const ore = spawn(w, { kind: 'resource', type: 'O', x: 620, y: 20 })
    const distant = spawn(w, { kind: 'resource', type: 'C', x: 616, y: 155 })
    expect(act('patrol', route)).toBeTruthy()
    f.levels.patrol = 1
    expect(act('patrol', route)).toBe('')
    expect(act('release', { actor: d.id })).toBeTruthy()
    step(w, 240)
    expect(ore.seen).toBe(true)
    expect(ore.surveyed).toBe(false)
    expect(restore().entities[d.post!].unitOrder?.returning).toBe(true)
    expect(distant.seen).toBe(false)
    f.levels.scouting = 1
    step(w, 5)
    expect(distant.seen).toBe(true)
    expect(distant.surveyed).toBe(false)
    expect(act('recall', { actor: d.id })).toBe('')
    step(w, 300)
    expect(d.seated).toBe(true)
  })

  it('allows retreat and free recovery after defeat without losing a soldier', () => {
    const { w, f, act, soldiers, ruin } = settlement()
    const [d] = soldiers(1)
    const challenge = { target: ruin.id, actors: [d.id] }
    expect(act('challenge', { ...challenge, actors: [d.id, d.id] })).toBeTruthy()
    expect(act('challenge', challenge)).toBe('')
    expect(act('retreat')).toBe('')
    step(w, 80)
    expect(act('challenge', challenge)).toBe('')
    step(w, 600)
    expect(f.encounter).toBeUndefined()
    expect(ruin.hp).toBe(300)
    expect(d.returningHome).toBe(true)
    expect(d.dead).toBe(false)
    step(w, 1200)
    expect(d.seated).toBe(true)
    expect(d.hp).toBe(100)
  })

  it('supports divine attacks and healing, preserving overflow loot and a permanent beacon', () => {
    const { w, f, act, cast, soldiers, ruin, home, build, restore } = settlement()
    f.levels = { bolt: 1, burst: 1, mend: 1, circle: 1 }
    const squad = soldiers(4)
    const challenge = { target: ruin.id, actors: squad.map((d) => d.id) }
    home.inv = { Purple: 4, Lime: 3, Fe: 33 }
    expect(act('challenge', challenge)).toBe('')
    expect(cast('bolt', { target: ruin.id })).toBeTruthy()
    step(w, 320)
    expect(restore().factions.p.encounter?.units).toEqual(challenge.actors)
    expect(squad[0].hp).toBeLessThan(100)
    expect(cast('mend', { target: squad[0].id })).toBe('')
    expect(cast('circle', { x: ruin.x, y: ruin.y })).toBe('')
    const hp = ruin.hp!
    expect(cast('bolt', { target: ruin.id })).toBe('')
    expect(ruin.hp).toBe(hp - 35)
    f.charge = 100
    expect(cast('burst', { target: ruin.id })).toBe('')
    step(w, 200)
    expect(f.encounter).toBeUndefined()
    expect(ruin.defeated).toBe(true)
    expect(ruin.beacon).toBe(true)
    expect(f.loot).toBeDefined()
    expect(restore().factions.p.loot).toEqual(f.loot)
    expect(act('challenge', challenge)).toContain('storage')
    build('storehouse')
    step(w, 20)
    expect(f.loot).toBeUndefined()
    expect(act('challenge', challenge)).toContain('unbeaten')
  })

  it('awards the crystal bundle once per unique ruin and lights both beacons', () => {
    const { w, act, soldiers, ruin } = settlement()
    const squad = soldiers(4)
    const second = spawn(w, { kind: 'landmark', type: 'ruin', seen: true, x: 240, y: 180, r: 29 })
    for (const target of [ruin, second]) {
      const challenge = { target: target.id, actors: squad.map((d) => d.id) }
      expect(act('challenge', challenge)).toBe('')
      step(w, 1800)
      expect(target.beacon).toBe(true)
      expect(act('challenge', challenge)).toContain('unbeaten')
    }
    expect(stored(w, 'Purple')).toBe(10)
    expect(stored(w, 'Orange')).toBe(10)
    expect(stored(w, 'Lime')).toBe(10)
  })
})
