import { selectMarker } from './economyUI'
import { nextOverride } from './next'
import { compareOpening } from './openingForecast'
import { permanentReview } from './orderReview'
import {editNetwork} from './networkUI'
import './style.css'
import './hud.css'
import morphdom from 'morphdom'
import { canvas, resize, W, H, c } from './art'
import { draw, picks, worldPos, screen, viewed, center, playfield, revealSelection } from './render'
import { Session, View, markup, setup, settingsData, keymap, randomSeed } from './display'
import { Point, World, dist, live } from './model'
import { aimTarget, spellParams, editParty } from './divineUI'
import { areaTarget, editorOrder, startEditor } from './assignmentUI'
import { suggestions } from './assignmentSuggestions'
import { assignmentAvailability } from './assignments'
import { unitStation } from './units'
import { canCast } from './divine'
import { processors } from './data'
import { placement, plannedSites } from './economy'
import { planLabel, previewUpgrades, reviewPlans } from './upgradePreview'
import { adjacentBlueprint } from './industryPanels'
import { captureProjectScroll } from './projectPanels'
import { eventGroups, visibleNotices, type VisibleNotice, type Notice } from './notices'
import { createWorld, command, step } from './sim'
import {
  initArchive,
  worlds,
  archiveAction,
  newSlot,
  saveWorld,
  saveCheckpoint,
  loadWorld,
  releaseWorld,
  exportWorld,
  Loaded,
} from './archive'
import { audioAction, startAudio, cue } from './audio'
resize()
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
const newView = (): View => ({
  panel: '',
  selected: '',
  follow: '',
  camera: { x: 38, y: -12, z: clamp(Math.min(W / 455, H / 328), 0.94, 3.3) },
  pin: '',
  hints: true,
  actor: '',
  plans: [],
  stack: [],
})
const s: Session = { slot: '', v: newView(), pref: settingsData(), o: setup(), readOnly: false, speed: 1 }
try {
  const saved = JSON.parse(localStorage.getItem('votive.pref') || '{}')
  for (const key of ['motion', 'contrast', 'outline', 'left', 'perf'] as const)
    if (typeof saved[key] === 'boolean') s.pref[key] = saved[key]
  if (saved.scale >= 100 && saved.scale <= 150) s.pref.scale = Number(saved.scale)
  for (const key of Object.keys(keymap))
    if (typeof saved.keys?.[key] === 'string') s.pref.keys[key] = saved.keys[key]
} catch {}
let mapping = '',
  lastFrame = 0,
  acc = 0,
  lastPaint = 0,
  autoAt = 0,
  latest = '',
  timeout = 0,
  previousSpeed = 1
const note = document.getElementById('notice')!,
  app = document.getElementById('app')!
