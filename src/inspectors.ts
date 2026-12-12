import { type World, type Entity, type Good, type DotType, type Cost, live, dist } from './model'
import {
  buildings,
  divineWork,
  miningTech,
  numerals as ranks,
  goods,
  colors,
  upgradeCost,
  upgradeTime,
  spawnIron,
  spawnMana,
  faithRates,
  scienceRates,
  workRates,
  speeds,
} from './data'
import { capacity, canRekindle, canSurvey, canMine, canUpgrade } from './economy'
import { specialistType, slots, projects, manaRate, scienceRate } from './progression'
import { spawnStatus } from './sim'
import { action, attr, btn, esc, focus, go, icon, nav, type Icon } from './ui'

const roles: Record<DotType, Icon> = {
  worker: 'CircleDot',
  faith: 'Triangle',
  military: 'Square',
  scientist: 'Hexagon',
}
const buildingIcons: Record<string, Icon> = {
  temple: 'Landmark',
  house: 'Home',
  hall: 'Atom',
  station: 'Shield',
}
const symbols: Record<Good, Icon> = {
  O: 'Hexagon',
  C: 'Orbit',
  I: 'Snowflake',
  R: 'Diamond',
  X: 'Diamond',
  Z: 'Diamond',
  N: 'Diamond',
}
export function glyph(e: Entity): Icon {
  if (e.kind === 'resource') return symbols[e.type as Good]
  if (e.kind === 'dot') return roles[e.dotType]
  if (e.kind === 'god') return 'Navigation'
  return buildingIcons[e.type] || 'Landmark'
}
const codes = Object.keys(goods) as Good[]
export const material = (g: Good, n: number) =>
  `<span class="stat" style="color:${colors[g]}" title="${goods[g]}">${icon(symbols[g], 16)}<span>${n}</span></span>`
const manifest = (c: Cost) =>
  codes
    .filter((g) => c[g])
    .map((g) => c[g] + ' ' + goods[g].toLowerCase())
    .join(' · ') || 'Empty'
export const cargo = (e: Entity) => Object.values(e.inv).reduce((a, b) => a + b, 0)
const meter = (n: number, total: number) =>
  `<span class="meter"><i style="width:${Math.min(100, (100 * n) / total)}%"></i></span>`
const locate = (e: Entity) => action('LocateFixed', 'Locate', 'focus', { id: e.id })
const roster = (w: World) => live(w, 'p').filter((e) => e.kind === 'dot')
const details = (e: Entity) => action(glyph(e), e.name, 'panel', { panel: 'inspect', id: e.id })
const title = (role: DotType) => role[0].toUpperCase() + role.slice(1)
const description: Record<string, string> = {
  temple: 'Each praying dot restores mana and ponders the selected upgrade.',
  house: 'Adds six beds. Research larger houses to double capacity.',
  hall: 'Two scientist posts. All scientists work on one discovery together.',
  station: 'Four posts for military dots. Assigning a worker permanently changes it into a square.',
}
function output(w: World, d: Entity) {
  if (!d.seated) return d.status
  if (d.dotType === 'faith')
    return (
      'Level ' +
      ranks[d.level - 1] +
      ' · +' +
      faithRates[d.level - 1] +
      ' mana/s · +' +
      faithRates[d.level - 1] +
      ' pondering/s'
    )
  if (d.dotType === 'scientist') return '+' + scienceRates[w.factions.p.levels.science || 0] + ' research/s'
  return d.status
}

