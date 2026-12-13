import { expect, it } from 'vitest'
import { spawn, type DotType, type Entity } from '../src/model'
import { command, step } from '../src/sim'
import { manaRate, scienceRate, tickProgression, trainingSeconds, trainingFraction } from '../src/progression'
import { maxEnergy, sleepTicks } from '../src/energy'
import { ready } from '../src/encounters'
import { enrollment, output } from '../src/trainingPanels'
import { worldWithoutConstruction } from './fixtures'

function settlement() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  const base = { owner: 'p', home: f.temple, x: 0, y: 0 }
  const build = (type: string) => spawn(w, { ...base, kind: 'building', type })
  const school = build('workerSchool')
  const dot = (dotType: DotType = 'worker', post?: Entity) =>
    spawn(w, { ...base, dotType, kind: 'dot', ...(post && { post: post.id, seat: 0, seated: true }) })
  const enroll = (d: Entity, course: string) =>
    command(w, 'assign', { actor: d.id, target: school.id, course })
  return { w, f, build, dot, school, enroll }
}

it.each(['temple', 'hall', 'station'])('keeps a convert at the %s for 15 seconds after travel', (type) => {
  const { w, f, build, dot, enroll } = settlement()
  const post = type === 'temple' ? w.entities[f.temple] : build(type)
  if (type === 'hall') post.project = 'copper'
  const d = Object.assign(dot(), { x: -80, energyRank: 1, sleepRank: 1 })
  dot()
  const assign = () => command(w, 'assign', { actor: d.id, target: post.id, confirm: true })
  expect(assign()).toBe('')
  tickProgression(w)
  expect(d.status).toMatch(/Going/)
  for (let i = 0; i < 100 && d.status !== 'Training'; i++) tickProgression(w)
  expect(output(w, d)).toBe('Training · 15s left')
  const seat = { x: d.x, y: d.y }
  expect(command(w, 'release', { actor: d.id })).toBeTruthy()
  expect(command(w, 'schoolQueue', { actor: d.id, enabled: true })).toBeTruthy()
  expect(enroll(d, 'energy')).toBeTruthy()
  for (let i = 0; i < 299; i++) tickProgression(w)
  expect(d).toMatchObject({ ...seat, seated: false, conversion: 1, energyRank: 1, sleepRank: 1 })
  expect(ready(w, d)).toBeFalsy()
  expect(manaRate(w) + scienceRate(w)).toBe(0)
  tickProgression(w)
  expect(d.seated).toBe(true)
  expect(d.conversion).toBeUndefined()
  if (type === 'station') expect(ready(w, d)).toBe(true)
  else expect(manaRate(w) + scienceRate(w)).toBeGreaterThan(0)
  expect(command(w, 'release', { actor: d.id })).toBe('')
  expect(assign()).toBe('')
  tickProgression(w)
  expect(d.seated).toBe(true)
})

it('teaches two independent tracks, gates both advanced courses and requires both before choosing advanced rest', () => {
  const { w, f, dot, enroll, school } = settlement()
  const d = Object.assign(dot(), { energy: 5900, task: { kind: 'hold', manual: true } })
  const complete = (course: string) => {
    expect(enroll(d, course)).toBe('')
    expect(trainingSeconds(d, school, course, w)).toBe(7.5)
    d.seated = true
    step(w, 7.5 * 20 - 1)
    expect(d.training?.course).toBe(course)
    step(w)
    expect(d.training).toBeUndefined()
    expect(d.task?.kind).toBe('hold')
  }
  expect(enrollment(w, school, d.id)).toContain('Energy reserves I · 450s of activity')
  complete('sleep')
  expect(sleepTicks(d)).toBe(45 * 20)
  expect(enroll(d, 'sleep')).toMatch(/Age II/)
  complete('energy')
  expect(d.energy).toBe(450 * 20 - 100)
  expect(enroll(d, 'energy')).toMatch(/Age II/)
  f.age = 2
  f.gift = 'gates'
  complete('energy')
  expect(maxEnergy(d)).toBe(600 * 20)
  expect(enroll(d, 'infinite')).toMatch(/Efficient sleep II/)
  complete('sleep')
  expect(sleepTicks(d)).toBe(30 * 20)
  expect(enroll(d,'infinite')).toMatch(/path/)
  expect(command(w, 'career', {actor:d.id,path:'restoration',confirm:true})).toBe('')
  expect(sleepTicks(d)).toBe(15 * 20)
  expect(command(w, 'career', {actor:d.id,path:'endurance',confirm:true})).toMatch(/chosen/)
  for (const course of ['energy', 'sleep', 'infinite']) expect(enroll(d, course)).toBeTruthy()
})

