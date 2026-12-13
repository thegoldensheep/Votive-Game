import { live, type Cost, type Entity, type Good, type World } from './model'
import { goods } from './data'

// Sparse interval totals, including the unfinished second. The HUD's last-tick
// rate is deliberately transient. Do not allocate entity IDs for observations.
type Totals = { produced: Cost; consumed: Cost; delivered: Cost }
type Sample = Totals & { tick: number; free: Cost }
type Movement = { tick: number; kind: 'produced' | 'delivered' | 'departed'; id: string; good: Good; n: number }
type Mark = { tick: number; label: string; mana?: number }
type Wait = { tick: number; id: string; reason: string; ticks: number }
export type EconomicHistory = {
  pending: Totals
  samples: Sample[]
  movements: Movement[]
  markers: Mark[]
  transactions: Mark[]
  waits: Wait[]
  since: number
}
const totals = (): Totals => ({ produced: {}, consumed: {}, delivered: {} })
export function history(w: World) {
  return (w.economy ??= {
    pending: totals(),
    samples: [],
    movements: [],
    markers: [],
    transactions: [],
    waits: [],
    since: w.tick,
  })
}
const paid = new WeakMap<World, number>()
export function resetPayment(w: World) {
  paid.delete(w)
}
export function payAssembly(w: World) {
  paid.set(w, (paid.get(w) ?? 0) + 0.05)
}
export function assemblyDrain(w: World) {
  return 20 * (paid.get(w) ?? 0)
}

function add(map: Cost, good: Good, n: number) {
  map[good] = (map[good] ?? 0) + n
}
function movement(w: World, b: Entity, good: Good, n: number, kind: Movement['kind']) {
  const rows = history(w).movements
  rows.push({ tick: w.tick, id: b.id, good, n, kind })
  if (rows.length > 4096) rows.shift()
}
export function produced(w: World, b: Entity, g: Good, n: number) {
  if (!n) return
  add(history(w).pending.produced, g, n)
  movement(w, b, g, n, 'produced')
  if (g === 'Cu' && !w.factions.p.work?.firstCopper) (w.milestones ??= {}).copper ??= w.tick
}
export function consumed(w: World, g: Good, n: number) {
  if (n) add(history(w).pending.consumed, g, n)
}
// A pickup frees space now, even if the load is redirected, blocked or
// retained for another order. Only the eventual unload counts as a receipt.
export function departed(w: World, from: Entity, g: Good, n: number) {
  if (n > 0) movement(w, from, g, n, 'departed')
}
export function delivered(w: World, to: Entity, g: Good, n: number) {
  if (!n) return
  add(history(w).pending.delivered, g, n)
  movement(w, to, g, n, 'delivered')
}
export function recordWait(w: World, b: Entity, reason: string) {
  const waits = history(w).waits
  const tick = Math.ceil(w.tick / 20) * 20
  for (let i = waits.length - 1; i >= 0 && waits[i].tick === tick; i--) {
    const last = waits[i]
    if (last.id === b.id && last.reason === reason) {
      last.ticks++
      return
    }
  }
  waits.push({ tick, id: b.id, reason, ticks: 1 })
  if (waits.length > 4096) waits.shift()
}
export function mark(w: World, label: string, mana?: number) {
  const h = history(w)
  const rows = mana === undefined ? h.markers : h.transactions
  rows.push({ tick: w.tick, label: label.slice(0, 180), mana })
  if (rows.length > 256) rows.shift()
}
export function recordOrder(w: World, type: string, p: Record<string, any>) {
  if (
    /^(network|next$|production|restPolicy|coveredBirths|autoSpawn|toggleGate|skipProject|setAssignment|clearAssignment)/.test(
      type,
    )
  )
    mark(
      w,
      [
        type.replace(/([A-Z])/g, ' $1'),
        p.kind,
        p.field,
        p.id ?? p.target,
        p.good,
        p.value ?? p.count ?? p.supply ?? p.enabled ?? p.mode,
      ]
        .filter((v) => v !== undefined)
        .join(' · '),
    )
}
export function sampleEconomy(w: World, available: (b: Entity, g: Good) => number) {
  if (w.tick % 20) return
  const h = history(w),
    free: Cost = {}
  for (const b of live(w, 'p'))
    if (b.kind === 'building') {
      for (const g of Object.keys(b.inv) as Good[]) {
        const amount = available(b, g)
        if (amount) add(free, g, amount)
      }
    }
  if (w.tick - 20 >= h.since) h.samples.push({ tick: w.tick, free, ...h.pending })
  h.pending = totals()
  if (h.samples.length > 300) h.samples.shift()
  for (const rows of [h.markers, h.transactions, h.movements, h.waits])
    while (rows.length && rows[0].tick <= w.tick - 6000) rows.shift()
}
export function activity(w: World, b: Entity, g: Good) {
  const h = w.economy
  const start = Math.max(h?.since ?? w.tick, w.tick - 1200)
  const result = {
    seconds: (w.tick - start) / 20,
    produced: 0,
    delivered: 0,
    departed: 0,
    receipts: [] as number[],
    waits: {} as Record<string, number>,
  }
  if (!h) return result
  for (const m of h.movements) {
    if (m.tick <= start || m.id !== b.id || m.good !== g) continue
    result[m.kind] += m.n
    if (m.kind === 'delivered' && result.receipts.at(-1) !== m.tick) result.receipts.push(m.tick)
  }
  for (const v of h.waits)
    if (v.tick > start && v.id === b.id) result.waits[v.reason] = (result.waits[v.reason] ?? 0) + v.ticks / 20
  return result
}

