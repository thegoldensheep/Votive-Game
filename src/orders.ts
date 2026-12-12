import { canMine } from './data'
import { canDirect, capacity, constructionCost, recipes, room, store } from './economy'
import { siteStaffing } from './labor'
import type { Entity, World } from './model'
import { count, covers } from './stock'
import { btn, esc, type UI } from './ui'
import { visible } from './vision'
import { targetable } from './war'

// The right mouse button only orders the controlled actor. An inspector
// can also explicitly send the ship while a worker is under control.
export function quickOrder(w: World, e: Entity, actor: Entity) {
  const f = w.factions.p
  if (f.state !== 'Alive' || e.dead || actor.dead || actor.owner !== f.id) return
  const ship = actor.id === f.god
  if (ship ? f.recalling : !canDirect(actor)) return
  const target = e.id
  const pilot = (type: string, label: string, reason = '') => ({ type, p: { target }, label, reason })
  const worker = (kind: string, verb: string) => ({
    type: 'dotOrder',
    p: { kind, actor: actor.id, target },
    label: verb + ' with ' + actor.name,
    reason: '',
  })

  if (e.kind === 'resource') {
    if (e.surveyed?.[f.id] && canMine(e.type, f.age))
      return ship ? pilot('mine', 'Mine with ' + actor.name,
        count(actor.inv) >= capacity(w, actor) ? 'Ship full. Unload cargo or create a dot first.' : '')
        : worker('mine', 'Mine')
    return
  }
  if (e.owner !== f.id) {
    if (ship && targetable(w, e) && visible(w, f, e))
      return pilot('attack', 'Attack with ' + actor.name)
    return
  }
  if (e.kind !== 'building' || e.foundation || e.paused) return
  if (!e.built) {
    if (!ship) return worker('build', 'Build')
    const cost = constructionCost(e)
    const ready = covers(e.inv, cost) || actor.inv.some(({ g }) => count(e.inv, g) < (cost[g] ?? 0))
    return pilot('assist', 'Assist with ' + actor.name, ready ? '' : 'Load needed materials aboard the ship first.')
  }
  if (store(e) && actor.inv.length && room(w, e) > 0)
    return ship ? pilot('unload', 'Unload ship') : worker('deliver', 'Deliver')
  if (!ship && e.powered && recipes[e.type] && !siteStaffing(w, f, e, 'operate').posts.length)
    return worker('operate', 'Operate')
}

export function contextOrders({ w, f, e }: UI): string {
  const ship = w.entities[f.god], actor = w.entities[f.controlled] ?? ship
  if (e.owner === f.id && store(e) && !room(w, e))
    return '<small>Storage is full or reserved for incoming cargo.</small>'
  const order = quickOrder(w, e, actor)
  const fallback = actor === ship || (order && e.kind === 'resource') ? undefined : quickOrder(w, e, ship)
  return [order, fallback].map((option) => !option ? '' :
    option.reason ? '<small>' + esc(option.reason) + '</small>' :
    btn(option.label, option.type, option.p, order && option !== order ? '' : 'primary')).join('')
}
