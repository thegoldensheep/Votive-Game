import { battleWon } from './battle'
import { advanceEncounter, cmdEncounter, leaveEncounter } from './encounters'
import { maxEnergy, tickEnergy } from './energy'
import type { Entity, Formation, World } from './model'
import { unitRoster } from './units'

export interface ExpeditionForecast {
  outcome: 'victory' | 'retreat' | 'uncertain'
  remainingHP: number
  losses: number
  exhausted: number
  seconds: number
  arrivalEnergy?: number
  firstLoss?: number
}

// Cache one selected expedition per world. A running game clock alone should
// not rerun the forecast when the party and remaining cooldowns are unchanged.
const last = new WeakMap<World, { key: string; result: ExpeditionForecast }>()

export function expeditionForecast(w: World, ruin: Entity, station: Entity, formation: Formation) {
  const f = w.factions.p
  const members = unitRoster(w, station)
  const remaining = (t?: number) => Math.max(0, (t ?? 0) - w.tick)
  const key = JSON.stringify([ruin.id, ruin.x, ruin.y, ruin.r, station.id, formation,
    f.gates, f.levels.tactics, f.levels.faithEnergy, members.map(d => [
      d.id, d.seat, d.x, d.y, d.dotType, d.level, d.hp, d.energy, maxEnergy(d, w), d.infinite, d.career,
      d.militaryRanks, d.faithRanks, d.strikeProgress, d.growth, d.pouch, d.fieldMode, d.fieldSpells,
      d.fieldSpells?.map(id => remaining(d.fieldCooldowns?.[id])),
      remaining((d.fieldCastAt ?? -20) + 20), remaining(d.fleetUntil),
    ])])
  const cached = last.get(w)
  if (cached?.key === key) return cached.result

  // Copy only the selected expedition. No unrelated simulation, rewards,
  // automatic orders, future gate changes or discretionary divine spells.
  const selected = [ruin, station, w.entities[f.temple], ...members]
  const copy: World = structuredClone({
    ...w, events: [], entities: Object.fromEntries(selected.map(e => [e.id, e])),
    factions: { p: { ...f, work: undefined, network: undefined } },
  })
  if (cmdEncounter(copy, 'challenge', { actor: station.id, target: ruin.id, formation })) return
  const target = copy.entities[ruin.id]
  const battle = copy.factions.p.encounter!
  const result: ExpeditionForecast = {
    outcome: 'uncertain', losses: 0, exhausted: 0, remainingHP: target.hp!, seconds: 0,
  }
  function withdraw(world: World, d: Entity) {
    if (d.dotType === 'military') {
      result.losses++
      result.firstLoss ??= Math.ceil((world.tick - (battle.engagedAt ?? w.tick)) / 20)
      if (d.hp !== 0) result.exhausted++
    }
    leaveEncounter(world, d)
    // Withdrawn members no longer affect the projection. Skip their journeys
    // home and recovery instead of copying every bed and rest stop.
    d.dead = true
  }

  // Bound the work even for extremely distant destinations or custom maps.
  while (copy.factions.p.encounter && copy.tick - w.tick < 3600) {
    copy.tick++
    const party = advanceEncounter(copy, battle, target)
    if (battle.engagedAt === copy.tick) {
      result.arrivalEnergy = Math.min(...party.filter(d => d.dotType === 'military')
        .map(d => d.infinite ? Infinity : Math.floor((d.energy ?? maxEnergy(d, copy)) / 20)))
    }
    result.remainingHP = target.hp!
    result.seconds = Math.ceil((copy.tick - w.tick) / 20)
    if (battleWon(battle, target)) {
      result.outcome = 'victory'
      break
    }
    for (const d of party) if (d.hp === 0) withdraw(copy, d)
    tickEnergy(copy, withdraw)
  }
  if (!copy.factions.p.encounter) result.outcome = 'retreat'
  last.set(w, { key, result })
  return result
}
