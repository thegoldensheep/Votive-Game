// The same inks identify a district, its shipping lane and its stars on the orrery.
import { c, W, H, arc, glow, line, fill, poly, star, sin, cos, ta, ivory, gold } from './art'
import { colors } from './data'
import { districts, sites as keys, previewSites, socketLayout, type Site } from './campaign'
import { assemblyTicks } from './dispatch'
import { effectivePriority } from './network'
import type { Entity, Faction, Point, World } from './model'

const ink = '#0a101d'
const tint = { exchange: colors.Lime, reliquary: colors.Purple, crucible: colors.Orange }

export function districtAt(f: Faction, e: Entity) {
  const work = f.work
  if (work) return keys.find((k) => work.sites[k].id === e.id && work.sites[k].open)
}

function lozenge(x: number, y: number, radius: number, color: string, center = ink) {
  poly([x - radius, y, x, y - radius, x + radius, y, x, y + radius], center, color)
}

// Track and car are deliberately distinct. Static chevrons show configured direction.
// Only lanes in use show moving pulses. Actual cargo stays attached to the carrier.
function lane(
  a: Point,
  b: Point,
  color: string,
  t: number,
  weight: number,
  active: boolean,
  dotted = false,
  bend = 1,
) {
  const length = Math.hypot(a.x - b.x, a.y - b.y)
  if (length < 16) return
  const lift = bend * Math.min(60, length * 0.12)
  if (
    Math.max(a.x, b.x) + Math.abs(lift) < 0 ||
    Math.min(a.x, b.x) - Math.abs(lift) > W ||
    Math.max(a.y, b.y) + Math.abs(lift) < 0 ||
    Math.min(a.y, b.y) - Math.abs(lift) > H
  )
    return
  c.save()
  c.translate(a.x, a.y)
  c.rotate(Math.atan2(b.y - a.y, b.x - a.x))
  c.beginPath()
  c.moveTo(0, 0)
  c.quadraticCurveTo(length / 2, lift * 2, length, 0)
  if (dotted) c.setLineDash([3, 6])
  c.lineWidth = weight + 4
  c.strokeStyle = color + (active ? '1d' : '0a')
  c.stroke()
  c.lineWidth = weight
  c.strokeStyle = color + (active ? 'b5' : '68')
  c.stroke()
  c.setLineDash([])
  if (!dotted) {
    const x = length / 2
    const r = Math.min(5, length / 20)
    poly([x - r, lift - r, x + r, lift, x - r, lift + r, x - 0.4 * r, lift], color, ink, 0.8)
  }
  if (active) {
    const u = (t / 3 + 0.28) % 1
    const x = length * u,
      y = lift * 4 * u * (1 - u)
    glow(x, y, 13, color, 0.68)
    fill(x, y, 2.3, ivory)
  }
  c.restore()
}

export function supplyLines(
  w: World,
  at: (p: Point) => Point,
  t: number,
  z: number,
  detailed: boolean,
  selected?: Entity,
) {
  const f = w.factions.p,
    work = f.work
  if (work) {
    const base = at(w.entities[f.temple])
    for (const key of keys) {
      const site = work.sites[key]
      const e = w.entities[site.id]
      const part = work.cycle?.parts.find((p) => p.site === key)
      const job = work.jobs.find((job) => job.site === key)
      const supplying = part?.stage === 'supply' ? part : job
      if (!e?.seen || (!site.open && !detailed && !supplying)) continue
      const color = tint[key]
      if (supplying) {
        const d = w.entities[supplying.crew[0]]
        lane(base, at(e), color, t, 1.15, !!d && d.rest === undefined && Object.values(d.inv).some(Boolean))
      } else {
        lane(at(e), base, color, t, 1.15, part?.stage === 'return' || work.wonAt !== undefined, !site.open, -1)
      }
      const order = part?.stage === 'press' ? part : job
      if (order?.progress && order.duration) {
        const p = at(e)
        const r = e.r * z + 11
        arc(p.x, p.y, r, ink, 4)
        arc(p.x, p.y, r, color, 2, -ta / 4, ta * (Math.min(1, order.progress / order.duration) - 0.25))
      }
    }
  }
  if (!f.network?.routes.length) return
  const busy = new Map<string, string>()
  for (const e of Object.values(w.entities)) {
    if (e.task?.route && e.task.target && !e.dead && e.rest === undefined) busy.set(e.task.route, e.task.target)
  }
  const offsets = new Map<string, number>()
  for (const route of f.network.routes) {
    const a = w.entities[route.source],
      b = w.entities[route.target]
    if (!a || !b || a.dead || b.dead) continue
    const focus = selected === a || selected === b || selected?.task?.route === route.id
    const active = busy.get(route.id)
    if (!detailed && !focus && !active) continue
    const name = route.source + '/' + route.target
    const n = offsets.get(name) ?? 0
    offsets.set(name, n + 1)
    const color = route.suspended ? '#99a9ba' : colors[route.good]
    lane(
      at(a),
      at(b),
      color,
      t,
      (focus ? 1.4 : 0.5) + effectivePriority(w, route) * 0.36,
      active === route.target,
      route.suspended,
      1 + n * 0.55,
    )
    const extra = route.overflow && w.entities[route.overflow]
    if (extra && !extra.dead && (detailed || active === extra.id))
      lane(at(a), at(extra), color, t, 1, active === extra.id, true)
  }
}

