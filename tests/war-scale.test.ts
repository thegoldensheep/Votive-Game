// Stress fixture, never loaded into a normal universe. Timings are informational.
import { expect, it } from 'vitest'
import { createWorld, step } from '../src/sim'
import { Entity, World, live, spawn, uid } from '../src/model'
import { companies } from '../src/companies'
import { cmdFrontier } from '../src/frontier'
import { count } from '../src/stock'

function concentrated(w: World, owner: string, size: number, x: number, y: number) {
  const f = w.factions[owner]
  for (let i = 0; i < size; i += 30) {
    const id = uid(w),
      members: string[] = []
    const cx = x + Math.sin(i * 0.5) * 40,
      cy = y + Math.cos(i * 0.5) * 40
    for (let j = 0; j < 30; j++)
      members.push(
        spawn(w, {
          kind: 'dot',
          owner,
          home: f.temple,
          role: 'soldier',
          company: id,
          maxHp: 24,
          x: cx + (j % 5) * 6,
          y: cy + Math.floor(j / 5) * 6,
          rank: 0,
          xp: 0,
        }).id,
      )
    companies(f).push({
      id,
      name: 'Guard line',
      order: { x: cx, y: cy, stance: 'Committed', objective: 'Guard' },
      members,
      commander: members[0],
      started: 0,
      phase: 'Guard',
      initial: members.length,
      losses: 0,
      hits: 0,
      quiet: 0,
      queue: [],
      combat: 0,
      serial: 1,
      report: '',
    })
  }
}
function city(w: World, root: Entity) {
  const o = { owner: 'p', home: root.id }
  for (let i = 0; i < 100; i++)
    spawn(w, { ...o, x: root.x + (i % 10) * 6, y: root.y + Math.floor(i / 10) * 6, kind: 'dot', maxHp: 12 })
  for (let i = 0; i < 8; i++)
    spawn(w, { ...o, x: root.x - 110 + i * 24, y: root.y + 90, kind: 'building', type: 'habitat' })
  const add = (type: string, x: number, y: number) =>
    spawn(w, { ...o, x: root.x + x, y: root.y + y, kind: 'building', type })
  add('solar', -55, 10)
  add('foundry', -55, -10)
  const dock = add('dock', -70, 25)
  dock.inv = [{ g: 'O', origin: root.id, owner: 'p', n: 100 }]
  spawn(w, {
    x: root.x + 105,
    y: root.y,
    kind: 'resource',
    type: 'O',
    stock: 2000,
    cap: 2000,
    regen: 1,
    scanned: { p: true },
    seen: { p: 0 },
    surveyed: { p: true },
  })
  return dock
}
it('profiles three settlements, active trade, 300 civilians and a concentrated 600-soldier encounter', () => {
  const w = createWorld({ seed: 'war-concentration' })
  const f = w.factions.p
  f.age = 4
  const capital = w.entities[f.temple]
  const from = city(w, capital)
  let to: Entity | undefined
  for (const x of [-880, 880]) {
    const root = spawn(w, { kind: 'building', owner: 'p', type: 'hub', x, y: 0, r: 20, maxHp: 500 })
    root.home = root.id
    to = city(w, root)
  }
  to!.inv = []
  const route = cmdFrontier(w, f, 'route', {
    target: from.id,
    to: to!.id,
    g: 'O',
    goal: 80,
    crew: 4,
    keep: 4,
  })
  expect(route).toBe('')
  concentrated(w, 'p', 300, 0, 600)
  concentrated(w, 'r1', 150, 55, 620)
  concentrated(w, 'r2', 150, -55, 620)
  const samples: number[] = []
  for (let i = 0; i < 500; i++) {
    const start = performance.now()
    step(w)
    samples.push(performance.now() - start)
  }
  samples.sort((a, b) => a - b)
  const survivors = live(w).filter((e) => e.role === 'soldier').length
  console.log({
    seed: w.seed,
    ticks: samples.length,
    medianMs: samples[250],
    p95Ms: samples[475],
    p99Ms: samples[495],
    slowestMs: samples.at(-1),
    totalMs: samples.reduce((a, b) => a + b),
    survivors,
    receipts: w.routes[0]?.shots.length / 2,
  })
  expect(survivors).toBeLessThan(600)
  expect(w.routes[0].shots.length).toBeGreaterThan(0)
  expect(w.tick).toBe(500)
}, 30000)
