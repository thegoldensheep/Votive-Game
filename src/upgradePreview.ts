import { buildings } from './data'
import { command } from './sim'
import { projectName, subject } from './projectQueue'
import { upgradeName, options } from './construction'
import type { World } from './model'

type Order = { type: string; p: Record<string, unknown> }
const changes = new Set([
  'upgrade', 'queueUpgrade', 'editUpgradeQueue', 'research', 'ponder',
  'projectAuto', 'queueProject', 'editProjectQueue',
])

// While paused, the next button needs to offer tier II immediately after
// planning tier I. Preview only the upgrade controls, leaving time, resources
// and the actual saved world untouched until the normal resume path runs.
const previews = new WeakMap<World, { tick: number; orders: Order[]; preview: World }>()
export function previewUpgrades(world: World, plans: Order[]) {
  const orders = plans.filter((order) => changes.has(order.type))
  if (!orders.length) return world
  const cached = previews.get(world)
  if (cached?.tick === world.tick && cached.orders.length === orders.length &&
    orders.every((order, i) => cached.orders[i] === order)) return cached.preview
  const preview = structuredClone(world)
  for (const { type, p } of orders) command(preview, type, p)
  previews.set(world, { tick: world.tick, orders, preview })
  return preview
}

// The pause menu may also contain orders from an imported save. Fall back
// to a plain label for stale targets without evaluating an unknown tier.
export function planLabel(w: World, { type, p }: Order) {
  if (type === 'setAssignment' || type === 'clearAssignment') {
    const d = typeof p.actor === 'string' ? w.entities[p.actor] : undefined
    const name = d?.kind === 'dot' ? d.name : 'dot'
    if (type === 'clearAssignment') return 'Clear assignment · ' + name
    const n = Array.isArray(p.actions) ? p.actions.length : 0
    return 'Assign ' + name + (n && n <= 10 ? ' · ' + n + (n === 1 ? ' action' : ' actions') : '')
  }
  const b = typeof p.target === 'string' ? w.entities[p.target] : undefined
  const tier = typeof p.tier === 'number' && Number.isInteger(p.tier) && p.tier > 0 ? p.tier : 0
  if (type === 'build' && typeof p.type === 'string' && Object.hasOwn(buildings, p.type))
    return 'Build · ' + buildings[p.type].name
  if (type === 'deleteBuilding') return 'Delete ' + (b?.name ?? 'building')
  if (type === 'queueProject' || type === 'editProjectQueue') {
    const project = typeof p.id === 'string' && tier && subject(p.id)
    const name = project && tier <= project.costs.length ? projectName(String(p.id), tier - 1) : 'project'
    const where = p.all ? 'all halls' : b?.name
    return [type === 'queueProject' ? 'Queue' : 'Edit queue', name, where].filter(Boolean).join(' · ')
  }
  if (type === 'queueUpgrade' || type === 'editUpgradeQueue') {
    const name = b && tier && typeof p.key === 'string' && options(b).includes(p.key)
      ? upgradeName(b, p.key, tier) : 'upgrade'
    return [type === 'queueUpgrade' ? 'Queue' : 'Edit queue', name, b?.name].filter(Boolean).join(' · ')
  }
  return type + ' · ' + (b?.name || p.id || p.type || '')
}
