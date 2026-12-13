import { totals as campaignTotals } from './campaignHistory'
import { delivered, departed, consumed, payAssembly } from './economicHistory'
import { allowance, contracts, offers, principal, rotateBoard, suppliers, supplierBlocker, validTerms,
  validTrade, type TradeState, type Supplier, type TradeTerms } from './trade'
import { advanceImports, beginImport, validImports } from './imports'
export { offers, contracts, migrateTrade9 } from './trade'
import { dist, live, log, type Cost, type Entity, type Good, type Task as WorkerTask, type World } from './model'
import { collectible, refreshPledges, available, contents, room, spendStock, total } from './production'
import { travelUnit, walkingSeconds } from './gates'
import { effectiveTide } from './tides'
import { assemblyRate, assemblyTicks, castCrew, chamberOrder, patrolForecast, pressRate, pressTicks, restedCourier, returnSpeed, type CrewPicks } from './dispatch'
export { returnSpeed } from './dispatch'
import { earnAP, workAP } from './growth'
import { shipmentClaims } from './logistics'
import { soldierStats } from './military'
import { canBrace, crucibleFight, fightCrucible, milestones, validCrucible } from './crucible'
import { useEnergy } from './energy'
import { goods } from './data'
import { capacity } from './economy'

export const sites = ['exchange', 'reliquary', 'crucible'] as const
export type Site = (typeof sites)[number]
export const districts = {
  exchange: {
    name: 'Exchange',
    type: 'foreign',
    component: 'Living Conduit',
    recipe: { Fe: 8, Lime: 4, Ice: 3 },
    cost: { Fe: 12, Cu: 6 },
    expedition: 'Escort a convoy',
  },
  reliquary: {
    name: 'Reliquary',
    type: 'ruin',
    component: 'Celestial Lens',
    recipe: { Cu: 6, Purple: 4, Ice: 2 },
    cost: { Fe: 16, Cu: 10, Ice: 6 },
    expedition: 'Defeat the guardian',
  },
  crucible: {
    name: 'Crucible',
    type: 'N',
    component: 'Solar Assembly',
    recipe: { Fe: 12, Cu: 6, Orange: 3 },
    cost: { Fe: 16, Cu: 12, Orange: 4, Ice: 8 },
    expedition: 'Secure the deposit',
  },
}
export const doctrines = {
  forge: ['The Eternal Forge', 'Press 20% faster while 2 spare Ice remain after payment. Spend 2 staged Ice to bypass strain on one press.'],
  passage: ['The Great Passage', 'Couriers leaving with at least 120s energy return 50% faster. Charts and express replace this bonus. Open one express return per cycle.'],
  temple: ['The Living Temple', 'Keep 30 mana for 20% faster primary assembly. Station God at home to assemble a second part for 1 mana/s.'],
}
export const hazards = ['Interference', 'Thermal surge', 'Resonance', 'Exhaustion', 'Guardian'] as const
type Tide = { site: Site; kind: (typeof hazards)[number]; start: number; end: number; warded?: boolean; suppressedUntil?: number }
type District = { id: string; open: boolean; cold?: boolean; committed?: boolean }
type Task = 'offer' | 'survey' | 'peace' | 'expedition' | 'contract' | 'supplier' | 'ward' | 'salvage' | 'stage' | 'scout'
export type Mission = {
  protectedCycle?: number
  site: Site
  kind: Task
  cost: Cost
  crew: string[]
  progress: number
  duration: number
  deadline?: number
  ticket?: number
  terms?: TradeTerms
  legacyContract?: true
  supplier?: Supplier
  reward?: Cost
  vow?: boolean
  service?: 'repair' | 'relay' | 'reserve'
  lots?: number
  attackTicks?: number
  legacyCrucible?: true
  braced?: true
  braceTicks?: number
  forecastStart?: number
  forecastEnd?: number
}
export type Part = {
  timing?: PartTiming
  socket?: number
  site: Site
  stage: 'supply' | 'press' | 'return' | 'assembly' | 'installed'
  crew: string[]
  progress: number
  duration: number
  reheating?: boolean
  swift?: boolean
  cost: Cost
}
type PartTiming = {
  paid?: number
  pressed?: number
  arrived?: number
  installed?: number
  shortages: Cost
  rests: number
  restTicks: number
  resting?: boolean
  blockedTicks: number
}
export type CastReport = {
  index: number
  start: number
  end: number
  grand: boolean
  test: boolean
  intervention?: Site
  crosswind?: Site
  parts: Pick<Part, 'site' | 'cost' | 'stage' | 'timing'>[]
}
type Cycle = {
  grand?: true
  start: number
  parts: Part[]
  strain: Site
  crosswind?: Site
  intervention?: Site
  vow?: boolean
  usedGod?: boolean
}
export type GreatWork = TradeState & {
  legacyMastery?: boolean
  lineTrial?: boolean
  deliveries?: { source: string; target: string; ticks: number[] }[]
  blueprint?: 'exchange' | 'survey'
  completed: number
  sites: Record<Site, District>
  synced: boolean
  installed: Site[]
  wonAt?: number
  doctrine?: keyof typeof doctrines
  jobs: Mission[]
  cycle?: Cycle
  cycleIndex: number
  tide?: Tide
  tideIndex: number
  quiet?: boolean
  vows: number
  history: { tick: number; text: string; id: string }[]
  rewards: Cost
  contacted?: boolean
  firstCopper?: boolean
  offerIndex: number
  expires: number
  pressPass?: boolean
  scouted?: Site
  sockets?: number[]
  recovery?: { index: number; until?: number }
  missedCycles?: number
  grandAttempts?: number
  reports?: CastReport[]
}
export function initWork(w: World, legacy = false) {
  const f = w.factions.p
  const site = (key: Site) => {
    const landmark = live(w).find((e) => e.type === districts[key].type)
    return { id: landmark?.id ?? '', open: false }
  }
  const progress: GreatWork = {
    sites: { exchange: site('exchange'), reliquary: site('reliquary'), crucible: site('crucible') },
    completed: 0,
    synced: false,
    installed: [],
    cycleIndex: 0,
    tideIndex: 0,
    jobs: [],
    vows: 0,
    history: [],
    rewards: {},
    offerIndex: 0,
    expires: 0,
  }
  if (legacy) {
    progress.quiet = true
    if (f.age === 2) {
      progress.firstCopper = true
      progress.blueprint = 'exchange'
      progress.sites.reliquary.open = !!w.entities[progress.sites.reliquary.id]?.defeated
    }
  }
  f.work = progress
  return progress
}
export function districtStores(w: World) {
  const work = w.factions.p.work
  if (!work) return []
  return sites
    .filter((s) => work.sites[s].open)
    .map((s) => w.entities[work.sites[s].id])
    .filter(Boolean)
}
export function destination(w: World, site: Site) {
  return w.entities[w.factions.p.work!.sites[site].id]
}
function record(w: World, text: string, site?: Site) {
  const f = w.factions.p,
    a = f.work!,
    id = site ? a.sites[site].id : f.temple
  log(w, text, id, 'age')
}
export const countParts = (a: GreatWork, s: Site) => a.installed.filter((value) => value === s).length
export function need(inv: Cost, cost: Cost): Cost {
  const result: Cost = {}
  for (const g of contents(cost)) if ((cost[g] ?? 0) > (inv[g] ?? 0)) result[g] = cost[g]! - (inv[g] ?? 0)
  return result
}
export function priceTag(cost: Cost) {
  return contents(cost)
    .map((g) => cost[g] + ' ' + goods[g])
    .join(' · ')
}
export function readyCrew(w: World, military = false) {
  return live(w, 'p')
    .filter(
      (d) =>
        d.kind === 'dot' &&
        !d.mission &&
        !d.training &&
        !d.conversion &&
        d.rest === undefined &&
        !d.inBattle &&
        !d.deployed &&
        !d.returningHome &&
        !d.patrol &&
        !d.assignment &&
        !d.task?.manual &&
        !d.task?.route &&
        !d.task?.quantity &&
        (military ? d.dotType === 'military' && d.seated : d.dotType === 'worker' && !d.post && !total(d.inv)),
    )
    .sort((a, b) => (b.energy ?? 6000) - (a.energy ?? 6000))
}
function occupy(site: Site, crew: Entity[]) {
  for (const d of crew) {
    d.mission = site
    delete d.task
    d.seated = false
    d.status = 'Bound for the ' + districts[site].name
  }
  return crew.map((d) => d.id)
}
function release(w: World, order: Mission | Part) {
  endDistrictTrips(w, order.site)
  for (const id of order.crew) {
    const d = w.entities[id]
    delete d.mission
    if (d.dotType === 'military' && d.hp !== undefined && d.hp < soldierStats(w, d).hp) d.returningHome = true
    if (d.rest === undefined) d.status = 'Returning to duty'
  }
  order.crew = []
}
function debit(w:World, inv: Cost, cost: Cost) {
  for (const g of contents(cost)) consumed(w,g,cost[g]!)
  for (const g of contents(cost)) inv[g] = (inv[g] ?? 0) - cost[g]!
}
const isSite = (key: unknown): key is Site => typeof key === 'string' && Object.hasOwn(districts, key)
export function strain(a: GreatWork) {
  // A repeated strain rewards provisioning a diversion instead of always avoiding it.
  return sites[[0, 2, 2, 2, 1, 0, 1][a.cycleIndex % 7]]
}
// Two sockets per district plus two flexible sockets. Never consume a
// shipment that cannot fit, even on a retry after a partially successful cast.
export function fitsSockets(a: GreatWork, batch: readonly Site[]) {
  return a.installed.length + batch.length <= 8 && new Set(batch).size === batch.length &&
    batch.every(isSite) && sites.reduce((n, s) =>
      n + Math.max(0, countParts(a, s) + Number(batch.includes(s)) - 2), 0) <= 2
}
export function castingOptions(a: GreatWork): Site[][] {
  const fits = (batch: Site[]) => fitsSockets(a, batch)
  const pairs = sites.map((skip) => sites.filter((s) => s !== skip)).filter(fits)
  return pairs.length ? pairs : sites.map((site) => [site]).filter(fits)
}
export function forecastCost(w: World, site: Site): Cost {
  return w.factions.p.work!.sites[site].cold ? { Ice: 1 } : { ...districts[site].recipe }
}
export const localCrystal = { exchange: 'Lime', reliquary: 'Purple', crucible: 'Orange' } as const
export function grandCost(site: Site): Cost {
  const price: Cost = { ...districts[site].recipe }
  price[localCrystal[site]]!++
  return price
}
function socketFor(taken: number[], site: Site) {
  const i = sites.indexOf(site)
  return [i, i + 4, 3, 7].find(slot => !taken.includes(slot))!
}
function occupiedSockets(a: GreatWork) {
  if (a.sockets) return [...a.sockets]
  const taken: number[] = []
  for (const site of a.installed) taken.push(socketFor(taken, site))
  return taken
}
// Map and panel share the same reservation order even when a later part arrives first.
export function socketLayout(a: GreatWork, preview: readonly Site[] = []) {
  const occupied = occupiedSockets(a)
  const result = new Map<number, { site: Site; outline: boolean }>()
  occupied.forEach((slot, i) => result.set(slot, { site: a.installed[i], outline: false }))
  if (!a.synced) return result
  const pending = a.cycle ? a.cycle.parts.filter(p => p.stage !== 'installed') :
    fitsSockets(a, preview) ? preview.map(site => ({ site, socket: undefined })) : []
  for (const { site, socket } of pending) {
    const slot = socket ?? socketFor(occupied, site)
    occupied.push(slot)
    result.set(slot, { site, outline: true })
  }
  return result
}
export function previewSites(a: GreatWork, choice?: { batch: string; cycle: number }) {
  const selected = choice?.cycle === a.cycleIndex ? choice.batch : undefined
  if (!selected) return []
  return [...castingOptions(a), [...sites]].find(batch => batch.join('-') === selected) ?? []
}
export function grandProposal(w: World, picks: CrewPicks = {}) {
  const a = w.factions.p.work!
  const crew = castCrew(w, [...sites], picks)
  if (!crew) return
  return {
    op: 'grand' as const, cycle: a.cycleIndex, doctrine: a.doctrine, pass: !!a.pressPass,
    sites: [...sites], targets: sites.map(s => a.sites[s].id), bills: sites.map(grandCost),
    crew: Object.fromEntries(sites.map((s, i) => [s, crew.workers[i].dot.id])),
  }
}
function exactCost(bill: Cost, expected: Cost) {
  return !!bill && typeof bill === 'object' && !Array.isArray(bill) &&
    Object.keys(bill).length === Object.keys(expected).length &&
    contents(expected).every(g => bill[g] === expected[g])
}
export function grandIssue(w: World, proposal?: Record<string, any>): string {
  const a = w.factions.p.work!
  if (!a.synced || !a.doctrine) return 'Synchronize and choose a doctrine first'
  if (a.wonAt || a.cycle || !fitsSockets(a, sites)) return 'Three matching sockets are required'
  if ((a.recovery?.until ?? 0) > w.tick) return 'Protected restaging in progress'
  if (!proposal) return 'Choose three free operators'
  if (proposal.cycle !== a.cycleIndex || proposal.doctrine !== a.doctrine || proposal.pass !== !!a.pressPass)
    return 'The cycle, doctrine or machinery changed. Review the forecast.'
  if (![proposal.sites, proposal.targets, proposal.bills].every(list => Array.isArray(list) && list.length === 3))
    return 'Review the three districts and bills'
  const claims = shipmentClaims(w, live(w, 'p'))
  for (const [i, site] of sites.entries()) {
    const b = destination(w, site), name = districts[site].name, cost = grandCost(site)
    if (proposal.sites[i] !== site || proposal.targets[i] !== b.id || !exactCost(proposal.bills[i], cost))
      return name + ' or its price has changed'
    if (!a.sites[site].open || a.jobs.some(j => j.site === site)) return name + ' is unavailable'
    if (a.sites[site].cold) return 'Reheat the cold part at ' + name + ' first'
    if (guarded(w, site)) return 'Guardian blocks the ' + name
    for (const g of contents(cost)) {
      const short = cost[g]! + claims.outgoing(b, g) - (b.inv[g] ?? 0)
      if (short > 0) return name + ' needs ' + short + ' more uncommitted ' + goods[g]
    }
  }
  const free = new Set(readyCrew(w).map(d => d.id))
  if (!proposal.crew || typeof proposal.crew !== 'object' || Array.isArray(proposal.crew) ||
      Object.keys(proposal.crew).length !== 3 || !sites.every(s => free.delete(proposal.crew[s])))
    return 'Choose three distinct free operators with empty cargo'
  return ''
}
// Reserve the sockets of components currently abroad when offering future charts.
export function scoutable(a: GreatWork, site: Site) {
  if (!a.synced || a.wonAt || a.cycle?.parts.some((p) => p.site === site)) return false
  const pending = a.cycle?.parts.filter((p) => p.stage !== 'installed').map((p) => p.site) ?? []
  const installed = [...a.installed, ...pending]
  return installed.length < 8 && castingOptions({ ...a, installed }).some((pair) => pair.includes(site))
}
function chartUseful(a: GreatWork, site: Site) {
  // A chart already attached to this cast can still be used until arrival.
  return a.cycle?.parts.some((p) => p.site === site && abroad(p)) ||
    (a.synced && !a.wonAt && castingOptions(a).some((pair) => pair.includes(site)))
}
const abroad = (p: Part) => p.stage === 'supply' || p.stage === 'press' || p.stage === 'return'
export function interventionAllowed(a: GreatWork, p: Part) {
  if (!a.cycle || a.cycle.intervention || !a.doctrine || p.stage === 'installed') return false
  if (a.doctrine === 'passage') return abroad(p)
  if (a.doctrine === 'forge') return p.duration === 1100 && (p.stage === 'supply' || p.stage === 'press')
  return true
}
function currentPatrol(j: Mission, t: Tide | undefined, tick: number) {
  return !!t && !t.warded && t.suppressedUntil !== t.end && t.end > tick && j.site === t.site &&
    j.forecastStart === t.start && j.forecastEnd === t.end
}
function clearObsoleteOrders(w: World, a: GreatWork) {
  if (a.scouted && !chartUseful(a, a.scouted)) delete a.scouted
  for (const j of a.jobs.slice()) {
    const stalePatrol = j.kind === 'ward' && !currentPatrol(j, a.tide, w.tick)
    const staleScout = j.kind === 'scout' && !chartUseful(a, j.site)
    if (!stalePatrol && !staleScout) continue
    release(w, j)
    a.jobs.splice(a.jobs.indexOf(j), 1)
  }
}
export function migrateCampaign9(w: World) {
  const a = w.factions.p.work
  if (!a || !Array.isArray(a.jobs) || !Array.isArray(a.installed)) return
  const t = a.tide
  for (const j of a.jobs) {
    if ((j.kind === 'peace' || j.kind === 'expedition') && isSite(j.site) && a.sites?.[j.site])
      a.sites[j.site].committed = true
    if (j.kind !== 'ward' || !t || t.warded || j.site !== t.site || t.end <= w.tick) continue
    j.forecastStart = t.start
    j.forecastEnd = t.end
  }
  clearObsoleteOrders(w, a)
}
export function migrateCombat9(w: World) {
  const a = w.factions.p.work
  if (!a || !Array.isArray(a.jobs)) return
  const job = a.jobs.find(j => j && crucibleFight(j))
  const site = w.entities[a.sites?.crucible?.id]
  if (job && site) {
    job.legacyCrucible = true
    site.crucibleCredit = milestones(job.progress)
  }
}

