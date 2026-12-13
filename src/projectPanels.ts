import './projectPanels.css'
import { eventGroups } from './notices'
import { fittings, type Fitting } from './fittingRules'
import { type Entity, type World, live } from './model'
import { goods, numerals as ranks } from './data'
import {
  accepts, canSkip, queueCandidate, editedQueue, laneFor, nextTier, price, projectBlocker, projectName, queueIssue, subject, switchedQueue,
} from './projectQueue'
import { activePrayer, faithCourses } from './faith'
import { dotName, fieldCourses, fieldNames, fieldUnlock } from './military'
import { autoProjectBlocker, canSplit, crystalBudget, projects, teamPreview, type Project } from './progression'
import { action, attr, btn, esc, go, icon, type Icon } from './ui'
import { details, dotDetails, meter, roster } from './inspectorParts'
import { queueControl, researchOutput } from './trainingPanels'
import { scientistCourses } from './university'

type Track = 'research' | 'ponder'
type Group = [anchor: string, heading: string, glyph: Icon, ids: string[]]

const categories: Record<Track, Group[]> = {
  research: [
    ['science', 'Fundamental science & extraction', 'Atom', ['copper', 'science', 'ice', 'orange', 'purple', 'lime']],
    ['workers', 'Worker development', 'Users', ['craft', 'mining', 'hauling', 'efficiency', 'logistics', 'movement']],
    ['industry', 'Industrial production', 'Hammer', ['industrial', 'speed', 'mastery', 'yield', 'transmute']],
    ['storage', 'Storage & infrastructure', 'Boxes', ['houses', 'storage']],
    ['education', 'Education', 'BookOpen', ['education', 'university', 'schoolSeats', 'tuition']],
    ['university', 'Scientist University', 'Hexagon', [...scientistCourses, 'universitySeats', 'universityTuition']],
    ['station', 'Military construction & stations', 'Shield', ['military', 'station', 'garrison', 'patrol', 'scouting']],
    ['militarySchool', 'Military doctrines & education', 'ScrollText', ['militarySchool', 'doctrine', 'militarySeats', 'militaryTuition', 'tactics']],
    ['outpost', 'Military Faith & supplies', 'Triangle', ['outpost', 'pouches']],
  ],
  ponder: [
    ['power', 'Divine power & creation', 'Droplet', ['spawn', 'reservoir']],
    ['worship', 'Worship & ascension', 'Triangle', ['seats', 'rite']],
    ['travel', 'Revelation & travel', 'Eye', ['revelation', 'gate']],
    ['blessings', 'Industrial blessings', 'Layers', ['haste', 'renewal']],
    ['attack', 'Attack spells', 'Star', ['bolt', 'burst']],
    ['healing', 'Healing & support', 'Plus', ['mend', 'circle', 'fleetfoot']],
    ['faithSchool', 'Faith School improvements', 'BookOpen', ['sacredHalls', 'instruction']],
    ['classes', 'Individual Faith classes', 'Users', faithCourses],
    ['fieldMagic', 'Military field magic', 'Shield', ['blessing']],
    ['energy', 'Energy & sleep', 'Clock', ['faithEnergy', 'faithSleep', 'faithInfinite']],
  ],
}

// Morphdom keys each project by id, so a progress update or a change of
// state can move it within a group without losing its focus or scroll anchor.
export function captureProjectScroll() {
  const body = document.querySelector('#sheet .body')
  if (!body?.scrollTop) return
  const top = body.getBoundingClientRect().top
  const anchor = [...body.querySelectorAll('.project-list li')].find((el) => el.getBoundingClientRect().bottom > top)
  if (!anchor) return
  const before = anchor.getBoundingClientRect().top
  return () => {
    if (body.isConnected && body.contains(anchor))
      body.scrollTop += anchor.getBoundingClientRect().top - before
  }
}

export function projectNotice(w: World) {
  return eventGroups(w.events)
    .filter((group) => group.tick === w.tick && group.kind === 'autoProject')
    .map((group) => group.text).reverse().join(' · ')
}

