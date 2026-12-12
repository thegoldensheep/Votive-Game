import { Entity, World, Faction, ID, Point, dist, live, player, log, move } from './model'
import { bonus, field } from './civic'
import { drop, release, jobs } from './economy'
import { record, spend } from './stock'
import { autoPilot, spellStats, payMana } from './mana'
import { military as M } from './military'
import { altar, fall, inherit, offer, recovery, survivors } from './ritual'
import { changeService, command, companies, credit, militaryAI, order, recruit, train } from './companies'
import { visible } from './vision'
export { forecast } from './ritual'
export { panelWar, ritualStrip } from './armyUI'
export { order, recruit }
export function cmdWar(w: World, f: Faction, a: string, p: any): string | undefined {
  if (a === 'offer') return offer(w, f, p.target, p.death)
  if (
    ![
      'autoRefit',
      'instructor',
      'enlist',
      'refit',
      'demobilize',
      'objective',
      'emergency',
      'inherit',
      'attack',
      'restore',
    ].includes(a)
  )
    return
  if (f.state !== 'Alive') return 'The living god must issue this order.'
  const e = w.entities[p.target]
  switch (a) {
    case 'enlist':
      return recruit(w, f, p.target, p.ids, p.minimum, p.company)
    case 'refit':
    case 'demobilize':
      return changeService(w, f, p.target, a === 'refit' ? 'refit' : 'release')
    case 'autoRefit':
      if (
        !e ||
        e.owner !== f.id ||
        e.dead ||
        e.type !== 'training' ||
        !e.built ||
        !Number.isInteger(p.reserve) ||
        p.reserve < 0 ||
        p.reserve > 100
      )
        return 'Choose a supply reserve.'
      if (e.keepRefit !== undefined) delete e.keepRefit
      else e.keepRefit = p.reserve
      return ''
    case 'instructor': {
      const v = w.entities[p.id]
      if (!e || e.dead || e.owner !== f.id || e.type !== 'training' || !e.built || !bonus(f, 'g5'))
        return 'Learn Veteran school first.'
      if (!p.id) {
        delete e.instructor
        return ''
      }
      if (v?.owner !== f.id || v.dead || v.role !== 'soldier' || !(v.rank > 0))
        return 'Choose an enlisted veteran.'
      e.instructor = v.id
      return ''
    }
    case 'objective': {
      const ids: ID[] = p.group
        ? companies(f)
            .filter((c) => c.members.length)
            .map((c) => c.id)
        : [p.company]
      if (!ids.length) return 'No company available.'
      for (const id of ids) {
        const error = order(w, f, id, p.objective, p.stance, p, p.target, p.queue, true)
        if (error) return error
      }
      for (const id of ids) order(w, f, id, p.objective, p.stance, p, p.target, p.queue)
      return ''
    }
    case 'emergency':
      return recovery(w, f)
    case 'inherit':
      return inherit(w, f, e, !!p.salvage)
    case 'attack':
      if (!e || e.owner === f.id || !targetable(w, e) || !visible(w, f, e)) return 'Select a visible hostile.'
      w.entities[f.god].focus = e.id
      return ''
    case 'restore':
      if (e?.kind !== 'building' || e.owner !== f.id || !e.built || e.dead || e.type === 'temple')
        return 'Select an ordinary active structure.'
      e.repair = !e.repair
      if (!e.repair && e.repairRequest && e.request?.A === 1) delete e.request.A
      return ''
  }
}
export function targetable(w: World, e: Entity) {
  const f = w.factions[e.owner]
  return (
    !e.dead &&
    !!f &&
    f.state !== 'Extinct' &&
    !(e.immune > w.tick) &&
    (e.kind === 'dot' ||
      e.kind === 'god' ||
      (e.kind === 'building' && (e.type !== 'temple' || f.state === 'Fallen')))
  )
}
export function pulse(w: World, f: Faction, center: Point) {
  if (f.state !== 'Alive') return
  for (const e of live(w))
    if (e.owner !== f.id && e.kind !== 'building' && targetable(w, e) && dist(center, e) <= 110) {
      e.pulse = (e.pulse || 0) + 18
      const angle = Math.atan2(e.y - center.y, e.x - center.x)
      e.x += 30 * Math.cos(angle)
      e.y += 30 * Math.sin(angle)
    }
  delete w.entities[f.god].immune
}
// Build a sparse combat index. Geometry is checked against live positions after movement.
function spatial(all: Entity[]) {
  // Bucket first by proximity and then by faction. A guard in the middle of
  // its own settlement should not have to score hundreds of friendly targets.
  const grid = new Map<number, Map<number, Map<string, Entity[]>>>()
  const cell = (v: number) => Math.floor(v / 96)
  for (const e of all) {
    const x = cell(e.x),
      y = cell(e.y)
    let col = grid.get(x)
    if (!col) grid.set(x, (col = new Map()))
    let owners = col.get(y)
    if (!owners) col.set(y, (owners = new Map()))
    let group = owners.get(e.owner)
    if (!group) owners.set(e.owner, (group = []))
    group.push(e)
  }
  return (p: Point, r: number, except?: string) => {
    const out: Entity[] = []
    for (let x = cell(p.x - r - 6); x <= cell(p.x + r + 6); x++) {
      const col = grid.get(x)
      if (!col) continue
      for (let y = cell(p.y - r - 6); y <= cell(p.y + r + 6); y++) {
        const owners = col.get(y)
        if (!owners) continue
        for (const [owner, group] of owners) {
          if (owner === except) continue
          for (const e of group) if (!e.dead && (p.x - e.x) ** 2 + (p.y - e.y) ** 2 <= r * r) out.push(e)
        }
      }
    }
    return out
  }
}
type Near = ReturnType<typeof spatial>
function restore(w: World, e: Entity, near: Near) {
  const f = w.factions[e.owner]
  if (
    e.kind === 'god' &&
    e.hp < e.maxHp &&
    !(e.inCombat > w.tick - 200) &&
    near(e, 45).some(
      (v) => v.owner === e.owner && v.built && ['hub', 'dock', 'temple', 'depot'].includes(v.type),
    )
  ) {
    e.hp = Math.min(e.maxHp, e.hp + 0.2)
  }
  if (e.kind !== 'building' || !e.built || e.type === 'temple') return
  if (e.type === 'garden' && e.powered && !e.paused) {
    const unit = near(e, 65).find(
      (u) => u.owner === e.owner && (u.kind === 'god' || u.kind === 'dot') && u.hp < u.maxHp,
    )
    e.request = { K: unit ? 1 : 0 }
    if (unit) {
      if (!(e.healing > 0) && spend(w, e.inv, { K: 1 }, 'Garden care')) e.healing = M.buildings.garden
      if (e.healing > 0) {
        const amount = Math.min(unit.maxHp - unit.hp, 0.3 * (1 + bonus(f, 'g3') / 100), e.healing)
        unit.hp += amount
        e.healing -= amount
      }
    }
  }
  if (!e.repair || f.state !== 'Alive') return
  if (e.hp >= e.maxHp) {
    delete e.repair
    if (e.repairRequest && e.request?.A === 1) delete e.request.A
    delete e.repairRequest
    return
  }
  const home = w.entities[e.home]
  if (!home || !jobs(home).Repair) return
  if (!(e.credit > 0) && !e.request?.A) {
    ;(e.request ??= {}).A = 1
    e.repairRequest = true
  } else if (e.credit > 0 && e.repairRequest && e.request?.A === 1) delete e.request.A
  if (!(e.credit > 0) && spend(w, e.inv, { A: 1 }, 'Repair ' + e.name)) e.credit = M.buildings.repair
  if (e.credit > 0) {
    const amount = Math.min(0.25, e.maxHp - e.hp, e.credit)
    e.hp += amount
    e.credit -= amount
  }
}
function strike(w: World, all: Entity[], near: Near) {
  const hits = new Map<Entity, number>(),
    assigned = new Map<Entity, number>()
  const add = (e: Entity, n: number) => {
    hits.set(e, (hits.get(e) || 0) + n)
  }
  const creditFor = (e: Entity, protect = false) => {
    const c = companies(w.factions[e.owner]).find((c) => c.id === e.company)
    if (!c) return
    if (!protect) c.hits++
    c.combat = w.tick
    // Settle XP after casualties. A destroyed attacker never earns the objective.
    e.contribution = { id: c.id, protect }
  }
  const escorts = new Set(all.filter((e) => e.rank >= 2 && e.role === 'soldier').map((e) => e.owner))
  const damage = (e: Entity, raw: number) => {
    const temple = e.type === 'temple'
    const shield = !temple && field(w, e, 'Shelter')
    if (shield && shield.hp > 0) {
      const block = Math.min(shield.hp, raw)
      shield.hp -= block
      raw -= block
    }
    if (!raw) return
    const allies =
      temple || !escorts.has(e.owner)
        ? []
        : near(e, 28).filter((u) => u !== e && u.owner === e.owner && u.role === 'soldier')
    const wall = allies.find((u) => u.rank === 2 && dist(u, e) <= 18)
    const anchor = allies.find((u) => u.rank === 3)
    const after = raw * (anchor ? 0.9 : 1) * (!temple && field(w, e, 'Sanctuary') ? 0.6 : 1)
    if (anchor) creditFor(anchor, true)
    if (wall) {
      add(wall, 0.2 * after)
      creditFor(wall, true)
    }
    add(e, Math.max(raw * 0.4, after * (wall ? 0.8 : 1)))
  }
  for (const e of all) {
    if (e.pulse) {
      damage(e, e.pulse)
      delete e.pulse
    }
    if (e.nextShot > w.tick || e.service || e.avoidCombat || e.hp <= 0) continue
    const stats =
      e.kind === 'god'
        ? M.god
        : e.role === 'soldier'
          ? M.soldier[e.rank || 0]
          : e.type === 'defense' && e.built && e.powered && !e.paused
            ? M.ring
            : null
    if (!stats) continue
    const f = w.factions[e.owner]
    const god = e.kind === 'god', guarding = god && autoPilot(f)
    if (god && (f.recalling || e.retreat || (e.immune > w.tick && !e.focus))) continue
    if (god && e.focus) {
      const target = w.entities[e.focus]
      if (!target || !targetable(w, target) || !visible(w, f, target)) delete e.focus
    }
    let best: Entity | undefined,
      score = Infinity
    for (const v of near(e, stats.range, e.owner)) {
      if (!targetable(w, v)) continue
      if (guarding && v.id !== e.focus &&
          (!(v.kind === 'god' || v.role === 'soldier' || v.type === 'defense') ||
            (dist(v, w.entities[f.temple]) > 180 && !(v.inCombat > w.tick - 60)))) continue
      if (e.owner !== player && w.aggression === 0) {
        if (v.kind !== 'god' && v.role !== 'soldier' && v.type !== 'defense') continue
        const shelter = w.entities[e.home]
        if ((!shelter || dist(shelter, e) > 360) && !(e.inCombat > w.tick - 100)) continue
      }
      const priority =
        v.id === e.focus
          ? -900
          : v.kind === 'god' || v.role === 'soldier' || v.type === 'defense'
            ? 0
            : v.type === 'temple'
              ? 5
              : 30
      const s = priority + Math.sqrt((v.x - e.x) ** 2 + (v.y - e.y) ** 2) + (assigned.get(v) || 0) * 15
      if (s < score) {
        score = s
        best = v
      }
    }
    if (!best || !visible(w, f, best)) continue
    const spell = god ? spellStats(f, dist(e, best)) : undefined
    if (spell && ((guarding && f.charge < 20 + spell.price) || !payMana(f, spell.price))) continue
    assigned.set(best, (assigned.get(best) || 0) + 1)
    delete e.immune
    e.nextShot = w.tick + stats.cooldown
    e.shot = { x: best.x, y: best.y, until: w.tick + 4 }
    e.inCombat = w.tick
    if (spell) {
      e.shot.spell = spell.spell
      const amount = best.kind === 'building' ? Math.min(12, spell.damage) : spell.damage
      damage(best, amount)
      if (spell.chains && best.kind !== 'building') {
        const extra = near(best, spell.spell === 'ember' ? 18 : 30, e.owner)
          .filter(v => v !== best && (v.role === 'soldier' || v.kind === 'god') &&
            targetable(w, v) && visible(w, f, v))
          .sort((a, b) => dist(best!, a) - dist(best!, b)).slice(0, spell.chains)
        e.shot.chains = extra.map(({ x, y }) => ({ x, y }))
        for (const target of extra) damage(target, amount / 4)
      }
    } else damage(best, stats.damage)
    if (e.role === 'soldier') {
      if (best.kind === 'god' || best.role === 'soldier' || best.type === 'defense') creditFor(e)
      else {
        const company = companies(f).find((c) => c.id === e.company)
        if (company) company.hits++
      }
    }
  }
  const dying: Faction[] = []
  for (const e of all) {
    const amount = hits.get(e) || 0
    const f = w.factions[e.owner]
    if (amount > 0) {
      e.hp = Math.max(0, e.hp - amount)
      e.inCombat = w.tick
      if (e.owner === player && !(f.alerted > w.tick - 120)) {
        f.alerted = w.tick
        log(w, e.name + ' under attack', e.id, 'alert')
      }
      if (
        e.kind === 'dot' &&
        ['mine', 'haul', 'operate', 'auto', 'build', 'recover'].includes(e.role) &&
        !e.draft
      ) {
        release(e)
        e.role = 'flee'
        e.status = 'Seeking shelter'
      }
    }
    if (e.hp > 0 || e.type === 'temple') continue
    if (e.kind === 'god') {
      dying.push(f)
      continue
    }
    const role = e.role
    drop(w, e)
    if (e.installed?.length) record(w, e.installed.splice(0), 'loss', 'Destroyed ' + e.name)
    e.role = role
    e.dead = true
    if (f.controlled === e.id) {
      f.controlled = f.god
      const g = w.entities[f.god]
      if (g.automatic) release(g)
      delete g.automatic
      delete g.retreat
    }
    e.died = w.tick
    e.status = 'Lost in combat'
    e.history.push('Lost in combat · tick ' + w.tick)
    if (e.owner === player && (f.lastDeath === undefined || w.tick - f.lastDeath >= 50)) {
      log(w, e.name + ' lost in combat', e.id, 'alert')
      f.lastDeath = w.tick
    }
  }
  for (const e of all)
    if (e.contribution) {
      const c = companies(w.factions[e.owner]).find((c) => c.id === e.contribution.id)
      if (c) credit(w, e, c, e.contribution.protect)
      delete e.contribution
    }
  for (const f of dying) fall(w, f)
}
export function tickWar(w: World) {
  const all = live(w).filter((e) => ['building', 'god', 'dot'].includes(e.kind))
  const factions = Object.values(w.factions)
  const actors = all.filter((e) => w.factions[e.owner] && w.factions[e.owner].state !== 'Extinct')
  if (all.length > actors.length) survivors(w, all)
  const near = spatial(actors)
  train(w, actors)
  for (const f of factions) {
    if (f.state === 'Extinct') continue
    militaryAI(w, f, actors)
    for (const c of companies(f)) command(w, f, c, near)
    f.peak = Math.max(
      f.peak || 0,
      actors.reduce((n, e) => n + Number(e.owner === f.id && e.kind === 'dot'), 0),
    )
  }
  for (const e of actors) {
    if (e.role === 'flee') {
      if (move(e, w.entities[e.home], 55, 14) || w.tick - e.inCombat > 160) release(e)
    }
    if (e.hp > 0) restore(w, e, near)
  }
  strike(w, actors, near)
  for (const f of factions) altar(w, f)
}

export function orderPreview(w: World, f: Faction, p: any) {
  const c = companies(f).find((c) => c.id === p.company)
  if (!c || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return 'Choose a destination'
  const members = c.members.map((id) => w.entities[id]).filter((e) => e && !e.dead && !e.service)
  if (!members.length) return 'No one is currently on duty'
  const seconds = Math.ceil(Math.max(...members.map((e) => dist(e, p) / M.soldier[e.rank || 0].speed)))
  const known = visible(w, f, p)
  const foes = known
    ? live(w).filter(
        (e) =>
          e.owner !== f.id &&
          (e.role === 'soldier' || e.kind === 'god' || e.type === 'defense') &&
          dist(e, p) < 150 &&
          visible(w, f, e),
      ).length
    : 0
  return (
    Math.round(dist(members[0], p)) +
    ' units · ~' +
    seconds +
    ' s · ' +
    (known ? foes + ' threats in sight' : 'Outside sight')
  )
}
