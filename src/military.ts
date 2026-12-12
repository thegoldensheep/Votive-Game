// Distances use world units. All timing fields use 20 Hz ticks unless otherwise marked.
export const military = {
  relics: [
    { name: 'Echo lens', description: '20% shorter surveys', duration: 32 },
    { name: 'Far lens', description: '20% more sight at powered watch posts', radius: 330 },
  ],
  companySize: 40,
  slots: 2,
  enlist: 240,
  release: 120,
  refit: 120,
  buildings: { health: 150, hub: 500, temple: 1200, regen: 2, repair: 30, garden: 60 },
  soldier: [
    {
      name: 'Circle',
      xp: 0,
      hp: 24,
      speed: 62,
      range: 54,
      damage: 4,
      cooldown: 24,
      cost: { A: 2 },
      detail: 'Escort and general service',
    },
    {
      name: 'Triangle',
      xp: 15,
      hp: 36,
      speed: 78,
      range: 60,
      damage: 6,
      cooldown: 22,
      cost: { A: 2 },
      detail: 'Fast interception',
    },
    {
      name: 'Rectangle',
      xp: 45,
      hp: 72,
      speed: 52,
      range: 68,
      damage: 9,
      cooldown: 28,
      cost: { A: 2, B: 1 },
      detail: 'Takes 20% of a nearby ally’s damage within 18',
    },
    {
      name: 'Hexagon',
      xp: 100,
      hp: 110,
      speed: 58,
      range: 82,
      damage: 13,
      cooldown: 28,
      cost: { B: 2, E: 1 },
      detail: 'Protects allies within 28 from 10% of damage',
    },
  ],
  god: { hp: 320, speed: 125, range: 95, damage: 12, cooldown: 16 },
  ring: { hp: 180, range: 100, damage: 9, cooldown: 20 },
  stance: { Cautious: 20, Balanced: 35, Committed: 60 },
  order: {
    Guard: 'Intercept nearby threats. Keep watch until recalled.',
    Escort: 'Protect a carrier on its journey. Regroup at stops.',
    Scout: 'Report on this area. Withdraw from larger forces.',
    Raid: 'Disrupt a delivery or depot, then return.',
    Secure: 'Clear a perimeter. Guard after 15 s of quiet.',
    Assault: 'Assemble, advance and hold until the target falls.',
    Rally: 'Break contact and regroup at this point.',
  },
  ritual: {
    base: 480,
    per: 27,
    service: 17,
    blocked: 60,
    ai: 20,
    revive: 30,
    immune: 60,
    speed: 55,
    radius: 12,
  },
} as const
export type Objective = keyof typeof military.order
export type Stance = keyof typeof military.stance
export function costOfReturn(c: number, p: number) {
  const q = Math.max(1, Math.floor((40 * c + 99) / 100), Math.floor((12 * p + 99) / 100))
  return { c, p, q, d: military.ritual.base + military.ritual.per * q }
}
// An earlier estimate may not leap over someone who is still approaching.
export function finishes(arrivals: number[], progress = 0) {
  let last = 0
  return arrivals.map(
    (travel, i) => (last = Math.max(last, travel) + military.ritual.service - (i === 0 ? progress : 0)),
  )
}
