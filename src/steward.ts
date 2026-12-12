import { Entity, Faction, Good, ID, Point, World, dist, live, log, player } from './model'
import { buildings, goods } from './data'
import { materialDetails, materialLink, supply } from './materialUI'
import { count } from './stock'
import {
  available,
  beds,
  capacity,
  cmdEconomy,
  connected,
  constructionCost,
  covering,
  canDirect,
  cycleTicks,
  housing,
  jobs,
  locked,
  outputSpace,
  placement,
  productionOrder,
  recipes,
  refitCost,
  refits,
  room,
  birth,
} from './economy'
import { bonus, landmarks, powerInfo } from './civic'
import { hallOverview, siteStaff } from './civicPanel'
import { contextOrders } from './orders'
import { routes } from './frontier'
import { military } from './military'
import { solar, sight } from './regions'
import { changeStaff, finishPost, workforce } from './labor'
import { canRekindle, manaCap, manaRate, shipBirthCost } from './mana'
import { numerals, works, stageBill } from './discoveries'
import { known, visible } from './vision'

type Site = Point & {
  type: string
  priority: number
  local?: boolean
  cool?: boolean
  targetBands?: Record<string, number[]>
  desired?: string
}
type Plan = { name: string; sites: Site[] }
const types = ['Mine', 'Haul', 'Build', 'Operate', 'Repair', 'Research', 'Pray', 'Recover']
const names = ['Off', 'Low', 'Normal', 'High', 'Urgent']
const raw = Object.keys(goods) as Good[]
const roots = ['temple', 'hub']
const planPower = (sites: Site[]) =>
  sites.reduce((sum, s) => sum + (s.type === 'solar' ? -12 : buildings[s.type].power) + (s.desired === 'rapid' ? 2 : 0), 0)
function planCost(sites: Site[]) {
  const total: Partial<Record<Good, number>> = {}
  for (const s of sites) {
    const upgrade = s.desired === 'rapid' || s.desired === 'buffer' ? refits[s.desired] : {}
    for (const g of raw) {
      const n = (buildings[s.type].cost[g] ?? 0) + (upgrade[g] ?? 0)
      if (n) total[g] = (total[g] ?? 0) + n
    }
  }
  return labelCost(total)
}
const getPlans = (f: Faction): Plan[] => f.plans ?? []
const getLimit = (f: Faction) => 3 + bonus(f, 'l5')
const isRoot = (b: Entity) => roots.includes(b.type) && b.built && !b.dead
const owned = (w: World, f: Faction) => live(w, f.id)
const round = (n: number) => Math.round(n * 10) / 10
const plain = (s: unknown) => (typeof s === 'string' ? s.trim().slice(0, 32) : '')

export function previewPlan(w: World, f: Faction, planIndex: number, p: Point) {
  const sites = getPlans(f)[planIndex]?.sites ?? []
  return sites.map((s) => {
    const pt = { ...s, targetBands: structuredClone(s.targetBands), x: p.x + s.x, y: p.y + s.y }
    return { ...pt, error: placement(w, f, s.type, pt).reason }
  })
}
export function planDetail(w: World, f: Faction, index: number, p: Point) {
  const sites = previewPlan(w, f, index, p)
  const ready = sites.filter((e) => !e.error)
  const blocked = sites.find((e) => e.error)
  const stores = owned(w, f).filter((b) => b.built && buildings[b.type]?.storage)
  const power = planPower(ready)
  const times = ready
    .map((s) => nearest(s, [...stores]))
    .flatMap((r, i) => (r ? [dist(r, ready[i]) / 55] : []))
  const avg = times.length ? round(times.reduce((a, b) => a + b, 0) / times.length) : 0
  const staff = ready.filter((s) => recipes[s.type] || s.type === 'hall').length
  return `<strong>${ready.length} / ${sites.length} valid · ${staff} posts</strong>
 <small>${power >= 0 ? power + ' power needed' : -power + ' spare power'} · average supply leg ${avg}s</small>
 ${blocked ? '<small class="warn">Omitting ' + (sites.length - ready.length) + ' · ' + esc(blocked.error) + '</small>' : ''}`
}
// A single settlement target includes soldiers, all pending fabricators and
// births paid by the ship. Only physically available local goods count.
function localCount(team: Entity[], city: Entity) {
  const residents = team.filter((e) => e.kind === 'dot' && e.home === city.id).length
  const pending = team.filter((e) => e.fab?.home === city.id).length
  return { residents, pending, due: Math.max(0, (city.census || 0) - residents - pending) }
}
function autoBlock(w: World, b: Entity, city: Entity, team: Entity[]) {
  if (b.paused) return 'Paused'
  if (!b.powered) return 'Waiting for power'
  if (b.fab) return 'Birth in progress'
  if (!city.census) return 'Set a settlement target below'
  if (!localCount(team, city).due) return 'Population target met or reserved'
  if (beds(w, city) < 1) return 'No open beds · add a habitat'
  const stock = (e: Entity) => Math.max(0, available(w, e, 'O') - locked(e, 'O'))
  if (stock(b) < 8) return 'Waiting for 8 iron ore here'
  if (city.keepOre) {
    const free = team.filter((e) => e.kind === 'building' && e.home === city.id && e.built &&
      !e.paused && (buildings[e.type]?.storage || (e.type === 'workshop' && e.autoBirth && e.powered)))
      .reduce((n, e) => n + stock(e), 0)
    if (free < 8 + city.keepOre) return 'Holding ' + city.keepOre + ' iron ore in reserve'
  }
  return ''
}
export function tickSteward(w: World) {
  if (w.tick % 20) return
  const f = w.factions[player]
  if (!f || f.state !== 'Alive') return
  const citizens = owned(w, f)
  for (const rival of Object.values(w.factions)) {
    if (rival === f || rival.state === 'Extinct') continue
    const sighted = live(w, rival.id).filter(
      (e) => (e.role === 'soldier' || e.kind === 'god') && visible(w, f, e),
    )
    if (!sighted.length) continue
    const point = nearest(sighted[0], [...citizens])
    if (point && w.tick - (rival.lastContact ?? -1200) >= 900) {
      log(
        w,
        rival.name +
          ' · ' +
          sighted.length +
          ' armed ' +
          (sighted.length === 1 ? 'contact' : 'contacts') +
          ' near ' +
          point.name,
        point.id,
        'alert',
      )
    }
    rival.lastContact = w.tick
  }
  // Recheck after every start so two powered workshops cannot claim the
  // same vacancy. Prefer workshops over the local hub or temple.
  for (const city of citizens.filter(isRoot)) {
    if (!city.census) continue
    const lines = citizens.filter((e) => e.type === 'workshop' && e.built && e.home === city.id && e.autoBirth)
    for (const line of [...lines, city])
      if (!autoBlock(w, line, city, citizens)) birth(w, line)
  }
  for (const e of citizens) {
    if (e.nextPost) finishPost(w, f, e)
    if (e.focusUntil && e.focusUntil <= w.tick) {
      e.priority = e.prevPriority ?? 2
      delete e.focusUntil
    }
    if (e.desired && e.built && !e.paused && !e.upgrading) {
      if (e.upgrade === e.desired || cmdEconomy(w, f, 'upgrade', { target: e.id, value: e.desired }) === '')
        delete e.desired
    }
  }
}

