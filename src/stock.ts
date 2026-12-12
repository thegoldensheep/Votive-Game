import { Good, Cost, Lot, Inventory, World, uid } from './model'

// Ingredients precede their outputs so planning can traverse from finished goods back to raw inputs.
export const codes: Good[] = ['O', 'I', 'X', 'C', 'R', 'Z', 'F', 'A', 'K', 'W', 'B', 'E', 'T']
export function count(inv: Inventory, g?: Good, allowed?: (l: Lot) => boolean) {
  let total = 0
  for (const lot of inv) if ((!g || lot.g === g) && (!allowed || allowed(lot))) total += lot.n
  return total
}

/** Partial transfer. All provenance stays on the split lot, including eligibility. */
export function take(inv: Inventory, g: Good, n: number, allowed?: (l: Lot) => boolean): Inventory {
  const out: Inventory = []
  if (!Number.isSafeInteger(n) || n <= 0) return out
  for (let i = 0; i < inv.length && n > 0;) {
    const l = inv[i]
    if (l.g !== g || (allowed && !allowed(l))) {
      i++
      continue
    }
    const q = Math.min(n, l.n)
    out.push({ ...l, n: q })
    if (l.batch && q < l.n) l.offset = (l.offset ?? 0) + q
    n -= q
    l.n -= q
    if (!l.n) inv.splice(i, 1)
    else i++
  }
  return out
}

function same(a: Lot, b: Lot) {
  for (const k in a) if (k !== 'n' && a[k] !== b[k]) return false
  for (const k in b) if (k !== 'n' && a[k] !== b[k]) return false
  return true
}
export function put(inv: Inventory, lots: Inventory) {
  for (const l of lots)
    if (l.n > 0) {
      const old = inv.find((a) => same(a, l))
      if (old) old.n += l.n
      else inv.push({ ...l })
    }
}
export function covers(inv: Inventory, cost: Cost) {
  return Object.entries(cost).every(
    ([g, n]) => Number.isSafeInteger(n) && n >= 0 && count(inv, g as Good) >= n,
  )
}
export function consume(inv: Inventory, cost: Cost): Inventory | undefined {
  if (!covers(inv, cost)) return
  return Object.entries(cost).flatMap(([g, n]) => take(inv, g as Good, n))
}

/** Boundary entries are never created for an internal inventory transfer. */
export function record(
  w: World,
  inv: Inventory,
  kind: 'loss' | 'spent' | 'extracted' | 'made',
  reason: string,
) {
  const account = ((w.ledger ??= {})[kind] ??= {})
  const trace = (w.transactions ??= [])
  for (const l of inv) {
    account[l.g] = (account[l.g] || 0) + l.n
    trace.push({ id: uid(w), tick: w.tick, kind, reason, ...l })
  }
  if (trace.length > 120) trace.splice(0, trace.length - 120)
}
export function spend(w: World, inv: Inventory, cost: Cost, reason: string) {
  const lots = consume(inv, cost)
  if (lots) record(w, lots, 'spent', reason)
  return lots
}

/**
 * World-wide audit at a tick boundary. A fresh universe has zero inventory.
 * Claims and trips point at stock or cargo, so neither is counted twice.
 * Construction inputs remain stock on site until completion. From then on
 * they belong in the installed column until removed, destroyed or salvaged.
 */
export function audit(w: World) {
  const physical = Object.values(w.entities)
  const account = (key: string, g: Good): number => w.ledger?.[key]?.[g] ?? 0
  return codes.map((g) => {
    const extracted = account('extracted', g),
      made = account('made', g)
    const spent = account('spent', g),
      loss = account('loss', g)
    let stored = 0,
      cargo = 0,
      cache = 0,
      installed = 0
    for (const e of physical) {
      const n = count(e.inv, g)
      if (e.kind === 'dot' || e.kind === 'god') cargo += n
      else if (e.kind === 'cache') cache += n
      else stored += n
      if (e.installed) installed += count(e.installed, g)
    }
    const difference = extracted + made - stored - cargo - cache - installed - spent - loss
    return { g, extracted, made, stored, cargo, installed, cache, spent, loss, difference }
  })
}
