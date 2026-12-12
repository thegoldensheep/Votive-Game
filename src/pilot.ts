import { Entity, World, Faction, live, dist, move, log } from './model'
import { cmdEconomy, release, room, constructionCost, drop } from './economy'
import { buildings } from './data'
import { covers, take } from './stock'
import { autoPilot, canRekindle, farRange } from './mana'

export function control(w: World, f: Faction, id: string) {
  const e = w.entities[id]
  if (!e || e.dead || e.owner !== f.id || (e.kind !== 'dot' && id !== f.god))
    return 'Choose a living member of your settlement.'
  f.controlled = e.id
  const g = w.entities[f.god]
  if (id === f.god && g.automatic) {
    release(g)
    delete g.automatic
    delete g.retreat
  }
  return ''
}

export function rekindle(w: World, f: Faction) {
  if (!canRekindle(w, f)) return 'Rekindling requires low mana and no living or expected dots.'
  const g = w.entities[f.god]
  const starter = take(g.inv, 'O', 8)
  drop(w, g)
  g.inv = starter
  delete f.kindling
  delete g.focus
  delete g.automatic
  delete g.retreat
  f.recalling = true
  g.status = 'Rekindling · returning to temple'
  return ''
}

// The emergency tow only works with no workers left. It has no destination
// input, cannot fight, and its allowance can restart a single worker only.
function tow(w: World, f: Faction, g: Entity, home: Entity) {
  if (!move(g, home, 40, 36)) return
  delete f.recalling
  f.kindling = Math.max(0, 20 - f.charge)
  g.status = 'Rekindled · mine 8 ore nearby and create a dot'
  if (f.id === 'p') log(w, g.status, g.id)
}

export function pilot(w: World, f: Faction) {
  const g = w.entities[f.god], home = w.entities[f.temple]
  if (f.recalling) {
    tow(w, f, g, home)
    return
  }
  if (!autoPilot(f)) return
  if (!w.entities[f.controlled] || w.entities[f.controlled].dead) {
    control(w, f, f.god)
    return
  }
  if (g.hp <= g.maxHp * .4 || (g.retreat && g.hp < g.maxHp * .75)) {
    if (!g.retreat || w.entities[g.retreat]?.dead) {
      const port = live(w, f.id)
        .filter(b => b.built && ['temple', 'hub', 'depot', 'dock'].includes(b.type))
        .sort((a, b) => dist(g, a) - dist(g, b))[0] ?? home
      release(g)
      delete g.focus
      g.retreat = port.id
      g.automatic = true
      if (dist(g, port) > 45) g.dest = { x: port.x, y: port.y }
    }
    g.status = g.dest ? 'Retreating for repairs' : 'Recovering at port'
    return
  }
  delete g.retreat
  if (g.focus) {
    const target = w.entities[g.focus]
    if (target && !target.dead && dist(g, target) <= farRange && f.charge >= 25) return
    delete g.focus
  }
  // Finish the last manual order. A dry seam must not trap the pilot.
  if (g.task?.phase === 'mine' && w.entities[g.task.src]?.stock < 1) release(g)
  if (g.dest || g.task || g.role === 'survey' || g.fab || w.tick % 10 !== 0) return
  g.automatic = true
  if (dist(g, home) > 180) {
    g.dest = { x: home.x, y: home.y }
    g.status = 'Returning to temple'
    return
  }
  const neighbors = live(w, f.id).filter(b => b.kind === 'building' && !b.paused && dist(b, home) <= 180)
    .sort((a, b) => dist(g, a) - dist(g, b))
  if (g.inv.length && f.charge > 22) {
    const store = neighbors.find(b => b.built && buildings[b.type]?.storage && room(w, b) > 0)
    if (store && !cmdEconomy(w, f, 'unload', { target: store.id })) return
  }
  if (f.charge > 22 && !(g.inCombat > w.tick - 60)) {
    const site = neighbors.find(b => !b.built && !b.foundation && buildings[b.type]?.cost &&
      covers(b.inv, constructionCost(b)))
    if (site && !cmdEconomy(w, f, 'assist', { target: site.id })) return
  }
  if (dist(g, home) > 44) g.dest = { x: home.x, y: home.y }
  g.status = 'Guarding temple'
}
