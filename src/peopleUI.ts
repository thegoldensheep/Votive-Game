import { actionIssue } from './assignmentRules'
import { actionLabel } from './assignmentSuggestions'
import { openSeat, queueRole } from './education'
import { readyCrew } from './campaign'
import {
  beds,
  maxEnergy,
  nextHome,
  restCoverage,
  restRange,
  restSlots,
  shiftForecast,
  sleepTicks,
  spareService,
  uncoveredBed,
  vacantBeds,
} from './energy'
import { faithMana } from './faith'
import { supplied } from './frontier'
import { walkingArrival } from './gates'
import { buildings, goods, schools, spawnIron, spawnMana } from './data'
import { dist, live, type AssignmentAction, type Entity, type Point, type World } from './model'
import { btn, esc, nav, attr } from './ui'

const residents = (w: World) => live(w, 'p').filter((d) => d.kind === 'dot')
const seconds = (ticks: number) => Number((ticks / 20).toFixed(2)) + 's'

function duty(w: World, d: Entity) {
  const task = d.task,
    target = task?.target && w.entities[task.target]
  const entries = [
    d.training ? d.training.course + ' class' : '',
    d.mission ? d.mission + ' mission' : '',
    d.career === 'porter' ? 'Porter collection' : d.career === 'engineer' ? 'Engineer press' : '',
    d.dotType === 'faith' && d.post === w.factions.p.temple ? 'Prayer +' + faithMana(d) + ' mana/s' : '',
    target ? (task?.good ? goods[task.good] + ' → ' : '') + target.name : '',
    d.restPath || '',
  ].filter(Boolean)
  return entries.join(' · ') || d.status
}

// Rank only scheduled obligations. A contract or a press deadline takes
// precedence over predicted next activity on an otherwise idle shift.
function deadline(w: World, d: Entity) {
  const work = w.factions.p.work
  const target = d.task?.target
  const site = Object.values(work?.sites ?? {}).find((s) => s.id === target)
  const cycle = work?.cycle
  const press = cycle?.parts.some((p) => p.crew.includes(d.id) || work?.sites[p.site] === site)
  const job = work?.jobs.find((j) => j.crew.includes(d.id) || work.sites[j.site] === site)
  return (
    job?.deadline ??
    (press && cycle
      ? cycle.start + 2400
      : d.task || d.post || d.training
        ? w.tick + (d.energy ?? maxEnergy(d, w))
        : Infinity)
  )
}

export function nextShift(w: World, d: Entity, covered = restCoverage(w).covered.has(d.id)) {
  if (d.infinite) return ''
  const shift = shiftForecast(w, d, covered)
  const extra = sleepTicks(d, w, true) - sleepTicks(d, w, false)
  const status = d.rest === undefined ? 'Continuous duty · next wake in ~' : 'Wakes in ~'
  return (
    '<small>' +
    esc(duty(w, d)) +
    ' · ' +
    status +
    seconds(shift.wake - w.tick) +
    ' · ' +
    shift.productive.toFixed(1) +
    's active/min near this post' +
    (d.rest !== undefined && d.rest >= 0 ? ' · current sleep fixed' : '') +
    (!covered ? ' · +' + seconds(extra) + ' next sleep' : '') +
    '</small>'
  )
}

