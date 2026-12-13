import { disconnectHub } from './network'
import { goods, schools } from './data'
import { buildingsPlural } from './notices'
import { science } from './curriculum'
import { canEnroll, nextCourse, openSeat, queueRole, release, send, staff } from './education'
import { pruneRest, vacantBeds } from './energy'
import { invalidate, live, log, type Entity, type Faction, type World } from './model'
import { contents, operational, refreshPledges, room, storageCapacity } from './production'
import { accepts, trimScientistQueue } from './projectQueue'
import { releaseWing } from './outpost'

// Plan all moves against private inventories before touching the world. Use
// restricted stores first so a flexible slot stays free for unmatched stock.
export function deletionPlan(w: World, b?: Entity) {
  const stock = new Map<Entity, Entity['inv']>()
  if (!b || b.kind !== 'building' || b.dead || b.owner !== 'p' || b.type === 'temple')
    return { stock, issue: 'Choose one of your buildings other than the Temple.' }
  const own = live(w, 'p')
  if (b.type === 'station' && (b.unitOrder || own.some((d) => d.post === b.id &&
    (d.deployed || d.inBattle || d.patrol || d.returningHome || d.mission))))
    return { stock, issue: 'Recall this unit and wait for everyone to return before deleting the station.' }

  const restricted = (e: Entity) => Number(!!(e.dedicated || e.pending))
  const stores = own.filter((e) => e !== b && !e.frontier && operational(e) && storageCapacity(e))
    .sort((a, b) => restricted(b) - restricted(a))
  for (const inv of [b.inv, b.materials ?? {}]) {
    for (const g of contents(inv)) {
      let left = inv[g]!
      for (const store of stores) {
        if (!left) break
        const target = stock.get(store) ?? { ...store.inv }
        const count = Math.min(left, room({ ...store, inv: target }, g))
        if (!count) continue
        target[g] = (target[g] ?? 0) + count
        left -= count
        stock.set(store, target)
      }
      if (left) return { stock, issue: 'Free up storage for ' + left + ' × ' + goods[g] + ' before deleting.' }
    }
  }
  return { stock, issue: '' }
}

type VacatedJob = NonNullable<Faction['displaced']>['jobs'][number]

function replaceJob(w: World, buildings: Entity[], job: VacatedJob) {
  const d = w.entities[job.dot]
  const type = d.dotType === 'scientist' ? 'hall' : 'station'
  const matches = buildings.filter((b) => b.type === type)
    .sort((a, b) => Number(b.branch === job.branch) - Number(a.branch === job.branch))
  for (const post of matches) {
    const seat = openSeat(w, post, d)
    if (seat === undefined) continue
    const override = job.override && accepts(post, science[job.override].branch) ? job.override : undefined
    if (d.post && d.training) {
      // A student may lose a job and a classroom independently. Reserve the
      // replacement job until graduation, including the special Faith seats.
      Object.assign(d.training, { post: post.id, seat, override, reserved: true })
    } else {
      send(d, post, seat)
      if (override) d.override = override
    }
    if (d.dotType === 'scientist') trimScientistQueue(w, d)
    return true
  }
  return false
}

// Run at the points where vacancies open, before ordinary admissions and
// auto-spawn. A full school or a missing wing never stalls unrelated requests.
export function restoreDisplaced(w: World) {
  const f = w.factions.p
  const q = f.displaced
  if (!q) return
  if (q.homes.length) {
    const beds = vacantBeds(w)
    const moving = q.homes.splice(0, beds.length)
    moving.forEach((id, i) => { w.entities[id].home = beds[i] })
    if (moving.length) pruneRest(w)
  }
  if (q.classes.length || q.jobs.length) {
    const buildings = live(w, f.id).filter(operational)
    for (const id of q.classes) {
      const d = w.entities[id]
      if (!canEnroll(d)) continue
      const course = d.training!.course
      const role = queueRole(d, course)
      const school = buildings.find((b) => schools[b.type] === role && openSeat(w, b, d) !== undefined)
      if (school) staff(w, f, 'assign', { actor: id, target: school.id, course })
    }
    q.jobs = q.jobs.filter((job) => !replaceJob(w, buildings, job))
  }
  if (!q.jobs.length && !q.classes.length && !q.homes.length) delete f.displaced
}

