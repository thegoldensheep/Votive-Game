import { Entity, Faction, Good, World, live, log, move } from './model'
import {
  buildings,
  discoveries,
  projectCosts as costs,
  numerals,
  carries,
  cooldowns,
  faithRates,
  prayerSeats,
  scienceRates,
  speeds,
  workRates,
} from './data'

type Track = 'research' | 'ponder'
export interface Project {
  id: string
  name: string
  description: string
  cost: number
  blocked: string
  done: boolean
}

const upgrades: Record<Track, Record<string, { name: string; effect: (rank: number) => string }>> = {
  research: {
    efficiency: {
      name: 'Worker efficiency',
      effect: (i) => workRates[i] + '× mining and construction speed.',
    },
    logistics: { name: 'Worker logistics', effect: (i) => 'Carry ' + carries[i] + ' units per trip.' },
    movement: { name: 'Worker movement', effect: (i) => speeds[i] + '× worker movement speed.' },
    science: {
      name: 'Scientific methods',
      effect: (i) => scienceRates[i] + ' research points/s per scientist.',
    },
  },
  ponder: {
    spawn: { name: 'Divine creation', effect: (i) => cooldowns[i] + 's between dot spawns.' },
    seats: { name: 'Prayer seats', effect: (i) => prayerSeats[i] + ' seats in the temple.' },
  },
}

function project(w: World, kind: Track, id: string): Project | undefined {
  const f = w.factions.p
  const level = f.levels[id] ?? 0
  if (kind === 'research' && Object.hasOwn(discoveries, id)) {
    const { name, description, cost, requires } = discoveries[id]
    const done = level > 0
    const blocked = done
      ? 'Complete'
      : requires && !f.levels[requires]
        ? 'Requires ' + discoveries[requires].name
        : ''
    return { id, name, description, cost, blocked, done }
  }
  const personal = kind === 'ponder' && !Object.hasOwn(upgrades.ponder, id)
  const dot = w.entities[id]
  if (personal) {
    if (!dot || dot.kind !== 'dot' || dot.owner !== f.id || dot.dead || dot.dotType !== 'faith') return
  } else if (!Object.hasOwn(upgrades[kind], id)) return

  const rank = personal ? dot.level - 1 : level
  const prices = costs[kind]
  const done = rank >= prices.length
  const next = Math.min(rank + 1, prices.length)
  const name = personal
    ? dot.name + ' · Faith ' + numerals[next]
    : upgrades[kind][id].name + ' ' + numerals[next - 1]
  const description = personal
    ? '+' + faithRates[next] + ' mana/s and ' + faithRates[next] + ' pondering/s.'
    : upgrades[kind][id].effect(next)
  return { id, name, description, cost: prices[next - 1], done, blocked: done ? 'Fully upgraded' : '' }
}

function hasHall(w: World) {
  return live(w, 'p').some((e) => e.kind === 'building' && e.type === 'hall' && e.built)
}

export function projects(w: World, kind: Track): Project[] {
  const ids =
    kind === 'research'
      ? [...Object.keys(discoveries), ...Object.keys(upgrades.research)]
      : [
          ...Object.keys(upgrades.ponder),
          ...live(w, 'p')
            .filter((e) => e.kind === 'dot' && e.dotType === 'faith')
            .map((e) => e.id),
        ]
  const needsHall = kind === 'research' && !hasHall(w)
  return ids.map((id) => {
    const item = project(w, kind, id)!
    if (needsHall && !item.done) item.blocked = 'Build a Science Hall'
    return item
  })
}

export function specialistType(e: Entity) {
  if (e.kind !== 'building') return
  if (e.type === 'temple') return 'faith'
  if (e.type === 'hall') return 'scientist'
  if (e.type === 'station') return 'military'
}

export function slots(w: World, e: Entity) {
  if (!specialistType(e) || e.dead || e.owner !== 'p' || !e.built) return 0
  return e.type === 'temple' ? prayerSeats[w.factions.p.levels.seats ?? 0] : buildings[e.type].slots
}

function assign(w: World, dot: Entity, post: Entity, seat: number | undefined, confirm: boolean) {
  const role = post && specialistType(post)
  const count = post && slots(w, post)
  if (!role || !count) return 'Choose a completed post'
  if (dot.post) return 'Release this dot from its post first'
  const converting = dot.dotType === 'worker'
  if (!converting && dot.dotType !== role) return 'This dot cannot change specialization'
  const dots = live(w, 'p').filter((e) => e.kind === 'dot')
  const taken = new Set(dots.filter((d) => d.post === post.id).map((d) => d.seat))
  if (seat === undefined) {
    seat = 0
    while (taken.has(seat)) seat++
  }
  if (!Number.isInteger(seat) || seat < 0 || seat >= count || taken.has(seat)) return 'No open seat there'
  if (converting) {
    if (!confirm) return 'Confirm permanent conversion to ' + role
    if (role !== 'faith' && !dots.some((d) => d !== dot && (d.dotType === 'worker' || d.dotType === 'faith')))
      return 'Keep one worker or faith dot to restore mana'
    dot.dotType = role
    dot.level = 1
    dot.history.push('Became a ' + role + ' dot at ' + post.name)
  }
  delete dot.task
  dot.role = role
  dot.post = post.id
  dot.seat = seat
  dot.seated = false
  dot.status = 'Going to ' + post.name
  log(w, dot.name + ' assigned to ' + post.name, dot.id)
  return ''
}

