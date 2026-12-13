import { goods, processors, products, storageSizes } from './data'
import { live, log, type Cost, type Entity, type Good, type World } from './model'

export const contents = (inv: Cost) => Object.keys(inv) as Good[]
export const total = (inv: Cost) => Object.values(inv).reduce((n, amount) => n + amount, 0)
export const inputLimit = 16
export const outputLimit = 8

export function storageCapacity(b: Entity) {
  if (b.type === 'temple') return 40
  return b.type === 'storehouse' ? storageSizes[b.improvements?.storage ?? 0] * (b.dedicated ? 1.5 : 1) : 0
}

export function recipe(b: Entity) {
  const input = processors[b.type]
  const levels = b.improvements
  const seconds = [8, 6, 4][levels?.speed ?? 0]
  if (b.order) {
    const copper = b.order.good === 'Cu'
    return {
      input: (copper ? 'Fe' : 'Cu') as Good,
      output: b.order.good,
      ratio: copper ? 5 - (levels?.transmute ?? 1) : 2,
      seconds,
    }
  }
  return { input, output: products[input]!, ratio: 4 - (levels?.yield ?? 0), seconds }
}

export const isPlant = (b: Entity) => Object.hasOwn(processors, b.type)
export const operational = (b: Entity) => b.kind === 'building' && b.owner === 'p' && b.built && !b.dead

// Stored ingredients remain committed to their recipe until it finishes or is canceled.
// Finished goods stay available for pickups even while the machine is upgrading.
export function available(b: Entity, g: Good, excludePlants = false) {
  if (!operational(b)) return 0
  if (storageCapacity(b)) return b.inv[g] ?? 0
  if (!excludePlants && isPlant(b) && g !== processors[b.type] && g !== recipe(b).input) return b.inv[g] ?? 0
  return 0
}

export function stored(w: World, g: Good, excludePlants = false) {
  return live(w, 'p').reduce((sum, b) => sum + available(b, g, excludePlants), 0)
}

export function spendStock(w: World, cost: Cost, excludePlants = false) {
  const keys = contents(cost)
  if (
    keys.some((g) => !Number.isSafeInteger(cost[g]) || cost[g]! < 0 || stored(w, g, excludePlants) < cost[g]!)
  )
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
    subjects: 'Storehouses', action: 'dedicated to', detail: goods[b.dedicated],
  })
}

export function cmdProduction(w: World, action: string, p: any): string | undefined {
  if (!['dedicate', 'transmute', 'cancelTransmute'].includes(action)) return
  const b = w.entities[p.target]
  const f = w.factions.p
  if (!b || !operational(b)) return 'Choose a completed building'
  if (action === 'dedicate') {
    if (b.type !== 'storehouse' || b.dedicated || b.pending) return 'Choose an unrestricted storehouse'
    if (typeof p.good !== 'string' || !Object.hasOwn(goods, p.good) || p.good === 'N')
      return 'Choose one storable material'
    if (p.confirm !== true) return 'Confirm permanent dedication'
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
    f.gift !== 'alchemy' ||
    !['Orange', 'Purple', 'Lime'].includes(p.good) ||
    !f.levels[p.good.toLowerCase()]
  )
    return 'Requires alchemy and the matching crystal discovery'
  b.order = { good: p.good, count: p.count }
  b.batch = 0
  return ''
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
    const speed = (b.hasteUntil ?? 0) >= w.tick ? 2 : 1
    b.batch = (b.batch ?? 0) + speed / (20 * seconds)
    if (b.batch < 1 - 1e-9) continue
    b.inv[input]! -= ratio
    b.inv[output] = (b.inv[output] ?? 0) + 1
    b.batch = 0
    if (b.order && --b.order.count === 0) {
      delete b.order
      log(w, 'Transmutation complete at ' + b.name + ' · ' + goods[output], b.id, 'info', {
        subjects: 'Iron Processors', action: 'completed transmutation ·', detail: goods[output],
      })
    }
  }
}
