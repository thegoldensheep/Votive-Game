import { hasWorker, nextClaim, refreshNextClaims } from './next'
import { population } from './spawning'
import { localStock } from './frontier'
import { shipmentClaims } from './logistics'
import { courierCargo } from './campaign'
import { consumed, produced, recordWait } from './economicHistory'
import { effectiveTide } from './tides'
import { goods, processors, products, spawnIron, storageSizes, substituteIron } from './data'
import { dist, live, log, recordMilestone, type Cost, type Entity, type Good, type World } from './model'

export const contents = (inv: Cost) => Object.keys(inv) as Good[]
export const total = (inv: Cost) => Object.values(inv).reduce((n, amount) => n + amount, 0)
export const inputLimit = 16
export const outputLimit = 8
export { substituteIron }

export function storageCapacity(b: Entity) {
  if (b.type === 'temple') return 40
  if (b.type !== 'storehouse') return 0
  // Close incoming slots at commitment so a delivery during conversion cannot overflow the new hub.
  const fit = b.fit ?? b.upgrade
  const size = b.fit === 'vault' ? 2 : fit === 'depot' || fit === 'waystation' ? 0.5 : 1
  return storageSizes[b.improvements?.storage ?? 0] * size * (b.dedicated ? 1.5 : 1)
}

export type BatchRecipe = {
  input: Good
  output: Good
  ratio: number
  seconds: number
  quantity: number
  mode: NonNullable<Entity['productionMode']> | 'normal'
}

export function specialMode(b: Entity): Entity['productionMode'] {
  if (b.type === 'orangePlant') return 'recovery'
  if (b.type === 'purplePlant' && (b.improvements?.yield ?? 0) < 2) return 'conserve'
  if (b.type === 'limePlant') return 'pair'
}

// The mode is a preference for the NEXT batch. An in-progress one owns a
// separate, immutable recipe even when a specialization finishes mid-batch.
export function nextRecipe(b: Entity): BatchRecipe {
  const input = processors[b.type]
  const levels = b.improvements
  const seconds = b.fit === 'precision' ? 8 : [8, 6, 4][levels?.speed ?? 0]
  if (b.order) {
    const copper = b.order.good === 'Cu'
    return {
      input: (copper || b.order.substitute ? 'Fe' : 'Cu') as Good,
      output: b.order.good,
      ratio: copper ? 5 - (levels?.transmute ?? 1) : b.order.substitute ? substituteIron : b.order.catalytic ? 4 : 2,
      seconds,
      quantity: 1,
      mode: 'normal',
    }
  }
  const ratio = b.fit === 'overdrive' ? 4 : 4 - (levels?.yield ?? 0)
  const output = products[input]!
  const mode = b.productionMode
  if (mode && mode === specialMode(b)) {
    if (mode === 'recovery' && b.heat)
      return { input, output, ratio: ratio + 1, quantity: 1, seconds: seconds * 0.75, mode }
    if (mode === 'conserve')
      return { input, output, ratio: Math.max(2, ratio - 1), quantity: 1, seconds: seconds * 1.5, mode }
    if (mode === 'pair')
      return { input, output, ratio: ratio * 2, quantity: 2, seconds: seconds * 1.75, mode }
  }
  return { input, output, ratio, seconds, quantity: 1, mode: 'normal' }
}

export const recipe = (b: Entity) => b.lockedBatch ?? nextRecipe(b)
export const remainingInput = (b: Entity, r = recipe(b)) => r.ratio - Number(b.lockedBatch?.mode === 'recovery')

export const isPlant = (b: Entity) => Object.hasOwn(processors, b.type)
export const operational = (b: Entity) => b.kind === 'building' && b.owner === 'p' && b.built && !b.dead

export function targetCapacity(w: World, b: Entity, to?: Entity) {
  if (!to || to === b || to.dead) return 0
  const good = products[processors[b.type]]!
  if (Object.values(w.factions.p.work?.sites ?? {}).some(s => s.open && s.id === to.id)) return 100
  if (!operational(to)) return 0
  if (isPlant(to)) return recipe(to).input === good ? inputLimit : 0
  const restricted = to.dedicated ?? to.pending
  return restricted && restricted !== good ? 0 : materialCapacity(to, good)
}

