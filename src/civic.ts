import { World, Faction, Entity, Point, ID, Lot, live, log, dist, move, Good, spawn } from './model'
import {
  prices,
  prayers,
  devotionCosts,
  active,
  prerequisite,
  numerals,
  tech,
  works,
  bills,
  stageBill,
  Bill,
} from './discoveries'
import { divineDemand, isSpell, nextUpgrade, payMana, prayTick, spellLesson, upgrades } from './mana'
import { ages } from './data'
import { release, local, jobs, recipes, productionOrder } from './economy'
import { codes, count, spend, put, take } from './stock'
import { pulse } from './war'
export { panelCivic } from './civicPanel'

export function bonus(f: Faction, id: string) {
  if (!f?.tech?.includes(id) || !Object.hasOwn(tech, id)) return 0
  const [, , base, focused] = tech[id]
  return f.focus?.[id[1]] === id ? (focused ?? base * 1.25) : base
}
export function blessed(f: Faction, id: string): boolean {
  return f?.state === 'Alive' && !!f.blessings?.includes(id)
}
interface Field extends Point {
  name: string
  r: number
  until: number
  hp: number
}
export function field(w: World, u: Entity, name: string): Field | undefined {
  const f = w.factions[u.owner]
  if (f?.state !== 'Alive') return
  return f.fields?.find((x: Field) => x.name === name && x.until > w.tick && dist(u, x) <= x.r)
}
export function haste(w: World, u: Entity, building = false) {
  return field(w, u, 'Hasten') ? (building && blessed(w.factions[u.owner], 'Inspiration') ? 1.5 : 1.35) : 1
}
export function powerInfo(w: World, f: Faction, name: string) {
  const high = prayers.some((row) => row[3] === name),
    price = high ? 80 : 35,
    duration = active[name]
  const cooldown = Math.max(0, Math.ceil(((f.cooldowns?.[name] ?? 0) - w.tick) / 20))
  const radius = name === 'Shelter' && blessed(f, 'Refuge') ? 150 : 110
  const error =
    !blessed(f, name) || !f.equipped?.includes(name) || duration === undefined
      ? 'Equip a learned power at the temple.'
      : cooldown
        ? 'Recharging · ' + cooldown + ' s'
        : (f.charge ?? 100) < price
          ? 'Need ' + price + ' mana.'
          : ''
  return { radius, price, duration, cooldown, error }
}

