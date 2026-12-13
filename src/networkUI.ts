import './network.css'
import { bestTrialLines, routeTrialHint } from './ascension'
import { courierCargo, districtStores, districts, sites } from './campaign'
import { wardOptions } from './forecast'
import { shipmentClaims } from './logistics'
import { colors, goods } from './data'
import { live, type Entity, type Good, type World } from './model'
import {
  changedPolicy, copyIssue, groupChange, lowWater, policyKey, routeDemand, targetLimit,
  outboundLimit,
  acceptsStock,
  effectivePriority,
  hub,
  logisticsHall,
  routeIssue,
  routeStatus,
  routeStock,
  type Route,
} from './network'
import { contents, isPlant, room, recipe, storageCapacity, total } from './production'
import { attr, btn, esc, focus, icon } from './ui'

type Draft = Route & {
  keep: number
  space: number
  selected: Set<string>
  policy: Map<string, Partial<Route>>
  seen: Map<string, Route>
  undo: Map<string, Route>
  copyTo?: string
  replacements: Map<string, Partial<Route>>
  useRecipe?: boolean
  shareEdit?: boolean
}
const drafts = new WeakMap<World, Draft>()
const labels = ['', 'Low', 'Normal', 'High']
const materials = (Object.keys(goods) as Good[]).filter((g) => g !== 'N')
const option = (value: string | number, name: string, selected: string | number) =>
  `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(name)}</option>`
function location(w: World, b: Entity) {
  const site = sites.find((s) => w.factions.p.work?.sites[s].id === b.id)
  return site ? districts[site].name : b.name + (isPlant(b) ? ' · ' + b.id : '')
}
function material(g: Good) {
  return `<span style="color:${colors[g]}">${esc(goods[g])}</span>`
}
function priorityInput(route: Route) {
  const change = route.id
    ? attr('networkEdit', { id: route.id, field: 'priority' })
    : attr('networkEdit', { field: 'priority' })
  return `<label>Priority<select ${change}>${[1, 2, 3].map((n) => option(n, labels[n], route.priority)).join('')}</select></label>`
}
function quantity(label: string, d: Route & {keep?: number; space?: number}, field: 'keep' | 'space' | 'supply' | 'low' | 'overflowSupply') {
  return `<label>${label}<input type="number" inputmode="numeric" min="${field === 'supply' ? 1 : 0}" max="9999" value="${field === 'low' ? lowWater(d) : d[field] ?? 0}" ${attr('networkEdit', { field, id: d.id })}></label>`
}

// Drafts stay local to this view. Only the final Connect or Set keep command
// enters the simulation, including when editing while paused.
export function editNetwork(w: World, p: { field: string; id?: string; value: number | string | boolean }) {
  const draft = drafts.get(w)
  if (!draft) return
  if (p.id) {
    if (p.field === 'select') {
      if (draft.selected.has(p.id)) draft.selected.delete(p.id)
      else draft.selected.add(p.id)
    } else if (p.field === 'discard') draft.policy.delete(p.id)
    else if (p.field.startsWith('copy-')) {
      const key = p.field.slice(5)
      draft.replacements.set(p.id, { ...draft.replacements.get(p.id), [key]: p.value })
    } else draft.policy.set(p.id, { ...draft.policy.get(p.id), [p.field]: Number(p.value) })
    return
  }
  switch (p.field) {
    case 'shareEdit':
      draft.shareEdit = !!p.value
      break
    case 'clear':
      draft.shareEdit = false
      draft.selected.clear()
      draft.replacements.clear()
      draft.copyTo = undefined
      break
    case 'copyTo':
      draft.copyTo = String(p.value)
      draft.replacements.clear()
      break
    case 'useRecipe':
      draft.useRecipe = !!p.value
      draft.replacements.clear()
      break
    case 'space':
    case 'low':
      draft[p.field] = Number(p.value)
      break
    case 'overflowSupply':
      draft.overflowSupply = Number(p.value) || undefined
      break
    case 'source':
      draft.source = String(p.value)
      break
    case 'good':
      draft.good = String(p.value) as Good
      break
    case 'target':
      draft.target = String(p.value)
      break
    case 'overflow':
      draft.overflow = String(p.value) || undefined
      break
    case 'priority':
      draft.priority = Number(p.value) as Route['priority']
      break
    case 'supply':
      draft.supply = Number(p.value)
      break
    case 'keep':
      draft.keep = Number(p.value)
      break
  }
  if (p.field === 'source' || p.field === 'good') {
    draft.space = w.entities[draft.source]?.minSpace?.[draft.good] ?? 0
    draft.keep = w.entities[draft.source]?.keep?.[draft.good] ?? 0
  }
}

