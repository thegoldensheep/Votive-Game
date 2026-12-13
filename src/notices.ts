import { buildings, goods } from './data'
import { live, log, type Entity, type Good, type HistoryEvent, type World } from './model'

export function buildingName(b: Entity) {
  if (b.branch === 'military') return 'Military Science Hall'
  if (b.branch === 'industrial') return 'Industrial Science Hall'
  return buildings[b.type].name
}

export const buildingsPlural = (b: Entity) =>
  b.type === 'university' ? 'Scientist Universities' : b.type === 'house' ? 'houses' : buildingName(b) + 's'

export const dotNames = { worker: 'workers', faith: 'faith dots', scientist: 'scientists', military: 'soldiers' }

export function logProjectStart(
  w: World, post: Entity, name: string, mode: 'manual' | 'automatic' | 'temporary' | 'queued',
  fee?: { crystal: Good; count: number },
) {
  const prayer = post.type === 'temple'
  const halls = live(w, 'p').filter((b) => b.type === 'hall' && b.built)
  const place = prayer ? 'Temple' : buildingName(post) + ' ' + (halls.indexOf(post) + 1)
  const action = prayer ? 'started pondering' : 'started researching'
  const verb = mode === 'temporary' ? 'temporarily started'
    : mode === 'automatic' ? 'automatically started' : action
  const detail = fee ? name + ' · spent ' + fee.count + ' ' + goods[fee.crystal] + 's' : name
  const text = [place, verb, detail].join(' ') + (mode === 'queued' ? ' (queued)' : '')
  log(w, text, post.id, mode === 'manual' ? 'project' : 'autoProject', {
    subjects: prayer ? 'Temples' : buildingsPlural(post),
    action: mode === 'temporary' ? 'temporarily ' + action : action,
    detail,
  })
}

export function logInstallation(w: World, b: Entity, name: string) {
  log(w, b.name + ' started upgrading · ' + name, b.id, 'upgrade', {
    subjects: buildingsPlural(b), action: 'started upgrading', detail: name,
  })
}

// History is newest first. Restrict live updates to changed groups while
// including all members, even if unrelated events arrived in between.
export function eventGroups(events: HistoryEvent[], since?: string) {
  const groups = new Map<string, HistoryEvent[]>()
  let fresh = true
  for (const event of events) {
    if (event.id === since) fresh = false
    const id = event.group ?? event.id
    const members = groups.get(id)
    if (members) members.push(event)
    else if (fresh) groups.set(id, [event])
  }
  return Array.from(groups, ([id, members]) => {
    const { text, summary, tick, kind } = members[0]
    const count = members.length
    let label = text
    if (count > 1) {
      // Multiple assignments in one hall do not turn it into multiple halls.
      const distinct = new Set(members.map((e) => e.target ?? e.id)).size
      label = summary && distinct > 1
        ? [distinct, summary.subjects, summary.action, summary.detail].filter(Boolean).join(' ')
        : count + ' × ' + text
    }
    return { id, tick, kind, members, text: label }
  })
}

export type Notice = { id: string; text: string; kind: string }
export type VisibleNotice = Notice & { priority: number; until: number }

// Two independent lines keep unrelated events readable. Critical messages
// take precedence, then project activity, then routine updates.
export function visibleNotices(current: VisibleNotice[], incoming: Notice[], now: number) {
  const fresh = incoming.map(({ id, text, kind }) => ({
    id, text, kind,
    priority: ['feedback', 'alert', 'age'].includes(kind) ? 2
      : ['project', 'autoProject', 'ponder', 'research'].includes(kind) ? 1 : 0,
    until: now + 3200,
  }))
  const previous = current.filter((n) => n.until > now && !incoming.some((item) => item.id === n.id))
  return [...fresh, ...previous].sort((a, b) => b.priority - a.priority).slice(0, 2)
}
