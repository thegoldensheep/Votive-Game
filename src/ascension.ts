import { dist, live, log, type Gift, type World, type Entity } from './model'
import { stored, spendStock } from './production'
import { substituteIron } from './data'

export const gifts = {
  gates: {
    name: 'Keeper of Gates',
    effect: 'Maintain two one-way gate pairs. Redirect one exit for free now and once per Great Work cycle.',
  },
  scholar: {
    name: 'Divine Scholar',
    effect: 'Add one student seat to every school. Mentor an understudy to cover a specialist during class or rest.',
  },
  alchemy: {
    name: 'Master Alchemist',
    effect: `At an Iron Processor, make a researched crystal from 2 copper. One order at a time can use ${substituteIron} iron per crystal instead.`,
  },
} satisfies Record<Gift, { name: string; effect: string }>

export const offering = { Fe: 20, Cu: 10 }
export const trialsRequired = 3
export const upgradedCopper = (b: Entity) =>
  b.type === 'copperPlant' && b.built && Object.values(b.improvements ?? {}).some((rank) => rank > 0)

// Retain only the last three useful receipts per source and destination.
// Distinct targets prevent repeatedly rebuilding a single route for credit.
const windowTicks = 120 * 20
const minimumDistance = 120
const receipts = (w: World, ticks: number[]) => ticks.filter((t) => t >= w.tick - windowTicks).length

export function routeTrialHint(w: World, from: Entity, to?: Entity) {
  const { age, work } = w.factions.p
  if (!to || age !== 1 || work?.lineTrial || work?.legacyMastery) return ''
  const length = Math.floor(dist(from, to))
  const line = work?.deliveries?.find((r) => r.source === from.id && r.target === to.id)
  const hint = length < minimumDistance ? 'needs ' + minimumDistance + ' units for Ascension' :
    'Ascension · ' + receipts(w, line?.ticks ?? []) + '/3 deliveries in 120s'
  const repeat = w.factions.p.network?.routes.some(r => r.target === to.id && r.source !== from.id)
  return length + ' units · ' + hint + (repeat ? ' · repeated destination counts once' : '')
}

export function bestTrialLines(w: World) {
  const best = new Map<string, { source: string; target: string; count: number }>()
  for (const {source, target, ticks} of w.factions.p.work?.deliveries ?? []) {
    const count = receipts(w, ticks)
    if (count > (best.get(target)?.count ?? 0)) best.set(target, { source, target, count })
  }
  return [...best.values()].sort((a, b) => b.count - a.count)
}

function lineProgress(w: World) {
  return bestTrialLines(w).map(line => line.count)
}

export function recordTrialDelivery(w: World, from: Entity, to: Entity) {
  const f = w.factions.p
  const a = f.work
  if (f.age !== 1 || !a || a.lineTrial || a.legacyMastery || dist(from, to) < minimumDistance) return
  a.deliveries = (a.deliveries ?? []).filter((line) => line.ticks.some((t) => t >= w.tick - windowTicks))
  let line = a.deliveries.find((r) => r.source === from.id && r.target === to.id)
  if (!line) {
    line = { source: from.id, target: to.id, ticks: [] }
    a.deliveries.push(line)
  }
  line.ticks = [...line.ticks.slice(-2), w.tick]
  if (lineProgress(w)[1] === 3) {
    a.lineTrial = true
    delete a.deliveries
    log(w, 'Ascension trial · Two distant supply lines sustained', to.id, 'age')
  }
}

function trials(w: World) {
  const { work } = w.factions.p
  const [first = 0, second = 0] = lineProgress(w)
  const own = live(w, 'p')
  const plant = own.find((b) => b.type === 'copperPlant' && b.built)
  const hall = own.find((b) => b.type === 'hall' && b.built && b.branch === 'industrial')
  const roles = ['worker', 'scientist', 'faith']
  const missing = roles.filter((role) => !own.some((d) => d.kind === 'dot' && d.dotType === role && d.level >= 2))
  const completed = work?.completed ?? 0
  return [
    {
      name: 'Have a level II worker, scientist and worshipper',
      done: !missing.length,
      guide: 'Train at school · ' + missing.map((role) => role === 'faith' ? 'worshipper' : role).join(', '),
      panel: 'people', link: 'Dots',
    },
    {
      name: 'Have an Industrial Science Hall and an upgraded Copper Processor',
      done: !!hall && own.some(upgradedCopper),
      guide: !hall ? 'Research and install the Industrial specialization.' :
        'Install Processing speed or Extraction efficiency with a level II builder.',
      panel: !hall ? 'research' : plant ? 'inspect' : 'build',
      id: hall ? plant?.id : undefined, link: !hall ? 'Science' : 'Processor',
    },
    {
      name: `Complete three deliveries or civilian expeditions · ${Math.min(completed, 3)}/3`,
      done: completed >= 3,
      guide: 'Send a crew from the Great Work panel.',
      panel: 'work', link: 'Great Work',
    },
    {
      name: work?.legacyMastery ? 'Mastery of Metallurgy · previous trial' :
        'Sustain two distant supply lines' + (work?.lineTrial ? '' : ' · ' + first + '/3 and ' + second + '/3'),
      done: !!(work?.lineTrial || work?.legacyMastery),
      guide: 'In 120 seconds, make three deliveries on each of two supply lines at least 120 units long, to different destinations.',
      panel: 'network', link: 'Network',
    },
  ]
}

export function enoughTrials(w: World) {
  return trials(w).filter((t) => t.done).length >= trialsRequired
}

export function savingOffering(w: World) {
  const { age, levels } = w.factions.p
  return age === 1 && !!levels.rite && enoughTrials(w)
}

export function milestones(w: World) {
  const iron = stored(w, 'Fe', false, 'ascension')
  const ingots = stored(w, 'Cu', false, 'ascension')
  const choices = trials(w)
  const completed = choices.filter((t) => t.done).length
  const required = [
    {
      name: 'Complete the Rite of Awakening with a level II priest',
      done: !!w.factions.p.levels.rite,
      guide: 'Cast Revelation near the temple with two dots praying. Build a Faith School and train a worshipper.',
      panel: 'ponder', link: 'Faith',
    },
    {
      name: `Offer iron (${iron}/${offering.Fe}) and copper (${ingots}/${offering.Cu}) ingots`,
      done: iron >= offering.Fe && ingots >= offering.Cu,
      guide: 'Auto-spawn saves iron once the Rite and three trials are complete.',
      panel: 'stock', link: 'Stock',
    },
  ]
  const done = Math.min(completed, trialsRequired) + required.filter((t) => t.done).length
  const total = trialsRequired + required.length
  return { choices, required, completed, done, total, ready: done === total }
}

export function ascend(w: World, gift: Gift, confirm: boolean) {
  const f = w.factions.p
  if (f.age !== 1) return 'Your settlement has already ascended'
  if (typeof gift !== 'string' || !Object.hasOwn(gifts, gift) || confirm !== true)
    return 'Confirm a permanent gift to ascend'
  const { completed, required } = milestones(w)
  if (completed < trialsRequired) return `Complete three Ascension trials · ${completed}/${trialsRequired}`
  const unmet = required.find((m) => !m.done)
  if (unmet) return unmet.name
  if (!spendStock(w, offering, false, 'ascension')) return 'Gather the offering first'
  if (f.work) delete f.work.deliveries
  f.gift = gift
  f.age = 2
  ;(w.milestones ??= {}).ascension = w.tick
  const text = 'Age II · Awakening · ' + gifts[gift].name
  log(w, text, f.temple, 'age')
  return ''
}
