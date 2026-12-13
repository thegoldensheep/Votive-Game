import { expect, it } from 'vitest'
import { live, spawn, type DotType, type Entity } from '../src/model'
import { queueInfo, tickProgression, trainingSeconds, trainingTicks } from '../src/progression'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { enrollment, output } from '../src/trainingPanels'
import { worldWithoutConstruction } from './fixtures'

function settlement() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  const temple = w.entities[f.temple]
  const base = { owner: 'p', home: temple.id, x: 0, y: 0 }
  const building = (type: string, x = 100) => spawn(w, { ...base, kind: 'building', type, x })
  const school = (type: string) => Object.assign(building(type), { autoAssign: true })
  const dot = (dotType: DotType = 'worker', x = 0, post?: Entity, seat = 0) =>
    spawn(w, { ...base, kind: 'dot', x, dotType, ...(post && { post: post.id, seat, seated: true }) })
  const bump = (d: Entity, enabled = true) => command(w, 'schoolQueue', { actor: d.id, enabled })
  const auto = (b: Entity, enabled = true) => command(w, 'schoolAuto', { target: b.id, enabled })
  return { w, f, temple, building, school, dot, bump, auto }
}

it.each([
  ['workerSchool', 'worker', [15, 10.5, 6]],
  ['university', 'scientist', [15, 10.5, 6]],
  ['faithSchool', 'faith', [15, 12, 9, 6]],
] as const)('graduates levels II–IV on the exact tick at every %s speed', (type, role, durations) => {
  const { w, f, dot, building } = settlement()
  f.age = 2
  f.gift = 'gates'
  const b = building(type)
  for (const [tier, seconds] of durations.entries()) {
    if (type === 'faithSchool') f.levels.instruction = tier
    else b.improvements = { tuition: tier }
    const d = dot(role)
    for (let level = 2; level <= 4; level++) {
      expect(trainingSeconds(d, b, 'level', w)).toBe(seconds)
      expect(command(w, 'assign', { actor: d.id, target: b.id })).toBe('')
      d.seated = true
      step(w, seconds * 20 - 1)
      expect(d.level).toBe(level - 1)
      step(w)
      expect(d.level).toBe(level)
    }
  }
})

it('keeps fractional military study progress when paused, saved and resumed at a Worker Training School', () => {
  const { w, dot, building } = settlement()
  const b = building('workerSchool')
  b.improvements = { tuition: 1 }
  const d = dot('military')
  const order = { actor: d.id, target: b.id, course: 'energy' }
  expect(enrollment(w, b, d.id)).toContain('Enroll · 5.25s')
  expect(command(w, 'assign', order)).toBe('')
  d.seated = true
  step(w, 10)
  expect(output(w, d)).toContain('5s left')
  expect(Number.isInteger(d.training?.progress)).toBe(false)
  expect(command(w, 'release', { actor: d.id })).toBe('')
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  const student = copy.entities[d.id]
  expect(student.training).toEqual(d.training)
  expect(command(copy, 'assign', order)).toBe('')
  student.seated = true
  step(copy, 5.25 * 20 - 10 - 1)
  expect(student.training?.course).toBe('energy')
  step(copy)
  expect(student.energyRank).toBe(1)
  copy.entities[b.id].improvements = { tuition: 2 }
  expect(enrollment(copy, copy.entities[b.id], d.id)).toContain('Enroll · 3s')
})

it.each(['workerSchool', 'university', 'faithSchool'])('enables new %s blueprints and honors opt-out', (type) => {
  const { w, f, dot, auto, temple, building } = settlement()
  if (type === 'university') building('hall')
  const d = dot(type === 'workerSchool' ? 'worker' : type === 'university' ? 'scientist' : 'faith')
  dot()
  f.levels = { education: 1, university: 1, revelation: 1 }
  f.consecration = { x: 57, y: 13 }
  expect(command(w, 'build', { ...f.consecration, type })).toBe('')
  const b = live(w, 'p').find((e) => e.type === type)!
  expect(b.autoAssign).toBe(true)
  expect(auto(temple)).toBeTruthy()
  step(w)
  expect(d.post).toBeUndefined()
  expect(auto(b, false)).toBe('')
  b.built = true
  step(w)
  expect(d.post).toBeUndefined()
  expect(auto(b)).toBe('')
  step(w)
  expect(d.post).toBe(b.id)
  expect(auto(b, false)).toBe('')
  step(w)
  expect(d.post).toBe(b.id)
})

