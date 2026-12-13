import { outpostRange } from './frontier'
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
  portal,
  corona,
  sentinel,
  escort,
  faithWing,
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
import { Entity, Good, Raw, Point, World, dist, live } from './model'
import type { Session } from './display'
import { buildings, spawnIron, divineWork, colors, serviceRadius, processors, schools, numerals } from './data'
import { placement, plannedSites, siteTime } from './economy'
import { canCast, canConsecrate, consecrationRadius, spellRadius } from './divine'
import { spellParams } from './divineUI'
import { conversionTicks, restCoverage, restRange, restSlots } from './energy'
import { trainingFraction } from './education'
import { recipe, storageCapacity, total } from './production'
import { researchBars } from './progression'
import { escortPositions, nextWave, ruinRank, ruinStats } from './battle'
import { unitRoster, unitStation } from './units'
import { dotName, fieldCosts, maxHealth, stationOf } from './military'
import { careers } from './careers'
import { fittings } from './fittingRules'
import { orrery, returningStar, supplyLines, tideMark, districtSeal, districtAt, tradeMark, fitMark } from './orreryArt'
const danger = '#ff806b'
// Measure on sheet changes, not for each projected object. The panel can
// expand and the HUD wraps at large text sizes.
let observedSheet: HTMLElement | null = null
let bounds: (Point & { top: number; bottom: number }) | undefined
const sheetResize = new ResizeObserver(() => {
  bounds = undefined
})
export function playfield(s: Session, refresh = false) {
  const sheet = (s.v.panel || s.assignment) && s.w ? document.getElementById('sheet') : null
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
  if ((s.v.panel || s.assignment) && s.w) return playfield(s)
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
  const type = e.type as Raw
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
  e?: Entity,
  t = 0,
) {
  const hall = type === 'hall',
    house = type === 'house',
    school = schools[type],
    material = processors[type],
    warehouse = type === 'storehouse'
  // Expand the silhouette inside the original construction footprint.
  const garrison = type === 'station' ? e?.improvements?.garrison ?? 0 : 0
  r *= 1 + 0.06 * garrison
  const upgraded = e?.upgraded || e?.branch || (e?.improvements && Object.keys(e.improvements).length > 0)
  const ink = '#0e1420'
  const sides = hall || warehouse ? 6 : material ? 8 : school ? 5 : 4
  const angle = hall ? 0 : school || warehouse ? -ta / 4 : ta / (2 * sides)
  const shape = polygon(x, y, house ? r * 1.18 : r, sides, angle)
  c.save()
  if (built) glow(x, y, r * 1.6, col, 0.15)
  else c.setLineDash([4, 3])
  poly(shape, ink, col, 1.35)
  c.setLineDash([])
  if (upgraded && !house) poly(polygon(x, y, r * 1.13, sides, angle), '', gold, 1)
  if (r >= 9) {
    c.translate(x, y)
    c.scale(r, r)
    const pen = Math.max(0.045, 1.1 / r)
    if (material) {
      const pigment = colors[material]
      const cycle = e?.batch || 0
      arc(0, 0, 0.72, pigment + '62', pen)
      if (cycle) {
        arc(0, 0, 0.75, gold, pen * 1.6, -ta / 4, ta * (cycle - 0.25))
        glow(0, 0, 1.1, pigment, 0.6 + 0.22 * sin(4 * t))
      }
      // Float the unrefined crystal inside a rotating three-claw furnace.
      for (let i = 0; i < 3; i++) {
        c.rotate(ta / 3)
        arc(0, 0, 0.53, pigment, pen * 1.45, cycle * ta, cycle * ta + 1.36)
      }
      if (material === 'O') {
        poly([-0.37, 0.16, -0.23, -0.16, 0.23, -0.16, 0.37, 0.16], pigment)
        line(-0.21, -0.11, 0.21, -0.11, ivory, pen)
      } else if (material === 'C') {
        for (const d of [-0.13, 0.13]) {
          poly([-0.32, d + 0.08, -0.21, d - 0.08, 0.21, d - 0.08, 0.32, d + 0.08], pigment)
        }
      } else if (material === 'I') {
        for (let i = 0; i < 3; i++) {
          c.rotate(ta / 6)
          line(-0.34, 0, 0.34, 0, pigment, pen)
        }
      } else if (material === 'R') star(0, 0, 0.46, pigment)
      else if (material === 'Z') {
        for (const d of [-1, 1]) {
          poly([0, 0.3, 0, -0.04, d * 0.34, -0.26, d * 0.3, 0.12], pigment)
        }
      } else poly([0, -0.42, 0.25, 0, 0, 0.42, -0.25, 0], pigment)
      if (e?.order) star(0.69, -0.64, 0.29, gold)
    } else if (warehouse) {
      const pigment = e?.dedicated ? colors[e.dedicated] : col
      poly(
        [0, -0.66, 0.58, -0.33, 0.58, 0.33, 0, 0.66, -0.58, 0.33, -0.58, -0.33],
        pigment + '25',
        pigment,
        pen,
      )
      poly([0, 0, -0.58, -0.33, 0, -0.66, 0.58, -0.33], pigment + '6f', pigment, pen)
      line(0, 0, 0, 0.66, pigment, pen)
      if (e?.dedicated || e?.pending) star(0, -0.29, 0.21, e?.pending ? gold : ivory)
    } else if (school) {
      for (const d of [-1, 1]) {
        poly([0, -0.06, d * 0.5, -0.22, d * 0.5, 0.25, 0, 0.43], col + '2a', col, pen)
        line(0.13 * d, 0.1, 0.36 * d, 0.02, col, pen * 0.7)
      }
      if (school === 'worker') fill(0, -0.41, 0.16, gold)
      else if (school === 'military') poly(polygon(0, -0.41, 0.235, 4, ta / 8), gold)
      else poly(polygon(0, -0.41, 0.215, school === 'faith' ? 3 : 6, -ta / 4), gold)
    } else if (hall && e?.branch) {
      if (e.branch === 'industrial') {
        for (let i = 0; i < 8; i++) {
          c.rotate(ta / 8)
          line(0.46, 0, 0.66, 0, col, pen * 2.2)
        }
        arc(0, 0, 0.46, col, pen * 1.8)
        arc(0, 0, 0.2, gold, pen * 1.3)
      } else {
        poly([-0.5, -0.46, 0, -0.62, 0.5, -0.46, 0.5, 0.08, 0, 0.62, -0.5, 0.08], col + '2a', col, pen)
        star(0, -0.05, 0.39, gold)
      }
    } else if (hall) {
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
      // Each side has two, three or four posts as the garrison grows.
      for (const side of [-1, 1]) {
        for (let i = 0; i < 2 + garrison; i++)
          fill(side * 0.69, (2 * i / (1 + garrison) - 1) * 0.69, 0.1, col)
      }
    }
  }
  c.restore()
  if (type === 'station' && e?.improvements?.outpost) faithWing(x, y, r, colors.Purple, colors.Lime)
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
  tradeMark(e, x, y, r)
  if (e.level > 1 && r >= 4)
    for (let i = 0; i < e.level - 1; i++) fill(x + (i - (e.level - 2) / 2) * 3.5, y + r + 3, 1.2, gold)
  const cargo = (Object.keys(e.inv) as Good[]).find((g) => e.inv[g])
  if (cargo && r >= 4) {
    const top = y - r - 4
    const size = Math.max(2.4, r * 0.49)
    const color = colors[cargo]
    glow(x, top, size * 3.5, color, 0.6)
    poly([x - size, top, x, top - size, x + size, top, x, top + size], color, '#080e16')
    line(x - size * 0.45, top, x, top - size * 0.45, ivory)
  } else if (cargo) fill(x, y - 3, 1.4, colors[cargo])
  if (e.mission) {
    for (const a of [0, Math.PI]) arc(x, y, r + 3, gold, 1.5, a - 0.56, a + 0.56)
  }
}

