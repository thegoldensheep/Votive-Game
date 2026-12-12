import { expect, it } from 'vitest'
import { createWorld } from '../src/sim'
import { spawn, type Entity } from '../src/model'
import { buildings } from '../src/data'
import { panelSteward } from '../src/steward'

function fixture() {
  const w = createWorld({ seed: 'gallery', aggression: 0 })
  const f = w.factions.p
  f.age = 5
  const city = w.entities[f.temple]
  const resident = { owner: f.id, home: city.id, x: 50, y: 0 }
  const building = (type: string) => spawn(w, {
    ...resident, kind: 'building', type, name: buildings[type].name, r: buildings[type].r,
  })
  const worker = (name: string) => spawn(w, { ...resident, kind: 'dot', name })
  const inspect = (e: Entity) => panelSteward({
    w, f, city: w.entities[e.home] ?? city, e, selected: e.id, panel: 'inspect', q: '', filter: '', view: {},
  })
  return { w, city, f, worker, building, inspect }
}

it('distinguishes active work, permanent posts and visiting carriers', () => {
  const { city, worker, building, inspect } = fixture()
  const foundry = building('foundry')
  const operator = worker('Ana')
  const carrier = worker('Rune')
  operator.role = 'operate'
  operator.task = { dest: foundry.id, phase: 'operate' }
  carrier.task = { src: city.id, dest: foundry.id, phase: 'deliver', g: 'O' }
  foundry.cycle = { duration: 160, progress: 40 }
  const html = inspect(foundry)
  expect(html).toContain('25%')
  expect(html).toContain('Ana')
  expect(html).toContain('Deliveries · 1')
  expect(html).toContain('Rune')
  expect(html.indexOf('Ana')).toBeLessThan(html.indexOf('Deliveries'))
  expect(html.indexOf('Rune')).toBeGreaterThan(html.indexOf('Deliveries'))
  foundry.powered = false
  expect(inspect(foundry)).toContain('Place solar')
  foundry.paused = true
  expect(inspect(foundry)).not.toContain('Place solar')
  expect(inspect(foundry)).toContain('Resume')
})

it('shows construction receipts and sends the right unit to the selected site', () => {
  const { city, worker, building, inspect, f } = fixture()
  const site = building('hall')
  site.built = false
  site.constructionCost = { O: 12 }
  site.inv = [{ g: 'O', n: 7, origin: city.id, owner: f.id }]
  f.controlled = worker('Porter').id
  const html = inspect(site)
  expect(html).toContain('7 / 12')
  expect(html).toContain('Needs 5 iron ore')
  expect(html).toContain('Build with Porter')
  expect(html).not.toContain('Browse research')
})

it('uses the actual settlement under the ship for fabrication and hides inaccessible rivals', () => {
  const { w, f, building, inspect } = fixture()
  const hub = building('hub')
  hub.home = hub.id
  hub.x = 1024
  const ship = w.entities[f.god]
  ship.x = 1024
  w.tick++
  expect(inspect(ship)).toContain('12 open beds')
  const rival = w.entities[w.factions.r1.god]
  expect(inspect(rival)).toBe('<p>Outside sight.</p>')
  rival.x = 1130
  rival.y = 0
  rival.inv = [{ g: 'T', n: 1, origin: rival.home, owner: rival.owner }]
  expect(inspect(rival)).toContain('Starsteel')
  rival.x = 1224
  expect(inspect(rival)).not.toContain('Starsteel')
})

it('shows trainees and active projects at the facility that hosts them', () => {
  const { w, worker, building, inspect, f } = fixture()
  const training = building('training')
  const trainee = worker('Rue')
  trainee.service = { ground: training.id, action: 'enlist', work: 120000, paid: true }
  expect(inspect(training)).toContain('Training bays · 1 / 2')
  expect(inspect(training)).toContain('Rue')
  const hall = building('assembly')
  w.landmarks = [{ host: hall.id, owner: f.id, stage: 1, active: true, work: 6000, i: 0 }]
  expect(inspect(hall)).toContain('Meridian Array')
  expect(inspect(hall)).toContain('Stage 2 of 3')
  expect(inspect(hall)).toContain('25%')
  expect(inspect(building('assembly'))).not.toContain('Meridian Array')
})
