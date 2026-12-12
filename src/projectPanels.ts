import { type Entity, type World, live } from './model'
import { numerals as ranks } from './data'
import { faithCourses } from './faith'
import { projects, type Project } from './progression'
import { action, btn, esc, go, icon, type Icon } from './ui'
import { details, meter, roster, title } from './inspectorParts'
import { queueControl } from './trainingPanels'

type Track = 'research' | 'ponder'
const paths: Record<string, string> = {
  reservoir: 'Divine Power',
  spawn: 'Divine creation',
  seats: 'Worship',
  revelation: 'Revelation',
  rite: 'Worship',
  gate: 'Travel',
  fleetfoot: 'Travel',
  haste: 'Industry',
  renewal: 'Industry',
  bolt: 'Judgment',
  burst: 'Judgment',
  mend: 'Restoration',
  circle: 'Restoration',
}
const schoolPaths: Record<string, string> = {
  sacredHalls: 'Faith School',
  instruction: 'Faith School',
  ...Object.fromEntries(faithCourses.map((id) => [id, 'Faith classes'])),
  faithEnergy: 'Energy & sleep',
  faithSleep: 'Energy & sleep',
  faithInfinite: 'Energy & sleep',
}
const glyphs: Record<string, Icon> = {
  'Faith classes': 'BookOpen',
  'Energy & sleep': 'Clock',
  'Divine Power': 'Droplet',
  'Faith School': 'Triangle',
  'Divine creation': 'Sparkles',
  Worship: 'Triangle',
  Revelation: 'Eye',
  Travel: 'Orbit',
  Industry: 'Layers',
  Judgment: 'Star',
  Restoration: 'Plus',
  Basic: 'Atom',
  Industrial: 'Hammer',
  Military: 'Shield',
}

export function projectNotice(w: World) {
  const starts: string[] = []
  for (const event of w.events) {
    if (event.tick !== w.tick) break
    if (event.kind === 'autoProject') starts.push(event.text)
  }
  return starts.reverse().join(' · ')
}

function countdown(w: World, post?: Entity) {
  if (post?.autoProjectAt === undefined) return ''
  const seconds = Math.ceil((post.autoProjectAt - w.tick) / 20)
  return `<small>Checking for the cheapest eligible project in ${seconds}s. Auto-start never spends crystals.</small>`
}

function progress(w: World, p: Project) {
  const n = w.factions.p.progress[p.id] || 0
  const rate = p.rate
    ? ` · ${p.rate}/s · ${Math.ceil((p.cost - n) / p.rate)}s left`
    : p.active ? ' · Waiting for eligible staff' : ''
  return `${meter(n, p.cost)}
    <small>${Math.floor(100 * n / p.cost)}% · ${Math.floor(n)} / ${p.cost} pts${rate}</small>`
}

export function projectSummary(w: World, post: Entity) {
  const faith = post.type === 'temple'
  const list = projects(w, faith ? 'ponder' : 'research', faith ? undefined : post)
  const item = list.find((p) => p.id === (faith ? w.factions.p.ponder : post.project))
  const junior = !faith && list.find((p) => p.id === post.fallback)
  const summary = (p: Project, prefix = '') =>
    `<strong>${prefix}${esc(p.name)}</strong>${progress(w, p)}${p.rate && !p.contributing ? '<small>Other halls are contributing.</small>' : ''}`
  const personal = list.filter((p) => p.contributing && p !== item && p !== junior)
  return `<h3>${faith ? 'Pondering' : 'Main project'}</h3>
    ${countdown(w, post)}
    ${item ? summary(item) : '<p>Choose a project. Switching preserves progress.</p>'}
    ${junior && junior !== item ? summary(junior, 'Junior · ') : ''}
    ${personal.map((p) => summary(p, 'Individual · ')).join('')}
    <div class="row">${
      faith
        ? go('Sparkles', 'Ponder upgrades', 'ponder', 'primary')
        : btn('Browse research', 'panel', { panel: 'research', id: post.id }, 'primary') +
          btn('Junior project', 'panel', { panel: 'research', id: post.id, candidate: 'fallback' })
    }</div>`
}

