import { confirmed } from './orderReview'
import { bill, billDetails } from './forecast'
import { chainReport, resourceHistory, timeline } from './economyUI'
import { dockPreview, hubPreview } from './networkPreview'
import { nextPanel, priorityPreview } from './nextUI'
import { supplied } from './frontier'
import { restCoverage } from './energy'
import { outboundLimit } from './network'
import { prospect } from './regions'
import { shipmentClaims } from './logistics'
import { type World, type Entity, type Good, type Raw, live, dist } from './model'
import { buildings, carries, colors, goods, processors, products, numerals as ranks } from './data'
import { improvementTech, needs, upgradeName, upgradeQuote } from './construction'
import { science } from './curriculum'
import { availableWorker, canMine, buildIssue, schoolCapacity, type PlannedSite, constructionCrew, upgrades, siteStock, siteCost, siteTime, siteLevel, stored } from './economy'
import { storageCapacity, recipe, smeltingRate, productionStatus, productionMessage, inputLimit, outputLimit, substituteIron } from './production'
import { materialUses, productionControls } from './productionControls'
import './buildMenu.css'
import { action, attr, btn, esc, focus, go, icon, nav } from './ui'
import {
  symbols,
  codes,
  cargo,
  locate,
  meter,
  manifest,
  buildingGlyph,
  description,
  details,
} from './inspectorParts'

const hasBuilder = (w: World, level: number) =>
  live(w, 'p').some((d) => d.kind === 'dot' && d.dotType === 'worker' && d.level >= level)

// Explain the first obstacle in the current production chain. Read-only:
// opening an inspector must never assign work or reserve stock.
function supplyHint(w: World, good: Good) {
  const own = live(w, 'p')
  if (stored(w, good)) return 'Waiting for a carrier'
  if (own.some((b) => b.keep?.[good] && b.inv[good])) return 'Protected by Keep'
  const producing = own.find((b) => b.built && processors[b.type] && recipe(b).output === good)
  if (producing) {
    const { input, ratio } = recipe(producing)
    if ((producing.inv[input] ?? 0) >= ratio) return 'Processing'
    good = input
  }
  if (products[good] && !live(w).some((e) => e.type === good && !canMine(w, e) && e.stock > 0) && !stored(w, good))
    return 'Waiting for an accessible surveyed deposit of ' + goods[good].toLowerCase()
  return 'Waiting for ' + goods[good].toLowerCase()
}

export function construction(w: World, e: Entity, actor: Entity) {
  const cost = siteCost(e),
    time = siteTime(e),
    level = siteLevel(e),
    inv = siteStock(e)
  const qualified = hasBuilder(w, level)
  const { count, divine, rate, eta } = constructionCrew(w, e)
  const crew = [count && count + (count === 1 ? ' worker' : ' workers'), divine && 'God'].filter(Boolean).join(' + ')
  const claims = shipmentClaims(w, live(w, 'p'))
  const materials = bill(w,e,cost,claims)
  const missing = codes.filter((g) => cost[g] && needs(e, g)).map((g) => {
    const n = needs(e, g)
    const incoming = Math.min(n, materials.find(l=>l.g===g)?.incoming??0)
    return n + ' more ' + goods[g] + (n > 1 && ['Fe', 'Cu', 'Orange', 'Purple', 'Lime'].includes(g) ? 's' : '') +
      (incoming ? ' (' + incoming + ' incoming)' : ' (' + supplyHint(w, g) + ')')
  })
  const waiting = missing.length ? ['Deliver ' + missing.join(', ') + '.'] : []
  if (level > 1 && !qualified) waiting.push('A Level ' + ranks[level - 1] + ' builder is required.')
  else if (level > 1 && !waiting.length && !count) waiting.push('Waiting for a Level ' + ranks[level - 1] + ' builder on site.')
  const warning = waiting.length
    ? `<div class="upgrade-warning" role="status"><strong>${e.upgrade ? 'Upgrade' : 'Construction'} waiting</strong> ${waiting.join(' ')}</div>`
    : ''
  return `${warning}<div class="inspect-grid"><section><h3>${e.upgrade ? upgradeName(e, e.upgrade) : 'Construction'} · Builder ${ranks[level - 1]}</h3>
    ${!e.built && e.type === 'ironPlant' && e.improvements ? '<small>Includes Processing speed I and Extraction efficiency I</small>' : ''}
    <strong>${esc(e.status)}</strong>${meter(e.work, time)}
    <small>${Math.floor((100 * e.work) / time)}% built · ${eta === null ? time + 's base time' : '~' + eta + 's left'}</small>
    ${crew ? `<small>${crew} · ${Number(rate.toFixed(2))}× build speed</small>` : '<small>No active builders</small>'}</section>
    <section><h3>Materials delivered</h3>
    ${codes
      .filter((g) => cost[g])
      .map((g) => '<p>' + goods[g] + ' · ' + (inv[g] || 0) + ' / ' + cost[g] + '</p>')
      .join('')}</section>
    <section><details id="project-bill"><summary>Trace deliveries</summary>${billDetails(materials)}</details><h3>Supply and build</h3><div class="row">
    ${btn('Help with God', 'assist', { target: e.id }, 'primary')}
    ${availableWorker(actor) ? btn('Send ' + actor.name, 'assist', { actor: actor.id, target: e.id }) : ''}
    ${locate(e)}</div>
    ${
      level === 1
        ? '<small>Workers automatically deliver supplies and build.</small>'
        : `<small>Anyone can haul. God can build alongside a level ${ranks[level - 1]} worker.</small>${qualified ? '' : '<small class="warn">Train a qualified builder at the Worker Training School.</small>'}`
    }
    </section>${missing.length ? nextPanel(w,e) : ''}</div>`
}