// The same pickup appears at both ends of the shipment ledger. Count it
// once, at its named destination, and never count cargo bound elsewhere.
export function targetProgress(w: World, b: Entity, ledger?: ReturnType<typeof shipmentClaims>) {
  const policy = b.outputTarget
  if (!policy || b.order) return
  // A one-ingot goal or lost destination cannot strand God without a
  // worker. Count birth-eligible stock only, including a reserved Next.
  const f = w.factions.p
  if (b.type === 'ironPlant' && (f.autoSpawn || f.next?.kind === 'birth') && !hasWorker(w)) {
    const { dots, beds } = population(w)
    const god = w.entities[f.god]
    const cargo = god.task?.kind === 'assist' ? 0 : (god.inv.Fe ?? 0)
    if (dots < beds && cargo + stored(w, 'Fe', false, 'birth') < spawnIron)
      return { paused: undefined, protectingBirth: true as const }
  }
  const to = w.entities[policy.destination]
  if (targetCapacity(w, b, to) < policy.count) return { paused: 'destination' as const }
  const g = recipe(b).output
  ledger ??= shipmentClaims(w, live(w, 'p'))
  const onSite = to.inv[g] ?? 0
  const inbound = ledger.incoming(to, g) + (courierCargo(w, to)[g] ?? 0)
  const ready = Math.max(0, available(b, g) - ledger.outgoing(b, g))
  const paused = onSite + inbound + ready >= policy.count ? 'target' as const : undefined
  return { paused, stored: onSite, inbound, ready }
}

export const feedingPaused = (w: World, b: Entity, ledger?: ReturnType<typeof shipmentClaims>) =>
  !!b.outputTarget && !!targetProgress(w, b, ledger)?.paused

// Stored ingredients remain committed to their recipe until it finishes or is canceled.
// Finished goods stay available for pickups even while the machine is upgrading.
// Reservations are derived from active delivery orders, never duplicated in the save.
const pledged = new WeakMap<Entity, Cost>()
const owners = new WeakMap<World, Entity[]>()
export const pledgedAmount = (b: Entity, g: Good) => pledged.get(b)?.[g] ?? 0
export function available(b: Entity, g: Good, excludePlants = false, owner?: string) {
  return Math.max(0, collectible(b, g, excludePlants) - pledgedAmount(b, g) - nextClaim(b, g, owner))
}

// Only a named haul or a supply line can withdraw from a frontier base.
export const haulable = (b: Entity, g: Good, owner?: string) => b.frontier && operational(b) ? localStock(b, g) : available(b, g, false, owner)

export function collectible(b: Entity, g: Good, excludePlants = false) {
  if (!operational(b) || b.frontier) return 0
  if (storageCapacity(b)) return Math.max(0, (b.inv[g] ?? 0) - (b.keep?.[g] ?? 0))
  if (!excludePlants && isPlant(b) && g !== processors[b.type] && g !== recipe(b).input) return b.inv[g] ?? 0
  return 0
}

// Relay service consumes one lot at a time, but every unpaid lot is committed.
export function outstandingCost(order: { cost: Cost; lots?: number }, good: Good) {
  return (order.cost[good] ?? 0) * (order.lots ?? 1)
}

// First Offering and timed contracts get first claim on free stock. Manual Keep
// floors are still excluded. In-flight cargo and receipts reduce the claim.
export function refreshPledges(w: World) {
  refreshContracts(w)
  refreshNextClaims(w)
}

function refreshContracts(w: World) {
  const prior = owners.get(w)
  if (prior) {
    for (const b of prior) pledged.delete(b)
    owners.delete(w)
  }
  const a = w.factions.p.work
  const order = a?.jobs.find((j) => j.kind === 'offer' || j.kind === 'contract')
  if (!a || !order) return
  const inv = w.entities[a.sites[order.site].id].inv,
    courier = w.entities[order.crew[0]]
  const holders: Entity[] = []
  const own = live(w, 'p')
  for (const g of contents(order.cost)) {
    let needed = outstandingCost(order, g) - (inv[g] ?? 0) - (courier.inv[g] ?? 0)
    for (const d of own) {
      const t = d.task
      if ((t?.district || t?.route) && t.target === a.sites[order.site].id && !t.source && t.good === g) {
        const route = t.route ? w.factions.p.network?.routes.find(r => r.id === t.route) : undefined
        const ceiling = route ? (route.target === t.target ? route.supply : route.overflowSupply ?? Infinity) : Infinity
        needed -= Math.min(t.quantity ?? Infinity, d.inv[g] ?? 0, Math.max(0, ceiling - (inv[g] ?? 0)))
      }
    }
    for (const b of own) {
      if (needed <= 0) break
      const n = Math.min(collectible(b, g), needed)
      if (!n) continue
      if (!pledged.has(b)) {
        pledged.set(b, {})
        holders.push(b)
      }
      pledged.get(b)![g] = n
      needed -= n
    }
  }
  if (holders.length) owners.set(w, holders)
}

