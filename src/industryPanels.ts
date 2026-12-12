import { type World, type Entity, type Good, live, dist } from './model'
import { buildings, colors, goods, processors, products, schools, numerals as ranks } from './data'
import { science } from './curriculum'
import { buildIssue, upgrades, siteStock, siteCost, siteTime, siteLevel, stored } from './economy'
import { storageCapacity, recipe, inputLimit, outputLimit } from './production'
import { action, btn, esc, focus, go, icon, nav } from './ui'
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

export function construction(w: World, e: Entity, actor: Entity) {
  const cost = siteCost(e),
    time = siteTime(e),
    level = siteLevel(e),
    inv = siteStock(e)
  const qualified = live(w, 'p').some(
    (d) => d.kind === 'dot' && d.dotType === 'worker' && !d.post && d.level >= level,
  )
  return `<div class="inspect-grid"><section><h3>${e.upgrading ? 'Upgrade' : 'Construction'} · Level ${ranks[level - 1]}</h3>
    <strong>${esc(e.status)}</strong>${meter(e.work, time)}
    <small>${Math.floor((100 * e.work) / time)}% built</small></section>
    <section><h3>Materials delivered</h3>
    ${codes
      .filter((g) => cost[g])
      .map((g) => '<p>' + goods[g] + ' · ' + (inv[g] || 0) + ' / ' + cost[g] + '</p>')
      .join('')}</section>
    <section><h3>Supply and build</h3><div class="row">
    ${btn('Help with God', 'assist', { target: e.id }, 'primary')}
    ${actor.kind === 'dot' && actor.dotType === 'worker' && !actor.post ? btn('Send ' + actor.name, 'assist', { actor: actor.id, target: e.id }) : ''}
    ${locate(e)}</div>
    ${
      level === 1
        ? '<small>Workers automatically deliver supplies and build.</small>'
        : `<small>Anyone can haul. God can build alongside a level ${ranks[level - 1]} worker.</small>${qualified ? '' : '<small class="warn">Train a qualified builder at the Worker Training School.</small>'}`
    }
    </section></div>`
}

export function improvements(w: World, e: Entity, confirmKey?: string) {
  if (e.upgrading || e.branch || e.upgraded) return ''
  const options = upgrades(w, e).filter((item) => !confirmKey || item.key === confirmKey)
  if (!options.length) return ''
  return `<h3>Building upgrades</h3><div class="plans">${options
    .map((item) => {
      const permanent = item.key === 'industrial' || item.key === 'military'
      const { key, name, level, blocked } = item
      const rank = (e.improvements?.[key] ?? 0) + 1
      const subject = science[key === 'seats' ? 'schoolSeats' : key]
      if (rank > subject.costs.length)
        return `<div class="card"><h4>${icon('Check')}${esc(name)}</h4><small>Fully upgraded</small></div>`
      const effect = typeof subject.description === 'string' ? subject.description : subject.description(rank)
      const controls = blocked
        ? `<small>${esc(blocked)}</small>${go('Atom', 'View research', 'research')}`
        : permanent && !confirmKey
          ? btn('Choose ' + name, 'panel', { panel: 'specialize', id: e.id, candidate: key })
          : btn(
              permanent ? 'Confirm permanent upgrade' : 'Upgrade',
              'inspectOrder',
              { action: 'upgrade', target: e.id, key, confirm: true },
              'primary',
            )
      return `<div class="card"><h4>${esc(name)}${subject.costs.length > 1 ? ' ' + ranks[rank - 1] : ''}</h4>
      <p>${esc(effect)}</p>
      <strong>${manifest(item.cost)}</strong>
      <small>Builder ${ranks[level - 1]} · ${item.time}s</small>
      ${permanent ? '<p>Keep basic research and build another hall for the other branch.</p>' : ''}
      <div class="row">${confirmKey ? btn('Cancel', 'prev') : ''}${controls}</div></div>`
    })
    .join('')}</div>`
}

function transfer(w: World, e: Entity, actor: Entity) {
  const god = w.entities[w.factions.p.god]
  const plant = processors[e.type]
  return `<div class="row">
    ${btn(plant ? 'Feed with God' : 'Deliver with God', 'unload', { target: e.id }, 'primary', !cargo(god))}
    ${actor.kind === 'dot' && actor.dotType === 'worker' && !actor.post && cargo(actor) ? btn('Deliver with ' + actor.name, 'unload', { target: e.id, actor: actor.id }) : ''}
    ${locate(e)}</div><small>God’s cargo · ${manifest(god.inv)}</small>`
}

