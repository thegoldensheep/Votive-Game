import { live, log, type Gift, type World, type Entity } from './model'
import { stored, spendStock } from './production'

export const gifts = {
  gates: { name: 'Keeper of Gates', effect: 'Maintain two one-way portal pairs at once.' },
  scholar: { name: 'Divine Scholar', effect: 'Add one student seat to every current and future school.' },
  alchemy: {
    name: 'Master Alchemist',
    effect: 'At an Iron Processor, turn two copper ingots into one crystal of any researched color.',
  },
} satisfies Record<Gift, { name: string; effect: string }>

export const offering = { Fe: 20, Cu: 10 }

export const upgradedCopper = (b: Entity) =>
  b.type === 'copperPlant' && b.built && Object.values(b.improvements ?? {}).some((rank) => rank > 0)

export function savingOffering(w: World) {
  const { age, levels } = w.factions.p
  return age === 1 && !!levels.mastery && !!levels.rite && live(w, 'p').some(upgradedCopper)
}

export function milestones(w: World) {
  const { levels } = w.factions.p
  const own = live(w, 'p')
  const copper = own.filter((b) => b.type === 'copperPlant' && b.built)
  const hall = own.find((b) => b.type === 'hall' && b.branch === 'industrial')
  const iron = stored(w, 'Fe')
  const ingots = stored(w, 'Cu')
  return [
    {
      name: 'Upgrade a Copper Processor',
      done: copper.some(upgradedCopper),
      panel: copper.length ? 'inspect' : 'build',
      id: copper[0]?.id,
    },
    { name: 'Research Mastery of Metallurgy', done: !!levels.mastery, panel: 'research', id: hall?.id },
    { name: 'Complete the Rite of Awakening with a level II priest', done: !!levels.rite, panel: 'ponder' },
    {
      name: `Offer iron (${iron}/${offering.Fe}) and copper (${ingots}/${offering.Cu}) ingots`,
      done: iron >= offering.Fe && ingots >= offering.Cu,
      panel: 'stock',
    },
  ]
}

export function ascend(w: World, gift: Gift, confirm: boolean) {
  const f = w.factions.p
  if (f.age !== 1) return 'Your settlement has already ascended'
  if (typeof gift !== 'string' || !Object.hasOwn(gifts, gift) || confirm !== true)
    return 'Confirm a permanent gift to ascend'
  const unmet = milestones(w).find((m) => !m.done)
  if (unmet) return unmet.name
  if (!spendStock(w, offering)) return 'Gather the offering first'
  f.gift = gift
  f.age = 2
  log(w, 'Age II · Awakening · ' + gifts[gift].name, f.temple, 'age')
  return ''
}
