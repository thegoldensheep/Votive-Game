import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect } from 'vitest'
import { command, createWorld, population, step } from '../src/sim'
import { dist, live, type Entity, type Gift } from '../src/model'
import { stored } from '../src/economy'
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
) {
  const w = createWorld({ seed })
  const f = w.factions.p,
    home = w.entities[f.temple]
  const own = () => live(w, 'p')
  const workers = () => own().filter((e) => e.kind === 'dot' && e.dotType === 'worker')
  const deposit = (type: string) =>
    live(w)
      .filter((e) => e.kind === 'resource' && e.seen && e.type === type)
      .sort((a, b) => dist(a, home) - dist(b, home))[0]
  const order = (type: string, p: Record<string, unknown> = {}) =>
    expect(command(w, type, p), type + ' ' + JSON.stringify(p) + ' at ' + w.tick / 20 + 's').toBe('')
  function checkpoint(name: string) {
    const folder = process.env.VOTIVE_EXPORT
    if (!folder || seed !== 'first-light') return
    const view = { camera: { x: 0, y: -45, z: 1.34 } }
    writeFileSync(join(folder, name + '.json'), encodeSnapshot(w, view))
  }
  const milestones: Record<string, number> = {}
  function until(label: string, reached: () => boolean, limit = 600) {
    const deadline = w.tick + limit * 20
    while (!reached() && w.tick < deadline) step(w, 5)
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
    order('build', { type, x, y })
    return own().find((e) => e.type === type && e.x === x && e.y === y)!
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
  if (earlyOffering) {
    until('offering', () => f.work?.blueprint === 'exchange')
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
  // A short class can finish while another school is being built, or while
  // a different graduate is on the way back to their post.
  until('builder enrolled', () => builder.post === school.id || builder.level >= 2)
  until('faith school', () => chapel.built)
  until('priest enrolled', () => priest.post === chapel.id || priest.level >= 2)
  until('university research', () => !!f.levels.university)
  // Only the paired benchmark pauses idle research. Start both runs from the
  // same two graduates without the hall choosing an elective on its own.
  if (trial) order('projectAuto', { target: hall.id, enabled: false })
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
  research('mastery')
  until(
    'ready',
    () =>
      !!f.levels.mastery &&
      !!f.levels.rite &&
      !!cu.improvements?.speed &&
      stored(w, 'Fe') >= 20 &&
      stored(w, 'Cu') >= 10,
  )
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
    builder,
    priest,
    a,
    b,
    university,
    school,
    chapel,
  }
}
