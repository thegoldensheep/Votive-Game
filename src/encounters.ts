import { dist, live, log, type Entity, type World } from './model'
import { useEnergy, unavailable } from './energy'
import { travelUnit } from './gates'
import { contents, room, storageCapacity } from './production'
import { reveal } from './regions'

export function isSoldier(e: Entity) {
  return e?.kind === 'dot' && e.owner === 'p' && !e.dead && e.dotType === 'military'
}

export function ready(w: World, e: Entity) {
  return (
    isSoldier(e) &&
    !unavailable(e) &&
    e.seated &&
    e.post &&
    w.entities[e.post]?.type === 'station' &&
    !e.patrol &&
    !e.returningHome &&
    !e.inBattle &&
    (e.hp ?? 100) > 0
  )
}

export function cmdEncounter(w: World, action: string, p: Record<string, any>): string | undefined {
  const f = w.factions.p
  if (action === 'challenge') {
    if (f.age < 2) return 'Ascend to challenge guardians'
    if (f.encounter) return 'Complete the current challenge first'
    if (f.loot) return 'Free storage for your last reward before challenging another ruin'
    const ruin = w.entities[p.target]
    if (ruin?.type !== 'ruin' || !ruin.seen || ruin.defeated || ruin.dead) return 'Choose an unbeaten ruin'
    if (
      !Array.isArray(p.actors) ||
      p.actors.length < 1 ||
      p.actors.length > 4 ||
      new Set(p.actors).size !== p.actors.length ||
      !p.actors.every((id: unknown) => typeof id === 'string' && ready(w, w.entities[id]))
    )
      return 'Choose one to four stationed military dots'
    ruin.hp = 300
    f.encounter = { ruin: ruin.id, units: [...p.actors] }
    for (const id of f.encounter.units) {
      const d = w.entities[id]
      d.inBattle = true
      d.seated = false
      d.status = 'Marching to the ruin'
    }
    log(w, 'Guardian challenge begun', ruin.id)
    return ''
  }
  if (action === 'retreat') {
    if (!f.encounter) return 'No active challenge'
    finish(w, false)
    return ''
  }
  if (action === 'patrol' || action === 'recall') {
    const d = w.entities[p.actor]
    if (action === 'recall') {
      if (!isSoldier(d) || unavailable(d) || !d.patrol) return 'Choose a patrolling military dot'
      delete d.patrol
      delete d.patrolReturn
      d.status = 'Returning to station'
      return ''
    }
    if (f.age < 2 || !f.levels.patrol) return 'Research patrols first'
    if (!ready(w, d)) return 'Choose a stationed military dot'
    const point = { x: p.x, y: p.y }
    if (
      !Number.isFinite(point.x) ||
      !Number.isFinite(point.y) ||
      Math.max(Math.abs(point.x), Math.abs(point.y)) >= 1e12
    )
      return 'Choose a patrol destination'
    d.seated = false
    d.patrol = point
    d.status = 'Patrolling'
    return ''
  }
}

export function leaveEncounter(w: World, d: Entity) {
  const battle = w.factions.p.encounter
  if (!battle || !d.inBattle) return
  withdraw(d)
  battle.units = battle.units.filter((id) => id !== d.id)
  if (!battle.units.length) finish(w, false)
}

function withdraw(d: Entity) {
  delete d.inBattle
  if ((d.hp ?? 100) < 100) {
    d.returningHome = true
    d.status = 'Retreating to temple'
  } else d.status = 'Returning to station'
}

// Keep any unclaimed reward separate from spendable stock until a compatible
// storehouse or the temple can receive it.
function deliverLoot(w: World) {
  const f = w.factions.p
  if (!f.loot) return
  for (const b of live(w, 'p')) {
    if (!storageCapacity(b)) continue
    for (const g of contents(f.loot)) {
      const n = Math.min(f.loot[g]!, room(b, g))
      if (!n) continue
      b.inv[g] = (b.inv[g] ?? 0) + n
      f.loot[g]! -= n
      if (!f.loot[g]) delete f.loot[g]
    }
  }
  if (!contents(f.loot).length) delete f.loot
}

function finish(w: World, won: boolean) {
  const f = w.factions.p,
    battle = f.encounter!
  const ruin = w.entities[battle.ruin]
  for (const id of battle.units) withdraw(w.entities[id])
  delete f.encounter
  if (!won) {
    ruin.hp = 300
    log(w, 'Challenge ended · the guardian returns to rest', ruin.id)
    return
  }
  ruin.defeated = true
  ruin.beacon = true
  reveal(w, ruin, 450)
  log(w, 'Guardian defeated · scouting beacon lit', ruin.id)
  f.loot = { Orange: 5, Purple: 5, Lime: 5 }
  deliverLoot(w)
  log(w, 'Victory · 5 crystals of each color' + (f.loot ? ' · awaiting free storage' : ''), ruin.id)
}

export function engaged(w: World, ruin: Entity) {
  const battle = w.factions.p.encounter
  if (!battle || battle.ruin !== ruin?.id) return []
  return battle.units.map((id) => w.entities[id]).filter((d) => dist(d, ruin) <= ruin.r + 12.001)
}

export function damageGuardian(w: World, ruin: Entity, amount: number) {
  ruin.hp = Math.max(0, (ruin.hp ?? 300) - amount)
  if (!ruin.hp) finish(w, true)
}

export function tickEncounters(w: World) {
  const f = w.factions.p
  if (f.age < 2) return
  if (f.loot && w.tick % 20 === 0) deliverLoot(w)
  const battle = f.encounter
  const home = w.entities[f.temple]
  for (const d of live(w, 'p')) {
    if (!isSoldier(d) || unavailable(d)) continue
    if (d.patrol || d.inBattle) useEnergy(d)
    if (d.returningHome) {
      if (travelUnit(w, d, home, 55, home.r + 6)) {
        d.status = 'Recovering at the temple'
        if (w.tick % 20 === 0) d.hp = Math.min(100, (d.hp ?? 100) + 2)
      }
      if (d.hp === 100) {
        delete d.returningHome
        d.status = 'Returning to station'
      }
    } else if (d.patrol) {
      const post = w.entities[d.post!]
      if (travelUnit(w, d, d.patrolReturn ? post : d.patrol, 55, d.patrolReturn ? post.r + 6 : 0))
        d.patrolReturn = !d.patrolReturn
    } else if (battle && d.inBattle) {
      const ruin = w.entities[battle.ruin]
      // Fan out along the near edge so all four dots remain individually selectable.
      const offset = battle.units.indexOf(d.id) - (battle.units.length - 1) / 2
      const angle = Math.atan2(home.y - ruin.y, home.x - ruin.x) + offset * 0.58
      const position = {
        x: ruin.x + (ruin.r + 12) * Math.cos(angle),
        y: ruin.y + (ruin.r + 12) * Math.sin(angle),
      }
      if (travelUnit(w, d, position)) d.status = 'Facing the guardian'
    }
  }
  if (!battle || w.tick % 20) return
  const ruin = w.entities[battle.ruin]
  const party = engaged(w, ruin)
  if (!party.length) return
  damageGuardian(w, ruin, party.length * (4 + (f.levels.tactics ?? 0)))
  if (!f.encounter) return
  const first = party[0]
  first.hp = Math.max(0, (first.hp ?? 100) - 6)
  if (!first.hp) {
    leaveEncounter(w, first)
  }
}
