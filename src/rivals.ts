/**
 * Rival settlements use ordinary orders. No construction, materials, terrain
 * knowledge or elapsed work is injected by the planner. Military strategy
 * runs in companies.ts, including contacts with other machine players.
 */
import { World, Faction, Point, live, dist } from './model'
import { buildings } from './data'
import { available, beds, birth, cmdEconomy, local, place, release } from './economy'
import { site, survey, known } from './vision'
import { count } from './stock'
import { canRekindle, spellRank } from './mana'
import { rekindle } from './pilot'
import { changeService } from './companies'
import { canPost, cmdCivic } from './civic'
import { found, stage, candidates, cmdFrontier, routes } from './frontier'

const temperaments = ['Builder', 'Guardian', 'Expansionist', 'Opportunist']
function seed(s: string) {
  let h = 2166136261
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h >>> 0
}
function around(c: Point, a: number, r: number) {
  return { x: c.x + Math.round(Math.cos(a) * r), y: c.y + Math.round(Math.sin(a) * r) }
}
const by = (center: Point) => (a: Point, b: Point) => dist(a, center) - dist(b, center)
function decide(w: World, f: Faction) {
  const t = w.entities[f.temple],
    g = w.entities[f.god]
  if (!t || t.dead || g.dead) return
  const salt = seed(w.seed + '/beliefs/' + f.id)
  f.personality ??= temperaments[salt % 4]
  const guard = f.personality === 'Guardian',
    builder = f.personality === 'Builder',
    expander = f.personality === 'Expansionist'
  const school = guard || f.personality === 'Opportunist' ? 'ember' : 'tide'
  const all = live(w),
    our = all.filter((e) => e.owner === f.id)
  const fields = all.filter((e) => e.kind === 'resource' && e.seen?.[f.id] !== undefined).sort(by(t))
  const workers = our.filter((d) => d.home === t.id && local(d))
  const ore = fields.find((e) => e.type === 'O')
  if (!ore) return
  const issue = (a: string, p: any) => cmdEconomy(w, f, a, p)
  const atHome = dist(g, t) < 340
  const travel = (p: Point) => {
    release(g)
    g.dest = { x: p.x, y: p.y }
    g.status = 'In flight'
  }
  const colony = our.find((b) => b.type === 'hub')
  const staging = our.find((b) => b.built && b.type === 'dock')
  const seen = fields.filter((e) => e.type === 'O' && dist(t, e) > 760 && dist(t, e) < 1500)
  const rift = fields.find((e) => e.type === 'F' && dist(t, e) < 1500)
  const catalyst = fields.find((e) => e.type === (school === 'ember' ? 'R' : 'Z') && dist(e, t) < 410)
  // Choose a colony site with a surveyed ore seam and space for a
  // collector inside the service area of the future hub.
  const target = !colony && rift
    ? seen.sort(by(rift)).find((e) => {
        const p = site(w, f, e)
        return p && dist(p, rift) < 400
      })
    : undefined
  if (canRekindle(w, f)) rekindle(w, f)
  if (f.recalling) return
  const order = (a: string, target: string) => cmdCivic(w, f, a, { target })
  const worshipping = our.some((d) => d.role === 'pray' && d.civicHost === t.id)
  if (!worshipping && (workers.length >= 3 || f.charge < 20)) {
    const unladen = workers.find((d) => !d.firstTrip && canPost(d))
    if (unladen) order('pray', unladen.id)
    else if (f.charge < 20 && !workers.length) {
      // A remote civilian or a demobilized veteran can walk back to the
      // altar. Their presence rules out an emergency mana allowance.
      const remote = our.find((d) => !d.firstTrip && canPost(d))
      const scholar = our.find((d) => d.role === 'study')
      const veteran = our.find((d) => d.role === 'soldier' && !d.service)
      if (remote) order('pray', remote.id)
      else if (scholar && !order('unpost', scholar.id)) order('pray', scholar.id)
      else if (veteran && !our.some((d) => d.service?.action === 'release'))
        changeService(w, f, veteran.id, 'release')
    }
  }
  // The pilot supplies the first workers and can rebuild after a loss.
  if (workers.length < 4) {
    if (!atHome && !g.dest) travel(t)
    if (!g.fab && available(w, g, 'O') >= 8) birth(w, g)
    if (atHome && g.task?.phase !== 'mine') issue('mine', { target: ore.id })
  } else if (g.role !== 'survey' && !g.dest) {
    const crystal = fields.find((e) => e.type === 'X' && !e.scanned[f.id] && dist(e, t) < 410)
    const localCrystal = colony && fields.find(
      (e) => e.type === 'X' && dist(e, colony) < 510 && !e.scanned[f.id],
    )
    const ember = fields.find((e) => e.type === 'R' && dist(e, t) < 410)
    if (count(g.inv) && atHome) {
      if (!g.task || g.task.phase !== 'deliver') issue('unload', { target: t.id })
    } else if (crystal) survey(w, f, crystal.id)
    else if (f.age >= 3 && !colony && !target && seen.some((e) => !e.scanned[f.id])) {
      survey(w, f, seen.find((e) => !e.scanned[f.id])!.id)
    } else if (f.age >= 3 && !colony && !target && atHome) travel({ x: t.x, y: t.y - 1024 })
    else if (f.age >= 3 && !colony && !target && dist(t, g) < 2100) {
      const i = (f.scoutIndex = (f.scoutIndex ?? 0) + 1)
      travel(around(t, i * 0.64, 1024))
    } else if (rift && !rift.scanned[f.id] && f.age >= 3) survey(w, f, rift.id)
    else if (localCrystal) survey(w, f, localCrystal.id)
    else if (f.age >= 3 && catalyst && !catalyst.scanned[f.id]) survey(w, f, catalyst.id)
    else if (f.age >= 4 && ember && !ember.scanned[f.id]) survey(w, f, ember.id)
    else if (!atHome || dist(g, t) > 120) travel(around(t, -1.8, 80))
  }

  for (const city of [t, ...(colony?.built ? [colony] : [])]) {
    const capital = city === t
    const locals = our.filter((b) => b.home === city.id)
    const population = locals.filter((b) => b.kind === 'dot')
    const buildingsHere = locals.filter((b) => b.kind === 'building')
    const completed = buildingsHere.filter((b) => b.built)
    const has = (type: string) => buildingsHere.some((b) => b.type === type)
    const countType = (type: string) => buildingsHere.filter((b) => b.type === type).length
    const open = beds(w, city)
    const targetPop = capital
      ? f.age === 1
        ? 6
        : f.age === 2
          ? guard
            ? 19
            : 16
          : f.age === 3
            ? 26
            : 34
      : f.age >= 5
        ? 18
        : 12
    const anySite = buildingsHere.some((b) => !b.built)
    if (f.age >= 2 && !city.target?.O) issue('band', { target: city.id, g: 'O', low: 9, high: 16 })
    if (
      open > 0 &&
      population.length < targetPop &&
      !city.fab &&
      available(w, city, 'O') >= 8 &&
      (population.length < 5 || !anySite || available(w, city, 'O') >= 14)
    )
      birth(w, city)
    // With one pioneer, spending the first 8 ore on a neighbor can
    // double throughput before assigning fuel, logistics and building work.
    if (!population.length || (!capital && population.length < 3 && open > 0)) continue
    if (anySite) continue
    const near = completed.find((b) => buildings[b.type]?.power > 0 && !b.powered)
    const priority: string[] = []
    if (open === 0 && population.length < targetPop && !has('habitat')) priority.push('habitat')
    if (!has('solar') || near) priority.push('solar')
    if (!has('foundry')) priority.push('foundry')
    if (capital) {
      if (!has('habitat')) priority.push('habitat')
      if (f.age >= 2) {
        if (!has('depot')) priority.push('depot')
        if (guard && !has('training')) priority.push('training')
        if (!has('condenser')) priority.push('condenser')
        if (!has('mill')) priority.push('mill')
        if (!builder && !expander && !has('training')) priority.push('training')
        if (!has('hall')) priority.push('hall')
        if (!has('training')) priority.push('training')
        if (guard && !has('defense')) priority.push('defense')
        if (builder && countType('foundry') < 2) priority.push('foundry')
      }
      if (f.age >= 3) {
        if (!has('fabricator')) priority.push('fabricator')
        if (!has('dock')) priority.push('dock')
        if (!expander && !has('tower')) priority.push('tower')
        if (!has('defense')) priority.push('defense')
        if ((!expander || f.age >= 4) && !has('garden')) priority.push('garden')
      }
    } else {
      // Expansionists spend their early surplus on supply lines. An
      // independent watch post is the fallback if no imports arrive.
      const exchange =
        expander && f.age === 4 && (!has('accumulator') || (f.proof?.['route' + city.id]?.length ?? 0) >= 2)
      for (const type of [...(exchange ? [] : ['watch']), 'depot', 'condenser', 'mill', 'fabricator'])
        if (!has(type)) priority.push(type)
      if (rift?.scanned[f.id] && dist(city, rift) < 400) {
        for (const type of ['collector', 'plant', 'accumulator']) if (!has(type)) priority.push(type)
        if (f.age >= 5)
          for (const type of ['forge', 'assembly']) if (!has(type)) priority.push(type)
      }
    }
    if (open === 0 && population.length < targetPop) priority.unshift('habitat')
    if (capital && expander && !has('depot')) priority.unshift('depot')
    const type = priority[0]
    if (!type) continue
    const center = type === 'collector' ? rift! : (near ?? city)
    // Prefer short legs to the receiving root. Respect clearance for every
    // placement, and never assume a foreign point is visible.
    for (let i = 0; i < 128; i++) {
      const p = around(
        center,
        i * 2.39996 + (salt % 100) / 20,
        type === 'collector' ? 62 : 53 + Math.floor(i / 16) * 29,
      )
      if (known(w, f, p) && !place(w, f, type, { ...p, local: !capital && type === 'watch' })) break
    }
  }

  if (workers.length >= 6) {
    const candidate = workers.filter(canPost).sort((a, b) => Number(!!a.task) - Number(!!b.task))[0]
    const assigned = our.filter((d) => d.role === 'pray').length
    if (candidate) {
      if (f.age >= 2 && assigned < (builder ? 1 : 2) && workers.length >= 8) {
        issue('jobs', { target: t.id, job: 'Pray', value: 2 })
        order('pray', candidate.id)
      } else order('study', candidate.id)
    }
  }
  const nextSpell = spellRank(f, school) + 1
  if (f.age >= nextSpell && (nextSpell === 2 || catalyst?.scanned[f.id]) && (f.learnQueue?.length ?? 0) < 3)
    order('learn', school + nextSpell)
  for (const n of [1, 2, 3, 4, 5]) {
    if (f.age < n) break
    for (const path of guard ? 'gisl' : expander ? 'slig' : 'ilsg') {
      const id = path + n
      if (f.tech.includes(id)) {
        if (!f.focus?.[n]) order('refocus', id)
      } else if ((f.learnQueue?.length ?? 0) < 3) order('learn', id)
    }
  }
  const smelter = our.find((b) => b.type === 'foundry' && b.built)
  if (smelter && !smelter.cool && f.age === 2 && !expander) issue('cool', { target: smelter.id, value: true })
  if (f.devotion >= 20)
    for (const id of guard ? ['Shelter', 'Pulse', 'Hasten'] : ['Hasten', 'Shelter', 'Pulse'])
      order('bless', id)
  if (f.equipped?.includes('Hasten') && atHome && f.charge >= 55)
    cmdCivic(w, f, 'cast', { target: 'Hasten', x: t.x, y: t.y })
  if (f.equipped?.includes('Shelter') && g.hp < g.maxHp)
    cmdCivic(w, f, 'cast', { target: 'Shelter', x: g.x, y: g.y })
  // An expansionist's first shipment of refined alloy can supply
  // fabrication at the new hub. Only a consuming batch proves exchange.
  if (expander && f.age === 4 && colony?.built && staging?.powered && workers.length > 6) {
    const link = routes(w).find((r) => r.f === f.id && r.g === 'A' && !r.closed && !r.retire)
    if (!link) {
      const supplier = our.find(
        (b) => b.home === t.id && buildings[b.type]?.storage && b.built && available(w, b, 'A') >= 6,
      )
      if (supplier)
        cmdFrontier(w, f, 'route', { target: supplier.id, to: colony.id, g: 'A', keep: 2, goal: 12, crew: 1 })
    }
  }
  // Watch actual colony output before assigning an export crew.
  if (f.age >= 5 && colony?.built && staging?.powered && our.some((b) => b.type === 'assembly' && b.built)) {
    const link = routes(w).find((r) => r.f === f.id && r.g === 'E' && !r.closed && !r.retire)
    if (!link) {
      const supplier = our.find(
        (b) => b.home === colony.id && buildings[b.type]?.storage && b.built && available(w, b, 'E') >= 2,
      )
      if (supplier && candidates(w, supplier).length >= 2)
        cmdFrontier(w, f, 'route', {
          target: supplier.id,
          to: staging.id,
          g: 'E',
          keep: 0,
          goal: 10,
          crew: 1,
          back: 'B',
          max: 6,
        })
    }
  }
  if (!colony && staging && workers.length > 6) {
    if (!staging.staging) stage(w, f, staging.id)
    if (target && f.age >= 4) {
      const first = candidates(w, staging)[0]
      if (first) found(w, f, staging.id, target.id, first.id, expander ? 5 : 3)
    }
  }
}

