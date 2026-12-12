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
import { capacity, housing, beds, placement, canDirect } from './economy'
import { count, codes, audit } from './stock'
import { goods, ages, buildings } from './data'
import { panelCivic, powerInfo } from './civic'
import { challengeIntention } from './civicPanel'
import { panelWar, ritualStrip } from './war'
import { panelFrontier } from './frontier'
import { orderPreview } from './war'
import { panelSteward, planDetail, placementDetail } from './steward'
import { manaCap, manaRate, canRekindle, shipBirthCost } from './mana'
import { preview } from './preview'
import { visible, known } from './vision'
import { biome, eclipse } from './regions'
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
  return `<button ${attr(a, p)} class="act ${cls}" aria-label="${esc(label)}">${icon(i, 19)}<span>${esc(label)}</span></button>`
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
<p>Select an ore seam, then choose Mine with your god. At 8 iron ore and 8 mana, choose <strong>Create dot</strong>. Your first worker mines and returns 4 ore to the temple. Follow it or leave it to work. A full ship can return its cargo or create more workers.</p>
<h3>Take command</h3><p>Select a dot to take control. Tap clear space to move and hold. Select a seam, store or construction site and choose an order in its panel. Right-click a target for an immediate order. Auto returns a dot to work. Use Assign for a post and Company for soldiers. The god finishes its order, helps and guards home while you direct someone else.</p>
<h3>Divine power</h3><p>Tap the blue mana meter to staff temple prayer. Flight, cargo, work and spells draw from the same pool. A selected god hits hardest within 30 units. Inspect an enemy and choose Attack, then move closer for Ember Strike. Tide Bolt fades to a quarter of its starting damage by 95 units. Research both at Industry.</p>
<h3>Build a chain</h3><p>Open Build. Place a habitat or depot, then a solar collector and a foundry close together. You need miners, a builder, an operator and a hauler. Inspect a building to see what it needs. Adjust Labor if a job waits.</p>
<h3>Choose a path</h3><p>Open Ages for the required receipts and your choice of alternatives. Two batches of alloy must reach their destinations. Inspect a research hall to assign a local worker and manage the shared queue. The temple also offers a research post. Workers can harvest clear crystal in Industry.</p>
<h3>Settle beyond home</h3><p>Survey distant renewable ore. Make coolant and circuits, build a trade dock and stage a manifest. In Expansion, dispatch a pioneer with carriers. Bring local industry online or demonstrate a useful exchange.</p>
<h3>People in uniform</h3><p>Build a powered training ground, then open Companies. Enlist a worker, choose an objective and stance, and target the map. Service removes a pair of hands from the settlement.</p>
<h3>At the altar</h3><p>Living worship earns blessings. If the god falls, choose civilians one by one to pray. Each life is given only on arrival and completed service. The clock runs at 1×. Check the forecast before going to battle.</p>
<h3>Navigate</h3><p>Hover to preview. Select an object to inspect it. Expand for details or use Back to return. Clear space closes a management panel or moves the controlled unit. Drag to pan, pinch or scroll to zoom. Use Focus to find home or the god. On desktop, G and H focus, B builds, Space pauses, Tab previews nearby objects on the map, Enter inspects, and Escape cancels.</p>`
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
  labor: 'Workforce',
  materials: 'Materials',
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
  C: 'Orbit',
  W: 'Route',
  T: 'Star',
  R: 'Flame',
  Z: 'Droplet',
}
const amount = (g: Good, n: number) =>
  `<span class="stat" title="${goods[g]}">${icon(symbols[g], 16)}<span>${n}</span></span>`
const stock = (e: Entity, g: Good) => amount(g, count(e.inv, g))
function localStores(w: World, city: Entity) {
  return live(w, city.owner).filter(b => b.home === city.id && b.built && buildings[b.type]?.storage)
}
function idleHere(e: Entity, city: Entity) {
  return e.kind === 'dot' && e.home === city.id && e.role === 'auto' && !e.manual && !e.pinJob && !e.task && !e.draft && !e.service
}
function civilization({ w, f, city }: UI) {
  const all = live(w, f.id)
  const sites = all.filter(e => e.kind === 'building')
  const offline = sites.filter(b => b.built && buildings[b.type]?.power > 0 && !b.powered).length
  const queued = f.learnQueue?.length ?? 0
  const item = (image: Icon, label: string, panel: string, detail = '', warn = false) =>
    `<button aria-label="${label}" ${attr('panel', { panel })}>${icon(image,20)}<span>${label}</span>${detail ? `<small class="${warn ? 'warn' : ''}">${esc(detail)}</small>` : ''}</button>`
  return `<div class="civilization">
    <section><h3>Settlement</h3>
      ${item('Users','People','people',String(all.filter(e => e.kind === 'dot').length))}
      ${item('Layers','Labor','labor',all.filter(e => idleHere(e, city)).length + ' idle')}
      ${item('Boxes','Stores','stock',localStores(w,city).length + ' local')}
      ${item('Map','Districts','plans')}</section>
    <section><h3>Production &amp; trade</h3>
      ${item('Hammer','Build','build',sites.filter(b=>!b.built).length + ' sites')}
      ${item('Factory','Buildings','buildings',offline ? offline + ' offline' : String(sites.length),!!offline)}
      ${item('Route','Routes','routes',String(w.routes.filter((r: any) => r.f === f.id).length))}
      ${item('Package','Materials','materials')}</section>
    <section><h3>Progress</h3>
      ${item('Landmark','Ages','ages',ages[f.age])}
      ${item('Atom','Research','research',queued ? queued + '/3' : 'Idle', !queued && !!f.studyRate)}
      ${item('Sun','Worship','worship',f.devotion + ' devotion')}
      ${item('Milestone','Works','works')}
      ${item('Star','Altar','ritual')}</section>
    <section><h3>World</h3>
      ${item('Compass','Explore','frontier')}
      ${item('Shield','Companies','army',String(f.companies?.length || 0))}
      ${item('ScrollText','History','history')}
      ${item('Bell','Alerts','alerts',w.events.filter(event => ['alert','fall','route'].includes(event.kind)).length + ' logged')}</section>
  </div>`
}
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
      return civilization(u)
    case 'time':
      return `<p>Elapsed · ${clock(w.tick)}</p><div class="row">${[0, 1, 2, 4].map((value) => btn(value ? value + '×' : 'Pause', 'speed', { value }, value === s.speed ? 'primary' : '')).join('')}</div><p>${w.plans.length} pending orders</p>${w.plans.map((x: any, i: number) => btn('Remove ' + x.type, 'remove', { i })).join('')}`
    case 'stock':
      return `<h3>${esc(city.name)}</h3>${nav('Materials', 'materials')}<p>${beds(w, city)} of ${housing(w, city)} beds open</p>${localStores(w, city)
        .map(
          (b) =>
            `<div class="card">${nav(b.name, 'inspect', b.id)}<p>${count(b.inv)} / ${buildings[b.type].storage}</p>${codes.map((g) => `<div class="between">${btn(goods[g], 'panel', { panel: 'materials', g })} ${stock(b, g)}</div>`).join('')}</div>`,
        )
        .join('')}`
    case 'focus': {
      const region = known(w, f, v.camera) ? biome(w, v.camera) : 'Uncharted'
      return `<p>${region}${region === 'Solar Reach' && eclipse(w) ? ' · Eclipse' : ''} · ${Math.round(v.camera.x)}, ${Math.round(v.camera.y)}</p><div class="stack">${focus('Find god', god.id)}${focus('Home', f.temple)}${first ? focus(first.name, first.id) : ''}${btn('Last event', 'last') + btn('Previous view', 'backMap')}${live(
        w,
        'p',
      )
        .filter((b) => b.star || b.type === 'hub')
        .map((b) => focus(b.name, b.id))
        .join('')}${go('Users', 'All people', 'people')}</div>`
    }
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
  if (canRekindle(w, f) && count(g.inv) > Math.min(8, count(g.inv, 'O')))
    return '<div class="hint glass"><small>Rekindle leaves extra cargo here for recovery.</small></div>'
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
      label = 'Create a dot · 8 ore + 8 mana'
      a = 'birth'
      p = { target: g.id }
    } else if (g.task?.phase === 'mine') {
      label = 'Mining · ' + count(g.inv, 'O') + ' / 8 ore'
      a = 'focus'
      p = { id: g.id }
    } else {
      label = 'Select iron ore, then choose Mine.'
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
  } else if (f.charge < 40 && !manaRate(f) && all.some(e => e.kind === 'dot')) {
    label = 'Assign temple prayer for mana'
    p = { panel: 'labor', id: f.temple }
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
      label = 'Survey clear crystal and find ice'
      p = { panel: 'frontier' }
    } else if (!f.proof?.coolant) {
      label = 'Produce and store coolant'
      p = { panel: 'build' }
    } else if (!all.some((b) => b.type === 'mill')) {
      label = 'Draw copper wire for the next age'
      p = { panel: 'materials', g: 'W' }
    }
  } else if (f.age === 3 && !f.proof?.dock) {
    if (!all.some((b) => b.type === 'mill')) {
      label = 'Build a wire mill for circuits'
      p = { panel: 'materials', g: 'W' }
    } else if (!all.some((b) => b.type === 'fabricator' && b.batches)) {
      label = 'Make circuits with wire and crystal'
      p = { panel: 'materials', g: 'B' }
    } else {
      label = 'Build a trade dock with 4 local circuits'
      p = { panel: 'build' }
    }
  } else if (f.age === 4 && !f.proof?.hub) {
    label = 'Start a founding expedition'
    p = { panel: 'frontier' }
  } else if (f.age === 4 && !f.proof?.accumulator) {
    label = 'Turn rift flux into energy cells'
    p = { panel: 'materials', g: 'E' }
  } else if (f.age === 5 && !all.some((b) => b.type === 'forge')) {
    label = 'Forge Starsteel for enduring works'
    p = { panel: 'materials', g: 'T' }
  } else if (f.age === 5) {
    label = 'Choose an enduring work'
    p = { panel: 'works' }
  }
  return `<div class="hint glass">${action(pin ? 'Pin' : 'Target', label, a, p)}${challenge ? ib('X', 'Unpin challenge', 'set', { key: 'distinction', value: '' }) : ib('X', 'Dismiss hint', 'dismiss')}</div>`
}
function unitRole(unit: Entity) {
  const roles: Record<string, string> = {
    build: 'Builder', mine: 'Miner', operate: 'Operator', haul: 'Hauler', deliver: 'Hauler',
    auto: 'Auto', move: 'Moving', hold: 'Holding', study: 'Researcher', pray: 'Prayer',
    project: 'Builder', route: 'Carrier', soldier: 'Soldier', recover: 'Recovery',
  }
  const roleKey = unit.manual?.kind ?? unit.pinJob ?? unit.role
  return roles[roleKey.toLowerCase()] || roleKey
}
export function hud(s: Session) {
  const { w: w0, speed, v, aim } = s,
    w = w0!,
    u = context(s),
    { f, city } = u,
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
  const controlled = w.entities[f.controlled]
  const unit = controlled && !controlled.dead ? controlled : g
  const selected = unit === g,
    ore = count(g.inv, 'O'),
    work = live(w, 'p').filter(e => idleHere(e, city))
  const stores = localStores(w, city)
  const total = (good: Good) => amount(good, stores.reduce((sum,b) => sum + count(b.inv, good), 0))
  const eta = g.fab ? Math.ceil((g.fab.duration - g.fab.progress) / 20) : 0
  const mana = Math.floor(f.charge ?? 100), cap = manaCap(f), rate = manaRate(f)
  const prayer = canRekindle(w, f) ? btn('Rekindle', 'rekindle', {}, 'primary') : ''
  const manaText = f.kindling ? Math.ceil(f.kindling) + ' starter' : '+' + rate + '/s'
  const health = Math.ceil(unit.hp) + '/' + unit.maxHp
  const post = ['study', 'pray', 'project'].includes(unit.role)
  const soldier = unit.role === 'soldier'
  const role = unitRole(unit)
  const info = selected ? health + ' HP' : role + ' · ' + health + ' HP'
  const detail = (selected ? '' : count(unit.inv) + '/' + capacity(w, unit) + ' · ') + unit.status
  const age = ['', 'I', 'II', 'III', 'IV', 'V'][f.age]
  const powers: Record<string, Icon> = { Hasten: 'Clock', Shelter: 'Shield', Pulse: 'Radio', Renewal: 'RotateCcw', Sanctuary: 'Sun', Convergence: 'Crosshair' }
  const duty = soldier ? nav('Company', 'army', unit.id)
    : post ? btn('Release', 'unpost', { target: unit.id })
    : canDirect(unit) && unit.manual ? btn('Auto', 'dotOrder', { actor: unit.id, kind: 'auto' }, 'primary')
    : unit.pinJob ? btn('Auto', 'pinJob', { target: unit.id, value: '' }) : ''
  const hint = !v.panel || (v.alarm && w.tick - v.alarm.tick < 240) ? intention(s) : ''
  const top = `<header class="glass">
 <div class="strip economy">
 <button class="town" aria-label="${esc(city.name)} · Age ${age} · ${ages[f.age]}" ${attr('panel', { panel: 'ages' })}>${icon('Landmark')}<span>${esc(city.name)}<small>${age} · ${ages[f.age]}</small></span><b>${age}</b></button>
 <button class="stores" aria-label="Local stores" ${attr('panel', { panel: 'stock' })}>${total('O')}${total('A')}</button>
 <button title="Free labor" aria-label="Free labor" ${attr('panel', { panel: 'labor', id: city.id })}>${icon('Users', 16)}${work.length}</button></div>
 <div class="mana ${mana < 20 ? 'low' : ''}">
 <button ${attr('panel', { panel: 'worship', id: f.temple })} aria-label="Mana ${mana} of ${cap}, ${manaText}. Assign prayer" title="Temple prayer">
 ${icon('Droplet', 17)}<span>${mana}<span class="max-mana">/${cap}</span><small>${manaText}</small></span>
 <i style="width:${100 * mana / cap}%"></i></button></div>
 <div class="objective">${hint}</div>
 <div class="strip controls">
 ${ib(speed ? 'Pause' : 'Play', speed ? 'Pause' : 'Play', 'pause')}
 <button ${attr('panel', { panel: 'time' })}><span class="secondary">${clock(w.tick)}</span>${speed + '×'}${w.plans.length ? ' +' + w.plans.length : ''}</button>
 ${ib('Menu', 'Menu', 'panel', { panel: 'menu' })}</div></header>`
  if (v.panel) return top
  return top + `
 <div class="orders glass">
 <div class="zoom strip">${ib('Plus', 'Zoom in', 'zoom', { by: 1.3 })}${ib('Minus', 'Zoom out', 'zoom', { by: 1 / 1.3 })}${ib('Focus', 'Focus', 'panel', { panel: 'focus' })}</div>
 <div class="strip unit ${selected ? 'pilot' : 'worker'}">
 <button class="subject" ${attr('panel', { panel: 'inspect', id: unit.id })} title="Details · ${esc(unit.name)} · ${esc(info)} · ${esc(detail)}">
 ${icon(selected ? 'Navigation' : soldier ? 'Shield' : 'CircleDot', 21)}<span>
 <strong>${esc(unit.name)}</strong><small class="vitals">${esc(info)}</small><small class="brief">${esc(selected ? Math.ceil(unit.hp) + ' HP' : role)}</small><small>${esc(detail)}</small></span></button>
 ${selected
    ? `<button class="hold" aria-label="Cargo" title="Cargo" ${attr('panel', { panel: 'inspect', id: g.id })}>${stock(g, g.inv.find((l) => l.g === 'O')?.g ?? g.inv[0]?.g ?? 'O')}<small>${count(g.inv)}/${capacity(w, g)}</small></button>
    <button class="primary create" title="Create dot · 8 ore + 8 mana" ${attr('birth', { target: g.id })} ${g.fab || ore < 8 || f.charge + (f.kindling || 0) < shipBirthCost(f) ? 'disabled' : ''}>
    ${g.fab ? 'Creating · ' + eta + 's' : 'Create dot<small>8 ore · 8 mana</small>'}</button>
    ${prayer}${count(g.inv) > 0 ? ib('Home', 'Return and unload', 'unload') : ''}`
    : duty + (soldier ? '' : ib('Users', 'Assign', 'panel', { panel: 'labor', id: unit.id })) +
      ib('Navigation', 'Find god', 'focus', { id: g.id })
 }
 </div>
 <div class="strip mainbar ${f.equipped?.length ? 'equipped' : ''}">
 ${v.follow ? ib('X', 'Stop following ' + w.entities[v.follow]?.name, 'unfollow') : first && !first.dead ? ib('Star', 'Follow ' + first.name, 'follow', { id: first.id }) : ''}
 ${(f.equipped ?? []).map((name: string) => ib(powers[name] ?? 'Sparkles', name, 'power', { name })).join('')}
 ${go('Hammer', 'Build', 'build') + go('Layers', 'Civilization', 'index')}</div></div>