type Receipt = { tick: number; target: ID; label: string; source: string }
function record(w: World, f: Faction, key: string, e: Entity, label: string, max = 1, source = e.id) {
  f.proof ??= {}
  const list: Receipt[] = (f.proof[key] ??= [])
  if (list.length < max && !list.some((r) => r.source === source)) {
    list.push({ tick: w.tick, target: e.id, label, source })
    f.check = true
    if (key.startsWith('star') && f.id === 'p') log(w, label, e.id, 'age')
  }
}
export function onSite(w: World, f: Faction, e: Entity) {
  record(w, f, 'site', e, 'Survey · ' + e.name)
}
export function onManifest(w: World, b: Entity) {
  record(w, w.factions[b.owner], 'manifest', b, 'Manifest · ' + b.name)
}
export function onBuild(w: World, b: Entity, lots: Lot[]) {
  const f = w.factions[b.owner]
  if (!f) return
  const used = (g: Good) => lots.filter((l) => l.g === g && l.owner === f.id).reduce((s, l) => s + l.n, 0)
  if (['depot', 'habitat', 'relay', 'hub'].includes(b.type)) record(w, f, b.type, b, b.name)
  if (['garden', 'court', 'tower'].includes(b.type)) record(w, f, 'support', b, b.name)
  if (b.type === 'dock' && used('B') >= 4) record(w, f, 'dock', b, b.name + ' · 4 domestic circuits')
  if (b.type === 'accumulator' && used('E') >= 2)
    record(w, f, 'accumulator', b, b.name + ' · 2 domestic cells')
  if (
    ['hall', 'watch', 'workshop'].includes(b.type) &&
    b.home !== f.temple &&
    used('O') > 0 &&
    used('A') > 0 &&
    lots.every((l) => l.origin === b.home && l.owner === f.id && (l.g === 'O' || l.local))
  ) {
    record(w, f, 'industry' + b.home, b, b.name + ' · local ore & alloy')
  }
}
// Retrofit swaps only the foreign subset. The recovered units remain physical
// and never enter the external production ledger.
export function retrofitNeed(b: Entity) {
  const g: Good = b.type === 'dock' ? 'B' : 'E'
  const total = g === 'B' ? 4 : 2
  const missing = total - count(b.installed ?? [], g, (l) => l.owner === b.owner)
  return { g, missing, total }
}
function retrofit(w: World, f: Faction, b: Entity) {
  const { g, missing } = retrofitNeed(b)
  if (b.staging || b.expedition || b.dead || b.owner !== f.id || missing <= 0) {
    delete b.retrofit
    return
  }
  const foreign = (l: Lot) => l.owner !== f.id
  const domestic = (l: Lot) => l.owner === f.id
  ;(b.request ??= {})[g] = missing + count(b.inv, g, foreign)
  if (count(b.inv, g, domestic) < missing || count(b.installed, g, foreign) < missing || b.paused) return
  const swap = take(b.installed, g, missing, foreign)
  put(b.installed, take(b.inv, g, missing, domestic))
  spawn(w, {
    kind: 'cache',
    inv: swap,
    x: b.x + b.r + 5,
    y: b.y,
    owner: b.owner,
    home: b.home,
    name: 'Recovered components',
    r: 6,
  })
  onBuild(w, b, b.installed)
  delete b.retrofit
  delete b.request[g]
  if (f.id === 'p') log(w, b.name + ' retrofitted', b.id, 'build')
}
export function onBirth(w: World, u: Entity, lots: Lot[]) {
  const f = w.factions[u.owner]
  if (
    u.home !== f.temple &&
    count(lots, 'O') === 8 &&
    lots.every((l) => l.origin === u.home && l.owner === f.id && l.g === 'O')
  )
    record(w, f, 'birth' + u.home, u, u.name + ' · 8 local ore')
}
interface Batch {
  g: Good
  qty: number
  dots: number
  all: number
  home: ID
  local: boolean
  producer: ID
}
export function onBatch(w: World, b: Entity, inputs: Lot[], output: Lot[], cooled = false) {
  const f = w.factions[b.owner],
    o = output[0]
  if (!f || !o?.batch) return
  if (cooled && o.g === 'A') record(w, f, 'cooled', b, b.name + ' · ' + o.batch, 3, o.batch)
  const imported = inputs.find((l) => l.via && l.owner === f.id && l.origin !== b.home && l.origin)
  if (imported && f.proof?.hub)
    record(
      w,
      f,
      'route' + b.home,
      b,
      b.name +
        ' · ' +
        o.batch +
        ' used ' +
        imported.g +
        ' from ' +
        (w.entities[imported.origin]?.name ?? imported.origin) +
        (imported.carrier ? ' via ' + (w.entities[imported.carrier]?.name ?? imported.carrier) : ''),
      2,
      o.batch,
    )
  if (
    (o.g === 'K' && !f.proof?.coolant) ||
    (o.g === 'A' &&
      ((f.proof?.alloy?.length ?? 0) < 2 || (b.home !== f.temple && !f.proof?.['alloy' + b.home])))
  ) {
    f.pending ??= {}
    const batch: Batch = {
      g: o.g,
      qty: count(output, o.g),
      dots: 0,
      all: 0,
      home: b.home,
      producer: b.id,
      local: inputs.filter((l) => l.g === 'O').every((l) => l.owner === f.id && l.origin === b.home),
    }
    f.pending[o.batch] ??= batch
  }
}
const firstUse: Partial<Record<Good, string>> = {
  A: 'Alloy delivered · Build a workshop in Industry',
  W: 'Wire delivered · Supply a circuit fabricator in Coordination',
  B: 'Circuits delivered · Fit 4 in a trade dock',
  E: 'Energy cells delivered · Install 2 in an accumulator',
  T: 'Starsteel delivered · Each landmark stage takes 10',
}
export function onReceipt(w: World, u: Entity, d: Entity, lots: Lot[]) {
  const f = w.factions[d.owner]
  if (!f || u.owner !== f.id) return
  if (d.type === 'assembly') {
    const m = landmarks(w).find((m) => m.host === d.id && m.stage < 3)
    if (m) m.carrier = u.id
  }
  for (const lot of lots) {
    if (lot.owner !== f.id) continue
    const home = w.entities[d.home]
    if (home) {
      if (lot.via && lot.origin !== home.id && u.role === 'route') {
        home.isolatedSince = w.tick
        lot.carrier = u.id
      }
      if (lot.g === 'O' || lot.g === 'A') home['last' + lot.g] = w.tick
    }
    if (lot.delivered) continue
    if (u.kind === 'dot' && lot.g === 'O' && d.id === f.temple) {
      if (!f.proof?.ore && dist(d, w.entities[f.god]) > d.r + 30) record(w, f, 'star0', u, 'First Orbit')
      record(w, f, 'ore', u, u.name + ' · ' + lot.n + ' ore → ' + d.name)
    }
    if (u.kind === 'dot' && lot.g === 'X') record(w, f, 'crystal', u, u.name + ' · crystal → ' + d.name)
    if (!lot.batch) continue
    const hint = firstUse[lot.g]
    if (f.id === 'p' && hint && !f.proof?.['use' + lot.g]) {
      record(w, f, 'use' + lot.g, u, hint, 1, lot.batch)
      log(w, hint, d.id, 'discover')
    }
    const x: Batch | undefined = f.pending?.[lot.batch]
    if (!x) continue
    // Outputs contain two units. Preserve a one-bit receipt for each. Duplicate
    // delivery callbacks after a save or retry cannot fill the missing half.
    const delivered = ((1 << lot.n) - 1) << (lot.offset ?? 0)
    x.all |= delivered
    if (u.kind === 'dot') x.dots |= delivered
    if (x.all !== (1 << x.qty) - 1) continue
    const text =
      (w.entities[x.producer]?.name ?? x.producer) + ' · ' + lot.batch + ' via ' + u.name + ' → ' + d.name
    if (x.g === 'A') {
      if (x.dots === x.all) record(w, f, 'alloy', u, text, 2, lot.batch)
      if (x.local && d.home === x.home && x.home !== f.temple) record(w, f, 'alloy' + x.home, u, text)
    }
    if (x.g === 'K') record(w, f, 'coolant', u, text)
    delete f.pending[lot.batch]
  }
}

