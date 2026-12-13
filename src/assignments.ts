import { assignmentIssue, retainedHaul } from './assignmentRules'
import { science } from './curriculum'
import { goods, schools } from './data'
import { restoreDisplaced } from './displacement'
import { assignmentSeat, dequeue, release, send, transferWarning } from './education'
import { stationOf } from './military'
import { log, type AssignmentArea, type Entity, type World } from './model'
import { cancelRefill, releaseWing } from './outpost'
import { accepts, trimScientistQueue } from './projectQueue'

export function assignmentAvailability(w: World, d: Entity): string {
  if (!d || d.kind !== 'dot' || d.dead || d.owner !== w.factions.p.id) return 'Choose one of your dots'
  if (d.mission) return 'Wait for this dot to return from the district'
  if (d.conversion) return 'Wait for specialist training to finish'
  if (d.rest !== undefined) return 'Wait for this dot to finish resting'
  if (d.inBattle || d.deployed || d.patrol || d.returningHome || (d.post && w.entities[d.post]?.unitOrder))
    return 'Wait for this dot to return to its station'
  return ''
}

function assignedPost(w: World, area: AssignmentArea) {
  const action = area.actions.find((a) => 'post' in a)
  return action && w.entities[action.post]
}

function leavesWing(w: World, d: Entity, post: Entity) {
  if (d.dotType !== 'faith') return false
  const wing = stationOf(w, d)
  return wing ? wing !== post : !!w.factions.p.displaced?.jobs.some((j) => j.dot === d.id)
}

// Project progress belongs to the settlement. Keep the scientist's personal
// orders too, except for work the new hall cannot accept.
function afterTransfer(w: World, d: Entity, post: Entity) {
  const pending = w.factions.p.displaced?.jobs.find((j) => j.dot === d.id)
  const override = d.override ?? d.training?.override ?? pending?.override
  const preview = { ...d, post: post.id, override: override && accepts(post, science[override].branch) ? override : undefined }
  trimScientistQueue(w, preview)
  const lost = (!!override && !preview.override) || (preview.projectQueue?.length ?? 0) < (d.projectQueue?.length ?? 0)
  return { override: preview.override, queue: preview.projectQueue, lost }
}

export function assignmentWarning(w: World, d: Entity, area: AssignmentArea): string {
  const notices: string[] = []
  const post = assignedPost(w, area)
  const f = w.factions.p
  if (d.post && schools[w.entities[d.post].type])
    notices.push('This pauses the class and keeps the progress already earned.')
  if (f.schoolQueue?.includes(d.id) || f.displaced?.classes.includes(d.id))
    notices.push('This gives up priority for a school seat.')
  if (d.task?.manual) notices.push('This replaces the current direct order.')
  const current = d.assignment?.actions.find((a) => a.id === d.assignment?.activeActionId)
  if (current?.kind === 'haul' && !retainedHaul(d, area) && d.inv[current.good] && !d.task?.source &&
      !area.actions.some((a) => a.kind === 'deliver' && a.good === current.good))
    notices.push('This interrupts the trip. Add a delivery for the ' + goods[current.good] + ' the dot is carrying.')
  if (post && post.id !== d.post) {
    const warning = transferWarning(w, d)
    if (warning) notices.push(warning)
    if (d.dotType === 'scientist' && afterTransfer(w, d, post).lost)
      notices.push('The new hall cannot accept some personal research orders. Those orders will be removed.')
    if (leavesWing(w, d, post))
      notices.push('This leaves the Faith wing. Unused crystals stay with the dot as cargo.')
  }
  return notices.join(' ')
}

// All checks, including seat availability and confirmation, precede changes.
// Paused orders may be replayed after another order changed the same dot.
export function cmdAssignment(w: World, type: string, p: any): string | undefined {
  if (type !== 'setAssignment' && type !== 'clearAssignment') return
  const d = typeof p.actor === 'string' ? w.entities[p.actor] : undefined
  if (!d) return 'Choose one of your dots'
  const unavailable = assignmentAvailability(w, d)
  if (unavailable) return unavailable
  if (d.assignment?.revision !== p.expectedRevision) return 'Assignment changed. Review it again.'
  if (type === 'clearAssignment') {
    if (!d.assignment) return 'This dot has no assignment'
    if (p.confirm !== true) return 'Confirm clearing all assigned actions'
    cancelRefill(d)
    delete d.assignment
    delete d.task
    if (!d.post) release(d)
    else {
      if (Object.values(d.inv).some(Boolean)) d.seated = false
      d.status = !d.seated ? 'Returning to post' : d.post === w.factions.p.temple ? 'Praying' :
        d.dotType === 'scientist' ? 'Researching' : 'On duty'
    }
    log(w, d.name + ' · Assignment cleared', d.id)
    return ''
  }

  const area: AssignmentArea = { center: p.center, radius: p.radius, actions: p.actions }
  const issue = assignmentIssue(w, d, area)
  if (issue) return issue
  const post = assignedPost(w, area)
  const seat = post && assignmentSeat(w, post, d)
  if (post && seat === undefined) return 'No open seat there'
  const warning = assignmentWarning(w, d, area)
  if (warning && p.confirm !== true) return 'Confirm assignment. ' + warning

  const f = w.factions.p
  const research = post && d.dotType === 'scientist' ? afterTransfer(w, d, post) : undefined
  if (post && leavesWing(w, d, post)) releaseWing(d)
  cancelRefill(d)
  delete d.onDutyAt
  dequeue(f, d.id)
  if (f.displaced) {
    f.displaced.classes = f.displaced.classes.filter((id) => id !== d.id)
    f.displaced.jobs = f.displaced.jobs.filter((job) => job.dot !== d.id)
  }
  if (d.training) {
    // Keep the paused course, never restore the superseded job on graduation.
    const { course, progress, reason } = d.training
    d.training = { course, progress, reason }
  }
  const shipment = retainedHaul(d, area)
  const center = { x: area.center.x, y: area.center.y }
  d.assignment = {
    revision: ++w.serial, center, radius: area.radius, actions: area.actions.map((a) => ({ ...a })),
  }
  if (post) {
    send(d, post, seat!)
    d.assignment.postId = post.id
    d.assignment.arriving = true
    if (research) {
      d.override = research.override
      d.projectQueue = research.queue
    }
  } else {
    release(d)
    if (shipment) {
      d.assignment.activeActionId = shipment.id
      d.assignment.arriving = true
    } else d.task = { kind: 'move', ...center }
  }
  d.status = 'Going to assignment center'
  restoreDisplaced(w)
  log(w, d.name + ' · Assignment saved', d.id)
  return ''
}
