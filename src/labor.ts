import { Entity, Faction, ID, dist, live, log, World } from './model'
import { forecast } from './ritual'
import { bonus, cmdCivic, halls, pendingPosts, staff } from './civic'
import { cmdEconomy, cycleTicks, jobs, local, recipes } from './economy'
import { cmdDirect } from './direct'
import { changeService, recruit, type Company } from './companies'
import { military } from './military'
import { goods } from './data'
import { manaRate } from './mana'
import { attr, btn, esc, nav, UI } from './ui'

const describe = (e: Entity) => `${e.name} · ${e.role}`
const list = (group: Entity[]) =>
  group.map(describe).join(', ').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
export function labor(w: World, f: Faction, ids: ID[], reason: 'draft' | 'voyage' | 'study' | 'pray') {
  const locals = live(w, f.id).filter((e) => e.kind === 'dot' && e.role !== 'soldier')
  const choosing = locals.filter((e) => ids.includes(e.id))
  if (!choosing.length) return '<p>No civilians selected.</p>'
  const home = new Set(choosing.map((e) => e.home))
  const other = locals.filter((e) => home.has(e.home) && !choosing.includes(e))
  const pinned = other.filter((e) => e.pinJob)
  const vacancies = choosing.filter(
    (e, i, arr) =>
      e.role !== 'auto' &&
      !arr.slice(0, i).some((d) => d.home === e.home && d.role === e.role) &&
      !other.some((d) => d.home === e.home && d.role === e.role),
  )
  const now = forecast(w, f),
    future = reason === 'draft' ? forecast(w, f, ids) : now
  const impact =
    reason === 'draft'
      ? 'Soldiers cannot offer their lives.'
      : reason === 'voyage'
        ? 'Pioneers still count, even out of reach. A remote birth may raise the quota.'
        : reason === 'pray'
          ? 'Worshippers stay civilian. Prayer can bring them closer to the altar.'
          : 'Study leaves the worker eligible to return.'
  const risk = vacancies.length
    ? `Last on duty · ${list(vacancies)}. Assign a substitute before committing.`
    : 'Others can cover these roles. Output depends on travel and downtime.'
  return `<p><strong>${choosing.length} selected</strong> · ${other.length} other local civilians<br>${list(choosing)}</p>
 ${pinned.length ? `<p>Job locked · ${list(pinned)}</p>` : ''}
 <p>${risk}</p><p>Altar quota ${now.q} → ${future.q} · ${future.reach} in reach now after any draft. ${impact}</p>`
}

const labels = {
  Mine: 'Mining',
  Haul: 'Hauling',
  Build: 'Construction',
  Operate: 'Production',
  Research: 'Research',
  Pray: 'Prayer',
  Military: 'Military',
}
type Job = keyof typeof labels
const role = (job: Job) => (job === 'Research' ? 'study' : job === 'Military' ? 'soldier' : job.toLowerCase())
const civic = (job: Job) => job === 'Pray' || job === 'Research'
const free = (u: Entity) => local(u) && !u.manual && !u.pinJob && !u.draft && !u.nextPost
const available = (b: Entity) => b.built && !b.paused && b.powered

// A seat is claimed before dispatch, even if the worker is still unloading.
// Treat the existing civic and military systems as the authority at arrival.
function openSite(w: World, f: Faction, city: Entity, job: Job, team: Entity[]) {
  if (job === 'Military') return team.find((b) => b.home === city.id && b.type === 'training' && available(b))
  if (job === 'Operate') {
    const lines = team.filter((b) => b.home === city.id && recipes[b.type] && available(b))
    const assigned = team.filter((d) => d.home === city.id && d.pinJob === job && !d.manual)
    if (assigned.length >= lines.length) return
    return lines.find((b) => !b.operator && b.want) || lines.find((b) => !b.operator) || lines[0]
  }
  if (!civic(job)) return city
  const kind = role(job)
  const capacity = job === 'Pray' ? 4 : 1
  const pending = pendingPosts(w, f, kind)
  const posts = staff(w, f).filter((d) => d.role === kind)
  return halls(w, f, kind)
    .filter((b) => available(b) && (b.home === city.id || (job === 'Pray' && b.id === f.temple)))
    .sort((a, b) => {
      // Favor the temple for mana, powered halls for research output.
      const first = job === 'Pray' ? 'temple' : 'hall'
      return Number(b.type === first) - Number(a.type === first)
    })
    .find(
      (b) =>
        posts.filter((d) => d.civicHost === b.id).length +
          pending.filter((d) => d.nextPost.site === b.id).length <
        capacity,
    )
}