export function restPanel(w: World, b: Entity) {
  if (b.fit !== 'retreat' && b.fit !== 'waystation') return ''
  const dots = residents(w)
    .sort((a, b) => a.born - b.born)
    .slice(buildings.temple.beds)
  const { covered, loads } = restCoverage(w)
  const taken = new Set(live(w, 'p').map((e) => e.restResident))
  const nearby = dots
    .filter((d) => !d.infinite && dist(b, w.entities[d.home]) <= restRange)
    .sort((a, b) => deadline(w, a) - deadline(w, b) || a.id.localeCompare(b.id))
  const current = b.restResident && w.entities[b.restResident]
  const rows = nearby
    .map((d) => {
      const active = b.restResident === d.id
      const next = restCoverage(w, { facility: b.id, resident: active ? '' : d.id }).covered
      const displaced = dots.filter((other) => covered.has(other.id) && !next.has(other.id))
      const gains = dots.filter((other) => !covered.has(other.id) && next.has(other.id))
      const change = (worker: Entity, loss: boolean) =>
        '<small' +
        (loss ? ' class="warn"' : '') +
        '>' +
        esc(worker.name) +
        ' · ' +
        (loss ? 'loses ' : 'gains ') +
        seconds(sleepTicks(worker, w, true) - sleepTicks(worker, w, false)) +
        ' of work next shift · ' +
        esc(duty(w, worker)) +
        '</small>'
      return (
        '<div class="card"><div class="between">' +
        nav(d.name, 'inspect', d.id) +
        btn(
          active ? 'Remove priority' : taken.has(d.id) ? 'Reserved elsewhere' : 'Reserve next slot',
          'restPolicy',
          { target: b.id, resident: active ? '' : d.id },
          '',
          !active && taken.has(d.id),
        ) +
        '</div>' +
        nextShift(w, d, covered.has(d.id)) +
        (active || !taken.has(d.id)
          ? gains.map((a) => change(a, false)).join('') + displaced.map((a) => change(a, true)).join('')
          : '') +
        '</div>'
      )
    })
    .join('')
  return (
    '<section class="card"><h4>Rest priority · ' +
    (loads.get(b.id) ?? 0) +
    '/' +
    restSlots +
    '</h4>' +
    (current ? '<strong>Reserved for ' + esc(current.name) + '</strong>' : '') +
    (!supplied(w, b)
      ? '<small class="warn">Priority resumes when local iron arrives.</small>' + nav('Supply Waystation', 'network')
      : '') +
    '<small>One resident within ' +
    restRange +
    ' units takes priority before distance. The first six keep Temple service.</small>' +
    (rows ? '<details><summary>Compare ' + nearby.length + ' nearby residents</summary>' + rows + '</details>' : '') +
    '</section>'
  )
}

// Each resident belongs to exactly one labor bucket. Use the same eligibility
// as district orders, including workers whose automatic work is interruptible.
export function workforce(w: World) {
  const available = new Set(readyCrew(w))
  const buckets = { free: 0, dispatch: 0, building: 0, resting: 0, other: 0 }
  const reasons = new Map<string, string>()
  for (const d of residents(w)) {
    const bucket =
      d.rest !== undefined
        ? 'resting'
        : d.mission || d.task?.route || d.task?.kind === 'unload'
          ? 'dispatch'
          : d.task?.kind === 'assist'
            ? 'building'
            : available.has(d)
              ? 'free'
              : 'other'
    buckets[bucket]++
    if (!available.has(d))
      reasons.set(
        d.id,
        bucket === 'resting'
          ? 'resting'
          : d.mission
            ? 'district duty'
            : d.training
              ? 'in class'
              : d.conversion
                ? 'converting'
                : d.assignment
                  ? 'assignment'
                  : d.task?.route || d.task?.quantity
                    ? 'shipment'
                    : d.task?.manual
                      ? 'manual order'
                      : d.dotType !== 'worker'
                        ? d.dotType
                        : 'occupied or carrying cargo',
      )
  }
  return { buckets, reasons, eligible: available.size }
}

export function workforceCosts(w: World, requested = 2) {
  const available = readyCrew(w).length
  const low = w.factions.p.network?.routes.filter((r) => r.priority === 1 && !r.suspended) ?? []
  const label =
    available >= requested
      ? available - requested + ' eligible workers left'
      : 'Need ' + (requested - available) + ' more free workers'
  return (
    '<small>' +
    available +
    ' eligible · ' +
    requested +
    ' needed · ' +
    label +
    '</small>' +
    (low.length
      ? '<details><summary>Free low-priority carriers</summary><small>Loaded deliveries finish first.</small>' +
        low
          .map((r) =>
            btn('Suspend ' + goods[r.good] + ' → ' + w.entities[r.target].name, 'networkGroup', {
              ids: [r.id],
              suspended: true,
            }),
          )
          .join('') +
        nav('Choose several lines', 'network') +
        '</details>'
      : '')
  )
}

