import { destination, type GreatWork, type Mission, type Site, priceTag } from './campaign'
import { contractForecast } from './contractForecast'
import { goods, products } from './data'
import { shipmentClaims } from './logistics'
import { live, type Cost, type Good, type Raw, type World } from './model'
import { contents, outstandingCost } from './production'
import { sourcingComparison } from './productionPreview'
import { prospect } from './regions'
import { nextImports, offers, supplierBlocker, supplierIds, suppliers } from './trade'
import { btn, esc, focus, nav } from './ui'

type Offer = ReturnType<typeof offers>[number]
const duration = (ticks: number) => Math.ceil(Math.max(0, ticks) / 20) + 's'
const clock = (tick: number) => Math.floor(tick / 1200) + ':' + String(Math.floor(tick / 20) % 60).padStart(2, '0')

export function forecastText(w: World, item: Mission | Offer) {
  const { finish, receipt, target, blocker, dispatch } = contractForecast(w, item)
  const result = []
  if (finish !== undefined && dispatch !== undefined) {
    result.push('Service ~' + duration(finish - w.tick))
    if (receipt !== undefined)
      result.push('in storage ~' + duration(receipt - w.tick) + (target ? ' at ' + esc(target.name) : ''))
    result.push(dispatch < w.tick ? 'deadline at risk' : 'last departure ' + clock(dispatch))
    if ('vowDeadline' in item) {
      const vow = Math.min(w.factions.p.work!.expires - 1, item.vowDeadline - (finish - w.tick))
      result.push(vow < w.tick ? 'Vow at risk' : 'Vow departure by ' + clock(vow))
    }
  }
  if (blocker) result.push(esc(blocker))
  return (
    '<small class="' +
    (blocker || (dispatch !== undefined && dispatch < w.tick) ? 'warn' : '') +
    '">' +
    result.join(' · ') +
    '</small>'
  )
}

export function contractStatus(w: World, j: Mission) {
  if (j.kind !== 'contract') return ''
  const a = w.factions.p.work!
  const b = destination(w, j.site)
  const ledger = shipmentClaims(w, live(w, 'p'))
  const paid: Cost = {},
    due: Cost = {},
    underway: Cost = {}
  for (const g of contents(j.cost)) {
    due[g] = outstandingCost(j, g)
    if (j.lots && j.lots < 3) paid[g] = j.cost[g]! * (3 - j.lots)
    const n = ledger.incoming(b, g) + (w.entities[j.crew[0]].inv[g] ?? 0)
    if (n) underway[g] = n
  }
  const t = j.terms
  const spent = t && j.ticket === a.offerIndex && a.accepted?.[t.slot]?.spent
  const extend = a.favor && t && !t.extended && !spent && !j.vow && j.deadline! >= w.tick
  return `<small>${esc(t?.name ?? 'Legacy delivery')}${t?.bonus ? ' · varied exports +20s' : ''}${j.vow ? ' · Vow −40%' : ''}${t?.extended ? ' · favor +20s' : ''}</small>
    <small>Outstanding · ${priceTag(due)}${contents(paid).length ? ' · already spent ' + priceTag(paid) : ''}
    ${contents(underway).length ? ' · underway ' + priceTag(underway) : ''}</small>
    <small>Recall leaves stock here. Paid lots are lost. ${j.reward ? 'Final payment earns ' + priceTag(j.reward) + '.' : ''}</small>
    ${forecastText(w, j)}
    ${extend ? btn('Use favor · +20s', 'work', { op: 'favor', ticket: j.ticket, index: t.slot, deadline: j.deadline }) : ''}`
}

export function tradeClock(w: World, a: GreatWork) {
  const next = offers(w, 1)
    .map((o) => o.name + (o.bonus ? ' +20s' : ''))
    .join(' or ')
  return (
    '<small>Board rotates in ' +
    duration(a.expires - w.tick) +
    (a.sites.exchange.open && a.boardExport ? ' · normal terms for ' + goods[a.boardExport] : '') +
    '. Next if unchanged · ' +
    next +
    '.</small>'
  )
}