let notices: VisibleNotice[] = []
function showNotices(incoming: Notice[] = []) {
  const now = performance.now()
  notices = visibleNotices(notices, incoming, now)
  note.classList.toggle('priority', notices.some((n) => n.priority))
  note.textContent = notices.map((n) => n.text).join('\n')
  clearTimeout(timeout)
  if (notices.length)
    timeout = window.setTimeout(showNotices, Math.ceil(Math.min(...notices.map((n) => n.until)) - now))
}
function notify(text: string) {
  showNotices([{ id: 'feedback', text, kind: 'feedback' }])
}
function update() {
  const html = markup(s)
  const restore = s.v.panel === 'research' || s.v.panel === 'ponder' ? captureProjectScroll() : undefined
  morphdom(app, html, {
    onBeforeElUpdated(from, to) {
      if (from instanceof HTMLDetailsElement && from.open) to.setAttribute('open', '')
      if (
        from === document.activeElement &&
        from.matches('input,textarea') &&
        (from as HTMLInputElement).type !== 'checkbox'
      )
        return false
      return !from.isEqualNode(to)
    },
  })
  restore?.()
}
function prefs() {
  document.documentElement.style.fontSize = 0.15 * s.pref.scale + 'px'
  document.body.classList.toggle('contrast', s.pref.contrast)
  document.documentElement.style.setProperty('--tone', s.w?.factions.p.color ?? s.o.color)
  try {
    localStorage.setItem('votive.pref', JSON.stringify(s.pref))
  } catch {}
}
// Keep navigation state separate from world state. In particular, Back never
// changes the unit receiving orders, time, pins or the current camera zoom.
const panelFields = ['panel', 'selected', 'expanded', 'candidate', 'seat', 'party', 'formation'] as const
function rememberPanel(v: View) {
  const body = document.querySelector('#sheet .body')
  const open = [...(body?.querySelectorAll('details') ?? [])].map((el) => el.open)
  v.stack.push({
    fields: Object.fromEntries(panelFields.map((key) => [key, v[key]])),
    scroll: body?.scrollTop ?? 0,
    open,
  })
  if (v.stack.length > 10) v.stack.shift()
}
function reveal() {
  if (s.assignment) return
  if (s.v.panel === 'inspect') revealSelection(s)
  if ((s.v.panel === 'ponder' || s.v.panel === 'research') && s.v.candidate)
    document.getElementById('projects-' + s.v.candidate)?.scrollIntoView({ block: 'start' })
  if (s.v.panel === 'build') {
    const tile = app.querySelector<HTMLButtonElement>('.blueprint[aria-pressed=true]')
    tile?.focus({ preventScroll: true })
    tile?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
}

function panel(name = '', id?: string, replace = false, options: Partial<View> = {}) {
  const { v, w } = s
  if (name && v.panel && !replace && (v.panel !== name || (id && v.selected !== id))) rememberPanel(v)
  if (!name || replace) v.stack = []
  clearPreview()
  v.panel = name
  delete v.candidate
  delete v.seat
  delete v.party
  delete v.formation
  v.expanded = !!w && !['inspect', 'time', 'focus', 'pick', ''].includes(name)
  Object.assign(v, options)
  mapping = ''
  const target = id && w?.entities[id]
  if (target) {
    v.selected = target.id
    if (name === 'inspect' && (target.kind === 'god' || target.kind === 'dot' || unitStation(w!, target)))
      selectActor(target.id)
    if (name === 'challenge' && w!.entities[v.actor]?.type === 'station')
      v.party = editParty(w!, [], v.actor)
  } else if (!name && w) v.selected = v.actor
  if (name === 'new') s.o = setup()
  if (name) s.aim = undefined
  update()
  reveal()
}
function close() {
  if (s.aim) {
    s.aim = undefined
    return
  }
  panel()
}
function focusAt(p: Point, id = '', follow = false) {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return
  const v = s.v
  v.previousCamera = { ...v.camera }
  v.camera.x = p.x
  v.camera.y = p.y
  if (id && s.w) {
    const e = s.w.entities[id]
    if (e && !e.dead && e.owner === 'p' && (['god', 'dot'].includes(e.kind) || unitStation(s.w, e))) selectActor(id)
  }
  v.follow = follow ? id : ''
  panel()
}
function zoom(by: number, p = center(s)) {
  const before = worldPos(s, p),
    cam = s.v.camera
  cam.z = clamp(cam.z * by, 0.045, 7)
  const after = worldPos(s, p)
  cam.x += before.x - after.x
  cam.y += before.y - after.y
}
function launch({ slot, world: w, view, readOnly }: Loaded, resume = true) {
  const f = w.factions.p,
    v = newView(),
    cam = view?.camera
  if (
    cam &&
    Number.isFinite(cam.x) &&
    Number.isFinite(cam.y) &&
    Math.max(Math.abs(cam.x), Math.abs(cam.y)) <= 1e12 &&
    cam.z >= 0.045 &&
    cam.z <= 7
  )
    v.camera = { x: cam.x, y: cam.y, z: Number(cam.z) }
  const restored = w.entities[view?.actor]
  v.actor = v.selected = view?.actor === '' ? '' : unitStation(w, restored)?.id ??
    (restored?.kind === 'dot' && restored.owner === f.id && !restored.dead ? restored.id : f.god)
  if (Array.isArray(view?.plans))
    v.plans = view.plans.filter(
      (order: unknown) =>
        !!order &&
        typeof order === 'object' &&
        'type' in order &&
        typeof order.type === 'string' &&
        'p' in order &&
        !!order.p &&
        typeof order.p === 'object' &&
        !Array.isArray(order.p),
    )
  v.follow = w.entities[view?.follow]?.id || ''
  v.pin = w.entities[view?.pin]?.id || ''
  v.hints = view?.hints !== false
  v.stack = []
  Object.assign(s, {
    w,
    v,
    slot,
    readOnly,
    aim: undefined,
    assignment: undefined,
    speed: readOnly ? 0 : resume ? 0 : 1,
  })
  latest = w.events[0]?.id || ''
  notices = []
  showNotices()
  autoAt = w.tick + 600
  lastFrame = 0
  acc = 0
  prefs()
  panel(readOnly ? 'saves' : resume ? 'resume' : '')
  if (!resume) void save()
}
async function save(manual = false, checkpoint=false) {
  const { w, v } = s
  if (!w || s.readOnly) return false
  try {
    const result = await (checkpoint ? saveCheckpoint : saveWorld)(
      s.slot,
      w,
      {
        actor: v.actor,
        plans: v.plans,
        follow: v.follow,
        camera: { ...(s.assignment?.camera ?? v.camera) },
        hints: v.hints,
        pin: v.pin,
      },
      manual,
    )
    if(checkpoint) notify('Checkpoint saved · Retry in Saved Worlds')
    else if (manual) notify('Saved · ' + Math.ceil(result.bytes / 1024) + ' KB')
    return true
  } catch (err) {
    notify(String(err))
    return false
  }
}

function selectActor(id: string) {
  const w = s.w!
  s.v.actor = unitStation(w, w.entities[id])?.id ?? id
  if (s.v.follow !== id) s.v.follow = ''
}
function issueOrder(w: World, type: string, p: Record<string, any>) {
  const error = command(w, type, p)
  if (error || type !== 'deleteBuilding') return error
  const { v } = s
  const id = p.target
  if (v.actor === id) selectActor('')
  if (v.follow === id) v.follow = ''
  if (v.pin === id) v.pin = ''
  if (v.hover === id) delete v.hover
  if (v.picks) v.picks = v.picks.filter((key) => key !== id)
  if (s.aim?.target === id || s.aim?.params.actor === id) s.aim = undefined
  v.stack = v.stack.filter((entry) => entry.fields.selected !== id)
  if (v.selected === id) {
    v.selected = v.actor
    panel()
  }
  return ''
}
function action(type: string, p: any = {}) {
  const w = s.w!
  if (s.readOnly) return false
  const order = ['move', 'survey', 'mine', 'assist', 'unload', 'rekindle', 'auto', 'hold'].includes(type)
  const planned = s.speed ? w : previewUpgrades(w,s.v.plans)
  const override = nextOverride(planned,type,p)
  if (override) {
    if (!confirm(override)) return false
    p = {...p,overrideNext:override}
  }
  const review = p.permanentReview ?? permanentReview(planned,type,p)
  if (review) p = {...p,permanentReview:review}
  const actor = planned.entities[p.actor]
  if ((type === 'assign' || type === 'faithPrompt') && p.confirm && actor?.dotType === 'worker' && !p.consent) {
    notify('Review this worker again before confirming a permanent change.')
    return false
  }
  if (order && actor?.assignment && actor.dotType === 'worker') {
    notify('Edit or clear this worker’s assignment to change its duties.')
    return false
  }
  if (!s.speed) {
    const plan = { type, p }
    s.v.plans.push(plan)
    const issue=reviewPlans(w,s.v.plans).issues.at(-1)
    notify(issue ? 'Plan blocked · '+issue : 'On resume · ' + planLabel(w, plan))
    if (type === 'setAssignment' || type === 'clearAssignment') void save()
  } else {
    const error = issueOrder(w, type, p)
    if (error) {
      notify(error)
      return false
    }
    if (
      [
        'networkSpace','networkGroup','networkCopy','networkMove','productionMode','productionTarget',
        'restPolicy','coveredBirths','skipProject','next','templeAdvance','birth', 'work','fit','career','shiftMate','networkKeep','networkRoute','networkChange','networkRemove',
        'pinAdvice',
        'assign',
        'setAssignment',
        'clearAssignment',
        'fieldMode',
        'pouchMode',
        'crystalReserve',
        'schoolAuto',
        'schoolQueue',
        'faithPrompt',
        'dismissFaithPrompt',
        'research',
        'teamMode',
        'ponder',
        'projectAuto',
        'queueProject',
        'editProjectQueue',
        'queueUpgrade',
        'editUpgradeQueue',
        'deleteBuilding',
        'build',
        'ascend',
        'dedicate',
        'cast',
        'challenge',
        'upgrade',
      ].includes(type)
    )
      void save()
  }
  if (order) {
    selectActor(p.actor || w.factions.p.god)
    panel()
  }
  return true
}
function aimAt(pos: Point) {
  const a = s.aim
  if (!a) return
  if (a.placed && dist(a.pos, pos) > 0.01) delete a.placed
  a.pos = pos
  if (a.params.spell && s.w) a.target = aimTarget(s.w, a, picks(s, pos))
}
function commit() {
  const a = s.aim
  const w = s.w
  if (!a || !w || a.placed) return
  if (a.params.spell) {
    const issue = canCast(w, a.params.spell, spellParams(a))
    if (issue) return notify(issue)
    if (a.params.spell === 'gate' && a.params.redirect === undefined && !a.from) {
      a.from = { ...a.pos }
      update()
      return
    }
    if (action('cast', spellParams(a))) s.aim = undefined
  } else if (a.params.type === 'patrol') {
    if (action('patrol', { actor: a.params.actor, ...a.pos })) s.aim = undefined
  } else {
    const { type, multiple } = a.params
    const build = { type, ...a.pos, ...(a.params.first ? {first:a.params.first}:{}), ...(a.params.beacon ? { beacon: a.params.beacon, fit: a.params.fit } : {}) }
    const issue = placement(w, type, build, plannedSites(s.v.plans))
    if (issue) return notify(issue)
    if (!action('build', build)) return
    if (!multiple || type === 'faithSchool') s.aim = undefined
    else a.placed = true
    update()
  }
}
function choose(id: string, right = false) {
  const e = s.w?.entities[id]
  if (!e || !viewed(s.w!, e)) return
  if (right && s.v.actor) {
    if (s.w!.entities[s.v.actor]?.type === 'station')
      return action('move', { actor: s.v.actor, x: e.x, y: e.y })
    const p = { actor: s.v.actor, target: id }
    if (e.kind === 'resource') return action(!e.surveyed && s.v.actor === s.w!.factions.p.god ? 'survey' : 'mine', p)
    if (e.kind === 'building' && (!e.built || e.upgrading)) return action('assist', p)
    if (e.type === 'temple' || e.type === 'storehouse' || processors[e.type]) return action('unload', p)
  }
  if (e.deployed || e.inBattle) {
    selectActor(id)
    panel()
    return
  }
  if (s.v.follow !== id) s.v.follow = ''
  panel('inspect', id, true)
}
function fitAssignment() {
  const editor = s.assignment!
  const { top, bottom } = playfield(s, true)
  const fit = Math.min(W, bottom - top) * (editor.step === 'place' ? .72 : .9) / (2 * editor.area.radius)
  s.v.camera = { ...editor.area.center, z: clamp(fit, 0.045, 7) }
}

function editAssignment(a: string, p: any) {
  const editor = s.assignment!, w = s.speed ? s.w! : previewUpgrades(s.w!, s.v.plans)
  const { actor, area } = editor, d = w.entities[actor]
  switch (a) {
    case 'zoom':
      return zoom(p.by)
    case 'assignmentFit':
      return fitAssignment()
    case 'assignmentList':
      return app.querySelector('#assignment-list')?.scrollIntoView({ block: 'start' })
    case 'assignmentSave': {
      const order = editorOrder(w, editor)
      if (!order || !action('setAssignment', order)) return
      s.assignment = undefined
      s.v.camera = editor.camera
      panel('inspect', actor, true)
      return
    }
    case 'assignmentCancel':
      s.assignment = undefined
      s.v.camera = editor.camera
      update()
      reveal()
      return
    case 'assignmentEdit':
    case 'assignmentBack':
      editor.step = 'place'
      editor.selected = ''
      break
    case 'assignmentNext':
      editor.step = 'actions'
      break
    case 'assignmentRadius':
      area.radius = p.value
      return update()
    case 'assignmentTarget':
      editor.selected = p.value
      break
    case 'assignmentAdd': {
      const choice = suggestions(w, d, area, editor.selected)[p.index]
      if (!choice || area.actions.length >= 10) return
      area.actions.push(choice.action)
      editor.selected = ''
      break
    }
    case 'assignmentRemove':
      area.actions.splice(p.index, 1)
      editor.selected = ''
      break
    default:
      return
  }
  update()
  if (a === 'assignmentNext' || a === 'assignmentEdit' || a === 'assignmentBack') {
    fitAssignment()
    canvas.focus({ preventScroll: true })
  }
  // New recommendations always start at the top, including on the narrow
  // single-column sheet where the action list shares this scroll area.
  app.querySelector('.assignment-columns')?.scrollTo(0, 0)
  app.querySelector('#assignment-choices')?.scrollTo(0, 0)
  app.querySelector('#assignment-choices details')?.removeAttribute('open')
}

async function handle(a: string, p: any = {}) {
  const { v, w, o, pref } = s,
    f = w?.factions.p
  if (s.assignment) return editAssignment(a, p)
  switch (a) {
    case 'continueBuilding':
      panel()
      if(!s.speed&&!s.readOnly) await handle('resume')
      break
    case 'checkpoint':
      await save(false,true)
      break
    case 'networkEdit':
      if (w) editNetwork(w,p)
      break
    case 'overlay':
      v.networkOverlay=!v.networkOverlay
      if(v.networkOverlay)panel()
      break
    case 'career':
      if(confirm('Choose this specialization permanently? The other paths in this group will be locked.')) action(a,{...p,confirm:true})
      break
    case 'pressOperator': {
      if (v.castPicks?.cycle !== p.cycle || v.castPicks?.batch !== p.batch)
        v.castPicks = { cycle: p.cycle, batch: p.batch, workers: {} }
      const crew = v.castPicks!.workers
      const site = p.site as keyof typeof crew
      if (p.value) crew[site] = p.value
      else delete crew[site]
      break
    }
    case 'work':
      if(p.op!=='doctrine'||confirm('Choose this final doctrine permanently? The other two will be locked for this world.')) action(a,p)
      break
    case 'assignment':
    case 'viewAssignment': {
      if (!w || s.readOnly) return
      const planned = s.speed ? w : previewUpgrades(w, v.plans)
      const d = planned.entities[p.actor]
      if (!d || d.kind !== 'dot' || d.dead || d.owner !== 'p') return
      const view = a === 'viewAssignment'
      if (view && !d.assignment) return
      const issue = !view && assignmentAvailability(planned, d)
      if (issue) return notify(issue)
      clearPreview()
      s.aim = undefined
      s.assignment = startEditor(d, v.camera, view)
      update()
      fitAssignment()
      canvas.focus({ preventScroll: true })
      return
    }
    case 'panel':
      if (p.panel === 'build' && p.blueprint) v.blueprint = p.blueprint
      panel(p.panel, p.id, false, { candidate: p.candidate, seat: p.seat })
      break
    case 'blueprint':
      v.blueprint = p.type
      update()
      reveal()
      return
    case 'inspectOrder':
      if (action(p.action, p)) panel('inspect', p.target, true)
      break
    case 'teamMode':
      if (action(a, p) && p.junior && v.candidate === 'split') return handle('prev')
      break
    case 'clearAssignment':
      if (action(a, p)) panel('inspect', p.actor, true)
      return
    case 'deleteBuilding':
      if (action(a, p) && !s.speed) panel()
      break
    case 'orderBatch': {
      const count = document.querySelector<HTMLInputElement>('#quantity')?.valueAsNumber
      if (action('transmute', { ...p, count })) panel('inspect', p.target, true)
      break
    }
    case 'ascend':
      if (confirm('Ascend to Age II? Your chosen gift is permanent.') && action(a, p)) panel()
      break
    case 'locateGate': {
      const gate = f?.gates?.[p.index]
      if (gate) focusAt(gate.entrance)
      break
    }
    case 'dismissGate':
      if (confirm('Dismiss this portal pair? Opening a new one costs mana.')) action(a, p)
      break
    case 'party':
      if (w) v.party = editParty(w, v.party || [], p.id)
      break
    case 'formation':
      v.formation = p.formation
      break
    case 'challenge':
      if (action(a, p)) {
        selectActor(p.actor)
        delete v.party
        delete v.formation
        document.querySelector('#sheet .body')?.scrollTo(0, 0)
        if (!s.speed) panel()
      }
      break
    case 'faithPrompt':
      if (action(a, p) && v.actor === p.actor && f) selectActor(f.god)
      break
    case 'assign':
      if (action(a, p)) {
        if (v.actor === p.actor && f) selectActor(f.god)
        panel('inspect', p.target, true)
      }
      break
    case 'rename': {
      const input = document.querySelector<HTMLInputElement>('#rename')
      if (input && action(a, { target: p.target, name: input.value })) input.blur()
      break
    }
    case 'commandUnit':
      selectActor(p.id)
      panel()
      return
    case 'deselect':
      selectActor('')
      panel()
      return
    case 'close':
      close()
      break
    case 'expand':
      v.expanded = !v.expanded
      update()
      reveal()
      return
    case 'prev': {
      const prior = v.stack.pop()
      if (!prior) return close()
      delete v.hover
      delete v.hoverPoint
      Object.assign(v, prior.fields)
      update()
      const body = document.querySelector('#sheet .body')
      if (body) {
        body.querySelectorAll('details').forEach((el, i) => (el.open = !!prior.open[i]))
        body.scrollTop = prior.scroll
      }
      reveal()
      return
    }
    case 'pref':
      ;(pref as any)[p.key] = p.value
      prefs()
      break
    case 'key':
      mapping = p.key
      notify('Press a key for ' + mapping)
      break
    case 'resetKeys':
      pref.keys = { ...keymap }
      prefs()
      break
    case 'setup':
      ;(o as any)[p.key] = p.value
      if (p.key === 'color') prefs()
      break
    case 'shuffle':
      o.seed = randomSeed()
      break
    case 'copy':
      if (!o.seed) o.seed = randomSeed()
      await navigator.clipboard.writeText(w?.seed || o.seed)
      notify('Seed copied')
      break
    case 'begin':
      launch(
        {
          slot: newSlot(),
          world: createWorld({ ...o, name: o.name.trim(), seed: o.seed.trim() || randomSeed() }),
          view: {},
          readOnly: false,
        },
        false,
      )
      break
    case 'continue':
      if (worlds[0]) launch(await loadWorld(worlds[0].id))
      break
    case 'save':
      await save(true)
      break
    case 'export':
      if (w) exportWorld(w, v)
      break
    case 'exit':
      if (w && !s.readOnly && !(await save()) && !confirm('Save failed. Leave without saving?')) return
      releaseWorld()
      s.w = undefined
      s.slot = ''
      s.v = newView()
      s.aim = undefined
      s.readOnly = false
      s.o = setup()
      note.textContent = ''
      prefs()
      break

    case 'resume':
    case 'speed':
    case 'pause':
      if (!w || s.readOnly) return
      if (s.speed) previousSpeed = s.speed
      s.speed = a === 'resume' ? 1 : a === 'speed' ? p.value : s.speed ? 0 : previousSpeed
      if (s.speed && v.plans.length) {
        for (const plan of v.plans.splice(0)) {
          const error = issueOrder(w, plan.type, plan.p)
          if (error) notify(error)
        }
        void save()
      }
      if (['time', 'resume'].includes(v.panel)) panel()
      break
    case 'economyMarker':
      if(w) selectMarker(s.speed?w:previewUpgrades(w,v.plans),p.tick)
      break
    case 'compareOpening':
      if (w) compareOpening(s.speed ? w : previewUpgrades(w,v.plans),p.target,update)
      break
    case 'productionTarget':
      if(p.count===undefined) p={...p, destination:document.querySelector<HTMLSelectElement>('#production-destination')?.value,
        count:document.querySelector<HTMLInputElement>('#production-count')?.valueAsNumber}
      action(a,p)
      break
    case 'movePlan': {
      const target=p.i+p.by
      if(target>=0 && target<v.plans.length) v.plans.splice(target,0,...v.plans.splice(p.i,1))
      break
    }
    case 'remove':
      v.plans.splice(p.i, 1)
      break
    case 'hints':
      v.hints = !v.hints
      break
    case 'focus':
    case 'follow': {
      const e = w?.entities[p.id]
      if (e && viewed(w!, e)) {
        focusAt(e, e.id, a === 'follow' && !e.dead)
        if (e.dead) panel('inspect', e.id)
      } else notify('Outside current sight')
      break
    }
    case 'unfollow':
      v.follow = ''
      break
    case 'backMap':
      if (v.previousCamera) {
        const previous = v.previousCamera
        focusAt(previous)
        v.camera.z = previous.z
      }
      break

    case 'choose':
      choose(p.id)
      break
    case 'zoom':
      zoom(p.by)
      break
    case 'aim':
      if (!w || s.readOnly) return
      if (v.panel === 'build' && !p.spell) p.type = v.blueprint ?? 'house'
      panel()
      if (p.beacon) focusAt(w.entities[p.beacon])
      s.aim = { params: p, pos: { x: v.camera.x, y: v.camera.y } }
      aimAt(s.aim.pos)
      canvas.focus({ preventScroll: true })
      break
    case 'cancelAim':
      s.aim = undefined
      break
    case 'commit':
      commit()
      break
    default:
      if (w) action(a, p)
  }
  update()
}
function run(a: string, p: any = {}) {
  handle(a, p).catch((e) => notify(String(e)))
}
document.addEventListener('pointerdown', startAudio, { once: true })
const touches = new Set<number>()
let cancelTap = false
// Safari can start page gestures over HTML while a map finger is captured.
// Scope prevention to the live game, preserving single-finger sheet scrolling.
const guardPinch = (e: Event) => {
  if (s.w && e.cancelable && (!('touches' in e) || (e as TouchEvent).touches.length > 1)) e.preventDefault()
}
for (const type of ['gesturestart', 'gesturechange', 'touchstart', 'touchmove'])
  document.addEventListener(type, guardPinch, { passive: false, capture: true })
document.addEventListener(
  'wheel',
  (e) => {
    if (s.w && e.ctrlKey && e.target !== canvas) e.preventDefault()
  },
  { passive: false },
)
let gestureStart: Point | undefined
let pressedBlueprint: HTMLButtonElement | null = null
document.addEventListener(
  'pointerdown',
  (e) => {
    if (!touches.size) cancelTap = false
    touches.add(e.pointerId)
    pressedBlueprint = touches.size === 1 ? (e.target as Element).closest('button[data-a="blueprint"]') : null
    if (touches.size > 1) {
      cancelTap = pinch = true
      dragAim = false
      if (s.aim) delete s.aim.finger
    }
    gestureStart = point(e)
  },
  true,
)
document.addEventListener(
  'pointermove',
  (e) => {
    if (!pressedBlueprint && touches.has(e.pointerId) && gestureStart && dist(gestureStart, point(e)) > 8) {
      cancelTap = true
    }
  },
  true,
)
// Touch scrolling cancels the pointer. A finger can drift within a tile by more
// than the map's pan threshold and still be a tap. Handle it on release, even
// when WebKit omits the compatibility click, and ignore any subsequent click.
document.addEventListener('pointerup', (e) => {
  if (!touches.delete(e.pointerId)) return
  const tile = pressedBlueprint
  pressedBlueprint = null
  if (!tile || e.pointerType === 'mouse' || cancelTap || document.hidden) return
  cancelTap = true
  if (s.v.panel === 'build' && tile.contains(document.elementFromPoint(e.clientX, e.clientY)))
    run('blueprint', JSON.parse(tile.dataset.p!))
}, true)
document.addEventListener(
  'pointercancel',
  (e) => {
    touches.delete(e.pointerId)
    pressedBlueprint = null
    cancelTap = true
  },
  true,
)
app.addEventListener('click', async (e) => {
  const b = (e.target as Element).closest('button')
  if (!b || b.disabled || document.hidden || (e.detail > 0 && cancelTap)) return
  const d = b.dataset
  if (d.archive)
    try {
      const result = await archiveAction(d.archive, s.w && !s.readOnly ? () => save() : undefined)
      if (result) launch(result)
      update()
      if (d.archive.startsWith('compare:')) document.querySelector('#comparison')?.scrollIntoView({block:'nearest'})
    } catch (err) {
      notify(String(err))
    }
  else if (d.audio) {
    audioAction(d.audio)
    update()
  } else if (d.a) {
    run(d.a, JSON.parse(d.p || '{}'))
  }
})
function edit(ev: Event) {
  const el = ev.target as HTMLInputElement,
    d = el.dataset
  if (!d.a) return
  const liveInput = ['search', 'setup', 'pref', 'assignmentRadius'].includes(d.a) && !['checkbox'].includes(el.type)
  if ((ev.type === 'input') !== liveInput) return
  const value =
    el.type === 'checkbox' ? el.checked : ['range', 'number'].includes(el.type) ? +el.value : el.value
  run(d.a, { ...JSON.parse(d.p || '{}'), value })
}
app.addEventListener('input', edit)
app.addEventListener('change', edit)
const down = new Map<number, Point>()
let start: Point = { x: 0, y: 0 },
  pan = false,
  pinch = false,
  dragAim = false,
  mouse = { x: 0, y: 0 }
const point = (e: MouseEvent) => {
  const rect = canvas.getBoundingClientRect()
  return { x: ((e.clientX - rect.left) * W) / rect.width, y: ((e.clientY - rect.top) * H) / rect.height }
}
let pendingHover = '',
  hoverTimer = 0
function showPreview(id = '', cursor?: Point) {
  window.clearTimeout(hoverTimer)
  pendingHover = ''
  const v = s.v
  const changed = v.hover !== id || !!cursor !== !!v.hoverPoint
  v.hover = id
  v.hoverPoint = cursor
  if (changed) update()
}
const clearPreview = () => {
  if (pendingHover || s.v.hover) showPreview()
}
function hoverAt(p: Point) {
  const { v, w } = s
  const id = picks(s, worldPos(s, p), 12)[0]?.id
  if (!id) return clearPreview()
  if (v.hover === id) return showPreview(id, p)
  if (pendingHover === id && v.hoverPoint) {
    v.hoverPoint = p
    return
  }
  clearPreview()
  pendingHover = id
  v.hoverPoint = p
  // Let the pointer settle. Recheck moving units and panel changes before
  // showing anything. Keyboard focus bypasses this delay.
  hoverTimer = window.setTimeout(() => {
    pendingHover = ''
    const cursor = v.hoverPoint
    if (!cursor || s.v !== v || !w || s.aim || touches.size || document.hidden) return
    if (picks(s, worldPos(s, cursor), 12)[0]?.id === id) showPreview(id, cursor)
    else delete v.hoverPoint
  }, 130)
}
canvas.addEventListener('pointerleave', clearPreview)
canvas.addEventListener('blur', clearPreview)
window.addEventListener('blur', clearPreview)
canvas.addEventListener('pointerdown', (e) => {
  if (!s.w) return
  clearPreview()
  canvas.focus({ preventScroll: true })
  canvas.setPointerCapture(e.pointerId)
  down.set(e.pointerId, point(e))
  if (touches.size > 1) {
    pinch = true
    dragAim = false
    return
  }
  start = point(e)
  pan = e.button === 1
  pinch = false
  dragAim = !!s.aim && e.pointerType === 'touch' && dist(screen(s, s.aim.pos), start) < 50
})
canvas.addEventListener('pointermove', (e) => {
  const p = point(e)
  mouse = { x: p.x - W / 2, y: p.y - H / 2 }
  if (!s.w) return
  const prev = down.get(e.pointerId)
  if (!prev) {
    if (s.aim && e.pointerType === 'mouse') aimAt(worldPos(s, p))
    if (!s.aim && !s.assignment && !touches.size && e.pointerType === 'mouse') hoverAt(p)
    return
  }
  down.set(e.pointerId, p)
  const cam = s.v.camera
  if (pinch) {
    const other = [...down.values()].find((v) => v !== p)
    if (other) {
      zoom(dist(p, other) / Math.max(1, dist(prev, other)), {
        x: (p.x + other.x) / 2,
        y: (p.y + other.y) / 2,
      })
      cam.x -= (p.x - prev.x) / cam.z / 2
      cam.y -= (p.y - prev.y) / cam.z / 2
      if (!s.assignment) s.v.follow = ''
    }
    return
  }
  if (dist(start, p) > 8) pan = true
  if (!pan) return
  if (dragAim && s.aim) {
    s.aim.finger = p
    aimAt(worldPos(s, { x: p.x, y: p.y - 58 }))
    return
  }
  if (!s.assignment) s.v.follow = ''
  cam.x -= (p.x - prev.x) / cam.z
  cam.y -= (p.y - prev.y) / cam.z
})
canvas.addEventListener('pointercancel', (e) => {
  pinch = true
  down.delete(e.pointerId)
})
canvas.addEventListener('pointerup', (e) => {
  if (!down.delete(e.pointerId) || !s.w) return
  if (s.aim) delete s.aim.finger
  if (
    pinch ||
    pan ||
    cancelTap ||
    dist(start, point(e)) > 8 ||
    document.elementFromPoint(e.clientX, e.clientY) !== canvas
  )
    return
  const pos = worldPos(s, point(e)),
    v = s.v
  if (s.assignment) {
    const { step, area } = s.assignment
    if (step === 'place') area.center = pos
    if (step !== 'actions') return
    const hit = picks(s, pos, e.pointerType === 'touch' ? 22 : 12).find((el) => areaTarget(el, area))
    if (!hit) return notify('Select a resource or building inside the circle')
    return run('assignmentTarget', { value: hit.id })
  }
  if (s.aim) {
    aimAt(pos)
    if (e.pointerType === 'mouse') commit()
  } else {
    const list = picks(s, pos, e.pointerType === 'touch' ? 22 : 12)
    if (list.length > 1 && e.pointerType === 'touch') {
      // Multiple nearby soldiers and Faith dots are a single touch target.
      // Spell targeting still uses individual hits.
      const choices = new Map<string, string>()
      for (const hit of list) {
        const key = unitStation(s.w, hit)?.id ?? hit.id
        if (!choices.has(key) || hit.id === key) choices.set(key, hit.id)
      }
      v.picks = [...choices.values()]
      if (v.picks.length === 1) choose(v.picks[0])
      else panel('pick')
    } else if (list.length) choose(list[0].id, e.button === 2)
    else if (v.panel && !(v.panel === 'inspect' &&
      (v.selected === v.actor || unitStation(s.w, s.w.entities[v.selected])?.id === v.actor))) close()
    else if (v.actor) action('move', { actor: v.actor, ...pos })
  }
  update()
})
canvas.addEventListener('contextmenu', (e) => {
  if (s.w) e.preventDefault()
})
canvas.addEventListener(
  'wheel',
  (e) => {
    if (s.w) {
      e.preventDefault()
      clearPreview()
      zoom(Math.exp(-clamp(e.deltaY, -300, 300) * 0.0018), point(e))
    }
  },
  { passive: false },
)
window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase(),
    v = s.v,
    w = s.w
  if (e.metaKey || e.altKey || e.ctrlKey) return
  if (s.assignment) {
    if (key === 'escape') {
      e.preventDefault()
      if (!e.repeat) run('assignmentCancel')
    } else if (e.target === canvas) {
      const editor = s.assignment
      if (key === 'enter' && !e.repeat && editor.step === 'place') run('assignmentNext')
      if (key.startsWith('arrow')) {
        e.preventDefault()
        const target = editor.step === 'place' ? editor.area.center : v.camera
        const by = (e.shiftKey ? 2 : 16) / v.camera.z
        target.x += (+(key === 'arrowright') - +(key === 'arrowleft')) * by
        target.y += (+(key === 'arrowdown') - +(key === 'arrowup')) * by
      }
      if (key === s.pref.keys.in || key === s.pref.keys.out) zoom(key === s.pref.keys.in ? 1.25 : 0.8)
    }
    return
  }
  if (mapping && !e.repeat) {
    e.preventDefault()
    if (key !== 'escape' && !['tab', 'enter'].includes(key)) {
      s.pref.keys[mapping] = key
      prefs()
    }
    mapping = ''
    update()
    return
  }
  if (key === 'escape') {
    if (w && !v.panel && !s.aim && !e.repeat) return run('deselect')
    clearPreview()
    close()
    update()
    return
  }
  if (!w || document.hidden || (e.target as Element)?.matches('input,textarea,select')) return
  if (e.repeat && key === 'enter') {
    e.preventDefault()
    return
  }
  if (v.panel === 'build' && (e.target as Element)?.matches('.blueprint')) {
    if (key.startsWith('arrow')) {
      e.preventDefault()
      run('blueprint', { type: adjacentBlueprint(v.blueprint ?? 'house', key) })
      return
    }
    if (key === 'enter') {
      e.preventDefault()
      app.querySelector<HTMLButtonElement>('.blueprint-detail button')?.click()
      return
    }
  }
  if (key === ' ' && (v.panel === 'build' || s.aim) && (e.target as Element)?.matches('button')) return
  if (key === 'enter' && e.target === canvas) {
    if (s.aim) commit()
    else if (v.hover || !v.panel) choose(v.hover || v.selected)
    return
  }
  if (key === 'tab' && !e.shiftKey && e.target === canvas && !v.panel && !s.aim) {
    const nearby = live(w).filter(
      (b) => viewed(w, b) && dist(v.camera, b) * v.camera.z < Math.min(W, H) * 0.48,
    )
    const next = nearby[nearby.findIndex((b) => b.id === v.hover) + 1]
    if (next) {
      e.preventDefault()
      showPreview(next.id)
    }
    return
  }
  if (key.startsWith('arrow')) {
    clearPreview()
    const x = +(key === 'arrowright') - +(key === 'arrowleft'),
      y = +(key === 'arrowdown') - +(key === 'arrowup')
    if (s.aim && !s.aim.params.spell && s.aim.params.type !== 'patrol') {
      e.preventDefault()
      const by = (e.shiftKey ? 2 : 16) / v.camera.z
      aimAt({ x: s.aim.pos.x + x * by, y: s.aim.pos.y + y * by })
      update()
      return
    }
    v.camera.x += (x * 36) / v.camera.z
    v.camera.y += (y * 36) / v.camera.z
    v.follow = ''
    return
  }
  const code = Object.keys(s.pref.keys).find((k) => s.pref.keys[k] === key)
  if (!code) return
  e.preventDefault()
  if (e.repeat) return
  const f = w.factions.p
  if (code === 'pause') run('pause')
  if (code === 'home' || code === 'god') run('focus', { id: code === 'home' ? f.temple : f.god })
  if (code === 'build') panel('build')
  if (code === 'spells') panel('spells')
  if (code === 'in' || code === 'out') {
    clearPreview()
    zoom(code === 'in' ? 1.25 : 0.8)
  }
})
function viewportChanged() {
  if (touches.size && !pressedBlueprint) cancelTap = true
  down.clear()
  pinch = true
  if (s.aim) delete s.aim.finger
  resize()
  update()
  if (!pressedBlueprint) reveal()
}
new ResizeObserver(viewportChanged).observe(canvas)
window.addEventListener('resize', viewportChanged)
window.addEventListener('focusout', () => requestAnimationFrame(resize))
window.visualViewport?.addEventListener('resize', viewportChanged)
window.visualViewport?.addEventListener('scroll', viewportChanged)
canvas.addEventListener('lostpointercapture', (e) => {
  if (down.delete(e.pointerId)) cancelTap = pinch = true
})
function resetClock() {
  acc = lastFrame = 0
  down.clear()
  touches.clear()
  pressedBlueprint = null
  pinch = true
}
document.addEventListener('visibilitychange', () => {
  resetClock()
  app.inert = document.hidden
  if (document.hidden) void save()
})
window.addEventListener('pagehide', () => {
  resetClock()
  void save()
})