`
}

export function inspecting(v: View) {
  return v.panel === 'inspect' || v.panel === 'resource' || (v.panel === 'routes' && !!v.routeFocus)
}

function heading(s: Session) {
  const v = s.v
  if (!inspecting(v)) return esc(titles[v.panel] ?? v.panel)
  if (v.routeFocus) return icon('Route', 22) + 'Trade route'
  const { e, f, w, city } = context(s)
  if (e.owner !== f.id && e.kind !== 'resource' && (e.dead || !visible(w, f, e))) return 'Outside sight'
  const building = buildings[e.type]
  const glyph = e.kind === 'resource' ? symbols[e.type as Good] : e.kind === 'god' ? 'Navigation'
    : e.kind === 'dot' ? 'CircleDot' : e.type === 'hall' ? 'Atom' : e.type === 'temple' ? 'Landmark'
    : building ? 'Factory' : 'Package'
  const kind = e.kind[0].toUpperCase() + e.kind.slice(1)
  const type = building?.name ?? (e.kind === 'dot' && e.owner === f.id ? unitRole(e) : e.kind === 'resource' ? 'Deposit' : kind)
  const hp = !e.dead && e.kind !== 'resource' ? Math.ceil(e.hp) + '/' + e.maxHp + ' HP' : ''
  const meta = [type.toLowerCase() !== e.name.toLowerCase() && type, e.owner === f.id && city !== e && city.name, hp]
  return `${icon(glyph,22)}<span title="${esc(e.name)}">${esc(e.name)}</span><small>${esc(meta.filter(Boolean).join(' · '))}</small>`
}

function sheet(s: Session) {
  const { v, w } = s
  const selected = !!w && inspecting(v)
  const search = !selected && ['people','buildings','labor','army','routes','research','worship','history','alerts','ritual'].includes(v.panel)
  const controls = w && selected && w.factions.p.state === 'Alive' && !s.readOnly
    ? `<div class="shortcuts">${ib('Hammer','Build','panel',{panel:'build'})}${ib('Layers','Civilization','panel',{panel:'index'})}</div>` : ''
  const resize = w ? ib(v.expanded ? 'ChevronDown' : 'ChevronRight', v.expanded ? 'Collapse' : 'Expand', 'expand', {}, v.expanded ? '' : 'expand') : ''
  const key = [v.panel, v.selected, v.routeFocus, v.panel === 'materials' ? v.material : ''].join('-')
  return `<aside id="sheet" class="glass ${w ? 'dock' : 'solo'} ${selected ? 'inspector' : ''} ${v.expanded ? 'expanded' : ''}" aria-labelledby="sheet-name" data-panel="${esc(v.panel)}">
    <div class="panelhead">
      ${v.stack?.length ? ib('ArrowLeft', 'Back', 'prev') : ''}
      <h2 id="sheet-name">${heading(s)}</h2>${controls}${resize}${ib('X','Close','close')}
    </div>
    ${search ? `<input id="search" type="search" placeholder="Search" aria-label="Search" value="${esc(v.q)}" ${attr('search')}>` : ''}
    <div class="body" id="body-${esc(key)}"><div class="sheet-content">${content(s)}</div></div>
  </aside>`
}

export function markup(s: Session) {
  const { v, w } = s
  const classes = [s.pref.scale >= 130 && 'large', s.pref.left && 'left', w && v.panel && 'open'].filter(Boolean)
  return `<div id="app" class="${classes.join(' ')}">${w ? hud(s) : !v.panel ? titleScreen() : ''}
    ${v.panel ? sheet(s) : ''}${w && v.hover ? preview(s) : ''}</div>`
}