function deposit(w: World, e: Entity, actor: Entity) {
  const g = w.entities[w.factions.p.god],
    target = e.id,
    code = e.type as Good
  const mining = canMine(w, e),
    surveying = g.task?.kind === 'survey' && g.task.target === e.id
  const unlock = miningTech[code]
  const locked = unlock && !w.factions.p.levels[unlock]
  const worker = actor.kind === 'dot' && actor.dotType === 'worker'
  return `<div class="inspect-grid"><section><h3>${e.surveyed ? 'Surveyed' : 'Unsurveyed'} deposit</h3>
    <strong style="color:${colors[code]}">${goods[code]}</strong>
    <p>${code === 'N' ? 'Rare black diamond · Cannot be mined' : e.surveyed ? e.stock + ' of ' + e.cap + ' units remaining' : 'Survey to reveal the reserves.'}</p>
    ${locate(e)}</section>
    <section><h3>Extraction</h3>
    ${surveying ? '<strong>Survey in progress</strong>' + meter(g.task?.progress || 0, divineWork.surveySeconds) : !canSurvey(w, e) ? action('Eye', 'Survey with God', 'survey', { target }, 'primary') + '<small>' + divineWork.surveySeconds + ' seconds · ' + divineWork.survey + ' mana plus travel</small>' : ''}
    ${
      !mining
        ? `<div class="row">${action('Navigation', 'Mine with God', 'mine', { target }, 'primary')}${worker ? btn('Mine with ' + actor.name, 'mine', { actor: actor.id, target }) : ''}</div>
      <p>Workers can mine automatically. God mines two units per second for one mana each.</p>`
        : locked
          ? '<p>Requires ' +
            (unlock === 'shards' ? 'shard' : unlock) +
            ' extraction.</p>' +
            go('Atom', 'View research', 'research')
          : ''
    }
    </section></div>`
}
function unit(w: World, e: Entity) {
  const f = w.factions.p,
    god = e.kind === 'god',
    worker = e.dotType === 'worker',
    actor = e.id
  const { blocked, near, iron, duration, remaining } = spawnStatus(w)
  const status = `<section><h3>${god ? 'Divine work' : title(e.dotType) + ' dot'}</h3>
    <strong>${esc(output(w, e))}</strong>
    ${god ? '<p>2× base mining and construction speed</p>' : worker ? `<p>${workRates[f.levels.efficiency || 0]}× work · ${speeds[f.levels.movement || 0]}× movement</p>` : ''}
    <div class="row">${locate(e)}${action('Star', 'Follow', 'follow', { id: e.id })}
    ${god && e.task ? btn('Stop', 'auto', { actor }) : !god && worker ? btn('Auto', 'auto', { actor }) : ''}</div>
    ${
      god || worker
        ? `<small>Cargo ${cargo(e)}/${capacity(w, e)} · ${manifest(e.inv)}</small>
    ${cargo(e) ? btn('Return and unload', 'unload', { actor }) : ''}`
        : ''
    }</section>`
  if (god)
    return `<div class="inspect-grid">${status}<section>
    <h3>Spawn a worker</h3><strong>${spawnIron} iron · ${spawnMana} mana · ${duration}s cooldown</strong>
    <small>${iron} iron available · ${near ? 'Cargo and temple' : 'Cargo only outside temple range'}</small>
    ${remaining ? meter(duration * 20 - remaining, duration * 20) : ''}
    <div class="row">${btn('Spawn dot', 'birth', { target: e.id }, 'primary', !!blocked)}
    <button role="switch" aria-checked="${f.autoSpawn}" ${attr('autoSpawn', { enabled: !f.autoSpawn })}>Auto-spawn · ${f.autoSpawn ? 'On' : 'Off'}</button></div>
    <small>${esc(blocked || 'Ready to spawn')}</small></section>
    <section><h3>Mana</h3><strong>${Math.floor(f.charge)} / 100 · +${manaRate(w)}/s</strong>${meter(f.charge, 100)}
    ${f.kindling ? '<p>' + Math.ceil(f.kindling) + ' starter mana for nearby iron and your first dot.</p>' : ''}
    <div class="row">${nav('Temple prayer', 'inspect', f.temple)}${canRekindle(w) ? btn('Rekindle', 'rekindle') : ''}</div>
    ${go('Boxes', 'Find resources', 'stock')}</section></div>`
  const posts = live(w, 'p').filter((b) => slots(w, b) && (worker || specialistType(b) === e.dotType))
  return `<div class="inspect-grid">${status}
    <section><h3>${e.post ? 'Current post' : 'Available posts'}</h3>
      <div class="row">${
        e.post
          ? details(w.entities[e.post]) + btn('Release', 'release', { actor })
          : posts.map((b) => btn(b.name, 'panel', { panel: 'assign', id: b.id, candidate: e.id })).join('') ||
            '<p>No compatible posts.</p>'
      }</div>
      <small>${worker ? 'Choosing a specialist role is permanent.' : 'This dot keeps its specialization when released.'}</small>
    </section>
    <section><h3>Record</h3>
      <div class="slider"><input id="rename" aria-label="Dot name" value="${esc(e.name)}" maxlength="36">${btn('Rename', 'rename', { target: e.id })}</div>
      ${e.history.map((h) => '<small>' + esc(h) + '</small>').join('')}</section></div>`
}