export function cmdSteward(w: World, f: Faction, a: string, p: any): string | undefined {
  if (
    ![
      'rename',
      'bookmark',
      'focusSite',
      'savePlan',
      'forgetPlan',
      'plan',
      'copyJobs',
      'census',
      'keepOre',
      'workforce',
      'autoBirth',
      'resetBand',
    ].includes(a)
  )
    return
  if (f.state !== 'Alive') return 'Requires a living god.'
  const b = w.entities[p.target]
  const plans = getPlans(f)
  if (a === 'forgetPlan' || a === 'plan') {
    if (f.age < 3 || !Number.isSafeInteger(p.index) || !plans[p.index]) return 'Missing district plan.'
    if (a === 'forgetPlan') {
      plans.splice(p.index, 1)
      return ''
    }
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return 'Choose a clear site.'
    let denied = 0,
      placed = 0
    for (const s of previewPlan(w, f, p.index, p)) {
      if (s.error || cmdEconomy(w, f, 'place', s) !== '') {
        denied++
        continue
      }
      const e = owned(w, f).find((e) => e.kind === 'building' && e.type === s.type && dist(e, s) < 0.01)
      if (e && s.desired) e.desired = s.desired
      placed++
    }
    if (!placed) return 'No valid sites here. Try open surveyed space.'
    if (f.id === player)
      log(w, `District started · ${placed} sites${denied ? `, ${denied} omitted` : ''}`, f.temple)
    return ''
  }
  if (!b || b.owner !== f.id) return 'Select a member of your civilization.'
  if (a === 'bookmark' && b.kind === 'dot') {
    b.star = !b.star
    return ''
  }
  if (b.dead) return 'That chapter has closed.'
  if (a === 'rename') {
    const name = plain(p.value)
    if (!name) return 'Enter a name.'
    if (Object.values(w.entities).some((e) => e !== b && e.owner === f.id && e.name === name))
      return 'That name is already in your records.'
    b.name = name
    return ''
  }
  if (b.kind !== 'building') return 'Choose a structure.'
  if (a === 'resetBand') {
    if (!raw.includes(p.g) || !b.target?.[p.g]) return 'Choose a custom target to release.'
    delete b.target[p.g]
    if (b.restock) delete b.restock[p.g]
    return ''
  }
  if (a === 'workforce') {
    if (!isRoot(b)) return 'Choose a settlement.'
    return changeStaff(w, f, b, p)
  }
  if (a === 'autoBirth') {
    if (f.age < 2 || b.type !== 'workshop' || !b.built || typeof p.value !== 'boolean')
      return 'Choose a completed workshop.'
    b.autoBirth = p.value
    return ''
  }
  if (a === 'census' || a === 'keepOre') {
    if (f.age < 2 || !isRoot(b)) return 'Choose an operating hub or temple in Industry.'
    const n = Number(p.value)
    if (!Number.isSafeInteger(n) || n < 0 || n > 10000)
      return 'Enter a non-negative whole number up to 10,000.'
    b[a] = n
    if (a === 'census' && b.type === 'hub') b.autoStart = false
    return ''
  }
  if (a === 'focusSite') {
    if (b.focusUntil) {
      delete b.focusUntil
      b.priority = b.prevPriority
    } else {
      b.prevPriority = b.priority
      b.priority = 4
      b.focusUntil = w.tick + 1200
    }
    return ''
  }
  if (a === 'copyJobs') {
    const source = w.entities[p.source]
    if (!isRoot(b) || !source || source.owner !== f.id || !isRoot(source)) return 'Choose two settlements.'
    for (const job of types) cmdEconomy(w, f, 'jobs', { target: b.id, job, value: jobs(source)[job] })
    b.reserve = source.reserve ?? 0
    return ''
  }
  if (a === 'savePlan') {
    if (![70, 125, 220].includes(p.radius)) return 'Select a district radius.'
    if (f.age < 3 || plans.length >= getLimit(f)) return 'District library full or locked.'
    const sites = owned(w, f)
      .filter(
        (e) =>
          e.kind === 'building' && !roots.includes(e.type) && dist(e, b) <= p.radius && e.home === b.home,
      )
      .sort((a, b) => b.priority - a.priority || a.born - b.born)
      .map((e) => ({
        type: e.type,
        x: e.x - b.x,
        y: e.y - b.y,
        priority: e.prevPriority && e.focusUntil ? e.prevPriority : e.priority,
        local: e.local,
        cool: e.cool,
        targetBands: structuredClone(e.target),
        desired: e.desired || e.upgrading || e.upgrade,
      }))
    if (!sites.length) return 'Select a cluster of structures other than a hub or temple.'
    plans.push({ name: plain(p.name) || b.name + ' district', sites })
    f.plans = plans
    return ''
  }
  return 'Unsupported action.'
}

import { UI, btn, esc, attr, focus, nav } from './ui'
const goto = (e?: Entity) => (e ? nav(e.name, e.kind === 'resource' ? 'resource' : 'inspect', e.id) : '')
const nearest = (p: Point, arr: Entity[]) => arr.sort((a, b) => dist(a, p) - dist(b, p))[0]
function labelCost(obj: Record<string, number>) {
  return Object.entries(obj)
    .map(([k, n]) => n + ' ' + goods[k as Good].toLowerCase())
    .join(' · ')
}
function control(a: string, p: any, label: string, values: string[], selected: string) {
  return `<select style="max-width:126px" aria-label="${esc(label)}" ${attr(a, p)}>${values.map((key) => `<option value="${esc(key)}" ${selected === key ? 'selected' : ''}>${esc(key || 'Any job')}</option>`).join('')}</select>`
}
function priority(a: string, p: any, label: string, value: number, off = false) {
  return `<select style="max-width:126px" aria-label="${esc(label)}" ${attr(a, p)}>${names.map((key, i) => (i || off ? `<option value="${i}" ${value === i ? 'selected' : ''}>${key}</option>` : '')).join('')}</select>`
}
const sheet = (title: string, body: string) => `<details><summary>${esc(title)}</summary>${body}</details>`
const percent = (value: number, total: number) => Math.min(100, Math.floor((value * 100) / total))
const meter = (value: number, total: number) =>
  `<div class="meter"><i style="width:${percent(value, total)}%"></i></div>`
const set = (key: string, value: unknown, label: string, active = false) =>
  btn(label, 'set', { key, value }, active ? 'primary' : '')
const name = (w: World, id: ID) => esc(w.entities[id]?.name ?? id)
const tab = (title: string, value: string | number) =>
  `<div class="between"><span>${esc(title)}</span><strong>${esc(value)}</strong></div>`
const pin = (u: UI) =>
  set('pin', u.view.pin === u.e.id ? '' : u.e.id, u.view.pin === u.e.id ? 'Unpin' : 'Pin')
const aim = (label: string, action: string, params: any) => btn(label, 'aim', { action, params, label })
const timestamp = (tick: number) =>
  Math.floor(tick / 1200) + ':' + String(Math.floor((tick % 1200) / 20)).padStart(2, '0')
