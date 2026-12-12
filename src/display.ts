import { neighborColor } from './regions'
import { esc, attr, btn, icon, ib, action, go, nav, focus, type Icon } from './ui'
import { worlds, archivePanel } from './archive'
import { audioPanel } from './audio'
import { palette, hex, spawnStatus } from './sim'
import { type World, type Point, live, dist } from './model'
import { buildings, spawnIron, spawnMana } from './data'
import { canRekindle, placement, capacity } from './economy'
import { manaRate, projects } from './progression'
import {
  inspect,
  staffing,
  projectList,
  people,
  stock,
  buildList,
  glyph,
  cargo,
  material,
} from './inspectors'

const medallion = `<svg width="104" height="70" viewBox="-52 -35 104 70" fill="none" stroke="currentColor"><circle r="22"/><circle r="28" stroke-dasharray="1 5.28"/><path d="M-52 0H-32M32 0H52M0 -35V-24M0 35V24"/><path fill="currentColor" d="M0 -20L3 -4 14 -0 3 4 0 20 -3 4 -14 0 -3 -4Z"/></svg>`
export function titleScreen() {
  const latest = worlds[0]
  const main = (i: Icon, name: string, a: string, p: any, primary = false) =>
    `<button ${attr(a, p)} class="launch ${primary ? 'primary' : ''}">${icon(i, 20)}${name}${primary ? icon('ArrowRight', 19) : ''}</button>`
  return `<div id="start">
 <div class="tools">${ib('Volume2', 'Audio', 'panel', { panel: 'audio' })}${ib('Settings', 'Settings', 'panel', { panel: 'settings' })}</div>
 <div class="intro"><div class="mark">${medallion}</div><h1>VOTIVE</h1>
 ${latest ? main('Play', 'Continue', 'continue', {}, true) : ''}
 ${main('Plus', 'New Universe', 'panel', { panel: 'new' }, !latest)}
 ${main('Archive', 'Saved Worlds', 'panel', { panel: 'saves' })}</div>
 <div class="foot">${go('BookOpen', 'How to play', 'guide')}</div>
 </div>`
}
export const randomSeed = () =>
  crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase().padStart(7, '0')
export const setup = () => ({
  name: '',
  color: palette[0],
  seed: randomSeed(),
})
export type Setup = ReturnType<typeof setup>
export const keymap: Record<string, string> = {
  god: 'g',
  home: 'h',
  build: 'b',
  pause: ' ',
  in: '+',
  out: '-',
}
export function settingsData() {
  return {
    motion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    contrast: false,
    left: false,
    outline: false,
    scale: 100,
    keys: { ...keymap },
    perf: false,
  }
}
export type Pref = ReturnType<typeof settingsData>
function toggle(key: string, label: string, p: Pref) {
  return `<label class="toggle"><input type="checkbox" ${attr('pref', { key })} ${p[key as keyof Pref] ? 'checked' : ''}>${label}</label>`
}
function setupPanel(o: Setup, p: Pref) {
  const neighbor = neighborColor(o.seed, o.color)
  return `<label>Civilization<input maxlength="36" placeholder="Aster" value="${esc(o.name)}" ${attr('setup', { key: 'name' })}></label>
 <h3>Choose your color</h3><div class="swatches">${palette.map((color) => `<button aria-label="Color ${color}" class="swatch" ${attr('setup', { key: 'color', value: color })}><span style="background:${color}">${color === o.color ? icon('Check') : ''}</span></button>`).join('')}
 <label class="swatch custom"><input type="color" value="${o.color}" aria-label="Custom color" ${attr('setup', { key: 'color' })}></label></div>
 <svg class="sample-map" viewBox="0 0 260 60" aria-label="Temple, ship, worker and neighboring temple color preview"><g transform="translate(48 30)" stroke="#f1ce94" fill="none"><circle r="24" stroke-dasharray="15 4"/><circle r="18" stroke="${o.color}" stroke-width="2" stroke-dasharray="10 4"/><circle r="11"/><path fill="#f1ce94" d="M0-9L2-2L7 0L2 2L0 9L-2 2L-7 0L-2-2Z"/></g><path transform="translate(118 28) rotate(-25) scale(1.26)" fill="${o.color}" stroke="${p.outline ? '#edf2f7' : 'none'}" d="M15 0L-10-11L-8-7L-13-8L-7 0L-13 8L-8 7L-10 11Z"/><circle cx="166" cy="30" r="5" fill="${o.color}"/><circle cx="216" cy="30" r="5" fill="${neighbor}"/><path d="M210 39h12" stroke="${neighbor}"/></svg>
 <div class="row samples"><span style="color:${o.color}">● You</span><span style="color:${neighbor}">● Neighbor</span></div>
 ${Math.hypot(...hex(o.color)) < 165 ? '<p class="warn">Low contrast against space. Try a keyline.</p>' : ''}
 <div class="row">${toggle('outline', 'Keyline', p)}</div>
 <label>Universe seed</label><div class="slider"><input maxlength="80" aria-label="Seed" placeholder="Generate on start" value="${esc(o.seed)}" ${attr('setup', { key: 'seed' })}>${ib('Clipboard', 'Copy seed', 'copy')}${ib('RotateCcw', 'New seed', 'shuffle')}</div>
 <div class="sticky">${action('ArrowRight', 'Begin universe', 'begin', {}, 'primary wide')}</div>`
}
function settings(p: Pref) {
  return `<h3>Sound</h3>${audioPanel()}<h3>Display</h3>
 ${toggle('motion', 'Reduce motion', p)}${toggle('contrast', 'High contrast', p)}${toggle('outline', 'Exterior keyline', p)}${toggle('left', 'Left-handed controls', p)}${toggle('perf', 'Performance overlay', p)}
 <label>Text size · ${p.scale}%<input type="range" min="100" max="150" step="10" value="${p.scale}" ${attr('pref', { key: 'scale' })}></label>
 <h3>Keyboard</h3><p>Choose a command and press its new key.</p>
 ${Object.entries(p.keys)
   .map(
     ([key, v]) =>
       `<div class="between">${esc(({ god: 'Find god', home: 'Home', pause: 'Pause', in: 'Zoom in', out: 'Zoom out', build: 'Build' } as any)[key])}${btn(v === ' ' ? 'Space' : v.toUpperCase(), 'key', { key })}</div>`,
   )
   .join('')}
 ${btn('Reset keys', 'resetKeys')}`
}
export const clock = (tick: number) =>
  [Math.floor(tick / 72000), Math.floor(tick / 1200) % 60, Math.floor(tick / 20) % 60]
    .map((i) => String(i).padStart(2, '0'))
    .join(':')