function researchLink(type: string, key?: string) {
  const candidate = type === 'militarySchool' ? 'militarySchool'
    : type === 'station' ? key === 'outpost' ? 'outpost' : 'station'
    : type === 'storehouse' ? 'storage'
    : type === 'university' ? 'university' : type === 'workerSchool' ? 'education' : undefined
  return action('Atom', 'View research', 'panel', { panel: 'research', candidate })
}

function upgradeQueue(w: World, e: Entity) {
  if (!e.upgrade) return ''
  const queue = e.upgradeQueue ?? []
  const entries = queue.map(({ key, tier }, i) => {
    const edit = (label: string, move: number, disabled: boolean) =>
      btn(label, 'editUpgradeQueue', { target: e.id, key, tier, move }, '', disabled)
    const needed = queue.slice(i + 1).some((item) => item.key === key)
    const { cost, level, time } = upgradeQuote(e, key, tier)
    return `<li><strong>${upgradeName(e, key, tier)}</strong>
      <small>${manifest(cost)} · Builder ${ranks[level - 1]} · ${time}s</small>
      ${hasBuilder(w, level) ? '' : '<small class="warn">Train a Level ' + ranks[level - 1] + ' builder.</small>'}
      <div class="row">
      ${edit('Up', -1, !i || queue[i - 1].key === key)}
      ${edit('Down', 1, !queue[i + 1] || queue[i + 1].key === key)}
      ${edit('Remove', 0, needed)}</div>${needed ? '<small>Remove the higher tier first.</small>' : ''}</li>`
  })
  return `<div class="between"><strong>Active · ${upgradeName(e, e.upgrade)}</strong>
    <strong>Queue · ${queue.length}/3</strong></div>
    ${entries.length ? '<ol class="upgrade-queue">' + entries.join('') + '</ol>' : ''}
    <small>Materials are delivered when each upgrade starts.</small>`
}

