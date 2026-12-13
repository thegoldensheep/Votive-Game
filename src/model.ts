import type { Network } from './network'
import type { ScientistCourse } from './university'
export type ID = string
export type Raw = 'O' | 'C' | 'I' | 'R' | 'X' | 'Z' | 'N'
export type Good = Raw | 'Fe' | 'Cu' | 'Ice' | 'Orange' | 'Purple' | 'Lime'
export type Gift = 'gates' | 'scholar' | 'alchemy'
export type Cost = Partial<Record<Good, number>>
export type UpgradeOrder = { key: string; tier: number }
export type DotType = 'worker' | 'faith' | 'military' | 'scientist'
export type Kind = 'god' | 'dot' | 'building' | 'resource' | 'landmark'
export interface Point {
  x: number
  y: number
}
// Persistent permissions are separate from the current, interruptible task.
type SiteWork = { upgrade?: string; tier?: number }
export type AssignmentAction = {
  id: ID
  missing?: string
  completed?: boolean
} & (
  | { kind: 'mine'; resource: ID }
  | ({ kind: 'deliver'; good: Good; target: ID; site?: boolean } & SiteWork)
  | ({ kind: 'haul'; good: Good; source: ID; target: ID; site?: boolean } & SiteWork)
  | ({ kind: 'build'; target: ID } & SiteWork)
  | { kind: 'research'; post: ID; project: string; tier: number }
  | { kind: 'hallDuty'; post: ID }
  | { kind: 'pray'; post: ID }
  | { kind: 'stationDuty'; post: ID }
  | { kind: 'resupply'; post: ID; source: ID; good: Good }
)
export interface AssignmentArea {
  center: Point
  radius: number
  actions: AssignmentAction[]
}
export interface DotAssignment extends AssignmentArea {
  revision: number
  postId?: ID
  activeActionId?: ID
  arriving?: boolean
  lastRun?: number[]
}
export interface Gate {
  entrance: Point
  exit: Point
  enabled: boolean
  active: boolean
}
export interface Task {
  blockedMana?: number
  finishUnit?: true
  quantity?: number
  district?: true
  staging?: 'research' | 'caster'
  route?: ID
  source?: ID
  good?: Good
  kind: 'mine' | 'survey' | 'move' | 'hold' | 'assist' | 'unload' | 'rekindle'
  target?: string
  x?: number
  y?: number
  progress?: number
  returning?: boolean
  manual?: boolean
  resumeAt?: number
  reason?: string
}
export type FaithCourse = 'devotion' | 'contemplation' | 'intercession' | 'rhythm' | 'grace'

export type MilitaryCourse = 'march' | 'masteryArms' | 'sweep' | 'conditioning' | 'armor' | 'rhythmArms' | 'pathfinding' | 'recovery'
export type FieldCourse = 'violetBolt' | 'violetBurst' | 'ray' | 'renewalCircle' | 'swift' | 'battleBlessing'
export type FieldMode = 'balanced' | 'attack' | 'support'
export type Formation = 'shield' | 'assault' | 'spread'
export interface Encounter {
  ruin: ID
  units: ID[]
  support?: ID[]
  formation?: Formation
  escorts?: number[]
  legacy?: boolean
  blessingUntil?: number
  swiftUntil?: number
  engagedAt?: number
}

export interface Training {
  course: string
  reason?: string
  reserved?: boolean // Replacement post claimed while this student is in class.
  progress: number
  post?: ID
  seat?: number
  override?: string
  task?: Task
}

export interface QueuedProject {
  id: string
  tier: number
}

export interface Entity extends Point {
  growth?: import('./growth').Growth
  waitingSince?: Cost
  mission?: string
  keep?: Cost
  minSpace?: Cost
  id: ID
  kind: Kind
  name: string
  owner: ID
  home: ID
  inv: Cost
  r: number
  born: number
  history: string[]
  type: string
  built: boolean
  dead: boolean
  role: string
  angle: number
  status: string
  dotType: DotType
  post?: ID
  seat?: number
  seated?: boolean
  level: number
  task?: Task
  assignment?: DotAssignment
  work: number

