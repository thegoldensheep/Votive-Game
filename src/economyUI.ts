import { live, dist, type Entity, type World, type Good } from './model'
import { goods } from './data'
import { crystalBudget } from './projectQueue'
import { available, collectible, isPlant, productionStatus, recipe, smeltingRate, storageCapacity } from './production'
import { renewalSeconds } from './regions'
import { activity, comparison } from './economicHistory'
import { btn, esc, focus, nav } from './ui'
import { capacity } from './economy'
import { walkingArrival } from './gates'
import { readyCrew } from './campaign'
import { manaFlow } from './progression'
import { spawnStatus } from './spawning'

export function breakdown(w: World, g: Good) {
  let stores = 0,
    output = 0,
    inputs = 0,
    frontier = 0,
    cargo = 0,
    keep = 0,
    pledged = 0,
    free = 0,
    storeFree = 0,
    local = 0,
    staged = 0
  const work = w.factions.p.work
  for (const b of live(w, 'p')) {
    const n = b.inv[g] ?? 0
    if (b.kind === 'god' || b.kind === 'dot') {
      cargo += n
      continue
    }
    staged += b.materials?.[g] ?? 0
    if (!b.built) {
      staged += n
      continue
    }
    if (b.frontier) {
      frontier += n
      continue
    }
    if (storageCapacity(b)) {
      stores += n
      keep += Math.min(b.keep?.[g] ?? 0, n)
      storeFree += available(b, g)
    } else if (isPlant(b)) {
      output += collectible(b, g)
      inputs += n - collectible(b, g)
    } else {
      local += n
      continue
    }
    pledged += collectible(b, g) - available(b, g)
    free += available(b, g)
  }
  const district = work ? Object.values(work.sites).reduce((n, b) => n + (w.entities[b.id]?.inv[g] ?? 0), 0) : 0
  const awaiting =
    (work?.imports ?? []).reduce((n, t) => n + (t.good === g ? t.remaining : 0), 0) +
    (work?.rewards[g] ?? 0) +
    (w.factions.p.loot?.[g] ?? 0)
  const research = crystalBudget(w).get(g)
  return {
    stores,
    output,
    inputs,
    frontier,
    cargo,
    keep,
    pledged,
    free,
    storeFree,
    local,
    staged,
    district,
    awaiting,
    held: research?.held ?? 0,
    automatic: research?.free ?? storeFree,
  }
}
const moment = (tick: number) => Math.floor(tick / 1200) + 'm ' + Math.floor((tick % 1200) / 20) + 's'
const chosen = new WeakMap<World, number>()
export function selectMarker(w: World, tick: number) {
  chosen.set(w, tick)
}
function policyMarkers(w: World) {
  const byTick = new Map<number, string[]>()
  for (const m of w.economy?.markers ?? []) {
    const list = byTick.get(m.tick) ?? []
    list.push(m.label)
    byTick.set(m.tick, list)
  }
  return Array.from(byTick, ([tick, labels]) => ({ tick, label: labels.join(' / ') }))
}
export function resourceHistory(w: World, g: Good) {
  const b = breakdown(w, g),
    h = w.economy
  const samples = h?.samples ?? []
  const values = samples.map((s) => s.free[g] ?? 0)
  const top = Math.max(1, ...values)
  const markers = policyMarkers(w)
  const selected = markers.find((m) => m.tick === chosen.get(w)) ?? markers.at(-1)
  const tick = selected?.tick ?? samples[Math.floor(values.length / 2)]?.tick
  const c = comparison(w, g, tick)
  const aggregate = (key: 'produced' | 'delivered' | 'consumed') =>
    samples.reduce((sum, s) => sum + (s[key][g] ?? 0), 0)
  const stats = (a: typeof c.before) => [a.meanFree.toFixed(1), a.produced, a.consumed, a.delivered].join(' / ')
  const points = values.map((v, i) => [300 - values.length + i, 58 - (54 * v) / top].join(',')).join(' ')
  const line = !samples.length || tick === undefined ? -1 : 299 - (samples.at(-1)!.tick - tick) / 20
  return `<details id="flow-${g}" class="economic-detail"><summary>${b.free} spendable · Accounting & trend</summary>
    <small>Stores ${b.stores} · Keep ${b.keep} · Committed ${b.pledged} · Plant output ${b.output} · Inputs ${b.inputs}</small>
    <small>In transit ${b.cargo} · Districts ${b.district} · Frontier ${b.frontier} · Construction ${b.staged} · Other local ${b.local} · Awaiting collection ${b.awaiting}</small>
    ${['Orange', 'Purple', 'Lime'].includes(g) ? '<small>Research fees held ' + b.held + ' · Free for other automatic research ' + b.automatic + '</small>' : ''}
    ${
      !values.length
        ? '<small>Observing the first second…</small>'
        : `
      <svg role="img" aria-label="Spendable ${goods[g]} over ${values.length} seconds, from ${values[0]} to ${values.at(-1)}, peak ${Math.max(...values)}" viewBox="0 0 300 62" preserveAspectRatio="none">
        <path d="M0 58H300 M0 31H300 M0 4H300" stroke="currentColor" opacity=".18"/>
        <polyline fill="none" stroke="#62e9d5" stroke-width="1.6" points="${points}"/>
        ${line >= 0 ? `<path d="M${line} 0V62" stroke="#ffba69" stroke-dasharray="3 2"/>` : ''}</svg>
      <small>${values.length}s · Spendable ${values[0]} → ${values.at(-1)} · Produced ${aggregate('produced')} · Used ${aggregate('consumed')} · Delivered ${aggregate('delivered')}</small>
      <strong>${selected ? esc(selected.label) : 'Midpoint'} · ${moment(tick)}</strong>
      ${c.length ? `<small>Mean free / made / used / delivered · ${c.length}s each</small><small>Before ${stats(c.before)}<br>After ${stats(c.after)}</small>` : '<small>Waiting for complete seconds on both sides of the change.</small>'}
    `
    }
  </details>`
}
export function timeline(w: World) {
  const h = w.economy
  return `<details id="economy-timeline"><summary>Policy changes & mana payments · 5 min</summary>
    <p>Choose a change, then open a material’s trend to compare equal periods.</p>
    <div class="economy-list">${
      policyMarkers(w)
        .reverse()
        .map((m) =>
          btn(
            moment(m.tick) + ' · ' + m.label,
            'economyMarker',
            { tick: m.tick },
            chosen.get(w) === m.tick ? 'primary' : '',
          ),
        )
        .join('') || 'No policy changes yet.'
    }</div>
    <h4>One-time payments</h4><div class="economy-list">${
      h?.transactions
        .slice()
        .reverse()
        .map(
          (m) =>
            '<small>' +
            moment(m.tick) +
            ' · ' +
            esc(m.label) +
            ' · ' +
            (m.mana! > 0 ? '+' : '') +
            m.mana +
            ' mana</small>',
        )
        .join('') || 'No payments yet.'
    }</div>
  </details>`
}

