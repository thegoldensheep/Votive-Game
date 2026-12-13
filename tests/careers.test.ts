import { enrollment } from '../src/trainingPanels'
import { planLabel, previewUpgrades } from '../src/upgradePreview'
import { expect, it } from 'vitest'
import { type Encounter, type Entity, type DotType, live, spawn } from '../src/model'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { careerPanel, careers, recordConstruction, tickCareers, workerRate } from '../src/careers'
import { energyFraction, maxEnergy, sleepTicks, tickEnergy, useEnergy } from '../src/energy'
import { manaRate, ponderRate, scienceRate } from '../src/progression'
import { prayerDiscounts } from '../src/faith'
import { walkingSeconds } from '../src/gates'
import { tickEconomy } from '../src/economy'
import { enemyAttack, fieldCast, soldierAttack } from '../src/battle'
import { worldWithoutConstruction } from './fixtures'

function scenario() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.age = 2
  f.gift = 'gates'
  f.autoSpawn = false
  const common = { owner: 'p', x: 0, y: 0, home: f.temple }
  const build = (type: string) => spawn(w, { ...common, kind: 'building', type })
  const dot = (dotType: DotType = 'worker', level = 3) =>
    spawn(w, { ...common, kind: 'dot', dotType, level, name: 'Hesper' })
  const pick = (d: Entity, path: string, confirm = true) => command(w, 'career', { actor: d.id, path, confirm })
  return { w, f, build, dot, pick }
}

it.each(Object.entries(careers))('validates, records and restores a unique %s specialty', (id, path) => {
  const { w, dot, pick } = scenario()
  const d = dot(path.role, path.role === 'worker' ? 1 : 2)
  expect(pick(d, id)).toMatch(/level/)
  d.level++
  expect(careerPanel(w, d)).toContain('Choose ' + path.name)
  expect(pick(d, 'constructor')).toBeTruthy()
  expect(pick(d, id, false)).toMatch(/Confirm/)
  expect(d.career).toBeUndefined()
  expect(pick(d, id)).toBe('')
  expect(d.history.at(-1)).toMatch(path.name)
  expect(careerPanel(w, d)).not.toContain('Choose ' + path.name)
  const other = Object.entries(careers).find(([key, c]) => key !== id && c.role === path.role)![0]
  expect(pick(d, other)).toMatch(/permanent/)
  expect(decodeSnapshot(encodeSnapshot(w)).world.entities[d.id].career).toBe(id)
  d.career = path.role === 'scientist' ? 'artisan' : 'theorist'
  expect(() => encodeSnapshot(w)).toThrow(/career/)
})

it('requires a continuous job for the artisan, and nets the installation, mining and hauling tradeoffs', () => {
  const { w, dot, pick, build } = scenario()
  const site = build('house')
  const artisan = dot(),
    engineer = dot(),
    prospector = dot(),
    porter = dot()
  for (const d of [artisan, engineer, porter]) d.task = { kind: 'assist', target: site.id }
  expect(pick(artisan, 'artisan')).toBe('')
  expect(pick(engineer, 'engineer')).toBe('')
  expect(pick(porter, 'porter')).toBe('')
  expect(pick(prospector, 'prospector')).toBe('')
  const ore = live(w).find((e) => e.type === 'O')!
  ore.surveyed = true
  prospector.task = { kind: 'mine', target: ore.id }
  expect(workerRate(w, prospector, 'mining')).toBe(1)
  ore.stock = Math.floor(ore.cap / 2)
  expect(workerRate(w, prospector, 'mining')).toBe(1.75)
  expect(workerRate(w, porter, 'craft')).toBe(0.75)
  expect(workerRate(w, engineer, 'craft')).toBe(1)
  site.upgrading = true
  expect(workerRate(w, engineer, 'craft')).toBe(1.75)
  for (w.tick = 0; w.tick < 100; w.tick++) recordConstruction(w, artisan, site)
  expect(workerRate(w, artisan, 'craft')).toBe(1)
  recordConstruction(w, artisan, site)
  expect(workerRate(w, artisan, 'craft')).toBe(1.5)
  w.tick += 2
  recordConstruction(w, artisan, site)
  expect(workerRate(w, artisan, 'craft')).toBe(1)
  const advisor = dot('scientist')
  expect(pick(advisor, 'inventor')).toBe('')
  Object.assign(site, { upgrade: 'houses', materials: { Fe: 3, Cu: 2 } })
  tickEconomy(w)
  expect(workerRate(w, artisan, 'craft')).toBe(1.5)
  expect(command(w, 'deleteBuilding', { target: site.id, confirm: true })).toBe('')
  expect(artisan.craftStreak).toBeUndefined()
  expect(() => encodeSnapshot(w)).not.toThrow()
})

