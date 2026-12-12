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
  iceCube,
  blackDiamond,
  ruin,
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
import { Entity, Good, Point, World, dist, live } from './model'
import type { Session } from './display'
import { buildings, divineWork, colors, serviceRadius, upgradeTime } from './data'
import { placement } from './economy'
const danger = '#ff806b'
// Measure on sheet changes, not for each projected object. The panel can
// expand and the HUD wraps at large text sizes.
let observedSheet: HTMLElement | null = null
let bounds: (Point & { top: number; bottom: number }) | undefined
const sheetResize = new ResizeObserver(() => {
  bounds = undefined
})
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
  const { top, bottom, x } = playfield(s, true)
  const { camera } = v
  const margin = Math.max(12, e.r * camera.z + 10)
  // Pan only enough to put a hidden subject back in view.
  const dx = (e.x - camera.x) * camera.z,
    dy = (e.y - camera.y) * camera.z
  const over = (d: number, half: number) =>
    Math.sign(d) * Math.max(0, Math.abs(d) - Math.max(0, half - margin))
  const px = over(dx, x),
    py = over(dy, (bottom - top) / 2)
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
  return e.owner === w.factions.p.id || e.seen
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
function ore(e: Entity, x: number, y: number, r: number) {
  const seed = Math.floor(e.angle * 3143)
  const rand = random(seed)
  const copper = e.type === 'C'
  if (r > 9) {
    for (let i = 0; i < 18; i++) {
      const a = rand() * ta,
        d = (0.8 + rand() * 0.8) * r
      rock(x + cos(a) * d, y + sin(a) * d, r * (0.032 + rand() ** 4 * 0.19), i + seed, copper)
    }
  }
  rock(x, y, r, seed, copper)
  if (copper) {
    c.save()
    c.translate(x, y)
    c.rotate(e.angle)
    for (let i = -1; i <= 1; i++) {
      const d = i * r * 0.34,
        l = r * (0.76 - Math.abs(i) * 0.2)
      poly(
        [-l, d, -0.15 * r, d - 0.15 * r, l, d - 0.2 * r, 0.2 * r, d, -l, d + 0.11 * r],
        '#c86732',
        '#ffb06b',
      )
    }
    c.restore()
  }
}

// Distinct crystal silhouettes keep all three colors legible without relying on hue.
function shards(type: 'R' | 'X' | 'Z', x: number, y: number, r: number, t: number) {
  const [dark, light] = {
    R: ['#a93e14', '#ffe1aa'],
    X: ['#533490', '#e8ccff'],
    Z: ['#3d7e1e', '#e2ffb8'],
  }[type]
  const bloom = type === 'R'
  const count = bloom ? 6 : type === 'X' ? 3 : 5
  const root = y + (bloom ? 0 : 0.65 * r)
  for (let i = 0; i < count; i++) {
    const side = i - Math.floor(count / 2)
    const h = r * (bloom ? 1.08 : 1.65 - 0.21 * Math.abs(side))
    const width = r * (type === 'X' ? 0.35 : 0.23)
    c.save()
    c.translate(x, root)
    c.rotate(bloom ? (i * ta) / 6 : side * (type === 'X' ? 0.67 : 0.49))
    poly([0, 0, -width, -h * 0.63, 0, -h, width, -h * 0.63], dark, light, Math.min(1.2, r * 0.052))
    poly([0, 0, 0, -h, width, -h * 0.63], colors[type])
    poly([-width, -h * 0.63, 0, -h, width, -h * 0.63], light + '93')
    c.restore()
  }
  star(x, root, r * (0.26 + 0.05 * sin(t * 2)), light)
}

function deposit(e: Entity, x: number, y: number, r: number, t: number) {
  const type = e.type as Good
  const color = colors[type]
  if (type === 'N') blackDiamond(x, y, Math.max(5, r), t)
  else if (r < 5) fill(x, y, 3, color)
  else {
    glow(x, y, r * 1.9, color, type === 'O' ? 0.18 : 0.32)
    if (type === 'O' || type === 'C') ore(e, x, y, r)
    else if (type === 'I') {
      iceCube(x, y, 0.92 * r)
      if (r > 8) {
        iceCube(x + r * 0.72, y + r * 0.48, 0.42 * r)
        iceCube(x - r * 0.91, y - r * 0.6, 0.23 * r)
        star(x + r * 0.78, y - r * 0.46, (0.22 + 0.09 * sin(t * 2)) * r, '#f2fdff')
      }
    } else shards(type, x, y, r, t)
  }
  if (e.surveyed) {
    // A small solid tick remains on the deposit once the god leaves.
    const a = x + r * 0.91,
      b = y - r * 0.91
    fill(a, b, 6.5, '#0c131d')
    arc(a, b, 6.5, color)
    line(a - 3.2, b, a - 0.7, b + 2.5, color, 1.5)
    line(a - 0.7, b + 2.5, a + 3.2, b - 2.5, color, 1.5)
  }
}