export function processor(w: World, e: Entity, actor: Entity) {
  const r = recipe(e)
  const f = w.factions.p
  const fast = (e.hasteUntil ?? 0) > w.tick
  const seconds = fast ? r.seconds / 2 : r.seconds
  const amount = e.inv[r.input] || 0
  const finished = e.inv[r.output] || 0
  const order = e.order
  const status =
    finished >= outputLimit
      ? 'Output full'
      : amount < r.ratio
        ? 'Waiting for ' + goods[r.input].toLowerCase()
        : 'Processing'
  const converters: Good[] = []
  if (e.improvements?.transmute) converters.push('Cu')
  if (f.gift === 'alchemy') {
    for (const g of ['Orange', 'Purple', 'Lime'] as const) if (f.levels[g.toLowerCase()]) converters.push(g)
  }
  const extras = codes.filter((g) => e.inv[g] && g !== r.input && g !== r.output)
  return `<div class="catalog"><div class="inspect-grid"><section>
    <h3>${status}</h3><strong>${manifest({ [r.input]: r.ratio })} → 1 ${goods[r.output].toLowerCase()}</strong>
    ${meter(e.batch || 0, 1)}
    <small>${Math.floor((e.batch || 0) * 100)}% · ${seconds}s per batch${fast ? ' · Forge Haste' : ''}</small>
    ${order ? `<p>${order.count} conversions left. Normal processing paused.</p>${btn('Cancel conversions', 'cancelTransmute', { target: e.id })}` : ''}
    </section><section><h3>Plant inventory</h3>
    <p>${goods[r.input]} · ${amount}/${inputLimit} in</p>
    <p>${goods[r.output]} · ${finished}/${outputLimit} out</p>
    ${extras.map((g) => `<small>${goods[g]} · ${e.inv[g]}</small>`).join('')}
    ${e.type === 'ironPlant' && !f.lastSpawn ? '<small>Two iron ingots and eight mana create the first worker.</small>' : ''}
    </section><section><h3>Deliver materials</h3>${transfer(w, e, actor)}
    ${e.type === 'ironPlant' && !order && converters.length ? `<div class="row">${converters.map((g) => btn('Make ' + goods[g], 'panel', { panel: 'batch', id: e.id, candidate: g })).join('')}</div>` : ''}
    </section></div>${improvements(w, e)}</div>`
}

export function batch(e: Entity, good: Good) {
  const { input, ratio } = recipe({ ...e, order: { good, count: 1 } })
  return `<h3>${goods[good]}</h3><strong>${ratio} ${goods[input].toLowerCase()}s → 1 ${goods[good].toLowerCase()}</strong>
    <p>This resets the current batch and pauses ordinary production at ${esc(e.name)} until these conversions finish or you cancel them. Unused materials stay at the plant.</p>
    <label>Outputs to make (1–99)<input id="quantity" type="number" min="1" max="99" step="1" value="1"></label>
    <div class="row">${btn('Cancel', 'prev')}${btn('Queue conversions', 'orderBatch', { target: e.id, good }, 'primary')}</div>`
}

export function storehouse(w: World, e: Entity, actor: Entity) {
  const limit = storageCapacity(e)
  const pending = e.pending
  const locked = e.dedicated
  return `<div class="inspect-grid"><section>
    <h3>${locked ? goods[locked] : pending ? 'Transferring' : 'Any resource'} · ${cargo(e)}/${limit}</h3>
    ${meter(cargo(e), limit)}
    <p>${manifest(e.inv)}</p></section>
    <section><h3>Designation</h3>${
      pending
        ? `<p>Moving ${cargo(e) - (e.inv[pending] || 0)} other items before dedicating to ${goods[pending].toLowerCase()}.</p><small>Workers need space in another storehouse or the temple.</small>`
        : locked
          ? '<p>Permanent dedication · +50% capacity</p>'
          : `<p>Restrict this storehouse to one resource for 80 more spaces.</p>${nav('Dedicate storehouse', 'dedication', e.id)}`
    }</section>
    <section><h3>Deliver materials</h3>${transfer(w, e, actor)}</section></div>`
}