  // Energy and rest are in simulation ticks. A missing reserve is full.
  energy?: number
  energyRank?: number
  sleepRank?: number
  infinite?: boolean
  career?: import('./careers').Career
  restPath?: import('./careers').RestPath
  shiftMate?: ID
  advicePin?: ID
  craftStreak?: { site: ID; since: number; last: number }
  conversion?: number
  restResident?: ID
  rest?: number // -1 while walking home, then remaining sleep time
  completedAt?: number

  // Education and local research assignments
  autoAssign?: boolean
  courses?: string[]
  scientistCourses?: ScientistCourse[]
  labNotes?: number
  // The settlement has one active tier per subject, cleared on completion.
  pendingNotes?: Record<string, number>
  teamMode?: 'together' | 'split'
  faithRanks?: Partial<Record<FaithCourse, number>>
  militaryRanks?: Partial<Record<MilitaryCourse, number>>
  fieldSpells?: FieldCourse[]
  autoProjectAt?: number
  autoPaused?: boolean
  temporaryProject?: string
  lastTrade?: 'mining' | 'craft' | 'hauling'
  training?: Training
  branch?: 'industrial' | 'military'
  project?: string
  fallback?: string
  skipProject?: boolean
  skipJunior?: boolean
  projectQueue?: QueuedProject[]
  juniorQueue?: QueuedProject[]
  override?: string

  // Building inventory, production and upgrades
  frontier?: import('./frontier').Frontier
  fit?: 'overdrive' | 'precision' | 'catalytic' | 'vault' | 'depot' | 'waystation' | 'tenement' | 'retreat' | 'logistics'
  dedicated?: Good
  pending?: Good
  improvements?: Record<string, number>
  batch?: number
  productionMode?: 'recovery' | 'conserve' | 'pair'
  heat?: true
  lockedBatch?: import('./production').BatchRecipe
  outputTarget?: { destination: ID; count: number; missing?: true }
  favoredSeam?: true
  order?: { good: Good; count: number; substitute?: boolean; catalytic?: true }
  upgrade?: string
  upgradeQueue?: UpgradeOrder[]
  materials?: Cost
  upgrading?: boolean
  upgraded?: boolean