export function siteChangeIssue(w: World, site: Site, target?: Entity) {
  const f = w.factions.p, a = f.work!, current = destination(w, site)
  if (!target?.seen || target.dead || target.type !== districts[site].type)
    return 'Discover a matching site first'
  if (a.sites[site].open || a.sites[site].committed) return 'The district location is permanent'
  if (a.jobs.some(j => j.site === site) || f.encounter?.ruin === current.id || f.encounter?.ruin === target.id)
    return 'Finish the current district order or challenge'
  if (total(current.inv) || live(w, 'p').some(d => d.task?.district && d.task.target === current.id))
    return 'Finish using deliveries at this site first'
  return ''
}
// The payment preview releases only the shortfall at the named store.
// Rebuild prior pledges on a private copy before testing the full price.
export function wardRelease(w: World, id: string) {
  const b=w.entities[id]
  if (!b?.keep || b.frontier || !b.built || b.dead || b.owner!=='p' ||
      !['temple','storehouse'].includes(b.type)) return
  const after={...b.keep}
  const before={...b.keep}
  const quote:Cost={}
  for (const g of ['Ice','Cu'] as const) {
    const short=Math.max(0,2-live(w,'p').reduce((n,e)=>n+available(e,g),0))
    if (!short) continue
    const floor=before[g]??0
    const next=Math.min(floor,b.inv[g]??0)-short
    if(next<0) return
    quote[g]=floor-next
    if(next===0) delete after[g]
    else after[g]=next
  }
  if(!total(quote)) return
  const test=structuredClone(w)
  test.entities[id].keep=after
  refreshPledges(test)
  if(!spendStock(test,{Ice:2,Cu:2})) return
  return {id,before,after,quote}
}