export function dedication(e: Entity, good?: Good) {
  if (!good)
    return `<h3>Choose one resource</h3>
    <p>Ore and ingots each require their own dedicated storehouse.</p>
    <div class="grid">${codes
      .filter((g) => g !== 'N')
      .map((g) => action(symbols[g], goods[g], 'panel', { panel: 'dedication', id: e.id, candidate: g }))
      .join('')}</div>`
  const other = cargo(e) - (e.inv[good] || 0)
  return `<h3>${esc(e.name)} · ${goods[good]}</h3>
    <p>This permanently dedicates the storehouse to ${goods[good].toLowerCase()} and raises capacity from 160 to 240.</p>
    ${other ? `<p>Workers will move ${other} incompatible items first. Leave space in another storehouse or the temple.</p>` : ''}
    <div class="row">${nav('Choose another', 'dedication', e.id)}${btn('Confirm permanent dedication', 'inspectOrder', { action: 'dedicate', target: e.id, good, confirm: true }, 'primary')}</div>`
}

export function buildList(w: World) {
  const categories: [string, string[]][] = [
    ['Settlement', ['ironPlant', 'house', 'hall', 'storehouse']],
    ['Education', Object.keys(schools)],
    ['Materials', Object.keys(processors).filter((t) => t !== 'ironPlant')],
    ['Expeditions', ['station']],
  ]
  function plan(type: string) {
    const b = buildings[type],
      raw = processors[type],
      blocked = buildIssue(w, type)
    const faith = type === 'faithSchool',
      f = w.factions.p
    const issue =
      blocked && b.tech && science[b.tech]
        ? 'Research ' + science[b.tech].name + ' first'
        : faith && !f.levels.revelation
          ? 'Ponder Revelation first'
          : blocked
    const text = raw
      ? `Process 4 ${goods[raw].toLowerCase()} into 1 ${goods[products[raw]!].toLowerCase()} every 8 seconds.`
      : description[type]
    const next = !blocked
      ? btn('Place ' + b.name, 'aim', { type }, 'primary')
      : faith && f.levels.revelation
        ? btn('Consecrate site', 'aim', { type: 'spell', spell: 'revelation' })
        : faith
          ? go('Sparkles', 'View faith tree', 'ponder')
          : go('Atom', 'View research', 'research')
    return `<div class="card"><h4>${icon(buildingGlyph(type))}${b.name}</h4>
      <p>${text}</p>
      <strong>${manifest(b.cost)}</strong><small>Builder ${ranks[b.level - 1]} · ${b.time}s with one worker</small>
      ${issue ? `<small>${esc(issue)}</small>` : ''}
      ${faith ? '<small>Cast Revelation while two dots pray, then place within 50 units of the blessed site.</small>' : ''}
      <div class="row">${next}</div></div>`
  }
  return `<p>Place a blueprint near the temple. Workers haul supplies and qualified builders construct it.</p>
    <section class="catalog">${categories.map(([name, types]) => `<h3>${name}</h3><div class="plans">${types.map(plan).join('')}</div>`).join('')}</section>`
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
      output = stored(w, g) - n
    return `<div class="between"><h4 style="color:${colors[g]}">${icon(symbols[g])}${goods[g]}</h4>
      <span class="amount">${n}</span></div>
      <small>${god.inv[g] || 0} in God’s cargo${output ? ' · ' + output + ' ready at plants' : ''}</small>`
  }
  return (
    `<section><h3>Stored resources</h3>
    <div class="row">${stores.map((e) => nav(e.name + ' · ' + cargo(e) + '/' + storageCapacity(e), 'inspect', e.id)).join('')}
      ${go('Hammer', 'Build storage', 'build')}</div></section>` +
    codes
      .filter((g) => products[g] || g === 'N')
      .map((code) => {
        const sources = all
          .filter((e) => e.kind === 'resource' && e.type === code && e.seen)
          .sort((a, b) => dist(a, home) - dist(b, home))
        const plants = all.filter(
          (e) => e.owner === 'p' && e.kind === 'building' && processors[e.type] === code,
        )
        return `<div class="card stock-pair">
        ${code === 'N' ? '<h4>Black nanite</h4><p>Cannot be mined</p>' : line(code) + line(products[code]!)}
        ${plants.length ? `<div class="row">${plants.map(details).join('')}</div>` : ''}
        <details><summary>Deposits · ${sources.filter((e) => e.surveyed).length}/${sources.length} surveyed</summary>
          ${sources.map((e) => `<div class="between">${nav((e.surveyed ? 'Surveyed' : 'Unsurveyed') + ' · ' + Math.round(dist(e, home)) + ' away', 'inspect', e.id)}${focus('Locate', e.id)}</div>`).join('')}
        </details></div>`
      })
      .join('')
  )
}
