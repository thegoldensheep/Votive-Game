import { expect, it } from 'vitest'
import { dist, live, spawn } from '../src/model'
import { command, step } from '../src/sim'
import { manaRate, projects, scienceRate } from '../src/progression'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  command(w, 'hold')
  const base = { x: 0, y: 0, owner: f.id, home: f.temple }
  const dot = () => spawn(w, { ...base, kind: 'dot' })
  const building = (type: string) => spawn(w, { ...base, kind: 'building', type })
  return { w, f, dot, building }
}

it('assigns births to available beds in house completion order after temple beds fill', () => {
  const { w, f, dot, building } = setup()
  for (let i = 0; i < 6; i++) dot()
  const later = building('house')
  const earlier = building('house')
  w.tick = 100
  later.completedAt = 90
  earlier.completedAt = 85
  w.entities[f.temple].inv.Fe = 2
  expect(command(w, 'birth')).toBe('')
  expect(live(w, 'p').find((e) => e.name === 'Dot 07')!.home).toBe(earlier.id)
  expect(decodeSnapshot(encodeSnapshot(w)).world).toEqual(w)
})

it.each([60, 45, 30])('sleeps for %i seconds after travel and resumes the original job with cargo', (seconds) => {
  const { w, f, dot, building } = setup()
  f.age = 2
  f.gift = 'scholar'
  const home = building('house')
  home.x = -120
  const d = Object.assign(dot(), { energy: 2, sleepRank: (60 - seconds) / 15, home: home.id, inv: { Fe: 1 } })
  expect(command(w, 'move', { actor: d.id, x: 110, y: 0 })).toBe('')
  step(w, 2)
  expect(d).toMatchObject({ energy: 0, rest: -1, status: 'Returning home' })
  expect(command(w, 'auto', { actor: d.id })).toBeTruthy()
  step(w, 20)
  expect(d.rest).toBe(-1)
  for (let i = 0; i < 60 && d.rest === -1; i++) step(w)
  expect(dist(d, home)).toBeCloseTo(home.r + d.r)
  expect(d.rest).toBe(seconds * 20)
  step(w, seconds * 20 - 1)
  expect(d).toMatchObject({ rest: 1, energy: 0, status: 'Sleeping', inv: { Fe: 1 } })
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  const restored = copy.entities[d.id]
  step(copy)
  expect(restored.energy).toBe(6000)
  expect(restored.rest).toBeUndefined()
  step(copy, 100)
  expect(restored.x).toBe(110)
  expect(restored.task?.kind).toBe('hold')
  const reserve = restored.energy
  step(copy, 100)
  expect(restored.energy).toBe(reserve)
})

it('only active research and prayer consume energy and sleeping staff retain their assignments', () => {
  const { w, f, dot, building } = setup()
  const hall = building('hall')
  const scientist = Object.assign(dot(), { dotType: 'scientist', post: hall.id, seat: 0, seated: true, energy: 1 })
  step(w, 20)
  expect(scientist.energy).toBe(1)
  scientist.override = 'copper'
  const priest = Object.assign(dot(), { dotType: 'faith', post: f.temple, seat: 0, seated: true })
  for (let i = 0; i < 10; i++) projects(w, 'research', hall)
  step(w)
  expect(scientist).toMatchObject({ post: hall.id, seat: 0, override: 'copper', seated: false, energy: 0 })
  expect(f.progress.copper).toBeCloseTo(0.05)
  expect(scienceRate(w)).toBe(0)
  step(w, 1250)
  expect(scienceRate(w)).toBe(1)
  step(w, 6000 - 1252)
  expect(priest.energy).toBe(1)
  step(w)
  expect(manaRate(w)).toBe(0)
  expect(priest.rest).toBe(-1)
  expect(w.entities[f.god].energy).toBeUndefined()
})

it('withdraws exhausted soldiers individually and ends the challenge when the last soldier leaves', () => {
  const { w, f, dot, building } = setup()
  f.age = 2
  f.gift = 'scholar'
  const station = building('station')
  const ruin = live(w).find((e) => e.type === 'ruin')!
  ruin.seen = true
  const party = [0, 1].map((seat) => Object.assign(dot(), {
    dotType: 'military', post: station.id, seated: true, seat, energy: seat + 1,
  }))
  expect(command(w, 'challenge', { target: ruin.id, actors: party.map((d) => d.id) })).toBe('')
  step(w)
  expect(f.encounter?.units).toEqual([party[1].id])
  expect(party[0].rest).toBe(-1)
  step(w)
  expect(f.encounter).toBeUndefined()
  expect(ruin.defeated).toBeFalsy()
  expect(party[1].rest).toBe(-1)
  expect(decodeSnapshot(encodeSnapshot(w)).world).toEqual(w)
})

it('keeps patrols active indefinitely with both tracks and the final upgrade', () => {
  const { w, f, dot, building } = setup()
  f.age = 2
  f.gift = 'gates'
  f.levels.patrol = 1
  const d = Object.assign(dot(), {
    dotType: 'military', post: building('station').id, seat: 0, seated: true,
    energyRank: 2, sleepRank: 2, infinite: true, energy: 12000,
  })
  expect(command(w, 'patrol', { actor: d.id, x: 100, y: 20 })).toBe('')
  step(w, 12001)
  expect(d.energy).toBe(12000)
  expect(d.rest).toBeUndefined()
  expect(d.status).toBe('Patrolling')
})