function progress(w: World, p: Project, paused = false) {
  const n = w.factions.p.progress[p.id] || 0
  const rate = p.rate
    ? ` · ${Number(p.rate.toFixed(4))}/s · ${Math.ceil((p.cost - n) / p.rate)}s left`
    : p.active && !paused
      ? ' · ' + esc(p.blocked || 'Waiting for a free level ' + ranks[p.level - 1] + (p.branch === 'faith' ? ' worshipper' : ' scientist'))
      : ''
  return `${meter(n, p.cost)}
    <small>${Math.floor(100 * n / p.cost)}% · ${Math.floor(n)} / ${p.cost} pts${rate}</small>`
}

function automation(w: World, post: Entity | undefined, list: Project[]) {
  if (!post) return ''
  const paused = !!post.autoPaused
  const temporary = list.find((p) => p.id === post.temporaryProject)
  const verb = paused ? 'Resume' : 'Pause'
  const label = verb + (post.type === 'temple' ? ' pondering' : ' projects')
  let status = ''
  if (paused) status = '<small>Paused until you resume or choose a new project.</small>'
  else if (temporary) status = `<strong>Temporary · ${esc(temporary.name)}</strong>${progress(w, temporary)}
    <small>Idle staff return to your selection as soon as they qualify.</small>`
  else if (post.autoProjectAt !== undefined) {
    const seconds = Math.ceil((post.autoProjectAt - w.tick) / 20)
    const blocker = autoProjectBlocker(w, post, list)
    const f = w.factions.p
    const priority = post.type === 'hall' && f.age === 1 && f.levels.university && accepts(post, 'university')
      ? scientistCourses.some((id) => f.levels[id])
        ? 'Available Ascension research takes priority over more electives. '
        : 'The first elective matches the current team. '
      : ''
    status = `<small>${blocker ? esc(blocker) + ' Checking again' : 'Auto-starting a project'} in ${seconds}s. ${priority}Free and paid-up projects come first. Otherwise, staff spend unreserved crystals on the cheapest project they can afford.</small>`
  }
  const savings = [...crystalBudget(w)].map(([good, entry]) =>
    `<small>${esc(goods[good])}s · ${entry.held}/${entry.required} reserved for queued projects · ${entry.free} spendable by idle staff</small>`).join('')
  return `${savings}${status}<div class="row">${action(paused ? 'Play' : 'Pause', label, 'projectAuto', { target: post.id, enabled: paused })}</div>`
}

type Lane = ReturnType<typeof laneFor>
const queueParams = (lane: Lane) => ({
  target: lane.post.id, actor: lane.dot?.id, slot: lane.junior ? 'fallback' : 'primary',
})

function warning(text: string) {
  return '<div class="upgrade-warning" role="status">' + esc(text) + '</div>'
}

function projectWarnings(w: World, post: Entity | undefined, list: Project[]) {
  if (!post) return warning('Research blocked · Build a Science Hall')
  if (post.autoPaused) return ''
  const staff = post.type === 'temple' ? activePrayer(w) : roster(w).filter((dot) => dot.post === post.id)
  const prayer = post.type === 'temple'
  const lanes = [laneFor(w, post)]
  if (!prayer) lanes.push(laneFor(w, post, undefined, true), ...staff.filter((d) => !d.assignment).map((d) => laneFor(w, post, d)))
  const notices = new Set<string>()
  const title = prayer ? 'Pondering blocked' : 'Research blocked'
  for (const lane of lanes) {
    const prefix = lane.dot ? dotName(w, lane.dot) + ' · ' : lane.junior ? 'Junior · ' : ''
    const active = lane.active && { id: lane.active, tier: (w.factions.p.levels[lane.active] ?? 0) + 1 }
    for (const item of [active, lane.queue[0]]) {
      if (!item) continue
      // Together deliberately leaves the second study on standby.
      if (lane.junior && item === active && post.teamMode !== 'split' && canSplit(w, post)) continue
      const reason = projectBlocker(w, lane, item, staff)
      if (!reason) continue
      const name = projectName(item.id, item.tier - 1)
      notices.add(prefix + (item === active ? title : 'Queue blocked') + ' · ' + name + ' · ' + reason)
    }
  }
  if (!notices.size && !post.temporaryProject && !list.some((p) => p.contributing) && !lanes.some((lane) => lane.active || lane.queue.length)) {
    const unfinished = list.filter((item) => !item.done)
    const local = unfinished.some((item) => prayer || accepts(post, item.branch))
    const reason = local ? autoProjectBlocker(w, post, list) : unfinished[0]?.blocked
    if (reason) notices.add(title + ' · ' + reason)
  }
  return [...notices].map(warning).join('')
}