type Track = 'research' | 'ponder'
const trackName = (track: Track) => (track === 'ponder' ? 'Pondering' : 'Research')
function current(w: World, track: Track) {
  const f = w.factions.p,
    rate = track === 'ponder' ? manaRate(w) : scienceRate(w)
  const item = projects(w, track).find((p) => p.id === f[track])
  const progress = item ? f.progress[item.id] || 0 : 0
  return `<h3>${trackName(track)} · ${rate}/s</h3>
    ${
      item
        ? `<strong>${esc(item.name)}</strong>${meter(progress, item.cost)}
    <small>${Math.floor(progress)} / ${item.cost} · ${rate ? Math.ceil((item.cost - progress) / rate) + 's left' : 'Waiting for staff'}</small>`
        : '<p>Choose a project. Switching preserves progress.</p>'
    }`
}
export function projectList(w: World, track: Track) {
  const f = w.factions.p,
    temple = track === 'ponder'
  const posts = live(w, 'p').filter((b) => b.type === (temple ? 'temple' : 'hall'))
  return `<div class="inspect-grid"><section>${current(w, track)}
    ${f[track] ? btn('Pause project', track, { id: '' }) : ''}</section>
    <section><h3>${temple ? 'Temple prayer' : 'Science staff'}</h3>
    <div class="row">${posts.map(details).join('') || go('Hammer', 'Build a Science Hall', 'build')}</div>
    <small>${temple ? 'Each seated faith dot contributes to one shared project.' : 'Staff a completed Science Hall. Discoveries apply to all current and future dots of that type.'}</small>
    </section></div>
    <div class="projects">${projects(w, track)
      .map((p) => {
        const active = p.id === f[track],
          progress = f.progress[p.id] || 0
        return `<div class="card ${active ? 'active' : ''}"><h4>${esc(p.name)}</h4>
        <p>${esc(p.description)}</p>
        ${!p.done ? meter(progress, p.cost) : ''}
        <div class="between"><small>${p.done ? '✓ Complete' : Math.floor(progress) + ' / ' + p.cost + ' pts'}</small>
        ${p.blocked ? (p.done ? '' : '<small>' + esc(p.blocked) + '</small>') : btn(active ? 'In progress' : temple ? 'Ponder' : 'Research', track, { id: p.id }, '', active)}</div></div>`
      })
      .join('')}</div>`
}

function institution(w: World, e: Entity) {
  const role = specialistType(e)!,
    list = roster(w).filter((d) => d.post === e.id),
    count = slots(w, e)
  const prayer = role === 'faith',
    track = prayer ? 'ponder' : 'research'
  const seats = Array.from({ length: count }, (_, seat) => {
    const d = list.find((x) => x.seat === seat)
    return d
      ? `<div class="seat"><div>${details(d)}<small>${esc(output(w, d))}</small></div>${btn('Release', 'release', { actor: d.id })}</div>`
      : btn(
          'Assign ' + (prayer ? 'prayer' : role) + ' · ' + (seat + 1),
          'panel',
          { panel: 'assign', id: e.id, seat },
          'open-seat',
        )
  })
  return `<div class="inspect-grid"><section><h3>${prayer ? 'Main temple' : buildings[e.type].name}</h3>
    ${prayer ? `<strong>${Math.floor(w.factions.p.charge)} mana · +${manaRate(w)}/s</strong>` : ''}
    <p>${description[e.type]}</p>
    <div class="row">${locate(e)}${prayer ? go('Boxes', 'Stores', 'stock') : ''}</div></section>
    <section><h3>${prayer ? 'Prayer seats' : 'Staff'} · ${list.length}/${count}</h3><div class="seats">${seats.join('')}</div></section>
    ${role === 'military' ? '' : `<section>${current(w, track)}<div class="row">${go(prayer ? 'Sparkles' : 'Atom', prayer ? 'Ponder upgrades' : 'Browse research', track, 'primary')}</div></section>`}
  </div>`
}
export function staffing(w: World, b: Entity, candidate?: string, seat?: number) {
  const role = specialistType(b)!,
    dots = roster(w)
  if (dots.filter((d) => d.post === b.id).length >= slots(w, b))
    return '<p>All positions are occupied. Release a specialist to open a position.</p>' + details(b)
  const eligible = dots.filter((d) => !d.post && (d.dotType === 'worker' || d.dotType === role))
  const header = `<h3>${esc(b.name)} · ${title(role)}</h3><p>${description[b.type]}</p>`
  if (candidate) {
    const dot = eligible.find((d) => d.id === candidate)
    if (!dot) return '<p>This dot is no longer available.</p>' + details(b)
    const convert = dot.dotType === 'worker'
    return (
      header +
      `<div class="card"><h4>${icon(roles[role])} ${esc(dot.name)} → ${title(role)}</h4>
      <p>${convert ? 'This change is permanent. Releasing the dot frees its post, but it can never return to worker duties or take another specialization.' : 'This specialist will return to duty.'}</p>
      <div class="row">${btn('Cancel', 'prev')}${btn(convert ? 'Confirm permanent change' : 'Assign to post', 'assign', { target: b.id, actor: dot.id, seat, confirm: true }, 'primary')}</div></div>`
    )
  }
  return (
    header +
    (eligible.length
      ? eligible
          .map(
            (d) => `<div class="card between">
    <div><h4>${icon(roles[d.dotType])}${esc(d.name)} · ${title(d.dotType)}</h4><small>${esc(d.status)}</small></div>
    ${btn('Choose ' + d.name, 'panel', { panel: 'convert', id: b.id, candidate: d.id, seat })}</div>`,
          )
          .join('')
      : '<p>Spawn a new worker or release a compatible specialist first.</p>' +
        nav('View God', 'inspect', w.factions.p.god))
  )
}