function operating(w: World, f: Faction, city: Entity) {
  if (!city || city.dead || !city.built || city.owner !== f.id) return false
  let ore = false,
    worker = false
  for (const e of Object.values(w.entities)) {
    if (e.dead) continue
    if (e.kind === 'resource' && e.type === 'O' && e.regen > 0 && dist(e, city) <= 360) ore = true
    if (e.owner === f.id && e.home === city.id && e.kind === 'dot') worker = true
    if (ore && worker) return true
  }
  return false
}
export function evidence(w: World, f: Faction, n: number) {
  const req = (label: string, key: string, goal = 1, now?: boolean) => {
    const receipts: Receipt[] = f.proof?.[key] ?? []
    const value = now === undefined ? receipts.length : +now
    return { label, key, goal, value, met: value >= goal, receipts, current: now !== undefined }
  }
  const required: ReturnType<typeof req>[] = [],
    choice: typeof required = []
  if (n === 2) {
    required.push(
      req('Dot delivered ore to temple', 'ore'),
      req('Foundry batches delivered by dots', 'alloy', 2),
    )
    choice.push(
      req('Build a depot', 'depot'),
      req('Build a habitat', 'habitat'),
      req('Build a relay', 'relay'),
    )
  } else if (n === 3) {
    required.push(req('Deliver a coolant batch', 'coolant'), req('Dot delivered surveyed crystal', 'crystal'))
    choice.push(
      req('Complete cooled alloy batches', 'cooled', 3),
      req('Learn II discoveries', 'learn2', 2),
      req('Earn a blessing', 'blessing'),
    )
  } else if (n === 4) {
    required.push(req('Trade dock with 4 domestic circuits', 'dock'), req('Survey a viable hub site', 'site'))
    choice.push(
      req('Build a court, garden or tower', 'support'),
      req('Learn III discoveries', 'learn3', 2),
      req('Stage a full hub manifest', 'manifest'),
    )
  } else if (n === 5) {
    const hubs = live(w, f.id).filter((e) => e.type === 'hub')
    const ok = (key: string, id: ID) => !!f.proof?.[key + id]
    const activeHubs = hubs.filter((e) => operating(w, f, e))
    const score = (b: Entity) => +ok('birth', b.id) * 2 + +ok('alloy', b.id) * 2 + +ok('industry', b.id)
    const hub = activeHubs.sort((a, b) => score(b) - score(a))[0]
    const route = Object.keys(f.proof ?? {})
      .filter((k) => k.startsWith('route'))
      .sort((a, b) => f.proof[b].length - f.proof[a].length)[0]
    required.push(
      req('Active capital', 'capital', 1, operating(w, f, w.entities[f.temple])),
      req('Active colony' + (hub ? ' · ' + hub.name : ''), 'colony', 1, !!hub),
      req('Colony birth from local ore', 'birth' + hub?.id),
      req('Colony delivered local alloy', 'alloy' + hub?.id),
      req('Accumulator with 2 domestic cells', 'accumulator'),
    )
    choice.push(
      req('Batches consuming imports in one city', route ?? 'route', 2),
      req('Local hall, watch post or workshop in this colony', 'industry' + hub?.id),
    )
  }
  return { required, choice, ready: required.every((c) => c.met) && choice.some((c) => c.met) }
}

