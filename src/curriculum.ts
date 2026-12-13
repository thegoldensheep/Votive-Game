import { scientistCourses, scientistEffects, scientistNames } from './university'
import { faithCourses, faithEffect, faithNames, instruction, reservoirs, sacredHalls, tuition } from './faith'
import type { Good } from './model'
import { carries, cooldowns, prayerSeats, projectCosts, scienceRates, speeds, studyCost, storageSizes, workRates } from './data'

export type Branch = 'university' | 'basic' | 'industrial' | 'military' | 'faith'
export interface Subject {
  name: string
  description: string | ((rank: number) => string)
  costs: number[]
  levels: number[]
  branch: Branch
  requires?: string[]
  age?: number
  ages?: number[]
  crystal?: Good
}

// Resource knowledge always unlocks both the deposit and its processor.
export const discoveries: Record<string, { name: string; description: string; cost: number }> = {
  copper: {
    name: 'Copper extraction',
    description: 'Mine copper ore and build Copper Processors.',
    cost: studyCost(300),
  },
  ice: { name: 'Ice extraction', description: 'Mine ice and refine Pure Ice to restore mana.', cost: studyCost(360) },
  orange: {
    name: 'Orange extraction',
    description: 'Mine orange shards and refine orange crystals.',
    cost: studyCost(540),
  },
  purple: {
    name: 'Purple extraction',
    description: 'Mine purple shards and refine purple crystals.',
    cost: studyCost(540),
  },
  lime: { name: 'Lime extraction', description: 'Mine lime shards and refine lime crystals.', cost: studyCost(540) },
}

function extraction(id: string, level: number, requires?: string[]): Subject {
  const { name, description, cost } = discoveries[id]
  return { name, description, costs: [cost], levels: [level], branch: 'basic', requires }
}

function basic(
  name: string,
  description: string,
  cost: number,
  level: number,
  ...requires: string[]
): Subject {
  return { name, description, costs: [studyCost(cost)], levels: [level], branch: 'basic', requires }
}

function industrial(name: string, description: Subject['description'], count = 2): Subject {
  return {
    name,
    description,
    costs: [360, 540, 900].slice(0, count).map(studyCost),
    levels: [2, 3, 4],
    branch: 'industrial',
    requires: ['industrial'],
  }
}

function methods(name: string, description: Subject['description'], branch: Branch = 'industrial'): Subject {
  return { name, description, costs: projectCosts.research, levels: [1, 2, 3], branch }
}

function military(
  name: string,
  description: Subject['description'],
  requires = 'station',
  count = 1,
): Subject {
  return {
    name,
    description,
    costs: [360, 720].slice(0, count).map(studyCost),
    levels: [2, 3],
    branch: 'military',
    requires: [requires],
    age: 2,
  }
}

