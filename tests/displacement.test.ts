import { expect, it } from 'vitest'
import { buildings } from '../src/data'
import { inspect, inspectorPanel } from '../src/inspectors'
import { live, spawn, type Entity } from '../src/model'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  f.autoSpawn = false
  command(w, 'hold')
  const home = w.entities[f.temple]
  const base = { x: 100, y: 50, home: home.id, owner: f.id }
  const build = (type: string, extra: Partial<Entity> = {}) => spawn(w, {
    ...base, kind: 'building', type, name: buildings[type].name, ...extra,
  })
  const dot = (extra: Partial<Entity> = {}) => spawn(w, { ...base, kind: 'dot', ...extra })
  const remove = (b: Entity) => command(w, 'deleteBuilding', { target: b.id, confirm: true })
  const save = () => decodeSnapshot(encodeSnapshot(w)).world
  return { w, f, home, build, dot, remove, save }
}

it('protects the Temple, confirms deletion and cancels unfinished sites without leaving dangling orders', () => {
  const { w, f, home, build, dot, remove, save } = setup()
  const god = w.entities[f.god]
  const site = build('house', { built: false, inv: { Fe: 2 } })
  expect(inspect(w, home, god)).not.toContain('Delete Building')
  expect(inspect(w, site, god)).toMatch(/class="danger"[^>]*>Delete Building<\/button>$/)
  expect(inspectorPanel(w, 'demolish', site.id)).toContain('Confirm deletion')
  expect(remove(home)).toMatch(/Temple/)
  expect(remove(god)).toBeTruthy()
  expect(command(w, 'deleteBuilding', { target: site.id })).toMatch(/Confirm/)
  expect(command(w, 'assist', { target: site.id })).toBe('')
  const worker = dot({ inv: { Fe: 1 }, task: { kind: 'assist', target: site.id } })
  const student = dot({ training: { course: 'level', progress: 45, task: { kind: 'assist', target: site.id } } })
  expect(remove(site)).toBe('')
  expect(remove(site)).toBeTruthy()
  expect(live(w)).not.toContain(site)
  expect(home.inv).toEqual({ Fe: 2 })
  expect(worker.inv).toEqual({ Fe: 1 })
  expect(worker.task).toBeUndefined()
  expect(god.task).toBeUndefined()
  expect(student.training?.task).toBeUndefined()
  expect(f.focus).toEqual([])
  save()
})

it('moves stock and unused deliveries atomically, using dedicated capacity before flexible storage', () => {
  const { home, build, remove, save } = setup()
  const source = build('storehouse', {
    inv: { Fe: 4, Cu: 3 }, upgrading: true, upgrade: 'storage', materials: { Fe: 2, Cu: 1 },
  })
  const dedicated = build('storehouse', { dedicated: 'Fe' })
  home.inv = { O: 37 }
  expect(remove(source)).toMatch(/storage/)
  expect(home.inv).toEqual({ O: 37 })
  expect(dedicated.inv).toEqual({})
  home.inv.O = 36
  expect(remove(source)).toBe('')
  expect(home.inv).toEqual({ O: 36, Cu: 4 })
  expect(dedicated.inv).toEqual({ Fe: 6 })
  save()
})

it('reuses the first vacant store number after removing a dedicated storehouse', () => {
  const { w, build, remove } = setup()
  const old = build('storehouse', { name: 'Iron Ore Storehouse 01', dedicated: 'O' })
  build('storehouse', { name: 'Storehouse 02' })
  expect(remove(old)).toBe('')
  expect(command(w, 'build', { type: 'storehouse', x: -75, y: 15 })).toBe('')
  expect(live(w).filter((e) => e.type === 'storehouse').map((e) => e.name))
    .toEqual(['Storehouse 02', 'Storehouse 01'])
})

it('distinguishes a permanent open Temple bed from temporary shelter', () => {
  const { w, f, home, build, dot, remove, save } = setup()
  for (let i = 0; i < 5; i++) dot()
  const old = build('house')
  const first = dot({ home: old.id, name: 'Bed' })
  const last = dot({ home: old.id, name: 'Shelter' })
  expect(remove(old)).toBe('')
  expect([first.home, last.home]).toEqual([home.id, home.id])
  expect(f.displaced?.homes).toEqual([last.id])
  expect(inspect(w, home, home)).toContain('Temporary shelter')
  expect(inspect(w, first, home)).not.toContain('Priority for a bed')
  expect(inspect(w, last, home)).toContain('Priority for a bed')
  save()
})

