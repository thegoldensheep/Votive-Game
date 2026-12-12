import {
  c,
  W,
  H,
  sky,
  opening,
  ship,
  temple,
  star,
  rock,
  arc,
  glow,
  poly,
  fill,
  line,
  ta,
  sin,
  cos,
  ivory,
  gold,
  random,
} from './art'
import { Entity, Point, World, dist, live } from './model'
import { Session } from './display'
import { visible, known } from './vision'
import { biome, flare } from './regions'
import { buildings, goods } from './data'
import { placement } from './economy'
import { previewPlan } from './steward'
import { closeRange, farRange, spellStats } from './mana'
import { powerInfo } from './civic'
const danger = '#ff806b'
// Measure on sheet changes, not for each projected object. The panel can
// expand and the HUD wraps at large text sizes.
let observedSheet: HTMLElement | null = null
let bounds: (Point & { top: number; bottom: number }) | undefined
const sheetResize = new ResizeObserver(() => { bounds = undefined })
export function playfield(s: Session, refresh = false) {
  const sheet = s.v.panel && s.w ? document.getElementById('sheet') : null
  if (!refresh && sheet && sheet === observedSheet && bounds) return bounds
  const header = document.querySelector<HTMLElement>('#app header')
  if (sheet !== observedSheet) {
    sheetResize.disconnect()
    observedSheet = sheet
    if (sheet) sheetResize.observe(sheet)
    if (header) sheetResize.observe(header)
  }
  const bottom = sheet?.offsetTop ?? document.querySelector<HTMLElement>('#app .orders')?.offsetTop ?? H
  const top = header ? Math.min(header.offsetTop + header.offsetHeight, bottom) : 0
  bounds = { top, bottom, x: W / 2, y: sheet ? (top + bottom) / 2 : H / 2 }
  return bounds
}
export function center(s: Session) {
  if (s.v.panel && s.w) return playfield(s)
  if (observedSheet) {
    sheetResize.disconnect()
    observedSheet = null
  }
  return { x: W / 2, y: H / 2 }
}
export function revealSelection(s: Session) {
  const { v, w } = s
  const e = w?.entities[v.selected]
  if (!w || !e || e.dead || !viewed(w, e)) return
  const { top, bottom, x, y } = playfield(s, true)
  const { camera } = v
  const margin = Math.max(12, e.r * camera.z + 10)
  // Pan only enough to put a hidden subject back in view.
  const dx = (e.x - camera.x) * camera.z, dy = (e.y - camera.y) * camera.z
  const over = (d: number, half: number) =>
    Math.sign(d) * Math.max(0, Math.abs(d) - Math.max(0, half - margin))
  const px = over(dx, x), py = over(dy, (bottom - top) / 2)
  if (!px && !py) return
  v.previousCamera = { ...camera }
  camera.x += px / camera.z
  camera.y += py / camera.z
}
export function screen(s: Session, p: Point) {
  const a = s.v.camera,
    b = center(s)
  return { x: b.x + (p.x - a.x) * a.z, y: b.y + (p.y - a.y) * a.z }
}
export function worldPos(s: Session, p: Point) {
  const a = s.v.camera,
    b = center(s)
  return { x: a.x + (p.x - b.x) / a.z, y: a.y + (p.y - b.y) / a.z }
}
export function viewed(w: World, e: Entity) {
  const f = w.factions.p
  return e.owner === 'p' || (e.kind === 'resource' ? e.seen?.p !== undefined : visible(w, f, e))
}
const hitRadius = (e: Entity, zoom: number, pad: number) => Math.max(e.r * zoom + 5, pad)
export function picks(s: Session, p: Point, r = 22) {
  const w = s.w!,
    z = s.v.camera.z
  return live(w)
    .filter((e) => dist(e, p) * z < hitRadius(e, z, r) && viewed(w, e))
    .sort((a, b) => dist(p, a) - dist(p, b))
}
function label(x: number, y: number, text: string, col = ivory, size = 11) {
  c.font = size + 'px "IBM Plex Mono", monospace'
  c.textAlign = 'center'
  c.fillStyle = col
  c.fillText(text, x, y)
}
function outline(x: number, y: number, r: number, col: string) {
  for (let i = 0; i < 4; i++) {
    const a = (i * ta) / 4
    arc(x, y, r, col, 1.4, a - 0.32, a + 0.32)
  }
}
const mineralColor: Record<string, string> = {
  O: '#929bac', C: '#ff9e59', I: '#9fd9fb', F: '#efb477', X: '#cdb5fa', R: '#ff6465', Z: '#5de4f5',
}
function deposit(e: Entity, x: number, y: number, r: number, t: number, w: World) {
  if (r < 5) {
    fill(x, y, 3, mineralColor[e.type])
    return
  }
  const seed = Math.floor(e.angle * 3143),
    rand = random(seed)
  if (e.type === 'C') {
    glow(x, y, r * 1.8, '#ff9046', 0.26)
    rock(x, y, r, seed)
    c.save()
    c.translate(x, y)
    c.rotate(e.angle)
    for (let i = -1; i <= 1; i++) {
      const d = i * r * 0.34, l = r * (0.76 - Math.abs(i) * 0.2)
      poly([-l, d, -0.15*r, d-0.15*r, l, d-0.2*r, 0.2*r, d, -l, d+0.11*r], '#c86732', '#ffb06b')
    }
    c.restore()
  } else if (e.type === 'O' || e.type === 'I') {
    const ice = e.type === 'I'
    glow(x, y, r * 1.62, ice ? '#a2ddff' : '#b3c3da', 0.13)
    for (let i = 0; i < 20; i++) {
      const a = rand() * ta,
        d = (0.72 + rand() * 0.97) * r
      rock(x + cos(a) * d, y + sin(a) * d, r * (0.033 + rand() ** 4 * 0.19), i + seed, ice)
    }
    rock(x, y, r, seed, ice)
    if (ice) star(x + r * 0.45, y - r * 0.55, (0.2 + 0.12 * sin(t * 2)) * r, '#f2fdff')
  } else if (e.type === 'R' || e.type === 'Z') {
    // A six-pointed bloom and a fan are distinguishable even without hue.
    const ember = e.type === 'R', light = ember ? '#ffb285' : '#b5faff'
    glow(x, y, r * 1.8, mineralColor[e.type], 0.42)
    for (let i = 0; i < (ember ? 6 : 5); i++) {
      c.save()
      c.translate(x, y + (ember ? 0 : 0.54 * r))
      c.rotate(ember ? i * ta / 6 : (i - 2) * 0.47)
      const h = r * (ember ? 1.1 : 1.64 - 0.2 * Math.abs(i - 2))
      poly([0, 0, -0.24*r, -h*0.55, 0, -h, 0.24*r, -h*0.55], ember ? '#ae2b44' : '#155a94', light)
      poly([0, 0, 0, -h, 0.24*r, -h*0.55], mineralColor[e.type])
      c.restore()
    }
    star(x, y + (ember ? 0 : 0.48 * r), r * (0.28 + 0.05 * sin(t * 2)), light)
  } else if (e.type === 'X') {
    glow(x, y, r * 1.6, '#9477ff', 0.42)
    for (let i = 0; i < 8; i++) {
      c.save()
      c.translate(x, y)
      c.rotate(rand() * ta)
      const h = (rand() * 0.6 + 0.65) * r
      poly([-r * 0.17, 0, -r * 0.2, -h * 0.72, 0, -h, r * 0.2, -h * 0.73, r * 0.14, 0], '#62599d', '#b9adff')
      poly([0, -h, r * 0.2, -h * 0.73, r * 0.14, 0, 0, 0], '#37386c')
      c.restore()
    }
  } else {
    glow(x, y, r * 2, danger, 0.5)
    for (let i = 0; i < 6; i++) arc(x, y, r * (0.92 - i * 0.1), i % 2 ? gold : danger, 1.6, i + t, i + t + 2)
    if (flare(w)) arc(x, y, r * 2.5, danger, 2, t, t + 5.7)
  }
}
const glyphs: Record<string, string> = {
  depot: '▤',
  habitat: '⌂',
  solar: '☼',
  foundry: '♨',
  mill: '∿',
  forge: '✦',
  relay: '⌁',
  hall: '∴',
  condenser: '❄',
  training: '⚑',
  watch: '◉',
  defense: '◎',
  workshop: '✧',
  fabricator: '▦',
  dock: '⇄',
  court: '✣',
  garden: '+',
  tower: '⌖',
  hub: '◇',
  collector: '≋',
  plant: 'ϟ',
  accumulator: '▥',
  observatory: '✺',
  assembly: '◈',
}
function structure(x: number, y: number, r: number, type: string, col: string, built = true) {
  c.save()
  if (!built) c.setLineDash([4, 4])
  const n = ['solar', 'depot', 'workshop', 'dock', 'habitat'].includes(type) ? 4 : 6
  const a = n === 4 ? Math.PI / 4 : 0,
    q = r * (n === 4 ? 1.18 : 1)
  poly(
    Array.from({ length: n }, (_, i) => [
      x + cos((i * ta) / n + a) * q,
      y + sin((i * ta) / n + a) * q,
    ]).flat(),
    '#0b111ccc',
    col,
    1.25,
  )
  c.setLineDash([])
  if (r > 9) {
    c.font = Math.max(12, r * 1.08) + 'px sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = col
    c.fillText(glyphs[type] ?? '+', x, y)
    for (const k of [-1, 1]) fill(x + k * r * 0.93, y, 2, ivory)
  }
  c.restore()
}
function dashed(p: Point, q: Point, col: string, width = 1) {
  c.setLineDash([3, 6])
  line(p.x, p.y, q.x, q.y, col, width)
  c.setLineDash([])
}
// A foundation is a faint scaffold. The connection fills in the structural
// members and dedication lights the central element of each work.
function landmark(x: number, y: number, z: number, i: number, stage: number, col: string) {
  const scale = Math.max(0.37, z),
    pen = Math.max(1.05 / scale, 0.65)
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  if (stage === 3) glow(0, 0, 28, gold, 0.23)
  const ink = stage === 3 ? gold : stage === 2 ? ivory : '#8498ae'
  if (stage === 0) c.setLineDash([4, 4])
  if (i === 0) {
    // Meridian Array · an armillary sphere
    fill(0, 0, 17, '#101620')
    arc(0, 0, 17, ink, pen)
    c.rotate(-0.43)
    line(0, -21, 0, 21, ink, pen)
    if (stage > 0) {
      c.beginPath()
      c.ellipse(0, 0, 7, 17, 0, 0, ta)
      c.stroke()
      if (stage > 1) {
        c.beginPath()
        c.ellipse(0, 0, 20, 5, 0, 0, ta)
        c.stroke()
        fill(-20, 0, 2, col)
        fill(20, 0, 2, col)
      }
    }
  } else if (i === 1) {
    // Pilgrim Way · a path through two facing gates
    c.rotate(-0.36)
    for (const sign of [1, -1]) {
      c.save()
      c.scale(sign, 1)
      poly([8, -14, 18, -8, 18, 8, 8, 14, 8, 8, 13, 5, 13, -5, 8, -8], '#101620', ink, pen)
      if (stage > 0) for (const dy of [-8, 8]) line(8, dy, 0, dy, ink, pen)
      if (stage > 1) {
        line(3, -4, 7, 0, col, pen)
        line(7, 0, 3, 4, col, pen)
      }
      c.restore()
    }
  } else {
    // Archive of Colors · three suspended folios
    for (let j = Math.min(2, stage); j >= 0; j--) {
      const y = j * 8 - 8
      poly([0, y - 10, 16, y, 0, y + 10, -16, y], '#101620', ink, pen)
      if (j > 0) line(0, y + 5, 8, y, col, pen)
    }
  }
  if (stage === 3) star(0, i === 2 ? -8 : 0, i === 1 ? 4 : 6, ivory)
  c.restore()
}
function renderMap(s: Session, t: number, alpha: number) {
  const w = s.w!,
    f = w.factions.p,
    v = s.v,
    sel = w.entities[v.selected],
    cam = v.camera,
    z = cam.z,
    aim = s.aim
  const regional = (v.regional = z < (v.regional ? 0.64 : 0.54)),
    all = live(w),
    seen = all.filter(
      (e) => Math.abs(e.x - cam.x) * z < W + 100 && Math.abs(e.y - cam.y) * z < H + 100 && viewed(w, e),
    )
  const origin = center(s)
  const at = (p: Point) => ({ x: origin.x + (p.x - cam.x) * z, y: origin.y + (p.y - cam.y) * z })
  // A worker can leave the pointer even when the mouse is stationary.
  if (v.hover) {
    const target = w.entities[v.hover]
    if (!target || target.dead || !viewed(w, target) ||
        (v.hoverPoint && dist(at(target), v.hoverPoint) >= hitRadius(target, z, 12))) {
      delete v.hover
      delete v.hoverPoint
    }
  }
  sky({ x: cam.x * z, y: cam.y * z }, t)
  if (regional || v.panel === 'frontier') {
    for (const key of Object.keys(w.chunks ?? {})) {
      const [cx, cy] = key.split(',').map(Number)
      const pt = { x: cx * 1024, y: cy * 1024 }
      if (
        !known(w, f, pt) ||
        Math.abs(pt.x - cam.x) * z > W + 512 * z ||
        Math.abs(pt.y - cam.y) * z > H + 512 * z
      )
        continue
      const { x, y } = at(pt),
        size = 1024 * z
      c.strokeStyle = '#34405088'
      c.strokeRect(x - size / 2, y - size / 2, size, size)
      const zone = biome(w, pt)
      const risk = (zone === 'Solar Reach' && w.tick % 6000 >= 4200) || (zone === 'Rift Garden' && flare(w))
      if (risk || zone === 'Pale Drift') {
        const height = zone === 'Pale Drift' ? 260 * z : size
        c.fillStyle = risk ? '#fba9720f' : '#9ed6ff0f'
        c.fillRect(x - size / 2, y - height / 2, size, height)
        c.setLineDash([4, 6])
        c.strokeStyle = risk ? '#ff9d8c' : '#96dfff66'
        c.strokeRect(x - size / 2, y - height / 2, size, height)
        c.setLineDash([])
      }
      label(x, y - size / 2 + 19, zone.toUpperCase(), risk ? danger : '#8498ae')
    }
    for (const a of Object.values<any>(f.sightings ?? {}))
      if (!visible(w, f, a)) {
        const { x, y } = at(a)
        arc(x, y, 6, '#b89e95')
        label(x, y + 20, Math.floor((w.tick - a.tick) / 20) + 's ago', '#b89e95')
      }
  }
  const home = at(w.entities[f.temple])
  const ageProgress = (w.tick - v.ageAt) / 42
  if (ageProgress >= 0 && ageProgress < 1 && !s.pref.motion) {
    c.save()
    c.globalAlpha = 1 - ageProgress
    for (const offset of [0, 10])
      arc(home.x, home.y, (36 + offset + 96 * ageProgress) * z, gold, 2)
    glow(home.x, home.y, 94 * z, gold, .33)
    c.restore()
  }
  if (!regional && v.hints && !f.firstDot) {
    for (const r of [82, 206]) {
      c.setLineDash([2, 8])
      arc(home.x, home.y, r * z, '#7690aa39')
      c.setLineDash([])
    }
  }
  for (const r of w.routes || [])
    if (r.f === 'p' && (regional || v.panel === 'routes' || r.crew.includes(v.selected))) {
      const a = w.entities[r.a],
        b = w.entities[r.b]
      if (!a || !b) continue
      const col = r.paused ? danger : gold + 'b0'
      if (r.waypoint) dashed(at(a), at(r.waypoint), col)
      dashed(at(r.waypoint ?? a), at(b), col, 1.6)
    }
  for (const a of f.fields ?? []) {
    const p = at(a)
    arc(p.x, p.y, z * a.r, f.color)
    glow(p.x, p.y, z * a.r, f.color, 0.11)
  }
  for (const a of w.landmarks ?? [])
    if (a.owner === 'p' || visible(w, f, a)) {
      const { x, y } = at(a)
      landmark(x, y, z, a.i, a.stage, w.factions[a.owner].color)
    }
  for (const e of seen) {
    if (e.owner !== 'p') continue
    const from = at(e),
      task = e.task,
      id = task?.phase === 'pick' || task?.phase === 'mine' ? task.src : task?.dest
    const waypoint = e.dest ?? (e.manual?.kind === 'move' ? e.manual : undefined)
    const end = waypoint ?? w.entities[id]
    if (end && (e === sel || end === sel || (task?.src === sel?.id && sel)))
      dashed(from, at(end), f.color + '79')
    if (waypoint && (!e.manual || sel === e)) {
      const p = at(waypoint)
      outline(p.x, p.y, 7, f.color)
    }
    if (e.kind === 'building' && e.built) {
      const r =
        e.type === 'solar'
          ? 190
          : e.type === 'relay'
            ? 220
            : ['hub', 'temple'].includes(e.type)
              ? 360
              : e.type === 'defense'
                ? 100
                : 0
      if (r && (e === sel || aim?.action === 'place' || (regional && e.type === 'defense'))) {
        c.setLineDash([4, 6])
        arc(from.x, from.y, r * z, e.type === 'solar' ? gold + '99' : f.color + '64')
        c.setLineDash([])
      }
    }
  }
  // Leave the opening clean until a hostile comes into view.
  if (sel?.id === f.god && !regional && !aim && !v.panel && f.state === 'Alive' &&
    seen.some(e => e.owner && e.owner !== f.id && dist(e, sel) <= farRange * 2)) {
    const p = at(sel)
    c.setLineDash([3, 5])
    arc(p.x, p.y, closeRange * z, '#ff996891', 1.5)
    arc(p.x, p.y, farRange * z, '#8adeff96')
    c.setLineDash([])
    const target = w.entities[sel.focus]
    if (target && !target.dead && seen.includes(target)) {
      const b = at(target), info = spellStats(f, dist(target, sel))
      const amount = target.kind === 'building' ? Math.min(12, info.damage) : info.damage
      const tint = info.spell === 'ember' ? '#ffae75' : '#9ae7ff'
      outline(b.x, b.y, target.r * z + 9, tint)
      label(b.x, b.y - target.r * z - 16,
        amount ? info.spell.toUpperCase() + ' · ' + amount + ' DMG' : 'OUT OF RANGE', tint)
    }
  }
  const layers: Record<string, number> = { resource: 0, building: 1, dot: 3, god: 4 }
  seen.sort((a, b) => (layers[a.kind] ?? 2) - (layers[b.kind] ?? 2))
  for (const e of seen) {
    const { x, y } = at(
      e.prevTick === w.tick
        ? { x: e.x + (e.px - e.x) * (1 - alpha), y: e.y + (e.py - e.y) * (1 - alpha) }
        : e,
    )
    if (x < -100 || x > W + 100 || y < -100 || y > H + 100) continue
    const r = Math.max(e.kind === 'dot' ? 1.65 : 3, e.r * z),
      team = w.factions[e.owner],
      col = team?.color ?? gold
    const active = e === sel,
      enemy = e.owner && e.owner !== 'p'
    if (
      !s.pref.motion &&
      e.prevTick === w.tick &&
      e.kind === 'dot' &&
      dist(e, { x: e.px, y: e.py }) > 1 &&
      !regional
    )
      line(x, y, x - cos(e.angle) * 11 * z, y - sin(e.angle) * 11 * z, col + '58', 1.4)
    if (e.kind === 'resource') {
      deposit(e, x, y, r, t, w)
      if (
        e.type === 'O' &&
        dist(e, w.entities[f.temple]) < 135 &&
        v.hints &&
        !f.firstDot &&
        !w.entities[f.god].task
      ) {
        outline(x, y, r + 10 + sin(t * 2) * 3, gold)
        label(x, y + r + 30, 'ORE', gold, 12)
      }
    } else if (e.kind === 'god') {
      ship(x, y, e.angle, Math.max(0.72, z), col, e.dest || e.task ? 20 : 0, s.pref.outline || !!enemy)
      if (e.task?.phase === 'mine') {
        const a = w.entities[e.task.src]
        if (a && dist(e, a) < a.r + 24) {
          const b = at(a)
          for (let i = 0; i < 6; i++) {
            const u = (t * 0.9 + i / 6) % 1
            fill(x * u + b.x * (1 - u), y * u + b.y * (1 - u) + sin(i) * 4, 1.7, ivory)
          }
        }
      }
      if (e.fab) arc(x, y, 17 * z, gold, 2, -ta / 4, ta * (e.fab.progress / e.fab.duration - 0.25))
    } else if (e.kind === 'dot') {
      const army = e.role === 'soldier',
        q = army ? r * 1.36 : r
      if (e.survivor || s.pref.outline || army || enemy) arc(x, y, q + 2, enemy ? danger : ivory, 0.85)
      if (army && e.rank) {
        const n = [0, 3, 4, 6][e.rank]
        c.save()
        c.translate(x, y)
        c.rotate(e.angle)
        poly(
          Array.from({ length: n }, (_, i) => [
            q * cos((i * ta) / n),
            q * sin((i * ta) / n) * (n === 4 ? 0.66 : 1),
          ]).flat(),
          col,
        )
        c.restore()
      } else fill(x, y, q, col)
      if (e.inv.length) line(x - q / 2, y - q - 3, x + q / 2, y - q - 3, ivory, 2)
      if (e.commander && (active || v.panel === 'army')) outline(x, y, q + 6, col)
      if (e.role === 'offering') arc(x, y, q + 5, gold)
      if (e.star && s.pref.insignia && !regional) star(x + q + 4, y - q - 5, 4, gold)
    } else if (e.kind === 'building') {
      if (e.type === 'temple') {
        const fallen = team.state === 'Fallen'
        temple(x, y, r, col, t, team.age, fallen, fallen ? team.ritual.offered / team.ritual.q : 0)
      } else {
        structure(x, y, r, e.type, e.built ? col : '#8594aa', e.built)
        if (!e.built || e.cycle) {
          const k = e.cycle ? e.cycle.progress / e.cycle.duration : e.work / (20 * buildings[e.type].time)
          if (k) arc(x, y, r + 4, gold, 2, -ta / 4, ta * (k - 0.25))
        }
        if (e.built && !e.powered && buildings[e.type]?.power > 0) label(x, y - r - 5, 'ϟ', danger, 15)
      }
      if (regional && ['hub', 'temple'].includes(e.type)) label(x, y + r + 18, e.name, col)
      const dt = w.tick - e.arrival
      if (dt >= 0 && dt < 29 && !s.pref.motion) {
        arc(x, y, r + dt, col + '78')
        if (e.owner === 'p' && e.arrivalQty)
          label(
            x,
            y - r - 8 - dt,
            '+' + e.arrivalQty + ' ' + (goods[e.arrivalGood as keyof typeof goods] || '').toLowerCase(),
            col,
            14,
          )
      }
    } else {
      outline(x, y, r + 2, gold)
      star(x, y, r, gold)
    }
    if (enemy && s.pref.insignia) line(x - 4, y + r + 5, x + 4, y + r + 5, danger, 2)
    if (active || v.pin === e.id || f.mark === e.id) outline(x, y, r + 7, active ? ivory : gold)
    if (v.hover === e.id && !aim) outline(x, y, r + 11, f.color)
    if (e.hp < e.maxHp && e.kind !== 'resource') {
      line(x - 10, y + r + 10, x + 10, y + r + 10, '#344050', 2)
      line(x - 10, y + r + 10, x - 10 + (20 * e.hp) / e.maxHp, y + r + 10, danger, 2)
    }
    if (e.shot?.until > w.tick) {
      const b = at(e.shot)
      if (!e.shot.spell) line(x, y, b.x, b.y, col, 1.5)
      else {
        const ember = e.shot.spell === 'ember'
        const tint = ember ? '#ff9859' : '#89dfff'
        const phase = s.pref.motion ? 1 : Math.min(1, (5 - e.shot.until + w.tick + alpha) / 4)
        const dx = b.x - x, dy = b.y - y
        const tip = ember ? b : { x: x + dx * phase, y: y + dy * phase }
        c.save()
        c.globalAlpha = ember ? 1 : Math.max(.4, 1 - Math.hypot(dx,dy) / (z * farRange) * .6)
        line(x, y, tip.x, tip.y, tint + '55', ember ? 8 : 5)
        line(x, y, tip.x, tip.y, tint, ember ? 3 : 1.5)
        glow(tip.x, tip.y, (ember ? 29 : 14) * z, tint, .65)
        fill(tip.x, tip.y, 3, ivory)
        if (ember) arc(b.x, b.y, (3 + phase * 15) * z, tint, 2)
        for (const point of e.shot.chains ?? []) {
          const chain = at(point)
          line(b.x, b.y, chain.x, chain.y, tint, 1.5)
          arc(chain.x, chain.y, 7 * z, tint)
        }
        c.restore()
      }
    }
  }
  if (aim) {
    const { x, y } = at(aim.pos)
    if (aim.action === 'place' || aim.action === 'plan') {
      const plan =
        aim.action === 'plan'
          ? previewPlan(w, f, aim.params.index, aim.pos)
          : [{ type: aim.params.type, ...aim.pos, error: placement(w, f, aim.params.type, aim.pos).reason }]
      for (const p of plan) {
        const a = at(p),
          d = buildings[p.type]
        structure(a.x, a.y, d.r * z, p.type, p.error ? danger : f.color, false)
        if (['solar', 'relay', 'defense'].includes(p.type))
          arc(a.x, a.y, (p.type === 'solar' ? 190 : p.type === 'relay' ? 220 : 100) * z, gold + '77')
      }
    } else {
      outline(x, y, 14, gold)
      if (aim.action === 'cast') arc(x, y, powerInfo(w, f, aim.params.target).radius * z, gold)
    }
    if (aim.finger) line(x, y, aim.finger.x, aim.finger.y, ivory)
  }
  if (sel?.kind === 'god' && !sel.dead && sel.owner === 'p' && !v.panel && !aim) {
    const b = at(sel),
      dx = b.x - W / 2,
      dy = b.y - H / 2,
      k = Math.min((W * 0.5 - 44) / Math.abs(dx), (H * 0.5 - 114) / Math.abs(dy))
    if (k > 0 && k < 1 && (Math.abs(dx) > W / 2 || Math.abs(dy) > H / 2)) {
      const x = W / 2 + dx * k,
        y = H / 2 + dy * k
      arc(x, y, 7, f.color, 1.5)
      label(x, y + 23, 'GOD', f.color)
    }
  }
}
export function draw(s: Session, ms: number, p: Point, alpha: number) {
  if (!s.w)
    opening(
      s.pref.motion ? 0 : ms / 1000,
      s.pref.motion ? { x: 0, y: 0 } : p,
      s.o.color,
      s.pref.outline,
      s.v.panel === 'new',
    )
  else renderMap(s, s.pref.motion ? 0 : s.w.tick / 20, alpha)
}