it('keeps FIFO bumps per role before construction, without displacing existing students', () => {
  const { w, f, dot, bump, school } = settlement()
  const first = dot('worker', 200)
  const second = dot('worker', 100)
  const priest = dot('faith')
  expect(bump(first)).toBe('')
  bump(priest)
  bump(second)
  bump(first)
  expect(queueInfo(w, first).position).toBe(1)
  expect(queueInfo(w, second).position).toBe(2)
  expect(queueInfo(w, priest).position).toBe(1)
  bump(priest, false)
  const b = school('workerSchool')
  step(w, 5)
  expect(first.post).toBe(b.id)
  expect(first.training?.reason).toMatch(/queue/)
  expect(bump(first)).toBeTruthy()
  expect(second.post).toBeUndefined()
  expect(f.schoolQueue).toEqual([second.id])
  b.improvements = { seats: 1 }
  step(w)
  expect(second.post).toBe(b.id)
  expect(second.seat).not.toBe(first.seat)
  expect(f.schoolQueue).toEqual([])
})

it('removes bumps only on successful admission or conversion, and rejects invalid candidates', () => {
  const { w, f, temple, dot, building, bump } = settlement()
  f.levels.faithEnergy = 1
  const a = dot(), b = dot()
  for (const d of [dot('military'), Object.assign(dot('faith'), { level: 2 })]) {
    expect(bump(d)).toBe('')
    expect(bump(d, false)).toBe('')
    Object.assign(d, { energyRank: 1, sleepRank: 1 })
    expect(bump(d)).toBeTruthy()
  }
  expect(bump(temple)).toBeTruthy()
  bump(a)
  bump(b)
  expect(command(w, 'assign', { actor: a.id, target: temple.id })).toBeTruthy()
  expect(f.schoolQueue).toEqual([a.id, b.id])
  expect(command(w, 'assign', { actor: a.id, target: temple.id, confirm: true })).toBe('')
  expect(command(w, 'assign', { actor: b.id, target: building('workerSchool').id })).toBe('')
  expect(f.schoolQueue).toEqual([])
})

it('prefers blocked research over a nearer idle scientist and keeps the last contributor working', () => {
  const { w, f, dot, building, school } = settlement()
  const hall = building('hall')
  hall.project = 'industrial'
  f.levels = { university: 1, education: 1 }
  const blocked = dot('scientist', -200, hall)
  const idle = dot('scientist', 98)
  const activeHall = building('hall')
  activeHall.project = 'copper'
  const active = dot('scientist', 97, activeHall)
  const b = school('university')
  step(w)
  expect(blocked.post).toBe(b.id)
  expect(blocked.training?.reason).toContain('Industrial Science Hall')
  expect(idle.post).toBeUndefined()
  b.improvements = { seats: 2 }
  step(w)
  expect(idle.post).toBe(b.id)
  expect(active.post).toBe(activeHall.id)
  blocked.seated = true
  blocked.training!.progress = trainingTicks(blocked) - 12
  step(w, 160)
  expect(blocked.level).toBe(2)
  expect(blocked.post).toBe(hall.id)
  expect(f.progress.industrial).toBeGreaterThan(0)
})

it('holds a school seat without studying when the commute to work drains the last energy on admission', () => {
  const { w, dot, building, school, bump } = settlement()
  const scientist = dot('scientist', 0, building('hall'))
  scientist.seated = false
  scientist.energy = 1
  const university = school('university')
  expect(bump(scientist)).toBe('')
  step(w)
  expect(scientist).toMatchObject({ energy: 0, rest: -1, post: university.id, training: { progress: 0 } })
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  const student = copy.entities[scientist.id]
  step(copy, 60 * 20)
  expect(student.status).toBe('Sleeping')
  expect(student.training?.progress).toBe(0)
  step(copy, 3 * 20)
  expect(student.status).toBe('Studying')
  expect(student.training?.progress).toBeGreaterThan(0)
})

it('chooses the scientist who can unlock the main project next without halting junior work', () => {
  const { w, f, dot, building, school } = settlement()
  f.age = 2
  f.gift = 'alchemy'
  f.levels.copper = 1
  const main = building('hall')
  main.project = 'ice'
  const advanced = dot('scientist', -150, main)
  advanced.level = 2
  const junior = dot('scientist', 95, main, 1)
  const other = building('hall')
  other.fallback = 'ice'
  const fallback = dot('scientist', 90, other)
  fallback.level = 2
  const busy = building('hall')
  busy.project = 'ice'
  busy.fallback = 'science'
  const contributor = dot('scientist', 99, busy)
  contributor.level = 2
  const b = school('university')
  step(w)
  expect(advanced.post).toBe(b.id)
  expect(junior.post).toBe(main.id)
  expect(fallback.post).toBe(other.id)
  expect(contributor.post).toBe(busy.id)
  expect(f.progress.science).toBeGreaterThan(0)
})

