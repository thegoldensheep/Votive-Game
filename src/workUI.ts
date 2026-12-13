import { suppliers, supplierIds, supplierBlocker } from './trade'
import './work.css'
import { canBrace, crucibleFight, crucibleForecast, untilPulse } from './crucible'
import { maxHealth } from './military'
import { type World, dist, live, type Cost, type Entity } from './model'
import { action, attr, btn, esc, focus, icon, nav } from './ui'
import { contents, total, collectible } from './production'
import { assemblyRate, castCrew, patrolForecast, pressForecast } from './dispatch'
import { walkingArrival } from './gates'
import { maxEnergy } from './energy'
import type { View } from './display'
import { careers } from './careers'
import { fittings, fittingOptions } from './fittingRules'
import { capacity } from './economy'
import { colors, goods } from './data'
import {
  siteChangeIssue,
  countParts,
  castingOptions,
  destination,
  districts,
  doctrines,
  forecastCost,
  interventionAllowed,
  need,
  offers,
  priceTag,
  readyCrew,
  returnSpeed,
  scoutable,
  sites,
  sourceFor,
  strain,
  type Site,
  type GreatWork,
  type Mission,
  type Part,
} from './campaign'

const labels = { exchange: 'Exchange', reliquary: 'Reliquary', crucible: 'Crucible' }
const hues = { exchange: '#b9e979', reliquary: '#c1a1ff', crucible: '#ffb569' }
const eta = (ticks: number) => Math.max(0, Math.ceil(ticks / 20)) + 's'
const time = (ticks: number) => Math.floor(ticks / 1200) + ':' + String(Math.floor(ticks / 20) % 60).padStart(2, '0')
const order = (label: string, op: string, data: Record<string, unknown> = {}, disabled = false, cls = '') =>
  btn(label, 'work', { op, ...data }, cls, disabled)
const chapter = (w: World) =>
  w.factions.p.work?.synced ? 'III · Convergence' : w.factions.p.age === 2 ? 'II · Awakening' : 'I · First Light'
