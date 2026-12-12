import { expect, it } from 'vitest'
import { createWorld } from '../src/sim'
import { Good, World, dist, live, spawn } from '../src/model'
import { found, stage, tickFrontier, site, survey, cmdFrontier, visible } from '../src/frontier'
import { count, covers } from '../src/stock'
import { buildings } from '../src/data'
import { biome, solar, tile } from '../src/regions'
import { decodeSnapshot } from '../src/snapshot'
function run(w: World, n: number) {
  while (n--) {
    w.tick++
    tickFrontier(w)
  }
}
function setup(seed = 'juno', crew = 1) {
  const w = createWorld({ seed }),
    f = w.factions.p,
    g = w.entities[f.god]
  f.age = 4
  g.y = -1024
  run(w, 5)
  const ore = live(w).find((e) => e.type === 'O' && dist(e, g) < 220)!
  expect(survey(w, f, ore.id)).toBe('')
  run(w, 90)
  expect(site(w, f, ore)).toBeTruthy()
  const dock = spawn(w, {
    x: 0,
    y: -100,
    kind: 'building',
    type: 'dock',
    owner: f.id,
    home: f.temple,
    r: 19,
    inv: Object.entries(buildings.hub.cost).map(([g, n]) => ({
      g: g as Good,
      n,
      owner: f.id,
      origin: f.temple,
      delivered: true,
    })),
  })
  const party = Array.from({ length: crew }, () =>
    spawn(w, { kind: 'dot', x: 0, y: -70, owner: f.id, home: f.temple }),
  )
  expect(stage(w, f, dock.id)).toBe('')
  return { w, f, dock, party, ore }
}
it('preserves seeded sites across signed chunk boundaries, fog, scouting and eclipses', () => {
  expect(tile(-513)).toBe(-1)
  expect(tile(-512)).toBe(0)
  for (const seed of ['juno', 'atlas', 'miranda', 'gaia', 'tethys']) {
    const w = createWorld({ seed }),
      f = w.factions.p,
      g = w.entities[f.god],
      t = w.entities[f.temple]
    expect(live(w).some((e) => e.type === 'O' && dist(e, t) >= 90 && dist(e, t) <= 130)).toBe(true)
    for (const e of live(w).filter((e) => e.home === t.id && e.kind === 'resource'))
      expect(visible(w, f, e)).toBe(true)
    for (const [x, y] of [
      [1024, 0],
      [0, -1024],
      [-50000, 99999],
      [99999, -50000],
      [0, 0],
    ]) {
      g.x = x
      g.y = y
      run(w, 5)
      expect(live(w).some((e) => e.kind === 'resource' && dist(e, g) < 720)).toBe(true)
      if (x === 1024 || y === -1024) {
        const ore = live(w).find((e) => e.type === 'O' && dist(g, e) < 220)!
        expect(survey(w, f, ore.id)).toBe('')
        run(w, 100)
        const p = site(w, f, ore)!
        expect(dist(t, p)).toBeGreaterThanOrEqual(720)
        if (y === -1024) expect(live(w).some((e) => e.type === 'F' && dist(e, p) < 260)).toBe(true)
      }
    }
    expect(visible(w, f, w.entities[w.factions.r1.god])).toBe(false)
    const east = { x: 1024, y: 0 }
    expect(biome(w, east)).toBe('Solar Reach')
    w.tick = 5399
    expect(solar(w, east)).toBe(18)
    w.tick = 5400
    expect(solar(w, east)).toBe(4.5)
    w.tick = 6000
    expect(solar(w, east)).toBe(18)
  }
})
it.each([
  [false, 11],
  [true, 9],
])(
  'one pioneer builds a distant hub, improved racks %s',
  (improved, loads) => {
    const {
      w,
      f,
      dock,
      party: [u],
      ore,
    } = setup()
    if (improved) f.tech.push('l3')
    expect(found(w, f, dock.id, ore.id, u.id, 1)).toBe('')
    const r = w.routes[0],
      hub = w.entities[r.b]
    run(w, 200)
    expect(count(u.inv)).toBe(improved ? 10 : 8)
    expect(count(hub.inv)).toBe(0)
    const clone = decodeSnapshot(JSON.stringify({ format: 'votive', version: 2, world: w, view: {} })).world
    run(w, 11000)
    run(clone, 11000)
    expect(hub.built).toBe(true)
    expect(hub).toEqual(clone.entities[hub.id])
    expect(JSON.stringify(w) === JSON.stringify(clone)).toBe(true)
    expect(r.loads).toBe(loads)
    expect(covers(hub.installed, buildings.hub.cost)).toBe(true)
    expect(count(hub.inv) + count(u.inv) + count(dock.inv)).toBe(0)
    expect(u.home).toBe(hub.id)
    expect(u.role).toBe('auto')
  },
  30000,
)
it('a lost pioneer creates an exact replacement order and a successor can finish', () => {
  const {
    w,
    f,
    dock,
    party: [u, v],
    ore,
  } = setup('tethys', 2)
  found(w, f, dock.id, ore.id, u.id, 2)
  const r = w.routes[0],
    hub = w.entities[r.b]
  run(w, 200)
  u.dead = true
  const loss = u.inv.splice(0)
  run(w, 5)
  expect(r.pioneer).toBe(v.id)
  expect(dock.request.O - count(dock.inv, 'O')).toBe(count(loss, 'O'))
  dock.inv.push(...loss)
  run(w, 12000)
  expect(hub.built).toBe(true)
  expect(v.home).toBe(hub.id)
}, 30000)
it('recall preserves delivered materials as salvage and returns the rest by flight', () => {
  const {
    w,
    f,
    dock,
    party: [u],
    ore,
  } = setup()
  found(w, f, dock.id, ore.id, u.id, 1)
  run(w, 1100)
  expect(cmdFrontier(w, f, 'withdraw', { target: w.routes[0].id })).toBe('')
  expect(u.role).toBe('route')
  run(w, 700)
  expect(count(dock.inv) + count(live(w).find((e) => e.kind === 'cache')!.inv)).toBe(88)
  expect(u.role).toBe('auto')
})
it('six ice move as a partial load without awarding a consumption receipt', () => {
  const {
    w,
    f,
    dock,
    party: [u],
  } = setup()
  const hub = spawn(w, {
    kind: 'building',
    type: 'hub',
    x: 0,
    y: -1024,
    owner: f.id,
    inv: [{ g: 'I', n: 6, owner: f.id, origin: 'hub', delivered: true }],
    id: 'hub',
    home: 'hub',
  })
  u.home = hub.id
  u.y = hub.y
  expect(
    cmdFrontier(w, f, 'route', { target: hub.id, to: f.temple, g: 'I', keep: 0, goal: 6, crew: 1 }),
  ).toBe('')
  run(w, 199)
  expect(count(u.inv)).toBe(0)
  run(w, 100)
  expect(count(u.inv)).toBe(6)
  run(w, 500)
  expect(count(w.entities[f.temple].inv, 'I')).toBe(6)
  expect(w.entities[f.temple].inv[0].via).toBe(w.routes[0].id)
  expect(f.proof?.['route' + f.temple]).toBeUndefined()
})
it('holds a return load once, exchanges both ways, then drops all claims', () => {
  const {
    w,
    f,
    dock,
    party: [u],
  } = setup()
  cmdFrontier(w, f, 'unstage', { target: dock.id })
  f.tech.push('l4')
  const hub = spawn(w, {
    kind: 'building',
    type: 'hub',
    x: 0,
    y: -1024,
    owner: f.id,
    inv: [{ g: 'I', n: 8, owner: f.id, origin: 'hub', delivered: true }],
    id: 'hub',
    home: 'hub',
  })
  expect(
    cmdFrontier(w, f, 'route', {
      target: dock.id,
      to: hub.id,
      g: 'O',
      keep: 30,
      goal: 8,
      crew: 1,
      back: 'I',
      max: 8,
    }),
  ).toBe('')
  run(w, 100)
  expect(hub.routeHold?.I).toBe(8)
  expect(dock.incomingRoute).toBe(8)
  expect(count(u.inv, 'O')).toBe(8)
  run(w, 850)
  expect(count(hub.inv, 'O')).toBe(8)
  expect(count(dock.inv, 'I')).toBe(8)
  expect(dock.incomingRoute).toBe(0)
  expect(hub.routeHold).toBeUndefined()
})
it('only sends automatic relief on opt-in and below target', () => {
  const { w, f, dock } = setup()
  cmdFrontier(w, f, 'unstage', { target: dock.id })
  f.tech.push('s5')
  const hub = spawn(w, { kind: 'building', type: 'hub', x: 0, y: -1024, owner: f.id, id: 'hub', home: 'hub' })
  run(w, 100)
  expect(w.routes.length).toBe(0)
  expect(cmdFrontier(w, f, 'aid', { target: dock.id, to: hub.id, g: 'O', keep: 32, goal: 8 })).toBe('')
  run(w, 1700)
  expect(count(hub.inv, 'O')).toBe(8)
  expect(count(dock.inv, 'O')).toBe(40)
  expect(w.routes.length).toBe(0)
})
it('evicts unknown terrain and deterministically replaces it without restoring a changed seam', () => {
  const w = createWorld({ seed: 'atlas' }),
    f = w.factions.p,
    g = w.entities[f.god]
  g.y = -1024
  run(w, 5)
  const ore = live(w).find((e) => e.kind === 'resource' && e.type === 'O' && dist(g, e) < 200)!
  ore.stock = 300
  const unknown = live(w).find(
    (e) => e.kind === 'resource' && e.y < -512 && !e.home && !Object.keys(e.seen).length,
  )!
  expect(unknown).toBeTruthy()
  g.y = 0
  w.tick = 1799
  run(w, 1)
  expect(w.entities[unknown.id]).toBeUndefined()
  g.y = -1024
  run(w, 5)
  expect(w.entities[unknown.id]).toEqual(unknown)
  expect(w.entities[ore.id].stock).toBeLessThan(ore.cap)
})
it('places a custom foundation, transfers named pioneers and restores that hub after service loss', () => {
  const { w, f, dock, party, ore } = setup('miranda', 5)
  const p = { x: ore.x + 69, y: ore.y + 33 }
  expect(cmdFrontier(w, f, 'propose', { ore: ore.id, x: 0, y: 0 })).toBeTruthy()
  expect(cmdFrontier(w, f, 'propose', { ore: ore.id, ...p })).toBe('')
  const ids = party.map((e) => e.id)
  expect(found(w, f, dock.id, ore.id, ids[0], 5, ids, 2)).toBe('')
  const hub = w.entities[w.routes[0].b]
  expect(dist(hub, p)).toBe(0)
  run(w, 4000)
  expect(hub.built).toBe(true)
  expect(party.filter((e) => e.home === hub.id)).toHaveLength(2)
  expect(party[0].home).toBe(hub.id)
  hub.dead = true
  hub.installed = []
  dock.inv = Object.entries(buildings.hub.cost).map(([g, n]) => ({
    g: g as Good,
    n,
    owner: f.id,
    origin: f.temple,
    delivered: true,
  }))
  const relief = party.find((e) => e.home === f.temple)!
  expect(found(w, f, dock.id, ore.id, relief.id, 3)).toBe('')
  const replacement = w.entities[w.routes[0].b]
  expect(replacement.id).toBe(hub.id)
  expect(replacement.built).toBe(false)
  run(w, 5000)
  expect(replacement.built).toBe(true)
  expect(dist(replacement, p)).toBe(0)
  expect(live(w, f.id).filter((e) => e.type === 'hub')).toHaveLength(1)
}, 30000)