export function stored(w: World, g: Good, excludePlants = false, owner?: string) {
  return live(w, 'p').reduce((sum, b) => sum + available(b, g, excludePlants, owner), 0)
}

export function spendStock(w: World, cost: Cost, excludePlants = false, owner?: string) {
  const keys = contents(cost)
  if (keys.some((g) => !Number.isSafeInteger(cost[g]) || cost[g]! < 0 || stored(w, g, excludePlants, owner) < cost[g]!))
    return false
  const buildings = live(w, 'p')
  for (const g of keys) {
    let remaining = cost[g]!
    for (const b of buildings) {
      const n = Math.min(available(b, g, excludePlants, owner), remaining)
      if (!n) continue
      b.inv[g]! -= n
      consumed(w,g,n)
      remaining -= n
      if (!remaining) break
    }
  }
  return true
}

// A protected unit also occupies a reserved slot of its material.
export function materialCapacity(b: Entity, g: Good) {
  let limit = storageCapacity(b)
  for (const h of contents(b.minSpace ?? {})) if (h !== g) limit -= b.minSpace![h]!
  return Math.max(0, limit)
}

export function policyVolume(b: Entity) {
  return contents({ ...b.keep, ...b.minSpace }).reduce(
    (sum, g) => sum + Math.max(b.keep?.[g] ?? 0, b.minSpace?.[g] ?? 0), 0)
}

export function room(b: Entity, g: Good, incoming?: Cost) {
  if (!operational(b)) return 0
  if (isPlant(b)) {
    const r = recipe(b)
    if (r.input !== g) return 0
    const limit = b.order ? Math.min(inputLimit, b.order.count * r.ratio) : inputLimit
    return Math.max(0, limit - (b.inv[g] ?? 0) - (incoming?.[g] ?? 0))
  }
  const allowed = b.dedicated ?? b.pending
  if (allowed && allowed !== g) return 0
  let free = storageCapacity(b) - total(b.inv) - (incoming ? total(incoming) : 0)
  if (b.minSpace) for (const h of contents(b.minSpace)) {
    if (h !== g) free -= Math.max(0, b.minSpace[h]! - (b.inv[h] ?? 0) - (incoming?.[h] ?? 0))
  }
  return Math.max(0, free)
}

function lockIfClear(w: World, b: Entity) {
  if (!b.pending || contents(b.inv).some((g) => g !== b.pending && b.inv[g])) return
  b.dedicated = b.pending
  delete b.pending
  const number = b.name.match(/\d+$/)?.[0] ?? '01'
  b.name = goods[b.dedicated].replace(/\b\w/g, (letter) => letter.toUpperCase()) + ' Storehouse ' + number
  b.status = 'Dedicated'
  log(w, b.name + ' dedicated permanently', b.id, 'info', {
    subjects: 'Storehouses',
    action: 'dedicated to',
    detail: goods[b.dedicated],
  })
}