// Omit the second containing a mid-second edit. Both comparisons then
// contain complete, equal-length observations, including idle seconds.
export function comparison(w: World, g: Good, marker: number) {
  const samples = w.economy?.samples.filter((s) => s.tick - 20 >= w.economy!.since) ?? []
  const before = samples.filter((s) => s.tick <= marker)
  const after = samples.filter((s) => s.tick - 20 >= marker)
  const length = Math.min(before.length, after.length)
  function sum(rows: Sample[]) {
    const total = (key: keyof Totals) => rows.reduce((n, s) => n + (s[key][g] ?? 0), 0)
    return {
      produced: total('produced'),
      delivered: total('delivered'),
      consumed: total('consumed'),
      meanFree: rows.reduce((n, s) => n + (s.free[g] ?? 0), 0) / (rows.length || 1),
    }
  }
  return { length, before: sum(before.slice(before.length - length)), after: sum(after.slice(0, length)) }
}

export function validHistory(w: World) {
  const h = w.economy
  const integer = (n: number, limit = 1e9) => Number.isSafeInteger(n) && n >= 0 && n <= limit
  const tick = (n: number) => integer(n, w.tick)
  const cost = (c: Cost) =>
    !!c &&
    typeof c === 'object' &&
    !Array.isArray(c) &&
    Object.entries(c).every(([g, n]) => Object.hasOwn(goods, g) && integer(n))
  const counts = (s: Totals) => !!s && cost(s.produced) && cost(s.consumed) && cost(s.delivered)
  function sequence<T extends { tick: number }>(a: T[], limit: number, check: (s: T) => boolean, slack = 0) {
    return (
      Array.isArray(a) &&
      a.length <= limit &&
      a.every((s, i) => s && integer(s.tick, w.tick + slack) && (!i || a[i - 1].tick <= s.tick) && check(s))
    )
  }
  const label = (s: Mark) => typeof s.label === 'string' && s.label.length <= 180
  const m = w.milestones
  if (
    m !== undefined &&
    (!m ||
      typeof m !== 'object' ||
      Array.isArray(m) ||
      !Object.entries(m).every(([k, v]) =>
        k === 'legacy'
          ? v === true
          : ['copper', 'spendable', 'ascension', 'sync', 'victory'].includes(k) && typeof v === 'number' && tick(v),
      ))
  )
    return false
  return (
    h === undefined ||
    (!!h &&
      tick(h.since) &&
      counts(h.pending) &&
      sequence(h.samples, 300, (s) => s.tick % 20 === 0 && counts(s) && cost(s.free)) &&
      h.samples.every((s, i) => !i || s.tick > h.samples[i - 1].tick) &&
      sequence(h.markers, 256, label) &&
      sequence(h.transactions, 256, (s) => label(s) && Number.isFinite(s.mana)) &&
      sequence(
        h.movements,
        4096,
        (s) =>
          typeof s.id === 'string' &&
          Object.hasOwn(goods, s.good) &&
          integer(s.n) &&
          ['produced', 'delivered', 'departed'].includes(s.kind),
      ) &&
      sequence(
        h.waits,
        4096,
        (s) =>
          typeof s.id === 'string' &&
          ['target', 'destination', 'input', 'output'].includes(s.reason) &&
          integer(s.ticks, 20),
        19,
      ))
  )
}
