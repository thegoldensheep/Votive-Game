import type { World } from './model'
import { esc } from './ui'
export interface CampaignTotals {
  contracts: number
  crewTicks: number
  missed: number
  recoveryTicks: number
  crystals: number
  ice: number
}
export function totals(w: World) {
  return (w.campaignTotals ??= { contracts: 0, crewTicks: 0, missed: 0, recoveryTicks: 0, crystals: 0, ice: 0 })
}
export function validTotals(w: World) {
  const c = w.campaignTotals
  return (
    c === undefined ||
    (!!c &&
      ['contracts', 'crewTicks', 'missed', 'recoveryTicks', 'crystals', 'ice'].every((key) => {
        const n = c[key as keyof CampaignTotals]
        return Number.isSafeInteger(n) && n >= 0
      }))
  )
}
const time = (tick?: number) =>
  tick === undefined ? 'Unavailable' : Math.floor(tick / 1200) + 'm ' + ((tick % 1200) / 20).toFixed(2) + 's'
export function campaignSummary(w: World) {
  const m = w.milestones,
    a = w.factions.p.work,
    c = w.campaignTotals
  const victory = m?.victory ?? a?.wonAt
  const rules = m?.legacy || !m ? 'Earlier world' : 'Resources 14'
  const n = (v?: number) => (v === undefined && rules === 'Earlier world' ? 'Unavailable' : String(v ?? 0))
  return {
    seed: w.seed,
    rules,
    rows: {
      'First copper': time(m?.copper),
      'Spendable copper': time(m?.spendable),
      Ascension: time(m?.ascension),
      Synchronization: time(m?.sync),
      Victory: time(victory),
      'Finale elapsed': time(victory !== undefined && m?.sync !== undefined ? victory - m.sync : undefined),
      Gift: w.factions.p.gift ?? 'Unchosen',
      Doctrine: a?.doctrine ?? 'Unchosen',
      'Grand Casts': n(a?.grandAttempts),
      'Missed cycles': n(a?.missedCycles),
      'Late parts': n(c?.missed),
      Contracts: n(c?.contracts),
      'Casting labor': time(c?.crewTicks),
      'Protected restaging': time(c?.recoveryTicks),
      'Crystals spent casting': n(c?.crystals),
      'Ice spent casting': n(c?.ice),
    },
  }
}
export type Comparison = ReturnType<typeof campaignSummary>
export function compare(left: Comparison, right: Comparison) {
  if (left.seed !== right.seed || left.rules !== right.rules)
    return '<p role="alert">Choose two saves from the same seed and rules.</p>'
  return (
    '<table class="campaign-comparison"><caption>' +
    esc(left.seed) +
    ' · ' +
    left.rules +
    '</caption><thead><tr><th>Milestone</th><th>First</th><th>Second</th></tr></thead><tbody>' +
    Object.entries(left.rows)
      .map(
        ([key, value]) =>
          '<tr><th scope="row">' +
          key +
          '</th><td>' +
          esc(value) +
          '</td><td>' +
          esc(right.rows[key as keyof typeof right.rows]) +
          '</td></tr>',
      )
      .join('') +
    '</tbody></table>'
  )
}