export function projectList(w: World, track: Track, id?: string, candidate?: string, seat?: number) {
  const faith = track === 'ponder',
    f = w.factions.p
  const school = faith && candidate === 'faithSchool'
  const halls = live(w, 'p').filter((b) => b.type === 'hall' && b.built)
  const post = faith ? w.entities[f.temple] : (halls.find((b) => b.id === id) ?? halls[0])
  const list = projects(w, track, faith ? undefined : post)
  const scientists = faith || !post ? [] : roster(w).filter((d) => d.post === post.id)
  const dot = seat === undefined ? undefined : scientists.find((d) => d.seat === seat)
  const junior = !dot && candidate === 'fallback'
  const current = faith ? f.ponder : dot ? dot.override : junior ? post?.fallback : post?.project
  const selected = list.find((p) => p.id === current)
  const order = (id: string) =>
    faith ? { id } : { id, target: post?.id, slot: junior ? 'fallback' : 'primary', actor: dot?.id }
  const switchTo = (name: string, selected: boolean, candidate?: string, seat?: number) =>
    btn(name, 'panel', { panel: 'research', id: post.id, candidate, seat }, selected ? 'selected' : '')
  const controls = !post
    ? action('Hammer', 'Build a Science Hall', 'panel', { panel: 'build', blueprint: 'hall' })
    : faith
      ? `<div class="row">${details(post)}${go('Sparkles', 'Spellbook', 'spells')}</div>
     <div class="row">
       ${btn('Blessings & spells', 'panel', { panel: 'ponder' }, school ? '' : 'selected')}
       ${btn('Faith School', 'panel', { panel: 'ponder', candidate: 'faithSchool' }, school ? 'selected' : '')}
     </div>
     <small>${school ? 'School upgrades apply immediately. Train each worshipper in the classes you unlock.' : 'Higher blessings require a trained worshipper to lead the temple.'}</small>`
      : `<div class="row">${details(post)}
      ${halls.length > 1 ? halls.map((h, i) => btn(h.name + ' ' + (i + 1), 'panel', { panel: 'research', id: h.id }, post === h ? 'selected' : '')).join('') : ''}</div>
    <div class="row">${switchTo('Main', !junior && !dot)}${switchTo('Junior', junior, 'fallback')}</div>
    ${scientists.map((d) => `<div class="row">${switchTo(d.name + ' · ' + ranks[d.level - 1], d === dot, undefined, d.seat)}${queueControl(w, d)}</div>`).join('')}
    <small>Junior work is for scientists below the main project’s required level. A dot’s own project takes priority.</small>
    ${!junior && !dot ? '<small>Choose “All halls” to switch the main project in every compatible hall. Junior and individual projects stay in place.</small>' : ''}`

  function node(item: Project) {
    const active = item.id === current
    const block =
      item.blocked ||
      (dot && dot.level < item.level ? 'Train ' + dot.name + ' to level ' + ranks[item.level - 1] : '')
    const state = item.done ? 'complete' : active ? 'active' : block ? 'blocked' : 'ready'
    const all = !faith && !junior && !dot && item.availableHalls
      ? btn('All halls · ' + item.availableHalls, 'research', { id: item.id, all: true }, '', item.assignedHalls === item.availableHalls)
      : ''
    const assign = active
      ? ''
      : block
        ? `<small>${esc(block)}</small>`
        : btn(faith ? 'Ponder' : dot ? 'Assign' : junior ? 'Set junior' : 'Research', track, order(item.id))
    return `<li class="${state}"><div class="card">
      <h4>${item.done ? icon('Check', 16) : ''}${esc(item.name)}</h4>
      ${
        item.done
          ? ''
          : `<small>Age ${ranks[item.age - 1]} · ${faith ? 'Faith' : 'Scientist'} ${ranks[item.level - 1]}</small>
      <p>${esc(item.description)}</p>
      ${progress(w, item)}
      <div class="between">${active ? '<small>' + esc(block || 'Selected') + '</small>' : assign}${all}</div>`
      }
    </div></li>`
  }

  const groups = new Map<string, Project[]>()
  for (const item of list) {
    if (faith && school !== Object.hasOwn(schoolPaths, item.id)) continue
    const path = faith ? (schoolPaths[item.id] ?? paths[item.id] ?? 'Worship') : title(item.branch)
    if (!groups.has(path)) groups.set(path, [])
    groups.get(path)!.push(item)
  }
  return `<div class="inspect-grid"><section>
    <h3>${faith ? 'Pondering' : dot ? esc(dot.name) : junior ? 'Junior project' : 'Main project'}</h3>
    ${countdown(w, post)}
    ${
      selected
        ? `<strong>${esc(selected.name)}</strong>${progress(w, selected)}
      ${btn(dot ? 'Use hall projects' : 'Pause project', track, order(''))}`
        : `<p>${dot ? 'Following hall projects. Select a discovery for this scientist.' : 'Choose a project. Switching preserves progress.'}</p>`
    }
    </section><section>${controls}</section></div>
    <div class="branches">${Array.from(
      groups,
      ([key, items]) => `<section class="branch">
      <h3>${icon(glyphs[key] || 'Atom')}${esc(key)}<small>${items.filter((p) => p.done).length}/${items.length}</small></h3>
      <ol>${items.map(node).join('')}</ol></section>`,
    ).join('')}</div>`
}