export function cmdProduction(w: World, action: string, p: any): string | undefined {
  if (!['dedicate', 'transmute', 'cancelTransmute', 'productionMode', 'productionTarget'].includes(action)) return
  const b = w.entities[p.target]
  const f = w.factions.p
  if (!b || !operational(b)) return 'Choose a completed building'
  if (action === 'productionMode') {
    if (!isPlant(b) || !['orangePlant', 'purplePlant', 'limePlant'].includes(b.type) ||
      (p.mode !== 'normal' && (!p.mode || p.mode !== specialMode(b))))
      return 'Choose an available mode for this processor'
    if (b.batch && !b.lockedBatch) b.lockedBatch = nextRecipe(b)
    if (p.mode === 'normal') delete b.productionMode
    else b.productionMode = p.mode
    return ''
  }
  if (action === 'productionTarget') {
    if (!isPlant(b)) return 'Choose a processor'
    if (p.count === 0) {
      delete b.outputTarget
      return ''
    }
    const to = typeof p.destination === 'string' ? w.entities[p.destination] : undefined
    if (!to || !Number.isSafeInteger(p.count) || p.count < 1 || p.count > targetCapacity(w, b, to))
      return 'Choose a compatible destination and a target within its capacity'
    b.outputTarget = { destination: to.id, count: p.count }
    return ''
  }
  if (action === 'dedicate') {
    if (b.frontier) return 'Frontier bases need mixed storage for their iron supply'
    if (b.fit === 'waystation' || b.upgrade === 'waystation') return 'Waystations keep mixed supplies'
    if (b.type !== 'storehouse' || b.dedicated || b.pending) return 'Choose an unrestricted storehouse'
    if (typeof p.good !== 'string' || !Object.hasOwn(goods, p.good) || p.good === 'N')
      return 'Choose one storable material'
    if (p.confirm !== true) return 'Confirm permanent dedication'
    if (b.keep && contents(b.keep).some((g) => g !== p.good)) return 'Release other protected stock in Network first'
    if (b.minSpace && contents(b.minSpace).some((g) => g !== p.good)) return 'Release other reserved space in Network first'
    delete b.minSpace
    b.pending = p.good
    b.status = 'Waiting for workers to relocate other materials'
    lockIfClear(w, b)
    return ''
  }
  if (b.type !== 'ironPlant') return 'Choose an iron processor'
  if (action === 'cancelTransmute') {
    if (!b.order) return 'No transmutation queued'
    delete b.order
    b.batch = 0
    return ''
  }
  if (b.order) return 'Finish or cancel the current order'
  if (!Number.isInteger(p.count) || p.count < 1 || p.count > 99) return 'Order 1 to 99 batches'
  if (p.good === 'Cu') {
    if (!b.improvements?.transmute) return 'Upgrade this plant to transmute iron'
  } else if (
    (f.gift !== 'alchemy' && b.fit !== 'catalytic') ||
    !['Orange', 'Purple', 'Lime'].includes(p.good) ||
    !f.levels[p.good.toLowerCase()]
  )
    return 'Requires Catalytic or Master Alchemist and the matching crystal discovery'
  if (p.substitute !== undefined) {
    if (p.substitute !== true || p.good === 'Cu' || f.gift !== 'alchemy')
      return 'Only the Master Alchemist can substitute iron for copper in a crystal recipe'
    if (live(w, 'p').some((e) => e.order?.substitute)) return 'Finish or cancel the active substitution first'
  }
  b.order = { good: p.good, count: p.count, ...(p.substitute ? { substitute: true } : {}) }
  if (p.good !== 'Cu' && f.gift !== 'alchemy') b.order.catalytic = true
  b.batch = 0
  return ''
}

export function productionSlowed(w: World, b: Entity, output: Good) {
  const work = w.factions.p.work
  const tide = effectiveTide(w.factions.p, w.tick)
  if (!work || !tide) return false
  if (tide.kind === 'Resonance') return ['Purple', 'Orange', 'Lime'].includes(output)
  if (tide.kind !== 'Thermal surge' || b.type === 'ironPlant') return false
  const district = w.entities[work.sites[tide.site].id]
  return !!district && dist(b, district) <= 250
}

export function smeltingRate(w: World, b: Entity) {
  return w.factions.p.levels.mastery && !b.order && (b.type === 'ironPlant' || b.type === 'copperPlant') ? 1.25 : 1
}

export function productionStatus(w: World, b: Entity, r = recipe(b)) {
  const paused = !b.batch && b.outputTarget && targetProgress(w, b)?.paused
  const reason = paused || ((b.inv[r.output] ?? 0) + r.quantity > outputLimit
    ? 'output' as const
    : (b.inv[r.input] ?? 0) < remainingInput(b, r) ? 'input' as const : 'running' as const)
  return { reason, good: reason === 'input' ? r.input : r.output, slowed: productionSlowed(w, b, r.output) }
}

export function productionMessage(reason: ReturnType<typeof productionStatus>['reason'], r: BatchRecipe) {
  switch (reason) {
    case 'input': return 'Waiting for ' + goods[r.input]
    case 'output': return r.quantity === 2 ? 'Need two free output slots' : 'Output full'
    case 'target': return 'Output target covered'
    case 'destination': return 'Replace unavailable production destination'
    case 'running': return 'Producing ' + goods[r.output]
  }
}

