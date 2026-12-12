import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { command, createWorld, population, step } from '../src/sim'
import { dist, live, type Entity } from '../src/model'
import { stored } from '../src/economy'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'

// No gifts, forged inventory, edited levels or accelerated simulation clocks.
// The two scientists share projects, taking turns at the university.
it.each(['first-light', 'candle', 'votive'])(
  'plays through Ascension on %s',
  (seed) => {
    const w = createWorld({ seed })
    const f = w.factions.p,
      god = w.entities[f.god],
      home = w.entities[f.temple]
    const own = () => live(w, 'p')
    const workers = () => own().filter((e) => e.kind === 'dot' && e.dotType === 'worker')
    const deposit = (type: string) =>
      live(w)
        .filter((e) => e.kind === 'resource' && e.seen && e.type === type)
        .sort((a, b) => dist(a, home) - dist(b, home))[0]
    const order = (type: string, p: Record<string, unknown> = {}) =>
      expect(command(w, type, p), type + ' ' + JSON.stringify(p) + ' at ' + w.tick / 20 + 's').toBe('')
    function checkpoint(name: string) {
      const folder = process.env.VOTIVE_EXPORT
      if (!folder || seed !== 'first-light') return
      const view = { camera: { x: 0, y: -45, z: 1.34 } }
      writeFileSync(join(folder, name + '.json'), encodeSnapshot(w, view))
    }
    const milestones: Record<string, number> = {}
    function until(label: string, reached: () => boolean, limit = 600) {
      const deadline = w.tick + limit * 20
      while (!reached() && w.tick < deadline) step(w, 5)
      milestones[label] = w.tick / 20
      if (!reached()) {
        throw new Error(
          label +
            ' stalled ' +
            JSON.stringify({
              milestones,
              f,
              entities: own().map((e) => [
                e.name,
                e.status,
                e.inv,
                e.task,
                e.level,
                e.post,
                e.project,
                e.improvements,
                e.training,
              ]),
            }),
        )
      }
    }
    function build(type: string, x: number, y: number) {
      order('build', { type, x, y })
      return own().find((e) => e.type === type && e.x === x && e.y === y)!
    }
    const assign = (dot: Entity, b: Entity) => order('assign', { actor: dot.id, target: b.id, confirm: true })
    const iron = deposit('O'),
      copper = deposit('C')
    order('survey', { target: iron.id })
    until('survey', () => iron.surveyed)
    order('mine', { target: iron.id })
    until('starter ore', () => !god.task)
    expect(god.inv.O).toBe(16)
    expect(command(w, 'birth')).toMatch(/ingot/)
    const plant = build('ironPlant', 57, 13)
    order('assist', { target: plant.id })
    until('plant', () => plant.built)
    order('unload', { target: plant.id })
    until('first two ingots', () => stored(w, 'Fe') === 2)
    order('birth')
    const priest = workers()[0]
    assign(priest, home)
    order('ponder', { id: 'revelation' })
    order('autoSpawn', { enabled: true })
    order('mine', { target: iron.id })
    until('cargo', () => !god.task)
    const second = build('ironPlant', 42, -57)
    order('assist', { target: second.id })
    until('second plant', () => second.built)
    order('unload', { target: second.id })
    until('worker', () => workers().length > 0)
    order('mine', { target: iron.id })
    until('refill', () => !god.task)
    order('unload', { target: plant.id })
    until('crew', () => workers().length >= 3)
    const hall = build('hall', -75, 35)
    until('science hall', () => hall.built)
    const [a, b] = workers()
    assign(a, hall)
    assign(b, hall)
    const research = (id: string) => order('research', { id, target: hall.id })
    research('copper')
    order('survey', { target: copper.id })
    until('copper survey', () => copper.surveyed)
    expect(command(w, 'mine', { actor: workers()[0].id, target: copper.id })).toMatch(/research/i)
    const house = build('house', -53, -17)
    build('storehouse', -9, 60)
    until('copper research', () => !!f.levels.copper)
    const cu = build('copperPlant', -96, -34)
    research('education')
    until('copper ingot', () => stored(w, 'Cu') > 0)
    expect(house.built).toBe(true)
    until('education', () => !!f.levels.education && population(w).dots >= 8)
    research('university')
    const school = build('workerSchool', -8, -70)
    const [builder, secondPriest] = workers()
    assign(secondPriest, home)
    until('two praying', () => !!secondPriest.seated && !!f.levels.revelation)
    order('cast', { id: 'revelation', x: -68, y: -153 })
    const chapel = build('faithSchool', -68, -153)
    until('worker school', () => school.built)
    assign(builder, school)
    until('faith school', () => chapel.built)
    assign(priest, chapel)
    until('university research', () => !!f.levels.university)
    const university = build('university', 0, -133)
    until('university', () => university.built)
    assign(a, university)
    until('priest II', () => priest.level === 2 && !!priest.seated)
    order('ponder', { id: 'rite' })
    until('scientist II', () => a.level === 2 && !!a.seated)
    research('industrial')
    assign(b, university)
    until('industrial', () => !!f.levels.industrial && builder.level === 2)
    order('upgrade', { target: hall.id, key: 'industrial' })
    until('industrial hall', () => !!hall.branch)
    research('speed')
    until('speed', () => !!f.levels.speed)
    order('upgrade', { target: cu.id, key: 'speed' })
    research('mastery')
    until(
      'ready',
      () =>
        !!f.levels.mastery &&
        !!f.levels.rite &&
        !!cu.improvements?.speed &&
        stored(w, 'Fe') >= 20 &&
        stored(w, 'Cu') >= 10,
    )
    checkpoint('Votive-Ascension')
    order('ascend', { gift: 'scholar', confirm: true })
    expect(f.age).toBe(2)
    expect(decodeSnapshot(encodeSnapshot(w)).world.factions.p.gift).toBe('scholar')
    if (process.env.TIMINGS) console.log(seed, milestones)
    expect(milestones['copper ingot']).toBeGreaterThanOrEqual(300)
    expect(milestones['copper ingot']).toBeLessThanOrEqual(480)
    expect(w.tick / 20).toBeGreaterThanOrEqual(1200)
    expect(w.tick / 20).toBeLessThanOrEqual(1800)
    if (seed !== 'first-light') return

    // Follow this same save through the first crystal blessing and a guardian.
    // Train two scientists at once using the new gift.
    order('autoSpawn', { enabled: false })
    order('ponder', { id: 'gate' })
    assign(a, university)
    assign(b, university)
    assign(builder, school)
    assign(priest, chapel)
    const extra = build('storehouse', 130, 45)
    until('store ready', () => extra.built)
    order('dedicate', { target: extra.id, good: 'Ice', confirm: true })
    until('class III', () => [a, b, builder, priest].every((d) => d.level === 3))
    const military = build('hall', -155, -145)
    const chains = [
      ['ice', 'I', 'Ice', 65, 146],
      ['orange', 'R', 'Orange', -181, -85],
      ['purple', 'X', 'Purple', 155, -48],
      ['lime', 'Z', 'Lime', -63, -211],
    ] as const
    for (const [tech, raw, product, x, y] of chains) {
      const rock = deposit(raw)
      research(tech)
      order('survey', { target: rock.id })
      until(tech + ' research', () => !!f.levels[tech] && rock.surveyed)
      const processor = build(tech + 'Plant', x, y)
      if (tech !== 'ice') {
        const store = build('storehouse', tech === 'lime' ? 72 : x + (x < 0 ? -45 : 45), y - 14)
        until(tech + ' storage', () => store.built)
        order('dedicate', { target: store.id, good: product, confirm: true })
      }
      until(tech + ' production', () => processor.built && stored(w, product, true) >= 5)
      expect(decodeSnapshot(encodeSnapshot(w)).world.factions.p.age).toBe(2)
    }
    order('ponder', { id: 'bolt' })
    research('military')
    until('military research', () => !!f.levels.military)
    order('upgrade', { target: military.id, key: 'military' })
    until('military hall', () => military.branch === 'military')
    for (const dot of [a, b]) {
      order('release', { actor: dot.id })
      assign(dot, military)
    }
    order('research', { target: military.id, id: 'station' })
    until('military construction', () => !!f.levels.station && !!f.levels.bolt)
    const station = build('station', -136, -7)
    until('station ready', () => station.built)
    const party = workers()
      .filter((d) => d !== builder)
      .slice(0, 4)
    for (const soldier of party) assign(soldier, station)
    until('expedition ready', () => party.every((s) => !!s.seated))
    const ruin = live(w).find((e) => e.type === 'ruin' && e.seen)!
    order('cast', { id: 'gate', x: -175, y: 12, exit: { x: -173, y: -225 } })
    checkpoint('Votive-Awakening')
    order('challenge', { target: ruin.id, actors: party.map((d) => d.id) })
    until('engaged', () => (ruin.hp ?? 300) < 300)
    order('cast', { id: 'bolt', target: ruin.id })
    until('beacon', () => !!ruin.beacon)
    expect(decodeSnapshot(encodeSnapshot(w)).world.entities[ruin.id].defeated).toBe(true)
  },
  30000,
)
