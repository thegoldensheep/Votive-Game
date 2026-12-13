import { dist, type AssignmentAction, type AssignmentArea, type Entity, type Good, type World } from './model'
import { goods, processors, products, serviceRadius } from './data'
import { science } from './curriculum'
import { assignmentSeat } from './education'
import { accepts, prerequisite, price, requirement } from './projectQueue'
import { activeSite, options, siteCost, siteLevel, upgradeLimit } from './construction'
import { available, isPlant, operational, recipe, storageCapacity } from './production'
import { canMine } from './economy'

const id = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-z0-9_,.:-]{1,128}$/i.test(v) && !(v in Object.prototype)
const item = (v: unknown): v is Good => typeof v === 'string' && v !== 'N' && Object.hasOwn(goods, v)
const siteFields = ['target', 'upgrade', 'tier']
const fields: Record<AssignmentAction['kind'], string[]> = {
  mine: ['resource'],
  deliver: ['good', 'site', ...siteFields],
  haul: ['source', 'good', 'site', ...siteFields],
  build: siteFields,
  research: ['post', 'project', 'tier'],
  hallDuty: ['post'],
  pray: ['post'],
  stationDuty: ['post'],
  resupply: ['post', 'source', 'good'],
}

export function inArea(area: Pick<AssignmentArea, 'center' | 'radius'>, e: Entity) {
  return !e.dead && (e.owner === 'p' || e.seen) && dist(area.center, e) <= area.radius
}

function shape(a: AssignmentAction, stored: boolean) {
  if (!a || !id(a.id) || typeof a.kind !== 'string' || !Object.hasOwn(fields, a.kind)) return false
  const allowed = fields[a.kind]
  if (Object.keys(a).some((k) => !['id', 'kind', 'completed', 'missing', ...allowed].includes(k))) return false
  if (a.missing !== undefined && (!stored || typeof a.missing !== 'string' || !a.missing || a.missing.length > 150)) return false
  if (a.completed !== undefined && (!stored || a.completed !== true ||
    !(a.kind === 'research' || a.kind === 'build' || ('site' in a && a.site)))) return false
  for (const key of ['source', 'target', 'post', 'resource'] as const)
    if (allowed.includes(key) && !id((a as Record<string, unknown>)[key])) return false
  if (allowed.includes('good') && !('good' in a && item(a.good))) return false
  if (a.kind === 'research') return id(a.project) && Object.hasOwn(science, a.project) &&
    Number.isInteger(a.tier) && a.tier > 0 && a.tier <= science[a.project].costs.length
  if ('site' in a && a.site !== undefined && typeof a.site !== 'boolean') return false
  if ('target' in a && (a.upgrade !== undefined || a.tier !== undefined))
    return (a.kind === 'build' || !!a.site) && id(a.upgrade) && Number.isInteger(a.tier) &&
      a.tier! > 0 && a.tier! <= upgradeLimit(a.upgrade)
  return true
}

// A cycle can contain more than two storehouses. Follow only this good's
// directed edges, since a processor can legitimately return a different good.
function cycles(area: AssignmentArea, a: Extract<AssignmentAction, { kind: 'haul' }>) {
  const reached = new Set([a.target])
  for (const start of reached) {
    if (start === a.source) return true
    for (const leg of area.actions)
      if (leg.kind === 'haul' && leg.source === start && leg.good === a.good) reached.add(leg.target)
  }
  return false
}

function sourceIssue(b: Entity, good: Good, stored: boolean) {
  if (storageCapacity(b)) {
    if (stored || !b.dedicated || b.dedicated === good) return ''
  } else if (isPlant(b)) {
    if (recipe(b).output === good || available(b, good)) return ''
    // A finished transmutation may have switched back to the base recipe.
    if (stored && (products[processors[b.type]] === good ||
      (b.type === 'ironPlant' && ['Cu', 'Orange', 'Purple', 'Lime'].includes(good)))) return ''
  }
  return 'Choose a source of ' + goods[good]
}

function postIssue(w: World, d: Entity, a: Extract<AssignmentAction, { post: string }>, stored: boolean) {
  const post = w.entities[a.post]
  const role = d.dotType
  const compatible = a.kind === 'pray' ? role === 'faith' && a.post === w.factions.p.temple :
    a.kind === 'stationDuty' || a.kind === 'resupply'
      ? (role === 'faith' || (role === 'military' && a.kind === 'stationDuty')) &&
        (!post || (post.type === 'station' && (role !== 'faith' || post.improvements?.outpost)))
      : role === 'scientist' && (!post || post.type === 'hall')
  if (!compatible) return 'This dot cannot perform that duty'
  if (!stored && post?.unitOrder) return 'Recall this station’s unit first'
  if (post && !stored && assignmentSeat(w, post, d) === undefined) return 'No open seat at this post'
  if (a.kind === 'research' && post) {
    const f = w.factions.p
    const def = science[a.project]
    const rank = f.levels[a.project] ?? 0
    if (a.completed) return rank >= a.tier ? '' : 'Unfinished research tier'
    if (!accepts(post, def.branch)) return 'Choose a compatible Science Hall'
    if (a.tier !== rank + 1) return 'Choose the next research tier'
    const { level, age } = requirement(f, a.project, def)
    if (d.level < level) return 'Scientist level too low'
    if (price(w, a.project, level)) return 'Unlock this tier with crystals first'
    return prerequisite(f, a.project, def, age)
  }
  if (a.kind === 'resupply') {
    if (a.good !== 'Purple' && a.good !== 'Lime') return 'Choose Purple or Lime crystals'
    const source = w.entities[a.source]
    if (source && post && dist(source, post) > serviceRadius) return 'Outside station range'
    if (source) return sourceIssue(source, a.good, stored)
  }
  return ''
}

