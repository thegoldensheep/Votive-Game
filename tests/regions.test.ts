import { describe, expect, it } from 'vitest'
import { createWorld } from '../src/sim'
import { discover, populate, prospect, renewalSeconds } from '../src/regions'
import { dist, live, World } from '../src/model'
import { products } from '../src/data'

const features = (w: World) => live(w).filter((e) => e.kind === 'resource' || e.kind === 'landmark')

describe('Seeded map', () => {
  it.each(['candle', 'first-light', 'nightfall', 'quiet', '70001'])('has a safe opening in %s', (seed) => {
    const w = createWorld({ seed })
    const map = features(w)
    const visible = map.filter((e) => e.seen)
    expect(visible.map((e) => e.type)).toEqual(
      expect.arrayContaining(['O', 'C', 'N', 'ruin', 'foreign']),
    )
    expect(
      map
        .filter((e) => e.kind === 'resource')
        .every((e) => e.type === 'N' || Object.hasOwn(products, e.type)),
    ).toBe(true)
    expect(map.every((e) => !e.surveyed)).toBe(true)
    expect(
      visible.some((e) => e.type === 'O' && e.stock >= 16 && dist(e, w.entities[w.factions.p.temple]) <= 115),
    ).toBe(true)
    expect(visible.find((e) => e.type === 'N')?.cap).toBe(0)
    const buildings = live(w).filter((e) => e.kind === 'building')
    expect(buildings).toMatchObject([{ type: 'temple', built: true }, { type: 'ironPlant', built: false }])
    const [home, plant] = buildings
    for (const e of [home, ...map]) expect(dist(e, plant)).toBeGreaterThanOrEqual(e.r + plant.r + 9)
    expect(live(w).filter((e) => e.kind === 'god')).toHaveLength(1)
    for (const a of map) for (const b of map) if (a !== b) expect(dist(a, b)).toBeGreaterThan(a.r + b.r + 10)
  })

  it('keeps features stable across different exploration orders and repeated visits', () => {
    const a = createWorld({ seed: 'candle' }),
      b = createWorld({ seed: 'candle' })
    populate(a, -1, -1)
    populate(a, 1, 0)
    populate(b, 1, 0)
    populate(b, -1, -1)
    expect(a.entities).toEqual(b.entities)
    const ore = features(a).find((e) => !e.seen && e.x > 480)!
    Object.assign(a.entities[a.factions.p.god], { x: ore.x, y: ore.y })
    discover(a)
    expect(ore.seen).toBe(true)
    expect(ore.surveyed).toBe(false)
    ore.surveyed = true
    populate(a, 1, 0)
    expect(a.entities[ore.id]).toBe(ore)
    expect(ore.surveyed).toBe(true)
  })

  it('renews starter iron while leaving black nanite inert', () => {
    const w = createWorld()
    const ore = features(w).find((e) => e.type === 'O')!
    ore.stock = 0
    w.tick = 80
    discover(w)
    expect(ore.stock).toBe(1)
    expect(features(w).find((e) => e.type === 'N')!.stock).toBe(0)
  })
})

it('varies the accessible chain without stranding a single route across 100 openings', () => {
  const local = new Set<string>()
  for (let i = 0; i < 100; i++) {
    const w = createWorld({ seed: 'review-' + i })
    const map = features(w)
    const atHome = map.filter(e => e.seen && ['R', 'I', 'X', 'Z'].includes(e.type))
    expect(atHome).toHaveLength(1)
    local.add(atHome[0].type)
    expect(map.filter(e => !e.seen).map(e => e.type)).toEqual(
      expect.arrayContaining(['I', 'R', 'X', 'Z', 'foreign', 'ruin', 'N', 'O', 'C']))
    for (const raw of ['O', 'C', 'I', 'R', 'X', 'Z'] as const) {
      const rock = prospect(w, raw)!
      const rim = map.find(e => e.type === raw && !e.seen)!
      expect(dist(w.entities[w.factions.p.temple], rock)).toBeLessThan(450)
      if (rock.seen) {
        expect(renewalSeconds(rock)).toBeGreaterThan(renewalSeconds(rim))
        expect(rock.cap).toBeLessThan(rim.cap)
      }
    }
  }
  expect(local.size).toBe(4)
})