function pool(team: Entity[], city: Entity) {
  return team.filter((d) => d.home === city.id && free(d))
}
function ranked(workers: Entity[], at: Entity) {
  const rank = (d: Entity) => (d.inv.length ? 2 : d.task ? 1 : 0)
  return [...workers].sort((a, b) => rank(a) - rank(b) || dist(a, at) - dist(b, at))
}
const bestWorker = (workers: Entity[], at: Entity) => ranked(workers, at)[0]
function assigned(d: Entity, job: Job) {
  if (d.manual) return false
  if (job === 'Military') return !!d.draft || (d.role === 'soldier' && d.service?.action !== 'release')
  return d.pinJob === job || (civic(job) && d.role === role(job))
}
function releasable(d: Entity, job: Job) {
  return assigned(d, job) && !d.service && !d.draft
}

export const siteJobs = { study: 'Research', pray: 'Pray', project: 'Build', operate: 'Operate' } as const
export type SiteRole = keyof typeof siteJobs

// The inspector and the command (possibly replayed after a pause) must agree on
// this exact post. An operator is reserved before arriving at the machine.
export function siteStaffing(w: World, f: Faction, b: Entity, role: SiteRole) {
  const city = w.entities[b.home]
  const team = live(w, f.id)
  const capacity = role === 'pray' ? 4 : role === 'project' ? 3 : 1
  const posts = role === 'operate'
    ? team.filter((d) => d.kind === 'dot' && (
      (d.manual?.kind === 'operate' && d.manual.target === b.id) ||
      (d.task?.phase === 'operate' && d.task.dest === b.id)))
    : staff(w, f).filter((d) => d.role === role && d.civicHost === b.id)
  const pending = pendingPosts(w, f, role).filter((d) => d.nextPost.site === b.id)
  const room = capacity - posts.length - pending.length
  const workers = city ? pool(team, city) : []
  const eligible = role === 'project' ? workers.filter((d) => !d.inv.length) : workers
  const site = role === 'operate' ? recipes[b.type] : halls(w, f, role).includes(b)
  const reason =
    !city || b.owner !== f.id || b.dead || !b.built || b.foundation || b.kind !== 'building' ? 'Post unavailable.' :
    !site || (role === 'project' && f.age < 5) ? (role === 'project' ? 'Start a work here first.' : 'No matching post.') :
    room <= 0 ? 'Post already filled.' :
    b.paused ? 'Resume this building first.' :
    !b.powered ? 'Waiting for power.' :
    !workers.length ? 'No available local workers.' :
    workers.length <= (city.reserve || 0) ? 'No free workers above your reserve.' :
    !eligible.length ? 'Waiting for a worker to unload.' : ''
  return { posts, pending, capacity, reason, candidates: reason ? [] : ranked(eligible, b) }
}

function changeSiteStaff(w: World, f: Faction, city: Entity, p: any) {
  const b = w.entities[p.site]
  const role = (Object.keys(siteJobs) as SiteRole[]).find((r) => siteJobs[r] === p.job)
  if (!b || !role || b.dead || b.owner !== f.id || b.home !== city.id) return 'Choose a local post.'
  const { posts, pending, candidates, reason } = siteStaffing(w, f, b, role)
  if (p.delta === -1) {
    const d = w.entities[p.worker]
    if (pending.includes(d)) return cmdEconomy(w, f, 'pinJob', { target: d.id, value: '' })
    if (!posts.includes(d)) return 'No matching assignment to release.'
    if (role !== 'operate') return cmdCivic(w, f, 'unpost', { target: d.id })
    if (d.manual) return cmdDirect(w, f, 'dotOrder', { actor: d.id, kind: 'auto' })
    return cmdEconomy(w, f, 'stop', { target: d.id })
  }
  if (reason) return reason
  const d = p.worker ? w.entities[p.worker] : candidates[0]
  if (!candidates.includes(d)) return 'Assignment changed. Choose an available civilian.'
  if (role === 'operate') return cmdDirect(w, f, 'dotOrder', { actor: d.id, kind: role, target: b.id })
  return postWorker(w, f, d, b, role)
}