export function manaReserve(w: World) {
  const f = w.factions.p
  const { net, assembly, repayment } = manaFlow(w)
  const birth = spawnStatus(w)
  const threshold = f.work?.doctrine === 'temple' && f.charge > 30 ? 30 : f.autoSpawn && f.charge >= 8 ? 8 : 0
  const seconds = Math.max(0, Math.floor((f.charge - threshold) / -net))
  return `<small>Assembly −${assembly}/s · Advance −${+repayment.toFixed(4)}/s</small>
    <small>${net < 0 ? seconds + 's to ' + threshold + ' mana with current drains' : 'Stable or growing · next birth costs 8 mana'} · ${Math.floor(f.charge / 8)} affordable from charge</small>
    <small>Birth · ${esc(birth.blocked || birth.autoBlocked || 'Ready')}</small>`
}

export function chainReport(w: World, b: Entity) {
  const r = recipe(b),
    state = productionStatus(w, b),
    own = live(w, 'p')
  const x = activity(w, b, r.input)
  const seam = live(w)
    .filter((s) => s.kind === 'resource' && s.surveyed && s.type === r.input)
    .sort((x, y) => dist(x, b) - dist(y, b))[0]
  const receipts = x.receipts.length
  const factor = r.quantity / r.ratio
  const processing =
    ((60 * r.quantity) / r.seconds) *
    smeltingRate(w, b) *
    (state.slowed ? 0.5 : 1) *
    ((b.hasteUntil ?? 0) > w.tick ? 2 : 1)
  const rates: [string, number][] = [['Processing', processing]]
  if (seam) rates.push(['Renewal', (60 * factor) / renewalSeconds(seam)])
  if (receipts >= 3 && x.seconds > 0) rates.push(['Transport', (60 * x.delivered * factor) / x.seconds])
  const slowest = rates.slice().sort((a, b) => a[1] - b[1])[0]
  const target = own.find((d) => d.task?.source === b.id || d.task?.target === b.id)
  const route = w.factions.p.network?.routes.find((r) => r.source === b.id && !r.suspended)
  const destination = route && w.entities[route.target]
  const d = readyCrew(w)[0]
  const trip = d && seam ? walkingArrival(w, { ...d, x: seam.x, y: seam.y }, b).ticks : undefined
  const missing = receipts < 3
  return `<details id="chain-${esc(b.id)}" class="economic-detail"><summary>${missing ? 'Observe deliveries' : slowest[0] + ' limits output'} · ${goods[r.output]}</summary>
    <small>Finished units/min · ${rates.map(([label, n]) => label + ' ' + n.toFixed(1)).join(' · ')}</small>
    <small>${receipts} receipt times over ${x.seconds.toFixed(1)}s · ${missing ? 'Need two completed intervals. ' + (trip !== undefined ? 'Provisional walk from seam ~' + Math.ceil(trip / 20) + 's for up to ' + capacity(w, d) + ' raw.' : '') : 'Observed, including idle time.'}</small>
    <small>${
      Object.entries(x.waits)
        .map(([key, n]) => esc(key) + ' wait ' + n.toFixed(1) + 's')
        .join(' · ') || 'No recorded delays'
    }</small>
    <small>${state.slowed ? 'Tide multiplier ×0.5. ' : ''}${state.reason === 'output' ? 'Clear the dock or free a carrier.' : state.reason === 'input' ? 'Check incoming loads and mining.' : ''}
    ${slowest[0] === 'Renewal' && r.ratio > 2 ? 'Consider a slower recipe using less ore.' : ''} Travel estimates exclude new sleep, weather and material shortages.</small>
    <div class="row">${seam ? focus('Surveyed seam', seam.id) : ''}${target ? focus(target.name, target.id) : ''}${destination ? nav(destination.name, 'inspect', destination.id) : ''}${nav('Check supply', 'network')}</div></details>`
}