it('sends Engineers to productive jobs, honors pins across reloads and waits without draining energy', () => {
  const { w, f, build, dot, pick } = scenario()
  f.levels.houses = 1
  command(w, 'hold')
  const site = (x: number, name: string) => Object.assign(build('house'), {
    x, name, upgrade: 'houses', upgrading: true, materials: {}, work: 0,
  })
  const near = site(0, 'Near'), far = site(80, 'Far')
  const builder = dot()
  builder.x = far.x
  far.materials = { Fe: 3, Cu: 2 }
  expect(command(w, 'assist', { actor: builder.id, target: far.id })).toBe('')
  const expert = dot('scientist')
  expect(pick(expert, 'inventor')).toBe('')
  step(w, 25)
  expect(expert.status).toBe('Advising Far')
  expect(far.work).toBeGreaterThan(25 / 20)
  expect(near.work).toBe(0)
  expect(careerPanel(w, expert)).toContain('Pin · Near')
  const pin = { actor: expert.id, target: near.id }
  expect(command(w, 'pinAdvice', pin)).toBe('')
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  const adviser = copy.entities[expert.id]
  expect(adviser.advicePin).toBe(near.id)
  step(copy, 100)
  expect(adviser.energy).toBe(expert.energy)
  expect(adviser.status).toContain('Waiting')
  const next = copy.entities[near.id]
  next.materials = { Fe: 3, Cu: 2 }
  const worker = spawn(copy, { kind: 'dot', x: 0, y: 0, owner: 'p', home: f.temple, level: 2 })
  expect(command(copy, 'assist', { actor: worker.id, target: near.id })).toBe('')
  step(copy, 30)
  expect(adviser.status).toBe('Advising Near')
  expect(adviser.energy).toBe(expert.energy! - 30)
  next.work = 59.99
  step(copy)
  expect(adviser.advicePin).toBeUndefined()
  expect(command(copy, 'pinAdvice', pin)).toBeTruthy()
  // The same delivery should attract an unpinned adviser when more work remains here.
  expect(command(w, 'pinAdvice', { ...pin, target: '' })).toBe('')
  near.materials = { Fe: 3, Cu: 2 }
  far.work = 54
  expect(command(w, 'assist', { actor: dot().id, target: near.id })).toBe('')
  step(w, 25)
  expect(expert.status).toBe('Advising Near')
  expect(command(w, 'pinAdvice', pin)).toBe('')
  expect(command(w, 'deleteBuilding', { target: near.id, confirm: true })).toBe('')
  expect(expert.advicePin).toBeUndefined()
  expert.advicePin = near.id
  expect(() => encodeSnapshot(w)).toThrow(/career/)
})

it('does not stack prayer specialties and applies the strongest spell discount', () => {
  const { w, f, dot, pick } = scenario()
  f.ponder = 'revelation'
  const priest = Object.assign(dot('faith'), { post: f.temple, seat: 0, seated: true })
  expect(pick(priest, 'devotion')).toBe('')
  expect(manaRate(w)).toBe(3)
  expect(ponderRate(w)).toBe(1)
  const sage = Object.assign(dot('faith'), { post: f.temple, seat: 1, seated: true, faithRanks: { intercession: 1 } })
  expect(pick(sage, 'revelation')).toBe('')
  expect(manaRate(w)).toBe(4)
  expect(ponderRate(w)).toBe(4)
  expect(prayerDiscounts(w)).toEqual({ mana: 20, cooldown: 10 })
  const pilgrim = Object.assign(dot('faith'), {
    post: f.temple,
    seat: 2,
    seated: true,
    faithRanks: { devotion: 2, rhythm: 2 },
  })
  expect(pick(pilgrim, 'pilgrimage')).toBe('')
  expect(manaRate(w)).toBe(6)
  expect(prayerDiscounts(w)).toEqual({ mana: 20, cooldown: 10 })
  pilgrim.fieldSpells = ['ray']
  pilgrim.pouch = { Lime: 3 }
  const ruin = live(w).find((e) => e.type === 'ruin')!
  const wounded = Object.assign(dot('military'), { hp: 40 })
  fieldCast(w, { ruin: ruin.id, units: [wounded.id] }, ruin, pilgrim, [wounded])
  expect(wounded.hp).toBe(76)
  expect(pilgrim.fieldCooldowns?.ray).toBe(120)
})