function postWorker(w: World, f: Faction, d: Entity, b: Entity, role: string) {
  if (!d.inv.length || role === 'project') return cmdCivic(w, f, role, { target: d.id, site: b.id })
  const job = role === 'study' ? 'Research' : 'Pray'
  d.pinJob = job
  d.nextPost = { job, site: b.id }
  return ''
}

export function changeStaff(w: World, f: Faction, city: Entity, p: any) {
  if (typeof p.job !== 'string' || !Object.hasOwn(labels, p.job) || ![1, -1].includes(p.delta))
    return 'Choose a workforce role.'
  if (p.site !== undefined) return changeSiteStaff(w, f, city, p)
  const job: Job = p.job
  const team = live(w, f.id)
  const workers = pool(team, city)
  const named = p.worker ? w.entities[p.worker] : undefined
  if (p.delta === -1) {
    const options = team.filter((d) => d.home === city.id && releasable(d, job))
    const d = p.worker ? named : options.at(-1)
    if (!d || !options.includes(d)) return 'No matching assignment to release.'
    if (job === 'Military') return changeService(w, f, d.id, 'release')
    if (d.pinJob) return cmdEconomy(w, f, 'pinJob', { target: d.id, value: '' })
    return cmdCivic(w, f, 'unpost', { target: d.id })
  }
  if (workers.length <= (city.reserve || 0)) return 'No free workers above your reserve.'
  const b = openSite(w, f, city, job, team)
  if (!b) return 'No open powered post.'
  const d = p.worker ? named : bestWorker(workers, b)
  if (!d || !workers.includes(d)) return 'Assignment changed. Choose an available civilian.'
  if (job === 'Military') {
    if (!p.worker || p.confirmed !== true) return 'Review this recruit before enlisting.'
    const unit = (f.companies as Company[] | undefined)?.find(
      (c) =>
        c.order.objective === 'Guard' &&
        c.order.target === b.id &&
        c.members.length + team.filter((u) => u.draft?.company === c.id).length < military.companySize,
    )
    return recruit(w, f, b.id, [d.id], city.reserve || 0, unit?.id)
  }
  if (civic(job)) return postWorker(w, f, d, b, role(job))
  const result = cmdEconomy(w, f, 'pinJob', { target: d.id, value: job })
  if (!result && !jobs(city)[job]) jobs(city)[job] = 2
  return result
}

export function finishPost(w: World, f: Faction, d: Entity) {
  const post = d.nextPost
  if (!post || d.inv.length) return
  delete d.nextPost
  if (d.pinJob !== post.job || !['Research', 'Pray'].includes(post.job)) return
  delete d.pinJob
  const b = w.entities[post.site]
  const error =
    b && !b.dead && available(b)
      ? cmdCivic(w, f, role(post.job), { target: d.id, site: b.id })
      : 'Post unavailable.'
  if (error) log(w, d.name + ' · ' + error, d.id, 'alert')
}

const adjust = (label: string, mark: string, a: string, p: any, disabled: boolean) =>
  `<button aria-label="${esc(label)}" ${attr(a, p)} ${disabled ? 'disabled' : ''}>${mark}</button>`
const fmt = (n: number) => Number(n.toFixed(3))
function effect(f: Faction, job: Job, site: Entity | undefined, people: Entity[], team: Entity[]) {
  if (job === 'Pray') {
    const n = team.filter(
      (d) =>
        (d.role === 'pray' && d.civicHost === f.temple) ||
        (d.nextPost?.job === 'Pray' && d.nextPost.site === f.temple),
    ).length
    const next = manaRate({ ...f, templePrayers: n + Number(site?.type === 'temple') })
    return (
      `${manaRate(f)}${next !== manaRate(f) ? ' → ' + next : ''} mana/s` +
      (site?.type === 'court' ? ' · Devotion only' : !site ? ' · Full' : '')
    )
  }
  if (job === 'Research') {
    const now = f.studyRate || 0
    const extra = !site
      ? 0
      : site.type === 'temple'
        ? 0.25
        : team.filter((d) => d.role === 'study' && d.civicHost !== f.temple).length < 3
          ? 0.5
          : 0.125
    return `${fmt(now)}${extra ? ' → ' + fmt(now + extra) : ''} knowledge/s${!site ? ' · No seat' : ''}`
  }
  if (job === 'Military') {
    const n = people.filter((d) => d.draft).length
    return f.age < 2
      ? 'Age II'
      : !site
        ? 'Power a training ground'
        : n
          ? n + ' training'
          : '2 alloy per recruit'
  }
  const active = people.filter((d) => d.role === role(job) && !d.manual).length
  if (job === 'Operate') {
    if (!site) return active ? `${active} working · No open line` : 'No open powered line'
    const ticks = site.cycle?.duration || cycleTicks(f, site.type, site.upgrade === 'rapid')
    const good = goods[recipes[site.type].g].toLowerCase()
    return `${active} working · Up to ${Math.floor(2400 / ticks)} ${good}/min per line`
  }
  return `${active} working`
}

