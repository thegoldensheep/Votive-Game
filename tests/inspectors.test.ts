import { expect, it } from 'vitest'
import { createWorld, command } from '../src/sim'
import { spawn, type World } from '../src/model'
import { inspect, inspectorPanel, projectList, buildList, stock } from '../src/inspectors'
import { buildings } from '../src/data'

function place(w: World, type: string) {
  return spawn(w, {
    kind: 'building',
    x: 20,
    y: 50,
    name: buildings[type].name,
    type,
    owner: 'p',
    home: w.factions.p.temple,
  })
}

it('keeps automatic work controls separate from auto-spawn in God’s panel', () => {
  const w = createWorld()
  const god = w.entities[w.factions.p.god]
  const panel = () => inspect(w, god, god)
  expect(panel()).toContain('data-a="hold"')
  expect(panel()).not.toContain('data-a="auto"')
  expect(command(w, 'hold', { actor: god.id })).toBe('')
  expect(panel()).toContain('Holding position')
  expect(panel()).toContain('data-a="auto"')
  expect(panel()).not.toContain('data-a="hold"')
  expect(panel()).toContain('Auto-spawn · On')
  expect(command(w, 'auto', { actor: god.id })).toBe('')
  expect(panel()).toContain('data-a="hold"')
  w.factions.p.charge = 0
  expect(command(w, 'rekindle')).toBe('')
  expect(panel()).toMatch(/data-a="hold"[^>]*disabled/)
  expect(panel()).not.toContain('data-a="auto"')
})

it('shows separate raw and processed stock and confirms dedication to a single good', () => {
  const w = createWorld()
  const store = place(w, 'storehouse')
  const god = w.entities[w.factions.p.god]
  store.inv = { O: 4, Fe: 8 }
  expect(stock(w)).toContain('Iron ore')
  expect(stock(w)).toContain('Iron ingot')
  expect(inspect(w, store, god)).toContain('Any resource · 12/160')
  expect(inspectorPanel(w, 'dedication', store.id, 'Fe')).toContain('move 4 incompatible items')
  expect(command(w, 'dedicate', { target: store.id, good: 'Fe', confirm: true })).toBe('')
  expect(inspect(w, store, god)).toContain('Transferring')
})

it('distinguishes project targets and student level restrictions', () => {
  const w = createWorld()
  const hall = place(w, 'hall')
  const university = place(w, 'university')
  const dot = spawn(w, {
    kind: 'dot',
    name: 'A&B',
    x: 20,
    y: 45,
    owner: 'p',
    home: w.factions.p.temple,
    dotType: 'scientist',
    post: hall.id,
    seat: 0,
    seated: true,
  })
  w.factions.p.levels = { university: 1, education: 1 }
  expect(projectList(w, 'research', hall.id, 'fallback')).toContain('Set junior')
  expect(projectList(w, 'research', hall.id, undefined, 0)).toContain('Train A&#38;B to level II')
  expect(inspectorPanel(w, 'courses', university.id, dot.id)).toContain('Advance to level II')
  expect(command(w, 'assign', { actor: dot.id, target: university.id })).toBe('')
  expect(inspect(w, university, dot)).toContain('Pause training')
})

it('renders all building upgrades, including fully improved processors', () => {
  const w = createWorld()
  const god = w.entities[w.factions.p.god]
  expect(buildList(w)).toContain('aria-label="Iron Processor"')
  for (const type of Object.keys(buildings)) {
    const b = type === 'temple' ? w.entities[w.factions.p.temple] : place(w, type)
    expect(inspect(w, b, god)).not.toMatch(/undefined|NaN/)
    if (type === 'ironPlant') {
      b.improvements = { speed: 2, yield: 2, transmute: 3 }
      const html = inspect(w, b, god)
      expect(html).toContain('Fully upgraded')
      expect(html).toContain('2 iron ore → 1 iron ingot')
      expect(inspectorPanel(w, 'batch', b.id, 'Cu')).toContain('2 iron ingot')
    }
  }
})