export function cmdProgression(w: World, f: Faction, a: string, p: any): string | undefined {
  if (a === 'assign' || a === 'release') {
    const dot = w.entities[p.actor]
    if (!dot || dot.dead || dot.kind !== 'dot' || dot.owner !== f.id) return 'Choose one of your dots'
    if (a === 'assign') return assign(w, dot, w.entities[p.target], p.seat, p.confirm === true)
    if (!dot.post) return 'This dot has no post'
    delete dot.post
    delete dot.seat
    dot.seated = false
    dot.role = 'idle'
    dot.status = 'Unassigned'
    return ''
  }
  if (a === 'research' || a === 'ponder') {
    if (p.id !== '') {
      const item = projects(w, a).find((item) => item.id === p.id)
      if (!item) return 'Unknown project'
      if (item.blocked) return item.blocked
    }
    f[a] = p.id
    return ''
  }
}

export function maxLevel(id: string) {
  if (Object.hasOwn(discoveries, id)) return 1
  if (Object.hasOwn(upgrades.research, id)) return costs.research.length
  if (Object.hasOwn(upgrades.ponder, id)) return costs.ponder.length
  return 0
}

// Cargo stays with the carrier until it reaches storage, even if the new
// assignment is released while the carrier is still on the way home.
function attend(w: World, dot: Entity, home: Entity, standby: number) {
  if (dot.seated) return
  const cargo = (Object.keys(dot.inv) as Good[]).filter((g) => dot.inv[g])
  if (cargo.length) {
    dot.status = 'Returning cargo'
    if (!move(dot, home, 55, home.r + 3)) return
    for (const g of cargo) home.inv[g] = (home.inv[g] ?? 0) + dot.inv[g]!
    dot.inv = {}
    dot.status = 'Unassigned'
  }
  // Released specialists wait outside the prayer ring, leaving their former
  // seat clear for the next dot.
  if (!dot.post || dot.seat === undefined) {
    const angle = (standby + 1) * Math.PI * (3 - Math.sqrt(5))
    const offset = home.r + 22 + 12 * Math.floor(standby / 18)
    move(dot, { x: home.x + Math.cos(angle) * offset, y: home.y + Math.sin(angle) * offset })
    return
  }
  const post = w.entities[dot.post]
  // Keep occupied seats at stable positions as more prayer seats unlock.
  const angle =
    dot.seat *
    (post.type === 'temple' ? Math.PI * (3 - Math.sqrt(5)) : (2 * Math.PI) / buildings[post.type].slots)
  const offset = post.r + 8
  const point = { x: post.x + Math.cos(angle) * offset, y: post.y + Math.sin(angle) * offset }
  dot.status = 'Going to ' + post.name
  if (!move(dot, point)) return
  dot.seated = true
  dot.status = dot.dotType === 'faith' ? 'Praying' : dot.dotType === 'scientist' ? 'Researching' : 'On duty'
}

function rates(w: World, dots: Entity[]) {
  let mana = 0,
    scientists = 0
  for (const dot of dots) {
    if (dot.kind !== 'dot' || !dot.seated || !dot.post) continue
    if (dot.dotType === 'faith') mana += faithRates[dot.level - 1]
    if (dot.dotType === 'scientist') scientists++
  }
  return { mana, science: scientists * scienceRates[w.factions.p.levels.science ?? 0] }
}
export const manaRate = (w: World) => rates(w, live(w, 'p')).mana
export const scienceRate = (w: World) => rates(w, live(w, 'p')).science

// Simulation is 20 Hz. Half-point rates and flight costs need at most 40
// integer units per point to avoid rounding into an extra tick.
const accrue = (value: number, rate: number) => (Math.round(value * 40) + rate * 2) / 40

function contribute(w: World, kind: Track, rate: number) {
  const f = w.factions.p
  const id = f[kind]
  if (!id || !rate) return
  const item = project(w, kind, id)
  if (!item || item.blocked) return
  f.progress[id] = accrue(f.progress[id] ?? 0, rate)
  if (f.progress[id] < item.cost) return
  const dot = w.entities[id]
  if (kind === 'ponder' && dot?.kind === 'dot') {
    dot.level++
    dot.history.push('Reached faith level ' + numerals[dot.level - 1])
  } else f.levels[id] = (f.levels[id] ?? 0) + 1
  f[kind] = ''
  delete f.progress[id]
  log(w, item.name + ' complete', dot?.id ?? (kind === 'ponder' ? f.temple : undefined), kind)
}

export function tickProgression(w: World) {
  const f = w.factions.p
  const own = live(w, f.id)
  const home = w.entities[f.temple]
  let standby = 0
  for (const e of own) {
    if (e.kind === 'dot' && e.dotType !== 'worker') attend(w, e, home, e.post ? 0 : standby++)
  }
  const { mana, science } = rates(w, own)
  if (mana) f.charge = Math.min(100, accrue(f.charge, mana))
  contribute(w, 'ponder', mana)
  contribute(w, 'research', science)
}
