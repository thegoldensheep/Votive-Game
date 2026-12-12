import { live } from '../src/model'
import { createWorld } from '../src/sim'

// Inventory and job tests supply their own sites. Remove the opening demand
// so it cannot divert carriers or accept a student's cargo after graduation.
export function worldWithoutConstruction(seed?: string) {
  const w = createWorld({ seed })
  live(w, 'p').find((e) => e.type === 'ironPlant')!.dead = true
  return w
}
