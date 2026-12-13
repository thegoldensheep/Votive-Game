import type { Cost, Good, Raw, DotType } from './model'

export const goods: Record<Good, string> = {
  O: 'Iron ore',
  C: 'Copper ore',
  I: 'Ice cubes',
  R: 'Orange shards',
  X: 'Purple shards',
  Z: 'Lime shards',
  N: 'Black nanite',
  Fe: 'Iron ingot',
  Cu: 'Copper ingot',
  Ice: 'Pure Ice',
  Orange: 'Orange crystal',
  Purple: 'Purple crystal',
  Lime: 'Lime crystal',
}
export const colors: Record<Good, string> = {
  O: '#bcc7d5',
  C: '#e69263',
  I: '#84d8ff',
  R: '#ff943e',
  X: '#b582ff',
  Z: '#b3f65e',
  N: '#797f91',
  Fe: '#eef8ff',
  Cu: '#ffb77b',
  Ice: '#b5f5ff',
  Orange: '#ffb13b',
  Purple: '#d59fff',
  Lime: '#c9ff87',
}
export const products: Partial<Record<Good, Good>> = {
  O: 'Fe',
  C: 'Cu',
  I: 'Ice',
  R: 'Orange',
  X: 'Purple',
  Z: 'Lime',
}
export const processors: Record<string, Raw> = {
  ironPlant: 'O',
  copperPlant: 'C',
  icePlant: 'I',
  orangePlant: 'R',
  purplePlant: 'X',
  limePlant: 'Z',
}
export const schools: Record<string, DotType> = {
  workerSchool: 'worker',
  university: 'scientist',
  faithSchool: 'faith',
  militarySchool: 'military',
}

interface Building {
  name: string
  cost: Cost
  time: number
  r: number
  beds: number
  slots: number
  level: number
  tech?: string
}
function building(
  name: string,
  cost: Cost,
  time: number,
  r: number,
  level: number,
  tech?: string,
  slots = 0,
  beds = 0,
): Building {
  return { name, cost, time, r, level, tech, slots, beds }
}
export const buildings: Record<string, Building> = {
  temple: building('Main temple', {}, 0, 29, 1, undefined, 4, 6),
  ironPlant: building('Iron Processor', { O: 8 }, 90, 15, 1),
  storehouse: building('Storehouse', { Fe: 4 }, 75, 15, 1),
  house: building('House', { Fe: 4 }, 60, 13, 1, undefined, 0, 6),
  hall: building('Science Hall', { Fe: 12 }, 180, 20, 1, undefined, 2),
  copperPlant: building('Copper Processor', { C: 12 }, 120, 15, 1, 'copper'),
  workerSchool: building('Worker Training School', { Fe: 8 }, 150, 18, 1, 'education', 1),
  university: building('Scientist University', { Fe: 10, Cu: 4 }, 180, 18, 1, 'university', 1),
  faithSchool: building('Faith School', { Fe: 8, Cu: 2 }, 150, 18, 1, 'revelation', 1),
  militarySchool: building('Military School', { Fe: 12, Cu: 6 }, 210, 18, 2, 'militarySchool', 1),
  station: building('Military station', { Fe: 6, Cu: 2 }, 210, 18, 2, 'station', 4),
  icePlant: building('Ice Processor', { I: 12 }, 240, 16, 3, 'ice'),
  orangePlant: building('Orange Processor', { R: 8 }, 300, 16, 3, 'orange'),
  purplePlant: building('Purple Processor', { X: 8 }, 300, 16, 3, 'purple'),
  limePlant: building('Lime Processor', { Z: 8 }, 300, 16, 3, 'lime'),
}
export const storageSizes = [160, 240, 320, 480]
export const upgradeCost: Cost = { Fe: 3, Cu: 2 }
export const upgradeTime = 60

// Each array starts at the base value, followed by the three upgrade tiers.
export const workRates = [1, 1.25, 1.5, 2]
export const carries = [4, 6, 8, 12]
export const speeds = [1, 1.2, 1.4, 1.6]
export const scienceRates = [1, 1.25, 2, 3]
export const faithRates = [1, 1.5, 2, 2.5]
export const ponderRates = [1, 1.5, 2, 3]
export const cooldowns = [20, 18, 15, 12]
export const prayerSeats = [4, 6, 8, 10]
export const substituteIron = 10
export const spawnIron = 2,
  spawnMana = 8,
  serviceRadius = 300

export const divineWork = {
  flightPerSecond: 1,
  constructionPerSecond: 1.5,
  miningPerUnit: 1.25,
  transfer: 1.5,
  survey: 4,
  surveySeconds: 2,
  miningRate: 2,
  constructionRate: 4,
  speed: 125,
  capacity: 24,
  recovery: 80,
  moveHoldSeconds: 15,
}
export const miningTech: Partial<Record<Good, string>> = {
  C: 'copper',
  I: 'ice',
  R: 'orange',
  X: 'purple',
  Z: 'lime',
}
export const numerals = ['I', 'II', 'III', 'IV']
// Shared by the curriculum and save migration. Keep fractional costs exact.
export const studyCost = (points: number) => (points * 135) / 100
export const projectCosts = {
  research: [90, 240, 480].map(studyCost),
  ponder: [180, 540, 1440].map(studyCost),
}