const openSites = (a: GreatWork) => sites.filter((s) => a.sites[s].open).length
const names = {
  offer: 'First Offering',
  survey: 'Civilian survey',
  contract: 'Delivery',
  supplier: 'Supplier agreement',
  peace: 'Restoration',
  expedition: 'Expedition',
  ward: 'Defensive patrol',
  scout: 'Charting a return route',
  stage: 'Procurement',
  salvage: 'Salvage',
}
const effects = {
  Interference: 'First gate uses 1 extra mana/s. Disable it or bank mana.',
  'Thermal surge': 'Local presses and non-iron plants within 250 units slow to half speed.',
  Resonance: 'Crystal production runs at half speed. Use stored stock.',
  Exhaustion: 'Dots within 200 units spend more energy. Arrange relief.',
  Guardian: 'Incoming supply trips stop here. Use a different district.',
}
function next(w: World) {
  const a = w.factions.p.work!,
    t = a.tide
  if (a.wonAt) return 'Great Work complete'
  const incoming = a.jobs.find(canBrace)
  if (incoming) return 'Brace · ' + eta(untilPulse(incoming))
  if (a.quiet) return 'Review the Black Tide'
  if (a.cycle) return 'Assembly · ' + eta(a.cycle.start + 2400 - w.tick)
  if (t?.suppressedUntil && !t.warded && t.suppressedUntil > w.tick)
    return t.kind + ' suppressed · ' + eta(t.suppressedUntil - w.tick)
  if (t && !t.warded && t.start - w.tick <= 1800)
    return t.kind + ' · ' + (w.tick < t.start ? 'in ' + eta(t.start - w.tick) : eta(t.end - w.tick) + ' left')
  const j = a.jobs.find((j) => j.deadline) ?? a.jobs[0]
  if (j) return names[j.kind] + ' · ' + (j.deadline ? eta(j.deadline - w.tick) : labels[j.site])
  if (!a.blueprint) return a.contacted ? 'First Offering' : 'The Great Work'
  if (a.synced) return a.doctrine ? a.installed.length + ' / 8 installed' : 'Choose a doctrine'
  if (w.factions.p.age === 1) return 'External orders · ' + Math.min(3, a.completed) + '/3'
  return openSites(a) < 3 ? 'Districts · ' + openSites(a) + '/3' : 'Synchronize'
}
export function horizon(w: World, overlay: boolean) {
  if (!w.factions.p.work) return ''
  return (
    '<nav class="horizon glass" aria-label="Horizon">' +
    action('Orbit', next(w), 'panel', { panel: 'work' }) +
    '<button title="Supply network" aria-label="Supply network" ' +
    attr('panel', { panel: 'network' }) +
    '>' +
    icon('Layers') +
    '</button>' +
    (overlay ? btn('Hide lines', 'overlay') : '') +
    '</nav>'
  )
}
export function workTabs(tab: string, overlay: boolean) {
  return (
    '<nav class="work-tabs">' +
    [
      ['work', 'Great Work'],
      ['network', 'Network'],
      ['branches', 'Branches'],
      ['history', 'Chronicle'],
    ]
      .map(([panel, label]) => btn(label, 'panel', { panel }, panel === tab ? 'selected' : ''))
      .join('') +
    btn(overlay ? 'Hide lines' : 'Show lines', 'overlay') +
    '</nav>'
  )
}
export function ledger(w: World) {
  const a = w.factions.p.work
  if (!a?.history.length) return ''
  return (
    '<h3>Civilization record</h3>' +
    a.history
      .map((h) => '<div class="between"><small>' + time(h.tick) + '</small>' + focus(h.text, h.id) + '</div>')
      .join('') +
    '<h3>Recent events</h3>'
  )
}
function chart(a: GreatWork) {
  const n = a.installed.length
  const ticks = Array.from(
    { length: 8 },
    (_, i) =>
      '<g transform="rotate(' +
      i * 45 +
      ')"><path d="M0 -51L5 -44L0 -37L-5 -44Z" fill="' +
      (i < n ? hues[a.installed[i]] : '#192a3d') +
      '" stroke="' +
      (i < n ? 'white' : '#8ba1bc') +
      '"/></g>',
  ).join('')
  return `<svg class="orrery" aria-hidden="true" viewBox="-54 -54 108 108" fill="none" stroke="currentColor">
    <circle r="44" opacity=".55"/><circle r="33" stroke-dasharray="1 3"/>
    <ellipse rx="36" ry="19" transform="rotate(-40)"/><ellipse rx="36" ry="19" transform="rotate(40)"/>
    ${ticks}<path fill="currentColor" d="M0 -23L4 -4L19 0L4 4L0 23L-4 4L-19 0L-4 -4Z"/></svg>`
}
function materials(cost: Cost, inventory?: Cost) {
  return (
    '<div class="bill">' +
    contents(cost)
      .map(
        (g) =>
          `<span style="--hue:${colors[g]}">${inventory ? (inventory[g] ?? 0) + '/' : ''}${cost[g]} ${goods[g]}</span>`,
      )
      .join('') +
    '</div>'
  )
}
function tideCard(w: World, a: GreatWork) {
  const t = a.tide
  if (a.quiet)
    return (
      '<section class="tide"><h4>Returning settlement</h4><p>Black Tides cause temporary disruptions in Awakening. Your world is sheltered until you start the forecast.</p>' +
      order('Start forecasts', 'ack') +
      '</section>'
    )
  if (!t) return ''
  const early = w.tick < t.start
  const patrol = patrolForecast(w, t.site, t.end)
  const muted = (t.suppressedUntil ?? 0) > w.tick
  const status = t.warded
    ? 'Protected'
    : muted ? 'Suppressed for ' + eta(t.suppressedUntil! - w.tick)
    : early
      ? 'in ' + time(t.start - w.tick)
      : eta(t.end - w.tick) + ' remaining'
  const ward = t.suppressedUntil ? '' : order(
    (early ? 'Ward entire tide' : 'Suppress once for ' + eta(Math.min(t.end - w.tick, 300))) +
    ' · 2 Ice + 2 copper', 'ward', { forecast: t.start, early })
  return `<section class="tide"><details id="tide"><summary>Black Tide · ${labels[t.site]} · ${t.kind} · ${status}</summary>
    <p>${effects[t.kind]} Lasts 60s. ${early ? 'After onset, a ward buys just 15s once.' : t.suppressedUntil ? 'Late ward used.' : ''}</p>
    ${t.warded ? '' : ward + order('Send 2 soldiers' + (patrol.ticks ? ' · ~' + eta(patrol.ticks) : ''), 'ward',
      { path: 'expedition', forecast: t.start }, !!patrol.error) +
      (patrol.error ? '<small>' + patrol.error + '</small>' : '')}
    </details></section>`
}
function relief(w: World, task: Mission | Part) {
  if ('stage' in task) {
    if (task.stage !== 'press' && task.stage !== 'supply') return ''
    const crew = readyCrew(w)
    const d = w.entities[task.crew[0]]
    const label = d.rest !== undefined ? 'Operator resting' : 'Change operator'
    if (!crew.length) return '<small>' + label + ' · No relief available</small>'
    return '<details id="relief-' + task.site + '"><summary>' + label + '</summary>' +
      '<small>Cargo stays with its carrier. Replacements leave their current work.</small>' +
      crew.map((cover) => order('Send ' + cover.name + (cover.career === 'engineer' ? ' · Engineer' : ''),
        'relieve', { actor: d.id, site: task.site, replacement: cover.id })).join('') + '</details>'
  }
  const d = task.crew
    .map((id) => w.entities[id])
    .find((d) => d.dotType === 'worker' && (d.rest !== undefined || (d.energy ?? 6000) < 1200))
  if (!d) return ''
  const cover = readyCrew(w)[0]
  if (!cover) return '<small class="warn">No relief available. Free a rested worker.</small>'
  const text = cover.task?.target ? w.entities[cover.task.target]?.name : cover.status
  return (
    '<small class="warn">' +
    esc(d.name) +
    (d.rest !== undefined ? ' is resting.' : ' needs rest soon.') +
    ' Cover would interrupt ' +
    esc(text || 'automatic work') +
    '. Cargo stays with its carrier.</small>' +
    order('Send ' + cover.name, 'relieve', { actor: d.id, site: task.site, replacement: cover.id })
  )
}
function guardianPreview(w: World, site: Entity) {
  const estimate = crucibleForecast(w, site, readyCrew(w, true).slice(0, 4))
  const rules = '<small>Guardian · 720 HP. All four take 20 damage every 8s before armor. Brace in the last 2s to reduce a pulse by 75% at the cost of 1s of attacks.</small>'
  if (!estimate) return rules
  const { seconds, pulses, minimumHP, exhausted, retreatAt } = estimate
  const warning = exhausted ? 'Rest first · exhaustion forces retreat' :
    minimumHP <= 0 ? 'Brace or train to survive' : 'Lowest remaining HP · ' + Math.ceil(minimumHP)
  const risk = minimumHP <= 0 ? 'Retreat at ' + retreatAt + 's without bracing' : pulses + ' pulses'
  return rules + `<small>${seconds}s of attacks needed · ${risk}</small>
    <small class="${exhausted || minimumHP <= 0 ? 'warn' : 'good'}">${warning}</small>`
}

