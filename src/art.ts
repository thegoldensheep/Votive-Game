// All art is drawn locally. Sky noise and ornamental particles never touch the simulation.
import { Point } from './model'
export const ta = Math.PI * 2,
  cos = Math.cos,
  sin = Math.sin
export const gold = '#f1ce94',
  ivory = '#edf2f7',
  mint = '#62e9d5'
export const canvas = document.querySelector('canvas')!
export const c = canvas.getContext('2d', { alpha: false })!
export let W = 0,
  H = 0,
  D = 1
export function resize() {
  const viewport = window.visualViewport
  const root = document.documentElement.style
  // Layout CSS tracks rotation even on WebKit builds that deliver stale
  // visual viewport sizes in the first resize event. Override for the IME.
  const keyboard = document.activeElement?.matches('input, textarea')
  const magnified = viewport && Math.abs(viewport.scale - 1) > 0.01
  root.setProperty('--view-height', viewport && (keyboard || magnified) ? viewport.height + 'px' : '100dvh')
  root.setProperty('--view-width', viewport && magnified ? viewport.width + 'px' : '100%')
  root.setProperty('--view-top', (viewport?.offsetTop ?? 0) + 'px')
  root.setProperty('--view-left', (viewport?.offsetLeft ?? 0) + 'px')
  const rect = canvas.getBoundingClientRect()
  if (W === rect.width && H === rect.height && D === Math.min(3, devicePixelRatio || 1)) return
  W = rect.width
  H = rect.height
  D = Math.min(3, devicePixelRatio || 1)
  canvas.width = Math.round(W * D)
  canvas.height = Math.round(H * D)
  c.setTransform(D, 0, 0, D, 0, 0)
}
export function random(seed: number) {
  let s = seed
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) | 0
    return (s >>> 0) / 4294967296
  }
}
export function line(x: number, y: number, a: number, b: number, color: string, l = 1) {
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(a, b)
  c.strokeStyle = color
  c.lineWidth = l
  c.stroke()
}
export function arc(x: number, y: number, r: number, color: string, l = 1, a = 0, b = ta) {
  c.beginPath()
  c.arc(x, y, r, a, b)
  c.lineWidth = l
  c.strokeStyle = color
  c.stroke()
}
export function fill(x: number, y: number, r: number, color: string) {
  c.beginPath()
  c.arc(x, y, r, 0, ta)
  c.fillStyle = color
  c.fill()
}
export function poly(points: number[], color: string, stroke = '', l = 1) {
  c.beginPath()
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
  c.closePath()
  if (color) {
    c.fillStyle = color
    c.fill()
  }
  if (stroke) {
    c.strokeStyle = stroke
    c.lineWidth = l
    c.stroke()
  }
}
export function glow(x: number, y: number, r: number, color: string, alpha = 0.25) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color)
  g.addColorStop(0.32, color + '55')
  g.addColorStop(1, color + '00')
  c.save()
  c.globalAlpha *= alpha
  c.fillStyle = g
  c.fillRect(x - r, y - r, r * 2, r * 2)
  c.restore()
}
export function star(x: number, y: number, r: number, col: string) {
  c.save()
  c.translate(x, y)
  poly(
    [
      0,
      -r,
      r * 0.13,
      -r * 0.14,
      r * 0.79,
      0,
      r * 0.13,
      r * 0.14,
      0,
      r,
      -r * 0.13,
      r * 0.14,
      -r * 0.79,
      0,
      -r * 0.13,
      -r * 0.14,
    ],
    col,
  )
  c.restore()
}
const dust = document.createElement('canvas')
dust.width = 0
function cloud() {
  const n = 768
  dust.width = dust.height = n
  const ctx = dust.getContext('2d')!,
    img = ctx.createImageData(n, n),
    d = img.data,
    rand = random(834)
  const map = Float32Array.from({ length: 512 * 512 }, rand)
  function noise(x: number, y: number, m: number) {
    x *= m
    y *= m
    let i = x | 0,
      j = y | 0,
      u = x - i,
      v = y - j
    u = u * u * (3 - 2 * u)
    v = v * v * (3 - 2 * v)
    const a = i % m,
      b = (i + 1) % m,
      l = (j % m) * 512,
      k = ((j + 1) % m) * 512
    return (map[l + a] * (1 - u) + map[l + b] * u) * (1 - v) + (map[k + a] * (1 - u) + map[k + b] * u) * v
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4,
        u = x / n,
        v = y / n,
        warp = noise(u, v, 4) * 0.15
      let gas = 0
      for (let j = 0; j < 8; j++) gas += (noise(u + warp, v + warp * 0.5, 4 << j) - 0.5) * Math.pow(0.7, j)
      const band = Math.pow(Math.max(0, 1 - Math.abs(Math.sin((u + v + warp + 0.06) * Math.PI)) * 0.95), 3)
      const a = Math.pow(Math.max(0.01, 0.61 + gas), 2.6) * band + rand() * 0.052
      d[i] = 7 + a * 18
      d[i + 1] = 9 + a * 46
      d[i + 2] = 15 + a * 65
      d[i + 3] = 255
    }
  ctx.putImageData(img, 0, 0)
}
export function sky(p: Point, t: number, menu = false) {
  if (!dust.width) cloud()
  c.fillStyle = '#07090f'
  c.fillRect(0, 0, W, H)
  const s = Math.max(W, H, 980),
    offX = -(p.x * 0.14) % s,
    offY = -(p.y * 0.14) % s
  c.globalAlpha = menu ? 0.58 : 0.45
  for (let i = -1; i < 2; i++)
    for (let j = -1; j < 2; j++) c.drawImage(dust, Math.floor(offX) + s * i, Math.floor(offY) + s * j, s, s)
  c.globalAlpha = 1
  for (let layer = 1; layer <= 2; layer++) {
    const size = 600,
      x0 = -Math.max(-1e14, Math.min(1e14, p.x)) * layer * 0.38,
      y0 = -Math.max(-1e14, Math.min(1e14, p.y)) * layer * 0.38
    for (let i = Math.floor(-x0 / size); i < (W - x0) / size; i++)
      for (let j = Math.floor(-y0 / size); j < (H - y0) / size; j++) {
        const rand = random(i * 2346723 + j * 564338 + layer * 13248)
        for (let k = 0; k < (menu ? 395 : 165); k++) {
          const x = x0 + (i + rand()) * size,
            y = y0 + (j + rand()) * size,
            m = rand() ** 7,
            hue = rand(),
            color = hue > 0.9 ? gold : hue > 0.45 ? '#b5d6f9' : '#edf3ff'
          if (x < 0 || x > W || y < 0 || y > H) continue
          c.globalAlpha = (0.22 + m * 0.6 + 0.1 * sin(t * 0.65 + x)) * (menu ? 1 : 0.73)
          if (m > 0.95 && layer === 2) {
            glow(x, y, 10, color, 0.3)
            star(x, y, 2 + m * 2, color)
          }
          fill(x, y, (0.4 + m * 0.68) * (layer === 1 ? 0.79 : 1), color)
        }
      }
  }
  c.globalAlpha = 1
}
export function ship(
  x: number,
  y: number,
  angle: number,
  s: number,
  col: string,
  wake: number,
  outline = false,
) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  c.scale(s, s)
  if (wake > 0) {
    glow(-12, 0, 17, col, 0.25)
    const g = c.createLinearGradient(-9, 0, -9 - wake, 0)
    g.addColorStop(0, col + 'aa')
    g.addColorStop(1, col + '00')
    c.fillStyle = g
    c.beginPath()
    c.moveTo(-10, -2)
    c.lineTo(-10 - wake, 0)
    c.lineTo(-10, 2)
    c.fill()
  }
  poly([15, 0, -10, -11, -8, -7, -13, -8, -7, 0, -13, 8, -8, 7, -10, 11], col, outline ? ivory : '', 0.9)
  c.restore()
}
// Engraved temple. The dark outer ring frames its four compass points.
export function temple(x: number, y: number, r: number, col: string, t: number, ink = gold) {
  c.save()
  c.translate(x, y)
  fill(0, 0, r * 0.92, '#0c131d')
  glow(0, 0, r * 1.62, ink, 0.13)
  const fine = Math.max(0.68, r / 135)
  arc(0, 0, r * 0.99, ink + '90', fine)
  for (let i = 0; i < 64; i++) {
    const a = (i * ta) / 64,
      z = i % 4 === 0 ? 0.84 : 0.88
    line(
      r * cos(a) * z,
      r * sin(a) * z,
      r * cos(a) * 0.914,
      r * sin(a) * 0.914,
      i % 4 ? '#94a7bf77' : ivory,
      fine,
    )
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * ta) / 8
    c.save()
    c.rotate(a)
    arc(0, 0, r * 0.94, ink, r * 0.033, -0.33, 0.33)
    arc(0, 0, r * 0.765, ink + '78', fine, -0.29, 0.29)
    arc(0, 0, r * 0.68, i % 2 ? ink : col, r * 0.045, -0.26, 0.26)
    line(r * 0.45, 0, r * 0.78, 0, ink + 'aa', fine)
    poly(
      [r * 0.55, 0, r * 0.74, -r * 0.076, r * 0.84, 0, r * 0.74, r * 0.076],
      '#0c131c',
      i % 2 ? ink : col,
      fine,
    )
    if (i % 2 === 0) {
      fill(r * 0.99, 0, r * 0.05, '#0b121a')
      arc(r * 0.99, 0, r * 0.055, col, fine)
      fill(r * 0.99, 0, r * 0.022, col)
    }
    c.restore()
  }
  c.rotate(0.03 * t)
  for (const a of [0, Math.PI / 4]) {
    c.rotate(a)
    poly([0, -r * 0.62, r * 0.62, 0, 0, r * 0.62, -r * 0.62, 0], '', ink + 'a0', fine)
  }
  c.rotate(-Math.PI / 4 - 0.03 * t)
  fill(0, 0, r * 0.46, '#0a0f17')
  arc(0, 0, r * 0.46, ink, fine * 1.5)
  arc(0, 0, r * 0.37, ink + '66', fine)
  glow(0, 0, r * 0.57, ink, 0.39 + 0.1 * sin(t))
  star(0, 0, r * 0.365, ink)
  fill(0, 0, r * 0.047, '#fffde3')
  c.restore()
}
export function rock(x: number, y: number, r: number, seed: number, copper = false) {
  const rand = random(seed * 914374),
    n = 8 + Math.floor(rand() * 5),
    shape: number[] = []
  c.save()
  c.translate(x, y)
  c.rotate(rand() * ta)
  const light = copper ? '#ffbc83' : '#ced7e2',
    dark = copper ? '#8c4022' : '#303947'
  for (let i = 0; i < n; i++) {
    const a = (i * ta) / n,
      l = (rand() * 0.41 + 0.69) * r
    shape.push(l * cos(a), l * sin(a))
  }
  poly(shape, dark, light + '8a', Math.min(1, r * 0.04))
  for (let i = 0; i < n; i++) {
    const j = i * 2,
      h = (j + 2) % (n * 2),
      v = rand()
    poly(
      [shape[j], shape[j + 1], shape[h], shape[h + 1], -r * 0.27, -r * 0.25],
      i < 4 ? (copper ? '#46190e98' : '#0c132384') : v < 0.6 ? light + '38' : light + '66',
    )
    if (v > 0.45)
      poly(
        [shape[j], shape[j + 1], shape[h], shape[h + 1], shape[j] * 0.67, shape[j + 1] * 0.68],
        i < 5 ? (copper ? '#522515' : '#131823') : light + '98',
      )
  }
  if (r > 9)
    for (let i = 0; i < 18; i++) {
      let a = rand() * ta,
        d = rand() * 0.82 * r
      fill(d * cos(a), d * sin(a), rand() * r * 0.09, '#0f172977')
    }
  c.restore()
}
export function opening(t: number, p: Point, col = mint, outline = false, setup = false) {
  const tall = W < 700 && W < H,
    unit = tall ? Math.min(W / 538, H / 1200) : Math.min(W / 1170, H / 740),
    z = unit * (setup ? 0.83 : 1)
  const x = (tall ? 0.5 : setup ? 0.73 : 0.695) * W + p.x * 0.008,
    y = (tall ? 0.247 : 0.48) * H + p.y * 0.008
  sky(p, t, true)
  c.save()
  c.translate(x, y)
  c.scale(z, z)
  glow(0, 0, 455, '#34637b', 0.14)
  for (const r of [151, 163, 244, 345, 490]) {
    c.setLineDash(r === 151 || r === 345 ? [2, 7] : [])
    arc(0, 0, r, r === 244 ? '#9aabb053' : '#8faeb536', 1 / z)
  }
  c.setLineDash([])
  for (let i = 0; i < 120; i++) {
    const a = (i * ta) / 120,
      b = i % 5 ? 247 : 253
    line(cos(a) * 239, sin(a) * 239, cos(a) * b, sin(a) * b, '#accad65c', 0.9)
    if (i % 15 === 0) {
      fill(244 * cos(a), 244 * sin(a), 4, '#0b0f17')
      arc(244 * cos(a), 244 * sin(a), 4, gold, 1)
    }
  }
  const rr = random(733)
  for (let i = 0; i < 175; i++) {
    const a = rr() * 4.3 - 2.3,
      r = 353 + (rr() + rr() + rr() - 1.5) * 103,
      s = rr() ** 6 * 13 + 1
    if ((a < -1.98 && i % 3) || (tall && sin(a) * r > 227)) continue
    rock(cos(a) * r, sin(a) * r, s, i + 53)
  }
  for (const [a, r, s] of [
    [-1.89, 309, 25],
    [-0.42, 336, 33],
    [1.02, 370, 44],
    [1.13, 332, 13],
    [0.9, 406, 17],
  ])
    if (!tall || sin(a) * r < 227) rock(cos(a) * r, sin(a) * r, s, Math.floor(r))
  for (let i = 0; i < 4; i++) {
    c.rotate(ta / 4)
    line(118, 0, 198, 0, '#dfbd8478')
    line(205, -4, 205, 4, gold)
    star(163, 0, 9, gold)
  }
  const a = 2.55 + t * 0.027
  for (let i = 0; i < 52; i++) {
    const b = a - i * 0.024
    fill(
      cos(b) * 244,
      sin(b) * 244,
      1.45,
      col +
        Math.floor(200 - i * 3.7)
          .toString(16)
          .padStart(2, '0'),
    )
  }
  for (let i = 0; i < 5; i++) {
    const b = t * 0.095 + i * 1.27
    fill(cos(b) * 151, sin(b) * 151, 3.6, col)
    glow(cos(b) * 151, sin(b) * 151, 10, col, 0.33)
  }
  temple(0, 0, 98, col, t)
  ship(244 * cos(a), 244 * sin(a), a + ta / 4, 1.86, col, 50, outline)
  c.restore()
}

