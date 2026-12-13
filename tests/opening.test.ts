import { expect, it } from 'vitest'
import { live } from '../src/model'
import { stored } from '../src/economy'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { chains, playOpening } from './playthrough'

// No gifts, forged inventory, edited levels or accelerated simulation clocks.
// The two scientists share projects, taking turns at the university.
it.each(['first-light', 'candle', 'votive'])(
  'plays through Ascension on %s',
  (seed) => {
    const {
      w, f, order, workers, deposit, until, build, assign, bump, research, checkpoint, milestones,
      builder, priest, a, b, university, school, chapel,
    } = playOpening(seed)
    expect(f.age).toBe(2)
    expect(decodeSnapshot(encodeSnapshot(w)).world.factions.p.gift).toBe('scholar')
    if (process.env.TIMINGS) console.log(seed, milestones)
    expect(milestones['copper ingot']).toBeGreaterThanOrEqual(390)
    expect(milestones['copper ingot']).toBeLessThanOrEqual(540)
    expect(w.tick / 20).toBeGreaterThanOrEqual(23 * 60)
    expect(w.tick / 20).toBeLessThanOrEqual(36 * 60)
    if (seed !== 'first-light') return

    // Follow this same save through the first crystal blessing and a guardian.
    // Train two scientists at once using the new gift.
    order('autoSpawn', { enabled: false })
    // Let any ongoing energy courses and sleep finish before reserving role classes.
    const schools = [university, school, chapel]
    for (const b of schools) order('schoolAuto', { target: b.id, enabled: false })
    until('available for class', () => [a, b, builder, priest].every((d) =>
      d.rest === undefined && !d.training && (d === builder || d.seated)))
    order('ponder', { id: 'gate' })
    bump(builder)
    bump(priest)
    for (const b of schools) order('schoolAuto', { target: b.id, enabled: true })
    until('two scientists enrolled', () => [a, b].every((d) => d.post === university.id))
    // Keep both scientists available for the four processing chains after this class.
    for (const b of [university, school, chapel]) order('schoolAuto', { target: b.id, enabled: false })
    const extra = build('storehouse', 130, 45)
    until('store ready', () => extra.built)
    order('dedicate', { target: extra.id, good: 'Ice', confirm: true })
    until('class III', () => [a, b, builder, priest].every((d) => d.level >= 3))
    const military = build('hall', -155, -145)
    for (const [tech, raw, product, x, y] of chains) {
      const rock = deposit(raw)
      research(tech)
      if (!rock.surveyed) order('survey', { target: rock.id })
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
    until('staff ready', () => [a, b].every((d) => d.seated))
    for (const dot of [a, b]) {
      order('release', { actor: dot.id })
      assign(dot, military)
    }
    order('research', { target: military.id, id: 'station' })
    until('military construction', () => !!f.levels.station && !!f.levels.bolt)
    const station = build('station', -136, -7)
    until('station ready', () => station.built)
    until('four rested workers', () => workers().filter((d) => d !== builder && d.rest === undefined).length >= 4)
    const party = workers()
      .filter((d) => d !== builder && d.rest === undefined)
      .sort((a, b) => (b.energy ?? 6000) - (a.energy ?? 6000))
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
  90000,
)