function guardianStatus(w: World, j: Mission) {
  if (!crucibleFight(j)) return ''
  if (j.legacyCrucible) return '<small>Classic guardian · strikes every 160 damage</small>'
  const hp = j.crew.map(id => w.entities[id]).map(d => Math.ceil(d.hp ?? maxHealth(d)))
  return `<small>Guardian · ${Math.ceil(j.duration - j.progress)} HP · Squad HP ${hp.join(' / ')}</small>
    <strong class="${canBrace(j) ? 'warn' : ''}">${j.attackTicks ? 'Pulse in ' + eta(untilPulse(j)) : 'First pulse 8s after arrival'}${j.braced ? ' · Braced' : ''}</strong>
    ${canBrace(j) ? order('Brace · 75% less damage', 'brace', { site: j.site }, false, 'primary') : ''}`
}

function mission(w: World, j: Mission) {
  const b = destination(w, j.site)
  const missing = need(b.inv, j.cost)
  const d = w.entities[j.crew[0]]
  const lacking = contents(missing).find(
    (g) => live(w, 'p').reduce((n, b) => n + collectible(b, g), 0) + (d.inv[g] ?? 0) < missing[g]!,
  )
  const g = contents(missing)[0],
    source = g && sourceFor(w, d, g, j.kind === 'offer' || j.kind === 'contract')
  const oneTrip =
    g &&
    source &&
    contents(missing).length === 1 &&
    capacity(w, d) >= missing[g]! &&
    !total(d.inv) &&
    !lacking &&
    d.rest === undefined
  const pickup = oneTrip && source ? walkingArrival(w, d, source) : undefined
  const journey = pickup
    ? pickup.ticks + walkingArrival(w, { ...d, x: pickup.x, y: pickup.y }, b, 55, pickup.ticks).ticks
    : (!g || total(d.inv)) && d.rest === undefined ? walkingArrival(w, d, b).ticks : undefined
  const etaText = journey ? ' · ~' + eta(journey) + ' travel' : ''
  return `<section class="work-card" id="running-${j.site}"><h4>${labels[j.site]} · ${names[j.kind]} ${j.deadline ? eta(j.deadline - w.tick) : ''}</h4>
    ${j.supplier ? '<small>Deliver to secure ' + suppliers[j.supplier].name + ' · ' + suppliers[j.supplier].good + '</small>' : ''}
    ${j.lots ? '<small>' + j.lots + ' lots remaining · ' + eta(j.duration) + ' each</small>' : ''}
    ${materials(j.cost, b.inv)}${j.duration ? '<progress value="' + j.progress + '" max="' + j.duration + '"></progress>' : ''}
    <small>${esc(d.status)}${etaText}</small>
    ${guardianStatus(w, j)}
    ${lacking ? '<small class="warn">Short of unreserved ' + goods[lacking] + '. Check production or release a reserve.</small>' : ''}
    ${relief(w, j)}
    <div class="row">${j.crew.map((id) => focus(w.entities[id].name, id)).join('')}${source ? focus(source.name, source.id) : ''}${order('Recall', 'cancel', { site: j.site })}</div>
    </section>`
}
function first(w: World, a: GreatWork) {
  const n = live(w, 'p').filter((e) => e.kind === 'dot').length,
    crew = readyCrew(w).length
  if (a.jobs.length) return ''
  return `<h3>The First Offering</h3>
    <p>${n < 3 ? 'Raise three dots to contact your neighbor. ' + n + ' of 3 born.' : 'A neighboring temple requests iron. Send a tribute or recover the blueprint yourself.'} ${crew} free workers.</p>
    <div class="work-grid"><section class="work-card"><h4>${icon('Layers')} The Exchange</h4>
    <p>Deliver four iron. Enough for one house or two births. Your courier collects the ingots as they become available.</p>
    <small>${live(w, 'p').reduce((n, b) => n + collectible(b, 'Fe'), 0)} iron available · 1 worker</small>${order('Send the offering', 'offer', {}, n < 3 || crew < 1, 'primary')}</section>
    <section class="work-card"><h4>${icon('Compass')} The Survey</h4><p>Send two workers to the nearby ruin. Keep the iron, surrender their labor during the expedition.</p>
    <small>45s on site · 2 workers</small>${order('Survey the ruin', 'survey', {}, n < 3 || crew < 2, 'primary')}</section></div>
    <p>Workers on manual orders, in class, resting or carrying stock must finish first. Both paths open contracts and salvage.</p>
    <h3>Choose an opening</h3><div class="work-grid">
    <section class="work-card"><h4>Foundry</h4><small>Build a second Iron Processor to support new housing and exports.</small>${nav('Build', 'build')}</section>
    <section class="work-card"><h4>Sanctuary</h4><small>Seat two worshippers and ponder Revelation for a Faith School.</small>${nav('Temple', 'inspect', w.factions.p.temple)}</section>
    <section class="work-card"><h4>Academy</h4><small>Save 12 iron for a Science Hall. Pair two scientists to discover copper.</small>${nav('Science', 'research')}</section></div>`
}
function chooseDistrict(w: World, s: Site, current: Entity) {
  const f = w.factions.p, home = w.entities[f.temple]
  if (f.work!.sites[s].committed) return '<small>Location committed · ' + Math.round(dist(home, current)) + ' away</small>'
  const choices = live(w).filter(e => e.seen && e.type === districts[s].type)
    .sort((a, b) => dist(a, home) - dist(b, home))
  const route = (b: Entity) => Math.round(dist(home, b)) + ' away' +
    (b.beacon ? ' · secured' : b.type === 'ruin' ? ' · guardian' : '') +
    (f.work?.tide?.site === s && !f.work.tide.warded ? ' · ' + f.work.tide.kind : '')
  return '<details><summary>Location · ' + route(current) + '</summary>' +
    '<small>Explore beyond the Temple for more sites. Starting restoration or an expedition locks this location.</small>' +
    choices.map(b => {
      const issue = siteChangeIssue(w, s, b)
      return '<div class="row">' + focus(route(b), b.id) +
        (b === current ? '<small>Selected</small>' : order('Choose site', 'site', {site: s, target: b.id}, !!issue) +
          (issue ? '<small>' + issue + '</small>' : '')) + '</div>'
    }).join('') + '</details>'
}
function district(w: World, s: Site) {
  const a = w.factions.p.work!,
    def = districts[s],
    b = destination(w, s),
    open = a.sites[s].open
  const cost = open ? forecastCost(w, s) : def.cost
  const busy = a.jobs.some((j) => j.site === s) || a.cycle?.parts.some((p) => p.site === s)
  const expedition =
    s === 'reliquary' && !b.defeated
      ? nav('Challenge guardian', 'challenge', b.id)
      : order(
          s === 'reliquary' ? 'Claim beacon' : s === 'exchange' ? 'Escort · 2 soldiers' : 'Secure · 4 soldiers',
          'found',
          { site: s, path: 'expedition', target: b.id },
          !!busy,
        )
  return `<section class="work-card district" style="--hue:${hues[s]}">
    <div class="between"><h4>${open ? icon('Check') : icon('CircleDot')} ${labels[s]}</h4>${focus('Locate', b.id)}</div>
    <small>${open ? def.component + (a.sites[s].cold ? ' · Reheat' : a.synced ? ' · ' + countParts(a, s) + ' installed' : '') : '90s · worker + seated scientist'}</small>
    ${open ? '' : chooseDistrict(w, s, b)}
    ${materials(cost, b.inv)}
    ${scoutable(a, s) && !a.scouted && !a.jobs.some((j) => j.kind === 'scout') ? '<small>Expedition · 2 soldiers for 35s. Double return speed here on the next trip and ignore crosswinds.</small>' + order('Scout return route', 'scout', { site: s }, !!busy) : ''}
    ${a.scouted === s && !a.wonAt ? '<small>Route charted · next return at double speed, safe from crosswinds.</small>' + order('Discard chart', 'discardChart', { site: s }) : ''}
    ${!open && s === 'crucible' && !busy ? guardianPreview(w, b) : ''}
    ${open ? order('Stage materials', 'stage', { site: s }, !!busy || !total(need(b.inv, cost))) : order('Restore', 'found', { site: s, path: 'peace', target: b.id }, !!busy) + expedition}
  </section>`
}
function supplierPanel(w: World, a: GreatWork) {
  if (w.factions.p.age !== 2) return ''
  if (!a.sites.exchange.open && !a.suppliers?.astral)
    return '<small>Restore the Exchange to import Pure Ice and earn permanent crystal suppliers.</small>'
  const busy = a.jobs.some((j) => j.site === 'exchange') || a.cycle?.parts.some((p) => p.site === 'exchange')
  return `<h3>Suppliers · ${a.exchangeContracts ?? 0} Exchange contracts fulfilled</h3>
    <small>Import Pure Ice through Bridge repairs. Deliver an agreement once to add a supplier’s contracts to the rotation.</small>
    <div class="work-grid">${supplierIds.map((key) => {
      const partner = suppliers[key]
      const blocked = supplierBlocker(a, key)
      const heading = '<h4>' + partner.name + ' · ' + goods[partner.good] + '</h4>'
      if (a.suppliers?.[key]) return '<section class="work-card">' + heading + '<small>Supplying</small></section>'
      const active = a.jobs.some((j) => j.supplier === key)
      return `<section class="work-card">${heading}
        <small>${blocked || (active ? 'Delivery underway' : busy ? 'Exchange occupied' : 'One courier · no deadline')}</small>
        ${materials(partner.cost, destination(w, 'exchange').inv)}
        ${order('Secure ' + partner.name, 'supplier', { supplier: key }, !!blocked || !!busy)}</section>`
    }).join('')}</div>`
}