// A recognizable temple silhouette with a dark, empty center and detached masonry.
export function ruin(x: number, y: number, r: number, angle: number) {
  const rand = random(Math.floor(angle * 1000))
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  for (let i = 0; i < 8; i++) {
    c.rotate(ta / 8)
    if (i === 3 || i === 4 || i === 6) continue
    c.save()
    c.translate(rand() * r * 0.16, (rand() - 0.5) * r * 0.15)
    arc(0, 0, r * 0.9, '#a49b85', r * 0.055, -0.32, 0.32)
    arc(0, 0, r * 0.76, '#685f50', 1, -0.29, 0.29)
    arc(0, 0, r * 0.67, '#867963', r * 0.053, -0.23, 0.23)
    line(0.42 * r, 0, 0.87 * r, 0, '#a89b84')
    arc(0, 0, r * 0.42, '#685f50', 1.5, -0.29, 0.29)
    c.restore()
  }
  for (let i = 0; i < 38; i++) {
    const a = rand() * ta
    const d = r * (0.2 + rand() * 1.15)
    rock(cos(a) * d, sin(a) * d, r * (0.02 + 0.1 * rand() ** 3), i + 14)
  }
  c.restore()
}

export function iceCube(x: number, y: number, r: number) {
  c.save()
  c.translate(x, y)
  c.scale(r, r)
  const edge = '#a7e9ff'
  const w = Math.min(0.08, 1 / r)
  poly([0, -1, 0.866, -0.5, 0, 0, -0.866, -0.5], '#c6f6ffe6', '#e5fbff', w)
  poly([-0.866, -0.5, 0, 0, 0, 1, -0.866, 0.5], '#67c3e4ca', edge, w)
  poly([0, 0, 0.866, -0.5, 0.866, 0.5, 0, 1], '#286f9cce', edge, w)
  poly([-0.78, -0.34, -0.37, -0.11, -0.78, 0.27], '#e0faff88')
  poly([0.08, 0.7, 0.44, 0.03, 0.77, -0.16, 0.55, 0.43], '#9ce0ff66')
  c.restore()
}