export interface View {
  panel: string
  selected: string
  actor: string
  follow: string
  camera: Point & { z: number }
  previousCamera?: Point & { z: number }
  pin: string
  hints: boolean
  hover?: string
  hoverPoint?: Point
  expanded?: boolean
  picks?: string[]
  candidate?: string
  seat?: number
  stack: { fields: Record<string, unknown>; scroll: number; open: boolean[] }[]
  plans: { type: string; p: Record<string, any> }[]
}
export interface Session {
  w?: World
  slot: string
  readOnly: boolean
  v: View
  pref: Pref
  o: Setup
  speed: number
  aim?: { params: { type: string }; pos: Point; finger?: Point }
}

const guide = `<h3>Light the temple</h3>
<p>Select the iron ore near your god. Choose <strong>Survey with God</strong>, then select it again and mine. With eight iron and eight mana, spawn a worker. Dots mine surveyed iron and haul it to First Light.</p>
<h3>Make a choice</h3>
<p>Select your temple and assign a worker to prayer. This permanently changes the circle into a triangle. Faith dots restore mana while they ponder an upgrade together. Release a specialist to move them to another compatible post.</p>
<h3>Grow the settlement</h3>
<p>Use Build to place a Science Hall. Workers deliver supplies and construct it. You can also select its outline to help with God. Assign a scientist and research copper extraction. Survey each new deposit before mining it.</p>
<p>Build houses to make room for more dots. Auto-spawn uses iron in the god's hold first, then nearby temple stock. Turn it off to save ore for construction.</p>
<h3>Navigate</h3>
<p>Drag to pan. Pinch or scroll to zoom. Tap a unit to control it, then tap open space to move. Right-click a deposit or construction site to give an order. Use Auto to return a worker to its own tasks.</p>
<p>G finds the god, H goes home, B opens Build and Space pauses. While the map has focus, Tab previews nearby objects and Enter inspects them. Escape closes a panel or cancels placement.</p>`