function trialHint(w: World, from: Entity, to?: Entity) {
  const hint = routeTrialHint(w, from, to)
  return hint ? '<small>' + hint + '</small>' : ''
}

function trialPanel(w: World) {
  const f = w.factions.p
  if (f.age !== 1 || f.work?.lineTrial || f.work?.legacyMastery) return ''
  const leaders = bestTrialLines(w).slice(0, 2)
  return `<section class="card"><b>Ascension · ${leaders.filter(line => line.count === 3).length}/2 destinations</b>
    <small>Make three useful deliveries on each of two lines at least 120 units long, to different destinations in the same 120 seconds. A lower refill point can delay receipts.</small>
    ${leaders.map(line => `<div class="net-row">${focus(w.entities[line.source]?.name ?? 'Source', line.source)} →
      ${focus(w.entities[line.target]?.name ?? 'Destination', line.target)} ${line.count}/3</div>`).join('')}</section>`
}

function policyPreview(w: World, r: Route, next: Route) {
  const carrier = live(w, 'p').find(d => d.task?.route === r.id && !d.task.source)
  let cargo = ''
  if (carrier) {
    const target = w.entities[carrier.task!.target!]
    const ledger = shipmentClaims(w, live(w, 'p').filter(d => d !== carrier))
    const n = carrier.inv[r.good] ?? 0
    const accepted = Math.min(n, routeDemand(w, target, next, ledger))
    cargo = ' · ' + carrier.name + ' delivers ' + accepted + ', retains ' + (n - accepted)
  }
  const summary = (v: Route) => labels[v.priority] + ' ' + lowWater(v) + '–' + v.supply +
    (v.overflow ? ' · overflow ' + location(w, w.entities[v.overflow]) + ' ' + (v.overflowSupply ?? 'until full') : '') +
    (v.suspended ? ' · suspended' : ' · active')
  return `<small>${material(r.good)} · ${esc(location(w, w.entities[r.target]))} · ${esc(summary(r))} → ${esc(summary(next) + cargo)}</small>`
}

function routeCard(w: World, r: Route, d: Draft, ledger: ReturnType<typeof shipmentClaims>) {
  const from = w.entities[r.source], to = w.entities[r.target]
  const n = to.inv[r.good] ?? 0, id = r.id
  const last = d.seen.get(id)
  if (last && policyKey(last) !== policyKey(r)) {
    d.undo.set(id, last)
    d.policy.delete(id)
  }
  d.seen.set(id, { ...r })
  const undo = d.undo.get(id)
  const rank = w.factions.p.network!.routes.filter(other => effectivePriority(w, other) === effectivePriority(w, r))
  const i = rank.indexOf(r)
  const cap = targetLimit(to, r.good)
  const incoming = ledger.incoming(to, r.good) + (to.kind === 'building' ? 0 : courierCargo(w, to)[r.good] ?? 0)
  const overflow = r.overflow
    ? `<small>Overflow → ${esc(location(w, w.entities[r.overflow]))}${logisticsHall(w) ? '' : ' · requires Logistics Hall'}</small>`
    : ''
  const patch = d.policy.get(id)
  const next = patch ? changedPolicy(r, patch) : r
  const request = { ids: [id], expected: [policyKey(r)], changes: [patch ?? {}] }
  const issue = patch && groupChange(w, request)
  return `<article class="net-leg" id="leg-${esc(id)}">
    <div class="net-row"><strong>${material(r.good)}</strong><b>${n} / ${r.supply}</b>
      ${btn(d.selected.has(id) ? 'Deselect line' : 'Select line', 'networkEdit', { id, field: 'select' })}</div>
    <div class="net-path">${focus(location(w, from), from.id)}${icon('ArrowRight', 16)}${focus(location(w, to), to.id)}</div>
    <progress aria-label="Destination stock" value="${Math.min(r.supply, n)}" max="${r.supply}"></progress>
    ${cap < r.supply ? `<small class="warn">Supply capped at ${cap} · requested ${r.supply}</small>` : ''}
    <small>${esc(routeStatus(w, r))} · ${incoming} incoming · ${routeDemand(w, to, r, ledger)} still fits</small>${trialHint(w, from, to)}${overflow}
    <div class="net-grid">${quantity('Refill at', next, 'low')}${quantity('Supply', next, 'supply')}${priorityInput(next)}
      ${r.overflow ? quantity('Overflow max · 0 unlimited', next, 'overflowSupply') : ''}</div>
    ${patch ? policyPreview(w, r, next) + (issue ? `<small class="warn">${esc(issue)}</small>` : '') +
      btn('Apply to this line', 'networkGroup', request, 'primary', !!issue) + btn('Discard edit', 'networkEdit', { id, field: 'discard' }) : ''}
    ${r.priority !== effectivePriority(w, r) ? '<small>Vault limits priority to Normal.</small>' : ''}
    ${rank.length > 1 ? `<div class="net-row">Tie rank ${i+1}/${rank.length}
      ${btn('Up', 'networkMove', { id, move: -1, neighbor: rank[i-1]?.id }, '', !i)}
      ${btn('Down', 'networkMove', { id, move: 1, neighbor: rank[i+1]?.id }, '', i === rank.length - 1)}</div>` : ''}
    <div class="net-row">${btn(r.suspended ? 'Resume' : 'Suspend', 'networkChange', { id, suspended: !r.suspended })}
      ${undo ? btn('Undo policy', 'networkGroup', { ...request, changes: [{ supply: undo.supply, priority: undo.priority, suspended: undo.suspended, low: lowWater(undo), overflowSupply: undo.overflowSupply ?? 0 }] }) : ''}
      ${btn('Remove', 'networkRemove', { id })}</div>
  </article>`
}

