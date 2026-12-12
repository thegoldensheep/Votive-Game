import { Entity, Faction, ID, live, World } from './model'
import { forecast } from './ritual'

const describe = (e: Entity) => `${e.name} · ${e.role}`
const list = (group: Entity[]) =>
  group.map(describe).join(', ').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
export function labor(w: World, f: Faction, ids: ID[], reason: 'draft' | 'voyage' | 'study' | 'pray') {
  const locals = live(w, f.id).filter((e) => e.kind === 'dot' && e.role !== 'soldier')
  const choosing = locals.filter((e) => ids.includes(e.id))
  if (!choosing.length) return '<p>No civilians selected.</p>'
  const home = new Set(choosing.map((e) => e.home))
  const other = locals.filter((e) => home.has(e.home) && !choosing.includes(e))
  const pinned = other.filter((e) => e.pinJob)
  const vacancies = choosing.filter(
    (e, i, arr) =>
      e.role !== 'auto' &&
      !arr.slice(0, i).some((d) => d.home === e.home && d.role === e.role) &&
      !other.some((d) => d.home === e.home && d.role === e.role),
  )
  const now = forecast(w, f),
    future = reason === 'draft' ? forecast(w, f, ids) : now
  const impact =
    reason === 'draft'
      ? 'Soldiers cannot offer their lives.'
      : reason === 'voyage'
        ? 'Pioneers still count, even out of reach. A remote birth may raise the quota.'
        : reason === 'pray'
          ? 'Worshippers stay civilian. Prayer can bring them closer to the altar.'
          : 'Study leaves the worker eligible to return.'
  const risk = vacancies.length
    ? `Last on duty · ${list(vacancies)}. Assign a substitute before committing.`
    : 'Others can cover these roles. Output depends on travel and downtime.'
  return `<p><strong>${choosing.length} selected</strong> · ${other.length} other local civilians<br>${list(choosing)}</p>
 ${pinned.length ? `<p>Job locked · ${list(pinned)}</p>` : ''}
 <p>${risk}</p><p>Altar quota ${now.q} → ${future.q} · ${future.reach} in reach now after any draft. ${impact}</p>`
}