function dashed(p: Point, q: Point, col: string) {
  c.setLineDash([3, 6])
  line(p.x, p.y, q.x, q.y, col)
  c.setLineDash([])
}

function waveWarning(pos: Point, z: number, seconds: number, motion: boolean) {
  if (seconds > 1 && seconds < 3.65) return
  const { x, y } = pos
  const radius = 71 * z
  if (seconds <= 1) {
    fill(x, y, radius, danger + '18')
    c.setLineDash([5, 5])
    arc(x, y, radius, danger)
    c.setLineDash([])
    if (motion) arc(x, y, radius, danger, 2.5, -ta / 4, (0.75 - seconds) * ta)
    label(x, y - radius - 8, 'WAVE', danger)
  } else {
    arc(x, y, motion ? radius * (4 - seconds) / 0.35 : radius, danger, 3)
  }
}

function combatEffects(w: World, d: Entity, from: Point, target: Point, z: number, motion: boolean) {
  const { x, y } = from
  if ((d.hitAt ?? -20) > w.tick - 6) arc(x, y, 8 * z + 3, danger, 2)
  if ((d.healedAt ?? -20) > w.tick - 12) {
    const top = y - Math.max(16, 8 * z)
    glow(x, top, 14, colors.Lime, 0.7)
    line(x - 4, top, x + 4, top, colors.Lime, 2)
    line(x, top - 4, x, top + 4, colors.Lime, 2)
  }
  const faith = d.dotType === 'faith'
  const time = faith ? d.fieldCastAt : d.strikeAt
  if (time === undefined || w.tick - time >= 9) return
  const u = motion ? (w.tick - time) / 9 : 0.55
  if (faith && d.fieldCast && fieldCosts[d.fieldCast].good === 'Lime') {
    arc(x, y, 8 + u * 12 * z, colors.Lime, 1.5)
    return
  }
  const color = faith ? colors.Purple : gold
  line(x, y, target.x, target.y, color + '86', faith ? 2 : 1)
  star(x + (target.x - x) * u, y + (target.y - y) * u, faith ? 7 : 4, color)
}

