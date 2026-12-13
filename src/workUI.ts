import './work.css'
import { type World, live, type Cost, type Entity } from './model'
import { action, attr, btn, esc, focus, icon, nav } from './ui'
import { contents, total, collectible } from './production'
import { walkingSeconds } from './gates'
import { careers } from './careers'
import { fittings, fittingOptions } from './fittingRules'
import { capacity } from './economy'
import { colors, goods } from './data'
import {
  countParts,
  castingOptions,
  destination,
  districts,
  doctrines,
  forecastCost,
  need,
  offers,
  priceTag,
  readyCrew,
  returnSpeed,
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
  if (a.quiet) return 'Review the Black Tide'
  if (a.cycle) return 'Assembly · ' + eta(a.cycle.start + 2400 - w.tick)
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
  const status = t.warded
    ? 'Protected'
    : w.tick < t.start
      ? 'in ' + time(t.start - w.tick)
      : eta(t.end - w.tick) + ' remaining'
  return `<section class="tide"><details id="tide"><summary>Black Tide · ${labels[t.site]} · ${t.kind} · ${status}</summary>
    <p>${effects[t.kind]} Lasts 60s. No building damage.</p>
    ${t.warded ? '' : order('Ward · 2 Ice + 2 copper', 'ward') + order('Send 2 soldiers · 25s', 'ward', { path: 'expedition' })}
    </details></section>`
}
function relief(w: World, task: Mission | Part) {
  const d = task.crew
    .map((id) => w.entities[id])
    .find((d) => d.dotType === 'worker' && (d.rest !== undefined || (d.energy ?? 6000) < 1200))
  if (!d || ('stage' in task && task.stage === 'return')) return ''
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
  const seconds = oneTrip
    ? walkingSeconds(w, d, source) + walkingSeconds(w, { ...d, x: source.x, y: source.y }, b)
    : undefined
  const etaText = seconds !== undefined ? ' · ~' + Math.ceil(seconds) + 's travel' : ''
  return `<section class="work-card" id="running-${j.site}"><h4>${labels[j.site]} · ${names[j.kind]} ${j.deadline ? eta(j.deadline - w.tick) : ''}</h4>
    ${j.lots ? '<small>' + j.lots + ' lots remaining · 15s each</small>' : ''}
    ${materials(j.cost, b.inv)}${j.duration ? '<progress value="' + j.progress + '" max="' + j.duration + '"></progress>' : ''}
    <small>${esc(d.status)}${etaText}</small>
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
          { site: s, path: 'expedition' },
          !!busy,
        )
  return `<section class="work-card district" style="--hue:${hues[s]}">
    <div class="between"><h4>${open ? icon('Check') : icon('CircleDot')} ${labels[s]}</h4>${focus('Locate', b.id)}</div>
    <small>${open ? def.component + (a.sites[s].cold ? ' · Reheat' : a.synced ? ' · ' + countParts(a, s) + ' installed' : '') : '90s · worker + seated scientist'}</small>
    ${materials(cost, b.inv)}
    ${a.synced && !a.wonAt && !a.scouted && !a.jobs.some((j) => j.kind === 'scout') ? '<small>Expedition · 2 soldiers for 35s. Double return speed here on the next trip and ignore crosswinds.</small>' + order('Scout return route', 'scout', { site: s }, !!busy) : ''}
    ${a.scouted === s && !a.wonAt ? '<small>Route charted · next return at double speed, safe from crosswinds.</small>' : ''}
    ${!open && s === 'crucible' ? '<small>Guardian · 720 health. Strikes every 160 damage.</small>' : ''}
    ${open ? order('Stage materials', 'stage', { site: s }, !!busy || !total(need(b.inv, cost))) : order('Restore', 'found', { site: s, path: 'peace' }, !!busy) + expedition}
  </section>`
}
function contractsPanel(w: World, a: GreatWork) {
  if (a.jobs.some((j) => j.kind === 'contract')) return ''
  return `<h3>External orders · ${a.completed} complete</h3><small>Choose one before offers change in ${eta(a.expires - w.tick)}. Free stock is pledged on acceptance. Take a shorter deadline to earn a star. On a miss, deliveries remain on site.</small>
    <div class="work-grid">${offers(w)
      .map((o, i) => {
        const args = { index: i, ticket: a.offerIndex }
        const service =
          o.service === 'repair'
            ? '45s repair · prevent the next strained press. One charge maximum.'
            : o.service === 'relay'
              ? 'Three lots of the listed materials, each serviced for 15s.'
              : o.service === 'reserve'
                ? 'Keep 6 free iron at home during delivery.'
                : ''
        return `<section class="work-card"><h4>${o.name}</h4>${service ? '<p>' + service + '</p>' : ''}<small>${labels[o.site]} · Receive ${priceTag(o.reward)}</small>${materials(o.cost, destination(w, o.site).inv)}
        ${order('Send · ' + o.seconds + 's', 'contract', args)}${order('Vow · ' + o.seconds * 0.6 + 's', 'contract', { ...args, vow: true })}</section>`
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
  const home = w.entities[w.factions.p.temple]
  const seconds =
    d && d.rest === undefined && (p.stage === 'press' || p.stage === 'return')
      ? (p.stage === 'press' ? (p.duration - p.progress) / (d.career === 'engineer' ? 25 : 20) : 0) +
        walkingSeconds(w, d, home) * (55 / returnSpeed(a, s))
      : undefined
  const remaining =
    p.stage === 'press' ? eta(p.duration - p.progress) : p.stage === 'assembly' ? eta(600 - p.progress) : ''
  return `<section class="work-card"><h4>${districts[s].component}</h4>
    <small>${labels[s]} · ${p.stage} ${remaining}</small>
    ${relief(w, p)}
    ${returnSpeed(a, s) < 55 && p.stage !== 'assembly' && p.stage !== 'installed' ? '<small class="warn">Crosswind · slower return</small>' : ''}
    ${d ? focus(d.name, d.id) + '<small>' + esc(d.status) + '</small>' : ''}
    ${seconds === undefined ? '' : '<small>Estimated arrival · ' + Math.ceil((w.tick - c.start) / 20 + seconds) + 's into cycle</small>'}
    ${p.stage === 'supply' ? materials(p.cost, destination(w, s).inv) : ''}
    ${p.stage === 'assembly' || p.stage === 'press' ? '<progress value="' + p.progress + '" max="' + (p.stage === 'press' ? p.duration : 600) + '"></progress>' : ''}
    ${!c.intervention && a.doctrine && p.stage !== 'installed' ? order(doctrines[a.doctrine][0], 'intervene', { site: s }) : ''}</section>`
}
function cyclePanel(w: World, a: GreatWork) {
  if (a.wonAt || openSites(a) < 3) return ''
  const c = a.cycle
  if (a.synced && !a.doctrine)
    return `<h3>Choose one permanent doctrine</h3><p>Each offers one intervention per cycle. The other two will close for this world.</p><div class="work-grid">${Object.entries(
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
    <p>${a.synced ? 'Install eight parts, at least two of each kind.' : 'Return both test pieces in one cycle to enter Convergence.'} Stage supplies first. Each press needs one free worker. The Temple installs one part every 30s.</p>
    <small>${!c && a.pressPass ? 'Beacon ready · skip the next strained press.' : labels[slow] + ' runs at 55s, others at 40s.'} ${(c?.parts.length ?? castingOptions(a)[0]?.length) === 1 ? 'One remaining press. Return by 90s.' : 'Aim to return by 60s and 90s.'} At 60s one unfinished delivery faces a crosswind. Reheat a late part for 1 Ice.</small>
    ${a.doctrine ? '<small>' + doctrines[a.doctrine][0] + ' · ' + doctrines[a.doctrine][1] + '</small>' : ''}`
  if (c) return intro + '<div class="work-grid">' + c.parts.map((p) => partCard(w, p)).join('') + '</div>'
  return (
    intro +
    `<div class="work-grid">${castingOptions(a)
      .map((pair) => {
        const ready = pair.filter((s) => !total(need(destination(w, s).inv, forecastCost(w, s)))).length
        const busy = a.jobs.some((j) => pair.includes(j.site))
        return (
          '<section class="work-card"><h4>' +
          pair.map((s) => labels[s]).join(' + ') +
          '</h4><small>' +
          ready +
          '/' +
          pair.length +
          ' supplied · 120s</small>' +
          order('Start cycle', 'cycle', { sites: pair }, busy, 'primary') +
          order('Vow · no divine aid', 'cycle', { sites: pair, vow: true }, busy) +
          '</section>'
        )
      })
      .join('')}</div>`
  )
}
export function workPanel(w: World, overlay: boolean) {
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
        : cyclePanel(w, a) +
          (w.factions.p.age === 2
            ? '<h3>Districts</h3><div class="work-grid">' + sites.map((s) => district(w, s)).join('') + '</div>'
            : '<p>Complete three trials and the Rite to establish districts in Awakening.</p>') +
          contractsPanel(w, a)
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