function retainedCargo(w: World, hubs: Entity[]) {
  return live(w, 'p').filter(d => d.kind === 'dot' && d.task?.kind === 'hold' && total(d.inv)).map(d => {
    const targets = hubs.filter(b => storageCapacity(b) && contents(d.inv).some(g => d.inv[g] && room(b, g)))
    return `<div class="card">${focus(d.name, d.id)} · retained ${contents(d.inv).map(g => d.inv[g] + ' ' + goods[g]).join(', ')}
      <div class="net-row">${targets.map(b => btn('Return to ' + b.name, 'unload', { actor: d.id, target: b.id })).join('') || 'Free compatible storage first'}</div></div>`
  }).join('')
}

export function networkPanel(w: World, actual = w) {
  const hubs = [...live(w, 'p').filter(hub), ...districtStores(w)]
  const d: Draft = drafts.get(actual) ?? {
    id: '',
    source: '',
    target: '',
    good: 'Fe',
    supply: 4,
    priority: 2,
    suspended: false,
    keep: 0, space: 0, selected: new Set(), policy: new Map(), seen: new Map(), undo: new Map(), replacements: new Map(),
  }
  drafts.set(actual, d)
  const from = hubs.find((b) => b.id === d.source) ?? hubs.find(isPlant) ?? hubs[0]
  const choices = isPlant(from) ? [recipe(from).output] : materials.filter((g) => acceptsStock(from, g))
  if (!choices.includes(d.good)) d.good = choices[0]
  if (from.id !== d.source) {
    d.source = from.id
    d.space = from.minSpace?.[d.good] ?? 0
    d.keep = from.keep?.[d.good] ?? 0
  }
  const g = d.good
  const to = hubs.filter((b) => b !== from && acceptsStock(b, g))
  if (!to.some((b) => b.id === d.target)) d.target = to[0]?.id ?? ''
  const overflow = to.filter((b) => b.id !== d.target)
  if (!logisticsHall(w) || !overflow.some((b) => b.id === d.overflow)) delete d.overflow
  if (!d.overflow) delete d.overflowSupply
  const select = (label: string, field: 'source' | 'target' | 'overflow', list: Entity[]) =>
    `<label>${label}<select ${attr('networkEdit', { field })}${!list.length ? ' disabled' : ''}>
      ${field === 'overflow' ? option('', 'Off', d.overflow ?? '') : !list.length ? option('', 'No matching destination', '') : ''}
      ${list.map((b) => option(b.id, location(w, b), d[field] ?? '')).join('')}
    </select></label>`
  const routes = w.factions.p.network?.routes ?? []
  const ledger = shipmentClaims(w, live(w, 'p'))
  const connected = routes.find((r) => r.source === from.id && r.target === d.target && r.good === d.good)
  const issue = to.length ? routeIssue(w, d) : 'Build a Storehouse or connect a matching processor or district.'
  const reservedSpace = hubs.flatMap(b => contents(b.minSpace ?? {}).map(g =>
    `<div class="net-row"><div>${material(g)} · ${b.minSpace![g]} slots<small>${esc(location(w,b))}</small></div>
      ${btn('Release space', 'networkSpace', { target:b.id, good:g, count:0 })}</div>`)).join('')
  const protectedStock = hubs
    .flatMap((b) =>
      contents(b.keep ?? {}).map(
        (good) =>
          `<div class="net-row"><div>${material(good)} · ${b.keep![good]}<small>${esc(location(w, b))}</small></div>
    ${btn('Release', 'networkKeep', { target: b.id, good, count: 0 })}</div>`,
      ),
    )
    .join('')
  return `<div class="net">
    <h3>Supply lines · ${routes.filter((r) => !r.suspended).length} active</h3>
    <small>Free workers refill destinations up to Supply. Higher priorities go first. Assigned dots keep their own orders.</small>
    ${trialPanel(w)}${retainedCargo(w, hubs)}
    <div class="net-setup"><div class="net-column">
      ${select('From', 'source', hubs)}
      <label>Material<select ${attr('networkEdit', { field: 'good' })}>${choices.map((good) => option(good, goods[good], g)).join('')}</select></label>
      <small>${material(g)} · ${routeStock(w, from, g)} free of ${from.inv[g] ?? 0}${storageCapacity(from) ? ' · ' + total(from.inv) + '/' + storageCapacity(from) + ' stored · ' + outboundLimit(w, from) + ' outbound' : ''}</small>
      ${
        storageCapacity(from)
          ? `<div class="net-row">${quantity('Keep', d, 'keep')}${btn('Set keep', 'networkKeep', { target: from.id, good: g, count: d.keep })}</div>
        <small>Keep protects stock here from spending and hauling. Set zero to release.</small>
        ${from.pending || from.dedicated ? '' : `<div class="net-row">${quantity('Minimum space', d, 'space')}
          ${btn('Set space', 'networkSpace', { target: from.id, good: g, count: d.space })}</div>
          <small>Reserve slots as they open. No goods are removed. Zero releases the reservation.</small>`}`
          : ''
      }
    </div>
    <div class="net-column">
      ${select('To', 'target', to)}
      ${trialHint(w, from, w.entities[d.target])}
      ${!connected && routes.some(r => r.target === d.target && r.source === d.source) && w.factions.p.age === 1 &&
        !w.factions.p.work?.lineTrial ? '<small>Same destination. A second material does not create a second qualifying line.</small>' : ''}
      <div class="net-grid">${quantity('Refill at', d, 'low')}${quantity('Supply', d, 'supply')}${priorityInput(d)}</div>
      <small>Refill from the lower point through Supply. Lower values encourage fuller loads.</small>
      <div class="net-grid">${d.overflow ? quantity('Overflow max · 0 unlimited', d, 'overflowSupply') : ''}</div>
      ${logisticsHall(w) ? select('Overflow when supplied', 'overflow', overflow) : '<small>A Logistics Hall unlocks overflow to a second destination.</small>'}
      ${
        connected
          ? '<small class="good">Connected · edit the route below</small>'
          : `
        ${issue ? '<small class="warn">' + esc(issue) + '</small>' : ''}
        ${btn('Connect supply line', 'networkRoute', { source: d.source, target: d.target, good: g, priority: d.priority, supply: d.supply, low: d.low, overflow: d.overflow, overflowSupply: d.overflowSupply }, 'primary', !!issue)}`
      }
    </div></div>
    ${reservedSpace ? '<h3>Reserved space</h3>' + reservedSpace : ''}
    ${protectedStock ? '<h3>Protected stock</h3>' + protectedStock + wardOptions(w) : ''}
    ${routes.length ? '<h3>Routes</h3><div class="net-routes">' + routes.map((r) => routeCard(w, r, d, ledger)).join('') + '</div>' : ''}
    ${selectedRoutes(w,d,routes,hubs)}
  </div>`
}