interface Landmark extends Point {
  i: number
  stage: number
  legacyBill?: Bill
  host: ID
  owner: ID
  a: ID
  b: ID
  region: Point
  paused: boolean
  work: number
  local: boolean
  crew: ID[]
  carrier?: ID
  active: boolean
  completed?: number
  funded: boolean
}
export function landmarks(w: World): Landmark[] {
  return w.landmarks ?? []
}
export function way(w: World, a: ID, b: ID) {
  return landmarks(w).some(
    (m) => m.i === 1 && m.stage === 3 && ((a === m.a && b === m.b) || (a === m.b && b === m.a)),
  )
    ? 1.25
    : 1
}
export function rawBudget(goals: Bill, stock: Bill) {
  // Reverse the production DAG before rounding. Each intermediate is expanded just once.
  const remaining = { ...goals }
  const unmet = (g: Good) => Math.max(0, (remaining[g] ?? 0) - (stock[g] ?? 0))
  let smelts = 0
  for (const type of productionOrder) {
    const { g, input } = recipes[type],
      batches = Math.ceil(unmet(g) / 2)
    if (g === 'A') smelts = batches
    for (const key of Object.keys(input) as Good[])
      remaining[key] = (remaining[key] ?? 0) + input[key]! * batches
  }
  const raw: Bill = {}
  for (const g of codes)
    if (!productionOrder.some((type) => recipes[type].g === g)) raw[g] = unmet(g)
  return { raw, smelts }
}
function advanceWork(w: World, f: Faction, m: Landmark, crew: Entity[]) {
  const host = w.entities[m.host]
  if (!host || host.dead || host.owner !== f.id || m.paused) return
  if (w.tick % 20 === 0) m.active = operating(w, f, w.entities[m.a])
  if (!m.active || !host.powered || host.paused) return
  const bill = stageBill(m.i, m.stage, m.legacyBill)
  if (!m.funded) {
    host.request = bill
    if (!spend(w, host.inv, bill, works[m.i] + ' · stage ' + (m.stage + 1))) return
    m.funded = true
    host.request = {}
  }
  const here = crew.filter((u) => u.civicHost === m.host)
  here.forEach((u, i) => {
    if (!m.crew.includes(u.id)) m.crew.push(u.id)
    m.work += [10, 7, 4][i] * haste(w, u, true)
  })
  if (m.work < 24000) return
  m.work = 0
  m.stage++
  m.funded = false
  if (m.stage === 3) {
    m.completed = w.tick
    if (f.id === 'p') log(w, works[m.i] + ' dedicated', host.id, 'build')
    for (const id of m.crew) w.entities[id]?.history.push('Built ' + works[m.i] + ' · tick ' + w.tick)
    host.local = false
  } else host.request = stageBill(m.i, m.stage, m.legacyBill)
}
function cast(w: World, f: Faction, name: string, p: Point) {
  const { error, price, radius, duration } = powerInfo(w, f, name)
  if (error) return error
  const god = w.entities[f.god],
    pos = p.x === undefined ? god : p
  if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y) || dist(pos, god) > 110)
    return 'Choose a center within 110 of your ship.'
  if (name === 'Renewal') {
    const seam = live(w)
      .filter(
        (e) =>
          e.kind === 'resource' &&
          e.surveyed?.[f.id] &&
          e.type !== 'F' &&
          dist(e, pos) <= e.r + 22 &&
          dist(e, god) <= e.r + 35,
      )
      .sort((a, b) => dist(a, pos) - dist(b, pos))[0]
    if (!seam || seam.stock >= seam.cap) return 'Bring the ship beside a surveyed, depleted seam.'
    if (w.tick < seam.nextRenewal)
      return 'Seam recovering · ' + Math.ceil((seam.nextRenewal - w.tick) / 20) + ' s'
    const restored = Math.min(100, seam.cap - seam.stock)
    seam.stock += restored
    seam.renewed = (seam.renewed ?? 0) + restored
    seam.nextRenewal = w.tick + 12000
    if (f.id === 'p') log(w, 'Restored ' + restored + ' ' + seam.type, seam.id, 'discover')
  } else if (name === 'Pulse') pulse(w, f, god)
  else
    (f.fields ??= []).push({
      name,
      x: pos.x,
      y: pos.y,
      hp: name === 'Shelter' ? 200 : 0,
      until: w.tick + duration * 20,
      r: radius,
    })
  payMana(f, price)
  ;(f.cooldowns ??= {})[name] = w.tick + (price === 35 ? 500 : 1800)
  return ''
}

