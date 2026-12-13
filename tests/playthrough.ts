import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect } from 'vitest'
import { command, createWorld, population, step } from '../src/sim'
import { dist, live, type Entity, type Gift, type Raw } from '../src/model'
import { milestones as ascension } from '../src/ascension'
import { prospect } from '../src/regions'
import { placement, stored } from '../src/economy'
import { encodeSnapshot } from '../src/snapshot'
import { offers, readyCrew } from '../src/campaign'

export const chains = [
  ['ice', 'I', 'Ice', 65, 146],
  ['orange', 'R', 'Orange', -181, -85],
  ['purple', 'X', 'Purple', 155, -48],
  ['lime', 'Z', 'Lime', -63, -211],
] as const

// Standard player commands at the regular simulation rate. Shared by the
// opening regression tests and the opt-in campaign balance runs.
export function playOpening(
  seed: string,
  gift: Gift = 'scholar',
  earlyOffering = false,
  trial?: 'levelsOnly' | 'peerReview' | 'labNotes',
  omit: 'industry' | 'external' | 'roles' | 'lines' = 'lines',
  mastery = true,
) {
  const w = createWorld({ seed })
  const f = w.factions.p,
    home = w.entities[f.temple]
  const own = () => live(w, 'p')
  const workers = () => own().filter((e) => e.kind === 'dot' && e.dotType === 'worker')
  const deposit = (type: Raw) => {
    const target = prospect(w, type)!
    if (!target.seen) {
      order('move', { x: target.x / 2, y: target.y / 2 })
      until('explore ' + type, () => target.seen)
    }
    return target
  }
  const order = (type: string, p: Record<string, unknown> = {}) =>
    expect(command(w, type, p), type + ' ' + JSON.stringify(p) + ' at ' + w.tick / 20 + 's').toBe('')
  function checkpoint(name: string) {
    const folder = process.env.VOTIVE_EXPORT
    if (!folder || seed !== 'first-light') return
    const view = { camera: { x: 0, y: -45, z: 1.34 } }
    writeFileSync(join(folder, name + '.json'), encodeSnapshot(w, view))
  }
  const milestones: Record<string, number> = {}
  // Sample every game second. Recent delivery AP resets on waking.
  const previous = new Map<string, { deliveries: number; hp?: number }>()
  const stats = { idleWorkerSeconds: 0, deliveries: 0, damage: 0 }
  function advance(ticks: number) {
    const before = w.tick
    step(w, ticks)
    if (!process.env.VOTIVE_BALANCE || Math.floor(before / 20) === Math.floor(w.tick / 20)) return
    for (const d of own()) {
      if (d.kind !== 'dot') continue
      const deliveries = d.growth?.recent.delivery ?? 0
      const last = previous.get(d.id)
      stats.deliveries += deliveries - Math.min(deliveries, last?.deliveries ?? 0)
      if (d.hp !== undefined) stats.damage += Math.max(0, (last?.hp ?? d.hp) - d.hp)
      if (d.dotType === 'worker' && !d.mission && !d.training && d.rest === undefined && !d.task) stats.idleWorkerSeconds++
      previous.set(d.id, { deliveries, hp: d.hp })
    }
  }
  function until(label: string, reached: () => boolean, limit = 600) {
    const deadline = w.tick + limit * 20
    while (!reached() && w.tick < deadline) advance(5)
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
    // Keep the same footprint unless the local geography obstructs it.
    for (let radius = 0; radius <= 100; radius += 5) {
      for (let j = 0; j < 8; j++) {
        const point = {
          x: x + Math.round(radius * Math.cos((j * Math.PI) / 4)),
          y: y + Math.round(radius * Math.sin((j * Math.PI) / 4)),
        }
        if (placement(w, type, point)) continue
        order('build', { type, ...point })
        return own().find((e) => e.type === type && e.x === point.x && e.y === point.y)!
      }
    }
    throw new Error('No site for ' + type)
  }
  const assign = (dot: Entity, b: Entity) => order('assign', { actor: dot.id, target: b.id, confirm: true })
  const iron = deposit('O'),
    copper = deposit('C')
  const plant = own().find((e) => e.type === 'ironPlant')!
  expect(plant.built).toBe(false)
  until('survey', () => iron.surveyed)
  until('starter ore', () => plant.inv.O === 8)
  until('plant', () => plant.built)
  until('first worker', () => workers().length > 0)
  const priest = workers()[0]
  assign(priest, home)
  order('ponder', { id: 'revelation' })
  until('crew', () => workers().length >= 3)
  if (earlyOffering) {
    until('courier', () => readyCrew(w).length > 0)
    order('work', { op: 'offer' })
  }
  const second = build('ironPlant', 42, -57)
  until('second plant', () => second.built)
  const hall = build('hall', -75, 35)
  until('science hall', () => hall.built)
  const [a, b] = workers()
  assign(a, hall)
  assign(b, hall)
  const research = (id: string) => order('research', { id, target: hall.id })
  research('copper')
  const house = build('house', -53, -17)
  build('storehouse', -9, 60)
  until('copper research', () => !!f.levels.copper)
  const cu = build('copperPlant', -96, -34)
  research('education')
  until('copper survey', () => copper.surveyed)
  until('copper ingot', () => stored(w, 'Cu') > 0)
  expect(house.built).toBe(true)
  if (omit !== 'external') {
    if (!earlyOffering) {
      until('survey party', () => readyCrew(w).length >= 2)
      order('work', { op: 'survey' })
    }
    until('offering', () => !!f.work?.blueprint)
    for (const name of ['Founding charter', 'Copper tools']) {
      until(name + ' courier', () => readyCrew(w).length > 0)
      const index = offers(w).findIndex((o) => o.name === name)
      const before = f.work!.completed
      order('work', { op: 'contract', index })
      until(name, () => !f.work!.jobs.length)
      expect(f.work!.completed, name + ' missed its deadline').toBe(before + 1)
    }
  }
  until('education', () => !!f.levels.education && population(w).dots >= 8)
  research('university')
  const school = build('workerSchool', -8, -70)
  if (omit === 'roles') order('schoolAuto', { target: school.id, enabled: false })
  const [builder, secondPriest] = workers().filter((d) => d.rest === undefined)
  // Queue priorities before construction finishes. All three schools enroll automatically.
  const bump = (dot: Entity) => order('schoolQueue', { actor: dot.id, enabled: true })
  bump(builder)
  bump(priest)
  bump(a)
  assign(secondPriest, home)
  until('two praying', () => !!secondPriest.seated && !!f.levels.revelation)
  until('Revelation mana', () => f.charge >= 20 && !!priest.seated && !!secondPriest.seated)
  order('cast', { id: 'revelation', x: -68, y: -153 })
  const chapel = build('faithSchool', -68, -153)
  until('worker school', () => school.built)
  if (omit === 'roles' && builder.post !== school.id && builder.level < 2) {
    until('individual class', () => builder.rest === undefined)
    order('assign', { target: school.id, actor: builder.id, course: 'level' })
  }
  // A short class can finish while another school is being built, or while
  // a different graduate is on the way back to their post.
  until('builder enrolled', () => builder.post === school.id || builder.level >= 2)
  until('faith school', () => chapel.built)
  until('priest enrolled', () => priest.post === chapel.id || priest.level >= 2)
  until('university research', () => !!f.levels.university)
  // Keep the merchant route independent of industry and isolate the University control.
  if (trial || omit === 'industry') order('projectAuto', { target: hall.id, enabled: false })
  const university = build('university', 0, -133)
  until('university', () => university.built)
  until('first scientist enrolled', () => a.post === university.id || a.level >= 2)
  until('priest II', () => priest.level === 2 && priest.post === home.id && !!priest.seated)
  order('ponder', { id: 'rite' })
  until('scientist II', () => a.level === 2 && a.post === hall.id && !!a.seated)
  if (trial) {
    until('level II team', () => [a, b].every((d) => d.level === 2 && d.post === hall.id && d.seated))
    order('schoolAuto', { target: university.id, enabled: false })
    if (trial !== 'levelsOnly') {
      research(trial)
      until('elective', () => !!f.levels[trial])
    }
  }
  if (omit !== 'lines') {
    const west = build('storehouse', -220, 40)
    const east = build('storehouse', 175, 12)
    until('logistics hubs', () => west.built && east.built)
    for (const [source, target, good] of [[plant, west, 'Fe'], [cu, east, 'Cu']] as const) {
      expect(dist(source, target)).toBeGreaterThanOrEqual(120)
      order('dedicate', { target: target.id, good, confirm: true })
      order('networkRoute', { source: source.id, target: target.id, good, supply: 32, priority: 1 })
    }
    until('lines', () => ascension(w).choices[3].done)
    for (const r of [...f.network!.routes]) order('networkRemove', { id: r.id })
  }
  if (omit !== 'industry') {
    research('industrial')
    until('second scientist enrolled', () => b.post === university.id || b.level >= 2)
    if (trial && trial !== 'levelsOnly') {
      // Stagger the trips so the other scientist can work on Industry throughout.
      for (const d of [a, b]) {
        order('assign', { target: university.id, actor: d.id, course: trial })
        until('return ' + d.id, () => d.post === hall.id && !!d.seated)
      }
    }
    until('industrial', () => !!f.levels.industrial && builder.level === 2)
    order('upgrade', { target: hall.id, key: 'industrial' })
    until('industrial hall', () => !!hall.branch)
    research('speed')
    until('speed', () => !!f.levels.speed)
    order('upgrade', { target: cu.id, key: 'speed' })
    if (mastery) research('mastery')
    else order('projectAuto', { target: hall.id, enabled: false })
    until('metal', () => (!mastery || !!f.levels.mastery) && !!cu.improvements?.speed)
  } else expect(own().some((e) => e.branch === 'industrial')).toBe(false)
  if (omit === 'roles') {
    // Convert the trained builder after finishing the copper upgrade. This
    // isolates the remaining three trials at the moment of Ascension.
    until('builder free', () => builder.rest === undefined && !builder.training)
    assign(builder, home)
    expect(ascension(w).choices[0].done).toBe(false)
  }
  until('ready', () => ascension(w).ready)
  const trialNames = ['roles', 'industry', 'external', 'lines']
  ascension(w).choices.forEach((choice, i) => {
    expect(choice.done, choice.name).toBe(trialNames[i] !== omit)
  })
  if (!trial) checkpoint('Votive-Ascension')
  order('ascend', { gift, confirm: true })
  return {
    w,
    f,
    order,
    own,
    workers,
    deposit,
    until,
    build,
    assign,
    bump,
    research,
    checkpoint,
    milestones,
    stats,
    advance,
    builder,
    priest,
    a,
    b,
    university,
    hall,
    school,
    chapel,
  }
}