function projectQueue(w: World, lane: Lane, list: Project[]) {
  const staff = lane.post.type === 'temple' ? activePrayer(w) : roster(w).filter((dot) => dot.post === lane.post.id)
  const skipping = canSkip(lane)
  const candidate = skipping && queueCandidate(w, lane, staff)
  const rows = lane.queue.map((item, index) => {
    const { id, tier } = item
    const edit = (label: string, edit: string) =>
      btn(label, 'editProjectQueue', { ...queueParams(lane), ...item, index, edit }, '', !editedQueue(w, lane, index, edit))
    const issue = !lane.post.autoPaused && projectBlocker(w, lane, item, staff)
    const project = list.find((p) => p.id === id)!
    const fraction = tier === (w.factions.p.levels[id] ?? 0) + 1 && w.factions.p.progress[id]
      ? progress(w, project, lane.post.autoPaused) : ''
    return `<li><strong>${esc(projectName(id, tier - 1))}</strong>${fraction}
      ${issue ? '<small class="warn">' + esc(issue) + '</small>' : ''}
      <div class="row">${edit('Up', 'up')}${edit('Down', 'down')}${edit('Remove', 'remove')}</div></li>`
  })
  return `<strong>Queue · ${rows.length}/3</strong>
    ${rows.length ? '<ol class="upgrade-queue">' + rows.join('') + '</ol>' : ''}
    <button role="switch" aria-checked="${!!skipping}" ${attr('skipProject', { ...queueParams(lane), enabled: !skipping })}>Skip blocked projects · ${skipping ? 'On' : 'Off'}</button>
    <small>${skipping ? 'Start the next independent tier using unreserved crystals. Check the first project again at every start.' :
      'Queued projects start in order and spend any required crystals when they start.'}</small>
    ${candidate && candidate.index > 0 ? '<small>First project stays queued · next available · ' +
      esc(projectName(candidate.id, candidate.tier - 1)) + '</small>' : ''}`
}

function queueButtons(w: World, lane: Lane, item: Project, halls: Entity[]) {
  const id = item.id
  const tier = nextTier(w, lane, id)
  const order = { id, tier }
  if (queueIssue(w, lane, order)) return ''
  const name = projectName(id, tier - 1)
  const fee = price(w, id, subject(id)!.levels[tier - 1], tier - 1)
  const cost = fee ? '<small>On start · ' + fee.count + ' ' + goods[fee.crystal] + 's</small>' : ''
  const queue = btn('Queue ' + name, 'queueProject', { ...queueParams(lane), ...order }, '', lane.queue.length >= 3)
  const targets = lane.junior || lane.dot || item.branch === 'faith' ? [] :
    halls.filter((hall) => accepts(hall, item.branch)).map((hall) => laneFor(w, hall))
  const affected = targets.filter((other) => nextTier(w, other, id) <= tier)
  const all = targets.length > 1
    ? btn('Queue all halls', 'queueProject', { ...order, all: true }, '',
        affected.some((other) => other.queue.length >= 3 || queueIssue(w, other, order)))
    : ''
  return `<div class="row">${queue}${all}</div>${cost}`
}

export function projectSummary(w: World, post: Entity) {
  const faith = post.type === 'temple'
  const list = projects(w, faith ? 'ponder' : 'research', faith ? undefined : post)
  const item = list.find((p) => p.id === (faith ? w.factions.p.ponder : post.project))
  const junior = !faith && list.find((p) => p.id === post.fallback)
  const summary = (p: Project, prefix = '') =>
    `<strong>${prefix}${esc(p.name)}</strong>${progress(w, p, post.autoPaused)}${p.rate && !p.contributing ? '<small>Other halls are contributing.</small>' : ''}`
  const personal = list.filter((p) => p.contributing && p !== item && p !== junior && p.id !== post.temporaryProject)
  return `<h3>${faith ? 'Pondering' : 'Main project'}</h3>
    ${projectWarnings(w, post, list)}
    ${item ? summary(item) : '<p>Choose a project. Switching preserves progress.</p>'}
    ${junior && junior !== item ? summary(junior, 'Junior · ') : ''}
    ${personal.map((p) => summary(p, 'Individual · ')).join('')}
    ${post.projectQueue?.length ? '<small>Queue · ' + post.projectQueue.map((entry, i) =>
      (i + 1) + '. ' + esc(projectName(entry.id, entry.tier - 1))).join(' · ') + '</small>' : ''}
    ${automation(w, post, list)}
    <div class="row">${
      faith
        ? go('Sparkles', 'Ponder upgrades', 'ponder', 'primary')
        : btn('Browse research', 'panel', { panel: 'research', id: post.id }, 'primary') +
          btn('Junior project', 'panel', { panel: 'research', id: post.id, candidate: 'fallback' })
    }</div>`
}

