import { expect, it } from 'vitest'
import { finishUpgrade } from '../src/construction'
import { dist, spawn } from '../src/model'
import { command, createWorld, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { unitRoster, unitStation, unitStatus } from '../src/units'

function setup() {
  const w = createWorld()
  const f = w.factions.p
  f.age = 2
  f.gift = 'gates'
  f.autoSpawn = false
  f.levels = { military: 1, station: 1, garrison: 2, outpost: 1 }
  command(w, 'hold')
  const base = { x: 100, y: 100, owner: f.id, home: f.temple }
  const station = spawn(w, { ...base, kind: 'building', type: 'station', r: 18 })
  const actor = station.id
  const soldier = (seat: number) => spawn(w, {
    ...base, kind: 'dot', dotType: 'military', post: actor, seated: true, seat,
  })
  const faith = () => {
    station.improvements = { ...station.improvements, outpost: 1 }
    return spawn(w, { ...base, kind: 'dot', dotType: 'faith', post: actor, seated: true, seat: 8 })
  }
  const move = (x: number, y = 100) => command(w, 'move', { actor, x, y })
  return { w, f, base, station, actor, soldier, faith, move }
}

it('moves only the selected station, redirects via a member, holds and recalls the entire formation', () => {
  const { w, station, actor, base, soldier, faith, move } = setup()
  const first = soldier(0), second = soldier(1), wing = faith()
  const other = spawn(w, { ...base, kind: 'building', type: 'station' })
  const guard = spawn(w, { ...base, kind: 'dot', dotType: 'military', post: other.id, seated: true, seat: 0 })
  first.level = 3
  first.militaryRanks = { march: 2 }
  expect(unitStation(w, wing)).toBe(station)
  expect(move(800)).toBe('')
  step(w, 25)
  const before = [first.x, second.x, wing.x]
  step(w, 20)
  for (const [i, d] of [first, second, wing].entries()) {
    expect(d.x - before[i]).toBeCloseTo(55)
    expect(d.post).toBe(actor)
    expect(command(w, 'release', { actor: d.id })).toBeTruthy()
  }
  expect(command(w, 'move', { actor: wing.id, x: 250, y: 275 })).toBe('')
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(w, 150)
  step(copy, 150)
  expect(copy).toEqual(w)
  expect(station).toMatchObject({ x: 100, y: 100 })
  expect(guard).toMatchObject({ x: 100, y: 100, seated: true })
  expect(unitStatus(w, station)).toBe('Holding position')
  const energy = wing.energy
  step(w, 40)
  expect(wing.energy).toBe(energy)
  const members = unitRoster(w, station)
  expect(members.every((d) => dist(d, { x: 250, y: 275 }) < 12)).toBe(true)
  expect(new Set(members.map((d) => [d.x, d.y].join())).size).toBe(3)
  expect(command(w, 'recall', { actor })).toBe('')
  step(w, 160)
  expect(station.unitOrder).toBeUndefined()
  expect(members.every((d) => d.seated && !d.deployed)).toBe(true)
  expect(command(w, 'release', { actor: wing.id })).toBe('')
  expect(unitStation(w, wing)).toBeUndefined()
  expect(unitRoster(w, station)).toEqual([first, second])
})

it('adds only filled seats to an active unit after each station upgrade', () => {
  const { w, station, base, actor, soldier, move } = setup()
  const guards = [0, 1, 2, 3].map(soldier)
  expect(move(450)).toBe('')
  step(w, 180)
  for (const seat of [4, 6]) {
    const recruit = spawn(w, { ...base, kind: 'dot', dotType: 'military' })
    const assign = () => command(w, 'assign', { actor: recruit.id, seat, target: actor })
    expect(assign()).toBeTruthy()
    expect(command(w, 'upgrade', { target: actor, key: 'garrison' })).toBe('')
    finishUpgrade(station)
    expect(unitRoster(w, station)).toEqual(guards)
    expect(assign()).toBe('')
    guards.push(recruit)
    step(w, 180)
    expect(unitRoster(w, station)).toEqual(guards)
    expect(guards.every((d) => d.deployed && Math.abs(d.x - 450) <= 18)).toBe(true)
  }
})

it('interrupts crystal collection without spending stock and takes a gate together on patrol', () => {
  const { w, f, station, actor, soldier, faith } = setup()
  const guard = soldier(0), wing = faith()
  w.entities[f.temple].inv.Purple = 9
  expect(command(w, 'pouchMode', { actor: wing.id, good: 'Purple', mode: 'preload' })).toBe('')
  f.gates = [{ enabled: true, active: true, entrance: { x: 170, y: 100 }, exit: { x: 900, y: 100 } }]
  step(w, 10)
  expect(wing.gathering).toBe(f.temple)
  const patrol = () => command(w, 'patrol', { actor, x: 1000, y: 100 })
  expect(patrol()).toContain('Research')
  f.levels.patrol = 1
  expect(patrol()).toBe('')
  expect(wing.gathering).toBeUndefined()
  for (let i = 0; i < 80 && guard.x < 800; i++) {
    step(w)
    expect(wing.x > 800).toBe(guard.x > 800)
  }
  expect(guard.x).toBeGreaterThan(800)
  step(w, 45)
  expect(station.unitOrder?.returning).toBe(true)
  expect(wing.status).toBe('Patrolling')
  expect(w.entities[f.temple].inv.Purple).toBe(9)
  expect(decodeSnapshot(encodeSnapshot(w)).world).toEqual(w)
})

it('waits for a returning soldier without pulling the unit back from its destination', () => {
  const { w, soldier, move, station } = setup()
  const first = soldier(0), second = soldier(1)
  Object.assign(first, { rest: 150, energy: 0, seated: false })
  expect(move(420)).toBe('')
  step(w, 175)
  expect(second.x).toBeCloseTo(420)
  expect(first.x).toBeLessThan(200)
  step(w, 150)
  expect(unitStatus(w, station)).toBe('Holding position')
  expect(dist(first, second)).toBeCloseTo(12)
})

it('requires an available soldier and rejects invalid destinations and conflicting save state', () => {
  const { w, station, soldier, faith, move } = setup()
  faith()
  expect(move(200)).toContain('soldier')
  const d = soldier(0)
  expect(move(NaN)).toBeTruthy()
  expect(move(1e12)).toBeTruthy()
  expect(station.unitOrder).toBeUndefined()
  expect(move(200)).toBe('')
  d.seated = true
  expect(() => encodeSnapshot(w)).toThrow(/deployed unit/)
  d.seated = false
  station.unitOrder = { kind: 'patrol', x: 0, y: 0 }
  expect(() => encodeSnapshot(w)).toThrow(/unit order/)
})

it('can recall a patrol in an old save without touching an expedition from the same station', () => {
  const { w, f, base, actor, soldier, move } = setup()
  const front = soldier(0)
  const ruin = spawn(w, { ...base, kind: 'landmark', type: 'ruin', seen: true, x: 300 })
  expect(command(w, 'challenge', { actor, target: ruin.id })).toBe('')
  const guard = Object.assign(soldier(1), { seated: false, patrol: { x: 350, y: 20 } })
  expect(move(200)).toContain('expedition')
  expect(command(w, 'recall', { actor })).toBe('')
  expect(guard.patrol).toBeUndefined()
  expect(front.inBattle).toBe(true)
  expect(decodeSnapshot(encodeSnapshot(w)).world.factions.p.encounter).toEqual(f.encounter)
})