it.each(['faith', 'scientist', 'military'] as const)('teaches %s dots without granting role work during class', (role) => {
  const { w, f, build, dot, school, enroll } = settlement()
  const post = role === 'faith' ? w.entities[f.temple] : build(role === 'scientist' ? 'hall' : 'station')
  const d = dot(role, post)
  const academy = role === 'faith' ? build('faithSchool') : school
  const studySleep = () => command(w, 'assign', { actor: d.id, target: academy.id, course: 'sleep' })
  if (role === 'faith') {
    expect(enroll(d, 'sleep')).toMatch(/Faith School/)
    expect(studySleep()).toMatch(/Ponder/)
    f.levels.faithSleep = 1
  }
  if (role === 'scientist') d.override = 'copper'
  expect(enrollment(w, academy, d.id)).toContain('Efficient sleep I')
  expect(enroll(d, 'level')).toBeTruthy()
  expect(studySleep()).toBe('')
  d.seated = true
  tickProgression(w)
  expect(manaRate(w) + scienceRate(w)).toBe(0)
  expect(ready(w, d)).toBeFalsy()
  expect(command(w, 'release', { actor: d.id })).toBe('')
  expect(studySleep()).toBe('')
  expect(trainingFraction(d)).toBeCloseTo(1 / 150, 8)
  d.seated = true
  step(w, 7.5 * 20 - 2)
  expect(d.training?.course).toBe('sleep')
  tickProgression(w)
  expect(d).toMatchObject({ post: post.id, seat: 0, sleepRank: 1 })
  if (role === 'scientist') expect(d.override).toBe('copper')
})

it('fills spare seats with lower tiers first, keeping the last contributor at each post', () => {
  const { w, f, build, dot, school } = settlement()
  f.age = 2
  f.gift = 'alchemy'
  school.autoAssign = true
  const hall = build('hall')
  hall.project = 'copper'
  const working = [dot(), dot('scientist', hall), dot('military', build('station')), dot('faith', w.entities[f.temple])]
  const advanced = Object.assign(dot('military'), { energyRank: 1, sleepRank: 1 })
  const junior = Object.assign(dot('military'), { x: 300, energyRank: 1 })
  tickProgression(w)
  expect(junior.training?.course).toBe('sleep')
  school.improvements = { seats: 2 }
  tickProgression(w)
  expect(advanced.training?.course).toBe('energy')
  for (const d of working) expect(d.training).toBeUndefined()
})

it('prioritizes regular lessons and preserves the queue while a dot rests', () => {
  const { w, f, build, dot, school } = settlement()
  school.autoAssign = true
  const university = build('university')
  university.autoAssign = true
  const scientist = dot('scientist')
  const sleeper = dot('military')
  expect(command(w, 'schoolQueue', { actor: sleeper.id, enabled: true })).toBe('')
  Object.assign(sleeper, { rest: 2, energy: 0 })
  step(w, 2)
  expect(scientist.post).toBe(university.id)
  expect(f.schoolQueue).toEqual([sleeper.id])
  step(w)
  expect(sleeper.post).toBe(school.id)
  expect(sleeper.training?.course).toBe('energy')
  expect(f.schoolQueue).toEqual([])
})