export function placementDetail(w: World, f: Faction, type: string, p: Point) {
  const b = buildings[type]
  if (!b) return ''
  const { reason, home } = placement(w, f, type, p)
  const list = owned(w, f).filter((e) => e.built && e.kind === 'building')
  const store = nearest(
    p,
    list.filter((e) => e.home === home?.id && buildings[e.type]?.storage),
  )
  const ore = nearest(
    p,
    live(w).filter((e) => e.kind === 'resource' && e.type === 'O' && known(w, f, e)),
  )
  const consumer = nearest(
    p,
    list.filter((e) => e.type === 'foundry'),
  )
  const wired = list.find(
    (e) =>
      !e.paused && ((e.type === 'solar' && dist(p, e) <= 190) || (e.type === 'relay' && dist(p, e) <= 220)),
  )
  const load = wired ? (wired.demand ?? 0) + b.power : 0
  const generation = Number(wired?.generation ?? 0)
  const grid = !wired
    ? 'Needs a power link'
    : (load > generation ? 'Overload · ' : 'Grid · ') + load + ' / ' + generation
  const cap = 4 + bonus(f, 'i1')
  const route =
    ore && store ? (2 * dist(ore, b.storage ? p : store)) / 55 + cap + 1 / (1 + bonus(f, 'l1') / 100) : 0
  return `<strong class="${reason ? 'warn' : 'good'}">${esc(reason || b.name + ' · clear')}</strong>
 <div>${labelCost(b.cost)} · ${b.time}s build</div>
 <small>${b.power > 0 ? grid + ' · ' : ''}${home ? beds(w, home) + ' open beds · ' : ''}${store ? 'Supply from ' + esc(store.name) + ' · ' + round(dist(p, store) / 55) + 's one way' : ''}
 ${route ? '<br>Ore loop ~' + round(route) + 's · ' + round((60 * cap) / route) + '/min max' : ''}${consumer && b.storage ? ' · ' + round(dist(p, consumer) / 55) + 's to foundry' : ''}</small>`
}
function catalog(u: UI) {
  const { f, w, city, view } = u
  const next = !!view.showNext && f.age < 5
  const sites = owned(w, f).filter(
    (e) => e.kind === 'building' && (e.home === city.id || e === city),
  )
  const freeStock = Object.fromEntries(
    raw.map((g) => [g, sites.reduce((n, e) => n + supply(w, e, g), 0)]),
  )
  const items = Object.entries(buildings).filter(
    ([type, b]) =>
      !roots.includes(type) && (next ? b.age === f.age + 1 : b.age <= f.age),
  )
  const order = [
    ...(sites.length === 1 ? ['depot', 'habitat'] : []),
    'solar', 'foundry', 'condenser', 'mill', 'fabricator',
    ...(city.id === f.temple ? ['dock'] : []),
    'collector', 'plant', 'accumulator', 'forge', 'assembly', 'observatory',
  ]
  const top = order.filter((type) => !sites.some((e) => e.type === type))
  if (beds(w, city) <= 1 && !sites.some((e) => e.type === 'habitat' && !e.built)) top.unshift('habitat')
  const rank = (type: string) => top.includes(type) ? top.indexOf(type) : 20 - buildings[type].age
  items.sort(([a], [b]) => rank(a) - rank(b))
  return `<div class="row">${set('showNext', false, 'All', !next)}${f.age < 5 ? set('showNext', true, 'Next age', next) : ''}${nav('Materials', 'materials')}${f.age >= 3 ? nav('Districts', 'plans') : ''}</div>
 <p>${esc(city.name)} · ${beds(w, city)} open beds. Blueprints wait for delivered goods.</p>
 <div>${items
   .map(([type, b]) => {
     const eligible = b.age <= f.age
     const button = `<button ${attr('aim', { action: 'place', params: { type }, label: b.name })} aria-label="Place ${esc(b.name)}">Place</button>`
     const deficit = raw.filter((g) => (b.cost[g] ?? 0) > freeStock[g])
     const short = (g: Good) => (b.cost[g]! - freeStock[g]) + ' ' + goods[g].toLowerCase()
     const sources = deficit.map((g) => materialLink(g, short(g)))
     const tier = b.age > 1 ? '<small class="' + (b.age === f.age ? 'good' : '') + '"> ' + numerals[b.age] + '</small>' : ''
     return `<div class="card"><div class="between"><strong>${b.name}${tier}</strong>${eligible ? button : btn('Requirements', 'panel', { panel: 'ages', age: b.age })}</div>
  <p>${b.desc}</p><small>${labelCost(b.cost)} · ${b.time}s${b.power > 0 ? ' · ' + b.power + ' power' : ''}</small>
  ${eligible && deficit.length ? sheet('To source · ' + deficit.map(short).join(' · '), '<div class="row">' + sources.join('') + '</div>') : ''}</div>`
   })
   .join('')}</div>`
}
function districts(u: UI) {
  const { w, f, e, view } = u
  if (f.age < 3) return '<p>District planning opens with Coordination.</p>'
  const plans = getPlans(f)
  const radius = view.radius ?? 125
  const cluster =
    e.kind === 'building' && e.owner === f.id
      ? owned(w, f).filter(
          (d) =>
            d.kind === 'building' && !roots.includes(d.type) && d.home === e.home && dist(e, d) <= radius,
        )
      : []
  return `<p>Plans copy positions, priorities, targets and upgrade requests. Omitted sites cost nothing.</p>
 <h3>Save around ${esc(e.name)}</h3>
 ${
   e.kind !== 'building'
     ? nav('Choose a structure', 'buildings')
     : `<div class="row">${[70, 125, 220].map((n) => set('radius', n, n + ' units', radius === n)).join('')}</div>
 <p>${cluster.length ? cluster.map((e) => esc(e.name)).join(' · ') : 'No structures here.'}</p>
 ${btn('Save district', 'savePlan', { radius, target: e.id }, '', !cluster.length || plans.length >= getLimit(f))}`
 }
 <h3>Library · ${plans.length} / ${getLimit(f)}</h3>
 ${plans
   .map((p, index) => {
     const power = planPower(p.sites)
     const labor = p.sites.filter((s) => recipes[s.type] || s.type === 'hall').length
     return `<div class="card"><strong>${esc(p.name)}</strong><p>${p.sites.map((s) => buildings[s.type].name).join(' → ')}</p>
  <p>${planCost(p.sites)}</p>
  <small>${power > 0 ? power + ' draw' : -power + ' spare power'} · ${labor} posts</small>
  <div class="row">${aim('Place valid sites', 'plan', { index })}${btn('Delete', 'forgetPlan', { index })}</div></div>`
   })
   .join('')}`
}
function census(w: World, city: Entity, inline = false) {
  const { residents, pending, due: forecast } = localCount(live(w, city.owner), city)
  const field = (key: string, label: string) =>
    `<label class="between">${label}<input type="number" min="0" max="10000" value="${Number(city[key]) || 0}" ${attr(key, { target: city.id })}></label>`
  const details =
    `<p>Shared by ${esc(city.name)} and enabled workshops. 8 iron ore per dot. Soldiers count. ${pending} pending. Set zero to stop after current births.</p>` +
      (inline ? btn('Fill beds · ' + housing(w, city), 'census', { target: city.id, value: housing(w, city) }) : '') +
      field('census', 'Residents') +
      field('keepOre', 'Keep ore') +
      (forecast
        ? '<p>' +
          forecast +
          ' more · ' +
          forecast * 8 +
          ' ore · ' +
          Math.max(0, forecast - beds(w, city)) +
          ' extra beds needed.</p>'
        : '')
  return inline ? details : sheet(
    city.census ? 'Auto birth · ' + residents + ' / ' + Number(city.census) : 'Auto birth · off',
    details,
  )
}
function lab(u: UI) {
  const { w, f, e, q } = u
  const list = owned(w, f)
  const cities = list.filter(isRoot)
  const city = e.owner === f.id && isRoot(e) ? e : isRoot(u.city) ? u.city : w.entities[f.temple]
  const population = list.filter((b) => b.kind === 'dot' && b.home === city.id)
  const policies = jobs(city)
  return `${cities.length > 1 ? '<div class="row">' + cities.map((c) => nav(c.name, 'labor', c.id)).join('') + '</div>' : ''}
 <small>${esc(city.name)} · ${population.length} ${population.length === 1 ? 'resident' : 'residents'} · ${beds(w, city)}/${housing(w, city)} beds free</small>
 ${workforce(u, city, list)}
 <details><summary>Automatic priorities</summary>
 ${types
   .filter((job) => job.toLowerCase().includes(q.toLowerCase()))
   .map((job) => {
     const key = job === 'Research' ? 'study' : job.toLowerCase()
     const active = population.filter((d) => d.role === key)
     return `<div class="between"><span>${job} · ${active.length}</span>${priority('jobs', { target: city.id, job }, job, policies[job], true)}</div>`
   })
   .join('')}
 <label class="between">Keep in reserve<input type="number" min="0" max="${population.length}" value="${Number(city.reserve) || 0}" ${attr('reserve', { target: city.id })}></label>
 <div class="row">${cities
   .filter((c) => c !== city)
   .map((c) => btn('Copy from ' + c.name, 'copyJobs', { source: c.id, target: city.id }))
   .join('')}</div>
 </details>
 ${f.age >= 2 ? census(w, city) : ''}
 <div class="row">${nav('Study', 'research')}${nav('Worship', 'worship')}${f.age >= 2 ? nav('Companies', 'army') : ''}</div>
 <h3>At home</h3>
 ${cities
   .map((c) => {
     const local = list.filter((d) => d.home === c.id || d === c),
       storage = local.filter((d) => d.built && d.kind === 'building' && buildings[d.type].storage)
     const stock = raw.flatMap((g) => {
       const n = storage.reduce((n, b) => n + available(w, b, g), 0)
       return n ? [n + ' ' + goods[g]] : []
     })
     const workers = local.filter((d) => d.kind === 'dot' && d.role === 'auto' && !d.task && !d.manual && !d.pinJob && !d.draft)
     return `<div class="card">${focus(c.name, c.id)}<p>${workers.length} idle · ${local.filter((d) => d.task?.phase === 'deliver').length} deliveries · ${local.filter((d) => d.kind === 'building' && !d.powered).length} unpowered</p>
 <small>${stock.join(' · ') || 'Stores empty'}</small></div>`
   })
   .join('')}${f.age >= 3 ? nav('Plan a shipment', 'routes') : ''}`
}
function directory(u: UI) {
  const { w, f, view, q } = u
  const people = u.panel === 'people'
  const filters = [
    'All',
    'Idle',
    'Blocked',
    'Threatened',
    'In transit',
    ...(people ? ['Saved', 'Memories'] : ['Sites']),
  ]
  const filter = filters.includes(view.pick) ? view.pick : 'All'
  const list = Object.values(w.entities).filter(
    (e) =>
      e.owner === f.id &&
      e.kind === (people ? 'dot' : 'building') &&
      (filter === 'Memories' ? e.dead : !e.dead) &&
      [e.name, e.id, e.role, e.status, e.type].join(' ').toLowerCase().includes(q.toLowerCase()),
  )
  const rows = list.filter(
    (e) =>
      filter === 'All' ||
      filter === 'Memories' ||
      (filter === 'Idle' && !e.manual && !e.pinJob && !e.draft && (/idle/i.test(e.status) || (e.role === 'auto' && people && !e.task))) ||
      (filter === 'Blocked' &&
        (!e.powered || /blocked|wait|full|stalled|needs|missing|paused/i.test(e.status))) ||
      (filter === 'Threatened' && (e.hp < e.maxHp || /attack|danger|threat/i.test(e.status))) ||
      (filter === 'In transit' &&
        (people ? count(e.inv) > 0 : live(w, f.id).some((d) => d.task?.dest === e.id && count(d.inv)))) ||
      (filter === 'Saved' && e.star) ||
      (filter === 'Sites' && !e.built),
  )
  const pages = Math.max(Math.ceil(rows.length / 24), 1),
    page = Math.min(view.pg ?? 0, pages - 1)
  const first = w.entities[f.firstDot]
  return `<div class="row">${filters.map((t) => set('pick', t, t, t === filter)).join('')}</div>
 ${first && people ? '<p>First worker · ' + goto(first) + '</p>' : ''}
 <h3>${rows.length} ${people ? 'people' : 'structures'}</h3>
 ${pages > 1 ? `<div class="row">${page ? set('pg', page - 1, 'Previous') : ''}${page + 1} / ${pages}${page + 1 < pages ? set('pg', page + 1, 'Next') : ''}</div>` : ''}
 ${rows
   .slice(24 * page, 24 * page + 24)
   .map(
     (e) => `<div class="card"><div class="between">${goto(e)}${!e.dead ? focus('Locate', e.id) : ''}</div>
 <small>${esc(e.dead ? (e.history.at(-1) ?? 'Lost') : (people ? e.role + ' · ' : '') + e.status)}</small></div>`,
   )
   .join('')}
 ${nav('Labor priorities', 'labor')}`
}
function rateHistory(w: World, b: Entity) {
  const rates: { tick: number; n: number; g?: Good; kind: string }[] = b.rates ?? []
  const windows = [w.tick, w.tick - 1200].map((end) =>
    rates.filter((r) => r.tick > end - 1200 && r.tick <= end),
  )
  const amount = (kind: string, j: number) => {
    if (w.tick - b.born < j * 1200) return '—'
    let sum = windows[j].filter((r) => r.kind === kind).reduce((a, r) => a + r.n, 0)
    return kind === 'blocked' ? round(sum / 20) + 's' : String(kind === 'out' ? sum / 2 : sum)
  }
  return sheet(
    'Flow · 60 seconds',
    `<p>Now / previous${w.tick - b.born < 2400 ? ' · partial sample' : ''}</p>` +
      Object.entries({ in: 'Delivered', use: 'Consumed', out: 'Batches', blocked: 'Blocked' })
        .map(([k, s]) => tab(s, amount(k, 0) + ' / ' + amount(k, 1)))
        .join(''),
  )
}
function cargo(u: UI) {
  const { w, e } = u,
    target = e.id
  const entries = raw.filter((g) => count(e.inv, g))
  const storage = buildings[e.type]?.storage
  const cap = e.kind === 'building' ? storage : e.kind === 'cache' ? 0 : capacity(w, e)
  const lines = entries
    .map((g) => {
      const n = count(e.inv, g)
      const reserved = Math.min(n, n - available(w, e, g) + locked(e, g))
      return tab(goods[g], n + (reserved > 0 ? ' · ' + reserved + ' held' : ''))
    })
    .join('')
  const trace = sheet(
    'Lot origins',
    e.inv
      .map(
        (l) =>
          `<p>${l.n} ${goods[l.g]} · ${name(w, l.origin)}${l.batch ? ' · ' + esc(l.batch) : ''}${l.via ? ' by route ' + esc(l.via) : ''}</p>`,
      )
      .join(''),
  )
  const load =
    entries.length && (e.kind === 'cache' || (storage && e.built))
      ? sheet(
          'Load ship',
          '<p>Fly here and collect unreserved goods up to the remaining hold capacity.</p><div class="row">' +
            entries.map((g) => btn(goods[g], 'loadShip', { target, g })).join('') +
            '</div>',
        )
      : ''
  const discard =
    (storage || e.kind === 'god') && entries.length
      ? sheet(
          'Discard cargo',
          `<p>Each action destroys one available unit permanently.</p><div class="row">${entries.map((g) => btn('Discard 1 ' + g, 'discard', { target, g, n: 1 }, 'danger')).join('')}</div>`,
        )
      : ''
  return `<h3>${e.kind === 'building' ? 'On site' : e.kind === 'cache' ? 'Salvage' : 'Hold'} · ${count(e.inv)}${cap ? ' / ' + cap : ''}</h3>
 ${lines}${storage && e.built ? tab('Receiving room', room(w, e)) : ''}${entries.length ? trace : ''}${load}${discard}`
}
// Each section has a stable position as the simulation changes its content.
const columns = (...sections: string[]) =>
  '<div class="inspect-grid">' + sections.map((body) => '<section>' + body + '</section>').join('') + '</div>'