export function returningStar(f: Faction, e: Entity, x: number, y: number, r: number) {
  const part = f.work?.cycle?.parts.find((p) => p.stage === 'return' && p.crew[0] === e.id)
  if (!part) return
  const color = tint[part.site]
  glow(x, y, r * 7, color, 0.7)
  const head = y - r * 2.7
  lozenge(x, head, r * 1.2, color)
  star(x, head, r * 1.1, ivory)
}

// The Tide indicator is a separate layer, beneath the units and buildings it affects.
export function tideMark(w: World, z: number, at: (p: Point) => Point, t: number) {
  const work = w.factions.p.work,
    tide = work?.tide
  if (!work || !tide || tide.warded || w.tick >= tide.end || w.tick < tide.start - 1800 ||
      w.tick < (tide.suppressedUntil ?? 0)) return
  const e = w.entities[work.sites[tide.site].id]
  if (!e?.seen) return
  const { x, y } = at(e)
  const active = w.tick >= tide.start
  const color = active ? '#ff876c' : gold
  const r = Math.max(14, (e.r + 15) * z)
  c.save()
  if (active) glow(x, y, r * 1.9, color, 0.43)
  c.setLineDash([3, 6])
  const reach = tide.kind === 'Thermal surge' ? 250 : tide.kind === 'Exhaustion' ? 200 : 0
  if (reach) {
    fill(x, y, reach * z, color + '09')
    arc(x, y, reach * z, color + 'aa')
  }
  arc(x, y, r, color + 'bb', 1.25)
  c.setLineDash([])
  for (let i = 0; i < 3; ++i) {
    const a = (i * ta) / 3 - t / 4
    arc(x, y, r + 4, color, 2, a - 0.35, a + 0.35)
  }
  if (z > 0.6 && x > 68 && x < W - 68) {
    c.font = '500 11px "IBM Plex Mono", monospace'
    c.textAlign = 'center'
    c.fillStyle = color
    const seconds = Math.ceil(((active ? tide.end : tide.start) - w.tick) / 20)
    c.fillText(tide.kind + (active ? ' · ' : ' in ') + seconds + 's', x, y - r - 12)
  }
  c.restore()
}

