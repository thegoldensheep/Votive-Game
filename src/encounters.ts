import { delivered } from './economicHistory'
import { dist, live, log, type Encounter, type Entity, type World } from './model'
import { earnAP } from './growth'
import { useEnergy, unavailable } from './energy'
import { march, travelUnit } from './gates'
import { contents, refreshPledges, room, storageCapacity } from './production'
import { reveal } from './regions'
import { maxHealth, soldierStats, stationOf } from './military'
import { cmdUnit, mobilize, standDown, tickUnit, unitIssue, unitRoster } from './units'
import {
  battleWon, enemyAttack, fieldCast, formations, guardianHP, marchSpell, ruinRank, ruinStats, soldierAttack,
} from './battle'

export { formations, guardianHP, ruinRank, ruinStats, escortPositions, nextWave } from './battle'

export function wounded(w: World, d: Entity) {
  return !!d && (isSoldier(d) || !!stationOf(w, d)) && d.hp !== undefined && d.hp < maxHealth(d)
}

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
    (e.hp ?? maxHealth(e)) > 0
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
    // Previously queued challenges listed individuals. Honor them only if
    // they still describe one complete unit. Seat order determines the front.
    const legacy = p.actor === undefined && Array.isArray(p.actors)
    const id = legacy ? w.entities[p.actors[0]]?.post : p.actor
    const station = typeof id === 'string' && w.entities[id]
    if (!station || station.type !== 'station') return 'Choose a military station'
    const members = unitRoster(w, station)
    const issue = unitIssue(w, station, members)
    if (issue) return issue
    const units = members.filter(isSoldier).map((d) => d.id)
    const support = members.filter((d) => d.dotType === 'faith').map((d) => d.id)
    const matches = (ids: unknown, current: string[]) =>
      Array.isArray(ids) && ids.length === current.length && current.every((id) => ids.includes(id))
    if ((p.actors !== undefined || p.support !== undefined) &&
      (!matches(p.actors, units) || !matches(p.support ?? [], support)))
      return 'Choose the entire unit from one military station'
    const formation = p.formation === undefined ? f.formation ?? 'shield' : p.formation
    if (!formations.includes(formation)) return 'Choose a formation'
    const stats = ruinStats(w, ruin)
    ruin.hp = stats.hp
    f.formation = formation
    f.encounter = {
      ruin: ruin.id, units, support, formation,
      escorts: Array(ruinRank(w, ruin) - 1).fill(stats.escortHP),
    }
    standDown(w, station)
    for (const d of members) {
      mobilize(d)
      d.inBattle = true
      d.status = 'Marching to the ruin'
    }
    log(w, 'Guardian challenge begun', ruin.id, 'alert')
    return ''
  }
  if (action === 'retreat') {
    if (!f.encounter) return 'No active challenge'
    finish(w, false)
    return ''
  }
  return cmdUnit(w, action, p)
}

export function leaveEncounter(w: World, d: Entity) {
  const battle = w.factions.p.encounter
  if (!battle || !d.inBattle) return
  withdraw(d)
  battle.units = battle.units.filter((id) => id !== d.id)
  if (battle.support) battle.support = battle.support.filter((id) => id !== d.id)
  if (!battle.units.length) finish(w, false)
}

function withdraw(d: Entity) {
  delete d.inBattle
  delete d.strikeProgress
  if (d.hp !== undefined && d.hp < maxHealth(d)) {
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
    if (b.frontier || !storageCapacity(b)) continue
    for (const g of contents(f.loot)) {
      const n = Math.min(f.loot[g]!, room(b, g))
      if (!n) continue
      b.inv[g] = (b.inv[g] ?? 0) + n
      delivered(w, b, g, n)
      f.loot[g]! -= n
      if (!f.loot[g]) delete f.loot[g]
    }
  }
  refreshPledges(w)
  if (!contents(f.loot).length) delete f.loot
}

function finish(w: World, won: boolean) {
  const f = w.factions.p,
    battle = f.encounter!
  const ruin = w.entities[battle.ruin]
  const reward = ruinStats(w, ruin).reward
  for (const id of [...battle.units, ...(battle.support ?? [])]) withdraw(w.entities[id])
  delete f.encounter
  if (!won) {
    ruin.hp = guardianHP(w, ruin)
    log(w, 'Challenge ended · the guardian returns to rest', ruin.id, 'alert')
    return
  }
  ruin.defeated = true
  ruin.beacon = true
  reveal(w, ruin, 450)
  log(w, 'Guardian defeated · scouting beacon lit', ruin.id, 'alert')
  f.loot = { Orange: reward, Purple: reward, Lime: reward }
  deliverLoot(w)
  log(w, 'Victory · ' + reward + ' crystals of each color' + (f.loot ? ' · awaiting free storage' : ''), ruin.id, 'alert')
}