export function improvements(w: World, e: Entity, confirmKey?: string) {
  const options = upgrades(w, e).filter((item) => !confirmKey || item.key === confirmKey)
  if (!options.length) return upgradeQueue(w, e)
  return `<h3>Building upgrades</h3>${upgradeQueue(w, e)}<div class="plans">${options
    .map((item) => {
      const permanent = item.key === 'industrial' || item.key === 'military'
      const { key, name, level, tier, blocked } = item
      const subject = science[improvementTech(e, key)]
      if (blocked === 'Fully upgraded')
        return `<div class="card"><h4>${icon('Check')}${esc(name)}</h4><small>Fully upgraded</small></div>`
      const effect = key === 'storage' && (e.fit || e.dedicated)
        ? 'Increase this Storehouse to ' + storageCapacity({ ...e, improvements: { storage: tier } }) + ' items. Add one outbound line.'
        : typeof subject.description === 'string' ? subject.description : subject.description(tier)
      const controls = blocked
        ? `<small>${esc(blocked)}</small>${blocked.startsWith('Research ') ? researchLink(e.type, key) : ''}`
        : e.upgrading
          ? btn('Queue ' + name, 'queueUpgrade', { target: e.id, key, tier }, 'primary')
          : permanent && !confirmKey
            ? btn('Choose ' + name, 'panel', { panel: 'specialize', id: e.id, candidate: key })
            : btn(
                permanent ? 'Confirm permanent upgrade' : key === 'outpost' ? 'Install Faith wing' : 'Upgrade',
                'inspectOrder',
                confirmed(w,'upgrade',{target:e.id,key,tier}),
                'primary',
              )
      return `<div class="card"><h4>${esc(name)}</h4>
      <p>${esc(effect)}</p>
      ${key === 'storage' ? hubPreview(w, e, tier) : ''}
      <strong>${manifest(item.cost)}</strong>
      <small>Builder ${ranks[level - 1]} · ${item.time}s</small>
      ${permanent ? '<p>Keep basic research. Build another hall to choose another branch.</p>' : ''}
      <div class="row">${confirmKey ? btn('Cancel', 'prev') : ''}${controls}</div></div>`
    })
    .join('')}</div>`
}

function transfer(w: World, e: Entity, actor: Entity) {
  const god = w.entities[w.factions.p.god]
  const plant = processors[e.type]
  return `<div class="row">
    ${btn(plant ? 'Feed with God' : 'Deliver with God', 'unload', { target: e.id }, 'primary', !cargo(god))}
    ${availableWorker(actor) && cargo(actor) ? btn('Deliver with ' + actor.name, 'unload', { target: e.id, actor: actor.id }) : ''}
    ${locate(e)}</div><small>God’s cargo · ${manifest(god.inv)}</small>`
}

// Throughput is a feed requirement, not a periodic toll. Account for the
// alternating hot/cold batches when forecasting sustained Orange recovery.
export function feedPlan(w: World, type: string, plant?: Entity) {
  const input = processors[type]
  if (!input) return ''
  const level = w.factions.p.levels.logistics ?? 0
  const r = plant && recipe(plant)
  const time = r?.seconds ?? 8
  const rate = plant ? smeltingRate(w, plant) : Number(type === 'ironPlant' || type === 'copperPlant') *
    Number(!!w.factions.p.levels.mastery) * .25 + 1
  const recovery = plant?.productionMode === 'recovery'
  const cold = recovery && recipe({ ...plant, heat: undefined, lockedBatch: undefined })
  const perMinute = (cold ? (2 * cold.ratio + 1) / (1.75 * cold.seconds) : (r?.ratio ?? 4) / time) * rate * 60
  const loads = Math.ceil(perMinute / carries[level])
  return '<small>At full speed · ' + Number(perMinute.toFixed(1)) + ' ' + goods[r?.input ?? input].toLowerCase() +
    '/min · ' + loads + ' standard carrier loads/min, rounded up. Idle plants use none.</small>'
}