const row = (...actions: string[]) => actions.some(Boolean) ? '<div class="row">' + actions.join('') + '</div>' : ''
const progress = (label: string, now: number, total: number) =>
  tab(label, percent(now, total) + '%') + meter(now, total)

function birthUI({ e, w, f }: UI) {
  if (e.fab)
    return progress('Fabricating · ' + round((e.fab.duration - e.fab.progress) / 20) + 's', e.fab.progress, e.fab.duration)
  const ship = e.kind === 'god'
  const home = w.entities[ship ? covering(w, f, e)?.home ?? '' : e.home]
  const ore = available(w, e, 'O')
  const cost = ship ? shipBirthCost(f) : 0
  const free = home ? beds(w, home) : 0
  const missing = !home ? 'Return to a service area'
    : free < 1 ? 'No open beds'
    : e.paused ? 'Fabricator paused'
    : e.type === 'workshop' && !e.powered ? 'Workshop offline'
    : ore < 8 ? 'Needs ' + (8 - ore) + ' more ore'
    : ship && (f.charge ?? 100) + (home.id === f.temple ? f.kindling || 0 : 0) < cost ? 'Assign temple prayer'
    : ''
  return row(btn('Create dot · 8 ore' + (ship ? ' + ' + cost + ' mana' : ''), 'birth', { target: e.id }, 'primary', !!missing)) +
    '<small>' + (ship ? 'Ship' : 'Local') + ' stock · ' + ore + ' ore' +
    (home ? ' · ' + free + ' open beds' : '') + '</small>' +
    (missing ? '<p class="warn">' + missing + '</p>' : '') +
    (home && free < 1 ? aim('Place habitat', 'place', { type: 'habitat' }) : '')
}

