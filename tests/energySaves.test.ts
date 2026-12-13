import { expect, it } from 'vitest'
import { live, spawn } from '../src/model'
import { createWorld } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { maxEnergy } from '../src/energy'

function setup() {
  const w = createWorld()
  const f = w.factions.p
  const base = { x: 0, y: 0, owner: f.id, home: f.temple }
  const dot = () => spawn(w, { ...base, kind: 'dot' })
  const build = (type: string) => spawn(w, { ...base, kind: 'building', type })
  return { w, f, dot, build }
}

it('migrates original v4 sites, local upgrades, shared projects and beds once', () => {
  const { w, f, dot, build } = setup()
  delete w.revision
  const residents = Array.from({ length: 7 }, dot)
  for (const d of residents) delete d.energy
  const house = build('house')
  const iron = live(w, 'p').find((e) => e.type === 'ironPlant')!
  iron.work = 3
  const hall = build('hall')
  Object.assign(hall, { upgrading: true, upgrade: 'industrial', materials: {}, work: 7.5 })
  const plant = build('copperPlant')
  Object.assign(plant, { upgrading: true, upgrade: 'speed', materials: {}, improvements: { speed: 1 }, work: 4 })
  f.progress = { copper: 150, revelation: 90, efficiency: 0 }
  const original = JSON.stringify({ format: 'votive', version: 4, world: w, view: {} })
  const copy = decodeSnapshot(original).world
  expect(copy.revision).toBe(14)
  expect(copy.entities[iron.id].work).toBe(45)
  expect(copy.entities[hall.id].work).toBe(60)
  expect(copy.entities[plant.id].work).toBe(30)
  expect(copy.entities[plant.id].improvements).toEqual({ speed: 1 })
  expect(copy.factions.p.progress).toEqual({ copper: 202.5, revelation: 121.5, efficiency: 0 })
  const dots = residents.map((d) => copy.entities[d.id])
  expect(dots.map((d) => d.home)).toEqual([...Array(6).fill(f.temple), house.id])
  for (const d of dots) expect(d.energy ?? maxEnergy(d)).toBe(6000)
  expect(decodeSnapshot(encodeSnapshot(copy)).world).toEqual(copy)
})

it('rejects corrupt old worlds before replacing their home IDs or rescaling work', () => {
  const { w, f, dot } = setup()
  delete w.revision
  const d = dot()
  delete d.energy
  const restore = () => decodeSnapshot(JSON.stringify({ format: 'votive', version: 4, world: w, view: {} }))
  d.home = 'missing'
  expect(restore).toThrow(/home reference/)
  d.home = f.temple
  f.progress.copper = 300
  expect(restore).toThrow(/project progress/)
  f.progress.copper = 0
  live(w, 'p').find((e) => e.type === 'ironPlant')!.work = 6
  expect(restore).toThrow(/construction progress/)
})

it('preserves an interrupted patrol, queued sleeper, converting scientist and military student', () => {
  const { w, f, dot, build } = setup()
  f.age = 2
  f.gift = 'gates'
  const station = build('station')
  Object.assign(dot(), {
    dotType: 'military', post: station.id, seat: 0, patrol: { x: 10, y: 20 }, rest: -1, energy: 0,
  })
  const sleeper = Object.assign(dot(), { energy: 0, rest: 600, sleepRank: 2 })
  f.schoolQueue = [sleeper.id]
  Object.assign(dot(), { dotType: 'scientist', post: build('hall').id, seat: 0, conversion: 213 })
  Object.assign(dot(), {
    dotType: 'military', post: build('workerSchool').id, seat: 0, seated: true,
    training: { course: 'infinite', progress: 350, post: station.id, seat: 1 },
    sleepRank: 2, energyRank: 2,
  })
  Object.assign(dot(), { energyRank: 2, sleepRank: 2, infinite: true })
  expect(decodeSnapshot(encodeSnapshot(w)).world).toEqual(w)
})

it('rejects invalid home, rest, conversion, upgrade and school data', () => {
  const { w, f, build, dot } = setup()
  const d = dot()
  const hall = build('hall')
  const university = build('university')
  const school = build('workerSchool')
  const scientist = { dotType: 'scientist', post: hall.id, seat: 0 }
  const original = encodeSnapshot(w)
  for (const state of [
    { home: hall.id }, { energy: -1 }, { energy: 6001 }, { energy: 0, rest: 1201 },
    { energy: 0, rest: 901, sleepRank: 1 }, { energy: 1, rest: -1 },
    { conversion: 99 }, { ...scientist, conversion: 301 }, { ...scientist, conversion: 25, seated: true },
    { infinite: true }, { sleepRank: 0.5 }, { energyRank: 2 },
    { ...scientist, post: university.id, training: { course: 'sleep', progress: 0 } },
    { ...scientist, post: school.id, training: { course: 'infinite', progress: 0 } },
  ]) {
    const copy = JSON.parse(original)
    Object.assign(copy.world.entities[d.id], state)
    expect(() => decodeSnapshot(JSON.stringify(copy))).toThrow(/Invalid save/)
  }
  w.entities[f.god].energy = 10
  expect(() => encodeSnapshot(w)).toThrow(/energy/)
  delete w.entities[f.god].energy
  for (let i = 0; i < 6; i++) dot()
  expect(() => encodeSnapshot(w)).toThrow(/home capacity/)
})

it('rescales remaining specialist training once and preserves old fractional course progress', () => {
  const { w, dot, build } = setup()
  w.revision = 3
  const convert = Object.assign(dot(), { dotType: 'scientist', post: build('hall').id, seat: 0, conversion: 451 })
  const d = dot()
  d.training = { course: 'level', progress: 412.5 }
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  expect(copy.entities[convert.id].conversion).toBe(226)
  expect(copy.entities[d.id].training).toEqual(d.training)
  expect(decodeSnapshot(encodeSnapshot(copy)).world).toEqual(copy)
})
