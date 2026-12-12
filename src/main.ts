import './style.css'
import morphdom from 'morphdom'
import { canvas, resize, W, H, c } from './art'
import { draw, picks, worldPos, screen, viewed, center } from './render'
import { Session, View, markup, setup, settingsData, keymap, randomSeed } from './display'
import { Point, World, dist, live } from './model'
import { createWorld, command, step } from './sim'
import {
  initArchive,
  worlds,
  archiveAction,
  newSlot,
  saveWorld,
  loadWorld,
  releaseWorld,
  exportWorld,
  Loaded,
} from './archive'
import { audioAction, startAudio, cue } from './audio'
import { powerInfo } from './civic'
import { count } from './stock'
import { buildings, canMine } from './data'
import { canDirect, recipes } from './economy'
import { spellStats } from './mana'
resize()
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
const newView = (): View => ({
  panel: '',
  selected: '',
  follow: '',
  camera: { x: 38, y: -12, z: clamp(Math.min(W / 455, H / 328), 0.94, 3.3) },
  pin: '',
  hints: true,
  q: '',
  filter: '',
  stack: [],
})
const s: Session = { slot: '', v: newView(), pref: settingsData(), o: setup(), readOnly: false, speed: 1 }
try {
  Object.assign(s.pref, JSON.parse(localStorage.getItem('votive.pref') || '{}'))
} catch {}
let mapping = '',
  lastFrame = 0,
  acc = 0,
  lastPaint = 0,
  autoAt = 0,
  latest = '',
  timeout = 0,
  lastTap = 0,
  previousSpeed = 1
const note = document.getElementById('notice')!,
  app = document.getElementById('app')!