function unitActivity({ e, w }: UI) {
  const task = e.task
  const source = w.entities[task?.src]
  const dest = w.entities[task?.dest ?? e.civicHost ?? e.nextPost?.site ?? e.voyage?.to ?? e.service?.ground ?? e.draft?.ground]
  const links = [source, dest].filter((v) => v && v !== e)
  const loop = source?.type === 'O' && dest && e.role === 'mine'
    ? (2 * dist(source, dest)) / 55 + capacity(w, e) + 1
    : 0
  return '<h3>Current task</h3><strong>' + esc(e.status) + '</strong>' +
    (task?.g ? '<p>' + esc(task.phase) + ' · ' + esc(task.n ?? '') + ' ' + goods[task.g as Good] + '</p>' : '') +
    row(links.map(goto).join(' → ')) +
    (loop ? '<small>Estimated loop · ' + round(loop) + 's · ' + round((60 * capacity(w, e)) / loop) + ' ore/min before queues.</small>' : '')
}

function follow(u: UI) {
  return u.view.follow === u.e.id ? btn('Stop following', 'unfollow') : btn('Follow', 'follow', { id: u.e.id })
}

function career(u: UI) {
  const { w, e, f } = u
  const target = e.id
  const posted = ['study', 'pray', 'project'].includes(e.role)
  const service = e.role === 'soldier' || e.draft || e.service
  const duty = posted ? btn('Release post', 'unpost', { target })
    : e.manual ? btn('Auto', 'dotOrder', { actor: target, kind: 'auto' }, 'primary')
    : e.pinJob ? btn('Release job', 'pinJob', { target, value: '' })
    : canDirect(e) && e.task ? btn('Release job', 'stop', { target }) : ''
  const jobs = service ? nav('Company', 'army', target)
    : e.route ? btn('View route', 'panel', { panel: 'routes', routeFocus: e.route })
    : (canDirect(e)
      ? '<label class="between">Lock job ' +
        control('pinJob', { target }, 'Lock job', ['', 'Mine', 'Haul', 'Build', 'Operate', 'Repair', 'Recover'], e.pinJob || '') +
        '</label>' : '') +
      row(nav('Priorities', 'labor', e.home), nav('Study', 'research', target), nav('Pray', 'worship', target),
        f.age >= 2 ? nav('Enlist', 'army', target) : '')
  return columns(
    unitActivity(u) + row(duty, follow(u), pin(u), btn(e.star ? '★ Saved' : '☆ Save', 'bookmark', { target })),
    '<h3>Assignment</h3>' + jobs + row('<span>Home</span>', goto(w.entities[e.home])),
    cargo(u) + sheet('Rename', rename(e)),
  )
}

function shipUI(u: UI) {
  const { w, e, f } = u
  const powers = (f.equipped ?? []).map((name: string) => {
    const cost = powerInfo(w, f, name)
    return btn(name + ' · ' + (cost.error || cost.price + ' mana'), 'power', { name }, '', !!cost.error)
  }).join('')
  return columns(
    unitActivity(u) + row(btn('Stop', 'stop', { target: e.id }), follow(u), pin(u)) + birthUI(u),
    cargo(u) + row(btn('Return & unload', 'unload', {}, '', !count(e.inv))),
    '<h3>Divine power</h3>' + tab('Mana', Math.floor(f.charge ?? 100) + ' / ' + manaCap(f) + ' · +' + manaRate(f) + '/s') +
      row(powers, canRekindle(w, f) ? btn('Rekindle', 'rekindle', {}, 'primary') : '') +
      row(nav('Worship', 'worship'), nav('Research', 'research'), nav('If I fall', 'ritual')),
  )
}

const rename = (e: Entity) =>
  `<label>New name <input aria-label="Name" type="text" maxlength="32" ${attr('rename', { target: e.id })} value="${esc(e.name)}"></label>`
