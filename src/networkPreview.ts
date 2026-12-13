import { activity } from './economicHistory'
import { deliveryForecast } from './energy'
import { goods } from './data'
import { live, type Entity, type Good, type World } from './model'
import { outboundLimit, routeDestination, routeStatus, tickNetwork } from './network'
import { isPlant, recipe, storageCapacity } from './production'
import { esc, focus, nav } from './ui'

// Dry-run this dispatch pass on a private worker roster. Inventory, reservations,
// route latches and time all remain live read-only inputs to the estimate.
export function pickupQuote(w: World, b: Entity, limit = outboundLimit(w, b)) {
  const crew = live(w, 'p')
    .filter((d) => d.kind === 'dot')
    .map((d) => ({ ...d }))
  tickNetwork(w, crew, undefined, { hub: b, limit })
  return crew.flatMap((d) => {
    if (!d.task?.route || d.task.source !== b.id || w.entities[d.id].task) return []
    const { ticks } = deliveryForecast(w, d, [b])
    return [{ carrier: d.id, target: d.task.target!, ticks }]
  })
}

export function bufferEstimate(w: World, b: Entity, slots: number) {
  let admitted = 0,
    departed = 0,
    seconds = 0
  const selected = isPlant(b) ? [recipe(b).output] : (Object.keys(goods) as Good[])
  for (const g of selected) {
    const a = activity(w, b, g)
    seconds = a.seconds
    admitted += a.produced + a.delivered
    departed += a.departed
  }
  const delay = seconds && admitted > departed ? (seconds * slots) / (admitted - departed) : undefined
  return { seconds, admitted, departed, delay }
}

export function dockPreview(w: World, b: Entity, slots: number) {
  const { seconds, admitted, departed, delay } = bufferEstimate(w, b, slots)
  const routes = (w.factions.p.network?.routes ?? []).filter((r) => r.source === b.id && !r.suspended)
  const lines = routes.map((r) => {
    const to = routeDestination(w, r) ?? w.entities[r.target]
    const busy = live(w, 'p').find((d) => d.task?.route === r.id)
    return `<small>${focus(to.name, to.id)} · ${esc(routeStatus(w, r))} ${busy ? focus(busy.name, busy.id) : ''}</small>`
  })
  return `<small>${seconds ? `Last ${Number(seconds.toFixed(1))}s · ${admitted} in / ${departed} out` : 'Observe deliveries to estimate fill rate.'}
    ${delay ? ` · +${slots} slots would buy ~${Math.ceil(delay)}s at this net rate.` : ''}
    Dispatch limit · ${outboundLimit(w, b)}. More space alone cannot speed departures.</small>
    ${lines.join('') || nav('Plan an outbound line', 'network')}`
}

export function hubPreview(w: World, b: Entity, tier: number) {
  const upgraded = { ...b, improvements: { ...b.improvements, storage: tier } }
  const limit = outboundLimit(w, upgraded)
  const capacity = storageCapacity(upgraded)
  const prior = pickupQuote(w, b)
  const after = pickupQuote(w, b, limit)
  const added = after.filter((v) => !prior.some((p) => p.target === v.target && p.carrier === v.carrier))
  const benefit = added.map(
    (v) =>
      focus(w.entities[v.target].name, v.target) +
      ' · ' +
      focus(w.entities[v.carrier].name, v.carrier) +
      (v.ticks ? ' pickup in ~' + Math.ceil(v.ticks / 20) + 's' : ' needs rest'),
  )
  return `<small>${storageCapacity(b)} → ${capacity} slots · ${outboundLimit(w, b)} → ${limit} departures.</small>
    <small>${benefit.join(' · ') || 'No extra pickup now. A free carrier and waiting load are required.'}</small>
    ${b.fit === 'depot' && b.frontier ? '<small>Without local iron the Depot loses its extra departure.</small>' : ''}
    ${dockPreview(w, b, capacity - storageCapacity(b))}`
}
