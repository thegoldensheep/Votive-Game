import { expect, it } from 'vitest'
import { buildings } from '../src/data'
import { courseIssue, nextCourse, slots, trainingSeconds, trainingTicks, transferWarning } from '../src/education'
import { dotName, fieldCourses, fieldUnlock, maxHealth, militaryCourses, stationOf } from '../src/military'
import { spawn, type DotType, type Entity } from '../src/model'
import { manaRate, ponderRate } from '../src/progression'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  f.age = 2
  f.gift = 'gates'
  f.levels = { station: 1, military: 1, militarySchool: 1, outpost: 1, revelation: 1 }
  const base = { owner: f.id, home: f.temple, x: 0, y: 0 }
  const build = (type: string) => spawn(w, {
    ...base, kind: 'building', type, r: buildings[type].r, name: buildings[type].name,
  })
  const station = build('station')
  station.improvements = { outpost: 1 }
  station.x = 180
  const academy = build('militarySchool')
  const chapel = build('faithSchool')
  const dot = (dotType: DotType, level = 1) => spawn(w, { ...base, kind: 'dot', dotType, level })
  const assign = (d: Entity, post: Entity, course?: string, seat?: number) =>
    command(w, 'assign', { actor: d.id, target: post.id, course, seat })
  const release = (d: Entity) => command(w, 'release', { actor: d.id })
  const bump = (d: Entity) => command(w, 'schoolQueue', { actor: d.id, enabled: true })
  return { w, f, station, academy, chapel, dot, assign, release, bump }
}

it('requires doctrine, two distinct qualifying courses and role levels, with exact local class speeds', () => {
  const { w, f, station, academy, chapel, dot, assign } = setup()
  const d = dot('military')
  expect(assign(d, station)).toBe('')
  expect(assign(d, academy)).toMatch(/Doctrine II/)
  expect(assign(d, academy, 'sweep')).toMatch(/level II/)
  expect(assign(d, chapel, 'sweep')).toBeTruthy()
  expect(assign(dot('faith'), academy)).toBeTruthy()
  d.hp = 90
  const complete = (course: string, seconds: number) => {
    expect(assign(d, academy, course)).toBe('')
    d.seated = true
    expect(trainingSeconds(d, academy, course, w)).toBe(seconds)
    step(w, seconds * 20 - 1)
    expect(d.training?.course).toBe(course)
    step(w)
    expect(d.post).toBe(station.id)
    expect(d.hp).toBe(maxHealth(d) - 10)
  }
  for (const [rank, duration] of [7.5, 5.25, 3].entries()) {
    academy.improvements = { tuition: rank, seats: rank }
    expect(slots(w, academy)).toBe(2 ** rank)
    f.levels.doctrine = rank + 1
    complete('level', 2 * duration)
    expect(d.level).toBe(rank + 2)
    if (rank === 1) {
      expect(assign(d, academy, 'masteryArms')).toMatch(/specialty/)
      expect(command(w, 'career', {actor:d.id,path:'vanguard',confirm:true})).toBe('')
    }
    complete('masteryArms', duration)
    if (rank < 2) {
      expect(assign(d, academy)).toMatch(/Doctrine/)
      f.levels.doctrine++
      expect(assign(d, academy)).toMatch(/two different/)
      expect(assign(d, academy, 'masteryArms')).toMatch(/level/)
    }
    complete('conditioning', duration)
    expect(d.militaryRanks).toEqual({ masteryArms: rank + 1, conditioning: rank + 1 })
  }
  expect(maxHealth(d)).toBe(190)
  expect(assign(d, academy)).toMatch(/Maximum/)
  expect(assign(d, academy, 'conditioning')).toMatch(/Maximum/)
})

