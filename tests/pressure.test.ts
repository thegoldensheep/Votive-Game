import { expect, it } from 'vitest'
import { command, createWorld, step } from '../src/sim'
import { live, spawn, uid } from '../src/model'
import { companies } from '../src/companies'
import { audit, count } from '../src/stock'

it('survives an aggression 100 assault and rebuilds the workforce from empty holds', () => {
  const w = createWorld({ seed: 'second-light', aggression: 100 })
  const { p, r1 } = w.factions
  const god = w.entities[p.god],
    home = w.entities[p.temple]
  const until = (condition: () => boolean, ticks: number) => {
    while (!condition() && ticks-- > 0) step(w)
    expect(condition()).toBe(true)
  }
  const ore = live(w).find((e) => e.type === 'O' && e.surveyed?.p)!
  const hire = () => {
    expect(command(w, 'mine', { target: ore.id })).toBe('')
    until(() => count(god.inv, 'O') >= 8, 300)
    expect(command(w, 'birth', { target: god.id })).toBe('')
    expect(command(w, 'stop', { target: god.id })).toBe('')
    until(() => !god.fab, 60)
  }
  hire()
  const original = w.entities[p.firstDot]
  until(() => original.loads >= 1, 400)
  expect(command(w, 'move', { x: 420, y: 0 })).toBe('')
  until(() => !god.dest, 400)
  while (w.tick % 180 !== 170) step(w)

  // Only the encounter setup is synthetic. A real sensor sees an exposed
  // depot. The rival planner chooses whether to order an assault.
  const depot = spawn(w, {
    kind: 'building',
    type: 'depot',
    owner: p.id,
    home: p.temple,
    x: 300,
    y: 0,
    maxHp: 150,
  })
  r1.age = 2
  r1.personality = 'Opportunist'
  const base = { owner: r1.id, home: r1.temple, x: 550, y: 0 }
  spawn(w, { ...base, kind: 'building', type: 'watch' })
  spawn(w, { ...base, kind: 'building', type: 'solar' })
  const id = uid(w)
  const members = Array.from(
    { length: 32 },
    () => spawn(w, { ...base, kind: 'dot', role: 'soldier', rank: 0, maxHp: 24, company: id }).id,
  )
  companies(r1).push({
    id,
    name: 'Vesper guard',
    members,
    commander: members[0],
    phase: 'Guard',
    order: { x: 550, y: 0, objective: 'Guard', stance: 'Balanced' },
    queue: [],
    initial: 32,
    started: w.tick,
    losses: 0,
    quiet: 0,
    hits: 0,
    report: '',
    combat: 0,
    serial: 1,
  })
  const company = companies(r1)[0]
  until(() => company.order.objective === 'Assault', 20)
  expect(company.order.target).toBe(depot.id)
  expect(god.hp).toBe(320)
  until(() => p.state === 'Fallen', 500)
  expect(god.dead).toBe(true)
  const death = w.tick
  expect(command(w, 'offer', { target: original.id, death })).toBe('')
  until(() => p.state === 'Alive', 400)
  expect(original.offered).toBe(true)
  expect(live(w, p.id).filter((e) => e.kind === 'dot')).toHaveLength(0)
  expect(count(god.inv)).toBe(0)
  expect(god.hp).toBe(128)
  const returned = w.tick
  expect(command(w, 'emergency')).toBe('')
  hire()
  const next = live(w, p.id).find((e) => e.kind === 'dot')!
  expect(next.id).not.toBe(original.id)
  const before = count(home.inv, 'O')
  until(() => count(home.inv, 'O') >= before + 4, 900)
  expect(next.loads).toBeGreaterThan(0)
  expect(count(home.inv, 'O')).toBe(before + 4)
  expect(audit(w).filter((row) => row.difference !== 0)).toEqual([])
  console.log({ death, returned, recovered: w.tick })
})