export function workforce(u: UI, city: Entity, team: Entity[]) {
  const { w, f, e, view, q } = u
  const people = team.filter((d) => d.kind === 'dot' && d.home === city.id)
  const selected = people.includes(e) ? e : undefined
  const workers = pool(team, city)
  const room = Math.max(0, workers.length - (city.reserve || 0))
  const canAdd = room > 0 && (!selected || workers.includes(selected))
  const release = !selected
    ? ''
    : selected.manual
      ? btn('Return to Auto', 'dotOrder', { actor: e.id, kind: 'auto' })
      : selected.pinJob
        ? btn('Unlock job', 'pinJob', { target: e.id, value: '' })
        : ['study', 'pray', 'project'].includes(e.role)
          ? btn('Release post', 'unpost', { target: e.id })
          : ''
  const rows = (Object.keys(labels) as Job[])
    .filter((job) => (job + ' ' + labels[job]).toLowerCase().includes(q.toLowerCase()))
    .map((job) => {
      const b = openSite(w, f, city, job, team)
      const fixed = people.filter((d) => assigned(d, job))
      const remove = fixed.some((d) => (!selected || d === selected) && releasable(d, job))
      const args = { target: city.id, worker: selected?.id, job }
      const militaryJob = job === 'Military'
      const candidate =
        b && canAdd ? selected || (militaryJob ? bestWorker(workers, b) : workers[0]) : undefined
      const label = labels[job]
      const add = adjust(
        'Add ' + label,
        '+',
        militaryJob ? 'set' : 'workforce',
        militaryJob ? { key: 'draftWorker', value: candidate?.id } : { ...args, delta: 1 },
        !candidate || (militaryJob && f.age < 2),
      )
      const subtract = adjust('Release ' + label, '−', 'workforce', { ...args, delta: -1 }, !remove)
      let preview = ''
      if (militaryJob && view.draftWorker && canAdd && b) {
        const d = workers.find((d) => d.id === view.draftWorker && (!selected || d === selected))
        if (d) {
          const before = forecast(w, f)
          const after = forecast(w, f, [d.id])
          const seconds = military.enlist / 20 / (1 + bonus(f, 'g2') / 100)
          preview = `<div class="card"><strong>${esc(d.name)} · ${esc(d.role)} → Soldier</strong>
          <p>2 alloy · ${seconds.toFixed(1)}s training · ${esc(b.name)}</p>
          <p>Altar quota ${before.q} → ${after.q} · ${after.reach} in reach. Soldiers cannot offer their lives.</p>
          <div class="row">${btn('Cancel', 'set', { key: 'draftWorker', value: '' })}
          ${btn('Confirm enlistment', 'workforce', { ...args, delta: 1, worker: d.id, confirmed: true }, 'primary')}</div></div>`
        }
      }
      return `<div class="workforce-row"><span>${label}<small>${effect(f, job, b, people, team)}</small></span>
      <div>${subtract}<strong>${fixed.length}</strong>${add}</div></div>${preview}`
    })
    .join('')
  const header = selected
    ? `<div class="card"><strong>${esc(selected.name)} · ${esc(selected.pinJob || selected.role)}</strong>
      <div class="row">${release}${nav('All workers', 'labor', city.id)}</div></div>`
    : ''
  return `${header}<div class="between"><strong>${room} available</strong>${nav('People', 'people')}</div>
    <small class="workforce-note">+ to assign · − to return to Auto. Dots deliver cargo first.</small>${rows}`
}
