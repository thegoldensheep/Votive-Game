import { expect, it } from 'vitest'
import { actionLabel, assignmentHints, suggestions, targetName } from '../src/assignmentSuggestions'
import { buildings, goods, processors, products } from '../src/data'
import { spawn, type AssignmentArea, type Entity } from '../src/model'
import { worldWithoutConstruction } from './fixtures'

function setup() {
  const w = worldWithoutConstruction()
  const f = w.factions.p
  const base = { owner: f.id, home: f.temple, x: 190, y: 0 }
  const d = spawn(w, { ...base, kind: 'dot' })
  const area: AssignmentArea = { actions: [], center: { x: d.x, y: d.y }, radius: 100 }
  const build = (type: string, x: number, options: Partial<Entity> = {}) =>
    spawn(w, { ...base, x, kind: 'building', type, name: buildings[type].name, ...options })
  const ore = spawn(w, { kind: 'resource', x: 160, y: 0, type: 'O', name: goods.O, seen: true, surveyed: true })
  const actions = (e?: Entity) => suggestions(w, d, area, e?.id ?? '').map((s) => s.action)
  const hints = () => assignmentHints(w, d, area).join(' ')
  return { w, f, d, build, area, ore, actions, hints }
}

it('suggests a complete three-action route one link at a time and ranks compatible, closer plants first', () => {
  const { w, build, area, ore, actions, hints } = setup()
  const far = build('ironPlant', 270), near = build('ironPlant', 140)
  const store = build('storehouse', 90, { name: 'Storehouse 01' })
  build('ironPlant', 291)
  build('copperPlant', 165)
  build('storehouse', 135, { dedicated: 'Cu' })
  build('storehouse', 115, { pending: 'Lime' })
  expect(targetName(w, near.id)).not.toBe(targetName(w, far.id))
  expect(actions()).toEqual([])
  expect(actions(ore)).toMatchObject([{ kind: 'mine', resource: ore.id }])
  area.actions.push(actions(ore)[0])
  expect(hints()).toContain('No destination')
  expect(actions()).toMatchObject([
    { kind: 'deliver', good: 'O', target: near.id },
    { kind: 'deliver', good: 'O', target: far.id },
    { kind: 'deliver', good: 'O', target: store.id },
  ])
  area.actions.push(actions()[0])
  expect(hints()).toContain('fill up')
  const leg = actions()[0]
  expect(leg).toMatchObject({ kind: 'haul', source: near.id, good: 'Fe', target: store.id })
  expect(actionLabel(w, leg)).toContain('Storehouse 01')
  area.actions.push(leg)
  expect(new Set(area.actions.map((a) => a.id)).size).toBe(3)
  expect(hints()).toContain('Complete production route')
  expect(actions()[0]).toMatchObject({ kind: 'deliver', target: far.id, good: 'O' })
  expect(actions(near)).toEqual([])
  expect(actions(ore).some((a) => a.kind === 'mine')).toBe(false)
})

it('checks the live recipe for every production chain and special orders', () => {
  const { f, build, actions } = setup()
  Object.assign(f.levels, { copper: 1, ice: 1, orange: 1, purple: 1, lime: 1 })
  const store = build('storehouse', 200)
  for (const [type, input] of Object.entries(processors)) {
    const plant = build(type, 180)
    expect(actions(plant)).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'deliver', good: input, target: plant.id }),
      expect.objectContaining({ kind: 'haul', good: products[input], source: plant.id, target: store.id }),
    ]))
  }
  const transmute = build('ironPlant', 150, { improvements: { transmute: 1 }, order: { count: 1, good: 'Cu' } })
  const choices = actions(transmute)
  expect(choices).toContainEqual(expect.objectContaining({ kind: 'deliver', good: 'Fe', target: transmute.id }))
  expect(choices).toContainEqual(expect.objectContaining({ kind: 'haul', good: 'Cu', source: transmute.id, target: store.id }))
  expect(choices.some((a) => a.kind === 'deliver' && a.good === 'O')).toBe(false)
})

it('can build a route backwards, avoiding unseen, unsurveyed, locked, unmineable and out-of-area targets', () => {
  const { w, build, area, ore, actions, hints } = setup()
  const plant = build('ironPlant', 170)
  for (const extra of [{ surveyed: false }, { seen: false }, { type: 'C' }, { type: 'N' }, { x: 291 }]) {
    const resource = spawn(w, { kind: 'resource', x: 155, y: 0, type: 'O', seen: true, surveyed: true, ...extra })
    expect(actions(resource)).toEqual([])
  }
  area.actions.push(actions(plant).find((a) => a.kind === 'deliver')!)
  expect(hints()).toContain('No source')
  expect(actions()[0]).toMatchObject({ kind: 'mine', resource: ore.id })
  area.actions.push(...Array(9).fill(area.actions[0]))
  expect(actions(ore)).toEqual([])
})