function advance(w: World) {
  step(w)
  if (w.factions.p.work?.wonAt === w.tick) {
    focusAt(w.entities[w.factions.p.temple])
    s.v.camera.z = Math.min(s.v.camera.z,Math.max(.65,Math.min(W,H)/490))
    void save(true)
  }
  if (w.factions.p.work?.wonAt === w.tick - 80) {
    s.speed=0
    acc=0
    panel('work')
  }
  if (w.tick >= autoAt) {
    autoAt = w.tick + 600
    void save()
  }
}
let frameTime = 0,
  stepMs = 0,
  lastDraw = 0
function loop(ms: number) {
  requestAnimationFrame(loop)
  if (document.hidden) return
  const dt = lastFrame ? ms - lastFrame : 0
  lastFrame = ms
  const w = s.w
  if (w && s.speed && !s.readOnly && !s.assignment) {
    acc += Math.min(dt, 250) * s.speed
    let n = 0
    const before = performance.now()
    while (acc >= 50 && n++ < 20) {
      acc -= 50
      advance(w)
      if (performance.now() - before > 24) break
    }
    if (n > 0) stepMs = (performance.now() - before) / n
  }
  if (w?.events[0] && w.events[0].id !== latest) {
    const groups = eventGroups(w.events, latest)
    latest = w.events[0].id
    for (const group of groups) {
      if (!notices.some((n) => n.id === group.id))
        cue(group.kind === 'autoProject' ? 'alert' : group.kind)
    }
    showNotices(groups)
  }
  const tracked = w?.entities[s.v.follow]
  if (!s.assignment && w && tracked && !tracked.dead && viewed(w, tracked)) {
    s.v.camera.x = tracked.x
    s.v.camera.y = tracked.y
  } else if (!s.assignment) s.v.follow = ''
  if (!w && ms - lastDraw < (s.pref.motion ? 250 : 32)) return
  lastDraw = ms
  if (ms - lastPaint > 190 && w && !s.assignment) {
    update()
    lastPaint = ms
  }
  const before = performance.now()
  draw(s, ms, mouse, s.speed && !s.assignment ? Math.min(1, acc / 50) : 1)
  frameTime = frameTime * 0.87 + (performance.now() - before) * 0.13
  if (s.pref.perf && w) {
    c.font = '12px monospace'
    c.textAlign = 'left'
    c.fillStyle = '#fff'
    c.fillText(
      'draw ' +
        frameTime.toFixed(1) +
        ' ms · sim ' +
        stepMs.toFixed(1) +
        ' ms · backlog ' +
        Math.floor(acc / 50) +
        ' · ' +
        live(w).length +
        ' objects',
      12,
      H * 0.33,
    )
  }
}
prefs()
update()
requestAnimationFrame(loop)
void initArchive().then(update)
