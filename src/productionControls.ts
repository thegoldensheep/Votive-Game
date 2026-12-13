import { destination, districts, forecastCost, grandCost, sites } from './campaign'
import { masteryPreview } from './batchForecast'
import { goods, processors, products } from './data'
import { live, type Cost, type Entity, type Good, type World } from './model'
import { nextRecipe, specialMode, targetCapacity, targetProgress } from './production'
import { crystalBudget } from './projectQueue'
import { offers } from './trade'
import { btn, esc, focus, nav } from './ui'

export function materialUses(w: World, good: Good) {
  const work = w.factions.p.work
  if (!work) return ''
  const lines: string[] = []
  const product = products[good]
  if (product) lines.push('Process into ' + goods[product] + '.')
  const budget = !product && crystalBudget(w).get(good)
  if (budget) lines.push(nav('Research · ' + budget.held + '/' + budget.required + ' reserved', 'research'))
  if (work.blueprint && !product) {
    for (const c of offers(w)) {
      if (!c.cost[good] || c.deadline <= w.tick) continue
      lines.push(nav(c.name + ' · ' + c.cost[good]! * (c.service === 'relay' ? 3 : 1), 'work'))
    }
  }
  for (const s of sites) {
    const normal = (districts[s].recipe as Cost)[good] ?? 0
    if (!normal) continue
    const extra = (grandCost(s)[good] ?? 0) - normal
    const target = destination(w, s)
    const label = districts[s].component + ' · ' + normal + (extra ? ' (+' + extra + ' Grand)' : '')
    lines.push(
      nav(label, 'work') +
        (work.sites[s].open ? focus(districts[s].name + ' · ' + (target.inv[good] ?? 0) + ' there', target.id) : ''),
    )
  }
  return !lines.length
    ? ''
    : '<details><summary>Uses for ' + goods[good] + '</summary><div class="row">' + lines.join('') + '</div></details>'
}

function modes(w: World, b: Entity) {
  const option = specialMode(b)
  if (!option) return b.type === 'purplePlant' ? '<small>Conserve is unavailable at two ore per batch.</small>' : ''
  const labels = { recovery: 'Recover heat', conserve: 'Conserve ore', pair: 'Paired batch' }
  const effect = {
    recovery:
      'Normal batches store one local heat charge. A hot batch spends it and one extra shard to finish 25% sooner.',
    conserve: 'Spend one fewer shard per crystal, down to two. Each batch takes 50% longer.',
    pair: 'Produce two crystals in 1.75 batch periods. Two free output slots are required.',
  }
  const quote = nextRecipe({ ...b, productionMode: option, heat: option === 'recovery' ? true : undefined })
  const ordinary = nextRecipe({ ...b, productionMode: undefined })
  const site = sites.find((s) => (districts[s].recipe as Cost)[quote.output])!
  const cost = forecastCost(w, site)[quote.output] ?? 0
  const extra = grandCost(site)[quote.output]! - (districts[site].recipe as Cost)[quote.output]!
  const describe = (r: typeof quote) => r.ratio + ' in → ' + r.quantity + ' out · ' + r.seconds + 's'
  return (
    '<section><h3>Next batch · ' +
    (b.productionMode ? labels[b.productionMode] : 'Normal') +
    '</h3>' +
    '<small>' +
    effect[option] +
    (option === 'recovery' ? ' Heat · ' + Number(!!b.heat) + '/1.' : '') +
    '</small>' +
    '<div class="row">' +
    btn('Normal · ' + describe(ordinary), 'productionMode', { target: b.id, mode: 'normal' }, '', !b.productionMode) +
    btn(
      labels[option] + ' · ' + describe(quote),
      'productionMode',
      { target: b.id, mode: option },
      '',
      b.productionMode === option,
    ) +
    '</div>' +
    '<small>Base times. Changes apply after the current batch.</small>' +
    nav(
      districts[site].component +
        ' · ' +
        (cost ? cost + ' required, +' + extra + ' for Grand Cast' : 'reheat for one Ice'),
      'work',
    ) +
    '</section>'
  )
}

export function productionControls(w: World, b: Entity) {
  const policy = b.outputTarget
  const progress = targetProgress(w, b)
  const good = products[processors[b.type]]!
  const choices = live(w).filter((to) => targetCapacity(w, b, to))
  const active = policy && w.entities[policy.destination]
  const name = active ? sites.find((s) => w.factions.p.work?.sites[s].id === active.id) : undefined
  const label = policy
    ? policy.count + ' at ' + (name ? districts[name].name : (active?.name ?? 'missing location'))
    : 'Unrestricted'
  const next = choices
    .map((to) => {
      const site = sites.find((s) => w.factions.p.work?.sites[s].id === to.id)
      return (
        '<option value="' +
        esc(to.id) +
        '"' +
        (policy?.destination === to.id ? ' selected' : '') +
        '>' +
        esc(site ? districts[site].name : to.name) +
        ' · up to ' +
        targetCapacity(w, b, to) +
        '</option>'
      )
    })
    .join('')
  return (
    modes(w, b) +
    '<details><summary>Output target · ' +
    esc(label) +
    '</summary>' +
    '<p>Pause new batches when deliveries and free output cover the target. Supply lines still handle transport.</p>' +
    (b.order ? '<small>Conversions run to their ordered count first.</small>' : '') +
    (progress
      ? '<small>' +
        (progress.protectingBirth
          ? 'Target suspended until enough iron is available for a worker.'
          : progress.paused === 'destination'
            ? 'Paused. Replace this destination or clear the target.'
            : progress.stored + ' there · ' + progress.inbound + ' incoming · ' + progress.ready + ' free here') +
        '</small>'
      : '') +
    '<div class="row"><label>Destination <select id="production-destination">' +
    next +
    '</select></label>' +
    '<label>' +
    goods[good] +
    ' <input id="production-count" type="number" min="1" step="1" value="' +
    (policy?.count ?? 4) +
    '"></label>' +
    btn('Set target', 'productionTarget', { target: b.id }, '', !choices.length) +
    (policy ? btn('Clear target', 'productionTarget', { target: b.id, count: 0 }) : '') +
    nav('Plan shipments', 'network') +
    '</div></details>' +
    masteryPreview(w, b)
  )
}
