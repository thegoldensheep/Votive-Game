import type { Entity } from './model'

const prices = {
  fighting: [12, 12],
  magic: [60, 40],
  strength: [20, 80],
  intelligence: [60, 40],
} as const
type Pool = keyof typeof prices
const pools = Object.keys(prices) as Pool[]

// Each purchase raises the next price for its entire pool. Order breaks ties.
const upgrades = {
  attack: ['fighting', 'Attack power', 5],
  hp: ['fighting', 'Maximum HP', 5],
  magic: ['magic', 'Magical attack', 6],
  efficiency: ['magic', 'Shard efficiency', 5],
  defense: ['magic', 'Magical defense and healing', 5],
  mining: ['strength', 'Mining speed', 5],
  carry: ['strength', 'Carrying capacity', 1],
  movement: ['strength', 'Movement speed', 4],
  research: ['intelligence', 'Research speed', 5],
  sleep: ['intelligence', 'Sleep duration', -5],
  energy: ['intelligence', 'Maximum energy', 5],
} as const
type Stat = keyof typeof upgrades
const stats = Object.keys(upgrades) as Stat[]
const levels = ['I', 'II', 'III', 'IV', 'V']
const work = { research: 'intelligence', pray: 'magic', build: 'strength', mine: 'strength' } as const
const events = {
  hit: 'fighting', hurt: 'fighting', damageSpell: 'magic', heal: 'magic', buff: 'magic',
  delivery: 'strength', class: 'intelligence',
} as const
type Counts<K extends string> = Partial<Record<K, number>>
export interface Growth {
  ap: Counts<Pool>
  ranks: Counts<Stat>
  recent: Counts<keyof typeof work | keyof typeof events>
  ticks: Counts<keyof typeof work>
  saved: number // hundredths of a crystal
  active: number // activity ticks since the last infinite-energy spending cycle
  last: Stat[]
}

const state = (d: Entity): Growth =>
  d.growth ??= { ap: {}, ranks: {}, recent: {}, ticks: {}, saved: 0, active: 0, last: [] }

const interval = 300 * 20
const natural = (n: unknown, max = Number.MAX_SAFE_INTEGER) =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
function counters(v: unknown, keys: object, max?: number): v is Record<string, number> {
  return record(v) && Object.entries(v).every(([k, n]) => Object.hasOwn(keys, k) && natural(n, max))
}
export function validGrowth(v: unknown): boolean {
  if (!record(v) || !counters(v.ap, prices) || !counters(v.ranks, upgrades, levels.length) ||
      !counters(v.ticks, work, 19) || !counters(v.recent, { ...work, ...events }) ||
      !natural(v.saved, 99) || !natural(v.active, interval - 1) ||
      !Array.isArray(v.last) || v.last.length > 3) return false
  const { ranks, last } = v
  return last.every((k) => typeof k === 'string' && Object.hasOwn(upgrades, k) &&
    last.filter((s) => s === k).length <= (ranks[k] ?? 0))
}

const rank = (d: Entity, key: Stat) => d.growth?.ranks[key] ?? 0
export function bonus(d: Entity, key: Stat) {
  const value = rank(d, key) * upgrades[key][2]
  return key === 'carry' ? value : 1 + value / 100
}

function add<K extends string>(counts: Counts<K>, key: K) {
  counts[key] = Math.min(Number.MAX_SAFE_INTEGER, (counts[key] ?? 0) + 1)
}

// Keep partial seconds across interruptions, sleep and saves. The caller supplies
// only ticks on which the actual actor contributed to the work.
export function workAP(d: Entity, action: keyof typeof work) {
  if (d.kind !== 'dot' || d.rest !== undefined) return
  const g = state(d)
  add(g.ticks, action)
  if (g.ticks[action]! < 20) return
  g.ticks[action] = 0
  add(g.recent, action)
  add(g.ap, work[action])
}

export function earnAP(d: Entity, action: keyof typeof events) {
  if (d.kind !== 'dot' || d.rest !== undefined) return
  const g = state(d)
  add(g.recent, action)
  add(g.ap, events[action])
  if (action === 'damageSpell') add(g.ap, 'fighting')
}

// Apply after cast eligibility is confirmed. Costs remain whole crystals, even
// when the saving accumulates over many differently priced spells.
export function conserve(d: Entity, count: number) {
  const efficiency = rank(d, 'efficiency')
  if (!efficiency) return count
  const g = state(d)
  const credit = g.saved + count * efficiency * upgrades.efficiency[2]
  g.saved = credit % 100
  return count - Math.floor(credit / 100)
}

function cost(d: Entity, pool: Pool) {
  const [base, increment] = prices[pool]
  const bought = stats.reduce((n, k) => n + (upgrades[k][0] === pool ? rank(d, k) : 0), 0)
  return base + bought * increment
}