const orderByState = { active: 0, ready: 1, blocked: 2, complete: 3 }
const branchName = { basic: 'Any hall', university: 'Standard or Industrial', industrial: 'Industrial', military: 'Military', faith: 'Temple' }

type PathKey = Fitting | 'industrial' | 'military'
const paths: [Icon, string, PathKey[]][] = [
  ['Atom', 'Science Hall', ['industrial', 'military', 'logistics']],
  ['Layers', 'Processor', ['overdrive', 'precision', 'catalytic']],
  ['Boxes', 'Storehouse', ['vault', 'depot', 'waystation']],
  ['Home', 'House', ['tenement', 'retreat']],
]

function branchGuide(w: World) {
  const hallPaths = {
    industrial: { tech: 'industrial', rank: 1, name: 'Industrial', effect: 'Improve production, training and storage.' },
    military: { tech: 'military', rank: 1, name: 'Military', effect: 'Unlock stations, patrols and doctrines.' },
  }
  function leaf(key: PathKey) {
    const { tech, rank, name, effect } = key === 'industrial' || key === 'military' ? hallPaths[key] : fittings[key]
    const researched = (w.factions.p.levels[tech] ?? 0) >= rank
    return `<div class="branch-leaf">
      <strong>${name}${key === 'catalytic' ? ' · Iron only' : ''}</strong>
      <small class="${researched ? 'known' : ''}">${icon(researched ? 'Check' : 'LockKeyhole', 13)}
        ${researched ? 'Researched' : 'Needs'} ${esc(projectName(tech, rank - 1))}</small>
      <span>${effect}</span></div>`
  }
  return `<details class="branch-guide">
    <summary>Compare building specializations</summary>
    <p>Discover every branch through shared research. Choose one permanently at each building.
      Processors need the matching first tier installed before specializing.</p>
    <div>${paths.map(([glyph, group, keys]) => `<section>
      <h4>${icon(glyph)}${group}</h4>${keys.map(leaf).join('')}</section>`).join('')}</div>
    <div class="row">${go('Hexagon', 'View specializations', 'branches')}</div>
  </details>`
}

const teamRate = (team: ReturnType<typeof teamPreview>) =>
  Number(team.reduce((total, member) => total + member.rate, 0).toFixed(4)) + ' RP/s'

export function researchTeam(w: World, hall: Entity) {
  const split = hall.teamMode === 'split'
  const ready = canSplit(w, hall)
  const together = teamPreview(w, hall, 'together')
  const apart = teamPreview(w, hall, 'split')
  const relief = (split ? apart : together).filter(({ dot, project }) => project && w.entities[dot.id].post !== hall.id)
  const splitAction = ready ? attr('teamMode', { target: hall.id, mode: 'split' })
    : attr('panel', { panel: 'research', id: hall.id, candidate: 'split' })
  return `<div class="research-team" role="group" aria-label="Research team">
    <button aria-pressed="${!split}" aria-label="Together" ${attr('teamMode', { target: hall.id, mode: 'together' })}>
      Together<small>${teamRate(together)}</small></button>
    <button aria-pressed="${split}" aria-label="Split" ${splitAction}>
      Split<small>${ready ? teamRate(apart) : 'Choose Junior'}</small></button>
    </div>
    <small>${hall.autoPaused ? 'Research paused.' : ready && !split ? 'Use Split to work on Main and Junior at once.' :
      'Together favors Main. Split sends one scientist to Junior.'}
      Individual orders come first.</small>
    ${relief.map((member) => `<small class="good">Covering · ${esc(dotName(w, member.dot))} · ${esc(researchOutput(w, member))}</small>`).join('')}`
}

