import type { World } from './model'

// Persist only decision-relevant facts. Elapsed walking and animation ticks
// must never invalidate consent. The ordinary command still checks legality.
export function permanentReview(w: World, type: string, p: Record<string, any>) {
  if (!p.confirm || !['career', 'dedicate', 'fit', 'upgrade'].includes(type)) return
  const e = w.entities[p.actor ?? p.target]
  if (!e) return
  const edges = w.factions.p.network?.routes.filter((r) => [r.source, r.target, r.overflow].includes(e.id))
  return JSON.stringify([
    type,
    e.id,
    p.target,
    p.good,
    p.key,
    p.path,
    p.fit,
    e.fit,
    e.dedicated,
    e.pending,
    e.upgrade,
    e.improvements,
    e.branch,
    e.restPath,
    e.dotType,
    e.career,
    e.assignment?.revision,
    e.training?.course,
    e.courses,
    e.post,
    e.keep,
    e.minSpace,
    e.task?.route,
    type === 'dedicate' ? Object.entries(e.inv).filter(([g, n]) => g !== p.good && n) : undefined,
    edges?.map(({ refilling, ...policy }) => policy),
  ])
}

export function confirmed(w: World, action: string, p: Record<string, unknown>) {
  const order = { ...p, action, confirm: true }
  return { ...order, permanentReview: permanentReview(w, action, order) }
}