it('takes explicit bumps first, promotes before electives, then trains for the next promotion', () => {
  const { w, f, academy, dot, bump } = setup()
  f.levels.doctrine = 3
  academy.autoAssign = true
  const early = dot('military')
  const student = dot('military', 2)
  const elective = dot('military', 4)
  expect(bump(elective)).toBe('')
  step(w)
  expect(elective.training?.course).toBe('march')
  academy.improvements = { seats: 1 }
  step(w)
  expect(early.training?.course).toBe('level')
  expect(student.training).toBeUndefined()
  expect(nextCourse(w, student)).toBe('masteryArms')
  student.militaryRanks = { masteryArms: 1 }
  expect(nextCourse(w, student)).toBe('conditioning')
  student.militaryRanks.conditioning = 1
  expect(nextCourse(w, student)).toBe('level')
  student.level = 3
  student.career = 'vanguard'
  expect(nextCourse(w, student)).toBe('masteryArms')
  student.militaryRanks = { masteryArms: 2, conditioning: 2 }
  expect(nextCourse(w, student)).toBe('level')
  student.level = 4
  for (const id of militaryCourses) {
    if (id === 'masteryArms' || id === 'conditioning') continue
    expect(nextCourse(w, student)).toBe(id)
    student.militaryRanks[id] = 1
  }
  expect(nextCourse(w, student)).toBe('sweep')
})

it('stops at Veteran until the player chooses a path, then preserves matching upper tiers after loading', () => {
  const { w, f, academy, dot } = setup()
  f.levels.doctrine = 3
  academy.autoAssign = true
  const d = dot('military')
  step(w, 500 * 20)
  expect(d.level).toBe(3)
  expect(d.career).toBeUndefined()
  expect(d.militaryRanks).toEqual(Object.fromEntries(militaryCourses.map((id) => [id, 1])))
  expect(command(w, 'career', { actor:d.id, path:'sentinel', confirm:true })).toBe('')
  step(w, 500 * 20)
  const graduate = decodeSnapshot(encodeSnapshot(w)).world.entities[d.id]
  expect(graduate.level).toBe(4)
  expect(graduate.militaryRanks).toEqual({ ...Object.fromEntries(militaryCourses.map((id) => [id, 1])), armor:3, conditioning:3 })
  expect(graduate.training).toBeUndefined()
})

it('rejects overfilled pouches, duplicate field lessons and overlapping Faith reservations', () => {
  const { w, f, station, chapel, dot, assign } = setup()
  f.levels.bolt = 1
  const first = dot('faith', 2)
  const second = dot('faith', 2)
  expect(assign(first, station)).toBe('')
  expect(assign(second, station)).toBe('')
  expect(assign(first, chapel, 'violetBolt')).toBe('')
  second.pouch = { Purple: 6 }
  expect(() => encodeSnapshot(w)).toThrow(/crystal pouch/)
  second.pouch.Purple = 5
  second.fieldSpells = ['violetBolt', 'violetBolt']
  expect(() => encodeSnapshot(w)).toThrow(/field lessons/)
  second.fieldSpells.pop()
  expect(() => encodeSnapshot(w)).not.toThrow()
  second.seat = first.training!.seat
  expect(() => encodeSnapshot(w)).toThrow(/seat/)
})

it('keeps the last soldier stationed even beside Faith staff and protects paused military study', () => {
  const { w, f, station, academy, dot, assign, bump, release } = setup()
  academy.autoAssign = true
  f.levels.doctrine = 1
  const d = dot('military')
  expect(assign(d, station)).toBe('')
  expect(assign(dot('faith'), station)).toBe('')
  step(w, 120)
  expect(d.seated).toBe(true)
  expect(d.training).toBeUndefined()
  expect(bump(d)).toBe('')
  step(w)
  expect(d.training?.course).toBe('level')
  d.seated = true
  step(w, 30)
  const progress = d.training!.progress
  expect(release(d)).toBe('')
  step(w, 20)
  expect(d.post).toBeUndefined()
  expect(bump(d)).toBe('')
  step(w)
  expect(d.training).toMatchObject({ course: 'level', progress })
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  const student = copy.entities[d.id]
  student.seated = true
  step(copy, 15 * 20 - 30)
  expect(student).toMatchObject({ level: 2, post: station.id, seat: 0 })
})

