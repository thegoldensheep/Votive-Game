import type { Good } from './model'

interface Spell {
  name: string
  description: string
  aim: 'point' | 'gate' | 'plant' | 'deposit' | 'guardian' | 'soldier'
  mana: number
  cooldown: number
  crystal?: Good
  count?: number
}

export const spells: Record<string, Spell> = {
  revelation: {
    name: 'Revelation',
    aim: 'point',
    mana: 20,
    cooldown: 45,
    description:
      'Reveal a 240-radius area within 680 of God. With two dots praying, aim at open ground inside temple range to mark a Faith School site.',
  },
  gate: {
    name: 'One-Way Gate',
    aim: 'gate',
    mana: 60,
    cooldown: 90,
    description:
      'Link two known places at least 50 apart. Dots take the shortcut when faster. Each pair drains 1 mana/s and sleeps when empty.',
  },
  fleetfoot: {
    name: 'Fleetfoot',
    aim: 'point',
    mana: 25,
    crystal: 'Lime',
    count: 1,
    cooldown: 60,
    description: 'Nearby dots move 40% faster for 30 seconds.',
  },
  haste: {
    name: 'Forge Haste',
    aim: 'plant',
    mana: 35,
    crystal: 'Orange',
    count: 1,
    cooldown: 90,
    description: 'Double one processor’s speed for 30 seconds.',
  },
  renewal: {
    name: 'Earth’s Renewal',
    aim: 'deposit',
    mana: 45,
    crystal: 'Orange',
    count: 2,
    cooldown: 180,
    description: 'Restore up to a quarter of a deposit’s capacity.',
  },
  bolt: {
    name: 'Divine Bolt',
    aim: 'guardian',
    mana: 20,
    crystal: 'Purple',
    count: 1,
    cooldown: 8,
    description: 'Deal 35 damage to a guardian engaged by your soldiers.',
  },
  burst: {
    name: 'Radiant Burst',
    aim: 'guardian',
    mana: 45,
    crystal: 'Purple',
    count: 3,
    cooldown: 30,
    description: 'Deal 90 damage to a guardian engaged by your soldiers.',
  },
  mend: {
    name: 'Mending Light',
    aim: 'soldier',
    mana: 20,
    crystal: 'Lime',
    count: 1,
    cooldown: 12,
    description: 'Restore 40 health to one military dot.',
  },
  circle: {
    name: 'Circle of Renewal',
    aim: 'point',
    mana: 40,
    crystal: 'Lime',
    count: 2,
    cooldown: 45,
    description: 'Restore 25 health to all nearby military dots.',
  },
}