export function cmdWork(w: World, p: Record<string, any>): string {
  const f = w.factions.p,
    a = f.work!,
    op = p.op,
    site = p.site as Site
  const busy = (s: Site) => a.jobs.some((j) => j.site === s) || a.cycle?.parts.some((part) => part.site === s)
  function start(
    s: Site,
    kind: Task,
    cost: Cost,
    duration: number,
    count = 1,
    army = false,
    extra: Partial<Mission> = {},
  ) {
    if (busy(s)) return 'This district is already committed'
    const free = readyCrew(w, army)
    let crew = free.slice(0, count)
    if ((kind==='survey'||kind==='offer') && p.crew!==undefined) {
      if (!Array.isArray(p.crew)||p.crew.length!==count||new Set(p.crew).size!==count||
          !p.crew.every((id:unknown)=>free.some(d=>d.id===id))) return 'Review the available crew again'
      crew=p.crew.map((id:string)=>w.entities[id])
    }
    if (crew.length < count)
      return army
        ? 'Recall and seat ' + count + ' available soldiers'
        : 'Need ' + count + ' free workers with empty cargo. Finish deliveries or clear an assignment.'
    if (kind === 'peace' || kind === 'expedition') a.sites[s].committed = true
    a.jobs.push({ site: s, kind, cost, crew: occupy(s, crew), progress: 0, duration: duration * 20, ...extra })
    return ''
  }
  if (op === 'brace') {
    const j = a.jobs.find(crucibleFight)
    if (site !== 'crucible' || !j || !canBrace(j)) return 'Brace during the two-second pulse warning'
    j.braced = true
    j.braceTicks = 20
    return ''
  }
  if (op === 'ack') {
    delete a.quiet
    return ''
  }
  if (op === 'relieve' && isSite(site)) {
    const task = a.jobs.find((j) => j.site === site) ?? a.cycle?.parts.find((pt) => pt.site === site)
    if (task && 'protectedCycle' in task && task.protectedCycle !== undefined) return 'This restaging pass is for the original courier'
    if (!task || !task.crew.length || ('stage' in task && task.stage === 'return'))
      return 'This crew cannot transfer its work'
    const index = task.crew.indexOf(p.actor)
    if (index < 0 || w.entities[p.actor].dotType !== 'worker') return 'Select a civilian on this duty'
    const replacement = readyCrew(w).find((d) => d.id === p.replacement)
    if (!replacement) return 'The suggested replacement is no longer free'
    const previous = w.entities[p.actor]
    delete previous.mission
    if (previous.rest === undefined) previous.status = 'Returning to duty'
    task.crew[index] = occupy(site, [replacement])[0]
    log(w, replacement.name + ' relieved ' + previous.name + ' at the ' + districts[site].name, replacement.id)
    return ''
  }
  if (op === 'cancel') {
    const job = a.jobs.find((j) => j.site === site)
    if (!job) return 'Order already finished'
    release(w, job)
    a.jobs.splice(a.jobs.indexOf(job), 1)
    return ''
  }
  if (op === 'offer' || op === 'survey') {
    if (a.blueprint || a.jobs.some((j) => ['offer', 'survey'].includes(j.kind))) return 'First Offering already chosen'
    if (live(w, 'p').filter((d) => d.kind === 'dot').length < 3) return 'Create three dots first'
    return op === 'offer' ? start('exchange', op, { Fe: 4 }, 0) : start('reliquary', op, {}, 45, 2)
  }
  if (!a.blueprint) return 'Complete the First Offering'
  if (op === 'favor') {
    const j = a.jobs.find(j => j.kind === 'contract')
    if (!j?.terms || j.ticket !== p.ticket || j.terms.slot !== p.index || j.deadline !== p.deadline)
      return 'Choose the current contract and deadline'
    const saved = j.ticket === a.offerIndex ? a.accepted?.[j.terms.slot] : undefined
    if (!a.favor || j.vow || j.terms.extended || saved?.spent || w.tick > j.deadline!)
      return 'A favor can only extend a live ordinary contract once'
    j.deadline! += allowance
    j.terms.extended = true
    if (saved) saved.spent = true
    delete a.favor
    record(w, 'Temple favor · ' + j.terms.name + ' extended by 20s', j.site)
    return ''
  }
  if (op === 'contract') {
    if (![0, 1].includes(p.index) || (p.ticket !== undefined && p.ticket !== a.offerIndex))
      return 'Choose a current contract'
    const index = p.index as 0 | 1
    const c = offers(w)[index]
    if (p.quote !== undefined && p.quote !== c.quote) return 'Choose a current contract'
    const deadline = p.vow ? c.vowDeadline : c.deadline
    if (deadline <= w.tick) return 'That deadline has passed'
    if (a.jobs.some((j) => j.kind === 'contract')) return 'Finish your active contract'
    const error = start(
      c.site,
      'contract',
      c.cost,
      c.serviceSeconds,
      1,
      false,
      {
        service: c.service,
        lots: c.service === 'relay' ? 3 : undefined,
        ticket: a.offerIndex,
        terms: { name: c.name, slot: index, start: c.start, bonus: c.bonus },
        deadline,
        reward: c.reward,
        vow: !!p.vow,
      },
    )
    if (!error) {
      ;(a.quoteStarts ??= {})[index] ??= w.tick
      ;(a.accepted ??= {})[index] ??= {
        name: c.name, site: c.site, serviceSeconds: c.serviceSeconds, bonus: c.bonus,
      }
    }
    return error
  }
  if (op === 'salvage') return start('reliquary', 'salvage', {}, 75, 2, false, { reward: { Fe: 4, Cu: 1 } })
  if (f.age !== 2) return 'Enter Awakening first'
  if (op === 'supplier') {
    const key = p.supplier as Supplier
    if (typeof key !== 'string' || !Object.hasOwn(suppliers, key)) return 'Choose a supplier'
    return supplierBlocker(a, key) ||
      start('exchange', 'supplier', { ...suppliers[key].cost }, 0, 1, false, { supplier: key })
  }
  if (op === 'site' && isSite(site)) {
    const target = typeof p.target === 'string' ? w.entities[p.target] : undefined
    const issue = siteChangeIssue(w, site, target)
    if (issue || !target) return issue
    a.sites[site].id = target.id
    log(w, districts[site].name + ' site selected', target.id)
    return ''
  }
  if (op === 'found' && isSite(site)) {
    if (p.target !== undefined && p.target !== a.sites[site].id) return 'Review the new district location'
    if (a.sites[site].open) return 'District already connected'
    if (site === 'reliquary' && f.encounter?.ruin === a.sites[site].id) return 'Finish the guardian challenge'
    if (p.path === 'peace') {
      if (
        !live(w, 'p').some(
          (d) => d.dotType === 'scientist' && d.seated && d.post && w.entities[d.post]?.type === 'hall',
        )
      )
        return 'Seat a scientist to supervise construction'
      return start(site, 'peace', { ...districts[site].cost }, 90)
    }
    if (p.path === 'expedition') {
      if (site === 'reliquary') {
        if (!destination(w, site).defeated) return 'Defeat the local guardian first'
        if (busy(site)) return 'District already in use'
        connect(w, site)
        return ''
      }
      return start(site, 'expedition', {}, site === 'crucible' ? 36 : 60, site === 'crucible' ? 4 : 2, true)
    }
  }
  if (op === 'ward' && a.tide && !a.tide.warded) {
    const t = a.tide
    if (w.tick >= t.end || (p.forecast !== undefined && p.forecast !== t.start))
      return 'This forecast has ended'
    if (p.path === 'expedition') {
      const { error } = patrolForecast(w, t.site, t.end)
      if (error) return error
      return start(t.site, 'ward', {}, 25, 2, true, { forecastStart: t.start, forecastEnd: t.end })
    }
    if (t.suppressedUntil !== undefined) return 'Already suppressed once this tide'
    if (p.early === true && w.tick >= t.start) return 'Full protection requires an early ward'
    if (p.release !== undefined) {
      const release=typeof p.release?.id==='string' && wardRelease(w,p.release.id)
      if (!release || p.forecast!==t.start || p.early!==(w.tick<t.start) ||
          JSON.stringify(release)!==JSON.stringify(p.release)) return 'Review protected ward stock again'
      const store=w.entities[release.id]
      store.keep=release.after
      refreshPledges(w)
      if (!spendStock(w,{Ice:2,Cu:2})) {
        store.keep=release.before
        refreshPledges(w)
        return 'Ward payment changed'
      }
      log(w,store.name+' · Ward paid · Keep now '+(release.after.Ice??0)+' Ice, '+(release.after.Cu??0)+' copper',store.id)
    } else if (!spendStock(w, { Ice: 2, Cu: 2 })) return 'Need 2 Pure Ice and 2 copper'
    if (w.tick < t.start) t.warded = true
    else t.suppressedUntil = Math.min(t.end, w.tick + 300)
    clearObsoleteOrders(w, a)
    return ''
  }
  if (op === 'discardChart' && a.scouted && site === a.scouted) {
    delete a.scouted
    return ''
  }
  if (op === 'scout' && isSite(site)) {
    if (!scoutable(a, site)) return 'Choose a district with an available socket'
    if (a.scouted || a.jobs.some((j) => j.kind === 'scout')) return 'Use your charted return first'
    return start(site, 'scout', {}, 35, 2, true)
  }
  if (op === 'stage' && isSite(site) && a.sites[site].open) {
    if (p.grand && (!a.synced || !a.doctrine || a.sites[site].cold || !fitsSockets(a, sites)))
      return 'A Grand Cast requires a warm press and three matching sockets'
    const cost = p.grand ? grandCost(site) : forecastCost(w, site)
    if (!total(need(destination(w, site).inv, cost))) return 'Already supplied'
    return start(site, 'stage', cost, 0)
  }
  if (op === 'restage' && isSite(site)) {
    const miss = a.recovery
    if (a.cycle || !miss || miss.index !== p.cycle || miss.until !== undefined)
      return 'No unused restaging window for that cycle'
    if (!a.sites[site].cold || (destination(w, site).inv.Ice ?? 0) >= 1)
      return 'Choose a cold district that needs Ice'
    const issue = start(site, 'stage', { Ice: 1 }, 0, 1, false, { protectedCycle: miss.index })
    if (issue) return issue
    miss.until = w.tick + 600
    campaignTotals(w).recoveryTicks += 600
    record(w, 'Protected restaging · one Ice courier · casting paused 30s', site)
    return ''
  }
  if (
    op === 'doctrine' &&
    a.synced &&
    !a.doctrine &&
    p.confirm === true &&
    typeof p.doctrine === 'string' &&
    Object.hasOwn(doctrines, p.doctrine)
  ) {
    a.doctrine = p.doctrine as keyof typeof doctrines
    record(w, 'Convergence · ' + doctrines[a.doctrine!][0])
    return ''
  }
  if (op === 'cycle' || op === 'grand') {
    const grand = op === 'grand'
    if (a.cycle || a.wonAt) return 'Cycle unavailable'
    if ((a.recovery?.until ?? 0) > w.tick) return 'Protected restaging in progress'
    if (!sites.every((s) => a.sites[s].open)) return 'Connect all three districts'
    if (a.synced && !a.doctrine) return 'Choose a doctrine'
    if (grand) {
      const issue = grandIssue(w, p)
      if (issue) return issue
    } else if (
      !Array.isArray(p.sites) ||
      !castingOptions(a).some((batch) => batch.length === p.sites.length && batch.every((s) => p.sites.includes(s)))
    )
      return 'Select different districts with matching sockets'
    if (p.sites.some(busy)) return 'Finish the selected districts’ current orders'
    const plan = castCrew(w, p.sites, p.crew)
    if (!plan) return 'Choose a different free worker with empty cargo for each press'
    const slow = strain(a)
    const slots = socketLayout(a, p.sites)
    const parts: Part[] = p.sites.map((s: Site, i: number) => ({
      site: s,
      socket: [...slots].find(([, slot]) => slot.outline && slot.site === s)?.[0],
      crew: occupy(s, [plan.workers[i].dot]),
      cost: grand ? grandCost(s) : forecastCost(w, s),
      progress: 0,
      stage: grand ? 'press' : 'supply',
      timing: { ...emptyTiming(), paid: grand ? w.tick : undefined },
      reheating: !!a.sites[s].cold,
      duration: pressTicks(a, s),
    }))
    if (grand) {
      for (const part of parts) {
        endDistrictTrips(w, part.site)
        debit(w,destination(w, part.site).inv, part.cost)
      }
      a.grandAttempts = (a.grandAttempts ?? 0) + 1
    }
    if (a.pressPass && parts.some((part) => part.site === slow && !part.reheating)) {
      delete a.pressPass
      record(w, 'Restored machinery · strain bypassed', slow)
    }
    delete a.recovery
    a.cycle = { start: w.tick, parts, strain: slow, vow: !!p.vow, grand: grand || undefined }
    a.cycleIndex++
    record(
      w,
      (grand ? 'Grand Cast paid' : a.synced ? 'Casting' : 'Synchronization') + ' · ' + parts.map((part) => districts[part.site].name).join(' + '),
    )
    return ''
  }
  if (op === 'intervene' && isSite(site) && a.cycle && !a.cycle.intervention && a.doctrine) {
    const part = a.cycle.parts.find((t) => t.site === site && t.stage !== 'installed')
    if (p.cycle !== undefined && p.cycle !== a.cycleIndex) return 'That cycle has ended'
    if (!part || !interventionAllowed(a, part)) return 'This intervention can no longer help here'
    if (a.doctrine === 'forge') {
      const inv = destination(w, site).inv
      if (part.duration !== 1100 || !['press', 'supply'].includes(part.stage)) return 'Select the strained press'
      const claimed = shipmentClaims(w, live(w, 'p')).outgoing(destination(w, site), 'Ice')
      if ((inv.Ice ?? 0) < claimed + 2 + (part.stage === 'supply' ? (part.cost.Ice ?? 0) : 0))
        return 'Stage two extra Ice at this district'
      inv.Ice! -= 2
      consumed(w,'Ice',2)
      campaignTotals(w).ice+=2
      part.duration = 800
    }
    if (a.doctrine === 'temple') {
      const god = w.entities[f.god],
        home = w.entities[f.temple]
      if (dist(god, home) > 65) return 'Bring God within 65 units of home'
      god.task = { kind: 'hold', manual: true }
      god.status = 'Tending the Great Work'
      a.cycle.usedGod = true
    }
    a.cycle.intervention = site
    return ''
  }
  return 'Unavailable Great Work order'
}
function connect(w: World, s: Site) {
  const a = w.factions.p.work!
  a.sites[s].open = true
  if (!a.accepted && (s === 'exchange' || a.suppliers?.astral)) delete a.quoteStarts
  record(w, districts[s].name + ' connected', s)
}
export function activeTide(w: World) {
  return effectiveTide(w.factions.p, w.tick)
}
export function sourceFor(w: World, from: Entity, g: Good, priority = false, taken?: Map<Entity, number>) {
  let source: Entity | undefined
  for (const b of live(w, 'p'))
    if ((priority ? collectible : available)(b, g) > (taken?.get(b) ?? 0) &&
      (!source || walkingSeconds(w, from, b) < walkingSeconds(w, from, source))) source = b
  return source
}

