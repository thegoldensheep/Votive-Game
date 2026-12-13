import { expect, it } from 'vitest'
import { science } from '../src/curriculum'
import { trainingSeconds } from '../src/education'
import { playOpening } from './playthrough'

// The default suite runs a paired playthrough. TIMINGS adds the other two
// opening seeds and a separate measurement of Lab Notes on the same route.
const seeds = process.env.TIMINGS ? ['first-light', 'candle', 'votive'] : ['first-light']

it.each(seeds)('compares University returns by Ascension on %s', (seed) => {
  const baseline = playOpening(seed, 'scholar', false, 'levelsOnly')
  for (const course of ['peerReview', 'labNotes'] as const) {
    if (course === 'labNotes' && !process.env.TIMINGS) continue
    const { milestones: m, a, b, university } = playOpening(seed, 'scholar', false, course)
    expect(m['level II team']).toBe(baseline.milestones['level II team'])
    expect(baseline.f.levels[course]).toBeUndefined()
    for (const d of [a, b]) expect(d.scientistCourses).toEqual([course])

    const unlock = m.elective - m['level II team']
    const classes = 2 * trainingSeconds(a, university, course)
    const trips = m['return ' + b.id] - m.elective - classes
    const saved = baseline.milestones.ready - m.ready
    const banked = (a.labNotes ?? 0) + (b.labNotes ?? 0)
    expect(unlock).toBeGreaterThan(0)
    expect(classes).toBe(15)
    expect(trips).toBeGreaterThan(0)
    if (course === 'peerReview') expect(saved).toBeGreaterThan(0)
    else expect(banked).toBeGreaterThan(0)
    if (process.env.TIMINGS)
      console.log(seed, course, {
        cost: science[course].costs[0], unlock, classes, trips, banked,
        levelsOnly: baseline.milestones.ready, withCourse: m.ready, saved,
      })
  }
}, 90_000)
