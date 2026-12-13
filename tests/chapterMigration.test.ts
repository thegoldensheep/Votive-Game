import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import { command, step } from '../src/sim'
import { decodeSnapshot, encodeSnapshot } from '../src/snapshot'
import { milestones } from '../src/ascension'

const chapters = ['Ascension', 'Districts', 'Convergence']
// VOTIVE_LEGACY points to the previous release's unmodified scenarios folder.
for (const dir of ['scenarios', ...(process.env.VOTIVE_LEGACY ? [process.env.VOTIVE_LEGACY] : [])]) {
  describe('Chapter compatibility · ' + dir, () => {
    it.each(chapters)('preserves and resumes %s', name => {
      const input = readFileSync(join(dir, 'Votive-' + name + '.json'), 'utf8')
      const original = JSON.parse(input).world
      const { world: w, view } = decodeSnapshot(input)
      const f = w.factions.p
      expect(w.revision).toBe(14)
      expect(w.tick).toBe(original.tick)
      expect(w.entities).toEqual(original.entities)
      expect(f.network).toEqual(original.factions.p.network)
      expect(f.work!.jobs).toEqual(original.factions.p.work.jobs)
      expect(f.work!.installed).toEqual(original.factions.p.work.installed)
      if (name === 'Ascension') {
        expect(milestones(w).ready).toBe(true)
        expect(command(w, 'ascend', { gift: 'scholar', confirm: true })).toBe('')
      } else {
        if (original.revision < 9) expect(f.work!.suppliers).toEqual({ ember: true, verdant: true, astral: true })
        expect(f.work!.synced).toBe(name === 'Convergence')
        if (name === 'Convergence')
          expect(command(w, 'work', { op: 'doctrine', doctrine: 'forge', confirm: true })).toBe('')
      }
      step(w, 1200)
      expect(decodeSnapshot(encodeSnapshot(w, view)).world).toEqual(w)
    })
  })
}