function contractsPanel(w: World, a: GreatWork) {
  if (a.jobs.some((j) => j.kind === 'contract')) return ''
  return `<h3>External orders · ${a.completed} complete</h3><small>Choose one before offers change in ${eta(a.expires - w.tick)}. Free stock is pledged on acceptance. Take a shorter deadline to earn a star. Deliveries stay on site. A recall keeps the original deadline.</small>
    <div class="work-grid">${offers(w)
      .map((o, i) => {
        const args = { index: i, ticket: a.offerIndex, quote: o.quote }
        const service =
          o.service === 'repair'
            ? o.serviceSeconds + 's repair · prevent the next strained press. One charge maximum.'
            : o.service === 'relay'
              ? 'Three lots · 12 iron total · ' + o.serviceSeconds + 's per lot.'
              : o.service === 'reserve'
                ? 'Keep 6 free iron at home during delivery.'
                : ''
        return `<section class="work-card"><h4>${o.name}</h4>${service ? '<p>' + service + '</p>' : ''}<small>${labels[o.site]} · Receive ${priceTag(o.reward)}</small>${materials(o.cost, destination(w, o.site).inv)}
        ${order('Send · ' + eta(o.deadline - w.tick), 'contract', args, o.deadline <= w.tick)}
        ${order('Vow · ' + eta(o.vowDeadline - w.tick), 'contract', { ...args, vow: true }, o.vowDeadline <= w.tick)}</section>`
      })
      .join(
        '',
      )}<section class="work-card"><h4>Salvage</h4><small>Return to the Reliquary for 4 iron and 1 copper. Two workers, no deadline.</small>${order('Survey · 75s', 'salvage')}</section></div>`
}
function partCard(w: World, p: Part) {
  const a = w.factions.p.work!,
    c = a.cycle!,
    s = p.site
  const d = w.entities[p.crew[0]]
  const forecast = d && d.rest === undefined ? pressForecast(w, d, s, p) : undefined
  const primary = c.parts.filter((part) => part.stage === 'assembly').sort((x, y) => y.progress - x.progress)[0]
  const remaining =
    p.stage === 'press' && forecast ? eta(forecast.pressing) :
      p.stage === 'assembly' ? eta((600 - p.progress) / (primary === p ? assemblyRate(w) : 1)) : ''
  return `<section class="work-card"><h4>${districts[s].component}</h4>
    <small>${labels[s]} · ${p.stage} ${remaining}</small>
    ${relief(w, p)}
    ${returnSpeed(a, s) < 55 && p.stage !== 'assembly' && p.stage !== 'installed' ? '<small class="warn">Crosswind · slower return</small>' : ''}
    ${d ? focus(d.name, d.id) + '<small>' + esc(d.status) + '</small>' : ''}
    ${!forecast || forecast.shortage ? '' : '<small>Estimated arrival · ' + eta(w.tick - c.start + forecast.arrival) +
      ' into cycle' + (forecast.resting ? ' · includes rest' : '') + '</small>'}
    ${p.swift && c.intervention !== s && a.scouted !== s && p.stage === 'return' ? '<small>Rested courier · +50% speed</small>' : ''}
    ${a.doctrine === 'forge' && p.stage === 'press' && (destination(w, s).inv.Ice ?? 0) >= 2 ? '<small>Spare Ice · +20% press speed</small>' : ''}
    ${p.stage === 'supply' ? materials(p.cost, destination(w, s).inv) : ''}
    ${p.stage === 'assembly' || p.stage === 'press' ? '<progress value="' + p.progress + '" max="' + (p.stage === 'press' ? p.duration : 600) + '"></progress>' : ''}
    ${a.doctrine && interventionAllowed(a, p) ? order(doctrines[a.doctrine][0], 'intervene', { site: s, cycle: a.cycleIndex }) : ''}</section>`
}
function crewControls(w: World, a: GreatWork, pair: Site[], choices: View['castPicks']) {
  const batch = pair.join('-')
  const crew = choices?.batch === batch && choices.cycle === a.cycleIndex ? choices.workers : {}
  const free = readyCrew(w)
  const plan = castCrew(w, pair, crew)
  const controls = pair.map((site, i) => {
    const projection = plan?.workers[i]
    const pick = crew[site]
    const auto = !pick && projection ? 'Auto · ' + esc(projection.dot.name) : 'Auto'
    const missing = pick && !free.some((d) => d.id === pick)
    const options = free.map((d) => {
      const role = d.career ? ' · ' + careers[d.career].name : ''
      const energy = d.infinite ? '∞' : eta(d.energy ?? maxEnergy(d, w))
      return `<option value="${esc(d.id)}" ${d.id === pick ? 'selected' : ''}>${esc(d.name)}${role} · ${energy}</option>`
    }).join('')
    const info = !projection ? '' : projection.shortage ? 'Waiting for supplies' :
      'Return ~' + eta(projection.arrival) + (projection.resting ? ' · rest expected' : '') +
      (projection.dot.career === 'engineer' ? ' · Engineer' : '') +
      (projection.speed === 82.5 ? ' · rested' : '')
    return `<label class="operator">${labels[site]} operator
      <select ${attr('pressOperator', { site, batch, cycle: a.cycleIndex })}>
      <option value="">${auto}</option>${missing ? '<option selected disabled>Worker unavailable</option>' : ''}${options}
      </select><small>${info}</small></label>`
  }).join('')
  const summary = !plan ? '<small class="warn">Choose a different free worker for each press.</small>' :
    plan.workers.some((p) => p.shortage) ? '' :
      '<small class="' + (plan.finish > 2400 ? 'warn' : '') + '">Estimated finish · ' +
        eta(plan.finish) + ' assuming no crosswind</small>'
  return { html: controls + summary, crew, disabled: !plan }
}
function cyclePanel(w: World, a: GreatWork, choices: View['castPicks']) {
  if (a.wonAt || openSites(a) < 3) return ''
  const c = a.cycle
  if (a.synced && !a.doctrine)
    return `<h3>Choose one permanent doctrine</h3><p>Each gives an ongoing advantage and one intervention per cycle. The other two will close for this world.</p><div class="work-grid">${Object.entries(
      doctrines,
    )
      .map(
        ([doctrine, [name, effect]]) =>
          '<section class="work-card"><p>' +
          effect +
          '</p>' +
          order(name, 'doctrine', { doctrine, confirm: true }, false, 'primary') +
          '</section>',
      )
      .join('')}</div>`
  const slow = c?.strain ?? strain(a)
  const title = a.synced ? 'The eight returning stars' : 'Synchronization test'
  const intro = `<h3>${title} ${c ? ' · ' + eta(c.start + 2400 - w.tick) : ''}</h3>
    <p>${a.synced ? 'Install eight parts, at least two of each kind.' : 'Both test pieces must pass together. On failure, reheat each paid test piece for 1 Ice.'} Stage supplies first. Each press needs one free worker. Primary assembly takes ${eta(600 / assemblyRate(w))}.</p>
    <small>${!c && a.pressPass ? 'Beacon ready · skip the next strained press.' : labels[slow] + ' runs at 55s, others at 40s before bonuses.'} At 60s one unfinished delivery faces a crosswind. ${a.synced ? 'Reheat a late part for 1 Ice.' : ''}</small>
    ${a.doctrine ? '<small>' + doctrines[a.doctrine][0] + ' · ' + doctrines[a.doctrine][1] + '</small>' : ''}`
  if (c) return intro + '<div class="work-grid">' + c.parts.map((p) => partCard(w, p)).join('') + '</div>'
  return (
    intro +
    `<div class="work-grid">${castingOptions(a)
      .map((pair) => {
        const ready = pair.filter((s) => !total(need(destination(w, s).inv, forecastCost(w, s)))).length
        const controls = crewControls(w, a, pair, choices)
        const busy = controls.disabled || a.jobs.some((j) => pair.includes(j.site))
        const args = { sites: pair, crew: controls.crew }
        return (
          '<section class="work-card"><h4>' +
          pair.map((s) => labels[s]).join(' + ') +
          '</h4><small>' +
          ready +
          '/' +
          pair.length +
          ' supplied · 120s</small>' +
          controls.html +
          order('Start cycle', 'cycle', args, busy, 'primary') +
          order('Vow · no divine aid', 'cycle', { ...args, vow: true }, busy) +
          '</section>'
        )
      })
      .join('')}</div>`
  )
}
export function workPanel(w: World, overlay: boolean, choices?: View['castPicks']) {
  const a = w.factions.p.work!
  const subtitle = a.wonAt
    ? 'Completed in ' + time(a.wonAt) + ' · ' + a.cycleIndex + ' cycles'
    : a.synced
      ? a.installed.length + ' of 8 installed · ' + sites.map((s) => labels[s] + ' ' + countParts(a, s)).join(' · ')
      : a.blueprint
        ? openSites(a) + ' of 3 districts · ' + readyCrew(w).length + ' free workers'
        : 'Return the first celestial blueprint'
  return (
    workTabs('work', overlay) +
    `<div class="work-hero">${chart(a)}<div><small>CHAPTER ${chapter(w)}</small>
    <h3>${a.wonAt ? 'The stars align' : next(w)}</h3><p>${subtitle}</p></div>
    <div>${a.wonAt ? btn('Continue building', 'continueBuilding') : nav('Goals', 'ages')}<small>${a.vows} vows kept</small></div></div>
    ${a.wonAt ? '<p>Your civilization has completed the Great Work. The Black Tide has subsided. Continue at any speed or revisit the journey in your Chronicle.</p>' + ledger(w) : ''}
    ${tideCard(w, a)}
    ${total(a.rewards) ? '<small class="warn">Free storage for ' + priceTag(a.rewards) + '</small>' : ''}
    ${a.jobs.length ? '<div class="work-grid">' + a.jobs.map((j) => mission(w, j)).join('') + '</div>' : ''}
    ${
      !a.blueprint
        ? first(w, a)
        : cyclePanel(w, a, choices) +
          (w.factions.p.age === 2
            ? '<h3>Districts</h3><div class="work-grid">' + sites.map((s) => district(w, s)).join('') + '</div>'
            : '<p>Complete three trials and the Rite to establish districts in Awakening.</p>') +
          contractsPanel(w, a) + supplierPanel(w, a)
    }
    <div class="row">${btn('Save checkpoint', 'checkpoint')}${nav('Saved Worlds', 'saves')}<small>Retry a checkpoint in a separate world.</small></div>`
  )
}
export function branchPanel(w: World) {
  const dots = live(w, 'p').filter((d) => d.kind === 'dot')
  const link = (d: Entity) =>
    nav(
      d.name + (d.career ? ' · ' + careers[d.career].name : d.fit ? ' · ' + fittings[d.fit].name : ''),
      'inspect',
      d.id,
    )
  const roles = ['worker', 'scientist', 'faith', 'military']
  return (
    '<p>Choose one specialization per dot or building. Inspect a candidate to see its costs and confirm a permanent choice. Other dots and buildings may follow different paths.</p><div class="work-grid">' +
    roles
      .map(
        (role) =>
          '<section class="work-card"><h4>' +
          role.toUpperCase() +
          ' · ' +
          (role === 'worker' ? 'II' : 'III') +
          '</h4>' +
          '<small>' +
          Object.values(careers)
            .filter((c) => c.role === role)
            .map((c) => c.name)
            .join(' / ') +
          '</small>' +
          dots
            .filter((d) => d.dotType === role)
            .map(link)
            .join('') +
          '</section>',
      )
      .join('') +
    '</div><h3>Machines and institutions</h3><div class="work-grid">' +
    live(w, 'p')
      .filter((b) => b.built && b.kind === 'building' && fittingOptions(b).length)
      .map(
        (b) =>
          '<section class="work-card">' +
          link(b) +
          '<small>' +
          (b.branch ??
            (b.fit
              ? fittings[b.fit].effect
              : b.type === 'hall'
                ? 'Industrial / Military / Logistics'
                : fittingOptions(b)
                    .map((k) => fittings[k].name)
                    .join(' / '))) +
          '</small></section>',
      )
      .join('') +
    '</div>'
  )
}