it('scholar covers one absent specialist with a real idle peer and uses that peer’s energy', () => {
  const { w, f, build, dot, pick } = scenario()
  f.gift = 'scholar'
  const hall = build('hall')
  hall.project = 'copper'
  const first = Object.assign(dot('scientist'), { post: hall.id, seat: 0, energy: 0, rest: 2 })
  Object.assign(dot('scientist'), { post: hall.id, seat: 1, energy: 0, rest: 20 })
  const peer = dot('scientist')
  expect(pick(peer, 'theorist')).toBe('')
  dot('scientist')
  expect(scienceRate(w)).toBe(2)
  step(w)
  expect(f.progress.copper).toBe(0.1)
  expect(peer.energy).toBe(maxEnergy(peer) - 1)
  expect(peer.post).toBeUndefined()
  expect(first.post).toBe(hall.id)
  delete first.rest
  first.energy = maxEnergy(first)
  first.seated = true
  expect(scienceRate(w)).toBe(3)
  f.gift = 'gates'
  expect(scienceRate(w)).toBe(1)
  expect(pick(first, 'analyst')).toBe('')
  hall.project = 'science'
  f.levels.science = 1
  expect(scienceRate(w)).toBe(2.25)
})

it('hands a job to the nominated shift without touching direct orders or cargo', () => {
  const { w, dot, pick } = scenario()
  const shift = Object.assign(dot(), { energyRank: 2, sleepRank: 2 })
  const first = dot(),
    second = dot()
  expect(pick(shift, 'shift')).toBe('')
  expect(command(w, 'shiftMate', { actor: shift.id, target: second.id })).toBe('')
  const ore = live(w).find((e) => e.type === 'O')!
  ore.surveyed = true
  shift.task = { kind: 'mine', target: ore.id, progress: 0.75 }
  shift.rest = -1
  shift.energy = 0
  second.task = { kind: 'hold', manual: true }
  tickCareers(w)
  expect(first.task).toBeUndefined()
  expect(shift.task?.progress).toBe(0.75)
  delete second.task
  shift.inv = { O: 1 }
  tickCareers(w)
  expect(second.task).toBeUndefined()
  shift.inv = {}
  tickCareers(w)
  expect(second.task?.progress).toBe(0.75)
  expect(shift.task).toBeUndefined()
  expect(() => encodeSnapshot(w)).not.toThrow()
})

it('retains spent energy, halves sleep at a Retreat and uses the nearer Waystation', () => {
  const { w, dot, build, pick } = scenario()
  const stop = build('storehouse')
  stop.fit = 'waystation'
  stop.x = 300
  const house = build('house')
  house.fit = 'retreat'
  const d = Object.assign(dot(), { home: house.id, x: 300, energyRank: 2, sleepRank: 2, energy: 100 })
  expect(pick(d, 'endurance')).toBe('')
  expect(d.energy).toBe(6100)
  expect(energyFraction(d)).toBeCloseTo(6100 / 18000)
  expect(sleepTicks(d, w)).toBe(300)
  d.energy = 1
  useEnergy(d)
  tickEnergy(w, () => {})
  expect(d.rest).toBe(-1)
  tickEnergy(w, () => {})
  expect(d.rest).toBe(300)
  expect(d.x).toBe(300)
  expect(d.home).toBe(house.id)
})

it('applies expedition effects only under the selected conditions', () => {
  const { w, dot, pick } = scenario()
  const ruin = live(w).find((e) => e.type === 'ruin')!
  ruin.hp = 300
  const lead = dot('military'),
    guard = dot('military'),
    scout = dot('military')
  const back = Object.assign(dot('military'), { hp: 50 })
  const healer = dot('faith')
  for (const [i, d] of [lead, guard, scout, back].entries())
    expect(pick(d, ['vanguard', 'sentinel', 'ranger', 'templar'][i])).toBe('')
  const battle: Encounter = { ruin: ruin.id, units: [lead.id, guard.id], engagedAt: 0 }
  expect(walkingSeconds(w, scout, ruin)).toBeCloseTo(walkingSeconds(w, lead, ruin) / 1.25)
  for (let i = 0; i < 20; i++) soldierAttack(w, battle, ruin, lead)
  expect(ruin.hp).toBe(293.25)
  w.tick = 160
  for (let i = 0; i < 20; i++) soldierAttack(w, battle, ruin, lead)
  expect(ruin.hp).toBe(288.75)
  enemyAttack(w, battle, ruin, [lead, guard, back], [healer])
  expect(lead.hp).toBeCloseTo(120 - 6 * 0.75 * 0.85)
  expect(back.hp).toBe(52)
})

