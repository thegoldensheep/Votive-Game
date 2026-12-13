import { localStock } from './frontier'
import { effectiveTide } from './tides'
import { goods, processors, products, storageSizes } from './data'
import { dist, live, log, recordMilestone, type Cost, type Entity, type Good, type World } from './model'

export const contents = (inv: Cost) => Object.keys(inv) as Good[]
export const total = (inv: Cost) => Object.values(inv).reduce((n, amount) => n + amount, 0)
export const inputLimit = 16
export const outputLimit = 8
export const substituteIron = 10

export function storageCapacity(b: Entity) {
  if (b.type === 'temple') return 40
  if (b.type !== 'storehouse') return 0
  // Close incoming slots at commitment so a delivery during conversion cannot overflow the new hub.
  const fit = b.fit ?? b.upgrade
  const size = b.fit === 'vault' ? 2 : fit === 'depot' || fit === 'waystation' ? 0.5 : 1
  return storageSizes[b.improvements?.storage ?? 0] * size * (b.dedicated ? 1.5 : 1)
}

export function recipe(b: Entity) {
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
    }
  }
  return { input, output: products[input]!, ratio: b.fit === 'overdrive' ? 4 : 4 - (levels?.yield ?? 0), seconds }
}

export const isPlant = (b: Entity) => Object.hasOwn(processors, b.type)
export const operational = (b: Entity) => b.kind === 'building' && b.owner === 'p' && b.built && !b.dead

// Stored ingredients remain committed to their recipe until it finishes or is canceled.
// Finished goods stay available for pickups even while the machine is upgrading.
// Reservations are derived from active delivery orders, never duplicated in the save.
const pledged = new WeakMap<Entity, Cost>()
const owners = new WeakMap<World, Entity[]>()
export function available(b: Entity, g: Good, excludePlants = false) {
  return Math.max(0, collectible(b, g, excludePlants) - (pledged.get(b)?.[g] ?? 0))
}

// Only a named haul or a supply line can withdraw from a frontier base.
export const haulable = (b: Entity, g: Good) => b.frontier && operational(b) ? localStock(b, g) : available(b, g)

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
      if (t?.district && t.target === a.sites[order.site].id && !t.source && t.good === g)
        needed -= Math.min(t.quantity!, d.inv[g] ?? 0)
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

export function stored(w: World, g: Good, excludePlants = false) {
  return live(w, 'p').reduce((sum, b) => sum + available(b, g, excludePlants), 0)
}

export function spendStock(w: World, cost: Cost, excludePlants = false) {
  const keys = contents(cost)
  if (keys.some((g) => !Number.isSafeInteger(cost[g]) || cost[g]! < 0 || stored(w, g, excludePlants) < cost[g]!))
    return false
  const buildings = live(w, 'p')
  for (const g of keys) {
    let remaining = cost[g]!
    for (const b of buildings) {
      const n = Math.min(available(b, g, excludePlants), remaining)
      if (!n) continue
      b.inv[g]! -= n
      remaining -= n
      if (!remaining) break
    }
  }
  return true
}

export function room(b: Entity, g: Good) {
  if (!operational(b)) return 0
  if (isPlant(b)) {
    const r = recipe(b)
    if (r.input !== g) return 0
    const limit = b.order ? Math.min(inputLimit, b.order.count * r.ratio) : inputLimit
    return Math.max(0, limit - (b.inv[g] ?? 0))
  }
  const allowed = b.dedicated ?? b.pending
  if (allowed && allowed !== g) return 0
  return Math.max(0, storageCapacity(b) - total(b.inv))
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
  if (!['dedicate', 'transmute', 'cancelTransmute'].includes(action)) return
  const b = w.entities[p.target]
  const f = w.factions.p
  if (!b || !operational(b)) return 'Choose a completed building'
  if (action === 'dedicate') {
    if (b.frontier) return 'Frontier bases need mixed storage for their iron supply'
    if (b.fit === 'waystation' || b.upgrade === 'waystation') return 'Waystations keep mixed supplies'
    if (b.type !== 'storehouse' || b.dedicated || b.pending) return 'Choose an unrestricted storehouse'
    if (typeof p.good !== 'string' || !Object.hasOwn(goods, p.good) || p.good === 'N')
      return 'Choose one storable material'
    if (p.confirm !== true) return 'Confirm permanent dedication'
    if (b.keep && contents(b.keep).some((g) => g !== p.good)) return 'Release other protected stock in Network first'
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

export function tickProduction(w: World, buildings: Entity[]) {
  for (const b of buildings) {
    if (!b.built) continue
    if (b.pending) lockIfClear(w, b)
    if (!isPlant(b)) continue
    const { input, output, seconds, ratio } = recipe(b)
    const status =
      (b.inv[output] ?? 0) >= outputLimit
        ? 'Output full'
        : (b.inv[input] ?? 0) < ratio
          ? 'Waiting for ' + goods[input]
          : ''
    if (!b.upgrading) b.status = status || 'Producing ' + goods[output]
    if (status) continue
    const slowed = productionSlowed(w, b, output)
    if (slowed && !b.upgrading) b.status = 'Black Tide · half speed'
    const speed = smeltingRate(w, b) * ((b.hasteUntil ?? 0) >= w.tick ? 2 : 1) * (slowed ? 0.5 : 1)
    b.batch = (b.batch ?? 0) + speed / (20 * seconds)
    if (b.batch < 1 - 1e-9) continue
    b.inv[input]! -= ratio
    b.inv[output] = (b.inv[output] ?? 0) + 1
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
  if (w.factions.p.work?.jobs.length) refreshPledges(w)
}