function polygon(x: number, y: number, r: number, n: number, angle = 0) {
  return Array.from({ length: n }, (_, i) => [
    x + cos((i * ta) / n + angle) * r,
    y + sin((i * ta) / n + angle) * r,
  ]).flat()
}

function structure(
  x: number,
  y: number,
  r: number,
  type: string,
  col: string,
  built = true,
  upgraded = false,
) {
  const hall = type === 'hall',
    house = type === 'house'
  const ink = '#0e1420'
  const shape = polygon(x, y, house ? r * 1.18 : r, hall ? 6 : 4, hall ? 0 : ta / 8)
  c.save()
  if (built) glow(x, y, r * 1.6, col, 0.15)
  else c.setLineDash([4, 3])
  poly(shape, ink, col, 1.35)
  c.setLineDash([])
  if (r >= 9) {
    c.translate(x, y)
    c.scale(r, r)
    const pen = Math.max(0.045, 1.1 / r)
    if (hall) {
      poly(polygon(0, 0, 0.83, 6), '', col + '70', pen * 0.65)
      for (let i = 0; i < 3; i++) {
        c.rotate(ta / 6)
        c.beginPath()
        c.ellipse(0, 0, 0.6, 0.22, 0, 0, ta)
        c.strokeStyle = col
        c.lineWidth = pen
        c.stroke()
      }
      fill(0, 0, 0.09, gold)
    } else if (house) {
      poly([-0.56, 0.03, 0, -0.51, 0.56, 0.03], '', col, pen)
      poly([-0.39, 0, -0.39, 0.46, 0.39, 0.46, 0.39, 0], '', col, pen)
      c.fillStyle = upgraded ? gold : col
      c.fillRect(-0.1, 0.11, 0.2, 0.34)
      if (upgraded) {
        c.strokeStyle = gold
        c.lineWidth = pen
        c.strokeRect(-0.99, -0.99, 1.98, 1.98)
      }
    } else {
      poly([-0.42, -0.39, 0.42, -0.39, 0.42, 0.08, 0, 0.51, -0.42, 0.08], col + '34', col, pen)
      line(-0.28, -0.02, 0, -0.18, col, pen)
      line(0, -0.18, 0.28, -0.02, col, pen)
      for (const i of [-1, 1]) for (const j of [-1, 1]) fill(i * 0.69, j * 0.69, 0.1, col)
    }
  }
  c.restore()
}

function dot(e: Entity, x: number, y: number, r: number, col: string, contrast: boolean) {
  const edge = contrast ? ivory : '#080e16'
  if (e.seated) glow(x, y, 3 * r, col, 0.2)
  switch (e.dotType) {
    case 'faith':
      poly(polygon(x, y, r * 1.5, 3, -ta / 4), col, edge, 1.2)
      break
    case 'scientist':
      poly(polygon(x, y, r * 1.28, 6), col, edge, 1.2)
      break
    case 'military':
      poly(polygon(x, y, r * 1.4, 4, ta / 8), col, edge, 1.2)
      break
    default:
      fill(x, y, r, col)
      arc(x, y, r, edge, 1.1)
  }
  if (e.dotType === 'faith' && e.level > 1)
    for (let i = 0; i < e.level - 1; i++) fill(x + (i - (e.level - 2) / 2) * 3.5, y + r + 3, 1.2, gold)
  const cargo = (Object.keys(e.inv) as Good[]).find((g) => e.inv[g])
  if (cargo) line(x - r / 2, y - r - 3, x + r / 2, y - r - 3, colors[cargo], 2.5)
}

function dashed(p: Point, q: Point, col: string) {
  c.setLineDash([3, 6])
  line(p.x, p.y, q.x, q.y, col)
  c.setLineDash([])
}

const frames = new WeakMap<Entity, { tick: number; previous: Point; current: Point }>()
function interpolate(e: Entity, tick: number, alpha: number) {
  if (e.kind !== 'dot' && e.kind !== 'god') return e
  let frame = frames.get(e)
  if (!frame || frame.tick !== tick) {
    const current = { x: e.x, y: e.y }
    const previous = frame && tick === frame.tick + 1 ? frame.current : current
    frames.set(e, (frame = { tick, previous, current }))
  }
  const { previous } = frame
  return { x: e.x + (previous.x - e.x) * (1 - alpha), y: e.y + (previous.y - e.y) * (1 - alpha) }
}

