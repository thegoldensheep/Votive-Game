import { actionIssue, inArea, retainedHaul } from './assignmentRules'
import { activeSite, needs, ready, siteCost, upgradeName } from './construction'
import { science } from './curriculum'
import { goods } from './data'
import { walkingSeconds } from './gates'
import { live, type AssignmentAction, type AssignmentArea, type Entity, type Good, type World } from './model'
import { available, contents, isPlant, operational, outputLimit, recipe, room, storageCapacity } from './production'
import { projectName } from './projectQueue'

// Storehouses already have names with numbers. Most other buildings share a
// name, so use their persistent serial instead of renumbering them on deletion.
export function targetName(w: World, id: string) {
  const e = w.entities[id]
  if (!e) return 'Missing target'
  if (e.kind === 'resource') return e.name + ' (' + Math.round(e.x) + ', ' + Math.round(e.y) + ')'
  if (e.kind === 'building' && e.type !== 'storehouse' && e.type !== 'temple')
    return e.name + ' #' + id.replace(/^e(?=\d+$)/, '')
  return e.name
}

export function actionLabel(w: World, a: AssignmentAction) {
  const name = (id: string) => a.missing && !w.entities[id] ? a.missing : targetName(w, id)
  const upgrade = 'upgrade' in a && a.upgrade && w.entities[a.target]
    ? upgradeName(w.entities[a.target], a.upgrade, a.tier) : ''
  switch (a.kind) {
    case 'mine': return 'Mine ' + name(a.resource).toLowerCase()
    case 'deliver':
    case 'haul': {
      const from = a.kind === 'haul' ? ' from ' + name(a.source) : ''
      return (from ? 'Haul ' : 'Deliver ') + goods[a.good].toLowerCase() + from + ' to ' + name(a.target) +
        (upgrade ? ' · ' + upgrade : a.site ? ' site' : '')
    }
    case 'build': return upgrade ? 'Install ' + upgrade + ' at ' + name(a.target) : 'Build ' + name(a.target)
    case 'research': return 'Research ' + projectName(a.project, a.tier - 1) + ' at ' + name(a.post)
    case 'hallDuty': return 'Follow projects at ' + name(a.post)
    case 'pray': return 'Pray at ' + name(a.post)
    case 'stationDuty': return 'Serve at ' + name(a.post)
    case 'resupply': return 'Restock ' + goods[a.good] + 's from ' + name(a.source) + ' for ' + name(a.post)
  }
}

type Suggestion = { action: AssignmentAction; reason: string }
type Link = Extract<AssignmentAction, { kind: 'haul' | 'deliver' }>
const isLink = (a: AssignmentAction): a is Link => a.kind === 'haul' || a.kind === 'deliver'
const active = (a: AssignmentAction) => !a.missing && !a.completed

export function assignmentHints(w: World, d: Entity, area: AssignmentArea): string[] {
  if (d.dotType !== 'worker') return []
  const actions = area.actions.filter(active)
  const links = actions.filter(isLink)
  const mined = new Set(actions.flatMap((a) => a.kind === 'mine' ? [w.entities[a.resource]?.type as Good] : []))
  const warnings = new Set<string>()
  const shipment = retainedHaul(d, area)
  for (const good of new Set([...mined, ...contents(d.inv).filter((g) => d.inv[g])])) {
    if (shipment?.kind === 'haul' && shipment.good === good && !mined.has(good)) continue
    if (!links.some((a) => a.kind === 'deliver' && a.good === good))
      warnings.add('No destination for ' + goods[good].toLowerCase() + '. This worker will wait when full.')
  }
  let complete = false
  for (const a of links) {
    if (a.kind === 'deliver' && !mined.has(a.good) && !d.inv[a.good])
      warnings.add('No source for ' + goods[a.good].toLowerCase() + '. This delivery needs carried cargo.')
    const plant = w.entities[a.target]
    if (!plant || !isPlant(plant) || a.site || recipe(plant).input !== a.good) continue
    const output = recipe(plant).output
    if (!links.some((l) => l.kind === 'haul' && l.source === a.target && l.good === output))
      warnings.add(targetName(w, a.target) + ' may fill up. Add a route for its output.')
    else if (a.kind === 'deliver' && mined.has(a.good)) complete = true
  }
  return !warnings.size && complete ? ['Complete production route'] : [...warnings]
}

