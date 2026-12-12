import {
  Archive,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Crosshair,
  Factory,
  Flame,
  Focus,
  Globe,
  Hammer,
  Home,
  Layers,
  Menu,
  Minus,
  Orbit,
  Pause,
  Play,
  Plus,
  Radio,
  Search,
  Settings,
  ShipWheel,
  Star,
  Sun,
  Users,
  X,
  Volume2,
  Map,
  Boxes,
  Navigation,
  Compass,
  Landmark,
  Sparkles,
  Bell,
  Triangle,
  ScrollText,
  Shield,
  Route,
  Clock,
  Milestone,
  Clipboard,
  Hexagon,
  Package,
  Target,
  Eye,
  Pin,
  Square,
  Diamond,
  Snowflake,
  Zap,
  Atom,
  Microchip,
  Droplet,
  RotateCcw,
} from 'lucide'
import { UI, esc, attr, btn, nav, focus } from './ui'
import { worlds, archivePanel } from './archive'
import { audioPanel } from './audio'
import { palette, hex, rivalColors } from './sim'
import { World, Good, Entity, dist, live } from './model'
import { capacity, housing, beds, placement } from './economy'
import { count, codes, audit } from './stock'
import { goods, ages, buildings } from './data'
import { panelCivic, powerInfo } from './civic'
import { challengeIntention } from './civicPanel'
import { panelWar, ritualStrip } from './war'
import { panelFrontier } from './frontier'
import { orderPreview } from './war'
import { panelSteward, planDetail, placementDetail } from './steward'
import { biome } from './regions'
const icons = {
  Archive,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Crosshair,
  Factory,
  Flame,
  Focus,
  Globe,
  Hammer,
  Home,
  Layers,
  Menu,
  Minus,
  Orbit,
  Pause,
  Play,
  Plus,
  Radio,
  Search,
  Settings,
  ShipWheel,
  Star,
  Sun,
  Users,
  X,
  Volume2,
  Map,
  Boxes,
  Navigation,
  Compass,
  Landmark,
  Sparkles,
  Bell,
  Triangle,
  ScrollText,
  Shield,
  Route,
  Clock,
  Milestone,
  Clipboard,
  Hexagon,
  Package,
  Target,
  Eye,
  Pin,
  Square,
  Diamond,
  Snowflake,
  Zap,
  Atom,
  Microchip,
  Droplet,
  RotateCcw,
}
type Icon = keyof typeof icons
export function icon(i: Icon, size = 18) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${icons[
    i
  ]
    .map(
      ([tag, attrs]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(attrs)
          .map(([k, v]) => k + '="' + v + '"')
          .join(' ') +
        '/>',
    )
    .join('')}</svg>`
}
export const ib = (i: Icon, label: string, a: string, p: any = {}, cls = '') =>
  `<button ${attr(a, p)} class="ib ${cls}" title="${esc(label)}" aria-label="${esc(label)}">${icon(i, 20)}</button>`
function action(i: Icon, label: string, a: string, p: any = {}, cls = '') {
  return `<button ${attr(a, p)} class="act ${cls}">${icon(i, 19)}<span>${esc(label)}</span></button>`
}
const go = (i: Icon, label: string, panel: string, cls = '') => action(i, label, 'panel', { panel }, cls)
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
  aggression: 40,
  productivity: 1,
  abundance: 1,
})
export type Setup = ReturnType<typeof setup>
export const keymap: Record<string, string> = {
  god: 'g',
  home: 'h',
  build: 'b',
  pause: ' ',
  in: '+',
  out: '-',
  first: '1',
  second: '2',
}
export function settingsData() {
  return {
    motion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    contrast: false,
    left: false,
    outline: false,
    insignia: true,
    scale: 100,
    keys: { ...keymap },
    perf: false,
  }
}
export type Pref = ReturnType<typeof settingsData>
function toggle(key: string, label: string, p: Pref) {
  return `<label class="toggle"><input type="checkbox" ${attr('pref', { key })} ${p[key as keyof Pref] ? 'checked' : ''}>${label}</label>`
}
function sliders(o: Setup) {
  return `<h3>Rival civilizations</h3>${(['aggression', 'productivity', 'abundance'] as const)
    .map((key, i) => {
      const value = o[key],
        name = ['Aggression', 'Productivity', 'Resource abundance'][i],
        step = i ? 0.1 : 1
      return `<label class="between" for="${key}">${name} <b>${i ? value.toFixed(2) + '×' : value}</b></label>
 <div class="slider">${ib('Minus', 'Decrease ' + name, 'adjust', { key, by: -step })}<input id="${key}" type="range" min="${i ? 0.5 : 0}" max="${i ? 2 : 100}" step="${step}" value="${value}" ${attr('setup', { key })}>${ib('Plus', 'Increase ' + name, 'adjust', { key, by: step })}${ib('RotateCcw', 'Reset ' + name, 'adjust', { key, reset: true })}</div>
 <small>${['At 0, defend only. At 100, take greater risks from the next planning pass.', 'Changes rival work speed from the next tick. Travel and combat stay equal.', 'Changes reserves and renewal in newly generated rival homelands only.'][i]}</small>`
    })
    .join('')}
 <div class="card"><p>A neighbor can outbuild you and leave you alone.</p>${btn('Try 0 · 1.50× · 1.20×', 'peaceful')}</div>`
}
function setupPanel(o: Setup, p: Pref) {
  const rival = rivalColors(o.color)[0]
  return `<label>Civilization<input maxlength="36" placeholder="Aster" value="${esc(o.name)}" ${attr('setup', { key: 'name' })}></label>
 <h3>Choose your color</h3><div class="swatches">${palette.map((color) => `<button aria-label="Color ${color}" class="swatch" ${attr('setup', { key: 'color', value: color })}><span style="background:${color}">${color === o.color ? icon('Check') : ''}</span></button>`).join('')}
 <label class="swatch custom"><input type="color" value="${o.color}" aria-label="Custom color" ${attr('setup', { key: 'color' })}></label></div>
 <svg class="sample-map" viewBox="0 0 260 60" aria-label="Temple, ship, worker and rival preview"><g transform="translate(48 30)" stroke="#f1ce94" fill="none"><circle r="24" stroke-dasharray="15 4"/><circle r="18" stroke="${o.color}" stroke-width="2" stroke-dasharray="10 4"/><circle r="11"/><path fill="#f1ce94" d="M0-9L2-2L7 0L2 2L0 9L-2 2L-7 0L-2-2Z"/></g><path transform="translate(118 28) rotate(-25) scale(1.26)" fill="${o.color}" stroke="${p.outline ? '#edf2f7' : 'none'}" d="M15 0L-10-11L-8-7L-13-8L-7 0L-13 8L-8 7L-10 11Z"/><circle cx="166" cy="30" r="5" fill="${o.color}"/><circle cx="216" cy="30" r="5" fill="${rival}"/><path d="M210 39h12" stroke="${rival}"/></svg>
 <div class="row samples"><span style="color:${o.color}">● You</span><span style="color:${rival}">● Rival</span></div>
 ${Math.hypot(...hex(o.color)) < 165 ? '<p class="warn">Low contrast against space. Try a keyline.</p>' : ''}
 <div class="row">${toggle('outline', 'Keyline', p)}${toggle('insignia', 'Insignia', p)}</div>
 <label>Universe seed</label><div class="slider"><input maxlength="80" aria-label="Seed" placeholder="Generate on start" value="${esc(o.seed)}" ${attr('setup', { key: 'seed' })}>${ib('Clipboard', 'Copy seed', 'copy')}${ib('RotateCcw', 'New seed', 'shuffle')}</div>
 <details><summary>Rival settings <small>${o.aggression} · ${o.productivity.toFixed(1)}× · ${o.abundance.toFixed(1)}×</small></summary>${sliders(o)}</details>
 <div class="sticky">${action('ArrowRight', 'Begin universe', 'begin', {}, 'primary wide')}</div>`
}
function settings(p: Pref, inGame: boolean) {
  return `${inGame ? go('Settings', 'Rival settings', 'rival') : ''}<h3>Sound</h3>${audioPanel()}<h3>Display</h3>
 ${toggle('motion', 'Reduce motion', p)}${toggle('contrast', 'High contrast', p)}${toggle('outline', 'Exterior keyline', p)}${toggle('insignia', 'Insignia', p)}${toggle('left', 'Left-handed controls', p)}${toggle('perf', 'Performance overlay', p)}
 <label>Text size · ${p.scale}%<input type="range" min="100" max="150" step="10" value="${p.scale}" ${attr('pref', { key: 'scale' })}></label>
 <h3>Keyboard</h3><p>Choose a command and press its new key.</p>
 ${Object.entries(p.keys)
   .map(
     ([key, v]) =>
       `<div class="between">${esc(({ god: 'Find god', home: 'Home', pause: 'Pause', in: 'Zoom in', out: 'Zoom out', first: 'Power 1', second: 'Power 2', build: 'Build' } as any)[key])}${btn(v === ' ' ? 'Space' : v.toUpperCase(), 'key', { key })}</div>`,
   )
   .join('')}
 ${btn('Reset keys', 'resetKeys')}`
}
const guide = `<h3>From one to many</h3>
<p>Select an ore seam while the god is selected. At 8 ore, choose <strong>Create dot</strong>. Your first worker mines and returns 4 ore to the temple. Follow it or leave it to work. A full ship can return its cargo or create more workers.</p>
<h3>Build a chain</h3><p>Open Build. Place a habitat or depot, then a solar collector and a foundry close together. You need miners, a builder, an operator and a hauler. Inspect a building to see what it needs. Adjust Labor if a job waits.</p>
<h3>Choose a path</h3><p>Open Ages for the required receipts and your choice of alternatives. Two batches of alloy must reach their destinations. Research at home or fly to a crystal cluster to survey it. Workers can harvest it in Industry.</p>
<h3>Settle beyond home</h3><p>Survey distant renewable ore. Make coolant and circuits, build a trade dock and stage a manifest. In Expansion, dispatch a pioneer with carriers. Bring local industry online or demonstrate a useful exchange.</p>
<h3>People in uniform</h3><p>Build a powered training ground, then open Companies. Enlist a worker, choose an objective and stance, and target the map. Service removes a pair of hands from the settlement.</p>
<h3>At the altar</h3><p>Living worship earns blessings. If the god falls, choose civilians one by one to pray. Each life is given only on arrival and completed service. The clock runs at 1×. Check the forecast before going to battle.</p>
<h3>Navigate</h3><p>Tap clear space to fly, drag to pan, pinch or scroll to zoom. Tap a person to inspect. Use Focus to find home or the god. On desktop, G and H focus, B builds, Space pauses, Tab selects nearby objects on the map, and Escape cancels.</p>`
export const titles: Record<string, string> = {
  diagnostics: 'Diagnostics',
  new: 'New Universe',
  saves: 'Saved Worlds',
  settings: 'Settings',
  rival: 'Rival settings',
  audio: 'Audio',
  guide: 'How to play',
  menu: 'Universe',
  index: 'Civilization',
  focus: 'Focus',
  stock: 'Local stores',
  time: 'Time',
  pick: 'Choose a target',
  inspect: 'Inspect',
  resource: 'Resource',
  labor: 'Labor',
  build: 'Build',
  plans: 'Districts',
  people: 'People',
  buildings: 'Buildings',
  frontier: 'Explore',
  routes: 'Routes',
  ages: 'Civic ages',
  research: 'Research',
  worship: 'Worship',
  works: 'Enduring works',
  chronicle: 'Chronicle',
  army: 'Companies',
  ritual: 'The altar',
  history: 'History',
  alerts: 'Alerts',
  resume: 'Welcome back',
}
export const clock = (tick: number) =>
  [Math.floor(tick / 72000), Math.floor(tick / 1200) % 60, Math.floor(tick / 20) % 60]
    .map((i) => String(i).padStart(2, '0'))
    .join(':')
const symbols: Record<Good, Icon> = {
  O: 'Hexagon',
  I: 'Snowflake',
  X: 'Diamond',
  F: 'Atom',
  A: 'Layers',
  K: 'Droplet',
  B: 'Microchip',
  E: 'Zap',
}
const stock = (e: Entity, g: Good) =>
  `<span class="stat" title="${goods[g]}">${icon(symbols[g], 16)}${count(e.inv, g)}</span>`
export interface View {
  panel: string
  selected: string
  follow: string
  camera: { x: number; y: number; z: number }
  q: string
  filter: string
  pin: string
  hints: boolean
  [k: string]: any
}
export interface Session {
  w?: World
  slot: string
  readOnly: boolean
  v: View
  pref: Pref
  o: Setup
  speed: number
  aim?: any
}
export function context(s: Session): UI {
  const w = s.w!,
    f = w.factions.p,
    v = s.v,
    e = w.entities[v.selected] ?? w.entities[f.god]
  const city = w.entities[e.owner === 'p' ? e.home : ''] ?? w.entities[f.temple]
  return { w, f, e, city, panel: v.panel, selected: e.id, q: v.q, filter: v.filter, view: v }
}
export function content(s: Session): string {
  const { pref, o, w, v } = s
  switch (v.panel) {
    case 'new':
      return setupPanel(o, pref)
    case 'audio':
      return audioPanel()
    case 'settings':
      return settings(pref, !!w)
    case 'guide':
      return guide
    case 'saves':
      return (
        (w
          ? '<div class="row">' +
            btn('Save now', 'save', {}, 'primary') +
            btn('Export current', 'export') +
            '</div>'
          : '') + archivePanel(s.slot)
      )
  }
  if (!w) return ''
  const u = context(s),
    { f, e, city, panel } = u
  const god = w.entities[f.god],
    first = w.entities[f.firstDot]
  switch (panel) {
    case 'diagnostics': {
      const trace = (w.transactions ?? [])
        .slice()
        .reverse()
        .filter((t: any) => t.owner === f.id && (!v.traceGood || t.g === v.traceGood))
      return (
        '<h3>Conservation · all factions</h3><p>Extraction and production, less physical stock, cargo, installations, caches, consumption and losses. Each balance should be zero.</p>' +
        audit(w)
          .map(
            (r) =>
              '<div class="between">' +
              btn(goods[r.g], 'set', { key: 'traceGood', value: r.g }, v.traceGood === r.g ? 'primary' : '') +
              ' ' +
              r.difference +
              ' difference</div>',
          )
          .join('') +
        '<h3>Recent local transactions</h3>' +
        btn('All goods', 'set', { key: 'traceGood', value: '' }) +
        trace
          .slice(0, 30)
          .map(
            (l: any) =>
              '<p>' +
              clock(l.tick) +
              ' · ' +
              esc(l.kind) +
              ' ' +
              l.n +
              ' ' +
              esc(l.g) +
              ' · ' +
              esc(l.reason) +
              '</p>',
          )
          .join('')
      )
    }
    case 'menu':
      return `<div class="stack"><p>${esc(f.name)} · ${clock(w.tick)}</p><div class="slider"><small>Seed · ${esc(w.seed)}</small>${ib('Clipboard', 'Copy seed', 'copy')}</div>${action('Archive', 'Save now', 'save', {}, 'primary')}${go('Layers', 'Saved Worlds', 'saves')}${go('BookOpen', 'How to play', 'guide')}${!v.hints ? btn('Restore hints', 'hints') : ''}${go('Settings', 'Settings', 'settings')}
 ${pref.perf ? go('Boxes', 'Diagnostics', 'diagnostics') : ''}${action('ArrowLeft', 'Return to title', 'exit')}</div>`
    case 'rival':
      return f.state === 'Alive' && !s.speed
        ? sliders(o) + btn('Apply on resume', 'sliders', { ...o, _panel: 'menu' }, 'primary')
        : btn('Pause to edit', 'speed', { value: 0 })
    case 'resume':
      return `<h3>${esc(f.name)} · ${clock(w.tick)}</h3><p>${esc(god.status)} · ${count(god.inv)} aboard</p><p>${esc(first ? first.name + ' · ' + first.status : 'No first worker yet.')}</p>${intention(s)}<div class="row">${btn('Resume', 'resume', {}, 'primary')}${focus('Find god', god.id)}${first ? focus('First dot', first.id) : ''}</div>`
    case 'index':
      return `<div class="grid">${go('Landmark', 'Ages', 'ages') + go('Users', 'People', 'people') + go('Hammer', 'Build', 'build') + go('Factory', 'Buildings', 'buildings') + go('Layers', 'Labor', 'labor') + go('Boxes', 'Stores', 'stock') + go('Atom', 'Research', 'research') + go('Sun', 'Worship', 'worship') + go('Compass', 'Explore', 'frontier') + go('Route', 'Routes', 'routes') + go('Shield', 'Companies', 'army') + go('Star', 'Altar', 'ritual') + go('Milestone', 'Works', 'works') + go('Map', 'Districts', 'plans') + go('ScrollText', 'History', 'history') + go('Bell', 'Alerts', 'alerts')}</div>`
    case 'time':
      return `<p>Elapsed · ${clock(w.tick)}</p><div class="row">${[0, 1, 2, 4].map((value) => btn(value ? value + '×' : 'Pause', 'speed', { value }, value === s.speed ? 'primary' : '')).join('')}</div><p>${w.plans.length} pending orders</p>${w.plans.map((x: any, i: number) => btn('Remove ' + x.type, 'remove', { i })).join('')}`
    case 'stock':
      return `<h3>${esc(city.name)}</h3><p>${beds(w, city)} of ${housing(w, city)} beds open</p>${live(w, 'p')
        .filter((b) => b.home === city.id && b.built && buildings[b.type]?.storage)
        .map(
          (b) =>
            `<div class="card">${nav(b.name, 'inspect', b.id)}<p>${count(b.inv)} / ${buildings[b.type].storage}</p>${codes.map((g) => `<div class="between">${goods[g]} ${stock(b, g)}</div>`).join('')}</div>`,
        )
        .join('')}`
    case 'focus':
      return `<div class="stack">${focus('Find god', god.id)}${focus('Home', f.temple)}${first ? focus(first.name, first.id) : ''}${btn('Last event', 'last') + btn('Previous view', 'backMap')}${live(
        w,
        'p',
      )
        .filter((b) => b.star || b.type === 'hub')
        .map((b) => focus(b.name, b.id))
        .join('')}${go('Users', 'All people', 'people')}</div>`
    case 'pick':
      return v.picks
        .map((id: string) => {
          const b = w.entities[id]
          return btn(b.name + ' · ' + b.status, 'choose', { id, death: f.ritual?.tick }, 'wide')
        })
        .join('')
    case 'history':
    case 'alerts':
      return (
        (panel === 'history' ? go('ScrollText', 'Chronicle', 'chronicle') : '') +
        (w.events
          .filter(
            (item) =>
              (panel === 'history' || ['alert', 'fall', 'route'].includes(item.kind)) &&
              item.text.toLowerCase().includes(v.q.toLowerCase()),
          )
          .map(
            (item) =>
              `<div class="card"><small>${clock(item.tick)}</small><p>${esc(item.text)}</p>${item.target ? focus('Locate', item.target) : ''}</div>`,
          )
          .join('') || '<p>No matching events yet.</p>')
      )
  }
  return panelSteward(u) || panelCivic(u) || panelWar(u) || panelFrontier(u) || '<p>No records yet.</p>'
}
export function intention(s: Session) {
  const { v, w } = s
  if (!w) return ''
  const f = w.factions.p,
    g = w.entities[f.god],
    first = w.entities[f.firstDot]
  const challenge = challengeIntention(f, v)
  if (v.alarm && w.tick - v.alarm.tick < 240)
    return (
      '<div class="hint glass warn">' +
      action('Bell', v.alarm.text, 'alertAt', { id: v.alarm.target }) +
      ib('X', 'Dismiss alert', 'set', { key: 'alarm', value: null }) +
      '</div>'
    )
  if (!v.hints && !v.pin && !f.mark && !challenge) return ''
  let a = 'panel',
    p: any = { panel: 'ages' },
    label = 'Choose your next civic path'
  const all = live(w, 'p'),
    pin = w.entities[v.pin || f.mark]
  if (challenge) {
    label = challenge
    p = { panel: 'chronicle' }
  } else if (pin) {
    a = 'focus'
    p = { id: pin.id }
    label = pin.name + ' · ' + pin.status
  } else if (!v.hints) return ''
  else if (!first && !g.fab) {
    if (count(g.inv, 'O') >= 8) {
      label = 'Create a dot with 8 ore'
      a = 'birth'
      p = { target: g.id }
    } else if (g.task?.phase === 'mine') {
      label = 'Mining · ' + count(g.inv, 'O') + ' / 8 ore'
      a = 'focus'
      p = { id: g.id }
    } else {
      label = 'Select the ore to mine.'
      a = 'lookAt'
      p = { x: 48, y: -18 }
    }
  } else if (g.fab && !first) {
    label = 'Creating your first worker'
    a = 'focus'
    p = { id: g.id }
  } else if (first && !first.dead && !f.proof?.ore) {
    label = 'Follow ' + first.name + ' home'
    a = 'follow'
    p = { id: first.id }
  } else if (f.age === 1) {
    if (!all.some((b) => ['depot', 'habitat', 'foundry'].includes(b.type))) {
      label = 'Compare a depot and a habitat'
      p = { panel: 'build' }
    } else if (!all.some((b) => b.type === 'solar')) {
      label = 'Place a solar collector'
      p = { panel: 'build' }
    } else if (!all.some((b) => b.type === 'foundry')) {
      label = 'Place a foundry near power'
      p = { panel: 'build' }
    } else if (all.filter((b) => b.kind === 'dot').length < 4) {
      label = 'Create workers to supply the line'
      p = { panel: 'inspect', id: f.temple }
    } else label = 'Store alloy · ' + (f.proof?.alloy?.length ?? 0) + ' / 2 batches'
  } else if (f.age === 2) {
    const hasIce = Object.values(w.entities).some((b) => b.type === 'I' && b.seen?.p !== undefined)
    if (!hasIce || !f.proof?.crystal) {
      label = 'Explore for ice and crystal'
      p = { panel: 'frontier' }
    } else if (!f.proof?.coolant) {
      label = 'Produce and store coolant'
      p = { panel: 'build' }
    }
  } else if (f.age === 3 && !f.proof?.dock) {
    label = 'Make circuits for a trade dock'
    p = { panel: 'build' }
  } else if (f.age === 4 && !f.proof?.hub) {
    label = 'Start a founding expedition'
    p = { panel: 'frontier' }
  } else if (f.age === 5) {
    label = 'Choose an enduring work'
    p = { panel: 'works' }
  }
  return `<div class="hint glass">${action(pin ? 'Pin' : 'Target', label, a, p)}${challenge ? ib('X', 'Unpin challenge', 'set', { key: 'distinction', value: '' }) : ib('X', 'Dismiss hint', 'dismiss')}</div>`
}
export function hud(s: Session) {
  const { w: w0, speed, v, aim } = s,
    w = w0!,
    u = context(s),
    { f, e, city } = u,
    g = w.entities[f.god],
    first = w.entities[f.firstDot]
  if (s.readOnly)
    return (
      '<div class="ritualbar glass">Read only · another tab owns this world. ' +
      go('Archive', 'Worlds', 'saves') +
      btn('Exit', 'exit') +
      '</div>'
    )
  if (f.state !== 'Alive')
    return `<div class="ritualbar glass">${ritualStrip(u)}${ib('Menu', 'Menu', 'panel', { panel: 'menu' })}</div>`
  if (aim) {
    const { action: a, params, pos } = aim
    const detail =
      a === 'place'
        ? placementDetail(w, f, params.type, pos)
        : a === 'plan'
          ? planDetail(w, f, params.index, pos)
          : a === 'objective'
            ? esc(orderPreview(w, f, { ...params, ...pos, target: aim.target }))
            : esc(aim.label)
    return `<div class="aim glass">${detail}<div class="row">${a === 'place' ? btn(v.brush ? 'Brush on' : 'Brush off', 'set', { key: 'brush', value: !v.brush }) : ''}${btn('Cancel', 'cancelAim') + btn('Confirm', 'commit', {}, 'primary')}</div></div>`
  }
  const selected = e.id === g.id,
    ore = count(g.inv, 'O'),
    work = live(w, 'p').filter((b) => b.kind === 'dot' && b.home === city.id && b.role === 'auto' && !b.task)
  const eta = g.fab ? Math.ceil((g.fab.duration - g.fab.progress) / 20) : 0
  return `<header>
 <div class="glass strip">
 <button class="town" ${attr('panel', { panel: 'ages' })}>${icon('Landmark')}<span>${esc(city.name)}<small>${['', 'I', 'II', 'III', 'IV', 'V'][f.age]} · ${ages[f.age]}</small></span></button>
 <button aria-label="Local stores" ${attr('panel', { panel: 'stock' })}>${stock(city, 'O')}<span class="secondary">${stock(city, 'A')}</span></button>
 <button title="Free labor" aria-label="Free labor" ${attr('panel', { panel: 'labor' })}>${icon('Users', 16)}${work.length}</button></div>
 <div class="glass strip">
 ${ib(speed ? 'Pause' : 'Play', speed ? 'Pause' : 'Play', 'pause')}
 <button ${attr('panel', { panel: 'time' })}><span class="secondary">${clock(w.tick)}</span>${speed ? speed + '×' : 'Ⅱ'}${w.plans.length ? ' +' + w.plans.length : ''}</button>
 ${ib('Menu', 'Menu', 'panel', { panel: 'menu' })}</div></header>
 <div class="objective">${intention(s)}</div>
 <div class="zoom glass">${ib('Plus', 'Zoom in', 'zoom', { by: 1.3 })}${ib('Minus', 'Zoom out', 'zoom', { by: 1 / 1.3 })}${ib('Focus', 'Focus', 'panel', { panel: 'focus' })}</div>
 <div class="orders">
 <div class="glass strip unit">
 <button class="subject" ${attr('panel', { panel: e.kind === 'resource' ? 'resource' : 'inspect', id: e.id })}>${icon(selected ? 'Navigation' : e.kind === 'dot' ? 'CircleDot' : 'Focus', 21)}<span>${esc(e.name)}<small>${esc(e.status)}</small></span></button>
 ${
   selected
     ? `<button class="hold" aria-label="Cargo" title="Cargo" ${attr('panel', { panel: 'inspect', id: g.id })}>${stock(g, g.inv.find((l) => l.g === 'O')?.g ?? g.inv[0]?.g ?? 'O')}<small>${count(g.inv)} / ${capacity(w, g)}</small></button>
 ${btn(g.fab ? 'Creating · ' + eta + 's' : 'Create dot', 'birth', { target: g.id }, 'primary', !!g.fab || ore < 8)}
 ${count(g.inv) > 0 ? ib('Home', 'Return and unload', 'unload') : ''}`
     : ib('Navigation', 'Find god', 'focus', { id: g.id })
 }
 </div>
 <div class="glass strip mainbar">
 ${first && !first.dead ? ib('Star', 'Follow ' + first.name, 'follow', { id: first.id }) : ''}
 ${(f.equipped ?? []).map((name: string) => action('Sparkles', name, 'power', { name })).join('')}
 ${go('Hammer', 'Build', 'build') + go('Layers', 'Civilization', 'index')}</div></div>
 ${v.follow ? `<div class="following">${btn('Following ' + w.entities[v.follow]?.name + ' ×', 'unfollow')}</div>` : ''}`
}
export function markup(s: Session) {
  const { v, w } = s,
    side = !!w && v.panel,
    search = [
      'people',
      'buildings',
      'labor',
      'army',
      'routes',
      'research',
      'worship',
      'history',
      'alerts',
      'ritual',
    ].includes(v.panel)
  return `<div id="app" class="${s.pref.left ? 'left ' : ''}${side ? 'open' : ''}">${w ? hud(s) : !v.panel ? titleScreen() : ''}
 ${
   v.panel
     ? `<aside id="sheet" class="glass ${w ? '' : 'solo'}" aria-label="${esc(titles[v.panel])}">
 <div class="panelhead">${v.stack?.length ? ib('ArrowLeft', 'Back', 'prev') : ''}<h2>${esc(titles[v.panel] ?? v.panel)}</h2>${ib('X', 'Close', 'close')}</div>
 ${search ? `<input id="search" type="search" placeholder="Search" aria-label="Search" value="${esc(v.q)}" ${attr('search')}>` : ''}
 <div class="body" id="body-${v.panel}">${content(s)}</div></aside>`
     : ''
 }</div>`
}