const pledgedOrder = (o: Mission | Part) => 'kind' in o && (o.kind === 'contract' || o.kind === 'offer')
// Only a delivery to the pledge's own district can draw committed stock.
// collectible() continues to enforce the player's Keep floor.
export function ownsPledge(w: World, target: Entity) {
  const a = w.factions.p.work
  const job = a?.jobs.find(pledgedOrder)
  return !!job && destination(w, job.site) === target
}
const reserveMet = (w: World, o: Mission | Part) =>
  !('service' in o && o.service === 'reserve') || live(w, 'p').reduce((n, b) => n + collectible(b, 'Fe'), 0) >= 6
const guarded = (w: World, site: Site) => {
  const tide = activeTide(w)
  return tide?.kind === 'Guardian' && tide.site === site
}

// The courier owns its cargo. The economy planner accounts separately for
// other trips, including those requested by a player-defined supply line.
export function districtNeeds(w: World) {
  const requests: { target: Entity; good: Good; amount: number; priority: boolean }[] = []
  const a = w.factions.p.work
  if (!a) return requests
  for (const o of [...a.jobs, ...(a.cycle?.parts ?? [])]) {
    if (('stage' in o && o.stage !== 'supply') || guarded(w, o.site) || !reserveMet(w, o)) continue
    const target = destination(w, o.site)
    const cargo = w.entities[o.crew[0]].inv
    const space = 100 - total(target.inv) - total(cargo)
    for (const good of contents(o.cost)) {
      const amount = Math.min(space, o.cost[good]! - (target.inv[good] ?? 0) - (cargo[good] ?? 0))
      if (amount > 0) requests.push({ target, good, amount, priority: pledgedOrder(o) || 'stage' in o })
    }
  }
  return requests
}