  // Effects, military expeditions and discoveries
  gathering?: ID
  onDutyAt?: number
  pouch?: Cost
  pouchMode?: Partial<Record<'Purple' | 'Lime', 'preload' | 'return'>>
  fieldMode?: FieldMode
  fieldCooldowns?: Partial<Record<FieldCourse, number>>
  fieldCastAt?: number
  fieldCast?: FieldCourse
  strikeProgress?: number
  strikeAt?: number
  hitAt?: number
  healedAt?: number
  fleetUntil?: number
  hasteUntil?: number
  hp?: number
  crucibleCredit?: number // Highest 16-damage milestone reached at this deposit
  defeated?: boolean
  beacon?: boolean
  unitOrder?: Point & { kind: 'move' | 'patrol' | 'recall'; returning?: boolean }
  deployed?: boolean
  // Individual patrols can still be present in earlier saves.
  patrol?: Point
  patrolReturn?: boolean
  inBattle?: boolean
  returningHome?: boolean
  seen: boolean
  surveyed: boolean
  stock: number
  cap: number
  color?: string
}
export interface Faction {
  work?: import("./campaign").GreatWork
  network?: Network
  age: 1 | 2
  gift?: Gift
  id: string
  name: string
  color: string
  god: ID
  temple: ID
  charge: number
  kindling: number
  coveredBirths?: boolean
  autoSpawn: boolean
  next?: import('./next').Next
  advanceDebt?: number
  prayerWatch?: string
  schoolQueue?: ID[]
  displaced?: {
    homes: ID[]
    jobs: { dot: ID; branch?: Entity['branch']; override?: string }[]
    classes: ID[]
  }
  faithPromptDone?: boolean
  focus?: { key: string; tick: number }[]
  lastSpawn: number | null
  levels: Record<string, number>
  autoIce?: boolean
  cooldowns?: Record<string, number>
  consecration?: Point
  gates?: Gate[]
  redirectedCycle?: number
  formation?: Formation
  crystalReserve?: Cost
  encounter?: Encounter
  loot?: Cost
  ponder: string
  progress: Record<string, number>
}
export interface EventSummary {
  subjects: string
  action: string
  detail?: string
}
export interface HistoryEvent {
  id: ID
  tick: number
  text: string
  target?: ID
  kind: string
  summary?: EventSummary
  group?: ID
}
export interface World {
  campaignTotals?: import('./campaignHistory').CampaignTotals
  version: 4
  revision?: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14
  economy?: import('./economicHistory').EconomicHistory
  milestones?: { legacy?: true; copper?:number; spendable?:number; ascension?:number; sync?:number; victory?:number }
  seed: string
  tick: number
  serial: number
  entities: Record<ID, Entity>
  factions: Record<ID, Faction>
  events: HistoryEvent[]
}
export const player = 'p'
export const dist = (a: Point, b: Point) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2)
export const uid = (w: World) => 'e' + ++w.serial
// All insertions go through spawn. Reloaded worlds have fresh maps and cannot share the cache.
const enumeration = new WeakMap<Record<ID, Entity>, Entity[]>()
export function invalidate(w: World) {
  enumeration.delete(w.entities)
}
export function spawn(w: World, p: Partial<Entity> & Point & { kind: Kind }): Entity {
  const id = p.id ?? uid(w)
  enumeration.delete(w.entities)
  return (w.entities[id] = {
    id,
    name: id,
    owner: '',
    home: '',
    inv: {},
    r: 3,
    dotType: 'worker',
    level: 1,
    work: 0,
    seen: false,
    surveyed: false,
    stock: 0,
    cap: 0,
    born: w.tick,
    history: [],
    type: '',
    built: true,
    dead: false,
    role: 'auto',
    angle: 0,
    status: 'Idle',
    ...p,
  })
}
export function live(w: World, owner?: ID) {
  let all = enumeration.get(w.entities)
  if (!all) enumeration.set(w.entities, (all = Object.values(w.entities)))
  const result: Entity[] = []
  for (const e of all) if (!e.dead && (owner === undefined || e.owner === owner)) result.push(e)
  return result
}
// Persist group membership, never a machine-specific clock. A loaded world
// starts a fresh window and each original event keeps its own link and time.
const opened = new WeakMap<HistoryEvent, number>()
export function recordMilestone(w: World, text: string, id: ID) {
  const work = w.factions.p.work
  if (!work) return
  work.history.unshift({ tick: w.tick, text, id })
  if (work.history.length > 120) work.history.pop()
}
// Informational prayer notices cannot consume a simulation identifier.
// A future worker's berth is derived from its ID, so advancing serial for
// this notification would change trip durations and the opening outcome.
function prayerNoticeId(w: World) {
  const occupied = new Set(w.events.map(e => e.id))
  for (let index = 0; ; index++) {
    const id = 'prayer-' + w.tick + '-' + index
    if (!occupied.has(id) && !w.entities[id]) return id
  }
}
export function log(w: World, text: string, target?: ID, kind = 'info', summary?: EventSummary) {
  if (kind === 'age' && target) recordMilestone(w, text, target)
  const id = kind === 'prayer' ? prayerNoticeId(w) : uid(w)
  const event: HistoryEvent = { id, tick: w.tick, text, target, kind, summary }
  const now = performance.now()
  if (kind !== 'alert' && kind !== 'age') {
    const match = w.events.find((e) =>
      now - (opened.get(e) ?? -Infinity) < 1000 &&
      (summary
        ? e.summary?.subjects === summary.subjects && e.summary.action === summary.action &&
          e.summary.detail === summary.detail
        : !e.summary && e.kind === kind && e.text === text),
    )
    if (match) event.group = match.group ?? match.id
    opened.set(event, match ? opened.get(match)! : now)
  }
  w.events.unshift(event)
  if (w.events.length > 200) w.events.pop()
}
export function move(e: Entity, p: Point, speed = 55, range = 0) {
  const d = dist(e, p)
  if (d <= range + 0.0001) return true
  e.angle = Math.atan2(p.y - e.y, p.x - e.x)
  const s = Math.min(d - range, speed / 20) / d
  e.x += (p.x - e.x) * s
  e.y += (p.y - e.y) * s
  return d - range <= speed / 20
}