export function staff(w: World, f: Faction): Entity[] {
  return (f.civicStaff ?? [])
    .map((id: ID) => w.entities[id])
    .filter((u: Entity) => u && !u.dead && u.owner === f.id && ['study', 'pray', 'project'].includes(u.role))
}
export function pendingPosts(w: World, f: Faction, role: string) {
  const job = role === 'study' ? 'Research' : role === 'pray' ? 'Pray' : ''
  return job ? live(w, f.id).filter((u) => u.nextPost?.job === job && u.pinJob === job) : []
}
export function canPost(u: Entity) {
  return local(u) && !u.manual && !u.pinJob && !u.draft && !count(u.inv) && !['study', 'pray', 'project'].includes(u.role)
}
export function halls(w: World, f: Faction, role: string) {
  const all = live(w, f.id).filter((b) => b.kind === 'building' && b.built)
  if (role === 'study') return all.filter((b) => b.type === 'temple' || b.type === 'hall')
  if (role === 'pray') return all.filter((b) => b.type === 'temple' || b.type === 'court').slice(0, 4)
  return all.filter((b) => b.type === 'assembly' && landmarks(w).some((m) => m.host === b.id && m.stage < 3))
}
function assign(w: World, f: Faction, u: Entity, a: string, id?: ID) {
  if (!u || u.owner !== f.id || u.dead || u.kind !== 'dot' || !canPost(u))
    return 'Choose a local civilian without cargo or a locked post.'
  if (f.age < (a === 'project' ? 5 : 1)) return 'This calling opens in a later age.'
  const current = staff(w, f),
    pending = pendingPosts(w, f, a),
    capacity = a === 'study' ? 1 : a === 'pray' ? 4 : 3
  const b = halls(w, f, a).find(
    (b) =>
      (!id || b.id === id) &&
      (b.home === u.home || (a === 'pray' && b.id === f.temple)) &&
      current.filter((v) => v.role === a && v.civicHost === b.id).length +
        pending.filter((v) => v.nextPost.site === b.id).length < capacity,
  )
  if (!b) return 'No free local places.'
  const j = jobs(w.entities[u.home])
  if (a === 'pray' && !j.Pray) j.Pray = 2
  if (a === 'study' && !j.Research) j.Research = 2
  release(u)
  u.role = a
  u.civicHost = b.id
  u.status = 'Approaching ' + b.name
  u.seat = Array.from({ length: capacity }, (_, i) => i).find(
    (i) => !current.some((v) => v.role === a && v.civicHost === b.id && v.seat === i),
  )
  f.civicStaff = [...current.map((x) => x.id), u.id]
  return ''
}
function start(w: World, f: Faction, p: any) {
  const b = w.entities[p.target],
    other = w.entities[p.other]
  if (
    f.age < 5 ||
    !b ||
    b.dead ||
    !b.built ||
    b.owner !== f.id ||
    b.type !== 'assembly' ||
    !b.powered ||
    !operating(w, f, w.entities[b.home])
  )
    return 'Select a powered hall in an active settlement.'
  if (!Number.isInteger(p.i) || !bills[p.i] || landmarks(w).some((m) => m.host === b.id && m.stage < 3))
    return 'One active work per hall.'
  if (
    p.i === 1 &&
    (!other || other.id === b.home || !['temple', 'hub'].includes(other.type) || !operating(w, f, other))
  )
    return 'Choose another active settlement.'
  if (
    !Number.isFinite(p.x) ||
    !Number.isFinite(p.y) ||
    dist(b, p) > 100 ||
    live(w).some((e) => (e.kind === 'building' || e.kind === 'resource') && dist(e, p) < e.r + 20) ||
    landmarks(w).some((m) => dist(m, p) < 40)
  )
    return 'Choose a clear site within 100 of the hall.'
  const m: Landmark = {
    i: p.i,
    host: b.id,
    x: p.x,
    y: p.y,
    a: b.home,
    b: other?.id ?? '',
    owner: f.id,
    stage: 0,
    work: 0,
    crew: [],
    funded: false,
    paused: false,
    active: true,
    local: false,
    region: { x: p.x + 3072, y: p.y },
  }
  ;(w.landmarks ??= []).push(m)
  b.request = stageBill(m.i, 0)
  return ''
}
function upgradeMana(w: World, f: Faction) {
  const work = f.manaWork
  if (!work) return
  const b = w.entities[work.site], upgrade = upgrades[work.id]
  if (b && nextUpgrade(f, b) === work.id) {
    if (b.paused || !b.powered || !spend(w, b.inv, upgrade.cost, upgrade.name)) return
    if (work.id === 'conduit') {
      b.conduit = true
      f.conduitSite = b.id
      for (const key of Object.keys(upgrade.cost)) delete b.request[key]
    } else f.reservoir = (f.reservoir || 0) + 1
    if (f.id === 'p') log(w, upgrade.name + ' installed', b.id, 'build')
  }
  delete f.manaWork
  divineDemand(w, f)
}