export function waitWarning(w: World, a: GreatWork) {
  const t = a.tide
  if (!t || t.warded || t.end <= w.tick) return ''
  const order = a.jobs.find((j) => j.kind === 'contract')
  const risks: string[] = []
  if (order?.deadline) {
    const { dispatch } = contractForecast(w, order)
    const latest = dispatch ?? order.deadline
    const name = esc(order.terms?.name ?? 'Delivery')
    if (latest < t.end)
      risks.push(name + ' · ' + (dispatch !== undefined ? 'last departure ' : 'deadline ') + clock(latest))
    else if (dispatch === undefined) risks.push(name + ' · departure uncertain')
  }
  if (a.cycle && a.cycle.start + 2400 < t.end) risks.push('active cast cutoff ' + clock(a.cycle.start + 2400))
  if (a.blueprint && a.expires <= t.end)
    for (const o of offers(w)) if (o.bonus) risks.push(o.name + ' · +20s offer rotates at ' + clock(a.expires))
  return (
    '<small class="' +
    (risks.length ? 'warn' : '') +
    '">Wait until ' +
    clock(t.end) +
    (risks.length ? ' risks ' + risks.join(', ') : ' · no known deadline lost by waiting') +
    '.</small>'
  )
}

export function importStatus(w: World, a: GreatWork) {
  if (!a.imports?.length) return ''
  return (
    '<h3>Returning imports</h3>' +
    a.imports
      .map((t) => {
        const d = w.entities[t.carrier]
        return (
          '<section class="work-card"><h4>' +
          esc(t.name) +
          ' · ' +
          goods[t.good] +
          '</h4>' +
          '<small>' +
          t.remaining +
          ' awaiting pickup · ' +
          t.loaded +
          ' carried · unavailable until unloaded</small>' +
          '<small>' +
          esc(d.status) +
          '</small>' +
          focus(d.name, d.id) +
          (t.target ? focus(w.entities[t.target].name, t.target) : nav('Storage', 'stock')) +
          '</section>'
        )
      })
      .join('')
  )
}

export function sourcing(w: World, site: Site, shortage: Cost) {
  const a = w.factions.p.work!
  return contents(shortage)
    .map((g) => {
      const raw = (Object.keys(products) as Raw[]).find((r) => products[r] === g)
      if (!raw) return ''
      const seen = live(w).filter((b) => b.type === raw && b.seen)
      const seam = seen.find((b) => b.surveyed) ?? seen.at(0)
      const lead = !seam && prospect(w, raw)
      const local = seam
        ? nav(seam.surveyed ? 'Surveyed seam' : 'Survey deposit', 'inspect', seam.id)
        : lead
          ? btn('Explore for ' + goods[raw], 'move', {
              actor: w.factions.p.god,
              x: Math.round(lead.x / 2),
              y: Math.round(lead.y / 2),
            })
          : ''
      const tech = g === 'Fe' ? '' : g === 'Cu' ? 'copper' : g.toLowerCase()
      const supplier = supplierIds.find((id) => suppliers[id].good === g)
      const blocked = supplier && !a.suppliers?.[supplier] && supplierBlocker(a, supplier)
      const next = nextImports(w, g)
      let trade = ''
      if (next) {
        const { offer, tick } = next
        trade =
          offer.name +
          (tick > w.tick ? ' in ' + duration(tick - w.tick) : ' now') +
          (offer.serviceSeconds
            ? ' · ' + offer.serviceSeconds + 's service' + (offer.service === 'relay' ? ' × 3' : '')
            : ' · on delivery')
      } else if (supplier) {
        const key = suppliers[supplier]
        const left = Math.max(0, key.contracts - (a.exchangeContracts ?? 0))
        trade =
          key.name +
          ' · ' +
          (blocked || 'sign agreement') +
          (left ? ' · ' + left + ' Exchange deliveries left' : '') +
          ' · ' +
          priceTag(key.cost)
      } else if (g === 'Ice') trade = 'Restore the Exchange for Bridge repairs'
      return (
        '<details><summary>Find ' +
        shortage[g] +
        ' ' +
        goods[g] +
        '</summary>' +
        '<small>Local production</small>' +
        local +
        (tech && !w.factions.p.levels[tech]
          ? nav('Research extraction', 'research')
          : nav('Build processor', 'build')) +
        (trade ? '<small>Import · ' + trade + '</small>' : '') +
        sourcingComparison(w, site, g, shortage[g]!) +
        '</details>'
      )
    })
    .join('')
}