export function engaged(w: World, ruin: Entity) {
  const battle = w.factions.p.encounter
  if (!battle || battle.ruin !== ruin?.id || ruin.hp === 0) return []
  const soldiers = battle.units.map((id) => w.entities[id])
  if (battle.legacy) return soldiers.filter((d) => dist(d, ruin) <= ruin.r + 12.001)
  return battle.engagedAt === undefined ? [] : soldiers
}

export function damageGuardian(w: World, ruin: Entity, amount: number) {
  const battle = w.factions.p.encounter
  if (!battle || battle.ruin !== ruin.id) return
  ruin.hp = Math.max(0, (ruin.hp ?? guardianHP(w, ruin)) - amount)
  if (battleWon(battle, ruin)) finish(w, true)
}

// Preserve damage and timing for a challenge already under way in a pre-upgrade save.
function legacyFight(w: World, ruin: Entity) {
  if (w.tick % 20) return
  const party = engaged(w, ruin)
  if (!party.length) return
  for (const d of party) earnAP(d, 'hit')
  damageGuardian(w, ruin, party.length * (4 + (w.factions.p.levels.tactics ?? 0)))
  if (!w.factions.p.encounter) return
  const first = party[0]
  first.hp = Math.max(0, (first.hp ?? 100) - 6)
  earnAP(first, 'hurt')
  if (!first.hp) leaveEncounter(w, first)
}

export function tickEncounters(w: World) {
  const f = w.factions.p
  if (f.age < 2) return
  if (f.loot && w.tick % 20 === 0) deliverLoot(w)
  const home = w.entities[f.temple]
  for (const d of live(w, 'p')) {
    if (d.unitOrder) tickUnit(w, d)
    if ((!d.returningHome && !d.patrol) || unavailable(d)) continue
    if (d.returningHome) {
      const hp = maxHealth(d)
      if (travelUnit(w, d, home, 55, home.r + 6)) {
        d.status = 'Recovering at the temple'
        if (w.tick % 20 === 0) d.hp = Math.min(hp, (d.hp ?? hp) + soldierStats(w, d).healing)
      }
      if (d.hp === hp) {
        delete d.returningHome
        d.status = 'Returning to station'
      }
    } else if (d.patrol) {
      useEnergy(d)
      const post = w.entities[d.post!]
      if (travelUnit(w, d, d.patrolReturn ? post : d.patrol, 55, d.patrolReturn ? post.r + 6 : 0))
        d.patrolReturn = !d.patrolReturn
    }
  }
  const battle = f.encounter
  if (!battle) return
  const ruin = w.entities[battle.ruin]
  ruin.hp ??= guardianHP(w, ruin)
  if (battleWon(battle, ruin)) return finish(w, true)
  const party = advanceEncounter(w, battle, ruin)
  if (battle.legacy) return
  if (battleWon(battle, ruin)) return finish(w, true)
  for (const d of party) if (d.hp === 0) leaveEncounter(w, d)
}

// Shared by the live challenge and the station preview. Leave rewards,
// recovery and resetting the guardian to the caller.
export function advanceEncounter(w: World, battle: Encounter, ruin: Entity) {
  const home = w.entities[w.factions.p.temple]
  const soldiers = battle.units.map((id) => w.entities[id])
  const casters = (battle.support ?? []).map((id) => w.entities[id])
  const party = [...soldiers, ...casters]
  marchSpell(w, battle, ruin, casters)
  for (const d of party) useEnergy(d)
  // Survivors hold their positions, even if a gate reactivates during combat.
  if (battle.engagedAt === undefined) {
    const positions = party.map((d) => {
      const rear = d.dotType === 'faith'
      const row = rear ? casters : soldiers
      const offset = row.indexOf(d) - (row.length - 1) / 2
      const spacing = battle.formation === 'spread' ? 0.84 : battle.formation === 'shield' ? 0.4 : 0.58
      const angle = Math.atan2(home.y - ruin.y, home.x - ruin.x) + offset * spacing
      const radius = ruin.r + (rear ? 34 : 12)
      return { x: ruin.x + radius * Math.cos(angle), y: ruin.y + radius * Math.sin(angle) }
    })
    const speed = 55 * ((battle.swiftUntil ?? 0) > w.tick ? 1.25 : 1)
    if (battle.legacy) {
      party.forEach((d, i) => travelUnit(w, d, positions[i], speed))
      legacyFight(w, ruin)
      return party
    }
    if (!march(w, party, positions, speed)) return party
    for (const d of party)
      d.status = d.dotType === 'faith' ? 'Supporting the expedition' : 'Facing the guardian'
    battle.engagedAt = w.tick
  }
  for (const d of casters) {
    fieldCast(w, battle, ruin, d, party)
    if (battleWon(battle, ruin)) return party
  }
  for (const d of soldiers) {
    soldierAttack(w, battle, ruin, d)
    if (battleWon(battle, ruin)) return party
  }
  enemyAttack(w, battle, ruin, soldiers, casters)
  return party
}
