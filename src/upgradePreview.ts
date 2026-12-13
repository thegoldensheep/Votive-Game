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
const previews = new WeakMap<World, { tick: number; orders: Order[]; preview: World; issues: string[] }>()
export function previewUpgrades(world: World, plans: Order[]) {
  return reviewPlans(world,plans).preview
}
export function reviewPlans(world: World, plans: Order[]) {
  const orders = plans.slice()
  if (!orders.length) return {preview:world,issues:[] as string[]}
  const cached = previews.get(world)
  if (
    cached?.tick === world.tick &&
    cached.orders.length === orders.length &&
    orders.every((order, i) => cached.orders[i] === order)
  )
    return cached
  const preview = structuredClone(world)
  // Pledges are indexed by entity identity and do not survive a structured clone.
  refreshPledges(preview)
  const issues = structuredClone(orders).map(({type,p})=>command(preview,type,p))
  const result = {tick:world.tick,orders,preview,issues}
  previews.set(world,result)
  return result
}

// The pause menu may also contain orders from an imported save. Fall back
// to a plain label for stale targets without evaluating an unknown tier.
export function planLabel(w: World, { type, p }: Order) {
  if (type === 'productionMode' && typeof p.mode === 'string')
    return 'Next batch · ' + p.mode + ' · ' + w.entities[String(p.target)]?.name
  if (type === 'productionTarget' && typeof p.count === 'number')
    return p.count ? 'Produce to ' + p.count + ' · ' + (w.entities[String(p.destination)]?.name ?? 'missing destination') : 'Clear output target'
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
  if (type === 'next') return 'Next · ' + (p.kind === 'birth' ? 'One birth' : p.kind === 'ascension' ? 'Ascension' :
    p.kind === 'cancel' ? 'Resume normal priorities' : b?.name ?? 'Project')
  if (type === 'templeAdvance') return 'Temple advance · 4 iron for 8 mana'
  if (type === 'teamMode') {
    const junior = typeof p.junior === 'string' && subject(p.junior)
    return [p.mode === 'split' ? 'Split' : 'Together', b?.name, junior && junior.name].filter(Boolean).join(' · ')
  }
  if (type === 'work')
    return (
      'Great Work · ' + (typeof p.op === 'string' ? p.op : 'order') + (typeof p.site === 'string' ? ' · ' + p.site : '')
    )
  if (type === 'networkGroup') return (p.suspended === undefined ? 'Update' : p.suspended ? 'Suspend' : 'Resume') +
    ' · ' + (Array.isArray(p.ids) ? p.ids.length : 0) + ' supply lines'
  if (type === 'networkCopy') return 'Copy supply plan · ' + (Array.isArray(p.lines) ? p.lines.length : 0) + ' lines'
  if (type === 'networkMove') return 'Change supply precedence'
  if (type === 'networkKeep' || type === 'networkRoute' || type === 'networkSpace') {
    const material =
      typeof p.good === 'string' && Object.hasOwn(goods, p.good) ? goods[p.good as keyof typeof goods] : 'Stock'
    const policy = type === 'networkRoute' ? 'Supply' : p.count === 0 ? 'Release' : type === 'networkSpace' ? 'Reserve space' : 'Keep'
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
      'Frontier ' + fittings[p.fit].name : buildings[p.type].name) +
      (p.first === 'birth' ? ' · One birth first' : p.first === 'project' ? ' · Project first' : '')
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
