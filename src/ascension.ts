import { live, log, type Gift, type World, type Entity } from './model'
import { stored, spendStock, substituteIron } from './production'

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

function trials(w: World) {
  const { levels, work } = w.factions.p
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
      name: 'Research Mastery of Metallurgy',
      done: !!levels.mastery,
      guide: 'Specialize a hall in industry and research Processing speed.',
      panel: 'research', id: hall?.id, link: 'Science',
    },
  ]
}

export function savingOffering(w: World) {
  const { age, levels } = w.factions.p
  return age === 1 && !!levels.rite && trials(w).filter((t) => t.done).length >= trialsRequired
}

export function milestones(w: World) {
  const iron = stored(w, 'Fe')
  const ingots = stored(w, 'Cu')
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
  if (!spendStock(w, offering)) return 'Gather the offering first'
  f.gift = gift
  f.age = 2
  const text = 'Age II · Awakening · ' + gifts[gift].name
  log(w, text, f.temple, 'age')
  return ''
}