export function tickRivals(w: World) {
  if (w.tick % 20 === 0) settleFrontier(w)
  for (const f of Object.values(w.factions)) {
    if (f.id === 'p' || f.state !== 'Alive') continue
    if (w.tick % 40 === seed(f.id) % 40) decide(w, f)
  }
}

// A chart never spawns a neighbor. A pilot, pioneer or scouting party must
// actually come within 3,600 units. Never overwrite explored terrain.
import { foundFaction, palette, hex } from './factions'
const stems = [
  'Nacre',
  'Sundial',
  'Cinder',
  'Prism',
  'Oriel',
  'Ash',
  'Rune',
  'Moth',
  'Hearth',
  'Bell',
  'Vale',
  'Solace',
]
const endings = ['Arc', 'Tide', 'Rise', 'Chorus', 'Reef', 'Grove', 'Wake', 'Spire']
export function settleFrontier(w: World) {
  const unit = 1024,
    width = 8 * unit
  for (const e of live(w, 'p')) {
    if (e.kind !== 'dot' && e.kind !== 'god') continue
    const cx = Math.round(e.x / width),
      cy = Math.round(e.y / width)
    if (!cx && !cy) continue
    const id = 'r' + cx + '_' + cy
    if (w.factions[id]) continue
    const salt = seed(w.seed + ' / ' + id)
    const x = cx * width + ((salt % 3) - 1) * unit,
      y = cy * width + (((salt >>> 6) % 3) - 1) * unit
    const k = x / unit + ',' + y / unit
    if (w.chunks[k] || dist(e, { x, y }) > 3600) continue
    const taken = Object.values(w.factions).filter(
      (f) => f.id === 'p' || dist(w.entities[f.temple], { x, y }) < 10000,
    )
    const choices = palette.map((color, i) => {
      const selected = hex(color)
      const score = Math.min(...taken.map((f) => Math.hypot(...hex(f.color).map((n, j) => n - selected[j]))))
      return { color, score: score + ((salt + i) % 5) }
    })
    const color = choices.sort((a, b) => b.score - a.score)[0].color
    const stem = stems[salt % stems.length],
      ending = endings[(salt >>> 8) % endings.length]
    const full = stem + ' ' + ending
    const name = Object.values(w.factions).some((f) => f.name === full) ? full + ' ' + cx + '·' + cy : full
    const faction = foundFaction(w, id, name, color, x, y)
    faction.insignia = salt
  }
}