it('uses open beds, shelters overflow through sleep and saves, and rehouses before auto-spawn', () => {
  const { w, f, home, build, dot, remove, save } = setup()
  for (let i = 0; i < 6; i++) dot()
  const old = build('house')
  const other = build('house')
  for (let i = 0; i < 5; i++) dot({ home: other.id })
  const first = dot({ home: old.id })
  const sleeping = dot({ home: old.id, rest: 7, energy: 0 })
  const last = dot({ home: old.id })
  expect(remove(old)).toBe('')
  expect(first.home).toBe(other.id)
  expect(f.displaced?.homes).toEqual([sleeping.id, last.id])
  expect(sleeping.home).toBe(home.id)
  const copy = save()
  step(copy, 7)
  expect(copy.entities[sleeping.id].rest).toBeUndefined()
  expect(command(w, 'birth')).toMatch(/beds/)
  home.inv = { Fe: 5 }
  f.autoSpawn = true
  const next = build('house')
  step(w)
  expect(f.displaced).toBeUndefined()
  expect(sleeping.home).toBe(next.id)
  expect(last.home).toBe(next.id)
  expect(live(w).filter((e) => e.kind === 'dot' && e.home === next.id)).toHaveLength(3)
  save()
})

it('prefers matching halls, keeps compatible assignments and clears incompatible ones without losing shared progress', () => {
  const { f, build, dot, remove, save } = setup()
  const old = build('hall', { branch: 'industrial' })
  const basic = build('hall')
  const same = build('hall', { branch: 'industrial' })
  dot({ dotType: 'scientist', post: same.id, seat: 0 })
  const first = dot({ dotType: 'scientist', post: old.id, seat: 0, override: 'storage', level: 2 })
  const other = dot({ dotType: 'scientist', post: old.id, seat: 1, override: 'storage' })
  f.progress.storage = 0
  expect(remove(old)).toBe('')
  expect(first).toMatchObject({ post: same.id, seat: 1, override: 'storage', level: 2 })
  expect(other.post).toBe(basic.id)
  expect(other.override).toBeUndefined()
  expect(f.progress).toEqual({ storage: 0 })
  save()
})

it('persists waiting scientists FIFO, preserving unfinished conversion until a replacement seat opens', () => {
  const { w, f, build, dot, remove, save } = setup()
  const old = build('hall')
  const other = build('hall')
  const a = dot({ dotType: 'scientist', post: old.id, seat: 0, conversion: 53 })
  const b = dot({ dotType: 'scientist', post: old.id, seat: 1, override: 'copper' })
  const existing = [0, 1].map((seat) => dot({ dotType: 'scientist', post: other.id, seat }))
  expect(remove(old)).toBe('')
  expect(f.displaced?.jobs.map((j) => j.dot)).toEqual([a.id, b.id])
  step(w, 4)
  expect(a.conversion).toBe(53)
  const copy = save()
  for (const [i, d] of existing.entries()) {
    expect(command(copy, 'release', { actor: d.id })).toBe('')
    expect(copy.entities[[a, b][i].id].seat).toBe(i)
  }
  expect(copy.entities[b.id].override).toBe('copper')
  expect(copy.factions.p.displaced).toBeUndefined()
  encodeSnapshot(copy)
})

it('resumes the same course at a manual school and claims the next vacancy ahead of bumped students', () => {
  const { w, f, build, dot, remove, save } = setup()
  const old = build('workerSchool')
  const other = build('workerSchool', { autoAssign: false })
  const d = dot({ dotType: 'scientist', post: old.id, seat: 0, training: { course: 'energy', progress: 625 } })
  expect(remove(old)).toBe('')
  expect(d.post).toBe(other.id)
  expect(d.training).toMatchObject({ course: 'energy', progress: 625 })
  expect(remove(other)).toBe('')
  const bumped = dot()
  expect(command(w, 'schoolQueue', { actor: bumped.id, enabled: true })).toBe('')
  const next = build('workerSchool', { autoAssign: true })
  save()
  step(w)
  expect(d.post).toBe(next.id)
  expect(d.training).toMatchObject({ course: 'energy', progress: 625 })
  expect(f.schoolQueue).toEqual([bumped.id])
  expect(f.displaced).toBeUndefined()
  save()
})