const titles: Record<string, string> = {
  new: 'New Universe',
  guide: 'How to play',
  settings: 'Settings',
  saves: 'Saved Worlds',
  audio: 'Audio',
  menu: 'Universe',
  focus: 'Focus',
  build: 'Build',
  people: 'Population',
  stock: 'Resources',
  time: 'Time',
  pick: 'Choose a target',
  assign: 'Assign a dot',
  convert: 'Permanent specialization',
  research: 'Research',
  ponder: 'Pondering',
  resume: 'Welcome back',
  history: 'Chronicle',
  buildings: 'Buildings',
}
function content(s: Session): string {
  const { v, w, pref, o } = s
  switch (v.panel) {
    case 'new':
      return setupPanel(o, pref)
    case 'audio':
      return audioPanel()
    case 'settings':
      return settings(pref)
    case 'saves':
      return archivePanel(s.slot)
    case 'guide':
      return guide
  }
  if (!w) return ''
  const f = w.factions.p,
    e = w.entities[v.selected],
    home = w.entities[f.temple]
  switch (v.panel) {
    case 'inspect':
      return inspect(w, e, w.entities[v.actor])
    case 'assign':
    case 'convert':
      return staffing(w, e, v.candidate, v.seat)
    case 'research':
    case 'ponder':
      return projectList(w, v.panel)
    case 'people':
      return people(w)
    case 'stock':
      return stock(w)
    case 'build':
      return buildList(w)
    case 'buildings':
      return live(w, 'p')
        .filter((b) => b.kind === 'building')
        .map(
          (b) =>
            `<div class="card"><div class="between">${nav(b.name, 'inspect', b.id)}${focus('Locate', b.id)}</div>
      <small>${b.built && !b.upgrading ? buildings[b.type].name : esc(b.status)} · ${Math.round(b.x)}, ${Math.round(b.y)}</small></div>`,
        )
        .join('')
    case 'pick':
      return (
        '<div class="stack">' +
        (v.picks || []).map((id) => btn(w.entities[id].name, 'choose', { id })).join('') +
        '</div>'
      )
    case 'focus':
      return `<div class="grid">${action('Navigation', 'Find God', 'focus', { id: f.god })}${action('Landmark', home.name, 'focus', { id: f.temple })}
      ${v.previousCamera ? btn('Previous view', 'backMap') : ''}${v.follow ? btn('Stop following', 'unfollow') : ''}${go('Users', 'Population', 'people')}${go('Home', 'Buildings', 'buildings')}</div>`
    case 'time':
      return `<div class="between"><strong>${clock(w.tick)}</strong><small>Simulation speed</small></div>
      <div class="row">${[0, 1, 2, 4].map((value) => btn(value ? value + '×' : 'Pause', 'speed', { value }, s.speed === value ? 'primary' : '')).join('')}</div>
      ${v.plans.length ? '<h3>On resume</h3>' + v.plans.map(({ type, p }, i) => `<div class="between">${esc(type)} · ${esc(w.entities[p.target]?.name || p.id || p.type || '')}${btn('Remove', 'remove', { i })}</div>`).join('') : '<p>Orders given while paused run in sequence when you resume.</p>'}`
    case 'resume':
      return `<h3>${esc(f.name)} · ${clock(w.tick)}</h3><p>${esc(w.events[0]?.text || 'Your temple awaits.')}</p>${action('Play', 'Resume', 'resume', {}, 'primary')}`
    case 'history':
      return (
        w.events
          .map(
            (event) =>
              `<div class="between"><small>${clock(event.tick)}</small>${event.target ? nav(event.text, 'inspect', event.target) : esc(event.text)}</div>`,
          )
          .join('') || '<p>No events yet.</p>'
      )
    case 'menu':
      return `<div class="between"><strong>${esc(f.name)} · ${clock(w.tick)}</strong>${btn('Seed ' + w.seed, 'copy')}</div>
      <div class="grid">${go('Home', 'Buildings', 'buildings')}${go('ScrollText', 'Chronicle', 'history')}${go('BookOpen', 'How to play', 'guide')}${go('Settings', 'Settings', 'settings')}
      ${btn(v.hints ? 'Hide hints' : 'Show hints', 'hints')}${btn('Save now', 'save', {}, '', s.readOnly)}${go('Archive', 'Saved Worlds', 'saves')}${btn('Export', 'export')}${btn('Exit to title', 'exit')}</div>`
    default:
      return ''
  }
}

