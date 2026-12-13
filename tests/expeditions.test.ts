import { describe, expect, it } from 'vitest'
import { guardianHP, nextWave, ruinRank, ruinStats } from '../src/encounters'
import { expeditionForecast } from '../src/expeditionForecast'
import { fieldCourses, fieldUnlock, militaryCourses } from '../src/military'
import { spawn, type Entity, type Formation } from '../src/model'
import { command, createWorld, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'

function expedition({ distance = 2100, trained = true, troops = 4, wing = 2 } = {}) {
  const w = createWorld()
  const f = w.factions.p
  command(w, 'hold')
  f.age = 2
  f.autoSpawn = false
  f.gift = 'scholar'
  f.levels = {
    military: 1, station: 1, militarySchool: 1, doctrine: 3, outpost: 1,
    tactics: trained ? 2 : 0, pouches: 2, revelation: 1, reservoir: 3,
    ...Object.fromEntries(fieldCourses.map((id) => [fieldUnlock[id], 1])),
  }
  f.charge = 200
  const temple = w.entities[f.temple]
  const post = () => spawn(w, {
    kind: 'building', type: 'station', improvements: { outpost: 1 },
    x: 0, y: 100, owner: 'p', home: f.temple,
  })
  const station = post()
  const base = { x: 0, y: 100, owner: 'p', home: f.temple, post: station.id, seated: true }
  const soldiers = Array.from({ length: troops }, (_, seat) => spawn(w, {
    ...base, kind: 'dot', seat, dotType: 'military', level: trained ? 4 : 1,
    militaryRanks: trained ? Object.fromEntries(militaryCourses.map((id) => [id, 3])) : undefined,
  }))
  const casters = [8, 9].slice(0, wing).map((seat) => spawn(w, {
    ...base, kind: 'dot', seat, dotType: 'faith', level: 3, fieldSpells: [...fieldCourses],
    pouch: { Purple: 12, Lime: 12 }, fieldMode: seat === 8 ? 'attack' : 'support',
  }))
  const ruin = spawn(w, { kind: 'landmark', type: 'ruin', seen: true, x: distance, y: 0, r: 29 })
  const deploy = (formation: Formation) => command(w, 'challenge', {
    actor: station.id, target: ruin.id, formation,
  })
  const assemble = () => {
    for (let i = 0; i < 1200 && f.encounter && f.encounter.engagedAt === undefined; i++) step(w)
    expect(f.encounter?.engagedAt).toBe(w.tick)
  }
  return { w, f, temple, station, post, soldiers, casters, ruin, deploy, assemble }
}

describe('Expeditions and field spells', () => {
  for (const formation of ['shield', 'assault', 'spread'] as const) {
    it('forecasts the rank III roster reversal using real march and combat outcomes in ' + formation, () => {
      for (const troops of [4, 8]) {
        const { w, f, ruin, station, soldiers, deploy } = expedition({ distance: 1300, trained: false, troops, wing: 0 })
        if (troops === 4) for (const d of soldiers) d.level = 3
        else {
          station.improvements!.garrison = 2
          f.levels.tactics = 2
        }
        const original = structuredClone(w)
        const result = expeditionForecast(w, ruin, station, formation)!
        expect(result.outcome).toBe(troops === 4 ? 'retreat' : 'victory')
        expect(expeditionForecast(w, ruin, station, formation)).toBe(result)
        expect(w).toEqual(original)
        expect(deploy(formation)).toBe('')
        let lastHP = 0
        for (let tick = 0; tick < 2400 && f.encounter; tick++) {
          lastHP = ruin.hp!
          step(w)
        }
        expect(f.encounter).toBeUndefined()
        expect(!!ruin.beacon).toBe(result.outcome === 'victory')
        expect(Math.ceil(w.tick / 20)).toBe(result.seconds)
        if (result.outcome === 'retreat') expect(result.remainingHP).toBeCloseTo(lastHP)
      }
    })
  }

  it('updates the forecast when healing becomes available, then flags exhaustion before arrival', () => {
    const { w, ruin, station, soldiers, casters } = expedition({ distance: 1300, trained: false, wing: 1 })
    const c = casters[0]
    c.fieldSpells = ['ray', 'renewalCircle']
    c.fieldMode = 'support'
    c.pouch = {}
    for (const formation of ['shield', 'assault', 'spread'] as const) {
      c.pouch.Lime = 0
      const before = expeditionForecast(w, ruin, station, formation)!
      c.pouch.Lime = 12
      const after = expeditionForecast(w, ruin, station, formation)!
      expect(after.remainingHP).toBeLessThan(before.remainingHP)
      expect(after.firstLoss!).toBeGreaterThan(before.firstLoss!)
      expect(c.pouch.Lime).toBe(12)
    }
    for (const d of soldiers) d.energy = 10
    expect(expeditionForecast(w, ruin, station, 'shield')).toMatchObject({ outcome: 'retreat', exhausted: 4 })
  })

  it('ranks ruins by distance, keeps the starting challenge accessible and remembers the formation', () => {
    const { w, f, temple, deploy, ruin } = expedition({ distance: 270, trained: false, wing: 0 })
    for (const [distance, rank, hp, reward] of [
      [2000, 4, 1080, 18], [1999, 3, 710, 12], [1200, 3, 710, 12],
      [1199, 2, 480, 8], [600, 2, 480, 8], [599, 1, 300, 5], [270, 1, 300, 5],
    ]) {
      ruin.x = distance
      expect(ruinRank(w, ruin)).toBe(rank)
      expect(guardianHP(w, ruin)).toBe(hp)
      expect(ruinStats(w, ruin).reward).toBe(reward)
    }
    expect(deploy('shield')).toBe('')
    step(w, 750)
    expect(ruin.beacon).toBe(true)
    expect(f.formation).toBe('shield')
    expect(temple.inv).toMatchObject({ Lime: 5, Purple: 5, Orange: 5 })
  })

  it('rejects partial, duplicate and mixed station rosters in queued orders', () => {
    const { w, f, deploy, post, station, soldiers, casters, ruin } = expedition()
    const actors = soldiers.map((d) => d.id)
    const support = casters.map((d) => d.id)
    const queued = (party: string[], wing: string[]) =>
      command(w, 'challenge', { actors: party, target: ruin.id, support: wing })
    expect(queued([], support)).toBeTruthy()
    expect(queued(actors.slice(1), support)).toBeTruthy()
    expect(queued(actors, support.slice(1))).toBeTruthy()
    expect(queued(actors, [support[0], support[0]])).toBeTruthy()
    const second = post()
    casters[1].post = second.id
    expect(queued(actors, support)).toBeTruthy()
    expect(command(w, 'challenge', { actor: second.id, target: ruin.id })).toBeTruthy()
    soldiers[0].post = second.id
    expect(queued(actors, support)).toBeTruthy()
    expect(deploy('none' as Formation)).toContain('formation')
    expect(f.encounter).toBeUndefined()
    expect(queued(actors.slice(1), [support[0]])).toBe('')
    expect(f.encounter?.units).toEqual(actors.slice(1))
    expect(f.encounter?.support).toEqual([support[0]])
    expect(casters[0].post).toBe(station.id)
    expect(casters[1].seated).toBe(true)
    expect(soldiers[0].seated).toBe(true)
  })

  it('sends the whole upgraded garrison and saves its expedition with both Faith dots', () => {
    const { w, f, station, deploy, soldiers, casters } = expedition({ troops: 8 })
    f.levels.garrison = 2
    station.improvements!.garrison = 2
    const house = spawn(w, { kind: 'building', type: 'house', owner: 'p', home: f.temple, x: 60, y: 0 })
    for (const d of [...soldiers, ...casters].slice(6)) d.home = house.id
    expect(deploy('spread')).toBe('')
    step(w, 20)
    const saved = decodeSnapshot(encodeSnapshot(w)).world
    expect(saved.factions.p.encounter?.units).toEqual(soldiers.map((d) => d.id))
    expect(saved.factions.p.encounter?.support).toEqual(casters.map((d) => d.id))
  })

  it('includes Faith without spells or crystals and withdraws when the last soldier leaves', () => {
    const { w, f, deploy, soldiers, casters } = expedition()
    const [untrained, wing] = casters
    delete untrained.fieldSpells
    wing.pouch = {}
    expect(deploy('shield')).toBe('')
    expect(f.encounter?.support).toEqual([untrained.id, wing.id])
    soldiers[0].energy = 1
    step(w)
    expect(untrained.fieldCast).toBeUndefined()
    expect(wing.fieldCast).toBeUndefined()
    expect(f.encounter?.support).toContain(wing.id)
    expect(f.encounter?.units).not.toContain(soldiers[0].id)
    for (const s of soldiers.slice(1)) s.energy = 1
    step(w)
    expect(f.encounter).toBeUndefined()
    expect(wing.inBattle).toBeFalsy()
    expect(wing.post).toBe(soldiers[0].post)
  })

  it.each([
    ['shield', 0.75, 1, 0.9], ['assault', 1.1, 1.1, 1.15], ['spread', 1, 0.5, 0.95],
  ] as const)('applies %s to the ordered front, attacks and area damage', (formation, front, wave, damage) => {
    const { w, f, soldiers, casters, deploy, assemble, ruin } = expedition({ distance: 650, trained: false, wing: 1 })
    const caster = casters[0]
    caster.fieldSpells = ['swift']
    const party = soldiers.slice().reverse()
    party.forEach((d, seat) => { d.seat = seat })
    expect(deploy(formation)).toBe('')
    expect(f.encounter?.units).toEqual(party.map((d) => d.id))
    assemble()
    expect(nextWave(w)).toBe(4)
    step(w, 20)
    expect(f.encounter?.escorts?.[0]).toBeCloseTo(60 - 4 * 4 * damage)
    expect(ruin.hp).toBe(480)
    expect(party[0].hp).toBeCloseTo(100 - 12 * front)
    expect(party[1].hp).toBeUndefined()
    step(w, 59)
    expect(nextWave(w)).toBeCloseTo(0.05)
    step(w)
    expect(caster.hp).toBeCloseTo(100 - 4 * wave)
    expect(party[1].hp).toBeCloseTo(caster.hp!)
    expect(command(w, 'retreat')).toBe('')
    expect(ruin.hp).toBe(480)
    expect(caster.returningHome).toBe(true)
    step(w, 700)
    expect(caster.hp).toBe(100)
    expect(caster.seated).toBe(true)
  })

  it('uses personal stocks and cooldowns, avoids duplicate buffs and targets injured allies', () => {
    const { w, f, deploy, soldiers, casters, assemble } = expedition()
    const [a, b] = casters
    expect(deploy('spread')).toBe('')
    step(w)
    expect(a.fieldCast).toBe('swift')
    expect(a.pouch!.Lime).toBe(11)
    expect(b.pouch!.Lime).toBe(12)
    assemble()
    expect(a.fieldCast).toBe('violetBurst')
    expect(a.pouch!.Purple).toBe(9)
    expect(f.encounter?.escorts).toEqual([88, 88, 88])
    expect(b.fieldCast).toBe('battleBlessing')
    expect(f.encounter?.blessingUntil).toBe(w.tick + 240)
    const when = w.tick
    soldiers[1].hp = 140
    soldiers[2].hp = 80
    step(w, 19)
    expect(a.fieldCastAt).toBe(when)
    expect(b.fieldCastAt).toBe(when)
    step(w)
    expect(a.fieldCast).toBe('violetBolt')
    expect(b.fieldCast).toBe('ray')
    expect(soldiers[2].hp).toBe(104)
    expect(b.fieldCooldowns?.ray).toBe(w.tick + 160)
    step(w, 20)
    expect(b.fieldCast).toBe('renewalCircle')
    expect(soldiers[1].hp).toBe(156)
    expect(soldiers[2].hp).toBe(120)
    expect(f.charge).toBe(200)
    expect(f.cooldowns).toBeUndefined()
  })

  it('can lose a caster to area damage without ending the fight and caps healing at trained HP', () => {
    const { w, f, temple, soldiers, casters, deploy, assemble } = expedition({ wing: 1 })
    casters[0].fieldSpells = ['swift']
    casters[0].hp = 10
    expect(deploy('shield')).toBe('')
    assemble()
    step(w, 80)
    expect(f.encounter?.support).toEqual([])
    expect(casters[0].hp).toBe(0)
    expect(casters[0].returningHome).toBe(true)
    temple.inv.Lime = 3
    const heal = (dot: Entity) => command(w, 'cast', { id: 'mend', target: dot.id })
    expect(heal(casters[0])).toBe('')
    expect(casters[0].hp).toBe(40)
    soldiers[1].hp = 170
    expect(command(w, 'cast', { id: 'circle', x: soldiers[1].x, y: soldiers[1].y })).toBe('')
    expect(soldiers[1].hp).toBe(190)
  })

  it('strikes multiple enemies at the trained attack interval and requires surviving escorts to fall', () => {
    const { w, f, soldiers, ruin, deploy, assemble, temple } = expedition({ troops: 1, wing: 0 })
    expect(deploy('assault')).toBe('')
    assemble()
    step(w, 14)
    expect(f.encounter!.escorts).toEqual([120, 120, 120])
    step(w)
    const damage = 10.5 * 1.15
    expect(f.encounter!.escorts![0]).toBeCloseTo(120 - damage)
    expect(f.encounter!.escorts![1]).toBeCloseTo(120 - damage / 2)
    expect(f.encounter!.escorts![2]).toBeCloseTo(120 - damage / 2)
    expect(ruin.hp).toBeCloseTo(1080 - damage / 2)
    ruin.hp = 1
    temple.inv.Purple = 1
    expect(command(w, 'cast', { id: 'bolt', target: ruin.id })).toBe('')
    expect(ruin.hp).toBe(0)
    expect(ruin.beacon).toBeFalsy()
    expect(nextWave(w)).toBeUndefined()
    expect(f.encounter?.units).toEqual([soldiers[0].id])
    expect(command(w, 'retreat')).toBe('')
    expect(ruin.hp).toBe(1080)
  })

  it('continues pre-upgrade challenges with the original guardian strength and reward', () => {
    const { w, f, soldiers, ruin } = expedition({ trained: false, wing: 0 })
    w.revision = 2
    f.encounter = { ruin: ruin.id, units: soldiers.map((d) => d.id) }
    ruin.hp = 16
    for (const d of soldiers) Object.assign(d, { inBattle: true, seated: false, x: 2060, y: 0 })
    const copy = decodeSnapshot(encodeSnapshot(w)).world
    expect(copy.factions.p.encounter!.legacy).toBe(true)
    expect(guardianHP(copy, copy.entities[ruin.id])).toBe(300)
    step(copy, 20)
    expect(copy.entities[ruin.id].beacon).toBe(true)
    expect(copy.entities[f.temple].inv.Orange).toBe(5)
  })

  it('restores an active mixed party, timers and enemies without changing the result', () => {
    const { w, f, ruin, deploy, assemble } = expedition()
    expect(deploy('spread')).toBe('')
    assemble()
    step(w, 25)
    const copy = decodeSnapshot(encodeSnapshot(w)).world
    step(copy, 1100)
    step(w, 1100)
    expect(copy).toEqual(w)
    expect(ruin.beacon).toBe(true)
    expect(f.encounter).toBeUndefined()
    expect(Object.values(f.loot ?? {}).reduce((sum, n) => sum + n, 0)).toBe(14)
    expect(f.charge).toBe(200)
  })

  it('clears an Exalted ruin with trained soldiers and God spells alone', () => {
    const { w, f, soldiers, deploy, assemble, temple, ruin } = expedition({ wing: 0 })
    temple.inv = { Lime: 10, Purple: 10 }
    expect(deploy('spread')).toBe('')
    assemble()
    for (let i = 0; i < 60 && f.encounter; i++) {
      if (i % 8 === 0) command(w, 'cast', { id: 'bolt', target: ruin.id })
      if (i % 12 === 3) command(w, 'cast', { id: 'mend', target: w.entities[f.encounter.units[0]].id })
      if (i === 5) command(w, 'cast', { id: 'circle', x: soldiers[0].x, y: soldiers[0].y })
      step(w, 20)
    }
    expect(ruin.beacon).toBe(true)
    expect(f.charge).toBeLessThan(200)
  })
})
