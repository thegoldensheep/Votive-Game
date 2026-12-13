import { destination, readyCrew, sourceFor, type Mission } from './campaign'
import { goods } from './data'
import { capacity } from './economy'
import { maxEnergy } from './energy'
import { walkingArrival } from './gates'
import { returnStore } from './imports'
import { shipmentClaims } from './logistics'
import { live, type Cost, type Entity, type Good, type World } from './model'
import { collectible, contents, room, storageCapacity, total } from './production'
import { contracts, offers } from './trade'

export type ContractForecast = {
  finish?: number
  receipt?: number
  target?: Entity
  dispatch?: number
  blocker?: string
}

// One courier, current staffing and stock. Keep withdrawals by source AND
// good, so a mixed bill can visit the same store on several relay legs.
export function contractForecast(w: World, order: ReturnType<typeof offers>[number] | Mission): ContractForecast {
  const a = w.factions.p.work!
  const j = 'kind' in order ? order : undefined
  const active = a.jobs.find((m) => m.kind === 'contract')
  if (!j && active) return { blocker: 'Finish the active order first' }
  if (!j && (a.jobs.some((m) => m.site === order.site) || a.cycle?.parts.some((p) => p.site === order.site)))
    return { blocker: 'District occupied' }
  const d = j ? w.entities[j.crew[0]] : readyCrew(w)[0]
  if (!d || d.rest !== undefined) return { blocker: d ? 'Courier resting' : 'Free an empty courier' }
  const owned = live(w, 'p')
  if (order.service === 'reserve' && owned.reduce((n, b) => n + collectible(b, 'Fe'), 0) < 6)
    return { blocker: 'Keep six free iron at home' }
  const target = destination(w, order.site)
  const ledger = shipmentClaims(w, owned)
  const store = { ...target.inv }
  const courier = { ...d }
  const carried = total(d.inv)
  const bins = new Map<Entity, Cost>()
  function inventory(b: Entity) {
    if (!bins.has(b)) bins.set(b, { ...b.inv })
    return bins.get(b)!
  }
  const taken = new Map<Good, Map<Entity, number>>()
  const lots = j?.lots ?? (order.service === 'relay' ? 3 : 1)
  const duration = 'serviceSeconds' in order ? order.serviceSeconds * 20 : order.duration
  const energy = d.infinite ? Infinity : (d.energy ?? maxEnergy(d, w))
  const speed = d.career === 'engineer' || d.career === 'ranger' ? 1.25 : 1
  const cap = capacity(w, d)
  const start = 'start' in order ? Math.max(w.tick, order.start) : w.tick
  let elapsed = start - w.tick
  function visit(to: Entity) {
    const leg = walkingArrival(w, courier, to, 55, elapsed)
    elapsed += Math.max(1, leg.ticks)
    courier.x = leg.x
    courier.y = leg.y
  }
  if (carried) {
    visit(target)
    for (const g of contents(d.inv)) store[g] = (store[g] ?? 0) + d.inv[g]!
  }
  for (let i = 0; i < lots; i++) {
    for (const g of contents(order.cost)) {
      const booked = taken.get(g) ?? new Map<Entity, number>()
      if (!taken.has(g)) {
        for (const b of owned) if (ledger.outgoing(b, g)) booked.set(b, ledger.outgoing(b, g))
        taken.set(g, booked)
      }
      let missing = order.cost[g]! - (store[g] ?? 0)
      if (missing > 0 && ledger.incoming(target, g)) return { blocker: goods[g] + ' delivery underway' }
      if (total(store) + Math.max(missing, 0) > 100) return { blocker: 'Free district storage' }
      while (missing > 0) {
        const source = sourceFor(w, courier, g, true, booked)
        if (!source) return { blocker: 'Missing ' + missing + ' ' + goods[g] }
        const prior = booked.get(source) ?? 0
        const n = Math.min(cap, missing, collectible(source, g) - prior)
        if (n <= 0) return { blocker: 'No carrying capacity' }
        booked.set(source, prior + n)
        inventory(source)[g]! -= n
        visit(source)
        visit(target)
        store[g] = (store[g] ?? 0) + n
        missing -= n
      }
    }
    // The final approach counts as the first service tick. An unload itself
    // never pays a lot. Each installment consumes exactly its named bill.
    visit(target)
    elapsed += Math.max(1, Math.ceil((duration - (i === 0 ? (j?.progress ?? 0) : 0)) / speed)) - 1
    for (const g of contents(order.cost)) store[g]! -= order.cost[g]!
  }
  if (elapsed + w.tick - start > energy) return { blocker: 'Courier needs rest before completion' }
  const finish = w.tick + elapsed
  // A new courier may leave only while that quote is still on the board.
  // Rotation never shortens the deadline for an accepted mission.
  const dispatch = order.deadline! - (finish - start)
  const result: ContractForecast = {
    finish,
    dispatch: !j && start === w.tick ? Math.min(a.expires - 1, dispatch) : dispatch,
  }
  const quote = 'name' in order ? order : contracts.find((q) => q.name === j?.terms?.name)
  const reward: Cost = order.reward ?? {}
  const g = contents(reward)[0]
  if (!g) return result
  // Direct starter deposits and specialist returns both need compatible room.
  const space = (b: Entity) => room({ ...b, inv: inventory(b) }, g, ledger.loads(b))
  let left = reward[g]!
  while (left > 0) {
    let load = Math.min(left, cap)
    if (quote?.supplier) visit(target)
    while (load > 0) {
      const b = quote?.supplier
        ? returnStore(w, courier, g, space)
        : owned.find((b) => !b.frontier && storageCapacity(b) && space(b) > 0)
      if (!b) return { ...result, blocker: 'Free compatible storage' }
      const n = Math.min(load, space(b))
      if (quote?.supplier) visit(b)
      inventory(b)[g] = (inventory(b)[g] ?? 0) + n
      result.target = b
      left -= n
      load -= n
    }
  }
  if (elapsed + w.tick - start > energy) return { ...result, blocker: 'Rest expected on return' }
  result.receipt = w.tick + elapsed
  return result
}