export function processor(w: World, e: Entity, actor: Entity) {
  const r = recipe(e)
  const f = w.factions.p
  const fast = (e.hasteUntil ?? 0) > w.tick
  const { reason, slowed } = productionStatus(w, e, r)
  const rate = smeltingRate(w, e)
  const seconds = r.seconds * (slowed ? 2 : 1) / (fast ? 2 : 1) / rate
  const incoming = shipmentClaims(w, live(w, 'p')).incoming(e, r.input)
  const amount = e.inv[r.input] || 0
  const finished = e.inv[r.output] || 0
  const order = e.order
  const status = productionMessage(reason, r)
  const converters: Good[] = []
  if (e.improvements?.transmute) converters.push('Cu')
  if (f.gift === 'alchemy' || e.fit === 'catalytic') {
    for (const g of ['Orange', 'Purple', 'Lime'] as const) if (f.levels[g.toLowerCase()]) converters.push(g)
  }
  const extras = codes.filter((g) => e.inv[g] && g !== r.input && g !== r.output)
  return `<div class="catalog"><div class="inspect-grid"><section>
    <h3>${status}</h3><strong>${manifest({ [r.input]: r.ratio })} → ${r.quantity} ${goods[r.output].toLowerCase()}</strong>
    ${e.lockedBatch?.mode === 'recovery' ? '<small>Heat used · one extra shard paid</small>' : ''}
    ${reason === 'input' && !incoming ? '<small>' + supplyHint(w, r.input) + '</small>' : ''}
    ${meter(e.batch || 0, 1)}
    <small>${Math.floor((e.batch || 0) * 100)}% · ${seconds}s per batch${rate > 1 ? ' · Mastery +25%' : ''}${fast ? ' · Forge Haste' : ''}${slowed ? ' · Black Tide' : ''}</small>
    ${order ? `<p>${order.count} conversions left. Normal processing paused.</p>${btn('Cancel conversions', 'cancelTransmute', { target: e.id })}` : ''}
    ${feedPlan(w,e.type,e)}${chainReport(w,e)}
    </section><section><h3>Plant inventory</h3>
    <p>${goods[r.input]} · ${amount}/${inputLimit} in${incoming ? ' · ' + incoming + ' incoming' : ''}</p>
    <p>${goods[r.output]} · ${finished}/${outputLimit} out</p>
    ${finished + r.quantity > outputLimit ? dockPreview(w, e, outputLimit) : ''}
    ${extras.map((g) => `<small>${goods[g]} · ${e.inv[g]}</small>`).join('')}
    ${e.type === 'ironPlant' && !f.lastSpawn ? '<small>Two iron ingots and eight mana create the first worker.</small>' : ''}
    </section><section><h3>Deliver materials</h3>${transfer(w, e, actor)}
    ${e.type === 'ironPlant' && !order && converters.length ? `<div class="row">${converters.map((g) => btn('Make ' + goods[g], 'panel', { panel: 'batch', id: e.id, candidate: g })).join('')}</div>` : ''}
    </section></div>${productionControls(w, e)}${improvements(w, e)}</div>`
}

export function batch(w: World, e: Entity, good: Good) {
  const catalytic = good !== 'Cu' && w.factions.p.gift !== 'alchemy'
  const { input, ratio } = recipe({ ...e, order: { good, count: 1, ...(catalytic ? { catalytic: true } : {}) } })
  const alchemist = w.factions.p.gift === 'alchemy' && good !== 'Cu'
  const busy = alchemist && live(w, 'p').some((b) => b.order?.substitute)
  const substitute = alchemist ? `<p>Master Alchemist · Spend ${substituteIron} iron ingots instead of 2 copper per crystal.
    This costs 2 more iron than making the copper at the base exchange rate. One substitution order at a time.</p>
    ${busy ? '<small>Finish or cancel the active substitution first.</small>' :
      btn('Use iron instead', 'orderBatch', { target: e.id, good, substitute: true })}` : ''
  return `<h3>${goods[good]}</h3><strong>${ratio} ${goods[input].toLowerCase()}s → 1 ${goods[good].toLowerCase()}</strong>
    <p>This resets the current batch and pauses ordinary production at ${esc(e.name)} until these conversions finish or you cancel them. Unused materials stay at the plant.</p>
    <label>Outputs to make (1–99)<input id="quantity" type="number" min="1" max="99" step="1" value="1"></label>
    <div class="row">${btn('Cancel', 'prev')}${btn('Queue conversions', 'orderBatch', { target: e.id, good }, 'primary')}</div>${substitute}`
}