export function blackDiamond(x: number, y: number, r: number, t: number) {
  glow(x, y, 2.35 * r, '#a8adff', 0.5)
  c.save()
  c.translate(x, y)
  c.scale(r, r)
  poly([-1, -0.32, -0.56, -0.86, 0.56, -0.86, 1, -0.32, 0, 1], '#010206', '#e1e3ff', 1.1 / r)
  poly([-1, -0.32, -0.56, -0.86, -0.39, -0.32], '#727892')
  poly([-0.39, -0.32, 0, -0.86, 0.39, -0.32], '#41485f')
  poly([0.39, -0.32, 0.56, -0.86, 1, -0.32], '#23263d')
  poly([-1, -0.32, -0.39, -0.32, 0, 1], '#343848')
  poly([1, -0.32, 0.39, -0.32, 0, 1], '#161729')
  line(-1, -0.32, 1, -0.32, '#bbbbde', 0.85 / r)
  star(-0.56, -0.86, 0.19 + 0.08 * sin(t * 2), ivory)
  c.restore()
}

// The ascended temple keeps the familiar radial pattern, now ringed by
// starlight and four crossed, gilded spires.
export function corona(x: number, y: number, r: number, col: string, t: number) {
  glow(x, y, r * 2.1, gold, 0.32)
  arc(x, y, r * 1.17, gold + '5c')
  c.save()
  c.translate(x, y)
  c.rotate(ta / 8)
  c.scale(r, r)
  for (let i = 0; i < 4; i++) {
    c.rotate(ta / 4)
    poly([0.89, -0.21, 1.48, 0, 0.89, 0.21], '#342738', gold, 0.04)
    poly([0.9, -0.13, 1.42, 0, 0.9, 0], gold)
    star(1.17 * cos(t * 0.18), 1.17 * sin(t * 0.18), 0.17, col)
  }
  c.restore()
}