function settings(u: UI) {
  const { e, w, f } = u,
    target = e.id
  const b = buildings[e.type]
  const controls = `<div class="between">Priority ${priority('priority', { target }, 'Priority', e.priority)}</div>
 <div class="row">${e.paused ? '' : btn('Pause building', 'paused', { target, value: true })}
 ${btn(e.focusUntil ? 'End focus · ' + Math.ceil((e.focusUntil - w.tick) / 20) + 's' : 'Focus · 60s', 'focusSite', { target })}
 ${f.age >= 3 ? nav('Copy cluster', 'plans', target) : ''}</div>`
  const removal =
    e.type === 'temple' || e.foundation
      ? ''
      : sheet(
          e.built ? 'Dismantle' : 'Cancel blueprint',
          `<p>${e.built ? 'Installed materials return 60%, rounded down. ' + (owned(w, f).filter((d) => d.built && d.type === e.type).length === 1 ? 'This is your only ' + b.name + '.' : '') : 'Delivered goods stay here in a pickup cache.'}</p>${btn(e.built ? 'Dismantle now' : 'Cancel this site', 'cancel', { target, _panel: 'buildings' }, 'danger')}`,
        )
  return controls + sheet('Rename', rename(e)) + removal
}
function bands(u: UI) {
  const { e, f, view } = u,
    target = e.id
  const g: Good = view['g' + target] || recipes[e.type]?.g || 'O'
  const band = e.target?.[g]
  const low = Number(view['low' + target] ?? band?.[0] ?? 4)
  const high = Number(view['high' + target] ?? band?.[1] ?? 8)
  const number = (field: string, label: string, v: number) =>
    `<label class="between">${label}<input type="number" aria-label="${label}" min="0" value="${v}" ${attr('set', { key: field + target })}></label>`
  return sheet(
    'Stock targets',
    `<p>${f.age >= 2 ? 'Request up to the target when stock dips below the trigger.' : 'Set a ceiling now. Trigger controls open in Industry.'}</p>
 ${raw
   .filter((k) => e.target?.[k])
   .map((k) => tab(goods[k], e.target[k].join(' → ')))
   .join('')}
 <div class="row">${(recipes[e.type] ? [recipes[e.type].g] : raw).map((k) => set('g' + target, k, goods[k], g === k)).join('')}</div>
 ${f.age >= 2 ? number('low', 'Trigger', low) : ''}${number('high', 'Target', high)}
 <div class="row">${btn('Apply for ' + goods[g], 'band', { target, g, low: f.age >= 2 ? low : 0, high })}${band ? btn('Use defaults', 'resetBand', { target, g }) : ''}</div>`,
  )
}
function bottleneck(u: UI) {
  const { e, w } = u
  if (!e.built) return ''
  const home = w.entities[e.home]
  const priority = jobs(home)
  const response = (name: string, label: string) => {
    const raise =
      priority[name] !== 4
        ? btn(label, 'jobs', { target: home.id, job: name, value: Math.max(2, (priority[name] ?? 0) + 1) })
        : nav('Review priorities', 'labor', home.id)
    return '<div class="row">' + raise + nav('Inspect store', 'inspect', home.id) + '</div>'
  }
  if (e.status.startsWith('Output full')) return response('Haul', 'Raise Haul')
  if (e.status.startsWith('Needs an operator')) return response('Operate', 'Raise Operate')
  if (e.status === 'Target met' && recipes[e.type])
    return '<p>Stock is at target. A new order or higher trigger can start the line again.</p>'
  return ''
}
function specialization({ e, f }: UI) {
  const option = (value: 'rapid' | 'buffer', name: string, effect: string) => {
    const installed = e.upgrade === value
    const pending = e.upgrading === value
    const cost = pending ? refitCost(e) : refits[value]
    const label = name + (installed ? ' ✓' : pending ? ' · Installing' : '')
    return `<p>${effect}</p>
      ${installed ? '' : '<p><small>' + labelCost(cost) + '</small></p>'}
      ${btn(label, 'upgrade', { target: e.id, value }, '', installed || !!e.upgrading)}`
  }
  const rapid = round(cycleTicks(f, e.type, true) / 20)
  return sheet(
    'Specialization',
    '<p>Choose one. Switching takes new materials and keeps the current batch.</p>' +
    option('buffer', 'Buffer bay', 'Store up to ' + outputSpace(f, true) + ' output units between pickups.') +
    option('rapid', 'Rapid line', 'One batch every ' + rapid + 's for 2 extra power.' +
      (e.type === 'foundry' ? ' Replaces coolant while installed.' : '')),
  )
}
function constructionUI(u: UI, team: Entity[]) {
  const { e, f } = u
  const cost = constructionCost(e)
  const builders = team.filter((d) => d.task?.dest === e.id && d.task.phase === 'build')
  const needed = buildings[e.type].time * 20 * (1 - bonus(f, 'i5') / 100)
  return columns(
    '<h3>' + (e.foundation ? 'Founding a colony' : 'Construction') + '</h3>' +
      progress('Work complete', e.work || 0, needed) +
      row(e.foundation ? nav('Founding convoy', 'routes', e.id) :
        btn(e.local ? 'Local only ✓' : 'Use local materials', 'local', { target: e.id, value: !e.local })),
    '<h3>Materials delivered</h3>' + raw.filter((g) => cost[g]).map((g) =>
      tab(goods[g], count(e.inv, g) + ' / ' + cost[g])).join(''),
    e.foundation ? routeSummary(u)
      : '<h3>Builders · ' + builders.length + ' / 3</h3>' +
        (builders.length ? row(builders.map(goto).join('')) : '<p>Builders start once all materials arrive.</p>') +
        shortages(u, team),
  )
}

function productionUI(u: UI, team: Entity[]) {
  const { e, f } = u
  const r = recipes[e.type]
  const duration = e.cycle?.duration ?? cycleTicks(f, e.type, e.upgrade === 'rapid')
  let batch = '<h3>Production</h3><strong>' + (labelCost(r.input) || 'Active rift') +
    ' → 2 ' + goods[r.g].toLowerCase() + '</strong>' + progress('Batch · ' + round(duration / 20) + 's', e.cycle?.progress || 0, duration)
  if (e.type === 'foundry' && f.age >= 2 && e.upgrade !== 'rapid')
    batch += row(btn(e.cool ? 'Stop cooling' : 'Enable cooling', 'cool', { target: e.id, value: !e.cool })) +
      '<small>1 coolant · 3 batches at ' + round(cycleTicks(f, e.type, true) / 20) + 's each · ' + (e.cooled || 0) + ' charges left</small>'
  if (e.type === 'foundry' && f.age === 1)
    batch += '<small>One batch every 8s takes 30 ore/min. A 110-unit mine loop brings about 27 ore/min before queues.</small>'
  return columns(
    batch + row(materialLink(r.g, 'Uses for ' + goods[r.g].toLowerCase())) +
      (f.age >= 3 && productionOrder.includes(e.type) ? specialization(u) : ''),
    siteStaff(u, 'operate') + bottleneck(u),
    cargo(u) + shortages(u, team) + (f.age >= 2 ? bands(u) : ''),
  )
}

function routeSummary({ w, e, f }: UI) {
  const links = routes(w).filter((r) => r.f === f.id && (r.a === e.id || r.b === e.id))
  return '<h3>Routes · ' + links.length + '</h3>' + links.map((r) => {
    const outbound = e.id === r.a
    const destination = w.entities[outbound ? r.b : r.a]
    const shipment = r.founding ? 'Founding convoy' : goods[r.g]
    return btn(shipment + (outbound ? ' to ' : ' from ') + destination?.name, 'panel', { panel: 'routes', routeFocus: r.id }) +
      '<p>' + esc(r.retire ? 'Returning' : r.paused ? 'Suspended' : r.status) + ' · ' +
      r.crew.length + ' carriers · ' + r.delivered + ' delivered</p>' +
      row(...r.crew.map((id) => goto(w.entities[id]))) +
      (r.retire ? '' : row(btn(r.paused ? 'Resume' : 'Suspend', 'suspend', { target: r.id }),
        btn('Add carrier', 'crew', { target: r.id }, '', r.crew.length >= 12)))
  }).join('') + (e.foundation ? '' : row(nav('Transfers', 'routes', e.id)))
}