function endDistrictTrips(w: World, site: Site) {
  const target = destination(w, site)
  for (const d of live(w, 'p')) {
    if (!d.task?.district || d.task.target !== target.id) continue
    delete d.task
    if (d.rest === undefined) d.status = 'District order ended · returning to duty'
  }
}

// A newly connected supply line can use the same order as an active courier.
// Only the courier's actual cargo is promised to the district.
export function courierCargo(w: World, target: Entity): Cost {
  const a = w.factions.p.work
  if (!a) return {}
  const site = sites.find((s) => a.sites[s].id === target.id)
  const order = a.jobs.find((o) => o.site === site) ??
    a.cycle?.parts.find((p) => p.site === site && p.stage === 'supply')
  return order ? w.entities[order.crew[0]].inv : {}
}

export function driveDistrict(
  w: World, d: Entity, t: WorkerTask, limit: number, dock: (w: World, u: Entity, b: Entity) => boolean,
) {
  function done(status: string) {
    delete d.task
    d.status = status
  }
  const a = w.factions.p.work
  const site = a && sites.find((s) => a.sites[s].id === t.target)
  if (!site) return done('District order ended')
  if (guarded(w, site)) {
    d.status = 'Route blocked by guardian'
    return
  }
  const g = t.good!
  const request = districtNeeds(w).find((r) => r.target.id === t.target && r.good === g)
  if (!request) return done('District shipment no longer needed')
  const amount = Math.min(request.amount, t.quantity!)
  const name = districts[site].name
  if (t.source) {
    const from = w.entities[t.source]
    const stock = ownsPledge(w, request.target) ? collectible : available
    const n = Math.min(amount, limit - total(d.inv), from ? stock(from, g) : 0)
    if (n <= 0) return done('Waiting for available stock')
    d.status = 'Fetching ' + goods[g] + ' for ' + name
    if (!dock(w, d, from)) return
    from.inv[g]! -= n
    departed(w, from, g, n)
    d.inv[g] = (d.inv[g] ?? 0) + n
    t.quantity = n
    delete t.source
    refreshPledges(w)
    return
  }
  const n = Math.min(amount, d.inv[g] ?? 0)
  if (!n) return done('Shipment unavailable')
  d.status = 'Delivering ' + goods[g] + ' to ' + name
  if (!dock(w, d, request.target)) return
  delivered(w,request.target,g,n)
  const stock = request.target.inv
  stock[g] = (stock[g] ?? 0) + n
  d.inv[g]! -= n
  if (!d.inv[g]) delete d.inv[g]
  refreshPledges(w)
  earnAP(d, 'delivery')
  done('Delivered ' + goods[g] + ' to ' + name)
}