function preview(s: Session, e: Entity, p: Point) {
  const area = playfield(s)
  const reason =
    e.kind === 'resource'
      ? e.type === 'N'
        ? 'Unminable'
        : e.surveyed
          ? e.stock + ' available'
          : 'Unsurveyed'
      : e.kind === 'landmark'
        ? 'Landmark'
        : e.kind === 'dot'
          ? e.dotType[0].toUpperCase() + e.dotType.slice(1)
          : e.type === 'temple'
            ? 'Main temple'
            : e.status
  c.save()
  c.font = '13px "Inter Variable", sans-serif'
  const width = Math.min(W - 16, Math.max(c.measureText(e.name).width, c.measureText(reason).width) + 28)
  const x = Math.max(8, Math.min(W - 8 - width, p.x - width / 2))
  const gap = Math.max(28, e.r * s.v.camera.z + 17)
  const top = p.y - gap - 54
  const y = Math.max(area.top + 6, Math.min(area.bottom - 60, top < area.top + 6 ? p.y + gap : top))
  c.beginPath()
  c.roundRect(x, y, width, 54, 7)
  c.fillStyle = '#0c131df7'
  c.fill()
  c.lineWidth = 1
  c.strokeStyle = '#526478'
  c.stroke()
  c.textAlign = 'center'
  c.fillStyle = ivory
  c.fillText(e.name, x + width / 2, y + 20, width - 14)
  c.fillStyle = e.kind === 'resource' ? colors[e.type as Good] : gold
  c.fillText(reason, x + width / 2, y + 39, width - 14)
  c.restore()
}