function storageUI(u: UI, team: Entity[]) {
  const { f, e, w } = u
  const manifest = !e.expedition && e.type === 'dock'
    ? btn(e.staging ? 'Stop staging' : 'Stage manifest', e.staging ? 'unstage' : 'stage', { target: e.id }) : ''
  const stock = cargo(u) + bands(u)
  if (!isRoot(e)) return columns(
    stock,
    routeSummary(u),
    (e.type === 'dock' ? '<h3>Expeditions</h3>' +
      row(nav('Expedition', 'frontier', e.id), manifest) : '<h3>Deliveries</h3>' + nav('Local stores', 'stock', e.id)) +
      tab('In transit by route', e.incomingRoute || 0) + shortages(u, team),
  )
  const population = localCount(team, e)
  const fabrication = '<h3>Population</h3>' +
    tab('Residents', population.residents + ' / ' + housing(w, e) + ' beds') + birthUI(u) +
    (f.age >= 2 ? census(w, e) : '') +
    (e.type === 'hub' && !e.census
      ? btn(e.autoStart ? 'Cancel pioneer birth' : 'Make first dot at 8 ore', 'hubBirth', { target: e.id }) : '')
  const civic = e.type === 'temple' ?
    '<h3>Temple</h3>' + tab('Mana', Math.floor(f.charge ?? 100) + ' / ' + manaCap(f) + ' · +' + manaRate(f) + '/s') +
    tab('Prayer', (f.templePrayers || 0) + ' / 4') +
    row(nav('Worship', 'worship'), nav('Research', 'research'), nav('Civic ages', 'ages'), nav('If I fall', 'ritual')) +
    sheet('Temple staff', siteStaff(u, 'pray') + siteStaff(u, 'study'))
    : routeSummary(u)
  return columns(fabrication, civic, stock + (e.type === 'temple' ? row(nav('Transfers', 'routes', e.id)) : '') + shortages(u, team))
}

function workshopUI(u: UI, team: Entity[]) {
  const { e, w, f, city } = u
  const auto = f.age >= 2 && city && isRoot(city)
  return columns(
    '<h3>Fabrication</h3>' + birthUI(u) + (auto ? row(btn('Auto-create dots · ' + (e.autoBirth ? 'On' : 'Off'),
      'autoBirth', { target: e.id, value: !e.autoBirth }, e.autoBirth ? 'primary' : '')) : ''),
    '<h3>Settlement target</h3>' +
      (auto ? '<p>' + esc(e.autoBirth ? autoBlock(w, e, city, team) || 'Ready to fabricate' : 'Automatic creation is off') +
        '</p>' + census(w, city, true) : '<p>Requires an active settlement in Industry.</p>'),
    cargo(u) + row(materialLink('O', 'Find iron ore')),
  )
}

function trainingUI(u: UI, team: Entity[]) {
  const { e } = u
  const attendees = team.filter((d) => d.service?.ground === e.id || d.draft?.ground === e.id)
  const active = attendees.filter((d) => d.service?.paid)
  return columns(
    '<h3>Training bays · ' + active.length + ' / ' + military.slots + '</h3>' +
      active.map((d) => {
        const s = d.service
        const time = s.action === 'enlist' ? military.enlist : s.action === 'release' ? military.release : military.refit
        return row(goto(d), esc(d.status)) + meter(s.work, time * 1000)
      }).join('') + row(nav('Company', 'army', e.id)),
    '<h3>Waiting · ' + (attendees.length - active.length) + '</h3>' +
      attendees.filter((d) => !d.service?.paid).map((d) => row(goto(d), esc(d.status))).join('') +
      '<small>Enlistment uses 2 alloy per recruit.</small>',
    cargo(u) + shortages(u, team),
  )
}

function assemblyUI(u: UI, team: Entity[]) {
  const { w, e } = u
  const project = landmarks(w).find((m) => m.host === e.id && m.stage < 3)
  const work = project
    ? '<strong>' + works[project.i] + '</strong>' + progress('Stage ' + (project.stage + 1) + ' of 3', project.work, 24000) +
      '<p>' + (project.paused ? 'Project paused' : !project.active ? 'Settlement inactive' :
        project.funded ? 'Materials installed' : labelCost(stageBill(project.i, project.stage, project.legacyBill))) + '</p>' +
      row(btn(project.paused ? 'Resume project' : 'Pause project', 'holdWork', { target: e.id }),
        btn(project.local ? 'Allow imports' : 'Use local materials', 'localWork', { target: e.id }))
    : '<p>Choose an enduring work for this hall.</p>'
  return columns(
    '<h3>Current project</h3>' + work + row(nav('Enduring works', 'works', e.id)),
    cargo(u) + shortages(u, team),
    project ? siteStaff(u, 'project') : '<h3>Builders</h3><p>Start a project to assign builders.</p>',
  )
}

function surveyUI(u: UI) {
  const { w, e, f } = u
  const deposits = live(w).filter((v) => v.kind === 'resource' && v.seen?.[f.id] !== undefined)
  const open = deposits.filter((v) => !v.scanned?.[f.id]).sort((a, b) => dist(e, a) - dist(e, b))
  const god = w.entities[f.god]
  return columns(
    '<h3>Surveys</h3>' + tab('Surveyed', (deposits.length - open.length) + ' / ' + deposits.length) + row(nav('Explore', 'frontier')),
    '<h3>Nearest opportunities</h3>' + (open.length ? row(...open.slice(0, 3).map(goto)) : '<p>All known deposits surveyed.</p>'),
    '<h3>Dispatch</h3>' + (god.role === 'survey'
      ? '<p>' + esc(god.status) + '</p>' + goto(w.entities[god.scan])
      : open[0] ? btn('Survey ' + open[0].name + ' with god', 'survey', { target: open[0].id }) : '') + row(nav('Scouts', 'army')),
  )
}

function supportUI(u: UI, team: Entity[]) {
  const { e, f, city, w } = u
  let overview = '', summary = '', actions = ''
  if (e.type === 'habitat') {
    const total = housing(w, city)
    overview = tab('Beds provided', buildings[e.type].beds + bonus(f, 's1'))
    summary = '<h3>Settlement housing</h3>' + tab('Open beds', beds(w, city) + ' / ' + total) +
      meter(Math.max(0, total - beds(w, city)), total)
    actions = row(nav('People', 'people'), aim('Place habitat', 'place', { type: 'habitat' }))
  } else if (e.type === 'garden') {
    overview = tab('Healing radius', 65) + tab('Healing available', round(e.healing || 0) + ' HP')
    summary = cargo(u) + shortages(u, team)
    actions = row(materialLink('K', 'Find coolant'))
  } else if (['solar', 'relay', 'accumulator'].includes(e.type)) {
    if (e.type === 'accumulator')
      overview = tab('Power reserve', round(e.charge || 0) + ' / 600') + meter(e.charge || 0, 600)
    else if (e.type === 'solar') overview = tab('Generating', e.paused ? 0 : solar(w, e))
    else overview = tab('Relay radius', 220)
    summary = gridStatus(e)
    actions = row(aim('Place solar', 'place', { type: 'solar' }), aim('Place relay', 'place', { type: 'relay' }))
  } else {
    const radius = e.type === 'defense' ? military.ring.range : round(e.mappedR ?? (e.type === 'watch' ? 275 : 480) * sight(w, e))
    overview = tab(e.type === 'defense' ? 'Coverage radius' : 'Sight radius', radius)
    const contacts = live(w).filter((other) => other.owner && other.owner !== f.id && visible(w, f, other) &&
      dist(e, other) <= radius && (other.kind === 'god' || other.kind === 'dot'))
    summary = '<h3>In range</h3>' + (contacts.length
      ? row(...contacts.slice(0, 4).map(goto)) + tab('Visible rivals', contacts.length)
      : '<p>No visible rivals in range.</p>')
    actions = row(nav('Companies', 'army'), nav('Explore', 'frontier'))
  }
  return columns('<h3>Function</h3><p>' + esc(buildings[e.type].desc) + '</p>' + overview,
    summary, '<h3>Actions</h3>' + actions)
}

function gridStatus(e: Entity) {
  return '<h3>Power grid</h3>' + (e.generation !== undefined
    ? tab('Grid load', (e.gridUse ?? 0) + ' / ' + e.generation) + tab('Requested', e.demand ?? 0)
    : '<p>No grid connection</p>')
}