// Point the arrows into the entrance and out of the destination, even when
// the two ends are far enough apart for only one to be visible.
export function portal(a: Point, b: Point, radius: number, col: string, t: number, active: boolean) {
  const angle = Math.atan2(b.y - a.y, b.x - a.x)
  const phase = active ? t : 0
  c.save()
  c.setLineDash([4, 12])
  c.lineDashOffset = -phase * 18
  line(a.x, a.y, b.x, b.y, col + '95', 1.3)
  c.setLineDash([])
  for (const p of [a, b]) {
    c.save()
    c.translate(p.x, p.y)
    c.rotate(angle)
    c.scale(radius, radius)
    glow(0, 0, 2.4, col, 0.46)
    fill(0, 0, 1, '#0d101f')
    arc(0, 0, 1, col, 0.12)
    for (let i = 0; i < 3; i++) {
      const k = (i * ta) / 3 + phase * (p === a ? 1 : -1)
      arc(0, 0, 0.68, col + 'b4', 0.1, k, k + 1.32)
      fill(1.18 * cos(k), 1.18 * sin(k), 0.1, col)
    }
    star(0, 0, 0.45, active ? ivory : col)
    for (let i = 0; i < 2; i++) {
      const x = (p === a ? -1 : 1) * (1.55 + i * 0.52)
      poly([x - 0.29, -0.38, x + 0.12, 0, x - 0.29, 0.38], col)
    }
    c.restore()
  }
  c.restore()
}

