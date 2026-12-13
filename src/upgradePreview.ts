import { careers, restPaths, type Career, type RestPath } from './careers'
import { buildings, goods } from './data'
import { fittings, isFitting } from './fittingRules'
import { command } from './sim'
import { refreshPledges } from './production'
import { projectName, subject } from './projectQueue'
import { upgradeName, options } from './construction'
import type { World } from './model'

type Order = { type: string; p: Record<string, unknown> }

// Replay the full queue in order. Even an unrelated build or event can consume
// a serial needed by a later route edit or assignment revision check.
const previews = new WeakMap<World, { tick: number; orders: Order[]; preview: World }>()
export function previewUpgrades(world: World, plans: Order[]) {
  const orders = plans.slice()
  if (!orders.length) return world
  const cached = previews.get(world)
  if (
    cached?.tick === world.tick &&
    cached.orders.length === orders.length &&
    orders.every((order, i) => cached.orders[i] === order)
  )
    return cached.preview
  const preview = structuredClone(world)
  // Pledges are indexed by entity identity and do not survive a structured clone.
  refreshPledges(preview)
  for (const { type, p } of structuredClone(orders)) command(preview, type, p)
  previews.set(world, { tick: world.tick, orders, preview })
  return preview
}

// The pause menu may also contain orders from an imported save. Fall back
// to a plain label for stale targets without evaluating an unknown tier.
export function planLabel(w: World, { type, p }: Order) {
  if (type === 'pouchMode' || type === 'fieldMode') {
    const d = typeof p.actor === 'string' ? w.entities[p.actor] : undefined
    const target = type === 'fieldMode' ? 'Casting' : (p.good === 'Purple' ? 'Purple' : 'Lime') + ' pouch'
    return [target, typeof p.mode === 'string' ? p.mode : 'setting', d?.name].filter(Boolean).join(' · ')
  }
  if (type === 'crystalReserve' && (p.good === 'Lime' || p.good === 'Purple') && typeof p.amount === 'number')
    return p.good + ' reserve · ' + p.amount
  if (type === 'setAssignment' || type === 'clearAssignment') {
    const d = typeof p.actor === 'string' ? w.entities[p.actor] : undefined
    const name = d?.kind === 'dot' ? d.name : 'dot'
    if (type === 'clearAssignment') return 'Clear assignment · ' + name
    const n = Array.isArray(p.actions) ? p.actions.length : 0
    return 'Assign ' + name + (n && n <= 10 ? ' · ' + n + (n === 1 ? ' action' : ' actions') : '')
  }
  if (type === 'career' || type === 'shiftMate' || type === 'pinAdvice') {
    const dot = typeof p.actor === 'string' ? w.entities[p.actor] : undefined
    const name = dot?.kind === 'dot' ? dot.name : 'dot'
    if (type === 'shiftMate') return 'Choose relief · ' + name
    if (type === 'pinAdvice') return (p.target ? 'Pin upgrade · ' : 'Automatic advice · ') + name
    if (typeof p.path === 'string') {
      if (Object.hasOwn(careers, p.path)) return careers[p.path as Career].name + ' · ' + name
      if (Object.hasOwn(restPaths, p.path)) return restPaths[p.path as RestPath].name + ' · ' + name
    }
    return 'Choose specialty · ' + name
  }
  const b = typeof p.target === 'string' ? w.entities[p.target] : undefined
  if (type === 'teamMode') {
    const junior = typeof p.junior === 'string' && subject(p.junior)
    return [p.mode === 'split' ? 'Split' : 'Together', b?.name, junior && junior.name].filter(Boolean).join(' · ')
  }
  if (type === 'work')
    return (
      'Great Work · ' + (typeof p.op === 'string' ? p.op : 'order') + (typeof p.site === 'string' ? ' · ' + p.site : '')
    )
  if (type === 'networkKeep' || type === 'networkRoute') {
    const material =
      typeof p.good === 'string' && Object.hasOwn(goods, p.good) ? goods[p.good as keyof typeof goods] : 'Stock'
    const policy = type === 'networkRoute' ? 'Supply' : p.count === 0 ? 'Release' : 'Keep'
    return policy + ' · ' + material + ' · ' + (b?.name || 'hub')
  }
  if (type === 'networkRemove') return 'Remove supply line'
  if (type === 'networkChange') {
    if (p.suspended === undefined) return 'Edit supply line'
    return p.suspended ? 'Suspend supply line' : 'Resume supply line'
  }
  const tier = typeof p.tier === 'number' && Number.isInteger(p.tier) && p.tier > 0 ? p.tier : 0
  if (type === 'build' && typeof p.type === 'string' && Object.hasOwn(buildings, p.type))
    return 'Build · ' + (p.beacon && (p.fit === 'depot' || p.fit === 'waystation') ?
      'Frontier ' + fittings[p.fit].name : buildings[p.type].name)
  if (type === 'fit' && b && typeof p.fit === 'string' && isFitting(p.fit)) return fittings[p.fit].name + ' · ' + b.name
  if (type === 'deleteBuilding') return 'Delete ' + (b?.name ?? 'building')
  if (type === 'queueProject' || type === 'editProjectQueue') {
    const project = typeof p.id === 'string' && tier && subject(p.id)
    const name = project && tier <= project.costs.length ? projectName(String(p.id), tier - 1) : 'project'
    const where = p.all ? 'all halls' : b?.name
    return [type === 'queueProject' ? 'Queue' : 'Edit queue', name, where].filter(Boolean).join(' · ')
  }
  if (type === 'queueUpgrade' || type === 'editUpgradeQueue') {
    const name =
      b && tier && typeof p.key === 'string' && options(b).includes(p.key) ? upgradeName(b, p.key, tier) : 'upgrade'
    return [type === 'queueUpgrade' ? 'Queue' : 'Edit queue', name, b?.name].filter(Boolean).join(' · ')
  }
  return type + ' · ' + (b?.name || p.id || p.type || '')
}