function notify(text: string) {
  clearTimeout(timeout)
  note.textContent = text
  timeout = window.setTimeout(() => (note.textContent = ''), 3200)
}
function update() {
  const html = markup(s)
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
}
function prefs() {
  document.documentElement.style.fontSize = 0.15 * s.pref.scale + 'px'
  document.body.classList.toggle('contrast', s.pref.contrast)
  document.documentElement.style.setProperty('--tone', s.w?.factions.p.color ?? s.o.color)
  try {
    localStorage.setItem('votive.pref', JSON.stringify(s.pref))
  } catch {}
}
function panel(name = '', id?: string, replace = false) {
  const v = s.v
  if (name && v.panel && !replace && v.panel !== name) {
    v.stack.push([v.panel, v.selected])
    if (v.stack.length > 10) v.stack.shift()
  }
  if (!name) {
    v.stack = []
    if (s.w?.factions.p.state === 'Alive') v.selected = actor().id
  }
  if (name !== 'routes') delete v.routeFocus
  delete v.draftWorker
  if (name === 'build' && name !== v.panel) v.showNext = false
  v.panel = name
  v.q = ''
  v.pg = 0
  v.volunteerPage = 0
  v.filter = ''
  mapping = ''
  if (name === 'rival' && s.w)
    Object.assign(s.o, {
      aggression: s.w.aggression,
      productivity: s.w.productivity,
      abundance: s.w.abundance,
    })
  if (id && s.w?.entities[id]) v.selected = id
  if (name === 'new') s.o = setup()
  if (name === 'inspect' || name === 'resource') v.lastInspect = id
  if (name) s.aim = undefined
  update()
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
  if (id && s.w?.factions.p.state === 'Alive') {
    const e = s.w.entities[id]
    if (e && !e.dead && e.owner === 'p' && ['god', 'dot'].includes(e.kind)) selectActor(id)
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
  if (cam && Number.isFinite(cam.x) && Number.isFinite(cam.y) && cam.z >= 0.045 && cam.z <= 7)
    v.camera = { x: cam.x, y: cam.y, z: Number(cam.z) }
  v.selected = w.entities[f.controlled]?.id || f.god
  v.follow = w.entities[view?.follow]?.id || ''
  v.pin = w.entities[view?.pin]?.id || ''
  v.hints = view?.hints !== false
  v.distinction = typeof view?.distinction === 'string' ? view.distinction : ''
  v.stack = []
  Object.assign(s, {
    w,
    v,
    slot,
    readOnly,
    aim: undefined,
    speed: readOnly ? 0 : f.state === 'Alive' && resume ? 0 : 1,
  })
  latest = w.events[0]?.id || ''
  autoAt = w.tick + 600
  lastFrame = 0
  acc = 0
  prefs()
  panel(readOnly ? 'saves' : f.state !== 'Alive' ? 'ritual' : resume ? 'resume' : '')
  if (!resume) void save()
}
async function save(manual = false) {
  const { w, v } = s
  if (!w || s.readOnly) return false
  try {
    const result = await saveWorld(
      s.slot,
      w,
      {
        selected: v.selected,
        follow: v.follow,
        camera: { ...v.camera },
        hints: v.hints,
        pin: v.pin,
        distinction: v.distinction,
      },
      manual,
    )
    if (manual) notify('Saved · ' + Math.ceil(result.bytes / 1024) + ' KB')
    return true
  } catch (err) {
    notify(String(err))
    return false
  }
}
function actor() {
  const w = s.w!, f = w.factions.p, unit = w.entities[f.controlled]
  return unit && !unit.dead ? unit : w.entities[f.god]
}
function selectActor(id: string) {
  const w = s.w!
  if (s.readOnly || w.factions.p.state !== 'Alive') return
  // Selection is immediate while paused. Each queued order retains its original actor.
  if (actor().id !== id) {
    const error = command(w, 'control', { target: id })
    if (error) return notify(error)
  }
  s.v.selected = id
  if (s.v.follow !== id) s.v.follow = ''
}
function action(type: string, p: any = {}) {
  const w = s.w!,
    f = w.factions.p
  if (s.readOnly) return false
  const pilot = ['loadShip', 'mine', 'survey', 'unload', 'assist', 'rekindle'].includes(type)
  if (pilot && f.state === 'Alive' && actor().id !== f.god) selectActor(f.god)
  if (!s.speed && f.state === 'Alive') {
    w.plans.push({ type, p })
    if (pilot || (type === 'dotOrder' && s.v.panel === 'resource')) panel()
    notify('Planned · ' + (type === 'dotOrder' ? p.kind : type) + ' on resume')
    return true
  }
  const error = command(w, type, p)
  if (error) {
    notify(error)
    return false
  }
  if (p._panel) panel(p._panel)
  if (type === 'dotOrder' && s.v.panel === 'resource') panel()
  if (type === 'place' && !s.aim) notify('Blueprint placed')
  if (pilot) {
    s.v.selected = f.god
    panel()
  }
  if (['offer', 'found', 'birth', 'startWork', 'cast'].includes(type)) void save()
  return true
}
function aimAt(pos: Point, shift = false) {
  const a = s.aim
  if (!a) return
  a.pos = pos
  const target = picks(s, pos, 14)[0]
  a.target = target?.id
  if (shift) a.params.queue = true
}
function commit() {
  const a = s.aim
  if (a && action(a.action, { target: a.target, ...a.params, x: a.pos.x, y: a.pos.y })) {
    if (a.action !== 'place' || !s.v.brush) s.aim = undefined
    if (a.action === 'place' && s.speed) notify('Blueprint placed')
  }
}
// Hit-testing a visible trade leg opens its actual route and crew.
function streamAt(w: World, p: Point) {
  const v = s.v
  const near = (a: Point, b: Point) => {
    const dx = b.x - a.x,
      dy = b.y - a.y
    const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1)
    return dist(p, { x: a.x + t * dx, y: a.y + t * dy }) * v.camera.z < 10
  }
  return w.routes.find((r: any) => {
    if (r.f !== 'p' || !(v.regional || v.panel === 'routes' || r.crew.includes(v.selected))) return false
    const a = w.entities[r.a],
      b = w.entities[r.b]
    return a && b && (r.waypoint ? near(a, r.waypoint) || near(r.waypoint, b) : near(a, b))
  })
}
function choose(id: string, right = false) {
  const w = s.w!,
    e = w.entities[id],
    f = w.factions.p,
    v = s.v
  if (!e || !viewed(w, e)) return
  if (f.state === 'Fallen' && e.owner === 'p' && e.kind === 'dot') {
    if (performance.now() - lastTap < 170) return
    lastTap = performance.now()
    action('offer', { target: id, death: f.ritual.tick })
    return
  }
  if (f.state === 'Alive') {
    const unit = actor()
    if (e.owner === 'p' && !e.dead && (e.kind === 'dot' || e.kind === 'god')) {
      selectActor(id)
      panel()
      return
    }
    const mineable = e.kind === 'resource' && e.surveyed?.p && canMine(e.type, f.age)
    if (unit.kind === 'dot' && canDirect(unit)) {
      const structure = e.kind === 'building' && e.owner === 'p'
      const kind = mineable ? 'mine' : !structure ? '' : !e.built ? 'build'
        : buildings[e.type].storage && count(unit.inv) ? 'deliver'
        : recipes[e.type] ? 'operate' : ''
      if (kind) {
        if (action('dotOrder', { actor: unit.id, kind, target: id })) panel()
        return
      }
    }
    if (unit.kind === 'god') {
      const distantSite = e.type === 'O' && f.age >= 3 && !e.scanned?.p && dist(e, w.entities[f.temple]) >= 630
      if (mineable && (right || !distantSite) && action('mine', { target: id })) return
      if (e.owner && e.owner !== 'p' && action('attack', { target: id })) {
        const d = dist(e, unit), stats = spellStats(f, d)
        notify(d > 95 ? 'Target locked · move within 95 to attack' :
          (stats.spell === 'ember' ? 'Ember' : 'Tide') + ' · ' + Math.round(e.kind === 'building' ? Math.min(12, stats.damage) : stats.damage) + ' damage · ' + stats.price + ' mana')
        panel()
        return
      }
      if (right && e.kind === 'building' && e.owner === 'p') {
        action(e.built ? 'unload' : 'assist', { target: id })
        return
      }
    }
  }
  v.follow = ''
  const p = screen(s, e)
  if (p.x > W * 0.55 || W <= 700 || p.y > H * 0.7) {
    v.previousCamera = { ...v.camera }
    v.camera.x = e.x
    v.camera.y = e.y
  }
  panel(e.kind === 'resource' ? 'resource' : 'inspect', id, true)
}
async function handle(a: string, p: any = {}) {
  const { v, w, o, pref } = s,
    f = w?.factions.p
  switch (a) {
    case 'panel':
      if (p.panel === 'ages') v.ageView = p.age
      if (p.panel === 'materials')
        v.material = p.g || (w?.entities[v.selected]?.kind === 'resource' ? w.entities[v.selected].type : 'O')
      if (p.panel === 'army' && w?.entities[p.id]?.company) v.company = w.entities[p.id].company
      panel(p.panel, p.id)
      break
    case 'close':
      close()
      break
    case 'prev': {
      const [name, id] = v.stack.pop() ?? []
      panel(name, id, true)
      break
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
      break
    case 'adjust':
      ;(o as any)[p.key] = p.reset
        ? (setup() as any)[p.key]
        : +clamp(
            (o as any)[p.key] + p.by,
            p.key === 'aggression' ? 0 : 0.5,
            p.key === 'aggression' ? 100 : 2,
          ).toFixed(1)
      break
    case 'shuffle':
      o.seed = randomSeed()
      break
    case 'copy':
      if (!o.seed) o.seed = randomSeed()
      await navigator.clipboard.writeText(w?.seed || o.seed)
      notify('Seed copied')
      break
    case 'peaceful':
      Object.assign(o, { aggression: 0, productivity: 1.5, abundance: 1.2 })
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
      break
    case 'resume':
      s.speed = 1
      panel()
      break
    case 'speed':
    case 'pause':
      if (!w || f?.state !== 'Alive' || s.readOnly) return
      if (s.speed) previousSpeed = s.speed
      s.speed = a === 'speed' ? p.value : s.speed ? 0 : previousSpeed
      if (v.panel === 'time') panel()
      break
    case 'alertAt':
      delete v.alarm
      if (p.id && w?.entities[p.id] && viewed(w, w.entities[p.id])) focusAt(w.entities[p.id], p.id)
      if (s.speed > 1) s.speed = 1
      break
    case 'remove':
      if (f?.state === 'Alive') w!.plans.splice(p.i, 1)
      break
    case 'sliders':
      if (action(a, p)) panel('menu')
      break
    case 'search':
      v.q = p.value
      v.pg = v.volunteerPage = 0
      break
    case 'set':
      v[p.key] = p.value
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
      } else notify('No earlier view')
      break
    case 'last': {
      const ev = w?.events.find((x) => x.target && w.entities[x.target] && viewed(w, w.entities[x.target]))
      if (ev) await handle('focus', { id: ev.target })
      else notify('No events yet')
      break
    }
    case 'lookAt':
      focusAt(p)
      break
    case 'choose':
      if (f?.state === 'Fallen' && p.death !== f.ritual.tick) return
      choose(p.id)
      break
    case 'zoom':
      zoom(p.by)
      break
    case 'workforce':
      if (w && action(a, p)) delete v.draftWorker
      break
    case 'dismiss':
      if (f?.mark) action('pinSurvey', { target: f.mark })
      else if (v.distinction) v.distinction = ''
      else if (v.pin) v.pin = ''
      else v.hints = false
      break
    case 'hints':
      v.hints = true
      break
    case 'power':
      if (w && f && p.name) {
        const d = powerInfo(w, f, p.name)
        if (d.error) notify(d.error)
        else
          await handle('aim', {
            action: 'cast',
            params: { target: p.name },
            label: p.name + ' · ' + d.price + ' mana · ' + d.radius + ' radius',
          })
      }
      break
    case 'aim':
      if (f?.state !== 'Alive' || s.readOnly) return
      panel()
      s.aim = { ...p, pos: { x: v.camera.x, y: v.camera.y } }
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
  if (s.w && e.cancelable && (!('touches' in e) || (e as TouchEvent).touches.length > 1))
    e.preventDefault()
}
for (const type of ['gesturestart', 'gesturechange', 'touchstart', 'touchmove'])
  document.addEventListener(type, guardPinch, { passive: false, capture: true })
document.addEventListener('wheel', (e) => {
  if (s.w && e.ctrlKey && e.target !== canvas) e.preventDefault()
}, { passive: false })
let heldOffer = '',
  offerStart: Point | undefined
document.addEventListener(
  'pointerdown',
  (e) => {
    if (!touches.size) cancelTap = false
    touches.add(e.pointerId)
    if (touches.size > 1) {
      cancelTap = pinch = true
      dragAim = false
      if (s.aim) delete s.aim.finger
    }
    const b = (e.target as Element).closest<HTMLButtonElement>('button')
    heldOffer =
      touches.size === 1 && ['offer', 'choose'].includes(b?.dataset.a || '') ? b?.dataset.p || '' : ''
    offerStart = point(e)
  },
  true,
)
document.addEventListener(
  'pointermove',
  (e) => {
    if (touches.has(e.pointerId) && offerStart && dist(offerStart, point(e)) > 8) {
      heldOffer = ''
      cancelTap = true
    }
  },
  true,
)
document.addEventListener('pointerup', (e) => touches.delete(e.pointerId), true)
document.addEventListener(
  'pointercancel',
  (e) => {
    touches.delete(e.pointerId)
    cancelTap = true
    heldOffer = ''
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
    } catch (err) {
      notify(String(err))
    }
  else if (d.audio) {
    audioAction(d.audio)
    update()
  } else if (d.a) {
    if (d.a === 'offer' || (d.a === 'choose' && s.w?.factions.p.state === 'Fallen')) {
      if (
        !e.isTrusted ||
        e.detail > 1 ||
        performance.now() - lastTap < 170 ||
        (e.detail > 0 && heldOffer !== d.p)
      )
        return
      heldOffer = ''
      if (d.a === 'offer') lastTap = performance.now()
    }
    run(d.a, JSON.parse(d.p || '{}'))
  }
})
function edit(ev: Event) {
  const el = ev.target as HTMLInputElement,
    d = el.dataset
  if (!d.a) return
  const liveInput = ['search', 'setup', 'pref'].includes(d.a) && !['checkbox'].includes(el.type)
  if ((ev.type === 'input') !== liveInput) return
  const value =
    el.type === 'checkbox' ? el.checked : ['range', 'number'].includes(el.type) ? +el.value : el.value
  run(d.a, { ...JSON.parse(d.p || '{}'), value })
}
app.addEventListener('input', edit)
app.addEventListener('change', edit)
const down = new Map<number, Point>()
let downIds: string[] = []
let start: Point = { x: 0, y: 0 },
  pan = false,
  pinch = false,
  dragAim = false,
  mouse = { x: 0, y: 0 }