export function storehouse(w: World, e: Entity, actor: Entity) {
  const limit = storageCapacity(e)
  const pending = e.pending
  const locked = e.dedicated
  return `<div class="inspect-grid"><section>
    <h3>${locked ? goods[locked] : pending ? 'Transferring' : 'Any resource'} · ${cargo(e)}/${limit}</h3>
    ${meter(cargo(e), limit)}
    <p>${manifest(e.inv)}</p>
    ${cargo(e) >= limit ? dockPreview(w, e, limit) : ''}
    <small>Outbound lines · ${outboundLimit(w, e)} at once</small>
    ${e.fit === 'waystation' && supplied(w, e) ? '<small>Rest service · ' + (restCoverage(w).loads.get(e.id) ?? 0) + '/12</small>' : ''}</section>
    <section><h3>${e.frontier ? 'Frontier supply' : 'Designation'}</h3>${
      e.frontier ? (supplied(w, e) ? '<small class="good">Active · ' + Math.ceil((e.frontier.until! - w.tick) / 20) + 's left</small>'
        : '<small class="warn">Service suspended · deliver iron</small>') +
        '<p>Uses 1 free iron every 120s. Local stock only. Set up supply lines to move goods.</p>' +
        '<small>Next payment · ' + (supplied(w,e) ? 'tick ' + e.frontier.until : 'due now') +
        ' · interruption suspends ' + (e.fit === 'waystation' ? 'rest service' : 'the additional departure') + '</small>' +
        nav('Manage iron deliveries', 'network') :
      e.fit === 'waystation' || e.upgrade === 'waystation' ? '<p>Waystations keep mixed supplies.</p>' : pending
        ? `<p>Moving ${cargo(e) - (e.inv[pending] || 0)} other items before dedicating to ${goods[pending].toLowerCase()}.</p><small>Workers need space in another storehouse or the temple.</small>`
        : locked
          ? '<p>Permanent dedication · +50% capacity</p>'
          : `<p>Restrict this storehouse to one resource for ${limit / 2} more spaces.</p>${nav('Dedicate storehouse', 'dedication', e.id)}`
    }</section>
    <section><h3>Deliver materials</h3>${transfer(w, e, actor)}</section></div>${improvements(w, e)}`
}

export function dedication(e: Entity, good?: Good,w?:World) {
  if (!good)
    return `<h3>Choose one resource</h3>
    <p>Ore and ingots each require their own dedicated storehouse.</p>
    <div class="grid">${codes
      .filter((g) => g !== 'N')
      .map((g) => action(symbols[g], goods[g], 'panel', { panel: 'dedication', id: e.id, candidate: g }))
      .join('')}</div>`
  const other = cargo(e) - (e.inv[good] || 0)
  const blockers=codes.filter(g=>g!==good && (e.keep?.[g] || e.minSpace?.[g])).map(g=>
    goods[g]+' · Keep '+(e.keep?.[g]??0)+' · reserved space '+(e.minSpace?.[g]??0))
  const conflicts=w?.factions.p.network?.routes.filter(r=>r.good!==good && [r.source,r.target,r.overflow].includes(e.id))??[]
  const order=w?confirmed(w,'dedicate',{target:e.id,good}):{}
  return `<h3>${esc(e.name)} · ${goods[good]}</h3>
    <p>This permanently dedicates the storehouse to ${goods[good].toLowerCase()} and raises capacity from ${storageCapacity(e)} to ${storageCapacity({ ...e, dedicated: good })}.</p>
    ${other ? `<p>Workers will move ${other} incompatible items first. Leave space in another storehouse or the temple.</p>` : ''}
    ${blockers.length?'<p role="alert">Release these limits first · '+esc(blockers.join(' / '))+'</p>':''}
    ${conflicts.length?'<p>Incompatible lines · '+esc(conflicts.map(r=>r.id+' '+goods[r.good]).join(' / '))+'. Redirect them to maintain service.</p>':''}
    ${blockers.length||conflicts.length?nav('Review network','network'):''}
    <div class="row">${nav('Choose another', 'dedication', e.id)}${btn('Confirm permanent dedication', 'inspectOrder', order, 'primary', !!blockers.length||!w)}</div>`
}

