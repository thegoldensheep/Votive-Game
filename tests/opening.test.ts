import { expect, it } from 'vitest'
import { dist, live } from '../src/model'
import { command, createWorld, population, step } from '../src/sim'

it.each(['first-light', 'candle', 'votive'])(
  'reaches copper in three to five minutes with one scientist in %s',
  (seed) => {
    const w = createWorld({ seed })
    const f = w.factions.p,
      home = w.entities[f.temple],
      god = w.entities[f.god]
    const workers = () => live(w, 'p').filter((e) => e.kind === 'dot' && e.dotType === 'worker')
    const nearest = (type: string) =>
      live(w)
        .filter((e) => e.kind === 'resource' && e.seen && e.type === type)
        .sort((a, b) => dist(a, home) - dist(b, home))[0]
    const order = (type: string, p: Record<string, unknown>) =>
      expect(command(w, type, p), type + ' at ' + w.tick / 20 + 's').toBe('')
    function until(milestone: string, reached: () => boolean) {
      while (!reached() && w.tick < 300 * 20) step(w)
      expect(reached(), milestone + ' within five minutes').toBe(true)
    }

    expect(workers()).toHaveLength(0)
    const iron = nearest('O'),
      copper = nearest('C')
    order('survey', { target: iron.id })
    until('survey iron', () => iron.surveyed)
    order('mine', { target: iron.id })
    until('mine first eight iron', () => god.inv.O === 8)
    order('birth', { target: god.id })
    const faithDot = workers()[0]
    order('assign', { actor: faithDot.id, target: home.id, confirm: true })
    order('ponder', { id: 'spawn' })
    order('autoSpawn', { enabled: true })

    // Stock the temple before marking the hall so auto-spawn can fund the next worker.
    order('mine', { target: iron.id })
    until('fill the hold', () => !god.task)
    order('unload', { target: home.id })
    until('deliver iron', () => !!home.inv.O)
    order('mine', { target: iron.id })
    until('spawn a worker and fill the hold again', () => workers().length > 0 && !god.task)
    order('build', { type: 'hall', x: -68, y: 20 })
    const hall = live(w, 'p').find((e) => e.type === 'hall')!
    order('assist', { target: hall.id })
    until('complete the Science Hall', () => hall.built)
    order('assign', { actor: workers()[0].id, target: hall.id, confirm: true })
    order('research', { id: 'copper' })

    // A second deposit can be surveyed while the scientist works, but mining must wait.
    order('survey', { target: copper.id })
    until('survey copper', () => copper.surveyed)
    expect(command(w, 'mine', { target: copper.id })).toMatch(/research/i)

    // Expand housing and improve the first faith dot during the research.
    until('shorten the spawn cooldown', () => f.levels.spawn === 1)
    order('ponder', { id: faithDot.id })
    until('fill the temple beds', () => population(w).dots === 6)
    order('build', { type: 'house', x: 0, y: 72 })
    until('spawn into the new house', () => population(w).dots > 6)

    until('research copper', () => !!f.levels.copper)
    expect(faithDot.level).toBe(2)
    expect(w.tick / 20).toBeGreaterThanOrEqual(180)
    expect(home.inv.C ?? 0).toBe(0)
    order('mine', { actor: workers()[0].id, target: copper.id })
    until('deliver the first copper to the temple', () => (home.inv.C ?? 0) > 0)

    // Follow the same settlement, with no prebuilt station, free supplies or instant unlocks.
    order('autoSpawn', { enabled: false })
    order('assign', { actor: workers()[0].id, target: hall.id, confirm: true })
    const house = live(w, 'p').find((e) => e.type === 'house')!
    order('research', { id: 'military' })
    step(w, 65 * 20)
    order('build', { type: 'station', x: 0, y: -75 })
    order('research', { id: 'houses' })
    step(w, 90 * 20)
    const station = live(w, 'p').find((e) => e.type === 'station')!
    expect(station.built).toBe(true)
    order('assign', { actor: workers()[0].id, target: station.id, confirm: true })
    order('upgrade', { target: house.id })
    order('research', { id: 'ice' })
    step(w, 120 * 20)
    expect(population(w).beds).toBe(18)
    order('research', { id: 'shards' })
    step(w, 180 * 20)
    for (const code of ['I', 'R', 'X', 'Z'] as const) {
      const rock = nearest(code)
      order('survey', { target: rock.id })
      step(w, 10 * 20)
      order('mine', { actor: workers()[0].id, target: rock.id })
      step(w, 25 * 20)
      expect(home.inv[code]).toBeGreaterThan(0)
    }
    expect(
      new Set(
        live(w, 'p')
          .filter((d) => d.kind === 'dot')
          .map((d) => d.dotType),
      ),
    ).toEqual(new Set(['faith', 'worker', 'scientist', 'military']))
  },
)
