import { expect, it } from 'vitest'
import { cmdFrontier, routes } from '../src/frontier'
import { live, spawn } from '../src/model'
import { createWorld } from '../src/sim'
import type { UI } from '../src/ui'
import { panelFrontier } from '../src/voyageUI'

function scene(): UI {
  const w = createWorld({ seed: 'candle', aggression: 0 })
  const f = w.factions.p
  const city = w.entities[f.temple]
  const e = live(w).find((e) => e.type === 'O' && e.surveyed?.[f.id])!
  return { w, f, city, e, selected: e.id, panel: 'resource', view: {}, q: '', filter: '' }
}

it('uses last recorded stock in fog and hides quantities and orders before survey', () => {
  const u = scene()
  const { w, f, e } = u
  const worker = spawn(w, { kind: 'dot', x: 0, y: 0, name: 'Rowan', owner: f.id, home: f.temple })
  f.controlled = worker.id
  expect(panelFrontier(u)).toContain('Mine with Rowan')
  expect(worker.manual).toBeUndefined()
  e.x = 10000
  e.stock = 42
  e.lastStock[f.id] = 350
  w.tick += 120
  const remembered = panelFrontier(u)
  expect(remembered).toContain('Last seen 6 s ago')
  expect(remembered).toContain('350 / ')
  expect(remembered).not.toContain('42 / ')
  delete e.surveyed[f.id]
  expect(panelFrontier(u)).not.toMatch(/350 \/ |Mine with/)
  expect(panelFrontier(u)).toContain('Send god to survey')
})

it('isolates the selected route with live controls, throughput and a path back to all routes', () => {
  const u = scene()
  const { f, w, city } = u
  const depot = spawn(w, { kind: 'building', type: 'depot', x: 100, y: 0, owner: f.id, home: city.id, name: 'West' })
  spawn(w, { kind: 'dot', x: 10, y: 0, owner: f.id, home: city.id, name: 'Reed' })
  expect(cmdFrontier(w, f, 'route', { target: city.id, to: depot.id, g: 'O', keep: 4, goal: 16, crew: 1 })).toBe('')
  const route = routes(w)[0]
  w.tick = 2000
  route.shots = [100, 8, 1990, 3]
  u.panel = 'routes'
  u.view.routeFocus = route.id
  const html = panelFrontier(u)
  expect(html).toContain('First Light → West')
  expect(html).toContain('3 goods in last 60 s')
  expect(html).toContain('Reed')
  expect(html).toContain('Suspend')
  expect(html).not.toContain('New service')
  expect(cmdFrontier(w, f, 'suspend', { target: route.id })).toBe('')
  expect(panelFrontier(u)).toContain('Resume')
  delete u.view.routeFocus
  expect(panelFrontier(u)).toContain('New service')
  u.view.routeFocus = 'expired'
  expect(panelFrontier(u)).toContain('All routes')
  expect(panelFrontier(u)).not.toContain('First Light → West')
})