it('offers named site routes to ordinary workers, but only qualified workers may build an advanced upgrade', () => {
  const { d, build, actions } = setup()
  const store = build('storehouse', 200, { inv: { Fe: 5 } })
  const hall = build('hall', 210, { upgrading: true, upgrade: 'industrial', materials: {} })
  const choices = actions(hall)
  expect(choices.some((a) => a.kind === 'build')).toBe(false)
  expect(choices).toContainEqual(expect.objectContaining({
    kind: 'haul', good: 'Fe', source: store.id, target: hall.id, site: true, upgrade: 'industrial', tier: 1,
  }))
  d.level = 2
  expect(actions(hall)).toContainEqual(expect.objectContaining({ kind: 'build', target: hall.id, upgrade: 'industrial', tier: 1 }))
})

it('avoids circular transfers and ranks unloading carried goods over waiting for stock', () => {
  const { build, area, d, actions } = setup()
  const a = build('storehouse', 200, { inv: { O: 3 } })
  const b = build('storehouse', 160, { inv: { O: 1 } })
  d.inv.Cu = 1
  expect(actions(a)[0]).toMatchObject({ kind: 'deliver', target: a.id, good: 'Cu' })
  area.actions.push(actions(a).find((l) => l.kind === 'haul' && l.target === b.id)!)
  expect(actions(b).some((l) => l.kind === 'haul' && l.target === a.id)).toBe(false)
})

it('respects scientist level, specialization, paid tiers and the chosen post', () => {
  const { d, build, area, ore, actions, f } = setup()
  const hall = build('hall', 175, { branch: 'industrial' })
  d.dotType = 'scientist'
  expect(actions(ore)).toEqual([])
  expect(actions(hall)).toContainEqual(expect.objectContaining({ kind: 'research', project: 'copper', tier: 1 }))
  expect(actions(hall).some((a) => a.kind === 'research' && a.project === 'speed')).toBe(false)
  f.age = 2
  f.levels = { industrial: 1, speed: 1 }
  d.level = 3
  expect(actions(hall).some((a) => a.kind === 'research' && a.project === 'speed')).toBe(false)
  f.progress.speed = 0
  expect(actions(hall)).toContainEqual(expect.objectContaining({ kind: 'research', project: 'speed', tier: 2 }))
  area.actions.push(actions(hall).find((a) => a.kind === 'hallDuty')!)
  expect(actions(build('hall', 205))).toEqual([])
})

it('offers only appropriate support, prayer and station actions to Faith and Military dots', () => {
  const { w, d, build, area, actions, f } = setup()
  f.age = 2
  f.levels = { military: 1, station: 1, outpost: 1, purple: 1, revelation: 1, bolt: 1 }
  const station = build('station', 170, { improvements: { outpost: 1 } })
  const store = build('storehouse', 185, { inv: { Purple: 6, Orange: 3 } })
  area.radius = 200
  d.dotType = 'military'
  expect(actions(station)).toMatchObject([{ kind: 'stationDuty', post: station.id }])
  expect(actions(store)).toEqual([])
  d.dotType = 'faith'
  d.level = 2
  d.fieldSpells = ['violetBolt']
  expect(actions(w.entities[f.temple])).toMatchObject([{ kind: 'pray', post: f.temple }])
  area.actions.push(actions(station).find((a) => a.kind === 'stationDuty')!)
  expect(actions()).toMatchObject([{ kind: 'resupply', post: station.id, source: store.id, good: 'Purple' }])
  expect(actions(w.entities[f.temple])).toEqual([])
})

it('offers explicit replacements when the destination of a lone haul is lost', () => {
  const { w, area, build, actions } = setup()
  const plant = build('ironPlant', 160)
  area.actions.push({ kind: 'haul', id: 'a1', source: plant.id, target: 'e404', good: 'Fe', missing: 'Storehouse 01' })
  const store = build('storehouse', 180, { name: 'Storehouse 02' })
  const choices = actions()
  expect(choices).toContainEqual(expect.objectContaining({ kind: 'haul', source: plant.id, target: store.id, good: 'Fe' }))
  expect(choices.every((a) => a.id !== 'a1')).toBe(true)
  expect(actionLabel(w, area.actions[0])).toContain('Storehouse 01')
  expect(area.actions).toHaveLength(1)
})

it('does not suggest actions for God or dots outside player control', () => {
  const { w, f, area, ore, d, actions } = setup()
  expect(suggestions(w, w.entities[f.god], area, ore.id)).toEqual([])
  d.owner = 'foreign'
  expect(actions(ore)).toEqual([])
  d.owner = 'p'
  d.dead = true
  expect(actions(ore)).toEqual([])
})