function renderMap(s: Session, t: number, alpha: number) {
  const w = s.w!,
    f = w.factions.p,
    v = s.v,
    aim = s.aim
  const cam = v.camera,
    z = cam.z,
    origin = center(s)
  const at = (p: Point) => ({ x: origin.x + (p.x - cam.x) * z, y: origin.y + (p.y - cam.y) * z })
  const sel = w.entities[v.selected],
    god = w.entities[f.god],
    home = w.entities[f.temple]
  const seen = live(w).filter(
    (e) => Math.abs(e.x - cam.x) * z < W + 180 && Math.abs(e.y - cam.y) * z < H + 180 && viewed(w, e),
  )
  if (v.hover) {
    const target = w.entities[v.hover]
    if (
      !target ||
      !seen.includes(target) ||
      (v.hoverPoint && dist(at(target), v.hoverPoint) >= hitRadius(target, z, 12))
    ) {
      delete v.hover
      delete v.hoverPoint
    }
  }
  sky({ x: cam.x * z, y: cam.y * z }, t)
  const base = at(home)
  const regional = z < 0.4
  const opening = f.lastSpawn === null && v.hints && !aim && !regional
  if (sel === home || aim || opening) {
    c.setLineDash([3, 7])
    if (opening) {
      arc(base.x, base.y, 82 * z, '#849eb33c')
      arc(base.x, base.y, 206 * z, '#849eb33c')
    }
    if (sel === home || aim) arc(base.x, base.y, serviceRadius * z, f.color + '73')
    c.setLineDash([])
  }

  for (const e of seen) {
    if (!e.task && !e.post) continue
    const task = e.task
    const target =
      task?.returning || task?.kind === 'rekindle' ? home : w.entities[task?.target ?? e.post ?? '']
    const point = task?.kind === 'move' ? { x: task.x!, y: task.y! } : undefined
    const end = point ?? target
    if (end && (e === sel || target === sel || e === god) && !e.seated) dashed(at(e), at(end), f.color + '80')
    if (point) {
      const p = at(point)
      outline(p.x, p.y, 7, f.color)
    }
  }

  const layers = { resource: 0, landmark: 1, building: 2, dot: 3, god: 4 }
  seen.sort((a, b) => layers[a.kind] - layers[b.kind])
  for (const e of seen) {
    const { x, y } = at(interpolate(e, w.tick, alpha))
    const r = Math.max(e.kind === 'dot' ? 4.25 : 3, e.r * z)
    if (x < -r * 2 || x > W + r * 2 || y < -r * 2 || y > H + r * 2) continue
    if (regional) {
      // At system scale, simplify each silhouette before neighboring icons collide.
      if (e.kind === 'resource') fill(x, y, Math.max(1.35, z * 9), colors[e.type as Good])
      else if (e.kind === 'landmark') {
        if (e.type === 'ruin') c.setLineDash([3, 3])
        arc(x, y, 5, e.type === 'ruin' ? '#bcab92' : (e.color ?? ivory), 1.5)
        c.setLineDash([])
      } else if (e === home) {
        star(x, y, 7, gold)
        arc(x, y, 8, gold)
      } else if (e === god) ship(x, y, e.angle, 0.43, f.color, 0, s.pref.outline)
      else if (e.kind === 'dot') dot(e, x, y, Math.max(1.3, z * 6), f.color, false)
      else fill(x, y, 2, ivory)
    } else if (e.kind === 'resource') {
      deposit(e, x, y, r, t)
      if (
        opening &&
        e.type === 'O' &&
        dist(e, home) < 135 &&
        !god.task &&
        !god.inv.O &&
        sel !== e &&
        v.hover !== e.id
      ) {
        outline(x, y, r + 10 + sin(t * 2) * 3, gold)
        label(x, y + r + 30, 'IRON ORE', gold, 12)
      }
      if (god.task?.kind === 'survey' && god.task.target === e.id && god.task.progress) {
        const progress = Math.min(1, god.task.progress / divineWork.surveySeconds)
        arc(x, y, r + 6, f.color, 2, -ta / 4, ta * (progress - 0.25))
        arc(x, y, r * (1 - progress) + 0.5, f.color + '88')
      }
    } else if (e.kind === 'landmark') {
      const foreign = e.type === 'foreign'
      const col = e.color ?? ivory
      if (foreign) temple(x, y, r, col, t, col)
      else ruin(x, y, r, e.angle)
      if (z > 0.46 && x > 54 && x < W - 54) label(x, y + r + 21, e.name, foreign ? col : '#bcab92')
    } else if (e.kind === 'building') {
      if (e === home) {
        temple(x, y, Math.max(10, r), f.color, t)
        if (z >= 0.5 && x > 48 && x < W - 48 && (opening || sel === e))
          label(x, y + r + 18 + z * 8, e.name.toUpperCase(), gold, 12)
      } else {
        structure(x, y, Math.max(r, 5), e.type, e.built ? f.color : '#9aaec2', e.built, e.upgraded)
        if ((!e.built || e.upgrading) && e.work) {
          const progress = e.work / (e.upgrading ? upgradeTime : buildings[e.type].time)
          arc(x, y, r + 4, gold, 2, -ta / 4, ta * (progress - 0.25))
        }
      }
    } else {
      const task = e.task
      const prev = frames.get(e)!.previous
      const moving = !s.pref.motion && dist(prev, e) > 0.01
      if (e.kind === 'god') {
        ship(x, y, e.angle, Math.max(0.72, z), f.color, moving ? 20 : 0, s.pref.outline)
      } else {
        if (moving) line(x, y, x - cos(e.angle) * 11 * z, y - sin(e.angle) * 11 * z, f.color + '58', 1.4)
        dot(e, x, y, r, f.color, s.pref.outline)
      }
      if ((task?.kind === 'mine' || task?.kind === 'assist') && !task.returning) {
        const a = w.entities[task.target!]
        if (a && dist(e, a) <= a.r + e.r + 3 && !moving) {
          const b = at(a)
          const color = a.kind === 'resource' ? colors[a.type as Good] : gold
          for (let i = 0; i < 6; i++) {
            const u = (t * 0.9 + i / 6) % 1
            fill(x * u + b.x * (1 - u), y * u + b.y * (1 - u) + sin(i) * 4, 1.65, color)
          }
        }
      }
    }
    if (e === sel || v.pin === e.id) outline(x, y, r + 8, e === sel ? ivory : gold)
    if (v.hover === e.id && !aim) outline(x, y, r + 12, f.color)
  }
  if (aim) {
    const { x, y } = at(aim.pos)
    const type = aim.params.type
    const invalid = placement(w, type, aim.pos)
    structure(x, y, buildings[type].r * z, type, invalid ? danger : f.color, false)
    if (aim.finger) line(x, y, aim.finger.x, aim.finger.y, ivory)
  }
  if (sel === god && !v.panel && !aim) {
    const b = at(god),
      dx = b.x - W / 2,
      dy = b.y - H / 2
    const k = Math.min((W * 0.5 - 44) / Math.abs(dx), (H * 0.5 - 114) / Math.abs(dy))
    if (k > 0 && k < 1 && (Math.abs(dx) > W / 2 || Math.abs(dy) > H / 2)) {
      const x = W / 2 + dx * k,
        y = H / 2 + dy * k
      arc(x, y, 7, f.color, 1.5)
      label(x, y + 23, 'GOD', f.color)
    }
  }
  if (v.hover && !aim) {
    const e = w.entities[v.hover]
    preview(s, e, at(e))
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
