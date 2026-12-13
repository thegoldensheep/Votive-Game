import { command, step } from './sim'
import { live, type Entity, type World } from './model'
import { refreshPledges, stored } from './production'
import { btn, esc } from './ui'

export type OpeningResult = {
  first?: number
  replacement?: number
  third?: number
  sixth?: number
  hall?: number
  researched?: number
  copper?: number
  issue?: string
}

// A pair of real simulations, using the same orders and five-tick sample
// interval as the opening study. This generator never advances the source.
export function* projectOpening(
  source: World,
  target: string,
  choice: 'birth' | 'project' | 2 | 3 | 6,
): Generator<void, OpeningResult> {
  const w = structuredClone(source)
  refreshPledges(w)
  const result: OpeningResult = {}
  const f = w.factions.p
  const start = w.tick
  const own = () => live(w, 'p')
  let hall: Entity | undefined = w.entities[target]
  const order = (type: string, p: Record<string, unknown>) => {
    const issue = command(w, type, p)
    if (issue) result.issue = issue
  }
  if (typeof choice === 'string') {
    order('next', { kind: choice, target })
    if (result.issue) return result
  }
  let worship = own().some((d) => d.post === f.temple)
  let assigned = false
  while (w.tick - start <= 12000) {
    const time = (w.tick - start) / 20
    const dots = own().filter((d) => d.kind === 'dot')
    if (dots.length >= 1) result.first ??= time
    if (dots.length >= 2) result.replacement ??= time
    if (dots.length >= 3) result.third ??= time
    if (dots.length >= 6) result.sixth ??= time
    const free = dots.filter(
      (d) =>
        d.dotType === 'worker' &&
        !d.assignment &&
        !d.post &&
        !d.mission &&
        !d.task?.manual &&
        !d.task?.route &&
        d.rest === undefined,
    )
    if (dots.length && !worship) {
      if (!free.length) return { ...result, issue: 'No free worker for prayer' }
      order('assign', { actor: free[0].id, target: f.temple, confirm: true })
      worship = true
    }
    if (typeof choice === 'number' && !hall && dots.length >= choice) {
      order('build', { type: 'hall', x: -75, y: 35 })
      hall = own().find((e) => e.type === 'hall')
    }
    if (hall?.built && !assigned) {
      result.hall ??= time
      if (free.length >= 2) {
        for (const d of free.slice(0, 2)) order('assign', { actor: d.id, target: hall.id, confirm: true })
        order('research', { id: 'copper', target: hall.id })
        assigned = true
      }
    }
    if (f.levels.copper && result.researched === undefined) {
      result.researched = time
      if (!own().some((e) => e.type === 'copperPlant')) order('build', { type: 'copperPlant', x: -96, y: -34 })
    }
    if (result.issue) return result
    if (stored(w, 'Cu')) {
      result.copper = time
      return result
    }
    step(w, 5)
    yield
  }
  return { ...result, issue: 'Not reached within 10 minutes' }
}

interface Trial {
  tick: number
  target: string
  birth?: OpeningResult
  project?: OpeningResult
}
const trials = new WeakMap<World, Trial>()
export function compareOpening(w: World, target: string, update: () => void) {
  const trial: Trial = { tick: w.tick, target }
  trials.set(w, trial)
  // Clone both branches before returning to the UI. Run in small slices so
  // opening a forecast on a phone does not freeze input or the live clock.
  const snapshot = structuredClone(w)
  const birth = projectOpening(snapshot, target, 'birth')
  const project = projectOpening(snapshot, target, 'project')
  function run() {
    if (trials.get(w) !== trial) return
    const end = performance.now() + 6
    do {
      const result = trial.birth ? project.next() : birth.next()
      if (result.done) {
        if (!trial.birth) trial.birth = result.value
        else {
          trial.project = result.value
          update()
          return
        }
      }
    } while (performance.now() < end)
    setTimeout(run, 0)
  }
  run()
}

export function openingComparison(w: World, hall: Entity) {
  const trial = trials.get(w)
  const same = trial?.target === hall.id
  const busy = same && !trial.project
  const row = (name: string, r: OpeningResult) => {
    const time = (t?: number) => (t === undefined ? 'unknown' : Math.ceil(t) + 's')
    return (
      '<small><strong>' +
      name +
      '</strong> · Hall ' +
      time(r.hall) +
      ' · Sixth birth ' +
      time(r.sixth) +
      ' · First copper ' +
      time(r.copper) +
      (r.issue ? ' · ' + esc(r.issue) : '') +
      '</small>'
    )
  }
  return (
    '<div class="row">' +
    btn(busy ? 'Comparing…' : 'Compare sixth birth and copper', 'compareOpening', { target: hall.id }, '', busy) +
    '</div>' +
    (same && trial.birth && trial.project
      ? '<small>Estimated time from ' +
        (trial.tick / 20).toFixed(1) +
        's · assumes first worker prays, two workers study copper and a processor fits at −96, −34.</small>' +
        row('Birth first', trial.birth) +
        row('Hall first', trial.project)
      : '')
  )
}
