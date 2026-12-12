/**
 * A headless player. No stock, construction, skills, experience, discoveries
 * or time are granted. Every order goes through the same command dispatcher.
 * Run with node scripts/playthrough.ts [seed] [industry|worship|study] [--solo] [--exchange].
 * --relay, --depot and --habitat isolate one Age II option. --scholar with study proves IV through research.
 * --works continues through all three landmarks. --mastery explores all schools and prayers.
 * --matrix repeats all three openings on the same five seeds. --quiet emits only the JSON results.
 * --solo is a performance fixture that removes only rivals before tick 1.
 */
import { createServer } from 'vite'
import { strict as assert } from 'node:assert'
import type { Entity, Point, World, Good } from '../src/model'

const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.votive-progression',
  optimizeDeps: { noDiscovery: true },
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
})
try {
  const { createWorld, command, step } = await server.ssrLoadModule('/src/sim.ts')
  const { live, dist } = await server.ssrLoadModule('/src/model.ts')
  const { count, covers, audit } = await server.ssrLoadModule('/src/stock.ts')
  const { buildings } = await server.ssrLoadModule('/src/data.ts')
  const { available, placement, beds } = await server.ssrLoadModule('/src/economy.ts')
  const { site, known, candidates } = await server.ssrLoadModule('/src/frontier.ts')
  const { previewPlan } = await server.ssrLoadModule('/src/steward.ts')
  const { evidence, canPost } = await server.ssrLoadModule('/src/civic.ts')
  const { encodeSnapshot, decodeSnapshot } = await server.ssrLoadModule('/src/snapshot.ts')
  const [one = 'candle', strategyName = 'industry'] = process.argv.slice(2).filter((x) => !x.startsWith('--'))
  const exchange = process.argv.includes('--exchange')
  const basis = ['relay', 'depot', 'habitat'].find((key) => process.argv.includes('--' + key))
  const scholar = process.argv.includes('--scholar')
  const solo = process.argv.includes('--solo')
  const suite = process.argv.includes('--matrix')
    ? ['candle', 'beacon', 'hearth', 'ember', 'lumen'].flatMap((s) =>
        ['industry', 'worship', 'study'].map((mode) => [s, mode]),
      )
    : [[one, strategyName]]
  for (const [seed, strategy] of suite) {
    const w: World = createWorld({ seed, aggression: 0 })
    if (solo) {
      for (const key of Object.keys(w.factions)) if (key !== 'p') delete w.factions[key]
      w.entities = Object.fromEntries(
        Object.entries(w.entities).filter(([, e]) => !e.owner || e.owner === 'p'),
      )
    }
    const f = w.factions.p,
      god = w.entities[f.god],
      t = w.entities[f.temple]
    const owned = (): Entity[] => live(w, 'p')
    const by = (base: Point) => (a: Point, b: Point) => dist(base, a) - dist(base, b)
    const field = (type: string, base: Point = t) =>
      Object.values(w.entities)
        .filter((e) => e.kind === 'resource' && e.type === type && e.seen?.p !== undefined)
        .sort(by(base))[0]
    const dots = (city: Entity) => owned().filter((e) => e.kind === 'dot' && e.home === city.id)
    const goods = (e: Entity) => e.inv.map((l) => l.n + l.g).join(' ')
    const start = performance.now()
    const marks: Record<string, number> = {}
    const times: Record<string, number> = {}
    const actions: any[] = []
    function record(key: string) {
      if (key in marks) return
      marks[key] = w.tick
      times[key] = +((performance.now() - start) / 1000).toFixed(3)
      if (!process.argv.includes('--quiet'))
        console.log(
          w.tick,
          (w.tick / 1200).toFixed(2) + 'm',
          key,
          'wall',
          ((performance.now() - start) / 1000).toFixed(2) + 's',
        )
    }
    function order(type: string, p: any) {
      const error = command(w, type, p)
      if (error) throw new Error(w.tick + ' ' + type + ' ' + JSON.stringify(p) + ' ' + error)
      actions.push([w.tick, type, p])
    }
    function until(label: string, test: () => any, maxSeconds = 300) {
      const limit = w.tick + maxSeconds * 20
      while (!test() && w.tick < limit) {
        step(w)
        if (f.firstDot) record('first birth')
        if (f.proof?.ore) record('first receipt')
        record('age ' + f.age)
      }
      if (!test()) throw new Error('Stalled at ' + label)
      record(label)
    }
    function checkpoint() {
      assert.deepEqual(
        audit(w).filter((b: any) => b.difference !== 0),
        [],
        'Physical inventory does not balance',
      )
      const restored = decodeSnapshot(encodeSnapshot(w)).world
      const mirror = structuredClone(w)
      for (let i = 0; i < 40; i++) {
        step(restored)
        step(mirror)
      }
      assert.deepStrictEqual(
        JSON.parse(encodeSnapshot(restored)),
        JSON.parse(encodeSnapshot(mirror)),
        'Continuations diverged',
      )
    }
    function place(type: string, center: Point = t, local = false) {
      for (let i = 0; i < 144; i++) {
        const r = type === 'collector' ? 65 : 57 + Math.floor(i / 20) * 24
        const point = {
          x: center.x + Math.round(Math.cos(i * 2.39996) * r),
          y: center.y + Math.round(Math.sin(i * 2.39996) * r),
        }
        if (!known(w, f, point) || placement(w, f, type, point).reason) continue
        order('place', { type, ...point, local })
        return owned().find((e) => e.kind === 'building' && e.type === type && dist(e, point) < 0.1)!
      }
      throw new Error('No site for ' + type)
    }
    function grow(city: Entity, goal: number) {
      for (let i = dots(city).length; i < goal; i++) {
        until(city.id + ' stock ' + i, () => !city.fab && beds(w, city) > 0 && available(w, city, 'O') >= 8)
        order('birth', { target: city.id })
        until(city.id + ' workforce ' + (i + 1), () => dots(city).length > i)
      }
    }
    function survey(e: Entity) {
      if (!e) throw new Error('No field in view')
      if (e.scanned.p) return
      order('survey', { target: e.id })
      until('survey ' + e.id, () => e.scanned.p, 60)
    }
    function assign(n: number, job: string, city = t) {
      for (let i = 0; i < n; i++) {
        until('candidate ' + job + i, () => dots(city).find((e) => canPost(e)))
        order(job, { target: dots(city).find((e) => canPost(e))!.id })
      }
    }
    function band(e: Entity, g: Good, n: number) {
      order('band', { target: e.id, g, low: n, high: n })
    }
    try {
      order('mine', { target: field('O').id })
      for (let i = 1; i <= 6; i++) {
        until('aboard ' + i, () => !god.fab && count(god.inv, 'O') >= 8)
        order('birth', { target: god.id })
        if (i === 3) {
          // Let the first miner finish its original trip. The newest civilian
          // physically travels to the temple before the ship can regenerate.
          until('three workers', () => dots(t).length >= 3)
          const helper = dots(t).findLast((d) => !d.firstTrip && canPost(d))!
          order('pray', { target: helper.id, site: t.id })
          until('mana prayer', () => f.templePrayers === 1)
        }
      }
      assert.ok(marks['first birth'] <= 200 && marks['first receipt'] <= 400)

      until('full hold', () => count(god.inv) >= 24)
      order('unload', { target: t.id })
      until('unloaded', () => !god.inv.length)
      const solar = place('solar'),
        foundry = place('foundry')
      if (basis) place(basis)
      else {
        place('habitat')
        place('depot')
      }
      survey(field('X'))
      until('industry', () => f.age >= 2)
      if (basis) {
        assert.deepEqual(
          evidence(w, f, 2)
            .choice.filter((r: any) => r.met)
            .map((r: any) => r.key),
          [basis],
        )
        if (basis !== 'habitat') place('habitat')
        if (basis !== 'depot') place('depot')
      }
      checkpoint()
      place('condenser')
      place('mill')
      place('solar', solar)
      grow(t, 12)
      if (strategy === 'industry') {
        order('cool', { target: foundry.id, value: true })
        band(foundry, 'A', 36)
      } else if (strategy === 'worship') {
        assign(3, 'pray')
        until('first devotion', () => f.devotion >= 20)
        order('bless', { target: 'Hasten' })
      } else if (strategy === 'study') {
        const halls = [place('hall'), place('hall'), place('hall')]
        place('solar')
        until('scholars', () => halls.every((h) => h.built))
        assign(4, 'study')
        for (const target of ['i1', 'l1', 'i2']) order('learn', { target })
        until('first discovery', () => f.tech.length)
        order('learn', { target: 'l2' })
      } else throw new Error('Unknown strategy')
      until('coordination', () => f.age >= 3, 900)
      const alternative = evidence(w, f, 3).choice.filter((r: any) => r.met)
      assert.deepEqual(
        alternative.map((r: any) => r.key),
        [strategy === 'industry' ? 'cooled' : strategy === 'study' ? 'learn2' : 'blessing'],
      )
      if (strategy === 'industry') order('cool', { target: foundry.id, value: false })
      const fab = place('fabricator'),
        dock = place('dock')
      const north = { x: 0, y: -1024 }
      order('move', north)
      until('rift garden', () => dist(god, north) < 120, 45)
      const ore = field('O', north),
        rift = field('F', north)
      survey(ore)
      survey(rift)
      if (dist(field('X', north), north) > 440) {
        order('move', { x: -220, y: -1100 })
        until('colony crystal located', () => dist(field('X', north), north) < 440, 45)
      }
      survey(field('X', north))
      assert.ok(site(w, f, ore))
      until('trade dock', () => fab.built && dock.built && dock.powered, 600)
      if (scholar) {
        assert.ok(strategy === 'study' && !exchange, 'Use --scholar with the study opening and no --exchange')
        for (const target of ['i3', 'l3']) order('learn', { target })
        until('scholarship expansion', () => f.age === 4, 1600)
        assert.ok(!f.proof.manifest && !f.proof.support && f.proof.learn3.length === 2)
      }
      if (exchange) {
        const tower = place('tower')
        until('support', () => tower.built, 600)
        until('support unlock', () => f.age === 4)
        assert.ok(!f.proof.manifest && f.proof.support && !f.proof.learn3)
      }
      order('stage', { target: dock.id })
      until('full manifest', () => covers(dock.inv, buildings.hub.cost), 900)
      until('expansion', () => f.age === 4 && candidates(w, dock).length >= 6)
      if (!exchange && !scholar) assert.ok(f.proof.manifest && !f.proof.support && !f.proof.learn3)
      order('found', { target: dock.id, ore: ore.id, pioneer: candidates(w, dock)[0].id, crew: 6 })
      const home = owned().find((b) => b.type === 'hub')!
      until('first departure', () => w.routes[0]?.loads > 0)
      checkpoint()
      until('colony', () => home.built, 600)
      until('local birth', () => dots(home).length >= 2)
      grow(home, 10)
      const station = place('solar', home)
      place('foundry', home)
      place('depot', home)
      const watch = exchange ? undefined : place('watch', home, true)
      if (exchange) {
        // The far capital gathers ice. The first six units may be eaten by
        // two different cities or withheld, so keep this supply line running.
        band(dock, 'I', 14)
        until('ice at dock', () => count(dock.inv, 'I') >= 8)
        order('route', { target: dock.id, to: home.id, g: 'I', keep: 0, goal: 18, crew: 2 })
        until('imported ice', () => home.inv.some((l) => l.g === 'I' && l.via), 240)
      }
      const condenser = place('condenser', home)
      place('solar', station)
      until(exchange ? 'local cooling' : 'independent', () =>
        !watch ? condenser.built : watch.built && condenser.built,
      )
      if (exchange) {
        band(condenser, 'K', 26)
        until('industrial exchange', () => f.proof?.['route' + home.id]?.length === 2, 600)
        assert.equal(f.proof?.['industry' + home.id], undefined)
      }
      place('mill', home)
      const circuitry = place('fabricator', home)
      until('local circuitry', () => circuitry.built)
      const collector = place('collector', rift)
      place('solar', collector)
      const plant = place('plant', home)
      const bank = place('accumulator', home)
      until('energy', () => plant.built && bank.built, 900)
      until('constellation', () => f.age === 5)
      assert.equal(evidence(w, f, 5).choice[exchange ? 0 : 1].met, true)
      assert.equal(evidence(w, f, 5).choice[exchange ? 1 : 0].met, false)
      checkpoint()
      if (process.argv.includes('--works')) survey(field('R', home))
      if (process.argv.includes('--mastery')) {
        survey(field('R'))
        survey(field('Z'))
        const { mastery } = await import('./mastery.ts')
        mastery({
          w,
          f,
          t,
          order,
          place,
          grow,
          dots,
          assign,
          owned,
          until,
          checkpoint,
        })
      }
      if (process.argv.includes('--works'))
        (await import('./works.ts')).works({
          w,
          f,
          t,
          home,
          rift,
          order,
          place,
          grow,
          assign,
          owned,
          until,
          checkpoint,
          dist,
          previewPlan,
        })
      const ticks = [0, ...actions.map((a) => a[0]), w.tick]
      const longestOrderGap = Math.max(...ticks.slice(1).map((tick, i) => tick - ticks[i]))
      console.log(
        JSON.stringify({
          seed,
          strategy,
          solo,
          exchange,
          basis,
          scholar,
          marks,
          times,
          longestOrderGap,
          commands: actions.length,
          wallSeconds: +((performance.now() - start) / 1000).toFixed(2),
        }),
      )
    } catch (e) {
      console.error(e)
      console.error(
        'tick',
        w.tick,
        'tech',
        f.tech,
        'devotion',
        f.devotion,
        'mana',
        f.charge,
        'pending',
        f.learnQueue,
        'knowledge',
        f.knowledge,
      )
      if (f.age < 5) console.error(evidence(w, f, f.age + 1))
      for (const b of owned())
        console.error(b.id, b.name, b.status, goods(b), b.batches ?? '', b.powered ? '' : 'offline')
      for (const r of w.routes) console.error(r)
      process.exitCode = 1
    }
  }
} finally {
  await server.close()
}