function hint(w: World) {
  const f = w.factions.p,
    g = w.entities[f.god],
    home = w.entities[f.temple]
  const own = live(w, 'p'),
    hall = own.find((b) => b.type === 'hall')
  const target = (i: Icon, label: string, id: string) => action(i, label, 'panel', { panel: 'inspect', id })
  if (canRekindle(w) && !f.kindling) return action('RotateCcw', 'Rekindle at the temple', 'rekindle')
  const status = spawnStatus(w)
  const needWorker = !own.some((d) => d.kind === 'dot' && d.dotType === 'worker')
  if (
    f.lastSpawn === null ||
    (needWorker && !g.task && status.iron < spawnIron && status.dots < status.beds)
  ) {
    const iron = live(w)
      .filter((b) => b.seen && b.type === 'O')
      .sort((a, b) => Number(b.surveyed) - Number(a.surveyed) || dist(a, home) - dist(b, home))[0]
    if (!iron) return ''
    if (status.iron >= spawnIron && !status.blocked) return target('Sparkles', 'Spawn your first dot', g.id)
    if (g.task?.kind === 'survey') return target('Eye', 'Surveying ' + w.entities[g.task.target!].name, g.id)
    if (g.task?.kind === 'mine')
      return target('Navigation', 'Gathering iron · ' + status.iron + ' / ' + spawnIron, g.id)
    if (f.lastSpawn !== null && iron.surveyed)
      return target('Hexagon', 'Mine iron for another worker', iron.id)
    return target('Eye', iron.surveyed ? 'Mine 8 iron with God' : 'Survey the nearby iron ore', iron.id)
  }
  if (!own.some((d) => d.dotType === 'faith' && d.post))
    return target('Triangle', 'Assign a dot to prayer', f.temple)
  if (needWorker && !status.blocked) return target('Sparkles', 'Spawn a worker', g.id)
  if (needWorker && status.dots >= status.beds) {
    const site = own.find((b) => b.type === 'house' && !b.built)
    return site
      ? target('Hammer', 'Help build the house', site.id)
      : go('Home', 'Build a house for more dots', 'build')
  }
  if (!hall) return go('Hammer', 'Build a Science Hall', 'build')
  if (!hall.built) return target('Hammer', 'Help build the Science Hall', hall.id)
  if (!own.some((d) => d.dotType === 'scientist' && d.post))
    return target('Hexagon', 'Assign a scientist', hall.id)
  if (!f.research && !f.levels.copper) return go('Atom', 'Research copper extraction', 'research')
  for (const track of ['research', 'ponder'] as const) {
    const project = projects(w, track).find((x) => x.id === f[track])
    if (project)
      return go(
        track === 'ponder' ? 'Sparkles' : 'Atom',
        project.name + ' · ' + Math.floor((100 * (f.progress[project.id] || 0)) / project.cost) + '%',
        track,
      )
  }
  return ''
}