function operations(u: UI, team: Entity[]) {
  const { e, f } = u
  if (!e.built) return constructionUI(u, team)
  if (e.type === 'hall') return hallOverview(u)
  if (recipes[e.type]) return productionUI(u, team)
  if (buildings[e.type].storage) return storageUI(u, team)
  if (e.type === 'workshop') return workshopUI(u, team)
  if (e.type === 'training') return trainingUI(u, team)
  if (e.type === 'assembly') return assemblyUI(u, team)
  if (e.type === 'observatory') return surveyUI(u)
  if (e.type === 'court') return columns(
    '<h3>Devotion</h3>' + tab('Civilization total', f.devotion) + tab('Praying across all sites', f.worshippers || 0) +
      '<small>Each active worshipper earns 1 devotion every 10 seconds. Mana comes from the temple.</small>',
    siteStaff(u, 'pray'), '<h3>Blessings</h3>' + row(nav('Worship', 'worship')),
  )
  return supportUI(u, team)
}

function shortages({ e, w }: UI, team: Entity[]) {
  const r = recipes[e.type]
  const need = !e.built ? constructionCost(e) : e.upgrading ? refitCost(e)
    : e.request ?? (r && e.want && !e.cycle ? r.input : {})
  const missing = raw.filter((g) => count(e.inv, g) < (need[g] ?? 0))
  return missing.map((g) => {
    const src = nearest(e, team.filter((s) => s !== e && s.kind === 'building' && s.built && s.home === e.home && supply(w, s, g) > 0))
    return row('Needs ' + (need[g]! - count(e.inv, g)) + ' ' + goods[g].toLowerCase(), src ? goto(src) : materialLink(g, 'Find supply'))
  }).join('')
}

function buildingUI(u: UI) {
  const { e, w, f } = u
  const target = e.id
  const b = buildings[e.type]
  const team = owned(w, f)
  const online = connected(w, e)
  const offline = e.built && !e.paused && !e.powered && b.power > 0
  const state = e.paused ? 'Paused' : offline ? 'No power'
    : e.type === 'hall' && e.built && !team.some((d) => d.civicHost === target || d.nextPost?.site === target)
      ? 'Needs a researcher'
      : e.status === 'Idle' && e.built ? 'Operational' : e.status
  const issues = row(
    '<strong class="' + (e.paused || offline || !online || /waiting|needs|full/i.test(state) ? 'warn' : 'good') + '">' +
      esc(state) + '</strong>',
    !online && !e.foundation ? 'Outside service' : '',
    e.built && b.power ? '<small>' + (e.draw ?? b.power) + ' power</small>' : '',
    e.paused ? btn('Resume', 'paused', { target, value: false }) : contextOrders(u),
    offline ? aim('Place solar', 'place', { type: 'solar' }) : '',
    !online && !e.foundation ? aim('Place relay', 'place', { type: 'relay' }) : '',
    e.built && e.type !== 'temple' && e.hp < e.maxHp
      ? btn(e.repair ? 'Pause repair' : 'Repair · 1 alloy per 30 HP', 'restore', { target }) : '',
  )
  const body = operations(u, team)
  if (e.foundation) return issues + body
  const waiting = Object.values<ID[]>(e.berths ?? {}).flat().filter((id) => w.entities[id]?.task?.berth === target)
  const carriers = team.filter((d) => d.task && ['pick', 'deliver', 'mine'].includes(d.task.phase) &&
    (d.task.dest === target || d.task.src === target))
  const contact = (title: string, id: ID) =>
    w.entities[id] ? '<div class="between">' + esc(title) + goto(w.entities[id]) + '</div>' : ''
  const logistics = (waiting.length ? '<p>Dock queue · ' + waiting.map((id) => name(w, id)).join(' → ') + '</p>' : '') +
    carriers.map((d) => contact(d.task.phase + ' ' + (d.task.g ? goods[d.task.g as Good] : ''), d.id)).join('') +
    (e.arrivalID ? contact('Last arrival · ' + e.arrivalQty + ' ' + (e.arrivalGood ?? ''), e.arrivalID) : '')
  const history = contact('Builder', e.builder) + contact('First operator', e.firstOperator) + contact('First carrier', e.firstCarrier)
  const installed = e.installed?.length
    ? sheet('Installed lots', e.installed.map((l: any) => '<p>' + l.n + ' ' + goods[l.g as Good] + ' · ' +
        name(w, l.origin) + ' · ' + esc(l.batch || 'raw') + '</p>').join(''))
    : ''
  const supplyDetails = (!e.built || (count(e.inv) && !b.storage && !recipes[e.type] &&
    !['training', 'assembly', 'workshop', 'garden'].includes(e.type))) ? sheet('Inventory details', cargo(u)) : ''
  return issues + body + columns(
    '<h3>Building settings</h3>' + settings(u),
    '<h3>Logistics</h3>' + row(nav('Labor priorities', 'labor', e.home), pin(u)) +
      (logistics ? sheet('Deliveries · ' + carriers.length, logistics) : '') + supplyDetails + rateHistory(w, e),
    '<h3>Details</h3>' + tab('Service area', online ? 'Connected' : 'Outside service') +
      tab(e.built ? 'Established' : 'Planned', timestamp(e.completed ?? e.born)) +
      (!e.built || !['habitat','garden','solar','relay','accumulator','watch','tower','defense'].includes(e.type)
        ? '<p>' + esc(b.desc) + '</p>' : '') +
      (e.generation !== undefined && b.power > 0 ? gridStatus(e) : '') +
      (history ? sheet('Milestones', history) : '') + installed,
  )
}

function inspect(u: UI) {
  const { e, w, f } = u
  if (e.owner !== f.id) {
    if (!visible(w, f, e) || e.dead) return '<p>Outside sight.</p>'
    const extinct = w.factions[e.owner]?.state === 'Extinct'
    const near = owned(w, f).some((d) => dist(e, d) < 110)
    return columns(
      '<h3>Contact</h3><strong>' + esc(w.factions[e.owner]?.name) + '</strong><p>' +
        esc(buildings[e.type]?.name ?? e.role) + '</p>',
      '<h3>Cargo</h3>' + (near ? e.inv.map((l) => tab(goods[l.g], l.n)).join('') || '<p>Empty</p>' : '<p>Outside inspection range</p>'),
      '<h3>Actions</h3>' + (extinct || e.kind === 'relic'
        ? nav('Investigate', 'ritual', e.id)
        : row(contextOrders(u), nav('Company orders', 'army'))),
    )
  }
  const memories = e.history.map((s) => '<p>' + esc(s) + '</p>').join('')
  if (e.dead) return '<h3>In memory</h3>' + memories
  const body = e.kind === 'building' ? buildingUI(u) : e.kind === 'god' ? shipUI(u) : e.kind === 'dot' ? career(u) :
    columns(cargo(u), '<h3>Recovery</h3><p>Load available goods onto the ship or let civilian workers recover them.</p>' +
      nav('Labor priorities', 'labor', e.home), '<h3>Home</h3>' + goto(w.entities[e.home]))
  return body + (memories ? sheet('History · ' + timestamp(e.born), memories) : '')
}
export function panelSteward(u: UI): string {
  switch (u.panel) {
    case 'inspect':
      return inspect(u)
    case 'plans':
      return districts(u)
    case 'labor':
      return lab(u)
    case 'build':
      return catalog(u)
    case 'materials':
      return materialDetails(u)
    case 'people':
    case 'buildings':
      return directory(u)
    default:
      return ''
  }
}