it('preserves an unfinished legacy energy course and earned conflicting trades', () => {
  const { w, f, build, dot } = scenario()
  w.revision = 5
  delete f.work
  Object.assign(f.levels, { craft: 1, mining: 1, hauling: 1 })
  const student = Object.assign(dot(), {
    energyRank: 2,
    sleepRank: 2,
    post: build('workerSchool').id,
    seat: 0,
    seated: true,
    courses: ['craft', 'mining', 'hauling'],
    training: { course: 'infinite', progress: 115199 },
  })
  const world = decodeSnapshot(encodeSnapshot(w)).world
  const d = world.entities[student.id]
  const academy = world.entities[d.post!]
  expect(command(world, 'release', { actor: d.id })).toBe('')
  const html = enrollment(world, academy, d.id)
  expect(html).toContain('Resume')
  expect(html).toContain('Infinite energy')
  expect(command(world, 'assign', { actor: d.id, target: academy.id, course: 'infinite' })).toBe('')
  d.seated = true
  step(world)
  expect(d.courses).toEqual(['craft', 'mining', 'hauling'])
  expect(d.infinite).toBe(true)
  expect(command(world, 'career', { actor: d.id, path: 'restoration', confirm: true })).toMatch(/chosen/)
})

it('hands an exhausted patrol post to an idle soldier and preserves the unit order', () => {
  const { w, f, build, dot, pick } = scenario()
  Object.assign(f.levels, { military: 1, station: 1, patrol: 1 })
  const station = build('station')
  const lead = Object.assign(dot('military'), {
    energyRank: 2,
    sleepRank: 2,
    energy: 1,
    post: station.id,
    seat: 0,
    seated: true,
  })
  const reserve = dot('military')
  expect(pick(lead, 'shift')).toBe('')
  expect(command(w, 'patrol', { actor: station.id, x: 140, y: 90 })).toBe('')
  step(w, 2)
  expect(lead.post).toBeUndefined()
  expect(lead.rest).toBeDefined()
  expect(reserve.post).toBe(station.id)
  expect(station.unitOrder?.kind).toBe('patrol')
  expect(() => encodeSnapshot(w)).not.toThrow()
})

it('shows pending choices while paused and prevents replacing a locked path on resume', () => {
  const { w, dot } = scenario()
  const actor = dot('worker', 2)
  const choice = (path: string) => ({ type: 'career', p: { actor: actor.id, path, confirm: true } })
  const plans = [choice('prospector'), choice('porter')]
  const preview = previewUpgrades(w, plans)
  expect(actor.career).toBeUndefined()
  expect(preview.entities[actor.id].career).toBe('prospector')
  expect(planLabel(w, plans[0])).toBe('Prospector · Hesper')
  expect(command(w, plans[0].type, plans[0].p)).toBe('')
  expect(command(w, plans[1].type, plans[1].p)).toMatch(/permanent/)
})

it('clears worker trade and shift partner on conversion and keeps earned rest training', () => {
  const { w, f, dot, pick } = scenario()
  const worker = Object.assign(dot(), { energyRank: 2, sleepRank: 2 })
  const peer = Object.assign(dot(), { energyRank: 2, sleepRank: 2 })
  expect(pick(peer, 'shift')).toBe('')
  expect(pick(worker, 'artisan')).toBe('')
  expect(pick(worker, 'endurance')).toBe('')
  expect(command(w, 'shiftMate', { actor: peer.id, target: worker.id })).toBe('')
  expect(command(w, 'assign', { actor: worker.id, target: f.temple, confirm: true })).toBe('')
  expect(worker.career).toBeUndefined()
  expect(peer.shiftMate).toBeUndefined()
  expect(worker.restPath).toBe('endurance')
  expect(decodeSnapshot(encodeSnapshot(w)).world.entities[worker.id].restPath).toBe('endurance')
})