it('keeps a worshipper praying below 25 mana, then trains for the Rite, unless explicitly bumped', () => {
  const { w, f, dot, temple, school, bump } = settlement()
  const a = dot('faith', 50, temple), b = dot('faith', 80, temple, 1)
  const chapel = school('faithSchool')
  chapel.improvements = { seats: 1 }
  f.charge = 0
  step(w)
  expect(b.post).toBe(chapel.id)
  expect(a.post).toBe(temple.id)
  expect(command(w, 'release', { actor: b.id })).toBe('')
  f.charge = 24
  step(w)
  expect(a.post).toBe(temple.id)
  f.charge = 25
  step(w)
  expect(a.post).toBe(chapel.id)
  expect(a.training?.reason).toMatch(/Rite/)
  f.charge = 0
  expect(command(w, 'assign', { actor: b.id, target: temple.id })).toBe('')
  bump(b)
  step(w)
  expect(b.post).toBe(chapel.id)
})

it('promotes a lone worshipper for the first waiting teaching with a safe mana buffer, then starts it', () => {
  const { w, f, temple, school, dot } = settlement()
  f.age = 2
  f.gift = 'gates'
  f.levels.reservoir = 2
  school('faithSchool')
  const priest = dot('faith', 0, temple)
  priest.level = 2
  expect(command(w, 'queueProject', { target: temple.id, id: 'reservoir', tier: 3 })).toBe('')
  f.charge = 24.9
  step(w)
  expect(priest.post).toBe(temple.id)
  f.charge = 25
  step(w)
  expect(priest.training?.course).toBe('level')
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  step(copy, 30 * 20)
  expect(copy.entities[priest.id]).toMatchObject({ level: 3, post: temple.id, seated: true })
  expect(copy.factions.p.ponder).toBe('reservoir')
  expect(copy.factions.p.progress.reservoir).toBeGreaterThan(0)
})

it('chooses the nearest equally useful worker through active gates and leaves manual jobs alone', () => {
  const { w, f, dot, school } = settlement()
  const near = dot('worker', 80), far = dot('worker', -200), manual = dot('worker', 99)
  manual.task = { kind: 'hold', manual: true }
  f.gates = [{ entrance: { x: -199, y: 0 }, exit: { x: 98, y: 0 }, active: true, enabled: true }]
  const b = school('workerSchool')
  tickProgression(w)
  expect(far.post).toBe(b.id)
  expect(near.post).toBeUndefined()
  expect(manual.task?.kind).toBe('hold')
})

it('weighs Fleetfoot travel only for its remaining duration', () => {
  const { w, dot, school } = settlement()
  const closer = dot('worker', 45), fast = dot('worker', 35), expiring = dot('worker', 40)
  fast.fleetUntil = w.tick + 600
  expiring.fleetUntil = w.tick + 1
  const b = school('workerSchool')
  step(w)
  expect(fast.post).toBe(b.id)
  expect(closer.post).toBeUndefined()
  expect(expiring.post).toBeUndefined()
})

it('trains the best available builder for a blocked site and retains a worker on the job', () => {
  const { w, f, dot, building, school } = settlement()
  f.age = 2
  f.gift = 'scholar'
  const advanced = dot('worker', -250), junior = dot('worker', 100)
  advanced.level = 2
  const plant = building('icePlant')
  plant.built = false
  plant.name = 'Ice Processor'
  const b = school('workerSchool')
  step(w)
  expect(advanced.post).toBe(b.id)
  expect(advanced.training?.reason).toMatch(/Ice Processor/)
  expect(junior.post).toBeUndefined()
})

it('prefers levels, then relevant unlocked trades, preserving paused study until bumped', () => {
  const { w, f, dot, school, bump } = settlement()
  f.levels = { craft: 1, hauling: 1, mining: 1 }
  const miner = dot('worker', 98), junior = dot('worker', 10)
  miner.level = 2
  miner.career = 'prospector'
  miner.task = { kind: 'mine', target: 'ore' }
  dot().task = { kind: 'hold', manual: true }
  const b = school('workerSchool')
  tickProgression(w)
  expect(junior.training?.course).toBe('level')
  b.improvements = { seats: 1 }
  tickProgression(w)
  expect(miner.training?.course).toBe('mining')
  miner.training!.progress = 120
  expect(command(w, 'release', { actor: miner.id })).toBe('')
  step(w, 10)
  expect(miner.post).toBeUndefined()
  bump(miner)
  step(w)
  expect(miner.training).toMatchObject({ course: 'mining', progress: 120 })
  expect(miner.post).toBe(b.id)
})