export function housingScenario(w: World, b: Entity, fit: 'retreat' | 'tenement') {
  // Only this residence changes. The preview reads shared neighbors but
  // never mutates them or reassigns an existing home or sleep countdown.
  const house = { ...b, fit, upgraded: fit === 'tenement' }
  const copy = { ...w, entities: { ...w.entities, [b.id]: house } }
  const before = restCoverage(w).covered,
    after = restCoverage(copy).covered
  const changes = residents(w)
    .filter((d) => !d.infinite)
    .map((d) => ({
      d,
      saved: sleepTicks(d, w, !before.has(d.id)) - sleepTicks(d, copy, !after.has(d.id)),
    }))
    .filter((r) => r.saved)
  const next = copy.entities[nextHome(copy)]
  return { beds: beds(house), next, served: !!next && !uncoveredBed(copy, residents(copy).length), changes }
}

export function housingComparison(w: World, b: Entity) {
  if (b.fit || b.upgrading || b.upgraded) return ''
  return (
    '<div class="card"><h4>Compare housing</h4>' +
    (['retreat', 'tenement'] as const)
      .map((fit) => {
        const result = housingScenario(w, b, fit)
        return (
          '<strong>' +
          (fit === 'retreat' ? 'Retreat' : 'Tenement') +
          ' · ' +
          result.beds +
          ' beds</strong>' +
          '<small>' +
          (result.next
            ? 'Next home · ' + esc(result.next.name) + (result.served ? ' · covered' : ' · +25% sleep')
            : 'No open bed') +
          '</small>' +
          (result.changes.length
            ? result.changes
                .map(
                  ({ d, saved }) =>
                    '<small>' +
                    esc(d.name) +
                    ' · ' +
                    (saved > 0 ? 'gains ' : 'loses ') +
                    seconds(Math.abs(saved)) +
                    ' next shift</small>',
                )
                .join('')
            : '<small>Existing residents keep their sleep duration.</small>')
        )
      })
      .join('') +
    '<small>Current residents stay put. Sleep already underway is unchanged.</small></div>'
  )
}

export function placementService(w: World, point: Point) {
  const slots = spareService(w, point)
  const local = live(w, 'p').filter((b) => b.fit === 'waystation' && b.frontier && dist(b, point) <= restRange)
  const waypoint = local.find((b) => !supplied(w, b))
  return (
    '<small>Rest · ' +
    slots +
    ' spare places' +
    (!slots ? ' · +25% sleep. Try the marked area or a Retreat.' : '') +
    '</small>' +
    (local.length ? '<small>Each frontier Waystation needs 1 local iron every 120s to maintain service.</small>' : '') +
    (!slots && waypoint ? nav('Supply ' + waypoint.name, 'network') : '')
  )
}

export function porterWarning(w: World, d: Entity) {
  if (d.career !== 'porter') return ''
  const lines =
    w.factions.p.network?.routes.filter(
      (r) =>
        !r.suspended &&
        dist(d, w.entities[r.source]) <= restRange &&
        !residents(w).some(
          (other) => other !== d && other.career === 'porter' && dist(other, w.entities[r.source]) <= restRange,
        ),
    ) ?? []
  return lines.length
    ? '<small class="warn">Only nearby Porter for ' +
        lines.map((r) => esc(w.entities[r.target].name)).join(', ') +
        '</small>'
    : ''
}

// Test replacement endpoints against the same rules as the assignment editor.
// Keep the worker's other actions and the surviving end of a haul intact.
function alternatives(w: World, d: Entity, missing: AssignmentAction, buildings: Entity[]) {
  const area = { ...d.assignment!, actions: d.assignment!.actions.filter((a) => a !== missing) }
  return buildings.filter((b) => {
    const copy = { ...missing }
    delete copy.missing
    if ('source' in copy && !w.entities[copy.source]) copy.source = b.id
    else if ('target' in copy && !w.entities[copy.target]) copy.target = b.id
    else if ('post' in copy && !w.entities[copy.post]) copy.post = b.id
    else return false
    return !actionIssue(w, d, area, copy)
  })
}

