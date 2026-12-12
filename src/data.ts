import type { Cost, Good } from './model'

export const goods: Record<Good, string> = {
  O: 'Iron ore',
  C: 'Copper ore',
  I: 'Ice cubes',
  R: 'Orange shards',
  X: 'Purple shards',
  Z: 'Lime shards',
  N: 'Black nanite',
}
export const colors: Record<Good, string> = {
  O: '#bcc7d5',
  C: '#e69263',
  I: '#84d8ff',
  R: '#ff943e',
  X: '#b582ff',
  Z: '#b3f65e',
  N: '#797f91',
}
export const buildings: Record<
  string,
  { name: string; cost: Cost; time: number; r: number; beds: number; slots: number }
> = {
  temple: { name: 'Main temple', cost: {}, time: 0, r: 29, beds: 6, slots: 4 },
  house: { name: 'House', cost: { O: 16 }, time: 8, r: 13, beds: 6, slots: 0 },
  hall: { name: 'Science Hall', cost: { O: 48 }, time: 20, r: 20, beds: 0, slots: 2 },
  station: { name: 'Military station', cost: { O: 24, C: 8 }, time: 14, r: 18, beds: 0, slots: 4 },
}
export const upgradeCost: Cost = { O: 12, C: 6 }
export const upgradeTime = 8

// Each array starts at the base value, followed by the three upgrade tiers.
export const workRates = [1, 1.25, 1.5, 2]
export const carries = [4, 6, 8, 12]
export const speeds = [1, 1.2, 1.4, 1.6]
export const scienceRates = [1, 1.5, 2, 3]
export const faithRates = [1, 2, 4, 8]
export const cooldowns = [20, 18, 15, 12]
export const prayerSeats = [4, 6, 8, 10]
export const spawnIron = 8,
  spawnMana = 8,
  serviceRadius = 300

export const divineWork = {
  flightPerSecond: 0.5,
  constructionPerSecond: 1,
  miningPerUnit: 1,
  transfer: 1,
  survey: 3,
  surveySeconds: 2,
  output: 2,
  speed: 125,
  capacity: 24,
  recovery: 24,
}
export const miningTech: Partial<Record<Good, string>> = {
  C: 'copper',
  I: 'ice',
  R: 'shards',
  X: 'shards',
  Z: 'shards',
}
export const discoveries: Record<
  string,
  { name: string; description: string; cost: number; requires?: string }
> = {
  copper: { name: 'Copper extraction', description: 'Mine surveyed copper deposits.', cost: 180 },
  ice: { name: 'Ice extraction', description: 'Mine surveyed ice cubes.', cost: 240, requires: 'copper' },
  shards: {
    name: 'Shard extraction',
    description: 'Mine orange, purple and lime shards.',
    cost: 360,
    requires: 'ice',
  },
  military: {
    name: 'Military construction',
    description: 'Build military stations.',
    cost: 120,
    requires: 'copper',
  },
  houses: {
    name: 'Larger houses',
    description: 'Upgrade a house from 6 to 12 beds.',
    cost: 180,
    requires: 'copper',
  },
}
export const numerals = ['I', 'II', 'III', 'IV']
export const projectCosts = { research: [90, 240, 480], ponder: [60, 180, 480] }