export const science: Record<string, Subject> = {
  copper: extraction('copper', 1),
  education: basic('Worker education', 'Build Worker Training Schools.', 180, 1),
  university: basic('University charter', 'Build Scientist Universities and unlock Logistics Halls.', 180, 1, 'copper'),
  science: methods(
    'Scientific methods',
    (i) => scienceRates[i] + ' research points/s per scientist.',
    'basic',
  ),
  industrial: basic(
    'Industrial Science Hall',
    'Permanently specialize a hall in industry.',
    360,
    2,
    'university',
    'education',
  ),
  military: {
    ...basic('Military Science Hall', 'Permanently specialize a hall in military science.', 360, 2),
    age: 2,
  },
  ice: extraction('ice', 3, ['copper']),
  orange: extraction('orange', 3, ['ice']),
  purple: extraction('purple', 3, ['ice']),
  lime: extraction('lime', 3, ['ice']),
  speed: industrial('Processing speed', (i) => i === 2 ? 'Unlock Overdrive. A fitted plant uses 4 raw units every 4 seconds.' : 'Upgrade processing cycles to 6 seconds.'),
  mastery: {
    ...industrial('Mastery of Metallurgy', 'Smelt iron and copper ore 25% faster at every processor. Transmutations are unchanged.', 1),
    requires: ['speed'],
    costs: [studyCost(540)],
  },
  yield: industrial(
    'Extraction efficiency',
    (i) => i === 2 ? 'Unlock Precision. A fitted plant uses 2 raw units every 8 seconds.' : 'Upgrade plants to consume 3 raw units per product.',
  ),
  transmute: industrial(
    'Transmutation',
    (i) => i === 2 ? 'Unlock Catalytic. Convert 3 iron to copper or 4 copper to a researched crystal.'
      : i === 3 ? 'Convert 2 iron to copper at a Catalytic Iron Processor.'
      : 'Convert 4 iron ingots to one copper ingot at an Iron Processor.',
    3,
  ),
  houses: industrial('Larger houses', 'Choose twelve beds in a Tenement or six beds with shorter sleep in a Retreat.', 1),
  storage: industrial(
    'Storehouse capacity',
    (i) => 'Upgrade a Storehouse to ' + storageSizes[i] + ' items, or ' + storageSizes[i] * 1.5 + ' when dedicated. Run ' + (i + 1) + ' outbound lines at once.' + (i === 1 ? ' Unlock Vault, Exchange Depot and Waystation.' : ''),
    3,
  ),
  ...Object.fromEntries(scientistCourses.map((id) => [id, {
    name: scientistNames[id],
    description: 'Teach at a Scientist University · ' + scientistEffects[id],
    costs: [studyCost(id === 'peerReview' || id === 'independentStudy' ? 60 : 80)],
    levels: [1],
    branch: 'university',
    requires: ['university'],
  } satisfies Subject])),
  universitySeats: {
    name: 'Lecture Halls',
    description: (i) => 'Expand a Scientist University to ' + 2 ** i + ' base seats.',
    branch: 'university', requires: ['university'], levels: [2, 3], costs: [180, 540].map(studyCost),
  },
  universityTuition: {
    name: 'Accelerated Instruction',
    description: (i) => 'Reduce training times at a Scientist University by ' + tuition[i] + '%.',
    branch: 'university', requires: ['university'], levels: [2, 3], costs: [180, 540].map(studyCost),
  },
  schoolSeats: industrial('Class capacity', (i) => 'Expand a Worker Training School to ' + 2 ** i + ' base seats.'),
  tuition: industrial('Faster training', (i) => 'Reduce training times at a Worker Training School by ' + tuition[i] + '%.'),
  craft: industrial('Masonry', 'Offer Artisans and Engineers a +25% construction course at Worker Training Schools.', 1),
  mining: industrial('Prospecting', 'Offer Prospectors a +25% mining course at Worker Training Schools.', 1),
  hauling: industrial(
    'Portage',
    'Offer Porters a +2 carrying capacity course at Worker Training Schools.',
    1,
  ),
  efficiency: methods('Worker efficiency', (i) => workRates[i] + '× mining and construction speed.'),
  logistics: methods('Worker logistics', (i) => 'Carry ' + carries[i] + ' units per trip.'),
  movement: methods('Worker movement', (i) => speeds[i] + '× worker movement speed.'),
  station: military('Military construction', 'Build military stations.', 'military'),
  garrison: military(
    'Garrison expansion',
    (i) => 'Expand a station to ' + (4 + 2 * i) + ' seats.',
    'station',
    2,
  ),
  patrol: military('Patrols', 'Send a whole unit to patrol between its station and a point on the map.'),
  scouting: military(
    'Far-ranging patrols',
    'Double the distance patrolling dots can see, from 88 to 176.',
    'patrol',
  ),
  tactics: military('Field tactics', (i) => 'Add ' + i + ' damage to every soldier’s attack.', 'station', 2),
  militarySchool: military('Military School', 'Build Military Schools to teach promotions and specialist courses.'),
  militarySeats: military('Military classrooms', (i) => 'Expand a Military School to ' + 2 ** i + ' base seats.', 'militarySchool', 2),
  militaryTuition: military('Accelerated instruction', (i) => 'Shorten Military School classes by ' + tuition[i] + '%.', 'militarySchool', 2),
  doctrine: {
    ...military('Doctrine', (i) => 'Train ' + ['Soldiers', 'Veterans', 'Elites'][i - 1] + ' and teach tier ' + ['I', 'II', 'III'][i - 1] + ' specialist courses.', 'militarySchool'),
    costs: [720, 1200, 1800].map(studyCost),
    levels: [2, 3, 4],
  },
  outpost: {
    ...military('Military Faith Outpost', 'Attach a wing with two dedicated Faith seats to a Military Station.'),
    requires: ['station', 'revelation'],
    costs: [studyCost(540)],
  },
  pouches: {
    ...military('Crystal pouches', (i) => 'Each Faith Military dot carries up to ' + (i === 1 ? 8 : 12) + ' crystals of each color.', 'outpost'),
    costs: [540, 1080].map(studyCost),
    levels: [3, 4],
  },
}