function splitPicker(w: World, hall: Entity, list: Project[]) {
  const main = list.find((item) => item.id === hall.project)
  const lane = laneFor(w, hall, undefined, true)
  const choices = list.filter((item) => !item.blocked && switchedQueue(w, lane, item.id) && canSplit(w, hall, item.id))
  const hint = hall.autoPaused ? 'Resume projects to split the team.' :
    !main ? 'Choose a Main project first.' :
    !choices.length ? 'Two scientists must qualify for different projects. Check personal orders, the Junior queue and research requirements.' :
    'Choose a compatible Junior project. Each rate includes both scientists.'
  return `<div class="row">${btn('Cancel', 'prev')}${btn('Main project', 'panel', { panel: 'research', id: hall.id })}</div>
    <div class="project-list"><section class="project-group">
    <h3>${icon('Hexagon')}Split · Junior project</h3>
    ${main ? '<strong>Main · ' + esc(main.name) + '</strong>' : ''}
    <p>${hint}</p>
    <ol>${choices.map((item) => {
      const team = teamPreview(w, hall, 'split', item.id)
      return `<li id="project-${esc(item.id)}" class="ready"><h4>${esc(item.name)}</h4>
        <p>${esc(item.description)}</p>${progress(w, item)}
        <div class="between"><strong>${teamRate(team)}</strong>
        ${btn('Split here', 'teamMode', { target: hall.id, mode: 'split', junior: item.id }, 'primary')}</div></li>`
    }).join('')}</ol></section></div>`
}