// Group changes operate only on the checked rows. An action carries their exact
// policies into the paused plan so a deleted or changed member rejects the lot.
function selectedRoutes(w: World, d: Draft, routes: Route[], hubs: Entity[]) {
  if (!d.selected.size) return ''
  const members = routes.filter(r => d.selected.has(r.id))
  const stale = members.length !== d.selected.size
  if (stale) return '<small class="warn">A selected line disappeared. Select again.</small>' +
    btn('Clear selection', 'networkEdit', { field: 'clear' })
  const ids = members.map(r => r.id), expected = members.map(policyKey)
  const edited = members.filter(r => d.policy.has(r.id))
  const common = edited.length === 1 && members.length > 1 ? d.policy.get(edited[0].id) : undefined
  const changes = members.map(r => d.shareEdit && common ? common : d.policy.get(r.id) ?? {})
  const group = { ids, expected, changes }
  const issue = groupChange(w, group)
  const target = hubs.find(b => b.id === d.copyTo)
  const site = sites.find(s => w.factions.p.work?.sites[s].id === target?.id)
  const bill = site ? districts[site].recipe : undefined
  const todo = contents(bill ?? {})
  const lines = members.map(r => {
    const replacement = d.replacements.get(r.id)
    const base = d.useRecipe && bill && !Object.hasOwn(bill, r.good)
      ? todo.find(g => !members.some(m => m.good === g) && ['Lime','Orange','Purple'].includes(g) === ['Lime','Orange','Purple'].includes(r.good))
      : undefined
    const good = replacement?.good ?? base ?? r.good
    const supply = replacement?.supply ?? (base && bill ? (bill as Partial<Record<Good,number>>)[base] : undefined) ?? r.supply
    const source = replacement?.source ?? r.source
    const overflow = replacement?.overflow === '' ? undefined : replacement?.overflow ?? r.overflow
    return { id: r.id, expected: policyKey(r), source, target: target?.id ?? '', good, supply, overflow }
  })
  const copyError = target && copyIssue(w, lines)
  const form = target ? lines.map((line,i) => {
    const r = members[i]
    const field = (key: string) => attr('networkEdit', { field: 'copy-' + key, id: r.id })
    const options = (id: string) => hubs.map(b => option(b.id, location(w,b), id)).join('')
    return `<div class="net-column">
      <small>${material(r.good)} × ${r.supply} · ${esc(location(w,w.entities[r.target]))} → ${esc(location(w,target))}
      · ${r.suspended ? 'stays suspended' : 'active'} · ${labels[r.priority]}</small>
      <div class="net-grid"><label>From<select ${field('source')}>${options(line.source)}</select></label>
        <label>Material<select ${field('good')}>${materials.map(g => option(g, goods[g], line.good)).join('')}</select></label>
        <label>Supply<input type="number" min="1" max="9999" value="${line.supply}" ${field('supply')}></label>
        <label>Overflow<select ${field('overflow')}>${option('', 'Off', line.overflow ?? '')}${options(line.overflow ?? '')}</select></label></div>
      <small>Refill at ${Math.min(line.supply-1, r.low ?? line.supply-1)}${line.overflow ? ' · overflow ' + (r.overflowSupply ?? 'until full') : ''}</small>
    </div>`
  }).join('') : ''
  return `<section class="card net-column">
    <div class="net-row"><b>${members.length} selected</b>${btn('Clear selection', 'networkEdit', { field: 'clear' })}</div>
    ${common ? `<label><input type="checkbox" ${d.shareEdit ? 'checked' : ''} ${attr('networkEdit',{field:'shareEdit'})}> Preview this edit on every selected line</label>` : ''}
    ${members.map((r,i) => policyPreview(w,r,changedPolicy(r,changes[i]))).join('')}
    ${issue ? `<small class="warn">${esc(issue)}</small>` : ''}
    ${changes.some(c => Object.keys(c).length) ? btn('Apply these edits to selection', 'networkGroup', group, 'primary', !!issue) : ''}
    <small>Suspending stops new departures and releases empty carriers. Loaded trips finish.</small>
    <div class="net-row">${btn('Suspend selected', 'networkGroup', { ids, expected, suspended: true })}
      ${btn('Resume selected', 'networkGroup', { ids, expected, suspended: false })}</div>
    <h3>Copy supply plan</h3>
    <label>New destination<select ${attr('networkEdit', {field:'copyTo'})}>${option('', 'Choose destination', target?.id ?? '')}
      ${hubs.map(b => option(b.id, location(w,b), target?.id ?? '')).join('')}</select></label>
    ${bill ? `<label><input type="checkbox" ${d.useRecipe ? 'checked' : ''} ${attr('networkEdit', {field:'useRecipe'})}> Suggest replacements from district recipe</label>` : ''}
    ${form}
    ${copyError ? `<small class="warn">${esc(copyError)}</small>` : ''}
    ${target ? btn('Create independent lines', 'networkCopy', { lines }, 'primary', !!copyError) : ''}
  </section>`
}