export function tickProduction(w: World, buildings: Entity[]) {
  for (const b of buildings) {
    if (!b.built) continue
    if (b.pending) lockIfClear(w, b)
    if (!isPlant(b)) continue
    const r = recipe(b)
    const { input, output, seconds, quantity } = r
    const { reason, slowed } = productionStatus(w, b, r)
    if (!b.upgrading) b.status = productionMessage(reason, r)
    if (reason !== 'running') {
      recordWait(w, b, reason)
      continue
    }
    if (!b.lockedBatch && (input === 'R' || input === 'X' || input === 'Z')) {
      b.lockedBatch = r
      // Only the recovery premium is paid up front. The locked recipe is
      // also its receipt, so reloading never spends heat or the premium twice.
      if (r.mode === 'recovery') {
        delete b.heat
        b.inv[input]! -= 1
        consumed(w, input, 1)
      }
    }
    if (slowed && !b.upgrading) b.status = 'Black Tide · half speed'
    const speed = smeltingRate(w, b) * ((b.hasteUntil ?? 0) >= w.tick ? 2 : 1) * (slowed ? 0.5 : 1)
    b.batch = (b.batch ?? 0) + speed / (20 * seconds)
    if (b.batch < 1 - 1e-9) continue
    const debit = remainingInput(b, r)
    b.inv[input]! -= debit
    consumed(w, input, debit)
    b.inv[output] = (b.inv[output] ?? 0) + quantity
    produced(w, b, output, quantity)
    if (input === 'R' && r.mode === 'normal') b.heat = true
    delete b.lockedBatch
    if (output === 'Cu' && w.factions.p.work && !w.factions.p.work.firstCopper) {
      w.factions.p.work.firstCopper = true
      recordMilestone(w, 'First copper produced · ' + b.name, b.id)
    }
    b.batch = 0
    if (b.order && --b.order.count === 0) {
      delete b.order
      log(w, 'Transmutation complete at ' + b.name + ' · ' + goods[output], b.id, 'info', {
        subjects: 'Iron Processors',
        action: 'completed transmutation ·',
        detail: goods[output],
      })
    }
  }
  if (w.factions.p.work?.jobs.length || w.factions.p.next) refreshPledges(w)
}

export function validProductionState(w: World) {
  let favored = 0
  for (const b of Object.values(w.entities)) {
    if (b.favoredSeam !== undefined && (b.favoredSeam !== true || ++favored > 1 ||
      b.kind !== 'resource' || !['R', 'X', 'Z', 'I'].includes(b.type) || Math.hypot(b.x, b.y) > 360)) return false
    const p = b.outputTarget
    const r = b.lockedBatch
    if (b.heat === undefined && b.productionMode === undefined && r === undefined && p === undefined) continue
    if (!operational(b) || !isPlant(b)) return false
    // A deleted endpoint is intentionally repairable. Keep the target paused.
    if (p !== undefined) {
      if (!p || !Number.isSafeInteger(p.count) || p.count < 1 || p.count > storageSizes.at(-1)! * 3 ||
        typeof p.destination !== 'string' || !p.destination.length || p.destination.length > 128 ||
        p.destination === b.id || (p.missing !== undefined && p.missing !== true)) return false
      const to = w.entities[p.destination]
      if (p.missing ? !!to : !to || (!targetCapacity(w, b, to) && !(operational(to) && (isPlant(to) || storageCapacity(to)))))
        return false
    }
    if (b.heat !== undefined && (b.heat !== true || b.type !== 'orangePlant')) return false
    if (b.productionMode !== undefined && b.productionMode !== specialMode(b)) return false
    if (r === undefined) {
      if (b.batch && (b.heat || b.productionMode)) return false
      continue
    }
    if (!r || !b.batch || !['R', 'X', 'Z'].includes(processors[b.type]) ||
      (r.mode === 'recovery' && b.heat) || !['normal', 'recovery', 'conserve', 'pair'].includes(r.mode) ||
      (b.inv[r.input] ?? 0) < remainingInput(b, r) || (b.inv[r.output] ?? 0) + r.quantity > outputLimit) return false
    // Current upgrades may have completed after this batch started.
    let possible = false
    for (let speed = 0; speed <= Math.min(2, b.improvements?.speed ?? 0); speed++)
      for (let efficiency = 0; efficiency <= Math.min(2, b.improvements?.yield ?? 0); efficiency++) {
        const expected = nextRecipe({ ...b, fit: undefined, improvements: { speed, yield: efficiency },
          productionMode: r.mode === 'normal' ? undefined : r.mode, heat: r.mode === 'recovery' ? true : undefined })
        if (expected.mode === r.mode && expected.input === r.input && expected.output === r.output &&
            expected.seconds === r.seconds && expected.quantity === r.quantity && expected.ratio === r.ratio) possible = true
      }
    if (!possible) return false
  }
  return true
}