const upgradeOf = (e: Entity) =>
  e.upgrade ? { upgrade: e.upgrade, tier: (e.improvements?.[e.upgrade] ?? 0) + 1 } : {}

// A click anchors suggestions to that object. After adding an action, follow
// its output instead, so each link can be added without hunting for the next.
export function suggestions(w: World, d: Entity, area: AssignmentArea, selected: string): Suggestion[] {
  const { actions, center } = area
  if (d.kind !== 'dot' || d.dead || d.owner !== 'p' || actions.length >= 10) return []
  const current = actions.filter(active)
  const last = current.at(-1)
  // A deleted endpoint can leave a lone broken haul. Anchor replacements at
  // the surviving endpoint, without silently changing the player's route.
  const broken = actions.find((a) => a.missing && a.kind === 'haul')
  const survivor = broken?.kind === 'haul' && (w.entities[broken.source] ? broken.source : broken.target)
  const anchor = selected || (last ? 'post' in last ? last.post : last.kind === 'mine' ? last.resource : last.target : survivor)
  const focus = anchor && w.entities[anchor]
  if (!focus || !inArea(area, focus)) return []

  const candidates: (Suggestion & { priority: number; travel: number; key: string })[] = []
  const used = new Set(actions.map((a) => a.id))
  let serial = 0
  function offer(action: AssignmentAction, priority: number, reason: string, from: Entity, to?: Entity) {
    do { action.id = 'a' + ++serial } while (used.has(action.id))
    if (actionIssue(w, d, area, action)) return
    const travel = walkingSeconds(w, { ...d, x: center.x, y: center.y }, from) +
      (to ? walkingSeconds(w, { ...d, x: from.x, y: from.y }, to) : 0)
    const key = [from.id, to?.id, action.kind, 'good' in action && action.good, 'project' in action && action.project].join('/')
    candidates.push({ action, priority, reason, travel, key })
  }

  const places = live(w, 'p').filter((e) => e.kind === 'building' && inArea(area, e))
  const links = current.filter(isLink)
  const mines = current.flatMap((a) => a.kind === 'mine' && w.entities[a.resource] ? [w.entities[a.resource]] : [])
  // Include future output and planned stocks. A temporarily empty machine is
  // still a useful source when planning a chain before starting production.
  function sourceGoods(b: Entity) {
    const stock = new Set(contents(b.inv).filter((g) => available(b, g)))
    if (isPlant(b)) stock.add(recipe(b).output)
    if (storageCapacity(b)) {
      const dedicated = b.dedicated ?? b.pending
      if (dedicated) stock.add(dedicated)
      for (const a of links) if (a.target === b.id && !a.site) stock.add(a.good)
    }
    return stock
  }

  function deliveries(target: Entity, source?: Entity, only?: Good) {
    const building = activeSite(target)
    const plant = operational(target) && isPlant(target)
    const inputs = new Set<Good>()
    if (plant) inputs.add(recipe(target).input)
    if (building) for (const g of contents(siteCost(target))) if (needs(target, g)) inputs.add(g)
    const stored = operational(target) && storageCapacity(target)
    if (!inputs.size && !stored) return
    if (source === target) return
    const materials = source ? sourceGoods(source) : new Set([
      ...inputs, ...mines.map((e) => e.type as Good), ...contents(d.inv).filter((g) => d.inv[g]),
    ])
    for (const good of materials) {
      if (only && good !== only) continue
      const mine = !source && mines.find((e) => e.type === good)
      const output = source && isPlant(source) && recipe(source).output === good
      const fed = output && links.some((a) => a.target === source.id && !a.site && a.good === recipe(source).input)
      const pickup = source ? available(source, good) : d.inv[good] ?? 0
      const base = source
        ? { kind: 'haul' as const, source: source.id }
        : { kind: 'deliver' as const }
      const route = { ...base, id: '', target: target.id, good }
      const start = source || mine || target
      const end = start === target ? undefined : target
      if (building && needs(target, good))
        offer({ ...route, site: true, ...upgradeOf(target) }, !source && pickup ? 1 : 3,
          'Supplies missing construction materials', start, end)
      const intake = plant && recipe(target).input === good
      if (!stored && !intake) continue
      const space = room(target, good)
      const blocked = output && pickup >= outputLimit
      const hungry = intake && (target.inv[good] ?? 0) < recipe(target).ratio
      let [rank, reason]: [number, string] =
        mine && intake ? [0, 'Connects your mining route to a processor'] :
        fed && !links.some((a) => a.kind === 'haul' && a.source === source.id && a.good === good)
          ? [0, 'Keeps your processor producing'] :
        !source && pickup ? [1, 'Unloads cargo already carried'] :
        blocked ? [2, 'Clears a full output buffer'] :
        hungry && pickup ? [2, 'Supplies the next batch'] :
        mine ? [4, 'Stores your mined material'] :
        output ? [4, 'Collects finished goods'] :
        intake ? [4, 'Supplies the processor'] : [5, 'Transfers stock between stores']
      if (!space) [rank, reason] = [rank + 5, 'Waits for free space']
      else if (source && !pickup && !fed) [rank, reason] = [rank + 1, 'Collects goods when available']
      offer(route, rank, reason, start, end)
    }
  }

  if (d.dotType === 'worker') {
    if (focus.kind === 'resource') {
      offer({ kind: 'mine', resource: focus.id, id: '' }, 4, 'Gather this material', focus)
      if (mines.includes(focus)) for (const b of places) deliveries(b, undefined, focus.type as Good)
    } else if (focus.kind === 'building') {
      if (activeSite(focus))
        offer({ kind: 'build', id: '', target: focus.id, ...upgradeOf(focus) }, ready(focus) ? 2 : 4,
          ready(focus) ? 'Materials are ready' : 'Build when materials arrive', focus)
      deliveries(focus)
      for (const b of places) {
        if (operational(b)) deliveries(focus, b)
        if (operational(focus)) deliveries(b, focus)
      }
      if (!selected && last && isLink(last)) {
        if (last.kind === 'deliver' && !mines.some((m) => m.type === last.good)) {
          for (const e of live(w)) if (e.kind === 'resource' && e.type === last.good && inArea(area, e))
            offer({ kind: 'mine', id: '', resource: e.id }, 0, 'Provides a source for your delivery', e, focus)
        }
        if (last.kind === 'haul') {
          const src = w.entities[last.source]
          if (src && isPlant(src)) deliveries(src)
          for (const b of places) if (b !== focus && b !== src && operational(b) && isPlant(b) &&
            mines.some((m) => m.type === recipe(b).input)) deliveries(b, undefined, recipe(b).input)
        }
      }
    }
  } else if (d.dotType === 'scientist' && focus.type === 'hall') {
    const post = focus.id
    offer({ kind: 'hallDuty', post, id: '' }, 1, 'Follow the hall as projects change', focus)
    for (const project of Object.keys(science)) {
      const tier = (w.factions.p.levels[project] ?? 0) + 1
      const ongoing = w.factions.p.progress[project] !== undefined || project === focus.project
      offer({ kind: 'research', post, project, tier, id: '' }, ongoing ? 0 : 4,
        ongoing ? 'Continue work already started' : 'Research this tier', focus)
    }
  } else if (d.dotType === 'faith' || d.dotType === 'military') {
    if (focus.type === 'temple')
      offer({ kind: 'pray', post: focus.id, id: '' }, 1, 'Generate mana and support pondering', focus)
    if (focus.type === 'station')
      offer({ kind: 'stationDuty', post: focus.id, id: '' }, 1, 'Join this station’s unit', focus)
    if (d.dotType === 'faith') {
      for (const station of places.filter((b) => b.type === 'station')) {
        const sources = focus === station ? places : [focus]
        for (const source of sources) {
          if (!operational(source)) continue
          for (const good of sourceGoods(source)) if (good === 'Purple' || good === 'Lime')
            offer({ kind: 'resupply', post: station.id, source: source.id, good, id: '' }, 2,
              'Refill personal supplies for field spells', source, station)
        }
      }
    }
  }
  return candidates.sort((a, b) => a.priority - b.priority || a.travel - b.travel || a.key.localeCompare(b.key))
    .map(({ action, reason }) => ({ action, reason }))
}