export function districtSeal(key: Site, x: number, y: number, r: number, t: number, detailed: boolean, cold = false) {
  const color = tint[key]
  if (cold) star(x + r, y - r, 6, colors.Ice)
  if (r < 9) {
    arc(x, y, 8, color, 1.5)
    return
  }
  c.save()
  c.translate(x, y)
  glow(0, 0, r * 2, color, 0.23)
  arc(0, 0, r + 4, color + '85')
  const count = key === 'crucible' ? 6 : key === 'exchange' ? 4 : 3
  c.save()
  c.rotate(t * 0.06)
  for (let i = 0; i < count; i++) {
    c.rotate(ta / count)
    arc(0, 0, r + 7, color, 1.5, 0.2, ta / count - 0.2)
    lozenge(r + 5, 0, 3.5, color)
    fill(r + 5, 0, 1.2, ivory)
  }
  c.restore()
  if (detailed) {
    c.font = '500 11px "IBM Plex Mono", monospace'
    c.textAlign = 'center'
    const name = districts[key].name.toUpperCase() + (cold ? ' · COLD' : '')
    c.strokeStyle = ink
    c.lineWidth = 3.5
    c.lineJoin = 'round'
    c.strokeText(name, 0, r + 24)
    c.fillStyle = color
    c.fillText(name, 0, r + 24)
  }
  c.restore()
}

// Keep the playable footprint and selection point on the original Temple.
// A thin astronomical plate in the background makes room for the eight returns.
export function orrery(f: Faction, base: Point, r: number, t: number, choice?: { batch: string; cycle: number }) {
  const w = f.work
  if (!w || (!w.blueprint && f.age < 2)) return
  const { wonAt } = w
  const won = wonAt !== undefined
  c.save()
  c.translate(base.x, base.y)
  if (f.age < 2) {
    c.rotate(-ta / 4 + t * 0.16)
    arc(0, 0, r * 1.28, gold + '88', 1, -0.52, 0.52)
    lozenge(r * 1.28, 0, Math.max(3, 0.13 * r), gold)
    star(r * 1.28, 0, r * 0.11, ivory)
    c.restore()
    return
  }
  const radius = r * (won ? 2.06 : w.synced ? 1.83 : 1.46)
  glow(0, 0, radius * 1.6, gold, won ? 0.62 : 0.21)
  if (w.vows > 0 && r >= 14) {
    for (let i = 0; i < Math.min(12, w.vows); i++) {
      const a = ta * (i / 12 + 1 / 24)
      star(cos(a) * r * 1.09, sin(a) * r * 1.09, 0.095 * r, ivory)
    }
  }
  // Reserve one arc for every part, even while it waits for a chamber.
  w.cycle?.parts.forEach((part, i) => {
    if (part.stage !== 'assembly') return
    const span = ta / w.cycle!.parts.length
    const a = i * span - ta / 4
    arc(0, 0, r * 1.52, ink, 4, a, a + span)
    arc(0, 0, r * 1.52, tint[part.site], 2, a, a + span * part.progress / assemblyTicks(w.cycle!.grand))
  })
  const gift = f.gift
  c.save()
  c.rotate(-t * 0.08)
  for (let i = 0; i < 4; i++) {
    c.rotate(ta / 4)
    arc(0, 0, r * 1.31, gold + '99', 1.2, 0.19, ta / 4 - 0.19)
    const x = r * 1.31,
      s = r * 0.125
    if (gift === 'gates') {
      arc(x, 0, s, '#afafff', 1.4)
      star(x, 0, s, ivory)
    } else if (gift === 'alchemy') {
      lozenge(x, 0, s, colors.Cu)
      fill(x, 0, s * 0.45, colors.Purple)
    } else {
      poly([x - s, 0, x, -s, x + s, -s * 1.3, x + s, s * 1.3, x, s], ink, f.color)
      line(x - s, 0, x + s, 0, gold)
    }
  }
  c.restore()
  if (w.synced) {
    if (won) {
      const age = t - wonAt / 20
      if (age >= 0 && age < 3) {
        c.save()
        c.globalAlpha = (1 - age / 3) ** 2
        glow(0, 0, radius * 5, gold, 0.72)
        arc(0, 0, radius * (1 + age * 2), ivory, 1.5)
        c.restore()
      }
      // Inclined orbits and their moons pass behind the Temple's central dial.
      for (let i = 0; i < 3; ++i) {
        const col = tint[keys[i]]
        c.rotate(ta / 3)
        c.beginPath()
        c.ellipse(0, 0, radius * 1.6, radius * 0.68, 0, 0, ta)
        c.strokeStyle = col + '74'
        c.lineWidth = 1.1
        c.stroke()
        const a = i * 2.2 + age * 0.33
        const x = radius * 1.6 * cos(a),
          y = radius * 0.68 * sin(a)
        glow(x, y, r * 0.65, col, 0.92)
        star(x, y, Math.max(4, r * 0.22), col)
      }
    }
    c.rotate(t * 0.04 - ta / 4)
    arc(0, 0, radius, gold + '62')
    // Reserve two seats for each component so excess deliveries cannot visually
    // complete the diadem while the missing component is still being made.
    const stars = socketLayout(w, previewSites(w, choice))
    for (let i = 0; i < 8; i++) {
      const slot = stars.get(i), key = slot?.site,
        color = key ? tint[key] : '#a0907a'
      const size = Math.max(2, radius * 0.105)
      arc(0, 0, radius - 0.8 * size, color + (key ? 'bb' : '55'), 1.4, -0.26, 0.26)
      if (key && !slot?.outline) {
        glow(radius, 0, size * 3.6, color, 0.85)
        arc(0, 0, radius, color, 1.3, -0.29, 0.29)
      }
      lozenge(radius, 0, size, color)
      if (key && !slot?.outline) star(radius, 0, size, ivory)
      if (key && slot?.outline && r >= 24) {
        c.save()
        c.translate(radius + size * 2, 0)
        const angle = t * 0.04 - ta / 4 + i * ta / 8
        c.rotate(-angle)
        c.textAlign = cos(angle) > 0 ? 'left' : 'right'
        c.font = '500 10px "IBM Plex Mono", monospace'
        c.strokeStyle = ink
        c.lineWidth = 3
        c.strokeText(districts[key].name, 0, 3)
        c.fillStyle = color
        c.fillText(districts[key].name, 0, 3)
        c.restore()
      }
      c.rotate(ta / 8)
    }
  }
  c.restore()
}