function travel(w: World, d: Entity, to: Entity, status: string, speed = 55) {
  d.status = status
  useEnergy(d)
  return travelUnit(w, d, to, speed, to.r + d.r)
}
// A courier never draws from a remote inventory. Pickups and deposits occur at contact.
function supply(w: World, o: Part | Mission) {
  const site = destination(w, o.site),
    d = w.entities[o.crew[0]]
  if (d.rest !== undefined) return false
  const miss = w.factions.p.work?.recovery
  const protectedTrip = 'kind' in o && o.kind === 'stage' && miss && miss.index === o.protectedCycle &&
    (miss.until ?? 0) >= w.tick
  if (guarded(w, o.site) && d.dotType !== 'military' && !protectedTrip) {
    d.status = 'Route blocked by guardian'
    return false
  }
  const missing = need(site.inv, o.cost)
  const cargo = contents(d.inv).find((g) => d.inv[g])
  if (cargo) {
    if (!travel(w, d, site, 'Delivering ' + goods[cargo] + ' to ' + districts[o.site].name)) return false
    if (total(site.inv) + d.inv[cargo]! > 100) {
      d.status = 'District storage full'
      return false
    }
    site.inv[cargo] = (site.inv[cargo] ?? 0) + d.inv[cargo]!
    delivered(w,site,cargo,d.inv[cargo]!)
    delete d.inv[cargo]
    earnAP(d, 'delivery')
    // A zero-service recovery order can finish on the final protected tick.
    return !!protectedTrip && !total(need(site.inv, o.cost))
  }
  if (total(missing)) {
    const shipments = shipmentClaims(w, live(w, 'p'))
    const space = 100 - total(site.inv) - shipments.volume(site)
    const priority = pledgedOrder(o)
    for (const g of contents(missing)) {
      const amount = Math.min(space, missing[g]! - shipments.incoming(site, g))
      if (amount <= 0) continue
      const b = sourceFor(w, d, g, priority)
      if (!b) continue
      if (travel(w, d, b, 'Collecting ' + goods[g] + ' at ' + b.name)) {
        const n = Math.min(amount, (priority ? collectible : available)(b, g), capacity(w, d))
        b.inv[g]! -= n
        departed(w, b, g, n)
        d.inv[g] = n
      }
      return false
    }
    d.status = total(site.inv) >= 100 ? 'District storage full' : 'Waiting for ' + priceTag(missing)
    return false
  }
  return o.crew
    .map((id) => {
      const member = w.entities[id]
      return member.rest === undefined && travel(w, member, site, 'Working at ' + districts[o.site].name)
    })
    .every(Boolean)
}
function honor(w: World) {
  const a = w.factions.p.work!
  a.vows++
  a.favor = true
  record(w, 'Vow fulfilled · Star ' + a.vows)
}
function advanceJobs(w: World, a: GreatWork) {
  for (const j of [...a.jobs]) {
    const site = destination(w, j.site)
    if (crucibleFight(j) && !j.legacyCrucible && j.crew.some(id => w.entities[id].rest !== undefined)) {
      release(w, j)
      a.jobs.splice(a.jobs.indexOf(j), 1)
      record(w, 'Crucible expedition exhausted · rest and retry', j.site)
      continue
    }
    const late = j.deadline !== undefined && w.tick > j.deadline
    if (!late) {
      if (!reserveMet(w, j)) {
        w.entities[j.crew[0]].status = 'Keep 6 unreserved iron at home to continue'
        continue
      }
      if (!supply(w, j)) continue
      if (
        j.kind === 'peace' &&
        !live(w, 'p').some(
          (d) => d.dotType === 'scientist' && d.seated && d.post && w.entities[d.post]?.type === 'hall',
        )
      ) {
        w.entities[j.crew[0]].status = 'Waiting for a seated scientist'
        continue
      }
      const fast = j.crew.some((id) => ['engineer', 'ranger'].includes(w.entities[id].career ?? ''))
      if (crucibleFight(j)) {
        if (!fightCrucible(w, site, j)) {
          release(w, j)
          a.jobs.splice(a.jobs.indexOf(j), 1)
          record(w, 'Crucible guardian repelled the expedition · recover and retry', j.site)
          continue
        }
      } else {
        if (j.kind === 'peace' || j.service === 'repair') workAP(w.entities[j.crew[0]], 'build')
        j.progress += fast ? 1.25 : 1
      }
      if (j.progress < j.duration) continue
      if (j.kind !== 'stage') debit(w,site.inv, j.cost)
      if (j.service === 'relay' && j.lots! > 1) {
        j.lots = j.lots! - 1
        j.progress = 0
        continue
      }
      if (j.service === 'repair') a.pressPass = true
      if (j.kind === 'scout') {
        a.scouted = j.site
        record(w, 'Return route charted · ' + districts[j.site].name, j.site)
      } else if (j.kind === 'peace' || j.kind === 'expedition') connect(w, j.site)
      else if (j.kind === 'ward' && currentPatrol(j, a.tide, w.tick)) a.tide!.warded = true
      else if (j.kind === 'offer' || j.kind === 'survey') {
        a.blueprint = j.kind === 'offer' ? 'exchange' : 'survey'
        a.expires = w.tick + 3600
        record(w, 'The First Offering · ' + (j.kind === 'offer' ? 'Trade agreement' : 'Salvaged blueprint'), j.site)
      }
      if (j.kind === 'supplier') {
        const key = j.supplier!
        const partner = suppliers[key]
        ;(a.suppliers ??= {})[key] = true
        if (!a.accepted) delete a.quoteStarts
        record(w, partner.name + ' · ' + partner.good + ' contracts unlocked', j.site)
      }
      if (j.kind === 'contract') {
        campaignTotals(w).contracts++
        if (j.site === 'exchange' && a.sites.exchange.open)
          a.exchangeContracts = (a.exchangeContracts ?? 0) + 1
        a.lastExport = principal(j.cost)
        if (j.terms?.extended && w.tick > j.deadline! - allowance)
          record(w, 'Temple favor saved ' + j.terms.name + ' · ' + priceTag(j.reward!), j.site)
        // Timed rotation may have already retired the accepted board.
        if (j.ticket === a.offerIndex) rotateBoard(a, w.tick)
      }
      if (!['stage', 'ward', 'scout', 'supplier'].includes(j.kind)) a.completed++
      const quote = j.terms && contracts.find(c => c.name === j.terms!.name)
      if (quote?.supplier) beginImport(w, j)
      else if (j.reward && (j.kind !== 'contract' || j.legacyContract || quote)) {
        for (const g of contents(j.reward)) a.rewards[g] = (a.rewards[g] ?? 0) + j.reward[g]!
      }
      if (j.vow) honor(w)
      if (j.kind === 'stage' || j.kind === 'contract' || j.kind === 'salvage')
        record(
          w,
          districts[j.site].name + ' · ' + (j.reward ? 'Earned ' + priceTag(j.reward) : 'Materials staged'),
          j.site,
        )
    } else record(w, 'Contract expired · supplies remain at the ' + districts[j.site].name, j.site)
    release(w, j)
    a.jobs.splice(a.jobs.indexOf(j), 1)
  }
  if (total(a.rewards))
    for (const b of live(w, 'p')) {
      if (b.frontier || (b.type !== 'temple' && b.type !== 'storehouse')) continue
      for (const g of contents(a.rewards)) {
        const n = Math.min(room(b, g), a.rewards[g]!)
        if (n) {
          b.inv[g] = (b.inv[g] ?? 0) + n
          delivered(w,b,g,n)
          a.rewards[g]! -= n
        }
        if (!a.rewards[g]) delete a.rewards[g]
      }
    }
}