export function projectList(w: World, track: Track, id?: string, candidate?: string, seat?: number) {
  const faith = track === 'ponder',
    f = w.factions.p
  const halls = live(w, 'p').filter((b) => b.type === 'hall' && b.built)
  const branch = ['station', 'militarySchool', 'outpost'].includes(candidate ?? '') ? 'military'
    : ['storage', 'industry', 'education', 'workers'].includes(candidate ?? '') ? 'industrial' : undefined
  const post = faith ? w.entities[f.temple] : (halls.find((b) => b.id === id) ??
    (candidate === 'university' ? halls.find((b) => accepts(b, 'university')) :
      branch && halls.find((b) => b.branch === branch)) ?? halls[0])
  const list = projects(w, track, faith ? undefined : post)
  if (!faith && post && candidate === 'split') return splitPicker(w, post, list)
  const scientists = faith || !post ? [] : roster(w).filter((d) => d.post === post.id)
  const dot = seat === undefined ? undefined : scientists.find((d) => d.seat === seat)
  const junior = !dot && candidate === 'fallback'
  const lane = post && laneFor(w, post, dot, junior)
  const current = lane?.active
  const selected = list.find((p) => p.id === current)
  const order = (id: string) =>
    faith ? { id } : { id, target: post?.id, slot: junior ? 'fallback' : 'primary', actor: dot?.id }
  const switchTo = (name: string, selected: boolean, candidate?: string, seat?: number) =>
    btn(name, 'panel', { panel: 'research', id: post.id, candidate, seat }, selected ? 'selected' : '')
  const controls = !post
    ? action('Hammer', 'Build a Science Hall', 'panel', { panel: 'build', blueprint: 'hall' })
    : faith
      ? `<div class="row">${details(post)}${go('Sparkles', 'Spellbook', 'spells')}</div>
      <small>Higher blessings require a trained worshipper to lead the Temple. School improvements apply immediately. Train individual worshippers in each class you unlock.</small>`
      : `<div class="row">${details(post)}
      ${halls.length > 1 ? halls.map((h, i) => btn(h.name + ' ' + (i + 1), 'panel', { panel: 'research', id: h.id }, post === h ? 'selected' : '')).join('') : ''}</div>
    <div class="row">${switchTo('Main', !junior && !dot)}${switchTo('Junior', junior, 'fallback')}</div>
    ${scientists.map((d) => `<div class="row">${d.assignment ? dotDetails(w, d) :
      switchTo(dotName(w, d) + ' · ' + ranks[d.level - 1], d === dot, undefined, d.seat) + queueControl(w, d)}</div>`).join('')}
    <small>Junior is a fallback in Together mode and a second project in Split mode. A dot’s own project takes priority.</small>
    ${!junior && !dot ? '<small>Choose “All halls” to switch the main project in every compatible hall. Junior and individual projects stay in place.</small>' : ''}`

  if (dot?.assignment)
    return `<h3>${esc(dotName(w, dot))}</h3><p>Personal orders are paused while assigned. Edit or clear this scientist’s assignment to change their duties.</p>${controls}`

  function node(item: Project) {
    const active = item.id === current
    const temporary = post?.temporaryProject === item.id
    const block = item.blocked ||
      (dot && dot.level < item.level ? 'Train ' + dotName(w, dot) + ' to level ' + ranks[item.level - 1] : '')
    const state = item.done ? 'complete' : item.active ? 'active' : block ? 'blocked' : 'ready'
    const all = !faith && !junior && !dot && item.availableHalls
      ? btn('All halls · ' + item.availableHalls, 'research', { id: item.id, all: true }, '', item.assignedHalls === item.availableHalls)
      : ''
    const assign = active
      ? '<small>' + (post.autoPaused ? 'Paused' : 'Selected') + '</small>'
      : block
        ? `<small class="project-lock">${icon('LockKeyhole', 13)} ${esc(block)}</small>`
        : btn(faith ? 'Ponder' : dot ? 'Assign' : junior ? 'Set junior' : 'Research', track, order(item.id))
    const queued = lane?.queue.map((entry, index) => entry.id === item.id
      ? 'Queued #' + (index + 1) + ' · ' + projectName(entry.id, entry.tier - 1) : '').filter(Boolean)
    const lesson = faith && fieldCourses.find((course) => fieldUnlock[course] === item.id)
    const html = `<li id="project-${esc(item.id)}" class="${state}">
      <h4>${item.done ? icon('Check', 16) : ''}${esc(item.name)}</h4>
      ${item.done ? '' : `<small>${temporary ? 'Temporary · ' : item.active && !active ? 'Active · ' : ''}Age ${ranks[item.age - 1]} · ${faith ? 'Faith' : 'Scientist'} ${ranks[item.level - 1]} · ${branchName[item.branch]}</small>
      <p>${esc(item.description)}${lesson ? ' Teaches ' + esc(fieldNames[lesson]) + ' at the Faith School.' : ''}</p>
      ${progress(w, item, post?.autoPaused)}
      <div class="between">${assign}${all}</div>
      ${queued?.length ? '<small class="project-queued">' + esc(queued.join(' · ')) + '</small>' : ''}
      ${lane ? queueButtons(w, lane, item, halls) : ''}`}
    </li>`
    return { order: orderByState[state], html }
  }

  const groups = categories[track].map(([anchor, heading, glyph, ids]) => {
    const items = list.filter((p) => ids.includes(p.id))
    if (!items.length) return ''
    const nodes = items.map(node).sort((a, b) => a.order - b.order)
    return `<section id="projects-${anchor}" class="project-group">
      <h3>${icon(glyph)}${esc(heading)}<small>${items.filter((p) => p.done).length}/${items.length}</small></h3>
      ${anchor === 'university' ? '<p>Research each class once. Enroll individual scientists at a University. Install building improvements locally.</p>' : ''}
      ${anchor === 'fieldMagic' ? '<p>Attack and support spells above also unlock field magic. Teach each caster at a Faith School before sending them out.</p>' : ''}
      <ol>${nodes.map((n) => n.html).join('')}</ol></section>`
  })
  return `${projectWarnings(w, post, list)}<div class="inspect-grid"><section>
    <h3>${faith ? 'Pondering' : dot ? esc(dotName(w, dot)) : junior ? 'Junior project' : 'Main project'}</h3>
    ${selected
      ? `<strong>${esc(selected.name)}</strong>${progress(w, selected, post?.autoPaused)}
      ${dot || junior ? btn(dot ? 'Use hall projects' : 'Clear junior', track, order('')) : ''}`
      : `<p>${dot ? 'Following hall projects. Select a discovery for this scientist.' : 'Choose a project. Switching preserves progress.'}</p>`}
    ${automation(w, post, list)}
    ${lane ? projectQueue(w, lane, list) : ''}
    </section><section>${controls}</section></div>
    ${faith ? '' : branchGuide(w)}
    <div class="project-list">${groups.join('')}</div>`
}