const actions = [
  'manaUpgrade',
  'retrofit',
  'study',
  'pray',
  'project',
  'unpost',
  'learn',
  'unlearnQueue',
  'earlier',
  'refocus',
  'bless',
  'equip',
  'cast',
  'startWork',
  'holdWork',
  'localWork',
  'scanRegion',
]
export function cmdCivic(w: World, f: Faction, a: string, p: any): string | undefined {
  if (!actions.includes(a)) return
  if (f.state !== 'Alive') return 'Requires a living god.'
  const id: string = p.target
  if (typeof id !== 'string') return 'Select a target.'
  const u = w.entities[id]
  if (a === 'manaUpgrade') {
    const choice = u && nextUpgrade(f, u)
    if (!choice || choice !== p.upgrade || f.age < upgrades[choice].age || f.manaWork ||
        (choice === 'conduit' && w.entities[f.conduitSite]?.conduit && !w.entities[f.conduitSite].dead))
      return 'Check the site, age and pending upgrades.'
    f.manaWork = { site: id, id: choice }
    divineDemand(w, f)
    return ''
  }
  if (a === 'retrofit') {
    if (
      !u ||
      u.owner !== f.id ||
      u.dead ||
      !u.built ||
      !['dock', 'accumulator'].includes(u.type) ||
      !u.installed ||
      !retrofitNeed(u).missing
    )
      return 'Select a structure with foreign components.'
    if (u.staging || u.expedition) return 'Release the manifest or finish the expedition first.'
    const { g } = retrofitNeed(u)
    if (u.retrofit) {
      delete u.retrofit
      delete u.request[g]
      return ''
    }
    u.retrofit = g
    ;(f.retrofits ??= []).push(u.id)
    retrofit(w, f, u)
    return ''
  }
  if (a === 'cast') return cast(w, f, id, p)
  if (a === 'startWork') return start(w, f, p)
  if (a === 'holdWork' || a === 'localWork' || a === 'scanRegion') {
    const m = landmarks(w).find(
      (m) =>
        m.owner === f.id && m.host === id && (a === 'scanRegion' ? m.i === 0 && m.stage === 3 : m.stage < 3),
    )
    if (!m) return 'Work unavailable.'
    if (a === 'holdWork') m.paused = !m.paused
    else if (a === 'localWork') {
      m.local = !m.local
      u.local = m.local
    } else if (Number.isFinite(p.x) && Number.isFinite(p.y)) m.region = { x: p.x, y: p.y }
    else return 'Select a sector.'
    return ''
  }
  if (a === 'unpost') {
    if (!staff(w, f).includes(u)) return 'Post no longer occupied.'
    release(u)
    delete u.civicHost
    return ''
  }
  if (['study', 'pray', 'project'].includes(a)) return assign(w, f, u, a, p.site)
  if (a === 'bless' || a === 'equip') {
    const branch = prayers.find((row) => row.includes(id))
    if (!branch) return 'Unknown blessing.'
    const rank = branch.indexOf(id),
      known: string[] = (f.blessings ??= []),
      eq: string[] = (f.equipped ??= [])
    if (a === 'bless') {
      if (
        known.includes(id) ||
        f.age < rank + 2 ||
        (rank > 0 && !known.includes(branch[rank - 1])) ||
        f.devotion < devotionCosts[rank]
      )
        return 'Check age, Devotion and earlier blessings.'
      f.devotion -= devotionCosts[rank]
      known.push(id)
      record(w, f, 'blessing', w.entities[f.temple], id)
      if (Object.hasOwn(active, id) && eq.length < 2) eq.push(id)
    } else {
      if (!Object.hasOwn(active, id) || !known.includes(id)) return 'Learn this power first.'
      if (eq.includes(id)) eq.splice(eq.indexOf(id), 1)
      else if (eq.length === 2) return 'Unequip a power first.'
      else eq.push(id)
    }
    return ''
  }
  if (!Object.hasOwn(tech, id) && !isSpell(id)) return 'Unknown discovery.'
  const q: string[] = (f.learnQueue ??= []),
    idx = q.indexOf(id)
  if (a === 'unlearnQueue' || a === 'earlier') {
    if (idx < 0) return 'No longer queued.'
    const next = q.slice()
    next.splice(idx, 1)
    if (a === 'earlier') next.splice(Math.max(0, idx - 1), 0, id)
    if (next.some((node, i) => {
      if (!isSpell(node)) return false
      const { requires } = spellLesson(node)
      return requires && !f.tech.includes(requires) && !next.slice(0, i).includes(requires)
    })) return 'Keep prerequisite spells before their upgrades.'
    f.learnQueue = next
    divineDemand(w, f)
    return ''
  }
  if (isSpell(id)) {
    const lesson = spellLesson(id)
    if (a !== 'learn' || f.age < lesson.rank || q.length >= 3 || idx >= 0 ||
      f.tech.includes(id) || (lesson.requires && ![...f.tech, ...q].includes(lesson.requires)))
      return 'Check spell, age and earlier lessons.'
    q.push(id)
    divineDemand(w, f)
    return ''
  }
  if (a === 'refocus') {
    if (!f.tech.includes(id) || f.focus?.[id[1]] === id) return 'Choose a different learned discovery.'
    f.focus ??= {}
    if (!f.focus[id[1]]) f.focus[id[1]] = id
    else if (!f.switching) f.switching = { id, left: 1200 }
    else return 'Finish switching focus first.'
    return ''
  }
  if (
    f.age < +id[1] ||
    idx >= 0 ||
    q.length >= 3 ||
    f.tech.includes(id) ||
    !prerequisite(id, [...f.tech, ...q])
  )
    return 'Check age, prerequisites and queue space.'
  q.push(id)
  return ''
}