function prayer(name: string, description: Subject['description']): Subject {
  return { name, description, costs: projectCosts.ponder, levels: [1, 2, 3], branch: 'faith' }
}

function spell(level: number, crystal?: Good): Subject {
  // Names and descriptions are provided by the spellbook when shown.
  return {
    name: '',
    description: '',
    branch: 'faith',
    levels: [level],
    costs: [studyCost(level === 1 ? 180 : level === 4 ? 1440 : 540)],
    crystal,
    requires: crystal ? ['revelation', crystal.toLowerCase()] : level === 1 ? [] : ['revelation'],
  }
}

function teaching(name: string, effect: (rank: number) => string, energy = false): Subject {
  return {
    name,
    description: (rank) => (energy ? 'All Faith dots · ' : 'Teach at the Faith School · ') + effect(rank) + '.',
    branch: 'faith',
    requires: ['revelation'],
    costs: (energy ? [120, 300] : [120, 300, 720]).map(studyCost),
    levels: energy ? [1, 2] : [1, 2, 3],
    ages: energy ? [1, 2] : undefined,
  }
}

export const faith: Record<string, Subject> = {
  revelation: spell(1),
  rite: {
    ...spell(2),
    name: 'Rite of Awakening',
    description: 'Fulfill the temple milestone for Awakening.',
  },
  gate: spell(2),
  spawn: prayer('Divine creation', (i) => cooldowns[i] + 's between dot spawns.'),
  seats: prayer('Prayer seats', (i) => prayerSeats[i] + ' seats in the temple.'),
  reservoir: prayer('Divine Reservoir', (i) => 'Raise God’s maximum mana to ' + reservoirs[i] + '.'),
  sacredHalls: {
    ...prayer('Sacred Halls', (i) => sacredHalls[i] + ' base seats in every Faith School.'),
    requires: ['revelation'],
  },
  instruction: {
    ...prayer('Sacred Instruction', (i) => instruction[i] + '% shorter classes at every Faith School.'),
    requires: ['revelation'],
  },
  ...Object.fromEntries(faithCourses.map((id) => [id, teaching(faithNames[id], (i) => faithEffect(id, i))])),
  faithEnergy: teaching('Energy Reserves', (i) => '+' + i * 5 + '% maximum energy', true),
  faithSleep: teaching('Efficient Sleep', (i) => i * 5 + '% shorter sleep', true),
  faithInfinite: {
    name: 'Advanced Rest',
    description: 'All Faith dots travel 10% faster when returning to rest.',
    branch: 'faith',
    requires: ['revelation'],
    costs: [studyCost(1440)],
    levels: [3],
  },
  fleetfoot: spell(3, 'Lime'),
  haste: spell(3, 'Orange'),
  bolt: spell(3, 'Purple'),
  mend: spell(3, 'Lime'),
  renewal: spell(4, 'Orange'),
  burst: spell(4, 'Purple'),
  circle: spell(4, 'Lime'),
  blessing: {
    ...spell(3, 'Lime'),
    name: 'Battle Blessing',
    description: 'Teach Faith Military dots to boost allied damage by 15% for 12 seconds.',
  },
}
