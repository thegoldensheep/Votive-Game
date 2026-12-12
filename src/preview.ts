import './preview.css'
import { W } from './art'
import { buildings } from './data'
import type { Session } from './display'
import { live, type Entity, type World } from './model'
import { rift } from './regions'
import { playfield, screen, viewed } from './render'
import { count } from './stock'
import { esc } from './ui'
import { visible } from './vision'

function summary(w: World, e: Entity) {
  const f = w.factions.p
  if (e.kind === 'resource') {
    if (!e.surveyed?.[f.id]) return 'Survey required'
    if (e.type === 'F') return rift(w, e) ? 'Active' : 'Dormant'
    if (visible(w, f, e)) return e.stock + ' / ' + e.cap + ' available'
    const last = e.lastStock?.[f.id]
    return last == null ? 'Outside sight' : 'Last seen · ' + last + ' / ' + e.cap
  }
  if (e.owner !== f.id) return (w.factions[e.owner]?.name ?? e.kind) + ' · ' + Math.ceil(e.hp) + ' HP'
  if (e.kind === 'building') {
    if (e.paused) return 'Paused'
    if (e.built && !e.powered && buildings[e.type]?.power > 0) return 'No power'
    if (e.built && e.type === 'hall') {
      const staff = live(w, f.id).find(d => d.civicHost === e.id || d.nextPost?.site === e.id)
      return staff ? 'Researcher · ' + staff.name : 'Needs a researcher'
    }
    if (e.built && buildings[e.type]?.storage)
      return count(e.inv) + ' / ' + buildings[e.type].storage + ' stored'
    if (e.built && e.status === 'Idle') return 'Operational'
  }
  return e.status || buildings[e.type]?.name || e.kind
}

export function preview(s: Session): string {
  const { w, v } = s
  if (!w || !v.hover || s.aim || w.factions.p.state !== 'Alive') return ''
  const e = w.entities[v.hover]
  if (!e || e.dead || !viewed(w, e)) return ''
  const { top, bottom } = playfield(s)
  const p = screen(s, e)
  if (p.x < 0 || p.x > W || p.y < 0 || p.y > bottom || bottom - top < 50) return ''

  // Anchor to the object's outer edge, leaving enough space for the mouse
  // even when a small dot's hit area is wider than its sprite.
  const cursor = v.hoverPoint ?? p
  const right = cursor.x <= W / 2
  const edge = right ? p.x : W - p.x
  const offset = Math.max((right ? cursor.x : W - cursor.x) + 18,
    Math.min(W - 180, edge + e.r * v.camera.z + 12))
  const style = (right ? 'left:' : 'right:') + offset + 'px;max-width:min(18rem,' +
    (W - offset - 8) + 'px);top:' + p.y + 'px;--above:' + (top + 4 - p.y) +
    'px;--below:' + (bottom - 4 - p.y) + 'px'
  return `<div id="map-preview" class="glass" role="status" style="${style}">
    <strong>${esc(e.name)}</strong><span>${esc(summary(w, e))}</span>
    ${v.hoverPoint ? '' : '<small>Enter to inspect</small>'}
  </div>`
}