function teach(w: World, f: Faction) {
  const id = f.learnQueue?.[0]
  if (isSpell(id)) {
    const lesson = spellLesson(id)
    const temple = w.entities[f.temple]
    if (f.age < lesson.rank || f.tech.includes(id) ||
      (lesson.requires && !f.tech.includes(lesson.requires)) ||
      f.knowledge < lesson.knowledge || !spend(w, temple.inv, lesson.cost, lesson.name)) return
    f.knowledge -= lesson.knowledge
    f.tech.push(id)
    f.learnQueue.shift()
    divineDemand(w, f)
    if (f.id === 'p') log(w, lesson.name + ' learned', f.god, 'discover')
    return
  }
  if (
    !id ||
    !prerequisite(id, f.tech) ||
    +id[1] > f.age ||
    f.knowledge < prices[+id[1]] ||
    f.tech.includes(id)
  )
    return
  f.knowledge -= prices[+id[1]]
  f.tech.push(id)
  f.learnQueue.shift()
  divineDemand(w, f)
  const name = tech[id][0]
  record(w, f, 'learn' + id[1], w.entities[f.temple], name, 4, id)
  if (f.id === 'p') log(w, 'Learned ' + name, f.temple, 'discover')
}
function workPosts(w: World, f: Faction) {
  let temple = 0,
    researchers = 0,
    prayers = 0
  const progress = f.id === 'p' ? 1 : w.productivity
  const present: Entity[] = []
  f.templePrayers = 0
  const roster = staff(w, f)
  if (roster.length !== f.civicStaff?.length) f.civicStaff = roster.map((u) => u.id)
  for (const u of roster) {
    const b = w.entities[u.civicHost],
      home = w.entities[u.home]
    const site = u.role === 'project' ? landmarks(w).find((m) => m.host === b?.id && m.stage < 3) : undefined
    if (!b || !home || b.dead || b.owner !== f.id || (u.role === 'project' && !site)) {
      release(u)
      continue
    }
    const job = u.role === 'study' ? 'Research' : u.role === 'pray' ? 'Pray' : 'Build'
    if (!jobs(home)[job]) {
      u.status = job + ' is off · free post to return'
      continue
    }
    const angle = u.role === 'study' ? Math.PI * 0.25 : (u.seat * Math.PI) / 2
    const t = site ?? b,
      reach = site ? 18 : b.r + 8
    if (!move(u, { x: t.x + reach * Math.cos(angle), y: t.y + reach * Math.sin(angle) }, 55 * haste(w, u))) {
      u.status = 'Travelling · ' + b.name
      continue
    }
    if (b.paused || (b.type !== 'temple' && !b.powered)) {
      u.status = b.paused ? 'Post paused' : 'Waiting for power'
      continue
    }
    if (u.role === 'study') {
      if (b.type === 'temple') temple = 1
      else researchers++
      u.status = 'Studying · ' + b.name
    }
    if (u.role === 'pray') {
      if (b.id === f.temple) f.templePrayers++
      if (f.age < 2) {
        u.status = 'Living worship · restoring mana'
        continue
      }
      prayers++
      if (u.prayerTick === undefined) {
        u.prayerTick = w.tick
        u.history.push('First prayer · tick ' + w.tick)
      }
      u.officiated = (u.officiated ?? 0) + 1
      if (u.officiated >= 200) {
        f.devotion++
        u.officiated = 0
      }
      u.status = 'Living worship · ' + ((200 - u.officiated) / 20).toFixed(1) + ' s'
    }
    if (site) {
      u.status = site.paused
        ? 'Work paused'
        : site.funded
          ? 'Building ' + works[site.i]
          : 'Waiting for stage materials'
      present.push(u)
    }
  }
  f.worshippers = prayers
  // Knowledge has units of 1/1600. The slowest hall at 0.1× contributes one unit per step.
  const units =
    (2 * temple + 4 * Math.min(3, researchers) + Math.max(0, researchers - 3)) * Math.round(progress * 10)
  f.studyRate = units / 80
  if (units) {
    f.knowledge = (Math.round(f.knowledge * 1600) + units) / 1600
    if (f.switching && --f.switching.left <= 0) {
      const id = f.switching.id
      f.focus[id[1]] = id
      delete f.switching
    }
  }
  teach(w, f)
  for (const m of landmarks(w)) if (m.owner === f.id && m.stage < 3) advanceWork(w, f, m, present)
}
function honors(w: World, f: Faction) {
  const all = live(w, f.id),
    t = w.entities[f.temple],
    dots = all.filter((e) => e.kind === 'dot')
  const cities = all.filter((b) => b.built && (b.type === 'temple' || b.type === 'hub'))
  const god = w.entities[f.god]
  let productive = 0
  for (const c of cities) {
    const producing = c.lastO > w.tick - 1200 && c.lastA > w.tick - 1200
    if (producing) productive++
    if (!producing || god.task?.phase === 'mine') delete c.handsSince
    else if (w.tick - (c.handsSince ??= w.tick) >= 6000) record(w, f, 'star1', c, 'In Good Hands')
    if (c.type === 'hub') {
      if (!operating(w, f, c)) c.isolatedSince = w.tick
      else if (w.tick - (c.isolatedSince ??= w.tick) >= 12000) record(w, f, 'star2', c, 'Far From Home')
    }
  }
  for (const r of f.routes ?? w.routes ?? [])
    if ((!r.f || r.f === f.id) && r.trips >= 10 && r.regions?.length >= 3)
      record(w, f, 'star3', w.entities[r.a] ?? t, 'The Long Road')
  if (f.veteranReturned) record(w, f, 'star4', t, 'A Life in Service')
  const soldiers = dots.filter((u) => u.role === 'soldier').length
  if (f.ritual?.returned && dots.length - soldiers >= f.ritual.c) record(w, f, 'star5', t, 'A Second Dawn')
  if (
    f.relics?.length &&
    dots.some((e) => e.history.some((s) => s.startsWith('Found sanctuary'))) &&
    dots.some((e) => e.history.some((s) => s.startsWith('Restored ')))
  )
    record(w, f, 'star6', t, 'Inheritance')
  if (productive >= 3 && soldiers >= 200) record(w, f, 'star7', t, 'Many Lights')
}
export function tickCivic(w: World) {
  for (const f of Object.values(w.factions)) {
    if (f.state !== 'Alive') {
      if (f.fields?.length) f.fields = []
      f.worshippers = 0
      f.templePrayers = 0
      f.studyRate = 0
      f.check = true
      continue
    }
    upgradeMana(w, f)
    const conduit = w.entities[f.conduitSite]
    f.conducting = !!(conduit?.conduit && !conduit.dead && conduit.owner === f.id && conduit.powered && !conduit.paused)
    if (f.fields?.length) f.fields = f.fields.filter((x: Field) => x.until > w.tick)
    if (f.civicStaff?.length || f.studyRate || f.worshippers || f.learnQueue?.length || w.landmarks?.length)
      workPosts(w, f)
    else f.templePrayers = 0
    if (f.templePrayers) prayTick(f)
    if (f.retrofits?.length)
      f.retrofits = f.retrofits.filter((id: ID) => {
        const b = w.entities[id]
        if (!b?.retrofit) return false
        retrofit(w, f, b)
        return !!b.retrofit
      })
    if (w.tick % 20 === 0) honors(w, f)
    if (f.check || (f.age === 4 && w.tick % 20 === 0)) {
      f.check = false
      while (f.age < 5) {
        const proof = evidence(w, f, f.age + 1)
        if (!proof.ready) break
        f.age++
        ;(f.awards ??= {})[f.age] = [...proof.required, ...proof.choice]
          .filter((c) => c.met)
          .map((c) => c.key)
        const text = numerals[f.age] + ' · ' + ages[f.age]
        record(w, f, 'age' + f.age, w.entities[f.temple], text)
        if (f.id === 'p') {
          const unlock = ['', '', 'Wire mills and workshops', 'Circuits and refits', 'Colonies and Starsteel', 'Enduring works']
          log(w, text + ' · ' + unlock[f.age], f.temple, 'age')
        }
      }
    }
  }
}