// Unlock order and minimum builder rank are independent. Each column lists
// its buildings in the order they should be visited with the arrow keys.
const stages = ['Starting', 'First discoveries', 'Awakening', 'Advanced industry']
const columns = [
  { role: 'Settlement', tiers: [['house', 'storehouse']] },
  { role: 'Processing', tiers: [['ironPlant'], ['copperPlant'], ['icePlant'], ['orangePlant', 'purplePlant', 'limePlant']] },
  { role: 'Science', tiers: [['hall']] },
  { role: 'Training', tiers: [[], ['workerSchool', 'university', 'faithSchool']] },
  { role: 'Military', tiers: [[], [], ['station', 'militarySchool']] },
]

export function adjacentBlueprint(type: string, key: string) {
  const col = columns.findIndex(({ tiers }) => tiers.flat().includes(type))
  if (col < 0) return 'house'
  const { tiers } = columns[col]
  if (key === 'arrowup' || key === 'arrowdown') {
    const list = tiers.flat()
    return list[list.indexOf(type) + (key === 'arrowup' ? -1 : 1)] ?? type
  }
  const neighbor = columns[col + (key === 'arrowleft' ? -1 : 1)]
  if (!neighbor) return type
  const row = tiers.findIndex((group) => group.includes(type))
  return neighbor.tiers[row]?.[0] ?? neighbor.tiers.flat()[0]
}

