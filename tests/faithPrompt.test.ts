import { expect, it } from 'vitest'
import { markup, type Session } from '../src/display'
import { faithCandidate } from '../src/faithPrompt'
import { spawn, type World } from '../src/model'
import { command, createWorld, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'

function setup() {
  const w = createWorld()
  const f = w.factions.p
  f.charge = 0
  w.entities[f.god].inv.Fe = 2
  const dot = (x: number) => spawn(w, { kind: 'dot', owner: 'p', home: f.temple, x, y: 0 })
  const assign = (actor: string) => command(w, 'faithPrompt', { actor, confirm: true })
  return { w, f, dot, assign }
}

const reload = (w: World) => decodeSnapshot(encodeSnapshot(w)).world

it('offers help on a blocked birth and sends just one worker to pray, even across saves', () => {
  const { w, f, dot, assign } = setup()
  expect(faithCandidate(w)).toBeUndefined()
  const worker = dot(100)
  expect(command(w, 'hold')).toBe('') // Isolate prayer income from automatic work.
  worker.level = 2
  worker.courses = ['mining']
  f.charge = 8
  expect(faithCandidate(w)).toBeUndefined()
  f.charge = 0.975
  expect(faithCandidate(w)).toBe(worker)
  expect(command(w, 'faithPrompt', { actor: worker.id })).toMatch(/Confirm/)
  expect(f.faithPromptDone).toBeFalsy()
  expect(assign(worker.id)).toBe('')
  expect(worker).toMatchObject({ dotType: 'faith', post: f.temple, level: 1, seated: false })
  expect(worker.courses).toBeUndefined()
  expect(assign(dot(20).id)).not.toBe('')
  step(w, 45)
  expect(worker.status).toBe('Training')
  expect(f.charge).toBe(0.975)
  step(w, 15 * 20)
  expect(worker.status).toBe('Praying')
  expect(f.charge).toBeGreaterThan(1)
  const copy = reload(w)
  expect(command(copy, 'release', { actor: worker.id })).toBe('')
  copy.factions.p.charge = 0
  expect(faithCandidate(copy)).toBeUndefined()
})

it('preserves manual orders, prioritizes training investment, then idleness and proximity', () => {
  const { w, dot } = setup()
  spawn(w, { kind: 'building', owner: 'p', type: 'house', x: 90, y: 0 })
  const manual = dot(1)
  expect(command(w, 'hold', { actor: manual.id })).toBe('')
  Object.assign(dot(2), { energy: 0, rest: 100 })
  expect(faithCandidate(w)).toBeUndefined()
  dot(2).level = 2
  dot(3).courses = ['craft']
  dot(4).task = { kind: 'mine' }
  dot(100)
  const idle = dot(40)
  expect(faithCandidate(w)).toBe(idle)
  idle.x = 110
  expect(faithCandidate(w, idle.id)).toBe(idle)
  const priest = dot(200)
  priest.dotType = 'faith'
  priest.level = 3
  expect(faithCandidate(w, idle.id)).toBe(priest)
  expect(command(w, 'faithPrompt', { actor: priest.id })).toBe('')
  expect(priest.level).toBe(3)
  expect(idle.dotType).toBe('worker')
})

it('rechecks the named dot, housing and temple before executing a paused command', () => {
  const { w, f, dot, assign } = setup()
  const offered = dot(30)
  const spare = dot(80)
  expect(faithCandidate(w)).toBe(offered)
  expect(command(w, 'hold', { actor: offered.id })).toBe('')
  expect(assign(offered.id)).not.toBe('')
  expect(spare.dotType).toBe('worker')
  expect(f.faithPromptDone).toBeFalsy()
  f.charge = 8
  expect(assign(spare.id)).not.toBe('')
  f.charge = 0
  offered.dotType = 'scientist'
  for (let i = 0; i < 4; i++) dot(i).dotType = 'scientist'
  expect(faithCandidate(w)).toBeUndefined()
  expect(assign(spare.id)).not.toBe('')
  offered.dead = true
  w.entities[f.temple].built = false
  expect(faithCandidate(w)).toBeUndefined()
})

it('does not offer another worker while a worshipper is on the way or already seated', () => {
  const { w, f, dot } = setup()
  const priest = dot(80)
  dot(20)
  f.charge = 8
  const order = { actor: priest.id, target: f.temple, confirm: true }
  expect(command(w, 'assign', order)).toBe('')
  expect(f.faithPromptDone).toBeFalsy()
  f.charge = 0
  expect(faithCandidate(w)).toBeUndefined()
  step(w, 30)
  expect(priest.seated).toBe(false)
  expect(faithCandidate(w)).toBeUndefined()
  step(w, 15 * 20)
  expect(priest.seated).toBe(true)
  f.charge = 0
  expect(faithCandidate(w)).toBeUndefined()
  expect(command(w, 'release', order)).toBe('')
  expect(faithCandidate(w)).toBe(priest)
  expect(command(w, 'assign', order)).toBe('')
  expect(f.faithPromptDone).toBe(true)
})

it('shows the conversion warning only for workers and permanently honors dismissal', () => {
  const { w, f, dot } = setup()
  const candidate = dot(80)
  candidate.name = 'A&B'
  const s = { w, v: { actor: f.god, plans: [] }, pref: {}, speed: 1 } as Session
  expect(markup(s)).toContain('A&#38;B')
  expect(markup(s)).toContain('permanently')
  candidate.dotType = 'faith'
  expect(markup(s)).not.toContain('permanently')
  expect(markup(s)).toContain('Auto-assign faith worker')
  s.readOnly = true
  expect(markup(s)).not.toContain('Auto-assign faith worker')
  s.readOnly = false
  s.v.plans.push({ type: 'dismissFaithPrompt', p: {} })
  expect(markup(s)).not.toContain('Auto-assign faith worker')
  expect(command(w, 'dismissFaithPrompt')).toBe('')
  expect(candidate.post).toBeUndefined()
  expect(faithCandidate(reload(w))).toBeUndefined()
})

it.each([0.9, 1.1, 1.5, 7.9])('only offers help for unaffordable actions at %s mana', (mana) => {
  const { w, f, dot } = setup()
  const worker = dot(20)
  const god = w.entities[f.god]
  f.charge = mana
  expect(faithCandidate(w)).toBe(worker)
  f.autoSpawn = false
  expect(faithCandidate(w)).toBeUndefined()
  god.x = god.y = 0
  expect(command(w, 'unload', { actor: god.id, target: f.temple })).toBe('')
  step(w)
  expect(faithCandidate(w)).toBe(mana < 1.5 ? worker : undefined)
  expect(faithCandidate(reload(w))?.id).toBe(mana < 1.5 ? worker.id : undefined)
  f.autoSpawn = true
  Object.assign(dot(0), { dotType: 'faith', post: f.temple, seat: 0, seated: true })
  expect(faithCandidate(w)).toBeUndefined()
})

it('offers a recovery in the hands-off opening even at positive mana', () => {
  const w = createWorld()
  step(w, 4 * 60 * 20)
  expect(w.factions.p.charge).toBeGreaterThan(0)
  expect(faithCandidate(w)).toBeDefined()
})