const frames = new WeakMap<Entity, { tick: number; previous: Point; current: Point }>()
function interpolate(e: Entity, tick: number, alpha: number) {
  if (e.kind !== 'dot' && e.kind !== 'god') return e
  let frame = frames.get(e)
  if (!frame || frame.tick !== tick) {
    const current = { x: e.x, y: e.y }
    const previous =
      frame && tick === frame.tick + 1 && dist(frame.current, current) < 20 ? frame.current : current
    frames.set(e, (frame = { tick, previous, current }))
  }
  const { previous } = frame
  return { x: e.x + (previous.x - e.x) * (1 - alpha), y: e.y + (previous.y - e.y) * (1 - alpha) }
}

function preview(s: Session, e: Entity, p: Point) {
  const area = playfield(s)
  let reason = e.status
  if (e.kind === 'resource')
    reason = e.type === 'N' ? 'Unminable' : e.surveyed ? e.stock + ' available' : 'Unsurveyed'
  else if (e.kind === 'landmark') {
    reason = e.defeated
      ? 'Scouting beacon'
      : e.type === 'ruin' && s.w!.factions.p.age === 2
        ? ruinStats(s.w!, e).name + ' · ' + Math.ceil(e.hp ?? ruinStats(s.w!, e).hp) + ' health'
        : 'Landmark'
  } else if (e.kind === 'dot') {
    reason = e.dotType[0].toUpperCase() + e.dotType.slice(1) + ' · Level ' + e.level
  } else if (e.built && storageCapacity(e)) {
    reason = total(e.inv) + ' / ' + storageCapacity(e) + ' stored'
    if (e.pending) reason += ' · Relocating stock'
  }
  const site = districtAt(s.w!.factions.p, e)
  if (site) reason = site[0].toUpperCase() + site.slice(1) + ' · ' + total(e.inv) + ' stored'
  if (e.career) reason += ' · ' + careers[e.career].name
  if (e.fit) reason += ' · ' + fittings[e.fit].name
  if (e.mission) reason = e.status
  c.save()
  c.font = '13px "Inter Variable", sans-serif'
  const title = e.kind === 'dot' ? dotName(s.w!, e) : e.name
  const width = Math.min(W - 16, Math.max(c.measureText(title).width, c.measureText(reason).width) + 28)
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
  c.fillText(title, x + width / 2, y + 20, width - 14)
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
  const editor = s.assignment
  const previewDot = editor && editor.step !== 'view' ? w.entities[editor.actor] : undefined
  const sel = w.entities[editor?.actor ?? v.selected],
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
  if (!editor) {
    supplyLines(w, at, t, z, !!v.networkOverlay, sel)
    tideMark(w, z, at, t)
  }
  orrery(f, base, Math.max(8, home.r * z), t, v.castPicks)
  const opening = !editor && f.lastSpawn === null && v.hints && !aim && !regional
  const needsOre =
    opening &&
    !seen.some((e) => e.type === 'ironPlant' && e.built && (e.inv.O ?? 0) / recipe(e).ratio + (e.inv.Fe ?? 0) >= spawnIron)
  const station = editor ? undefined : unitStation(w, sel)
  const squad = station && new Set(unitRoster(w, station))
  if (station?.unitOrder && squad?.size) {
    const order = station.unitOrder
    const leader = squad.values().next().value!
    if (order.kind === 'patrol') dashed(at(station), at(order), gold + '80')
    else if (leader.status !== 'Holding position') dashed(at(leader), at(order), f.color + '80')
    const marker = at(order)
    outline(marker.x, marker.y, 9, gold)
  }
  if (sel?.type === 'station' && sel.improvements?.outpost) {
    const p = at(sel)
    c.setLineDash([3, 7])
    arc(p.x, p.y, serviceRadius * z, colors.Purple + 'aa')
    c.setLineDash([])
  }
  if (sel === home || aim || opening) {
    c.setLineDash([3, 7])
    if (opening) {
      arc(base.x, base.y, 82 * z, '#849eb33c')
      arc(base.x, base.y, 206 * z, '#849eb33c')
    }
    if (sel === home || aim) arc(base.x, base.y, serviceRadius * z, f.color + '73')
    c.setLineDash([])
  }

  if (f.consecration && !regional) {
    const p = at(f.consecration)
    const radius = consecrationRadius * z
    arc(p.x, p.y, radius, gold + '9a', 1.15)
    glow(p.x, p.y, radius, gold, 0.16)
    star(p.x, p.y, 7, gold)
    if (aim?.params.type === 'faithSchool') label(p.x, p.y + radius + 16, 'CONSECRATED', gold)
  }
  for (const [index, route] of (f.gates ?? []).entries()) {
    const color = route.active ? (index ? '#93ceff' : '#b098ff') : '#758394'
    portal(at(route.entrance), at(route.exit), Math.max(5, 11 * z), color, t, route.active)
  }
  for (const e of seen) {
    if (e === previewDot) continue
    if (e.rest !== undefined) {
      if (e.rest < 0 && e === sel) dashed(at(e), at(w.entities[e.home]), f.color + '80')
      continue
    }
    if (e.deployed || (!e.task && !e.post)) continue
    const task = e.task
    const target =
      e.inBattle && f.encounter
        ? w.entities[f.encounter.ruin]
        : e.returningHome || task?.kind === 'rekindle'
          ? home
          : w.entities[task?.source ?? task?.target ?? e.gathering ?? e.post ?? '']
    const point = task?.kind === 'move' ? { x: task.x!, y: task.y! } : e.patrol
    if (e.patrol && target && e === sel) dashed(at(e.patrol), at(target), gold + '80')
    const end = point ?? target
    if (end && (e === sel || target === sel || e === god) && !e.seated) dashed(at(e), at(end), f.color + '80')
    if (point) {
      const p = at(point)
      outline(p.x, p.y, 7, f.color)
    }
  }

  const layers = { resource: 0, landmark: 1, building: 2, dot: 3, god: 4 }
  const studies = regional ? undefined : researchBars(w, seen)
  const battle = f.encounter
  const foe = battle && w.entities[battle.ruin]
  const escortSlot = battle?.escorts?.findIndex((hp) => hp > 0) ?? -1
  const primary = foe && escortSlot >= 0 ? escortPositions(w, foe)[escortSlot] : foe
  seen.sort((a, b) => layers[a.kind] - layers[b.kind])
  for (const e of seen) {
    if (e === previewDot) continue
    const { x, y } = at(interpolate(e, w.tick, alpha))
    const r = Math.max(e.kind === 'dot' ? 4.25 : 3, e.r * z)
    if (x < -r * 2 || x > W + r * 2 || y < -r * 2 || y > H + r * 2) continue
    const district = (e.kind === 'landmark' || e.type === 'N') && districtAt(f, e)
    if (regional) {
      // At system scale, simplify each silhouette before neighboring icons collide.
      if (e.kind === 'resource') fill(x, y, Math.max(1.35, z * 9), colors[e.type as Good])
      else if (e.kind === 'landmark') {
        if (e.defeated) star(x, y, 4.5, f.color)
        else if (e.type === 'ruin') c.setLineDash([3, 3])
        arc(x, y, 5, e.defeated ? f.color : e.type === 'ruin' ? '#bcab92' : (e.color ?? ivory), 1.5)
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
        needsOre &&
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
      else {
        ruin(x, y, r, e.angle)
        if (e.defeated) {
          arc(x, y, r * 0.86, f.color + '70')
          arc(x, y, r * 0.92, f.color, 2, t, t + 0.8)
          glow(x, y, r, f.color, 0.65)
          star(x, y, r * 0.68, ivory)
        } else if (f.age === 2) {
          const engaged = e === foe
          const stats = ruinStats(w, e)
          const wait = engaged && nextWave(w)
          if (typeof wait === 'number') waveWarning({ x, y }, z, wait, !s.pref.motion)
          if (e.hp !== 0) sentinel(x, y, r * (engaged ? 1 : 0.76), t, (e.hp ?? stats.hp) / stats.hp, engaged)
          if (stats.escortHP) {
            escortPositions(w, e).forEach((location, i) => {
              const hp = engaged ? battle?.escorts?.[i] : stats.escortHP
              if (!hp) return
              const p = at(location)
              escort(p.x, p.y, Math.max(4, z * 7), t, hp / stats.escortHP, engaged)
            })
          }
        }
      }
      if (!district && z > 0.46 && x > 54 && x < W - 54 && e !== foe)
        label(
          x,
          y + r + 21,
          e.defeated ? 'Scouting beacon' : foreign || f.age < 2 ? e.name : e.name + ' ' + numerals[ruinRank(w, e) - 1],
          foreign ? col : e.defeated ? f.color : '#bcab92',
        )
    } else if (e.kind === 'building') {
      if (e === home) {
        if (f.age === 2) corona(x, y, Math.max(10, r), f.color, t)
        temple(x, y, Math.max(10, r), f.color, t)
        if (z >= 0.5 && x > 48 && x < W - 48 && (opening || sel === e))
          label(x, y + r + 18 + z * 8, e.name.toUpperCase(), gold, 12)
      } else {
        structure(x, y, Math.max(r, 5), e.type, e.built ? f.color : '#9aaec2', e.built, e, t)
        fitMark(e, x, y, r)
        if ((e.hasteUntil ?? 0) > w.tick) {
          glow(x, y, r * 1.8, colors.Orange, 0.28)
          arc(x, y, r + 5, colors.Orange, 2, 3 * t, 3 * t + 2)
        }
        if ((!e.built || e.upgrading) && e.work) {
          const progress = e.work / siteTime(e)
          arc(x, y, r + 4, gold, 2, -ta / 4, ta * (progress - 0.25))
        }
      }
      const bars = studies?.get(e.id)
      if (bars) {
        const width = Math.min(76, Math.max(24, 1.7 * r))
        const left = x - width / 2
        let top = y - r * (e === home && f.age === 2 ? 1.25 : 1) - 10
        for (const { fraction, stalled } of bars) {
          line(left - 2, top, left + width + 2, top, '#08111e', 7)
          line(left, top, left + width, top, '#405065', 3)
          const color = stalled ? '#a9b5c7' : e === home ? gold : f.color
          line(left, top, left + width * fraction, top, color, 3)
          if (stalled) {
            line(left - 6, top - 3, left - 6, top + 3, ivory, 2)
            line(left - 10, top - 3, left - 10, top + 3, ivory, 2)
          }
          top -= 7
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
        if ((e.fleetUntil ?? 0) > w.tick) glow(x, y, r * 3.5, colors.Lime, 0.55)
        dot(e, x, y, r, f.color, s.pref.outline)
        if (e.mission) returningStar(f, e, x, y, r)
        if (stationOf(w, e)) {
          const k = r + 1.5
          line(x - k, y - k, x, y - k - 3, colors.Purple, 2)
          line(x, y - k - 3, x + k, y - k, colors.Lime, 2)
        }
        if (e.rest && e.rest > 0) {
          if (z >= 0.65 || e === sel) label(x + r + 3, y - r - 2, 'z', '#a8cfff', 12)
        } else if (e.conversion && e.status === 'Training') {
          arc(x, y, r + 3, gold, 1.5, -ta / 4, ta * (0.75 - e.conversion / conversionTicks))
        } else if (e.training && e.post && e.seated && schools[w.entities[e.post].type]) {
          arc(x, y, r + 3, gold, 1.5, -ta / 4, ta * (trainingFraction(e) - 0.25))
        }
        if (e.inBattle && foe && primary) {
          const area = e.fieldCast === 'violetBurst'
          combatEffects(w, e, { x, y }, at(area ? foe : primary), z, !s.pref.motion)
        }
        const hp = maxHealth(e)
        if (e.inBattle || (e.hp !== undefined && e.hp < hp)) {
          const top = y - r - (e.dotType === 'faith' ? 9 : 5)
          const half = Math.max(7, r + 2)
          line(x - half, top, x + half, top, '#642f42', 2)
          line(x - half, top, x - half + (2 * half * (e.hp ?? hp)) / hp, top, colors.Lime, 2)
        }
      }
      if (e.rest === undefined && (task?.kind === 'mine' || task?.kind === 'assist') && !task.returning) {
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
    if (district && e !== foe)
      districtSeal(district, x, y, regional ? 6 : r, t, z > 0.46 && x > 54 && x < W - 54, f.work?.sites[district].cold)
    if (squad?.has(e) && e !== sel) outline(x, y, r + 3, ivory)
    if (e === sel || v.pin === e.id) outline(x, y, r + 8, e === sel ? ivory : gold)
    if (v.hover === e.id && !aim) outline(x, y, r + 12, f.color)
  }
  const planned = plannedSites(v.plans)
  for (const site of planned) {
    const { x, y } = at(site)
    const r = Math.max(site.r * z, 3)
    structure(x, y, r, site.type, gold, false)
    outline(x, y, r + 4, gold)
  }
  if (editor) {
    const { area } = editor
    const { x, y } = at(area.center)
    fill(x, y, area.radius * z, 'rgba(255,255,255,0.30)')
    arc(x, y, area.radius * z, '#ffffffdd', 1.5)
    // Mark the endpoints of existing work even after the player selects
    // another object. Missing targets never receive a replacement marker.
    const endpoints = new Set<string>()
    for (const action of area.actions) {
      if (action.completed || action.missing) continue
      endpoints.add('post' in action ? action.post : action.kind === 'mine' ? action.resource : action.target)
      if ('source' in action) endpoints.add(action.source)
    }
    if (editor.selected) endpoints.add(editor.selected)
    for (const id of endpoints) {
      const target = w.entities[id]
      if (!target) continue
      const p = at(target)
      const r = Math.max(5, target.r * z) + 6
      if (id === editor.selected) arc(p.x, p.y, r + 2, gold, 2.5)
      else outline(p.x, p.y, r, dist(target, area.center) > area.radius ? danger : f.color)
    }
    if (previewDot) {
      const r = Math.max(5, previewDot.r * z)
      dot(previewDot, x, y, r, f.color, s.pref.outline)
      outline(x, y, r + 8, ivory)
    } else {
      outline(x, y, 6, ivory)
    }
  }
  if (aim) {
    const { x, y } = at(aim.pos)
    const type = aim.params.type
    if (type === 'spell' && aim.params.spell) {
      const id = aim.params.spell
      const invalid = canCast(w, id, spellParams(aim))
      const col = invalid ? danger : gold
      const target = aim.target && w.entities[aim.target]
      if (aim.from) portal(at(aim.from), { x, y }, Math.max(5, 11 * z), col, t, true)
      else if (target) {
        const p = at(target)
        outline(p.x, p.y, target.r * z + 8, col)
      } else {
        const radius = Math.max(8, (spellRadius[id] ?? 11) * z)
        arc(x, y, radius, col + 'cc', 1.5)
        fill(x, y, radius, col + '14')
        star(x, y, 10, col)
        if (id === 'revelation' && canConsecrate(w, aim.pos)) {
          arc(x, y, consecrationRadius * z, col, 1)
          label(x, y + consecrationRadius * z + 16, 'FAITH SCHOOL SITE', col)
        }
      }
    } else if (type === 'patrol') {
      const actor = w.entities[aim.params.actor ?? '']
      if (actor) dashed(at(w.entities[actor.post ?? ''] ?? actor), { x, y }, f.color)
      outline(x, y, 12, gold)
    } else if (buildings[type] && !aim.placed) {
      if (type === 'house' || aim.params.fit === 'waystation') {
        const { facilities, loads } = restCoverage(w)
        for (const b of facilities) {
          const p = at(b)
          const used = loads.get(b.id) ?? 0
          const color = used >= restSlots ? danger : f.color
          arc(p.x, p.y, restRange * z, color, 1.5)
          label(p.x, p.y - b.r * z - 10, 'REST ' + used + '/' + restSlots, color)
        }
        if (aim.params.fit === 'waystation') arc(x, y, restRange * z, gold, 1)
      }
      const invalid = placement(w, type, { ...aim.pos, ...aim.params }, planned)
      const beacon = aim.params.beacon && w.entities[aim.params.beacon]
      if (beacon) {
        const position = at(beacon)
        arc(position.x, position.y, outpostRange * z, f.color)
      }
      structure(x, y, buildings[type].r * z, type, invalid ? danger : f.color, false)
    }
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