const point = (e: MouseEvent) => {
  const rect = canvas.getBoundingClientRect()
  return { x: (e.clientX - rect.left) * W / rect.width, y: (e.clientY - rect.top) * H / rect.height }
}
canvas.addEventListener('pointerdown', (e) => {
  if (!s.w) return
  canvas.focus({ preventScroll: true })
  canvas.setPointerCapture(e.pointerId)
  down.set(e.pointerId, point(e))
  if (touches.size > 1) {
    pinch = true
    dragAim = false
    return
  }
  start = point(e)
  downIds =
    s.w.factions.p.state === 'Fallen'
      ? picks(s, worldPos(s, start), e.pointerType === 'touch' ? 22 : 12).map((b) => b.id)
      : []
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
    if (s.aim && e.pointerType === 'mouse' && !s.aim.locked) aimAt(worldPos(s, p))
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
      s.v.follow = ''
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
  s.v.follow = ''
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
  if (pinch || pan || cancelTap || dist(start, point(e)) > 8 || document.elementFromPoint(e.clientX, e.clientY) !== canvas) return
  const pos = worldPos(s, point(e)),
    w = s.w,
    f = w.factions.p,
    v = s.v
  if (s.aim) {
    aimAt(pos, e.shiftKey)
    if (e.pointerType === 'mouse' && ['place', 'plan', 'waypoint'].includes(s.aim.action)) commit()
    else if (s.aim) s.aim.locked = true
  } else {
    const list = picks(s, pos, e.pointerType === 'touch' ? 22 : 12)
    if (f.state === 'Fallen' && list.map((e) => e.id).join() !== downIds.join()) return
    if (list.length > 1 && (e.pointerType === 'touch' || f.state === 'Fallen')) {
      v.picks = list.map((b) => b.id)
      panel('pick')
    } else if (list.length) choose(list[0].id, e.button === 2)
    else if (f.state === 'Alive' && streamAt(w, pos)) {
      v.routeFocus = streamAt(w, pos).id
      panel('routes')
      document.querySelector('#route-' + CSS.escape(v.routeFocus))?.scrollIntoView({ block: 'start' })
    } else if (v.panel) close()
    else if (f.state === 'Alive') {
      const unit = actor()
      if (unit.kind === 'god') action('move', pos)
      else if (canDirect(unit)) action('dotOrder', { actor: unit.id, kind: 'move', ...pos })
      else notify(unit.role === 'soldier' ? 'Use Company to issue orders' : 'Release this dot from its assignment first')
    }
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
      zoom(Math.exp(-clamp(e.deltaY, -300, 300) * 0.0018), point(e))
    }
  },
  { passive: false },
)
canvas.addEventListener('dblclick', (e) => {
  if (!s.w) return
  const a = picks(s, worldPos(s, point(e)), 12)[0]
  if (a) focusAt(a, a.id)
})
window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase(),
    v = s.v,
    w = s.w
  if (e.metaKey || e.altKey || e.ctrlKey) return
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
    close()
    update()
    return
  }
  if (!w || document.hidden || (e.target as Element)?.matches('input,textarea,select')) return
  if (e.repeat && key === 'enter') {
    e.preventDefault()
    return
  }
  if (key === 'enter' && e.target === canvas) {
    if (s.aim) commit()
    else if (!v.panel) panel(w.entities[v.selected]?.kind === 'resource' ? 'resource' : 'inspect', v.selected)
    return
  }
  if (key === 'tab' && !e.shiftKey && e.target === canvas && !v.panel && w.factions.p.state === 'Alive') {
    const nearby = live(w).filter(
      (b) => viewed(w, b) && dist(v.camera, b) * v.camera.z < Math.min(W, H) * 0.48,
    )
    const next = nearby[nearby.findIndex((b) => b.id === v.selected) + 1]
    if (next) {
      e.preventDefault()
      if (next.owner === 'p' && ['god', 'dot'].includes(next.kind)) selectActor(next.id)
      else v.selected = next.id
      notify(next.name + ' · Enter to inspect')
      update()
    }
    return
  }
  if (key.startsWith('arrow')) {
    const x = +(key === 'arrowright') - +(key === 'arrowleft'),
      y = +(key === 'arrowdown') - +(key === 'arrowup')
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
  if (code === 'build' && f.state === 'Alive') panel('build')
  if (code === 'in' || code === 'out') zoom(code === 'in' ? 1.25 : 0.8)
  if (code === 'first' || code === 'second') run('power', { name: f.equipped?.[code === 'first' ? 0 : 1] })
})
function viewportChanged() {
  if (touches.size) cancelTap = true
  down.clear()
  pinch = true
  if (s.aim) delete s.aim.finger
  resize()
  update()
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
  heldOffer = ''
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
  const f = w.factions.p,
    old = f.state,
    age = f.age,
    born = f.firstDot
  for (const e of live(w))
    if (e.kind === 'dot' || e.kind === 'god') {
      e.px = e.x
      e.py = e.y
      e.prevTick = w.tick + 1
    }
  step(w)
  if (old !== f.state) {
    down.clear()
    pinch = true
    acc = 0
    w.plans = []
    s.speed = 1
    s.aim = undefined
    s.v.stack = []
    focusAt(w.entities[f.temple], f.state === 'Alive' ? f.god : f.temple)
    panel('ritual')
  }
  if (old !== f.state || age !== f.age || born !== f.firstDot || w.tick >= autoAt) {
    autoAt = w.tick + 600
    void save()
  }
  if (f.state === 'Alive' && w.entities[s.v.selected]?.dead && !s.v.panel)
    s.v.selected = actor().id
  const event = w.events[0]
  if (event && event.id !== latest) {
    latest = event.id
    cue(event.kind, event.text)
    if (event.kind === 'age') {
      s.v.ageAt = w.tick
      delete s.v.ageView
      s.v.showNext = false
    }
    if (['fall', 'age', 'birth', 'return', 'discover', 'route', 'build'].includes(event.kind))
      notify(event.text)
    if (event.kind === 'alert' && event.target && viewed(w, w.entities[event.target] ?? w.entities[f.temple]))
      s.v.alarm = event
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
  if (w && s.speed && !s.readOnly && w.factions.p.state !== 'Extinct') {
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
  const tracked = w?.entities[s.v.follow]
  if (w && tracked && !tracked.dead && viewed(w, tracked)) {
    s.v.camera.x = tracked.x
    s.v.camera.y = tracked.y
  } else s.v.follow = ''
  if (!w && ms - lastDraw < (s.pref.motion ? 250 : 32)) return
  lastDraw = ms
  if (ms - lastPaint > 190 && w) {
    update()
    lastPaint = ms
  }
  const before = performance.now()
  draw(s, ms, mouse, s.speed ? Math.min(1, acc / 50) : 1)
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
        ' objects · ' +
        Object.keys(w.chunks).length +
        ' chunks',
      12,
      H * 0.33,
    )
  }
}
prefs()
update()
requestAnimationFrame(loop)
void initArchive().then(update)