export function inspect(w: World, e: Entity, actor: Entity) {
  if (e.kind === 'resource') return deposit(w, e, actor)
  if (e.kind === 'god' || e.kind === 'dot') return unit(w, e)
  if (e.kind === 'landmark')
    return `<h3>Landmark</h3><p>${e.type === 'ruin' ? 'The remains of an abandoned temple.' : 'A temple belonging to another civilization.'}</p>${locate(e)}`
  const def = buildings[e.type]
  if (!e.built || e.upgrading) {
    const cost = e.upgrading ? upgradeCost : def.cost,
      time = e.upgrading ? upgradeTime : def.time
    return `<div class="inspect-grid"><section><h3>Construction</h3>
      <strong>${esc(e.status)}</strong>${meter(e.work, time)}
      <small>${Math.floor((100 * e.work) / time)}% built</small></section>
      <section><h3>Materials delivered</h3>
      ${codes
        .filter((g) => cost[g])
        .map((g) => '<p>' + goods[g] + ' · ' + (e.inv[g] || 0) + ' / ' + cost[g] + '</p>')
        .join('')}</section>
      <section><h3>Supply and build</h3><div class="row">
      ${btn('Help with God', 'assist', { target: e.id }, 'primary')}
      ${actor.kind === 'dot' && actor.dotType === 'worker' ? btn('Send ' + actor.name, 'assist', { actor: actor.id, target: e.id }) : ''}
      ${locate(e)}</div><small>Workers automatically haul supplies from the temple.</small></section></div>`
  }
  if (e.type === 'house')
    return `<h3>${e.upgraded ? 12 : 6} beds</h3>
    ${e.upgraded ? 'Fully upgraded' : `<p>Expand to 12 beds · ${manifest(upgradeCost)}</p>${canUpgrade(w, e) ? go('Atom', 'Research larger houses', 'research') : btn('Upgrade house', 'upgrade', { target: e.id }, 'primary')}`}
    ${locate(e)}`
  return institution(w, e)
}

export function buildList(w: World) {
  return `<p>Place a blueprint near First Light. Workers collect and deliver the materials.</p>
    <div>${['house', 'hall', 'station']
      .map((type) => {
        const b = buildings[type],
          locked = type === 'station' && !w.factions.p.levels.military
        return `<div class="card"><h4>${icon(buildingIcons[type])}${b.name}</h4><p>${description[type]}</p>
        <small>${manifest(b.cost)} · ${b.time}s with one worker</small>
        <div class="row">${locked ? go('Atom', 'Research military construction', 'research') : btn('Place ' + b.name, 'aim', { type }, 'primary')}</div></div>`
      })
      .join('')}</div>`
}
export function people(w: World) {
  const all = roster(w)
  return (Object.keys(roles) as DotType[])
    .map((role) => {
      const group = all.filter((d) => d.dotType === role)
      return `<div class="card"><h4>${icon(roles[role])}${title(role)} · ${group.length}</h4>
      ${group.map((d) => `<div class="between">${details(d)}<small>${esc(output(w, d))}</small>${focus('Locate', d.id)}</div>`).join('')}</div>`
    })
    .join('')
}
export function stock(w: World) {
  const f = w.factions.p,
    home = w.entities[f.temple],
    g = w.entities[f.god],
    all = live(w)
  return codes
    .map((code) => {
      const sources = all
        .filter((e) => e.kind === 'resource' && e.type === code && e.seen)
        .sort((a, b) => dist(a, home) - dist(b, home))
      return `<div class="card"><h4 style="color:${colors[code]}">${icon(symbols[code])}${goods[code]}</h4>
      <p>${code === 'N' ? 'Cannot be mined' : (home.inv[code] || 0) + ' stored · ' + (g.inv[code] || 0) + ' in god cargo'}</p>
      <small>${sources.filter((e) => e.surveyed).length} of ${sources.length} known deposits surveyed</small>
      ${sources.map((e) => `<div class="between">${nav((e.surveyed ? 'Surveyed' : 'Unsurveyed') + ' · ' + Math.round(dist(e, home)) + ' away', 'inspect', e.id)}${focus('Locate', e.id)}</div>`).join('')}</div>`
    })
    .join('')
}