export function peopleOverview(w: World) {
  const f = w.factions.p,
    dots = residents(w),
    { covered } = restCoverage(w)
  const { buckets: b, eligible, reasons } = workforce(w)
  const groups = new Map<string, string[]>()
  const buildings = live(w, 'p').filter((e) => e.kind === 'building')
  const places = buildings.filter((e) => e.built)
  for (const d of dots) {
    function problem(label: string, options: Entity[], hint: string) {
      const nearest = options.sort((a, b) => dist(d, a) - dist(d, b))[0]
      const delay = nearest ? ' · ~' + seconds(walkingArrival(w, d, nearest).ticks) + ' away' : ''
      const row =
        '<div class="card"><div class="row">' +
        nav(d.name, 'inspect', d.id) +
        (nearest ? nav(nearest.name, 'inspect', nearest.id) : '') +
        '</div><small>' +
        esc(hint) +
        delay +
        '</small>' +
        nextShift(w, d, covered.has(d.id)) +
        '</div>'
      groups.set(label, [...(groups.get(label) ?? []), row])
    }
    if (f.displaced?.homes.includes(d.id)) {
      const vacant = new Set(vacantBeds(w))
      problem(
        'Restore a home',
        places.filter((e) => vacant.has(e.id)),
        'Build a house or add beds',
      )
    }
    const job = f.displaced?.jobs.find((j) => j.dot === d.id)
    if (job)
      problem(
        'Restore a post',
        places.filter(
          (e) =>
            openSeat(w, e, d) !== undefined &&
            (d.dotType === 'scientist' ? e.type === 'hall' && e.branch === job.branch : e.type === 'station'),
        ),
        'Replace the lost post or reassign',
      )
    if (f.displaced?.classes.includes(d.id))
      problem(
        'Restore a class',
        places.filter((e) => schools[e.type] === queueRole(d, d.training?.course) && openSeat(w, e, d) !== undefined),
        'Restore a compatible school',
      )
    for (const action of d.assignment?.actions ?? []) {
      if (!action.missing) continue
      const options = alternatives(w, d, action, buildings)
      problem(
        'Repair assignment',
        options,
        actionLabel(w, action) + (options.length ? ' · edit to replace' : ' · no eligible replacement in range'),
      )
    }
    if (!d.infinite && !covered.has(d.id)) {
      const stops = places.filter(
        (e) => (e.fit === 'retreat' || e.fit === 'waystation') && dist(w.entities[d.home], e) <= restRange,
      )
      problem(
        'Restore rest coverage',
        stops,
        stops.some((e) => !supplied(w, e))
          ? 'Restore local iron supply'
          : stops.length
            ? 'Reserve a service slot or reassign'
            : 'Add a Retreat or Waystation near home',
      )
    }
  }
  return (
    '<section class="card"><h4>Labor and rest</h4><small>' +
    b.dispatch +
    ' dispatched · ' +
    b.building +
    ' building · ' +
    b.resting +
    ' resting · ' +
    b.free +
    ' free · ' +
    b.other +
    ' other</small>' +
    '<small>' +
    eligible +
    ' eligible for new district duties, including interruptible work</small>' +
    (reasons.size
      ? '<details><summary>Unavailable workers</summary>' +
        dots
          .filter((d) => reasons.has(d.id))
          .map((d) => '<small>' + esc(d.name) + ' · ' + esc(reasons.get(d.id)) + '</small>')
          .join('') +
        '</details>'
      : '') +
    '<button role="switch" aria-checked="' +
    !!f.coveredBirths +
    '" ' +
    attr('coveredBirths', { enabled: !f.coveredBirths }) +
    '>Auto-spawn with covered beds only · ' +
    (f.coveredBirths ? 'On' : 'Off') +
    '</button><small>After the first six. Manual births and replacement workers remain available.</small>' +
    birthCommitment(w) +
    '</section>' +
    [...groups]
      .map(
        ([label, rows]) =>
          '<details class="card"><summary>' + label + ' · ' + rows.length + '</summary>' + rows.join('') + '</details>',
      )
      .join('')
  )
}

export function birthCommitment(w: World, includeCost = true) {
  const next = w.entities[nextHome(w)]
  if (!next) return '<small>No vacant bed</small>'
  const uncovered = uncoveredBed(w, residents(w).length)
  const child = { ...w.entities[w.factions.p.god], home: next.id, dotType: 'worker' as const, growth: undefined }
  const cost = includeCost ? spawnIron + ' iron · ' + spawnMana + ' mana · ' : ''
  return (
    '<small>Next birth · ' +
    cost +
    esc(next.name) +
    ' · ' +
    seconds(sleepTicks(child, w, uncovered)) +
    ' sleep' +
    (uncovered ? ' (+25%)' : '') +
    '</small>'
  )
}