function preferences(d: Entity): Counts<Stat> {
  const {
    hit = 0, hurt = 0, damageSpell = 0, heal = 0, buff = 0, pray = 0, delivery = 0,
    mine = 0, build = 0, research = 0,
  } = d.growth?.recent ?? {}
  const role = d.dotType
  const trade = d.career
  const weights: Counts<Stat> = { movement: 1, carry: 1 }
  if (role === 'worker') {
    const total = Math.max(1, mine + build + delivery)
    weights.mining = 1 + 3 * mine / total + Number(trade === 'prospector')
    weights.carry = 1 + (3 * delivery + 2 * build) / total + Number(trade === 'porter')
    weights.movement = 1 + (2 * delivery + 3 * build) / total + Number(trade === 'engineer' || trade === 'artisan')
  }
  if (role === 'military' || role === 'faith') {
    const total = Math.max(1, hit + hurt + damageSpell)
    weights.hp = 1 + 3 * hurt / total + Number(trade === 'sentinel' || trade === 'templar')
    if (role === 'military') weights.attack = 1 + 3 * hit / total + Number(trade === 'vanguard')
  }
  if (role === 'faith') {
    const total = Math.max(1, damageSpell + heal + buff + pray)
    weights.efficiency = 1.25 + (3 * pray + buff + heal + damageSpell) / total + Number(trade === 'devotion')
    weights.magic = 1 + 3 * damageSpell / total + Number(d.fieldMode === 'attack')
    weights.defense = 1 + 3 * (heal + buff) / total + Number(d.fieldMode === 'support' || trade === 'pilgrimage')
  }
  if (role === 'scientist') {
    weights.research = 2 + Number(research > 0) + Number(trade === 'theorist' || trade === 'analyst')
    if (!d.infinite) {
      weights.sleep = 1.75
      weights.energy = 2
    }
  }
  return weights
}

// Use the same ordering for purchases and the read-only inspector preview.
function choice(d: Entity, preview = false) {
  const weights = preferences(d)
  let best: Stat | undefined
  let score = 0
  for (const k of stats) {
    const level = rank(d, k)
    if (!weights[k] || level >= levels.length) continue
    const pool = upgrades[k][0]
    const ap = d.growth?.ap[pool] ?? 0
    const price = cost(d, pool)
    if (ap < price && !preview) continue
    // A funded option always beats a prediction. Otherwise prefer the pool
    // nearest to purchase, then the dot's strongest preference.
    const weight = weights[k]! / (level + 1)
    const value = ap < price ? ap / price + weight / 100 : 2 + weight
    if (value > score) {
      best = k
      score = value
    }
  }
  return best
}

export function spendAP(d: Entity) {
  const g = d.growth
  if (!g) return
  g.last = []
  while (g.last.length < 3) {
    const k = choice(d)
    if (!k) break
    const pool = upgrades[k][0]
    g.ap[pool]! -= cost(d, pool)
    add(g.ranks, k)
    g.last.push(k)
  }
  g.recent = {}
}

export function cycleDue(d: Entity) {
  const g = state(d)
  if (++g.active < interval) return false
  g.active = 0
  return true
}

function gain(k: Stat, n: number) {
  const [, label, step] = upgrades[k]
  return (step > 0 ? '+' : '') + step * n + (k === 'carry' ? '' : '%') + ' ' + label
}

export function growthPanel(d: Entity) {
  const g = d.growth
  const next = choice(d, true)
  const points = pools.map((pool) =>
    '<div><dt>' + pool[0].toUpperCase() + pool.slice(1) + '</dt><dd>' + (g?.ap[pool] ?? 0) + ' AP</dd></div>')
  const gains = stats.filter((k) => g?.last.includes(k)).map((k) => gain(k, g!.last.filter((s) => s === k).length))
  const bonuses = stats.filter((k) => rank(d, k)).map((k) => gain(k, rank(d, k)))
  const when = d.infinite ? 'every 5 active minutes' : 'on waking'
  let meter = ''
  let preview = 'All available upgrades complete'
  if (next) {
    const [pool, label] = upgrades[next]
    const fraction = Math.min(1, (g?.ap[pool] ?? 0) / cost(d, pool))
    meter = '<span class="meter" aria-hidden="true"><i style="width:' + fraction * 100 + '%"></i></span>'
    preview = label + ' ' + levels[rank(d, next)] + ' · ' + (g?.ap[pool] ?? 0) + ' / ' + cost(d, pool) + ' ' + pool + ' AP'
  }
  return `<section><h3>Personal Growth</h3>
    <dl class="growth-ap">${points.join('')}</dl>
    <h4>Likely next upgrade</h4><small>${preview}</small>${meter}
    <small>Buys up to three upgrades automatically ${when}.</small>
    <h4>${d.infinite ? 'Last cycle' : 'Last sleep'}</h4><small>${gains.join(' · ') || 'No upgrades'}</small>
    ${bonuses.length ? '<h4>Personal bonuses</h4><small>' + bonuses.join(' · ') + '</small>' : ''}
  </section>`
}