function hud(s: Session) {
  const w = s.w!,
    { aim, v, speed } = s,
    f = w.factions.p,
    home = w.entities[f.temple],
    unit = w.entities[v.actor]
  if (aim) {
    const issue = placement(w, aim.params.type, aim.pos)
    return `<div class="aim glass"><strong>${buildings[aim.params.type].name}</strong> · ${esc(issue || 'Ready to build')}
      <small>Click to place, or tap a site and confirm.</small><div class="row">${btn('Cancel', 'cancelAim')}${btn('Confirm', 'commit', {}, 'primary', !!issue)}</div></div>`
  }
  const { dots, beds, blocked, remaining } = spawnStatus(w)
  const mana = Math.floor(f.charge),
    rate = manaRate(w)
  const hintAction = !v.panel && v.hints ? hint(w) : ''
  const top = `<header class="glass">
    <div class="strip economy">
      <button class="town" aria-label="Main temple" ${attr('panel', { panel: 'inspect', id: f.temple })}>${icon('Landmark')}<span>${esc(f.name)}<small>${home.name}</small></span><b>✦</b></button>
      <button class="stores" aria-label="Resources" ${attr('panel', { panel: 'stock' })}>${material('O', home.inv.O || 0)}${f.levels.copper ? material('C', home.inv.C || 0) : ''}</button>
      <button aria-label="Population" title="Population and beds" ${attr('panel', { panel: 'people' })}>${icon('Users', 16)}${dots}/${beds}</button>
    </div>
    <div class="mana ${mana < 20 ? 'low' : ''}"><button ${attr('panel', { panel: 'inspect', id: f.temple })} aria-label="Mana and prayer" title="Temple prayer">
      ${icon('Droplet', 17)}<span>${mana}<span class="max-mana">/100</span><small>${f.kindling ? Math.ceil(f.kindling) + ' starter' : '+' + rate + '/s'}</small></span><i style="width:${mana}%"></i></button></div>
    <div class="objective">${hintAction ? '<div class="hint glass">' + hintAction + '</div>' : ''}</div>
    <div class="strip controls">${ib(speed ? 'Pause' : 'Play', speed ? 'Pause' : 'Play', 'pause')}
      <button aria-label="Time" ${attr('panel', { panel: 'time' })}><span class="secondary">${clock(w.tick)}</span>${speed}×${v.plans.length ? ' +' + v.plans.length : ''}</button>
      ${ib('Menu', 'Menu', 'panel', { panel: 'menu' })}</div></header>`
  if (v.panel) return top
  const god = unit.kind === 'god'
  return (
    top +
    `<div class="orders glass">
    <div class="strip unit">
      <button class="subject" ${attr('panel', { panel: 'inspect', id: unit.id })}>${icon(glyph(unit), 21)}<span>
        <strong>${esc(unit.name)}</strong><small class="vitals">${god ? '2× work' : unit.dotType}</small><small>${esc(unit.status)}</small></span></button>
      ${
        god
          ? `<button class="hold" aria-label="God cargo" ${attr('panel', { panel: 'inspect', id: unit.id })}>${material('O', unit.inv.O || 0)}<small>${cargo(unit)}/${capacity(w, unit)}</small></button>
      <button class="primary create" aria-label="Spawn dot" title="${esc(blocked || 'Spawn dot')}" ${attr('birth', { target: unit.id })} ${blocked ? 'disabled' : ''}>
        ${remaining ? Math.ceil(remaining / 20) + 's' : 'Spawn dot'}<small>${f.autoSpawn ? 'Auto · ' : ''}${spawnIron} iron · ${spawnMana} mana</small></button>
      <button class="auto-toggle" role="switch" aria-label="Auto-spawn" title="Auto-spawn" aria-checked="${f.autoSpawn}" ${attr('autoSpawn', { enabled: !f.autoSpawn })}>${icon('RotateCcw', 16)}<span>Auto</span></button>
      ${canRekindle(w) && !f.kindling ? btn('Rekindle', 'rekindle') : ''}
      ${cargo(unit) ? ib('Home', 'Return and unload', 'unload') : ''}`
          : (unit.dotType === 'worker' ? btn('Auto', 'auto', { actor: unit.id }) : '') +
            ib('Navigation', 'Find God', 'focus', { id: f.god })
      }
    </div>
    <div class="zoom strip">${ib('Plus', 'Zoom in', 'zoom', { by: 1.3 })}${ib('Minus', 'Zoom out', 'zoom', { by: 1 / 1.3 })}${ib('Focus', 'Focus', 'panel', { panel: 'focus' })}</div>
    <div class="strip mainbar">${v.follow ? ib('X', 'Stop following', 'unfollow') : ''}${go('Hammer', 'Build', 'build')}${action('Landmark', 'Temple', 'panel', { panel: 'inspect', id: f.temple })}${go('Atom', 'Science', 'research')}</div>
  </div>`
  )
}
function sheet(s: Session) {
  const { v, w } = s,
    selected = w && v.panel === 'inspect' ? w.entities[v.selected] : undefined
  const title = selected
    ? icon(glyph(selected), 22) + '<span>' + esc(selected.name) + '</span>'
    : titles[v.panel]
  const resize = w
    ? ib(
        v.expanded ? 'ChevronDown' : 'ChevronRight',
        v.expanded ? 'Collapse' : 'Expand',
        'expand',
        {},
        v.expanded ? '' : 'expand',
      )
    : ''
  return `<aside id="sheet" class="glass ${w ? 'dock' : 'solo'} ${selected ? 'inspector' : ''} ${v.expanded ? 'expanded' : ''}" aria-labelledby="sheet-name" data-panel="${esc(v.panel)}">
    <div class="panelhead">${v.stack.length ? ib('ArrowLeft', 'Back', 'prev') : ''}<h2 id="sheet-name">${title}</h2>${resize}${ib('X', 'Close', 'close')}</div>
    <div class="body" id="body-${esc(v.panel + '-' + v.selected)}"><div class="sheet-content">${content(s)}</div></div></aside>`
}
export function markup(s: Session) {
  const { v, w } = s
  const classes = [s.pref.scale >= 130 && 'large', s.pref.left && 'left', w && v.panel && 'open'].filter(
    Boolean,
  )
  return `<div id="app" class="${classes.join(' ')}">${w ? hud(s) : !v.panel ? titleScreen() : ''}${v.panel ? sheet(s) : ''}</div>`
}
