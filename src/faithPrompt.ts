import { unavailable } from './energy'
import { type World, type Entity, dist, live } from './model'
import { conversionIssue, slots, staff } from './education'
import { total } from './production'

export function faithCandidate(w: World, offered?: string) {
  const f = w.factions.p
  if (f.faithPromptDone || f.charge >= 1) return
  const temple = w.entities[f.temple]
  const dots = live(w, f.id).filter((d) => d.kind === 'dot')
  if (!slots(w, temple) || dots.some((d) => d.post === temple.id)) return

  // Keep the offer steady as workers move. A free faith dot always takes
  // precedence over a permanent conversion, even if the offer was open.
  const available = dots.filter(
    (d) => !d.assignment && !unavailable(d) && !d.post && !d.inBattle && !d.patrol && !d.returningHome && !d.task?.manual,
  )
  const preferOffered = (a: Entity, b: Entity) => Number(b.id === offered) - Number(a.id === offered)
  const nearer = (a: Entity, b: Entity) => dist(a, temple) - dist(b, temple)
  const faith = available
    .filter((d) => d.dotType === 'faith')
    .sort((a, b) => preferOffered(a, b) || nearer(a, b))[0]
  if (faith) return faith
  const worker = available
    .filter((d) => d.dotType === 'worker')
    .sort(
      (a, b) =>
        a.level - b.level ||
        (a.courses?.length ?? 0) - (b.courses?.length ?? 0) ||
        Number(!!a.training) - Number(!!b.training) ||
        preferOffered(a, b) ||
        Number(!!a.task) - Number(!!b.task) ||
        total(a.inv) - total(b.inv) ||
        nearer(a, b),
    )[0]
  if (worker && !conversionIssue(w, worker, 'faith')) return worker
}

export function cmdFaithPrompt(w: World, type: string, p: Record<string, unknown>) {
  const f = w.factions.p
  const manual = type === 'assign' && p.target === f.temple
  if (!manual && type !== 'faithPrompt' && type !== 'dismissFaithPrompt') return
  const candidate = faithCandidate(w, typeof p.actor === 'string' ? p.actor : undefined)
  if (!candidate) return manual ? undefined : 'Prayer help is no longer needed or available'
  if (type !== 'dismissFaithPrompt') {
    if (!manual && candidate.id !== p.actor) return 'The suggested dot is no longer available'
    const issue = staff(w, f, 'assign', manual ? p : { actor: candidate.id, target: f.temple, confirm: p.confirm })
    if (issue) return issue
  }
  f.faithPromptDone = true
  return ''
}
