import { prayerTerms } from './nextUI'
import { conversionReview } from './education'
import {savingOffering} from './ascension'
import {workPanel, horizon, branchPanel, ledger, workTabs} from './workUI'
import {networkPanel} from './networkUI'
import { assignmentPanel, type AssignmentEditor } from './assignmentUI'
import { dotName } from './military'
import { eventGroups } from './notices'
import { unitCounts, unitRoster, unitStatus } from './units'
import { placementService } from './peopleUI'
import { energyMeter } from './inspectorParts'
import { output } from './trainingPanels'
import { agePanel, goalsButton } from './ages'
import { spellbook, icePanel, challengePanel, challengeFooter, aimPanel, ruinSummary } from './divineUI'
import { neighborColor } from './regions'
import { esc, attr, btn, icon, ib, action, go, nav, focus, type Icon } from './ui'
import { worlds, archivePanel } from './archive'
import { audioPanel } from './audio'
import { palette, hex, spawnStatus } from './sim'
import { planLabel, previewUpgrades, reviewPlans } from './upgradePreview'
import { type World, type Entity, type Point, type Good, type Formation, live, dist } from './model'
import { buildings, divineWork, spawnIron, spawnMana } from './data'
import { recipe, stored } from './production'
import { availableWorker, canRekindle, placement, plannedSites, capacity } from './economy'
import { manaCap } from './faith'
import { manaFlow, projects } from './progression'
import { faithCandidate, prayerCandidate, prayerNeed } from './faithPrompt'
import {
  inspect,
  inspectorTitles,
  inspectorPanel,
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
 <div class="intro"><div class="mark">${medallion}</div><h1>VOTIVE</h1><div class="edition">THE GREAT WORK</div>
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
  spells: 's',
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
       `<div class="between">${esc(({ god: 'Find god', home: 'Home', pause: 'Pause', in: 'Zoom in', out: 'Zoom out', build: 'Build', spells: 'Spellbook' } as any)[key])}${btn(v === ' ' ? 'Space' : v.toUpperCase(), 'key', { key })}</div>`,
   )
   .join('')}
 ${btn('Reset keys', 'resetKeys')}`
}
export const clock = (tick: number) =>
  [Math.floor(tick / 72000), Math.floor(tick / 1200) % 60, Math.floor(tick / 20) % 60]
    .map((i) => String(i).padStart(2, '0'))
    .join(':')

export function chronicle(w: World) {
  return eventGroups(w.events).map(({ id, tick, text, members }) => {
    const entries = members.map((event) => {
      const target = event.target && w.entities[event.target]
      const label = target && !target.dead ? nav(event.text, 'inspect', target.id) : esc(event.text)
      return `<div class="between"><small>${clock(event.tick)}</small>${label}</div>`
    }).join('')
    return members.length === 1 ? entries
      : `<details id="event-${esc(id)}"><summary>${clock(tick)} · ${esc(text)}</summary>${entries}</details>`
  }).join('') || '<p>No events yet.</p>'
}

export interface View {
  networkOverlay?: boolean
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
  party?: string[]
  castPicks?: { cycle: number; batch: string; workers: import('./dispatch').CrewPicks }
  formation?: Formation
  candidate?: string
  blueprint?: string
  faithOffer?: string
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
  assignment?: AssignmentEditor
  aim?: {
    params: { type: string; first?: string; redirect?: number; spell?: string; actor?: string; multiple?: boolean; beacon?: string; fit?: 'waystation' | 'depot' }
    pos: Point
    placed?: boolean
    from?: Point
    target?: string
    finger?: Point
  }
}

const guide = `<h3>Age I · First Light</h3>
<p>You start with an <strong>Iron Processor</strong> blueprint near the temple. God automatically surveys the iron deposit, mines eight ore, builds the processor and returns to mining to supply it.</p>
<p>The starting processor includes Processing speed I and Extraction efficiency I. It turns three ore into one ingot every six seconds. <strong>Auto-spawn</strong> starts on. Your first dot costs two iron ingots and eight mana. Workers mine surveyed deposits, supply plants and deliver finished goods.</p>
<h3>Build a community</h3>
<p>Assign a worker to prayer at the temple. This permanent change turns a circle into a triangle. Worshippers restore mana while they ponder blessings together. If low mana blocks work or auto-spawn without a worshipper, you’ll get a one-time offer to assign an available dot.</p>
<p>Build houses to add beds and storehouses to expand beyond the temple’s 40 units. Dedicating a storehouse to a single item permanently raises its capacity by 50%. Research Storehouse capacity at an Industrial Science Hall, then upgrade each building to hold up to 480 items or 720 when dedicated. Ore and ingots are separate items.</p>
<p>Each completed Science Hall allows one Scientist University. Every two workers allow one Worker Training School. Plans count immediately. Existing schools stay if your limit drops.</p>
<p>Choose <strong>Delete Building</strong> to cancel a site or remove a building. Make room for its stock and unused supplies first. Spent materials are lost. Displaced dots get the next matching beds, jobs and classrooms. Residents can sleep at the Temple while waiting.</p>
<h3>Unlock copper</h3>
<p>Place a Science Hall, assign a scientist and research copper extraction. Place a Copper Processor near a copper deposit. God can survey and mine the ore needed for construction. Turn off auto-spawn to save ingots for later.</p>
<p>Choose Place Once or Place Multiple in Build. Workers add their building speeds together. God builds as fast as four base workers.</p>
<h3>Dot assignments</h3>
<p>Select a dot and choose <strong>Assignment</strong>. The game pauses while you set up the work area. Tap the map to move the circle, adjust its radius and choose <strong>Next</strong>. The dot travels there after you save. If the game was already paused, the order starts on resume.</p>
<p>Select objects inside the circle to add up to ten actions. For an iron route, select a surveyed iron deposit, add mining, choose a processor for the ore, then add a delivery from that processor to a storehouse. The dot chooses which job to do next. If nothing is ready, it waits and keeps its cargo.</p>
<p>Specialists work at one compatible post. Station orders still apply to the whole unit. Assigned dots skip school and keep their class progress. Choose <strong>Edit</strong> to change their duties or <strong>Clear</strong> to restore normal work and school eligibility. Converting a worker deletes its assignment.</p>
<h3>Work and rest</h3>
<p>New specialists train for 15 seconds at their posts. Each school level takes 15 seconds and other classes take 7.5 seconds before discounts. After five minutes of activity, dots return home or to a nearby Waystation. The first six sleep for one minute. Later arrivals need a Retreat or supplied Waystation within 150 units of home to avoid 25% longer sleep. Each facility serves twelve residents. Training and sleep use no energy.</p>
<p>Faith dots study energy and sleep at the Faith School. Other dots take these classes at a Worker Training School. In Age II, master both tracks and select an advanced rest specialization.</p>
<h3>Scientist University</h3>
<p>After Copper extraction, research University charter. Open <strong>Research → Scientist University</strong> at a standard or Industrial Science Hall. Research each elective once, then train each scientist at the University. Level I scientists can learn all four and use them at any hall.</p>
<p>Choose <strong>Together</strong> to focus on Main. Peer Review adds 40% when both study the same project. Choose <strong>Split</strong> and pick a Junior project for Cross-Discipline’s 50% bonus on different studies. Individual orders come first. Independent Study adds 35% when a scientist works alone.</p>
<p>Lab Notes saves 10% of a graduate’s work when a study finishes, up to 30 points for their next project. Install Lecture Halls for more seats and Accelerated Instruction for shorter classes at each University.</p>
<h3>Temple teachings</h3>
<p>Ponder Divine Reservoir to store more mana. After Revelation, ponder Sacred Halls and Sacred Instruction to expand every Faith School and speed up classes. Energy and sleep classes are available directly. Temple rest blessings benefit every Faith dot.</p>
<p>Queue up to three upgrades behind each active installation, Temple teaching, Main, Junior or individual research project. Queue higher tiers in order. A blocked item holds its place until the requirements shown in the panel are met. Paid projects spend stored crystals once per tier when they start.</p>
<p>After 15 game seconds without work, staff choose a project. In Age I, halls with University charter favor a first class that suits their team and then available Ascension research. Otherwise, staff choose the cheapest eligible free or previously paid project. If none qualifies, they spend available crystals from the Temple and Storehouses on the cheapest project they can afford. This includes temporary work while your choice is stalled. Automation keeps partial fees for eligible queued projects. You can also set a Keep amount or pause projects at the hall or Temple.</p>
<h3>The Great Work</h3>
<p>At three dots, choose between offering four iron and sending two workers to survey the ruin. Follow the orbit symbol or open Menu → The Great Work. Complete three of four trials, ponder the Rite and offer 20 iron and 10 copper to ascend. Every gift is permanent.</p>
<p>Three useful deliveries on each of two supply lines within 120 seconds earn the logistics trial. Choose different destinations at least 120 units from their sources. Complete this with the training and delivery trials to ascend without Industry.</p>
<p>Contracts rotate every three minutes or on fulfillment. Recall keeps the deadline. Restore the Exchange for Ice, then fulfill contracts and deliver commitments for Orange and Lime. Open the Reliquary and secure both suppliers to trade for Purple.</p>
<p>Survey for richer deposits outside the starting area. Choose a discovered district location before restoring it. A secured beacon can host a Waystation or Depot. Deliver one iron every two minutes to maintain its benefit.</p>
<p>A ward before a Black Tide protects for its full duration. A late ward buys 15 seconds. Check the estimated finish before committing a patrol or launching a cast. Select a worker for each press, or let the recommended crew operate it.</p>
<p>In Awakening connect the three landmarks through construction or expeditions. Stage the named components at each district, then test two together. In Convergence choose a final doctrine. Install eight components with at least two of each kind. Reheat a missed component with one Ice. After victory, resume your world to keep building.</p>
<p>Set stock targets in Supply network. Your free workers run the lines. In Specializations, choose permanent local paths for workers at level II and specialists at III. You can mix branches across buildings or dots.</p>
<h3>Prepare for Ascension</h3>
<p>New schools automatically enroll dots who need training to advance your work. Choose <strong>Bump in school queue</strong> to give a dot priority for the next matching seat. Turn off <strong>Auto-assign students</strong> at a school to fill its seats yourself.</p>
<p>Any worker can haul supplies. A trained builder must work alongside God on advanced sites. Choose All halls to focus compatible Science Halls on one project. Junior projects and individual assignments stay in place.</p>
<p>Learn Revelation and bring two worshippers together to consecrate a Faith School site. Open Goals at the top of the screen to track your next milestones and choose a permanent gift.</p>
<h3>Age II · Awakening</h3>
<p>Process ice to refuel mana at the temple. Orange crystals fuel industrial magic, purple powers attacks and lime heals or strengthens dots. Stored crystals are available to God across the map.</p>
<p>Select a military station, then tap open ground to move its unit. Recall brings everyone back. A station holds four soldiers. Each garrison upgrade adds room for two more, up to eight.</p>
<p>Find ruins under Focus. Farther ruins have stronger guardians and escorts. Choose one station and a formation. The first available soldier in seat order takes direct hits. Injured dots recover at the temple.</p>
<p>Install a Military Faith Outpost at a station and teach field spells at a Faith School. Up to two Faith dots automatically join the unit. They collect only crystals their spells can use. Preload a color or return surplus in the station panel. God can still cast from the spellbook.</p>
<h3>Navigate</h3>
<p>Matching messages within one real second share a count. Open Menu → Chronicle and expand a group to see each event.</p>
<p>Drag to pan. Pinch or scroll to zoom. Tap a unit to control it, then tap open space to move. Right-click a deposit or construction site to give an order.</p>
<p>God follows your orders first, then helps with your recent projects and work needed for Ascension. God helps with routine work and saves eight mana when auto-spawn is ready for a birth. Gates pause if upkeep would use that reserve. Use Stop to save up for spells. After a move, God waits 15 seconds at the destination before resuming work. Choose <strong>Stop</strong> to stay there indefinitely. Select <strong>Auto</strong> in the unit panel to return God or a worker to automatic duties.</p>
<p>G finds God, H goes home, B opens Build, S opens the spellbook and Space pauses. While the map has focus, Tab previews nearby objects and Enter inspects them. Escape closes a panel or cancels placement. On the map, press Escape or tap the × beside your unit to deselect it. Its current orders continue.</p>`

const titles: Record<string, string> = {
  ...inspectorTitles,
  spells: 'Divine spellbook',
  ruins: 'Known ruins',
  challenge: 'Guardian challenge',
  ice: 'Temple reserves',
  ages: 'Ascension',
  work: 'The Great Work',
  network: 'Supply network',
  branches: 'Specializations',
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
  const { v, pref, o } = s
  const w = s.w && !s.speed && v.plans?.length && ['inspect', 'ponder', 'research', 'work', 'branches', 'network', 'stock', 'people', 'assign', 'convert', 'dedication'].includes(v.panel)
    ? previewUpgrades(s.w, v.plans) : s.w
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
    case 'work':
      return workPanel(w,!!v.networkOverlay,v.castPicks)
    case 'network':
      return workTabs('network',!!v.networkOverlay)+networkPanel(w,s.w)
    case 'branches':
      return workTabs('branches',!!v.networkOverlay)+branchPanel(w)
    case 'ages':
      return agePanel(w)
    case 'spells':
      return spellbook(w)
    case 'ice':
      return icePanel(w)
    case 'ruins':
      return (
        live(w)
          .filter((b) => b.type === 'ruin' && b.seen)
          .sort((a, b) => dist(a, home) - dist(b, home))
          .map(
            (b) => `<div class="between">
          <div>${b.defeated ? '<strong>Scouting beacon</strong>' : ruinSummary(w, b)}
          <small>${Math.round(dist(b, home))} away · ${Math.round(b.x)}, ${Math.round(b.y)}</small></div>
          <div class="row">${b.defeated ? nav('Frontier base', 'inspect', b.id) : nav(f.encounter?.ruin === b.id ? 'View battle' : 'Plan a challenge', 'challenge', b.id)}
          ${focus('Locate', b.id)}</div></div>`,
          )
          .join('') || '<p>Explore to find ruins.</p>'
      )
    case 'challenge':
      return challengePanel(w, e, v.party || [], v.formation)
    case 'inspect':
      if (!e) return '<p>Building scheduled for removal.</p>'
      return inspect(w, e, w.entities[v.actor] ?? w.entities[f.god])
    case 'assign':
    case 'convert':
      return staffing(w, e, v.candidate, v.seat)
    case 'research':
    case 'ponder':
      return projectList(w, v.panel, v.selected, v.candidate, v.seat)
    case 'people':
      return people(w)
    case 'stock':
      return stock(w)
    case 'build':
      return buildList(w, v.blueprint, plannedSites(v.plans))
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
        (v.picks || []).map((id) => btn(dotName(w, w.entities[id]), 'choose', { id })).join('') +
        '</div>'
      )
    case 'focus':
      return `<div class="grid">${action('Navigation', 'Find God', 'focus', { id: f.god })}${action('Landmark', home.name, 'focus', { id: f.temple })}
      ${v.previousCamera ? btn('Previous view', 'backMap') : ''}${v.follow ? btn('Stop following', 'unfollow') : ''}${go('Users', 'Population', 'people')}${go('Home', 'Buildings', 'buildings')}${f.age === 2 ? go('Shield', 'Known ruins', 'ruins') : ''}</div>`
    case 'time':
      const {issues} = reviewPlans(w,v.plans)
      return `<div class="between"><strong>${clock(w.tick)}</strong><small>Simulation speed</small></div>
      <div class="row">${[0, 1, 2, 4].map((value) => btn(value ? value + '×' : 'Pause', 'speed', { value }, s.speed === value ? 'primary' : '')).join('')}</div>
      ${v.plans.length ? '<h3>On resume</h3>' + v.plans.map((plan, i) => `<section class="card"><strong>${i+1} · ${esc(planLabel(w, plan))}</strong>
        ${issues[i]?'<small class="warn">'+(issues.findIndex(Boolean)===i?'First conflict · ':'Blocked · ')+esc(issues[i])+'</small>':'<small>Ready</small>'}
        <div class="row">${btn('Earlier','movePlan',{i,by:-1},'',i===0)}${btn('Later','movePlan',{i,by:1},'',i===v.plans.length-1)}${btn('Remove', 'remove', { i })}</div></section>`).join('') : '<p>Orders given while paused run in sequence when you resume.</p>'}`
    case 'resume':
      return `<h3>${esc(f.name)} · ${clock(w.tick)}</h3><p>${esc(eventGroups(w.events)[0]?.text || 'Your temple awaits.')}</p>${action('Play', 'Resume', 'resume', {}, 'primary')}`
    case 'history':
      return workTabs('history', !!v.networkOverlay) + ledger(w) + chronicle(w)
    case 'menu':
      return `<div class="between"><strong>${esc(f.name)} · ${clock(w.tick)}</strong>${btn('Seed ' + w.seed, 'copy')}</div>
      <div class="grid">${go('Orbit','The Great Work','work')}${go('Layers','Supply network','network')}${go('Hexagon','Specializations','branches')}${go('Home', 'Buildings', 'buildings')}${go('ScrollText', 'Chronicle', 'history')}${go('Star', f.age === 1 ? 'Ascension' : f.work?.synced?'Convergence':'Age II', 'ages')}${go('Sparkles', 'Spellbook', 'spells')}${go('BookOpen', 'How to play', 'guide')}${go('Settings', 'Settings', 'settings')}
      ${btn(v.hints ? 'Hide hints' : 'Show hints', 'hints')}${btn('Save now', 'save', {}, '', s.readOnly)}${go('Archive', 'Saved Worlds', 'saves')}${btn('Export', 'export')}${btn('Exit to title', 'exit')}</div>`
    default:
      return inspectorPanel(w, v.panel, v.selected, v.candidate, v.seat) || ''
  }
}

function hint(w: World) {
  const f = w.factions.p,
    god = w.entities[f.god],
    home = w.entities[f.temple]
  const own = live(w, 'p'),
    status = spawnStatus(w)
  const target = (i: Icon, label: string, id: string) => action(i, label, 'panel', { panel: 'inspect', id })
  const build = (label: string, blueprint: string) => action('Hammer', label, 'panel', { panel: 'build', blueprint })
  if (f.encounter)
    return action('Shield', 'Return to guardian challenge', 'panel', {
      panel: 'challenge',
      id: f.encounter.ruin,
    })
  if (f.loot) return go('Boxes', 'Make room for your guardian reward', 'stock')
  if (canRekindle(w) && !f.kindling) return action('RotateCcw', 'Rekindle at the temple', 'rekindle')
  if (!own.some((d) => d.kind === 'dot' && d.dotType === 'worker')) {
    if (status.dots >= status.beds) {
      const site = own.find((b) => b.type === 'house' && !b.built)
      return site
        ? target('Hammer', 'Check house construction', site.id)
        : build('Build a house for more dots', 'house')
    }
    if (!status.blocked)
      return target('Sparkles', status.dots ? 'Spawn a worker' : 'Spawn your first dot', god.id)
    if (!status.near && stored(w, 'Fe') >= spawnIron)
      return target('Landmark', 'Return to temple range to spawn', home.id)
    if (status.iron >= spawnIron) return target('Sparkles', status.blocked, god.id)

    const plant =
      own.find((b) => b.type === 'ironPlant' && b.built) || own.find((b) => b.type === 'ironPlant')
    if (god.task?.kind === 'hold') return target('Navigation', god.task.resumeAt ? god.status : 'Select God to resume work', god.id)
    if (!plant) return build('Build an Iron Processor', 'ironPlant')
    if (!plant.built) return target('Hammer', 'Iron Processor · ' + plant.status, plant.id)
    const { ratio } = recipe(plant)
    if ((plant.inv.O || 0) >= ratio)
      return target('Layers', 'Processing iron · ' + status.iron + ' / 2 ingots', plant.id)
    return target('Layers', 'Iron Processor · ' + (plant.inv.O || 0) + ' / ' + ratio + ' ore', plant.id)
  }
  if (!own.some((d) => d.dotType === 'faith' && (d.post === f.temple || d.training?.post === f.temple)))
    return target('Triangle', 'Assign a dot to prayer', f.temple)
  if (f.autoSpawn && status.autoBlocked.startsWith('Auto-spawn waits')) return go('Users', status.autoBlocked, 'people')
  if (f.autoSpawn && status.autoBlocked === 'Iron reserved for Ascension')
    return go('Star', status.autoBlocked, 'ages')
  if (f.autoSpawn && status.autoBlocked) return go('Hammer', status.autoBlocked, 'buildings')
  const hall = own.find((b) => b.type === 'hall')
  if (!hall) return build('Build a Science Hall', 'hall')
  if (!hall.built) return target('Hammer', 'Check Science Hall construction', hall.id)
  if (!own.some((d) => d.dotType === 'scientist' && d.post))
    return target('Hexagon', 'Assign a scientist', hall.id)
  if (!hall.project && !f.levels.copper) return go('Atom', 'Research copper extraction', 'research')
  if (f.levels.copper && !own.some((b) => b.type === 'copperPlant'))
    return build('Build a Copper Processor', 'copperPlant')
  if (!own.some((b) => b.type === 'storehouse'))
    return build('Expand storage with a storehouse', 'storehouse')
  if (savingOffering(w)) return go('Star', 'Check Ascension offering', 'ages')
  for (const track of ['research', 'ponder'] as const) {
    const project = projects(w, track).find((x) => x.active)
    if (project)
      return go(
        track === 'ponder' ? 'Sparkles' : 'Atom',
        project.name + ' · ' + Math.floor((100 * (f.progress[project.id] || 0)) / project.cost) + '%',
        track,
      )
  }
  return f.age === 1
    ? go('Star', 'Prepare for Ascension', 'ages')
    : go('Sparkles', 'Open spellbook', 'spells')
}

function prayerOffer(w: World, v: View) {
  if (v.plans.some(({ type, p }) =>
    type === 'faithPrompt' || type === 'dismissFaithPrompt' || (type === 'assign' && p.target === w.factions.p.temple)
  )) return ''
  const f = w.factions.p
  const early = !f.faithPromptDone && f.lastSpawn !== null && live(w,'p').filter(d => d.kind === 'dot').length === 1
  const dot = early ? prayerCandidate(w, v.faithOffer) : faithCandidate(w, v.faithOffer)
  v.faithOffer = dot?.id
  if (!dot) return ''
  const convert = dot.dotType === 'worker'
  return `<section class="faith-prompt glass" id="prayer-${esc(dot.id)}" aria-labelledby="prayer-title">
    <div role="status">
      <h3 id="prayer-title">${icon('Droplet', 17)}${esc(prayerNeed(w) || 'Pray or keep mining?')}</h3>
      Send <strong>${esc(dot.name)}</strong> to pray · ${prayerTerms(w, dot)}.
      ${convert ? '<small>This permanently converts the worker to Faith I and clears worker training and trade specialization. Energy and sleep upgrades carry over.</small>' : ''}
    </div>
    <div class="row">
      ${btn('Auto-assign faith worker', 'faithPrompt', { actor: dot.id, confirm: convert, early, consent: convert ? conversionReview(w,dot).consent : undefined }, 'primary')}
      ${btn(early ? 'Keep mining' : 'Dismiss', 'dismissFaithPrompt', { early })}
    </div>
  </section>`
}

function unitControls(w: World, unit: Entity | undefined, spawn: ReturnType<typeof spawnStatus>) {
  const f = w.factions.p
  if (!unit) return `<span class="no-selection">No selection</span>${action('Navigation', 'Find God', 'focus', { id: f.god })}`
  const findGod = ib('Navigation', 'Find God', 'focus', { id: f.god })
  const deselect = ib('X', 'Deselect', 'deselect')
  const inspect = attr('panel', { panel: 'inspect', id: unit.id })
  const subject = (name: string, vitals: string, activity: string) =>
    `<button class="subject${unit.type === 'station' ? ' squad' : ''}" ${inspect}>${icon(glyph(unit), 21)}<span>
      <strong>${esc(name)}</strong><small class="vitals">${esc(vitals)}</small>
      <small class="activity">${esc(activity)}</small>${unit.kind === 'dot' ? energyMeter(unit, w) : ''}</span></button>${deselect}`
  if (unit.type === 'station') {
    const members = unitRoster(w, unit)
    const deployed = unit.unitOrder || members.some((d) => d.patrol)
    return subject('Military unit', unitCounts(members).label, unitStatus(w, unit, members))
      + (deployed ? btn('Recall', 'recall', { actor: unit.id }) : '') + findGod
  }
  if (unit.kind === 'dot') {
    return subject(dotName(w, unit), unit.dotType, unit.rest || unit.conversion ? output(w, unit) : unit.status)
      + (availableWorker(unit) ? btn('Auto', 'auto', { actor: unit.id }) : '') + findGod
  }
  const { blocked, remaining } = spawn
  const held = (Object.keys(unit.inv) as Good[]).find((g) => unit.inv[g]) || 'O'
  return subject(dotName(w, unit), divineWork.constructionRate + '× build', unit.status) +
    `<button class="hold" aria-label="God cargo" ${inspect}>${material(held, unit.inv[held] || 0)}<small>${cargo(unit)}/${capacity(w, unit)}</small></button>
      <button class="primary create" aria-label="Spawn dot" title="${esc(blocked || 'Spawn dot')}" ${attr('birth', { target: unit.id })} ${blocked ? 'disabled' : ''}>
        ${remaining ? Math.ceil(remaining / 20) + 's' : 'Spawn dot'}<small>${f.autoSpawn ? 'Auto · ' : ''}${spawnIron} ingots · ${spawnMana} mana</small></button>
      <button class="auto-toggle" role="switch" aria-label="Auto-spawn" title="Auto-spawn" aria-checked="${f.autoSpawn}" ${attr('autoSpawn', { enabled: !f.autoSpawn })}>${icon('RotateCcw', 16)}<span>Auto</span></button>
      ${canRekindle(w) && !f.kindling ? btn('Rekindle', 'rekindle') : ''}
      ${cargo(unit) ? ib('Home', 'Return and unload', 'unload') : ''}`
}

function hud(s: Session) {
  const w = s.w!,
    { aim, v, speed } = s,
    f = w.factions.p,
    unit = w.entities[v.actor]
  if (aim) {
    if (aim.params.type === 'spell' || aim.params.type === 'patrol') return aimPanel(w, aim)
    const { type, multiple } = aim.params
    const issue = aim.placed ? 'Choose the next site' : placement(w, type, { ...aim.pos, ...aim.params }, plannedSites(v.plans))
    const label = aim.params.fit === 'waystation' ? 'Frontier Waystation' :
      aim.params.fit === 'depot' ? 'Frontier Exchange Depot' : buildings[type].name
    return `<div class="aim glass"><strong>${label}${multiple ? ' · Place Multiple' : ''}${aim.params.first ? ' · Next ' + aim.params.first : ''}</strong>
      <small>${esc(issue || (speed ? 'Ready to build' : 'Build on resume'))}</small>
      ${type === 'house' ? placementService(w, aim.pos) : ''}
      ${aim.params.beacon ? '<small>1 local iron every 120s to keep ' + (aim.params.fit === 'waystation' ? 'rest service' : 'the additional departure') + ' active.</small>' : ''}
      <small>Click to place, or tap a site and confirm.</small>
      <div class="row">${btn(multiple ? 'Done' : 'Cancel', 'cancelAim')}${btn('Confirm', 'commit', {}, 'primary', !!issue)}</div></div>`
  }
  const spawn = spawnStatus(w)
  const { dots, beds } = spawn
  const mana = Math.floor(f.charge),
    cap = manaCap(f),
    { generated, work, gates, assembly, repayment, net: rate } = manaFlow(w)
  const age = f.age === 1 ? 'I' : f.work?.synced?'III':'II'
  const offer = !v.panel && !s.readOnly ? prayerOffer(w, v) : ''
  const hintAction = !v.panel && !offer && v.hints ? hint(w) : ''
  const top = `<header class="glass${s.pref.motion ? ' still' : ''}">
    <div class="strip economy">
      <button class="town" aria-label="Main temple" ${attr('panel', { panel: 'inspect', id: f.temple })}>${icon('Landmark')}<span>${esc(f.name)}<small>Age ${age}</small></span><b>${age}</b></button>
      <button class="stores" aria-label="Resources" ${attr('panel', { panel: 'stock' })}>${material('Fe', stored(w, 'Fe'))}${f.levels.copper ? material('Cu', stored(w, 'Cu')) : ''}</button>
      <button aria-label="Population" title="Population and beds" ${attr('panel', { panel: 'people' })}>${icon('Users', 16)}${dots}/${beds}</button>
    </div>
    <div class="mana ${mana < 20 ? 'low' : ''}"><button ${attr('panel', { panel: 'inspect', id: f.temple })} aria-label="Mana and prayer" title="Prayer +${generated}/s · Work −${work}/s · Gates −${gates}/s · Assembly −${assembly}/s · Advance −${repayment}/s">
      ${icon('Droplet', 17)}<span>${mana}<span class="max-mana">/${cap}</span><small>${f.kindling ? Math.ceil(f.kindling) + ' starter' : (rate >= 0 ? '+' : '') + rate + '/s'}</small></span><i style="width:${100 * f.charge / cap}%"></i></button></div>
    ${goalsButton(w)}
    <div class="objective">${hintAction ? '<div class="hint glass">' + hintAction + '</div>' : ''}</div>
    <div class="strip controls">${ib(speed ? 'Pause' : 'Play', speed ? 'Pause' : 'Play', 'pause')}
      <button aria-label="Time" ${attr('panel', { panel: 'time' })}><span class="secondary">${clock(w.tick)}</span>${speed}×${v.plans.length ? ' +' + v.plans.length : ''}</button>
      ${ib('Menu', 'Menu', 'panel', { panel: 'menu' })}</div></header>`
  if (v.panel) return top
  return (
    top +
    (offer || horizon(w,!!v.networkOverlay)) +
    `<div class="orders glass">
    <div class="strip unit">${unitControls(w, unit, spawn)}</div>
    <div class="zoom strip">${ib('Plus', 'Zoom in', 'zoom', { by: 1.3 })}${ib('Minus', 'Zoom out', 'zoom', { by: 1 / 1.3 })}${ib('Focus', 'Focus', 'panel', { panel: 'focus' })}</div>
    <div class="strip mainbar">${v.follow ? ib('X', 'Stop following', 'unfollow') : ''}${go('Hammer', 'Build', 'build')}${action('Landmark', 'Temple', 'panel', { panel: 'inspect', id: f.temple })}${go('Atom', 'Science', 'research')}${go('Sparkles', 'Spellbook', 'spells')}</div>
  </div>`
  )
}
function sheet(s: Session) {
  const { v, w } = s,
    selected = w && v.panel === 'inspect' ? w.entities[v.selected] : undefined
  const title = selected
    ? icon(glyph(selected), 22) + '<span>' + esc(dotName(w!, selected)) + '</span>'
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
    <div class="body" id="body-${esc(v.panel + '-' + v.selected)}"><div class="sheet-content">${content(s)}</div></div>
    ${w && v.panel === 'challenge' ? challengeFooter(w, w.entities[v.selected], v.party ?? [], v.formation) : ''}</aside>`
}
export function markup(s: Session) {
  const { v, w } = s
  const classes = [s.pref.scale >= 130 && 'large', s.pref.left && 'left', w && v.panel && 'open'].filter(
    Boolean,
  )
  if (s.assignment && w)
    return `<div id="app" class="${classes.join(' ')}">${assignmentPanel(s.speed ? w : previewUpgrades(w, v.plans), s.assignment, s.speed)}</div>`
  return `<div id="app" class="${classes.join(' ')}">${w ? hud(s) : !v.panel ? titleScreen() : ''}${v.panel ? sheet(s) : ''}</div>`
}