it('handles simultaneous classroom and job displacement, protecting the replacement post during study', () => {
  const { w, f, build, dot, remove, save } = setup()
  const old = build('hall')
  const school = build('university')
  const d = dot({ dotType: 'scientist', post: school.id, seat: 0,
    training: { course: 'level', progress: 913, post: old.id, seat: 0, override: 'copper' } })
  expect(remove(school)).toBe('')
  expect(remove(old)).toBe('')
  expect(f.displaced?.jobs[0].dot).toBe(d.id)
  expect(f.displaced?.classes).toEqual([d.id])
  save()
  const next = build('university')
  const newHall = build('hall')
  step(w)
  expect(d.post).toBe(next.id)
  expect(d.training).toMatchObject({ post: newHall.id, progress: 913, reserved: true, override: 'copper' })
  expect(command(w, 'assign', { target: newHall.id, seat: 0, actor: dot({ dotType: 'scientist' }).id })).toMatch(/seat/)
  save()
  expect(command(w, 'release', { actor: d.id })).toBe('')
  expect(d).toMatchObject({ post: newHall.id, seat: 0, override: 'copper' })
  save()
})

it('requires recall and finds separate military and Faith seats without losing supplies', () => {
  const { w, f, build, dot, remove, save } = setup()
  f.age = 2
  f.gift = 'gates'
  const station = build('station', { improvements: { outpost: 1 } })
  const garrison = build('station')
  const soldier = dot({ dotType: 'military', post: station.id, seat: 0 })
  const caster = dot({ dotType: 'faith', post: station.id, seat: 8, pouch: { Purple: 2 }, onDutyAt: 0 })
  expect(command(w, 'move', { actor: station.id, x: 50, y: 50 })).toBe('')
  expect(remove(station)).toMatch(/Recall/)
  expect(command(w, 'recall', { actor: station.id })).toBe('')
  step(w, 30)
  expect(remove(station)).toBe('')
  expect(soldier.post).toBe(garrison.id)
  expect(caster.post).toBeUndefined()
  expect(caster.pouch).toEqual({ Purple: 2 })
  save()
  garrison.improvements = { outpost: 1 }
  step(w)
  expect(caster).toMatchObject({ post: garrison.id, seat: 8, pouch: { Purple: 2 } })
  save()
})

it('rejects duplicate, invalid or mismatched displacement claims', () => {
  const { f, dot, save } = setup()
  const id = dot().id
  f.displaced = { homes: [id, id], classes: [], jobs: [] }
  expect(save).toThrow(/shelter/)
  f.displaced = { homes: [], classes: ['missing'], jobs: [] }
  expect(save).toThrow(/displaced classes/)
  f.displaced = { homes: [], classes: [], jobs: [{ dot: id }] }
  expect(save).toThrow(/displaced garrison/)
})

it('preserves a reserved Faith wing seat through school loss, or returns crystals on a manual reassignment', () => {
  const { w, f, home, build, dot, remove, save } = setup()
  f.age = 2
  f.gift = 'gates'
  const station = build('station', { improvements: { outpost: 1 } })
  const school = build('faithSchool')
  const caster = dot({ dotType: 'faith', post: school.id, seat: 0, pouch: { Lime: 2 },
    training: { post: station.id, seat: 8, progress: 75, course: 'level' } })
  expect(remove(school)).toBe('')
  save()
  expect(command(w, 'assign', { actor: caster.id, target: home.id })).toBe('')
  expect(caster.inv.Lime).toBe(2)
  expect(caster.pouch).toBeUndefined()
  save()
})

it('keeps personal research while displaced and removes orphaned orders on a paused previous assignment', () => {
  const { build, dot, remove, save } = setup()
  const hall = build('hall')
  const projectQueue = [{ id: 'copper', tier: 1 }]
  const posted = dot({ dotType: 'scientist', post: hall.id, seat: 0, override: '', projectQueue })
  const paused = dot({ dotType: 'scientist', training: { course: 'level', progress: 45, post: hall.id, seat: 1 },
    projectQueue })
  expect(remove(hall)).toBe('')
  expect(posted.projectQueue).toEqual(projectQueue)
  expect(paused.projectQueue).toBeUndefined()
  save()
})