// Retain the player's exact routes for repair. Even after pickup (when task.source
// is gone), deleting an endpoint must cancel that trip without dropping cargo.
function loseAssignmentTarget(w: World, d: Entity, b: Entity) {
  const assignment = d.assignment!
  for (const a of assignment.actions) {
    if (!(('post' in a && a.post === b.id) || ('target' in a && a.target === b.id) ||
      ('source' in a && a.source === b.id))) continue
    a.missing ??= (b.name || b.type).slice(0, 150)
    if (assignment.activeActionId !== a.id) continue
    delete assignment.activeActionId
    if (d.task) delete assignment.arriving
    delete d.task
    if (d.rest === undefined) d.status = 'Assignment target missing'
  }
  if (assignment.postId !== b.id) return
  delete assignment.postId
  delete assignment.arriving
  if (d.dotType === 'faith') releaseWing(d)
  const status = d.status
  release(d)
  if (d.dotType === 'scientist') trimScientistQueue(w, d)
  d.status = d.rest === undefined ? 'Assignment needs a replacement post' : status
}

export function deleteBuilding(w: World, target: unknown, confirm: unknown) {
  const b = typeof target === 'string' ? w.entities[target] : undefined
  const { issue, stock } = deletionPlan(w, b)
  if (!b || issue) return issue
  if (confirm !== true) return 'Confirm deletion of ' + b.name
  const f = w.factions.p
  const q = f.displaced ??= { homes: [], classes: [], jobs: [] }
  for (const [store, inv] of stock) store.inv = inv
  for (const d of Object.values(w.entities)) {
    if (d.kind === 'dot' && d.home === b.id) {
      d.home = f.temple
      if (!d.dead) q.homes.push(d.id)
    }
    if (d.craftStreak?.site === b.id) delete d.craftStreak
    if (d.advicePin === b.id) delete d.advicePin
    if (d.outputTarget?.destination === b.id) d.outputTarget.missing = true
    if (d.task?.source === b.id || d.task?.target === b.id) {
      delete d.task
      if (d.rest === undefined) d.status = 'Idle'
    }
    if (d.gathering === b.id) {
      delete d.gathering
      if (d.rest === undefined) d.status = 'Returning to station'
    }
    if (d.assignment) loseAssignmentTarget(w, d, b)
    const tr = d.training
    if (tr?.task?.source === b.id || tr?.task?.target === b.id) delete tr.task
    if (tr?.post === b.id) {
      if ((d.post && schools[w.entities[d.post].type]) || q.classes.includes(d.id))
        q.jobs.push({ dot: d.id, branch: b.branch, override: tr.override || undefined })
      delete tr.post
      delete tr.seat
      delete tr.override
      delete tr.reserved
      if (d.dotType === 'scientist') trimScientistQueue(w, d)
    }
    if (d.post !== b.id) continue
    if (schools[b.type]) q.classes.push(d.id)
    else {
      q.jobs.push({ dot: d.id, branch: b.branch, override: d.override || undefined })
      delete d.onDutyAt
      delete d.gathering
    }
    release(d)
    d.status = schools[b.type] ? 'Waiting for a classroom' : 'Waiting for a replacement post'
  }
  // Deleting the entity also discards only its own upgrades and local queues.
  disconnectHub(w, b.id)
  delete w.entities[b.id]
  invalidate(w)
  refreshPledges(w)
  for (const event of w.events) if (event.target === b.id) delete event.target
  if (f.focus) f.focus = f.focus.filter((e) => e.key !== 'site:' + b.id)
  restoreDisplaced(w)
  if (f.schoolQueue) f.schoolQueue = f.schoolQueue.filter((id) => nextCourse(w, w.entities[id]))
  const action = b.built ? 'deleted' : 'construction canceled'
  log(w, b.name + ' ' + action, undefined, 'info', {
    subjects: buildingsPlural(b), action: b.built ? 'deleted' : 'canceled during construction',
  })
  return ''
}