it('requires an installed wing and existing Faith dots and keeps seats separate as the station expands', () => {
  const { w, f, station, dot, assign, release } = setup()
  const first = dot('faith', 2), second = dot('faith'), soldier = dot('military')
  first.name = 'Pearl'
  station.improvements = {}
  expect(assign(first, station)).toMatch(/Outpost/)
  station.improvements.outpost = 1
  expect(assign(first, station, undefined, 1)).toBeTruthy()
  expect(assign(soldier, station, undefined, 8)).toBeTruthy()
  const worker = dot('worker')
  expect(command(w, 'assign', { target: station.id, actor: worker.id, seat: 8, confirm: true })).toBeTruthy()
  expect(worker.dotType).toBe('worker')
  expect(assign(first, station)).toBe('')
  expect(assign(second, station)).toBe('')
  expect(assign(dot('faith'), station)).toBeTruthy()
  expect(assign(soldier, station)).toBe('')
  expect(slots(w, station)).toBe(4)
  station.improvements.garrison = 2
  f.levels.garrison = 2
  expect(slots(w, station)).toBe(8)
  expect([first.seat, second.seat, soldier.seat]).toEqual([8, 9, 0])
  step(w, 120)
  expect(first).toMatchObject({ dotType: 'faith', level: 2, name: 'Pearl', seated: true, status: 'On duty' })
  expect(dotName(w, first)).toBe('Pearl · Faith Military')
  expect(manaRate(w)).toBe(0)
  expect(release(first)).toBe('')
  expect(dotName(w, first)).toBe('Pearl')
  expect(first.dotType).toBe('faith')
})

it('rechecks prayer losses before a direct transfer and preserves paused pondering', () => {
  const { w, f, station, dot, assign } = setup()
  const senior = dot('faith', 3)
  const junior = dot('faith')
  const temple = w.entities[f.temple]
  expect(assign(senior, temple)).toBe('')
  expect(assign(junior, temple)).toBe('')
  step(w, 30)
  f.ponder = 'bolt'
  f.levels.purple = 1
  step(w, 5)
  const progress = f.progress.bolt
  expect(ponderRate(w)).toBeGreaterThan(0)
  expect(transferWarning(w, junior)).toBe('')
  expect(assign(senior, station)).toMatch(/ponder/)
  expect(senior.post).toBe(f.temple)
  expect(command(w, 'assign', { actor: senior.id, target: station.id, confirm: true })).toBe('')
  expect(ponderRate(w)).toBe(0)
  expect(manaRate(w)).toBe(1)
  step(w, 10)
  expect(f.progress.bolt).toBe(progress)
  expect(assign(junior, station)).toMatch(/prayer/)
})

it.each(fieldCourses)('teaches %s individually after the relevant Temple unlock and role training', (course) => {
  const { w, f, dot, assign, academy, chapel } = setup()
  const d = dot('faith'), peer = dot('faith', 3)
  expect(assign(d, chapel, course)).toMatch(/Ponder .+ at the Temple/)
  f.levels[fieldUnlock[course]] = 1
  expect(assign(d, chapel, course)).toMatch(/faith level/)
  d.level = 2
  if (course === 'violetBurst' || course === 'renewalCircle') {
    expect(assign(d, chapel, course)).toMatch(/level III/)
    d.level = 3
  }
  expect(assign(dot('military'), academy, course)).toBeTruthy()
  expect(assign(d, chapel, course)).toBe('')
  d.seated = true
  step(w, 149)
  expect(d.fieldSpells).toBeUndefined()
  step(w)
  expect(d.fieldSpells).toEqual([course])
  expect(peer.fieldSpells).toBeUndefined()
  expect(courseIssue(f, d, course)).toMatch(/completed/)
})

