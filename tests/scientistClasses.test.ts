import { expect, it } from 'vitest'
import { science } from '../src/curriculum'
import { courseIssue, trainingSeconds } from '../src/education'
import { spawn } from '../src/model'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { scientistCourses, scientistNames } from '../src/university'
import { worldWithoutConstruction } from './fixtures'

function campus() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  f.levels = { copper: 1, university: 1 }
  const base = { owner: 'p', home: f.temple, x: 0, y: 0 }
  const build = (type: string) => spawn(w, { ...base, kind: 'building', type })
  const hall = build('hall')
  const school = build('university')
  const seat = (seat = 0, level = 2) => spawn(w, {
    ...base, kind: 'dot', dotType: 'scientist', post: hall.id, seat, level, seated: true,
  })
  const unlock = () => {
    for (const course of scientistCourses) f.levels[course] = 1
  }
  return { w, f, base, build, hall, school, seat, unlock }
}

it('teaches all four researched classes once per scientist starting at level I', () => {
  const { w, f, base, build, school, seat } = campus()
  const d = seat(0, 1), peer = seat(1, 1)
  const worker = spawn(w, { ...base, kind: 'dot', dotType: 'worker' })
  const other = build('workerSchool')
  for (const course of scientistCourses) {
    const order = { actor: d.id, target: school.id, course }
    expect(command(w, 'assign', order)).toContain('Research ' + scientistNames[course])
    f.levels[course] = 1
    expect(command(w, 'assign', { ...order, target: other.id })).toBeTruthy()
    expect(command(w, 'assign', { ...order, actor: worker.id, target: other.id })).toContain('scientists')
    expect(command(w, 'assign', order)).toBe('')
    d.seated = true
    step(w, 149)
    expect(d.scientistCourses ?? []).not.toContain(course)
    step(w)
    expect(courseIssue(f, d, course)).toBe('Course completed')
    expect(courseIssue(f, peer, course)).toBe('')
  }
  expect(d.scientistCourses).toEqual(scientistCourses)
  expect(d.level).toBe(1)
  expect(d.growth?.recent.class).toBe(4)
  expect(decodeSnapshot(encodeSnapshot(w)).world.entities[d.id].scientistCourses).toEqual(scientistCourses)
})

it('keeps fractional study, personal research and return seat through pause, bump and school loss', () => {
  const { w, f, build, hall, school, seat, unlock } = campus()
  unlock()
  const d = seat()
  d.override = 'science'
  f.levels.universityTuition = 1
  school.improvements = { tuition: 1 }
  expect(trainingSeconds(d, school, 'labNotes', w)).toBe(5.25)
  expect(command(w, 'assign', { actor: d.id, target: school.id, course: 'labNotes' })).toBe('')
  d.seated = true
  step(w, 10)
  const progress = d.training!.progress
  expect(Number.isInteger(progress)).toBe(false)
  expect(command(w, 'release', { actor: d.id })).toBe('')
  school.autoAssign = true
  step(w)
  expect(d.post).toBeUndefined()
  expect(command(w, 'schoolQueue', { actor: d.id, enabled: true })).toBe('')
  step(w)
  expect(d.post).toBe(school.id)
  const second = build('university')
  second.improvements = { tuition: 1 }
  expect(command(w, 'deleteBuilding', { target: school.id, confirm: true })).toBe('')
  const copy = decodeSnapshot(encodeSnapshot(w)).world
  const student = copy.entities[d.id]
  expect(student.post).toBe(second.id)
  expect(student.training).toMatchObject({ course: 'labNotes', progress, override: 'science' })
  student.seated = true
  step(copy, 95)
  expect(student).toMatchObject({ post: hall.id, seat: 0, override: 'science', scientistCourses: ['labNotes'] })
})

it('prioritizes a promotion that would unblock the hall over all electives', () => {
  const { w, f, hall, school, seat, unlock } = campus()
  unlock()
  f.levels.education = 1
  hall.project = 'industrial'
  const a = seat(0, 1)
  school.autoAssign = true
  step(w)
  expect(a.training).toMatchObject({ course: 'level', reason: expect.stringContaining('Industrial Science Hall') })
  a.seated = true
  step(w, 330)
  expect(a.level).toBe(2)
  expect(a.post).toBe(hall.id)
  expect(f.progress.industrial).toBeGreaterThan(0)
})

it('prefers a relevant class over an optional promotion without interrupting an individual order', () => {
  const { w, f, hall, school, seat, unlock } = campus()
  unlock()
  hall.project = 'science'
  school.autoAssign = true
  school.improvements = { seats: 1 }
  const a = seat(), b = seat(1, 1)
  a.override = 'science'
  step(w)
  expect(a.post).toBe(hall.id)
  expect(b.training?.course).toBe('peerReview')
  expect(f.progress.science).toBeGreaterThan(0)
})

it.each([
  ['together', 'peerReview'],
  ['split', 'crossDiscipline'],
] as const)('matches the %s team mode between projects before offering Lab Notes', (mode, course) => {
  const { w, hall, school, seat, unlock } = campus()
  unlock()
  hall.teamMode = mode
  school.autoAssign = true
  const a = seat(), b = seat(1)
  b.scientistCourses = [course]
  step(w)
  expect(a.training?.course).toBe(course)
  expect(b.post).toBe(hall.id)
})

it('protects the last temporary contributor and teaches Independent Study before the next automatic project', () => {
  const { w, f, hall, school, seat, unlock } = campus()
  unlock()
  const d = seat()
  school.autoAssign = true
  hall.project = 'ice'
  hall.temporaryProject = 'science'
  f.progress.science = science.science.costs[0] - 0.05
  step(w)
  expect(f.levels.science).toBe(1)
  expect(d.post).toBe(hall.id)
  step(w)
  expect(d.training?.course).toBe('independentStudy')
})

it('honors a ready queued order, then teaches Lab Notes before unmatched classes', () => {
  const { w, f, hall, school, seat, unlock } = campus()
  unlock()
  const d = seat()
  d.scientistCourses = ['independentStudy']
  school.autoAssign = true
  expect(command(w, 'queueProject', { target: hall.id, id: 'science', tier: 1 })).toBe('')
  step(w)
  expect(d.post).toBe(hall.id)
  expect(f.progress.science).toBeGreaterThan(0)
  f.progress.science = science.science.costs[0] - 0.05
  step(w, 2)
  expect(d.training?.course).toBe('labNotes')
})

it('prepares a scientist for the next queued project before teaching optional classes', () => {
  const { w, f, hall, school, seat, unlock } = campus()
  unlock()
  f.age = 2
  f.gift = 'alchemy'
  const d = seat()
  school.autoAssign = true
  expect(command(w, 'queueProject', { target: hall.id, id: 'ice', tier: 1, actor: d.id })).toBe('')
  step(w)
  expect(d.training).toMatchObject({ course: 'level', reason: expect.stringContaining('Ice extraction') })
  expect(d.projectQueue).toEqual([{ id: 'ice', tier: 1 }])
})