// The attached chapel shares the station's north wall and selection footprint.
export function faithWing(x: number, y: number, r: number, purple: string, lime: string) {
  c.save()
  c.translate(x, y - 0.71 * r)
  c.scale(r, r)
  const pen = Math.max(0.042, 1 / r)
  poly([-0.54, 0.19, -0.54, -0.13, 0, -0.55, 0.54, -0.13, 0.54, 0.19], '#18132b', gold, pen)
  for (const side of [-1, 1]) {
    const col = side === -1 ? purple : lime
    glow(0.29 * side, 0, 0.5, col, 0.72)
    poly([0, -0.45, 0.46 * side, -0.09, 0.46 * side, 0.1, 0.29 * side, 0.1], col)
  }
  poly([0, -0.21, 0.16, 0.08, -0.16, 0.08], ivory)
  c.restore()
}

export function escort(x: number, y: number, r: number, t: number, hp: number, fighting: boolean) {
  c.save()
  c.translate(x, y)
  c.scale(r, r)
  const col = fighting ? '#ffab78' : '#dbb9ff'
  glow(0, 0, 1.8, col, 0.52)
  poly([0, -1, 0.86, 0, 0.54, 0.68, 0, 0.94, -0.54, 0.68, -0.86, 0], '#2c1639', col, 0.14)
  star(0, 0, 0.64 + sin(t * 4) * 0.12, col)
  if (fighting) {
    line(-1, -1.38, 1, -1.38, '#321327', 0.4)
    line(-1, -1.38, hp * 2 - 1, -1.38, col, 0.24)
  }
  c.restore()
}

export function sentinel(x: number, y: number, r: number, t: number, hp: number, engaged: boolean) {
  c.save()
  c.translate(x, y - 0.09 * r * sin(t * 1.6))
  c.scale(r, r)
  const col = engaged ? '#ff806b' : '#c6a2f2'
  glow(0, 0, 1.54, col, 0.56)
  for (const side of [-1, 1]) {
    c.save()
    c.scale(side, 1)
    poly([0, -0.29, 0.7, -0.74, 0.48, 0.22, 0, 0.64], '#1f1630', col, 0.045)
    poly([0.04, 0.03, 0.46, -0.19, 0.33, 0.11, 0.1, 0.19], col)
    poly([0.57, 0.24, 0.93, -0.07, 0.92, 0.13, 0.52, 0.56], '#634973', col, 0.03)
    c.restore()
  }
  star(0, -0.29, 0.29, gold)
  if (engaged) {
    arc(0, 0, 1.04, '#221b2d', 0.14)
    arc(0, 0, 1.04, col, 0.08, -ta / 4, ta * (hp - 0.25))
  }
  c.restore()
}