it('prioritizes a first field spell during travel after explicit bumps, including the required level', () => {
  const { w, f, station, chapel, dot, assign, bump } = setup()
  f.levels.bolt = 1
  const regular = dot('faith')
  const bumped = dot('faith')
  const recruit = dot('faith')
  expect(assign(recruit, station)).toBe('')
  expect(bump(bumped)).toBe('')
  step(w)
  expect(recruit.post).toBe(station.id)
  chapel.autoAssign = true
  step(w)
  expect(bumped.post).toBe(chapel.id)
  expect(recruit.training).toBeUndefined()
  f.levels.sacredHalls = 1
  step(w)
  expect(regular.training).toBeUndefined()
  expect(recruit.training).toMatchObject({ course: 'level', post: station.id, seat: 8 })
  recruit.seated = true
  recruit.training!.progress = trainingTicks(recruit) - 1
  step(w)
  expect(recruit.training).toMatchObject({ course: 'violetBolt', post: station.id, seat: 8 })
  expect(stationOf(w, recruit)).toBe(station)
})

it('leaves a spell-less recruit on station duty until a lesson unlocks and clears obsolete bumps on release', () => {
  const { w, f, station, chapel, dot, assign, release, bump } = setup()
  const d = dot('faith', 4)
  d.energyRank = d.sleepRank = 2 // No core rest courses left after leaving the station.
  chapel.autoAssign = true
  w.entities[f.temple].inv.Purple = 8
  expect(assign(d, station)).toBe('')
  step(w, 90)
  expect(d.gathering).toBeUndefined()
  expect(d.seated).toBe(true)
  f.levels.bolt = 1
  step(w)
  expect(d.gathering).toBeUndefined()
  expect(d.training?.course).toBe('violetBolt')
  expect(w.entities[f.temple].inv.Purple).toBe(8)
  d.seated = true
  d.training!.progress = trainingTicks(d, 'violetBolt') - 1
  step(w)
  f.levels.mend = 1
  expect(bump(d)).toBe('')
  expect(release(d)).toBe('')
  expect(f.schoolQueue).toEqual([])
  expect(decodeSnapshot(encodeSnapshot(w)).world.entities[d.id].fieldSpells).toEqual(['violetBolt'])
})

it('reserves both seats, staggers optional lessons and keeps progress across pauses and saves', () => {
  const { w, f, station, chapel, dot, assign, bump, release } = setup()
  Object.assign(f.levels, { bolt: 1, mend: 1, sacredHalls: 1 })
  chapel.autoAssign = true
  const first = dot('faith', 2), second = dot('faith', 2), spare = dot('faith', 4)
  spare.energyRank = spare.sleepRank = 2 // Leave both school seats open for the pair.
  expect(assign(first, station)).toBe('')
  expect(assign(second, station)).toBe('')
  first.pouch = { Purple: 3 }
  step(w)
  expect([first.training?.course, second.training?.course].sort()).toEqual(['ray', 'violetBolt'])
  expect(assign(spare, station)).toBeTruthy()
  expect(stationOf(w, first)).toBe(station)
  first.seated = true
  step(w, 10)
  const progress = first.training!.progress
  expect(release(first)).toBe('')
  expect(first).toMatchObject({ post: station.id, seat: 8, pouch: { Purple: 3 } })
  step(w, 5)
  expect(first.post).toBe(station.id)
  expect(bump(first)).toBe('')
  step(w)
  expect(first.training?.progress).toBe(progress)
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  const a = copy.entities[first.id], b = copy.entities[second.id]
  expect(command(copy, 'assign', { actor: spare.id, target: station.id })).toBeTruthy()
  for (const d of [a, b]) {
    d.seated = true
    d.training!.progress = trainingTicks(d, d.training!.course) - 1
  }
  step(copy)
  expect(a.post).toBe(station.id)
  expect(b.post).toBe(station.id)
  expect(a.pouch).toEqual({ Purple: 3 })
  step(copy, 120)
  expect(a.seated && b.seated).toBe(true)
  const next = Math.min(a.onDutyAt!, b.onDutyAt!) + 15 * 20
  step(copy, next - copy.tick - 1)
  expect(a.seated && b.seated).toBe(true)
  step(copy)
  expect([a, b].filter((d) => d.training)).toHaveLength(1)
  const other = a.training ? b : a
  expect(command(copy, 'release', { actor: other.id })).toBe('')
  expect(other.fieldSpells).toHaveLength(1)
})