function sameAction(a: AssignmentAction, b: AssignmentAction) {
  if (a.kind !== b.kind) return false
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>
  return fields[a.kind].every((key) => key === 'site' ? !!left.site === !!right.site : left[key] === right[key])
}

// Editing an unrelated action must not strand an in-transit shipment.
// Matching by route (rather than by UI ID alone) also handles remove/re-add.
export function retainedHaul(d: Entity, area: AssignmentArea) {
  const active = d.assignment?.actions.find((a) => a.id === d.assignment?.activeActionId)
  if (active?.kind !== 'haul' || !d.inv[active.good] || !d.task || d.task.source) return
  return area.actions.find((a) => sameAction(a, active) && !a.missing && !a.completed)
}

// The editor tests additions against the other actions. Saves may contain
// completed work or temporarily incompatible recipes, never a wider radius.
export function actionIssue(w: World, d: Entity, area: AssignmentArea, a: AssignmentAction, stored = false): string {
  if (!shape(a, stored)) return 'Choose a valid assignment action'
  if (area.actions.length >= 10) return 'All 10 action slots are filled'
  for (const other of area.actions) {
    if (other.id === a.id || sameAction(other, a)) return 'Already added'
    if ('post' in other && 'post' in a && other.post !== a.post) return 'Choose one post per assignment'
  }
  if (a.kind === 'mine') {
    if (d.dotType !== 'worker') return 'Only workers can mine'
    const deposit = w.entities[a.resource]
    if (!deposit || !inArea(area, deposit) || a.missing) return 'Choose a deposit inside the circle'
    return canMine(w, deposit)
  }
  const ids = ['post' in a ? a.post : a.target]
  if ('source' in a) ids.push(a.source)
  if (ids.some((key) => !w.entities[key]) !== !!a.missing) return 'Missing assignment target'
  for (const key of ids) {
    const b = w.entities[key]
    if (!b) continue
    if (b.kind !== 'building' || b.owner !== 'p' || !inArea(area, b)) return 'Choose a building inside the circle'
    if (!b.built && !('target' in a && key === a.target && (a.kind === 'build' || a.site)))
      return 'Choose a completed building'
  }
  if ('post' in a) return postIssue(w, d, a, stored)
  if (d.dotType !== 'worker') return 'Only workers can perform this action'
  if (a.kind === 'haul') {
    if (cycles(area, a)) return 'Avoid circular delivery routes'
    const source = w.entities[a.source]
    const issue = source && sourceIssue(source, a.good, stored)
    if (issue) return issue
  }
  const b = w.entities[a.target]
  if (!b) return ''
  if (a.kind === 'build' || a.site) {
    if (a.upgrade && !options(b).includes(a.upgrade)) return 'Invalid upgrade'
    if (a.completed) return b.built ? '' : 'Unfinished construction'
    if (!activeSite(b) || b.upgrade !== a.upgrade ||
        (a.upgrade && a.tier !== (b.improvements?.[a.upgrade] ?? 0) + 1)) return 'Choose the current construction project'
    if (a.kind === 'build') return d.level >= siteLevel(b) ? '' : 'Builder level too low'
    return siteCost(b)[a.good] ? '' : 'This project does not use that material'
  }
  if (!operational(b)) return 'Choose a completed building'
  const dedicated = b.dedicated ?? b.pending
  if (storageCapacity(b) && (stored || !dedicated || dedicated === a.good)) return ''
  if (isPlant(b)) {
    if (recipe(b).input === a.good) return ''
    if (stored && (processors[b.type] === a.good ||
      (b.type === 'ironPlant' && (a.good === 'Fe' || a.good === 'Cu')))) return ''
  }
  return 'This building does not accept ' + goods[a.good]
}

export function assignmentIssue(w: World, d: Entity, area: AssignmentArea, stored = false): string {
  if (!d || d.kind !== 'dot' || d.owner !== 'p' || d.dead) return 'Choose one of your dots'
  const { center, radius, actions } = area
  if (!center || !Number.isFinite(center.x) || !Number.isFinite(center.y) ||
      Math.max(Math.abs(center.x), Math.abs(center.y)) >= 1e12 ||
      !Number.isInteger(radius) || radius < 25 || radius > 300 || radius % 5) return 'Choose a valid assignment area'
  if (!Array.isArray(actions) || !actions.length || actions.length > 10) return 'Choose 1 to 10 actions'
  const checked: AssignmentAction[] = []
  for (const a of actions) {
    const issue = actionIssue(w, d, { center, radius, actions: checked }, a, stored)
    if (issue) return issue
    checked.push(a)
  }
  return ''
}
