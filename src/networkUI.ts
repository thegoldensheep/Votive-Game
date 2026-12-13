import './network.css'
import { routeTrialHint } from './ascension'
import { districtStores, districts, sites } from './campaign'
import { colors, goods } from './data'
import { live, type Entity, type Good, type World } from './model'
import {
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
import { contents, isPlant, recipe, storageCapacity, total } from './production'
import { attr, btn, esc, focus, icon } from './ui'

type Draft = Route & { keep: number }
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
    ? attr('networkChange', { id: route.id, field: 'priority' })
    : attr('networkEdit', { field: 'priority' })
  return `<label>Priority<select ${change}>${[1, 2, 3].map((n) => option(n, labels[n], route.priority)).join('')}</select></label>`
}
function quantity(label: string, d: Draft, field: 'keep' | 'supply') {
  return `<label>${label}<input type="number" inputmode="numeric" min="${field === 'keep' ? 0 : 1}" max="9999" value="${d[field]}" ${attr('networkEdit', { field })}></label>`
}

// Drafts stay local to this view. Only the final Connect or Set keep command
// enters the simulation, including when editing while paused.
export function editNetwork(w: World, p: { field: string; value: number | string }) {
  const draft = drafts.get(w)
  if (!draft) return
  switch (p.field) {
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
    draft.keep = w.entities[draft.source]?.keep?.[draft.good] ?? 0
  }
}

function trialHint(w: World, from: Entity, to?: Entity) {
  const hint = routeTrialHint(w, from, to)
  return hint ? '<small>' + hint + '</small>' : ''
}

function routeCard(w: World, r: Route) {
  const from = w.entities[r.source],
    to = w.entities[r.target]
  const n = to.inv[r.good] ?? 0
  const id = r.id
  const overflow = r.overflow
    ? `<small>Overflow → ${esc(location(w, w.entities[r.overflow]))}${logisticsHall(w) ? '' : ' · requires Logistics Hall'}</small>`
    : ''
  return `<article class="net-leg" id="leg-${esc(id)}">
    <div class="net-row"><strong>${material(r.good)}</strong><b>${n} / ${r.supply}</b></div>
    <div class="net-path">${focus(location(w, from), from.id)}${icon('ArrowRight', 16)}${focus(location(w, to), to.id)}</div>
    <progress aria-label="Destination stock" value="${Math.min(r.supply, n)}" max="${r.supply}"></progress>
    <small>${esc(routeStatus(w, r))}</small>${trialHint(w, from, to)}${overflow}
    <div class="net-grid">${priorityInput(r)}<label>Supply<input type="number" inputmode="numeric" min="1" max="9999" value="${r.supply}" ${attr('networkChange', { id, field: 'supply' })}></label></div>
    ${r.priority !== effectivePriority(w, r) ? '<small>Vault limits priority to Normal.</small>' : ''}
    <div class="net-row">${btn(r.suspended ? 'Resume' : 'Suspend', 'networkChange', { id, suspended: !r.suspended })}${btn('Remove', 'networkRemove', { id })}</div>
  </article>`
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
    keep: 0,
  }
  drafts.set(actual, d)
  const from = hubs.find((b) => b.id === d.source) ?? hubs.find(isPlant) ?? hubs[0]
  const choices = isPlant(from) ? [recipe(from).output] : materials.filter((g) => acceptsStock(from, g))
  if (!choices.includes(d.good)) d.good = choices[0]
  if (from.id !== d.source) {
    d.source = from.id
    d.keep = from.keep?.[d.good] ?? 0
  }
  const g = d.good
  const to = hubs.filter((b) => b !== from && acceptsStock(b, g))
  if (!to.some((b) => b.id === d.target)) d.target = to[0]?.id ?? ''
  const overflow = to.filter((b) => b.id !== d.target)
  if (!logisticsHall(w) || !overflow.some((b) => b.id === d.overflow)) delete d.overflow
  const select = (label: string, field: 'source' | 'target' | 'overflow', list: Entity[]) =>
    `<label>${label}<select ${attr('networkEdit', { field })}${!list.length ? ' disabled' : ''}>
      ${field === 'overflow' ? option('', 'Off', d.overflow ?? '') : !list.length ? option('', 'No matching destination', '') : ''}
      ${list.map((b) => option(b.id, location(w, b), d[field] ?? '')).join('')}
    </select></label>`
  const routes = w.factions.p.network?.routes ?? []
  const connected = routes.find((r) => r.source === from.id && r.target === d.target && r.good === d.good)
  const issue = to.length ? routeIssue(w, d) : 'Build a Storehouse or connect a matching processor or district.'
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
    <div class="net-setup"><div class="net-column">
      ${select('From', 'source', hubs)}
      <label>Material<select ${attr('networkEdit', { field: 'good' })}>${choices.map((good) => option(good, goods[good], g)).join('')}</select></label>
      <small>${material(g)} · ${routeStock(w, from, g)} free of ${from.inv[g] ?? 0}${storageCapacity(from) ? ' · ' + total(from.inv) + '/' + storageCapacity(from) + ' stored · ' + outboundLimit(w, from) + ' outbound' : ''}</small>
      ${
        storageCapacity(from)
          ? `<div class="net-row">${quantity('Keep', d, 'keep')}${btn('Set keep', 'networkKeep', { target: from.id, good: g, count: d.keep })}</div>
        <small>Keep protects stock here from spending and hauling. Set zero to release.</small>`
          : ''
      }
    </div>
    <div class="net-column">
      ${select('To', 'target', to)}
      ${trialHint(w, from, w.entities[d.target])}
      <div class="net-grid">${quantity('Supply', d, 'supply')}${priorityInput(d)}</div>
      ${logisticsHall(w) ? select('Overflow when supplied', 'overflow', overflow) : '<small>A Logistics Hall unlocks overflow to a second destination.</small>'}
      ${
        connected
          ? '<small class="good">Connected · edit the route below</small>'
          : `
        ${issue ? '<small class="warn">' + esc(issue) + '</small>' : ''}
        ${btn('Connect supply line', 'networkRoute', { source: d.source, target: d.target, good: g, priority: d.priority, supply: d.supply, overflow: d.overflow }, 'primary', !!issue)}`
      }
    </div></div>
    ${protectedStock ? '<h3>Protected stock</h3>' + protectedStock : ''}
    ${routes.length ? '<h3>Routes</h3><div class="net-routes">' + routes.map((r) => routeCard(w, r)).join('') + '</div>' : ''}
  </div>`
}