// Silhouette details are drawn at inspection scale. Keep the profession's
// primary silhouette legible at smaller sizes, especially on touch screens.
export function tradeMark(e: Entity, x: number, y: number, r: number) {
  if (!e.career || r < 4) return
  if (r < 6) {
    fill(x, y, 1.6, ink)
    return
  }
  c.save()
  c.translate(x, y)
  c.scale(r / 6, r / 6)
  switch (e.career) {
    case 'artisan':
    case 'theorist':
    case 'devotion':
    case 'templar':
      star(0, 0, 4.2, ink)
      break
    case 'prospector':
    case 'analyst':
    case 'revelation':
    case 'ranger':
      arc(0, 0, 2.1, ink, 1.5)
      break
    case 'porter':
    case 'pilgrimage':
    case 'vanguard':
      poly([-3, -2.7, 3, 0, -3, 2.7, -1, 0], ink)
      break
    default:
      poly([-3, -2, 3, -2, 3, 1, 0, 3, -3, 1], ink)
  }
  c.restore()
}

export function fitMark(e: Entity, x: number, y: number, r: number) {
  if (!e.fit || r < 10) return
  c.save()
  c.translate(x - 0.77 * r, y + 0.77 * r)
  const scale = Math.min(2.2, Math.max(1, r / 19))
  c.scale(scale, scale)
  fill(0, 0, 5.6, ink)
  arc(0, 0, 5.6, gold)
  switch (e.fit) {
    case 'overdrive':
      poly([-1, -3.8, 2.7, -3.8, 0, 0, 2.5, 0, -2, 4, -0.7, 0.7, -2.4, 0.7], colors.Orange)
      break
    case 'precision':
    case 'vault':
      arc(0, 0, 2.8, ivory)
      fill(0, 0, 1.2, ivory)
      break
    case 'waystation':
    case 'retreat':
      fill(0, 0, 3.4, colors.Ice)
      fill(1.6, -1.6, 3, ink)
      break
    case 'catalytic':
      lozenge(0, 0, 3.4, colors.Purple)
      break
    case 'tenement':
      for (const a of [-2, 0, 2]) line(a, -2.4, a, 2.4, ivory)
      break
    default:
      for (const a of [-2, 1]) poly([a - 1, -3, a + 2, 0, a - 1, 3], '', ivory)
  }
  c.restore()
}
