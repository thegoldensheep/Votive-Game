import { expect, it } from 'vitest'
import { destination, districts, sites, strain } from '../src/campaign'
import { spawn } from '../src/model'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { worldWithoutConstruction } from './fixtures'

const gifts = ['scholar', 'gates', 'alchemy'] as const
const doctrines = ['forge', 'temple', 'passage'] as const

// A stocked, synchronized settlement isolates the finishing rules. The
// optional balance suite plays from an untouched map, including production.
it.each(gifts.flatMap((gift) => doctrines.map((doctrine) => ({ gift, doctrine }))))(
  'finishes the Great Work with $gift and $doctrine after reloading mid-cycle',
  ({ gift, doctrine }) => {
    let w = worldWithoutConstruction()
    const f = w.factions.p
    f.age = 2
    f.gift = gift
    f.autoSpawn = false
    expect(command(w, 'hold')).toBe('')
    const work = f.work!
    work.synced = true
    work.blueprint = 'exchange'
    work.cycleIndex = 1
    work.quiet = true
    for (const site of sites) {
      work.sites[site].open = true
      const inv = destination(w, site).inv
      for (const [good, n] of Object.entries(districts[site].recipe)) {
        inv[good as keyof typeof inv] = 3 * n
      }
      inv.Ice = (inv.Ice ?? 0) + 6
      for (let i = 0; i < 2; i++) spawn(w, { kind: 'dot', owner: 'p', home: f.temple, x: 0, y: 0 })
    }

    const choose = (choice: string) => command(w, 'work', { op: 'doctrine', doctrine: choice, confirm: true })
    expect(choose(doctrine)).toBe('')
    const pairings = [
      ['exchange', 'crucible'],
      ['reliquary', 'crucible'],
      ['exchange', 'crucible'],
      ['reliquary', 'exchange'],
    ]
    for (const [index, pair] of pairings.entries()) {
      const site = strain(w.factions.p.work!)
      expect(command(w, 'work', { op: 'cycle', sites: pair })).toBe('')
      expect(command(w, 'work', { op: 'intervene', site })).toBe('')
      step(w, 30 * 20)
      if (!index) {
        w = decodeSnapshot(encodeSnapshot(w)).world
        for (const choice of doctrines) expect(choose(choice)).toBeTruthy()
        expect(command(w, 'work', { op: 'intervene', site })).toBeTruthy()
        expect(w.factions.p.work?.cycle?.intervention).toBe(site)
      }
      step(w, 90 * 20)
      const result = w.factions.p.work!
      expect(result.cycle).toBeUndefined()
      expect(result.installed).toHaveLength(2 * (index + 1))
      expect(!!result.wonAt).toBe(index === pairings.length - 1)
    }
    expect(command(w, 'work', { op: 'cycle', sites: pairings[0] })).toBeTruthy()
    const saved = decodeSnapshot(encodeSnapshot(w)).world.factions.p
    expect(saved.gift).toBe(gift)
    expect(saved.work?.doctrine).toBe(doctrine)
    expect(saved.work?.wonAt).toBe(w.factions.p.work?.wonAt)
  },
)
