import { live, spawn, type World } from '../src/model'
import { createWorld } from '../src/sim'

// Supplies the external trial and the hall half of the industrial trial.
// Callers supply the plant and research so milestone transitions stay testable.
export function foundingTrials(w: World) {
  const f = w.factions.p
  f.work!.blueprint = 'exchange'
  f.work!.completed = 3
  f.levels.industrial = 1
  return spawn(w, {
    kind: 'building', type: 'hall', branch: 'industrial', owner: 'p', home: f.temple, x: 100, y: 140,
  })
}

// Inventory and job tests supply their own sites. Remove the opening demand
// so it cannot divert carriers or accept a student's cargo after graduation.
export function worldWithoutConstruction(seed?: string) {
  const w = createWorld({ seed })
  live(w, 'p').find((e) => e.type === 'ironPlant')!.dead = true
  return w
}