export function won(a: GreatWork) {
  return a.installed.length === 8 && sites.every((s) => countParts(a, s) >= 2)
}
function emptyTiming(): PartTiming {
  return { shortages: {}, rests: 0, restTicks: 0, blockedTicks: 0 }
}
function advanceCycle(w: World, a: GreatWork, c: Cycle) {
  const f = w.factions.p,
    home = w.entities[f.temple],
    god = w.entities[f.god]
  if (w.tick === c.start + 1200) {
    const delayed = c.parts.filter((p) => p.stage === 'press' || p.stage === 'supply' || p.stage === 'return')
    if (delayed.length) {
      // Only a component still abroad at midpoint risks a disturbed return.
      const which = (a.cycleIndex + w.seed.length) % delayed.length
      c.crosswind = delayed[which].site
      record(
        w,
        'Crosswind · ' +
          districts[c.crosswind].name +
          (returnSpeed(a, c.crosswind) < 55 ? ' return at half speed' : ' return protected'),
        c.crosswind,
      )
    }
  }
  for (const p of c.parts) {
    if (p.stage === 'installed' || p.stage === 'assembly') continue
    const d = w.entities[p.crew[0]],
      target = destination(w, p.site)
    const timing = p.timing ??= emptyTiming()
    if (p.stage === 'supply') {
      const missing = need(target.inv, p.cost)
      for (const g of contents(missing))
        timing.shortages[g] = Math.max(timing.shortages[g] ?? 0, missing[g]!)
      if (guarded(w, p.site)) timing.blockedTicks++
    }
    if (d.rest !== undefined) {
      if (!timing.resting) timing.rests++
      timing.resting = true
      timing.restTicks++
      continue
    }
    delete timing.resting
    if (p.stage === 'supply') {
      if (!supply(w, p)) continue
      endDistrictTrips(w, p.site)
      debit(w,target.inv, p.cost)
      delete a.sites[p.site].cold
      timing.paid = w.tick
      p.stage = 'press'
    }
    if (p.stage === 'press') {
      if (!travel(w, d, target, 'Casting ' + districts[p.site].component)) continue
      const t = activeTide(w)
      if (t?.site === p.site && t.kind === 'Thermal surge' && !(a.doctrine === 'forge' && c.intervention === p.site)) {
        if (w.tick % 2) {
          timing.blockedTicks++
          continue
        }
      }
      workAP(d, 'build')
      p.progress = Math.round((p.progress + pressRate(w, d, p.site)) * 20) / 20
      if (p.progress < p.duration) continue
      p.progress = 0
      p.stage = 'return'
      timing.pressed = w.tick
      if (restedCourier(w, d)) p.swift = true
      log(w, d.name + ' returning with ' + districts[p.site].component, d.id, 'work')
    }
    if (p.stage === 'return') {
      const speed = returnSpeed(a, p.site)
      if (!travel(w, d, home, 'Returning · ' + districts[p.site].component, speed)) continue
      p.stage = 'assembly'
      timing.arrived = w.tick
      if (a.scouted === p.site) delete a.scouted
      release(w, p)
      record(w, (a.synced ? 'Arrived · ' : 'Test returned · ') + districts[p.site].component + ' · courier released', p.site)
    }
  }
  // Preserve chamber occupancy even if the second part in the list arrived first.
  const queue = chamberOrder(c.parts).slice(0, 2)
  for (const [i, p] of queue.entries()) {
    if (i) {
      if (
        a.doctrine !== 'temple' ||
        !c.intervention ||
        dist(god, home) > 65 ||
        god.task?.kind !== 'hold' ||
        f.charge < 0.05
      )
        break
      payAssembly(w)
      f.charge = Math.round((f.charge - 0.05) * 80) / 80
    }
    p.progress = Math.round((p.progress + (i ? 1 : assemblyRate(w))) * 20) / 20
    if (p.progress < assemblyTicks(c.grand)) continue
    p.stage = 'installed'
    ;(p.timing ??= emptyTiming()).installed = w.tick
    if (a.synced) {
      a.sockets ??= occupiedSockets(a)
      a.sockets.push(p.socket ?? socketFor(a.sockets, p.site))
      a.installed.push(p.site)
      clearObsoleteOrders(w, a)
    }
    record(w, (a.synced ? 'Installed ' : 'Tested ') + districts[p.site].component, p.site)
  }
  const success = c.parts.every((p) => p.stage === 'installed')
  if (!success && w.tick < c.start + 2400) return
  const summary=campaignTotals(w)
  for(const p of c.parts) {
    if(p.stage!=='installed') summary.missed++
    summary.crewTicks+=(p.timing?.arrived??w.tick)-c.start
    if(p.stage==='supply') continue
    summary.ice+=p.cost.Ice??0
    summary.crystals+=(p.cost.Lime??0)+(p.cost.Orange??0)+(p.cost.Purple??0)
  }
  const reports = a.reports ??= []
  reports.unshift({
    index: a.cycleIndex, start: c.start, end: w.tick, grand: !!c.grand, test: !a.synced,
    intervention: c.intervention, crosswind: c.crosswind,
    parts: c.parts.map(({ site, stage, cost, timing }) => ({ site, stage, cost, timing })),
  })
  reports.length = Math.min(8, reports.length)
  if (!success) {
    a.missedCycles = (a.missedCycles ?? 0) + 1
    a.recovery = { index: a.cycleIndex }
    for (const p of c.parts) {
      if (p.stage !== 'supply' && (!a.synced || p.stage !== 'installed')) a.sites[p.site].cold = true
      release(w, p)
    }
    const late = c.parts
      .filter((p) => p.stage !== 'installed')
      .map((p) => districts[p.site].name + ' · ' + p.stage)
      .join(', ')
    record(w, 'Cycle missed · ' + late + (a.synced
      ? '. Staged supplies and finished segments kept.'
      : '. Reheat each paid test piece for 1 Ice. Both must pass together.'))
  } else {
    if (c.vow && !c.usedGod) honor(w)
    if (!a.synced) {
      a.synced = true
      ;(w.milestones ??= {}).sync = w.tick
      record(w, 'Age III · Convergence. Choose a final doctrine.')
    }
  }
  if (a.doctrine === 'temple' && c.intervention && god.status === 'Tending the Great Work') {
    delete god.task
    god.status = 'Idle'
  }
  delete a.cycle
  if (won(a)) {
    a.wonAt = w.tick
    ;(w.milestones ??= {}).victory = w.tick
    delete a.tide
    clearObsoleteOrders(w, a)
    record(w, 'The Great Work is complete · Your civilization endures.')
    god.task = { kind: 'move', x: home.x, y: home.y, manual: true }
  }
}
function updateTide(w: World, a: GreatWork) {
  if (a.quiet || a.wonAt || w.factions.p.age !== 2) return
  if (!a.tide || w.tick >= a.tide.end) {
    const i = a.tideIndex++,
      offset = Array.from(w.seed).reduce((n, c) => n + c.charCodeAt(0), 0)
    const start = w.tick + 20 * (a.synced ? 240 : 360)
    const kind = hazards[(i + offset) % hazards.length]
    a.tide = { site: sites[(i + offset) % 3], kind, start, end: start + 1200 }
  }
  const t = a.tide
  if (t.warded) return
  if (w.tick === t.start - 1800) log(w, t.kind + ' in 90s · ' + districts[t.site].name, a.sites[t.site].id, 'alert')
  if (w.tick === t.start) log(w, 'Black Tide · ' + t.kind, a.sites[t.site].id, 'alert')
  if (!activeTide(w)) return
  if (t.kind === 'Exhaustion' && w.tick % 2 === 0) {
    for (const d of live(w, 'p'))
      if (
        d.kind === 'dot' &&
        d.rest === undefined &&
        !d.infinite &&
        (d.energy ?? 0) > 1 &&
        dist(d, destination(w, t.site)) <= 200
      )
        d.energy = (d.energy ?? 1) - 1
  }
}
export function tickWork(w: World) {
  const a = w.factions.p.work!
  if (!a.contacted && w.tick % 20 === 0 && live(w, 'p').filter((d) => d.kind === 'dot').length >= 3) {
    a.contacted = true
    record(w, 'A neighboring temple calls · The First Offering is ready', 'exchange')
  }
  if (a.blueprint && w.tick >= a.expires) rotateBoard(a, w.tick)
  updateTide(w, a)
  if (a.jobs.some((j) => j.kind === 'ward' && !currentPatrol(j, a.tide, w.tick))) clearObsoleteOrders(w, a)
  if (a.imports?.length) advanceImports(w, a)
  if (a.jobs.length || total(a.rewards)) {
    advanceJobs(w, a)
    refreshPledges(w)
  }
  if (a.recovery?.until === w.tick) {
    for (const job of a.jobs) if (job.protectedCycle === a.recovery.index) delete job.protectedCycle
  }
  if (a.cycle) advanceCycle(w, a, a.cycle)
}