export function buildList(w: World, selected = 'house', planned: PlannedSite[] = []) {
  function tile(type: string) {
    const b = buildings[type]
    const blocked = buildIssue(w, type, planned)
    const raw = processors[type]
    const active = selected === type
    const cost = codes
      .filter((g) => b.cost[g])
      .map((g) => b.cost[g] + ' ' + (raw ? goods[g].toLowerCase() : g))
      .join(' · ')
    return `<button ${attr('blueprint', { type })} class="blueprint${blocked ? ' locked' : ''}"
        aria-label="${b.name}" aria-pressed="${active}" tabindex="${active ? 0 : -1}"
        aria-description="${esc([blocked, manifest(b.cost), 'Builder ' + ranks[b.level - 1], b.time + ' seconds'].filter(Boolean).join(' · '))}"
        title="${esc(blocked || manifest(b.cost))}">
      <span style="color:${raw ? colors[raw] : 'var(--tone)'}">${icon(raw ? symbols[raw] : buildingGlyph(type), 17)}
        ${blocked ? icon('LockKeyhole', 13) : ''}</span>
      <span>${b.name}
        <small>Builder ${ranks[b.level - 1]} · ${b.time}s · <span>${cost}</span></small></span></button>`
  }
  const b = buildings[selected]
  const raw = processors[selected]
  const faith = selected === 'faithSchool'
  const issue = buildIssue(w, selected, planned)
  const cap = schoolCapacity(w, selected, planned)
  const text = raw
    ? `Process 4 ${goods[raw].toLowerCase()} into 1 ${goods[products[raw]!].toLowerCase()} every 8 seconds.`
    : description[selected]
  const controls = !issue
    ? btn('Place Once', 'aim', { type: selected }, 'primary') +
      (faith ? '' : btn('Place Multiple', 'aim', { type: selected, multiple: true }))
    : !faith
      ? cap && issue === cap.text
        ? planned.some((site) => site.type === selected) ? go('Clock', 'View plans', 'time') : ''
        : researchLink(selected)
      : !w.factions.p.levels.revelation
        ? go('Sparkles', 'View faith tree', 'ponder')
        : planned.some((site) => site.type === selected)
          ? go('Clock', 'View plans', 'time')
          : btn('Consecrate site', 'aim', { type: 'spell', spell: 'revelation' })
  return `<section class="build-menu">
    <nav class="build-jump" aria-label="Jump to role">
      ${columns.map(({ role, tiers }) => {
        const types = tiers.flat()
        return `<button ${attr('blueprint', { type: types[0] })} aria-label="${role}" title="${role}" aria-pressed="${types.includes(selected)}">
          ${icon(buildingGlyph(types[0]))}</button>`
      }).join('')}
    </nav>
    <div class="build-scroll">
      <table aria-label="Buildings by role and unlock stage">
        <thead><tr><th scope="col">Unlock</th>${columns.map(({ role }) => `<th scope="col">${role}</th>`).join('')}</tr></thead>
        <tbody>${stages.map((stage, row) => `<tr><th scope="row">${stage}</th>
          ${columns.map(({ tiers }) => `<td>${tiers[row]?.map(tile).join('') || ''}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
    </div>
    <section class="blueprint-detail" aria-live="polite">
      <div><h4>${icon(buildingGlyph(selected))}${b.name}</h4>
        <strong>${manifest(b.cost)}</strong><small>Builder ${ranks[b.level - 1]} · ${b.time}s with one worker</small></div>
      <div><p>${text}</p>
        ${!issue ? priorityPreview(w, selected, b.cost.Fe) : ''}${feedPlan(w, selected)}
        ${cap && issue !== cap.text ? `<small>${cap.text}</small>` : ''}
        ${faith ? '<small>Each school needs a site consecrated with Revelation while two dots pray.</small>' : ''}
        ${issue ? `<small class="blueprint-issue">${esc(issue)}</small>` : ''}</div>
      <div class="row">${controls}
      ${!issue && b.cost.Fe ? '<div class="row">' +
        btn('Birth first', 'aim', { type: selected, first: 'birth' }) +
        btn('Project first', 'aim', { type: selected, first: 'project' }) + '</div>' : ''}</div>
    </section>
  </section>`
}

export function stock(w: World) {
  const f = w.factions.p,
    home = w.entities[f.temple],
    god = w.entities[f.god],
    all = live(w)
  const stores = all.filter(
    (e) =>
      e.owner === 'p' && e.kind === 'building' && e.built && (e.type === 'storehouse' || e.type === 'temple'),
  )
  function line(g: Good) {
    const n = stored(w, g, true),
      output = stored(w, g) - n,
      protectedStock = stores.reduce((sum, b) => sum + Math.min(b.keep?.[g] ?? 0, b.inv[g] ?? 0), 0)
    return `<div class="between"><h4 style="color:${colors[g]}">${icon(symbols[g])}${goods[g]}</h4>
      <span class="amount">${n}${protectedStock ? ' free · ' + protectedStock + ' protected' : ''}</span></div>
      <small>${god.inv[g] || 0} in God’s cargo${output ? ' · ' + output + ' ready at plants' : ''}</small>${resourceHistory(w,g)}`
  }
  return (
    `<section><h3>Stored resources</h3>
    <div class="row">${stores.map((e) => nav(e.name + ' · ' + cargo(e) + '/' + storageCapacity(e), 'inspect', e.id)).join('')}
      ${action('Hammer', 'Build storage', 'panel', { panel: 'build', blueprint: 'storehouse' })}
      ${go('Layers', 'Supply network', 'network')}</div>${timeline(w)}</section>` +
    codes
      .filter((g) => products[g] || g === 'N')
      .map((code) => {
        const sources = all
          .filter((e) => e.kind === 'resource' && e.type === code && e.seen)
          .sort((a, b) => dist(a, home) - dist(b, home))
        const lead = !sources.length && prospect(w, code as Raw)
        const plants = all.filter(
          (e) => e.owner === 'p' && e.kind === 'building' && processors[e.type] === code,
        )
        return `<div class="card stock-pair">
        ${code === 'N' ? '<h4>Black nanite</h4><p>Cannot be mined</p>' : line(code) + line(products[code]!) + materialUses(w, code) + materialUses(w, products[code]!)}
        ${plants.length ? `<div class="row">${plants.map(details).join('')}</div>` : ''}
        ${lead ? btn('Explore for ' + goods[code] + ' with God', 'move',
          { actor: god.id, x: Math.round(lead.x / 2), y: Math.round(lead.y / 2) }) : ''}
        <details><summary>Deposits · ${sources.filter((e) => e.surveyed).length}/${sources.length} surveyed</summary>
          ${sources.map((e) => `<div class="between">${nav((e.surveyed ? 'Surveyed' : 'Unsurveyed') + ' · ' + Math.round(dist(e, home)) + ' away', 'inspect', e.id)}${focus('Locate', e.id)}</div>`).join('')}
        </details></div>`
      })
      .join('')
  )
}