// Check references as well as numeric ranges. A dot can serve exactly one order.
export function validWork(w: World) {
  const legacy = (w.revision ?? 0) < 9
  const a = w.factions.p.work
  const natural = (n: number) => Number.isSafeInteger(n) && n >= 0
  const flag = (b?: boolean) => b === undefined || typeof b === 'boolean'
  const cost = (v: Cost) =>
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    Object.entries(v).every(([g, n]) => Object.hasOwn(goods, g) && g !== 'N' && natural(n))
  function validTiming(t: PartTiming | undefined, start: number, end: number) {
    if (t === undefined) return true // Older casts have no observations before migration.
    if (!t || !cost(t.shortages) || !flag(t.resting) ||
        ![t.rests, t.restTicks, t.blockedTicks].every(n => natural(n) && n <= end - start) ||
        t.rests > t.restTicks) return false
    let previous = start
    for (const tick of [t.paid, t.pressed, t.arrived, t.installed]) {
      if (tick === undefined) continue
      if (!natural(tick) || tick < previous || tick > end) return false
      previous = tick
    }
    return true
  }
  const stages = ['supply', 'press', 'return', 'assembly', 'installed']
  if (
    !a ||
    !flag(a.pressPass) ||
    (a.scouted !== undefined && (!a.synced || !isSite(a.scouted))) ||
    !a.sites ||
    !sites.every((s) => {
      const l = a.sites[s]
      return (
        l &&
        typeof l.id === 'string' &&
        w.entities[l.id]?.type === districts[s].type &&
        typeof l.open === 'boolean' &&
        flag(l.cold) && flag(l.committed) &&
        (!l.committed || (w.factions.p.age === 2 && w.entities[l.id].seen)) &&
        (!l.open || w.factions.p.age === 2)
      )
    })
  )
    return false
  if (
    ![a.completed, a.cycleIndex, a.tideIndex, a.vows, a.expires, a.offerIndex].every(natural) ||
    !validTrade(w, a) ||
    ![a.quiet, a.contacted, a.firstCopper, a.lineTrial, a.legacyMastery].every(flag) ||
    (a.legacyMastery && !w.factions.p.levels.mastery) ||
    (a.deliveries !== undefined && (!Array.isArray(a.deliveries) || !a.deliveries.every((line) =>
      line && typeof line.source === 'string' && typeof line.target === 'string' && line.source !== line.target &&
      Array.isArray(line.ticks) && line.ticks.length <= 3 && line.ticks.every((n) => natural(n) && n <= w.tick)))) ||
    typeof a.synced !== 'boolean' ||
    !cost(a.rewards) ||
    (a.blueprint !== undefined && !['exchange', 'survey'].includes(a.blueprint)) ||
    (a.synced && !sites.every((s) => a.sites[s].open)) ||
    (a.doctrine !== undefined &&
      (!a.synced || typeof a.doctrine !== 'string' || !Object.hasOwn(doctrines, a.doctrine))) ||
    !Array.isArray(a.installed) ||
    a.installed.length > 8 ||
    sites.reduce((n, s) => n + Math.max(0, countParts(a, s) - 2), 0) > 2 ||
    !a.installed.every(isSite) ||
    (a.sockets !== undefined && (!Array.isArray(a.sockets) || a.sockets.length !== a.installed.length ||
      new Set(a.sockets).size !== a.sockets.length || !a.sockets.every((slot, i) =>
        natural(slot) && slot < 8 && (slot % 4 === 3 || sites[slot % 4] === a.installed[i])))) ||
    ![a.grandAttempts, a.missedCycles].every(n => n === undefined || (natural(n) && n <= a.cycleIndex)) ||
    (a.reports !== undefined && (!Array.isArray(a.reports) || a.reports.length > 8 ||
      !a.reports.every((r, i) => r && natural(r.index) && r.index <= a.cycleIndex && r.index > 0 &&
        natural(r.start) && natural(r.end) && r.start <= r.end && r.end <= w.tick && r.end <= r.start + 2400 &&
        (!i || (r.index < a.reports![i - 1].index && r.end <= a.reports![i - 1].start)) &&
        typeof r.grand === 'boolean' && typeof r.test === 'boolean' &&
        (r.crosswind === undefined || isSite(r.crosswind)) && (r.intervention === undefined || isSite(r.intervention)) &&
        Array.isArray(r.parts) && (r.grand ? !r.test && r.parts.length === 3 : [1, 2].includes(r.parts.length)) &&
        r.parts.every(p => p && isSite(p.site) && stages.includes(p.stage) && cost(p.cost) &&
          validTiming(p.timing, r.start, r.end)) && new Set(r.parts.map(p => p.site)).size === r.parts.length))) ||
    (a.recovery !== undefined && (!a.recovery || a.cycle || a.wonAt || a.recovery.index !== a.cycleIndex ||
      a.reports?.[0]?.index !== a.recovery.index || !a.reports[0].parts.some(p => p.stage !== 'installed') ||
      (a.recovery.until !== undefined && (!natural(a.recovery.until) || a.recovery.until > w.tick + 600 ||
        a.recovery.until < a.reports[0].end + 600)))) ||
    (a.installed.length && !a.doctrine) ||
    (a.wonAt !== undefined && (!natural(a.wonAt) || a.wonAt > w.tick || !won(a) || a.cycle)) ||
    !Array.isArray(a.history) ||
    !a.history.every(
      (h) => h && typeof h.text === 'string' && typeof h.id === 'string' && natural(h.tick) && h.tick <= w.tick,
    )
  )
    return false
  const t = a.tide
  if (
    t !== undefined &&
    (!t ||
      !hazards.includes(t.kind) ||
      !isSite(t.site) ||
      !natural(t.start) ||
      !natural(t.end) ||
      t.end <= t.start ||
      !flag(t.warded) ||
      (t.suppressedUntil !== undefined && (!natural(t.suppressedUntil) || t.suppressedUntil <= t.start ||
        t.suppressedUntil > t.end || t.suppressedUntil > w.tick + 300 || w.tick < t.start)))
  )
    return false
  const members = new Set<string>(),
    claimed = new Set<Site>()
  function order(o: Mission | Part, count: number) {
    if (
      !isSite(o.site) ||
      claimed.has(o.site) ||
      !natural(o.duration) ||
      !Number.isFinite(o.progress) ||
      o.progress < 0 ||
      !cost(o.cost) ||
      !Array.isArray(o.crew) ||
      o.crew.length !== count
    )
      return false
    claimed.add(o.site)
    return o.crew.every((id) => {
      const d = w.entities[id]
      if (
        typeof id !== 'string' ||
        members.has(id) ||
        d?.kind !== 'dot' ||
        d.mission !== o.site ||
        d.dead ||
        d.task ||
        d.assignment ||
        d.training ||
        d.seated ||
        d.inBattle ||
        d.deployed
      )
        return false
      members.add(id)
      return true
    })
  }
  if (
    !Array.isArray(a.jobs) ||
    a.jobs.filter(j => j?.kind === 'contract').length > 1 ||
    !validImports(w, a, members) ||
    !a.jobs.every(
      (j) =>
        j &&
        ['offer', 'survey', 'peace', 'expedition', 'contract', 'supplier', 'ward', 'salvage', 'stage', 'scout'].includes(j.kind) &&
        (j.protectedCycle === undefined || (j.kind === 'stage' && isSite(j.site) && a.sites[j.site].cold &&
          exactCost(j.cost, { Ice: 1 }) && j.protectedCycle === a.recovery?.index &&
          (a.recovery?.until ?? 0) > w.tick)) &&
        (j.kind === 'ward' ? legacy || currentPatrol(j, t, w.tick) :
          j.forecastStart === undefined && j.forecastEnd === undefined) &&
        (j.ticket === undefined || (j.kind === 'contract' && natural(j.ticket) && j.ticket <= a.offerIndex)) &&
        (j.kind === 'supplier'
          ? j.site === 'exchange' && typeof j.supplier === 'string' && Object.hasOwn(suppliers, j.supplier) &&
            !supplierBlocker(a, j.supplier) && cost(j.cost) && !j.reward && !j.vow &&
            !total(need(j.cost, suppliers[j.supplier].cost)) && !total(need(suppliers[j.supplier].cost, j.cost))
          : j.supplier === undefined) &&
        (j.service === undefined || ['repair', 'reserve', 'relay'].includes(j.service)) &&
        validCrucible(j, w.tick) && validTerms(w, j) &&
        (j.lots === undefined || [1, 2, 3].includes(j.lots)) &&
        flag(j.vow) &&
        (j.deadline === undefined || natural(j.deadline)) &&
        (!j.reward || cost(j.reward)) &&
        order(
          j,
          j.kind === 'expedition' && j.site === 'crucible'
            ? 4
            : ['ward', 'expedition', 'survey', 'salvage', 'scout'].includes(j.kind)
              ? 2
              : 1,
        ),
    )
  )
    return false
  if (a.jobs.filter(j => j.protectedCycle !== undefined).length > 1) return false
  const c = a.cycle
  if (
    c !== undefined &&
    (!c ||
      !natural(c.start) ||
      c.start > w.tick ||
      !isSite(c.strain) ||
      !flag(c.vow) ||
      !flag(c.usedGod) ||
      (c.crosswind !== undefined && !isSite(c.crosswind)) ||
      (c.intervention !== undefined && !isSite(c.intervention)) ||
      !Array.isArray(c.parts) ||
      (c.grand !== undefined ? c.grand !== true || !a.synced || !a.doctrine || c.parts.length !== 3 ||
        w.tick - c.start >= 2400 || !a.grandAttempts :
        c.parts.length !== 2 && !(a.synced && c.parts.length === 1)) ||
      !c.parts.every(
        (p) =>
          p &&
          flag(p.reheating) &&
          flag(p.swift) &&
          (!p.swift || (a.doctrine === 'passage' && p.stage !== 'press' && p.stage !== 'supply')) &&
          stages.includes(p.stage) &&
          validTiming(p.timing, c.start, w.tick) &&
          order(p, ['installed', 'assembly'].includes(p.stage) ? 0 : 1) &&
          (p.socket === undefined || (a.synced && natural(p.socket) && p.socket < 8 &&
            (p.socket % 4 === 3 || sites[p.socket % 4] === p.site))) &&
          (!c.grand || (p.stage !== 'supply' && p.timing?.paid === c.start && !p.reheating &&
            !a.sites[p.site].cold && exactCost(p.cost, grandCost(p.site)) && p.socket !== undefined &&
            p.crew.every(id => w.entities[id].dotType === 'worker' && !total(w.entities[id].inv)) &&
            (p.duration === 800 || (p.duration === 1100 && p.site === c.strain)) &&
            (p.stage === 'press' ? p.progress < (a.doctrine === 'forge' && c.intervention === p.site &&
              c.strain === p.site ? 1100 : p.duration) :
              p.stage === 'return' ? p.progress === 0 : p.stage === 'assembly' ? p.progress < assemblyTicks(true) :
              p.progress >= assemblyTicks(true) && p.progress < assemblyTicks(true) + 1.2))) &&
          a.sites[p.site].open,
      ))
  )
    return false
  if (c) {
    const before = a.installed.slice()
    const taken = occupiedSockets(a)
    for (const p of c.parts) {
      if (p.socket !== undefined && p.stage !== 'installed') {
        if (taken.includes(p.socket)) return false
        taken.push(p.socket)
      }
      if (p.stage !== 'installed' || !a.synced) continue
      if (p.socket !== undefined && a.sockets?.[a.installed.lastIndexOf(p.site)] !== p.socket) return false
      const i = before.lastIndexOf(p.site)
      if (i === -1) return false
      before.splice(i, 1)
    }
    if (
      c.grand ? !fitsSockets({ ...a, installed: before }, sites) :
      !castingOptions({ ...a, installed: before }).some(
        (batch) => batch.length === c.parts.length && batch.every((s) => c.parts.some((p) => p.site === s)),
      )
    )
      return false
  }
  if (!legacy && a.scouted && !chartUseful(a, a.scouted)) return false
  if (!legacy && a.jobs.some((j) => j.kind === 'scout' && (!!a.scouted || !chartUseful(a, j.site)))) return false
  return live(w).every((d) => d.mission === undefined || members.has(d.id))
}
