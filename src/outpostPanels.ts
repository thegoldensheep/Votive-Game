import { colors, numerals as ranks } from './data'
import { canEnroll, fieldLevel, transferWarning } from './education'
import { dotDetails, details, energyMeter, roster, title } from './inspectorParts'
import { dotName, fieldCourses, fieldEffect, fieldNames, fieldUnlock, stationOf } from './military'
import { type World, type Entity, live } from './model'
import { pouchCapacity, rankedCandidates, reserveFor, supplyIssue, wingReadyIssue } from './outpost'
import { stored } from './production'
import { output, queueControl } from './trainingPanels'
import { action, attr, btn, esc, icon } from './ui'
import './outpostPanels.css'

const wingSeats = [8, 9]
const crystals = ['Purple', 'Lime'] as const
const stationLabel = (b: Entity) => b.name + ' · ' + Math.round(b.x) + ', ' + Math.round(b.y)

function occupant(w: World, b: Entity, seat: number) {
  return roster(w).find((d) => stationOf(w, d) === b && (d.post === b.id ? d.seat : d.training?.seat) === seat)
}

export function wingTransfers(w: World, d: Entity) {
  if (d.dotType !== 'faith' || !canEnroll(d) || (d.post && d.post !== w.factions.p.temple)) return ''
  const buttons = live(w, 'p').filter((b) => b.built && b.type === 'station' && b.improvements?.outpost).map((b) => {
    const seat = wingSeats.find((n) => !occupant(w, b, n))
    return seat === undefined ? '' : btn(stationLabel(b), 'panel', { panel: 'wing', id: b.id, candidate: d.id, seat })
  }).join('')
  return buttons ? '<h3>Join a Military Faith Outpost</h3><div class="row">' + buttons + '</div>' : ''
}

function reserveControls(w: World) {
  return `<h3>Settlement reserves</h3>
    <small>All outposts leave at least this many crystals in shared storage. Casters gather within 300 units of their station.</small>
    ${crystals.map((good) => {
      const n = reserveFor(w, good)
      const adjust = (change: number) => `<button ${attr('crystalReserve', { good, amount: n + change })}
        aria-label="${change < 0 ? 'Decrease' : 'Increase'} ${good} reserve" ${n + change < 0 ? 'disabled' : ''}>
        ${icon(change < 0 ? 'Minus' : 'Plus')}</button>`
      return `<div class="between"><div><strong style="color:${colors[good]}">${good}</strong>
        <small>${stored(w, good, true)} stored</small></div>
        <div class="row wing-limit">${adjust(-1)}<strong>${n}</strong>${adjust(1)}</div></div>`
    }).join('')}`
}

function firstLesson(w: World, d: Entity, individual: boolean) {
  if (d.fieldSpells?.length) return ''
  if (d.assignment) return '<small>Clear the assignment before studying field spells.</small>'
  const schools = live(w, 'p').filter((b) => b.type === 'faithSchool' && b.built)
  const lessons = fieldCourses.filter((id) => w.factions.p.levels[fieldUnlock[id]])
  const note = !lessons.length ? 'Ponder a spell such as Divine Bolt or Mending Light to unlock a first lesson.'
    : !schools.length ? 'Build a Faith School for field magic.'
    : d.training ? 'Resume the paused course to continue training.'
    : !schools.some((b) => b.autoAssign) ? 'Enroll manually or enable automatic enrollment at a Faith School.'
    : lessons.every((id) => d.level < fieldLevel(id)) ? 'Priority training for the required Faith level.'
    : 'Priority for a first spell after manually bumped students.'
  const school = schools.find((b) => b.autoAssign) ?? schools[0]
  const course = !individual && school && canEnroll(d)
    ? btn('Faith School', 'panel', { panel: 'courses', id: school.id, candidate: d.id }) : ''
  return `<small>${note}</small><div class="row">${course}
    ${action('Sparkles', 'Ponder spells', 'panel', { panel: 'ponder', candidate: 'attack' })}</div>`
}

function spellList(d: Entity) {
  return d.fieldSpells?.map((id) => fieldNames[id]).join(' · ') || 'No field spells'
}

export function casterPanel(w: World, d: Entity, individual = false) {
  const station = stationOf(w, d)
  if (!station) return ''
  const cap = pouchCapacity(w)
  const mode = d.fieldMode ?? 'balanced'
  const onDuty = d.post === station.id && d.seated
  const blocked = onDuty && d.fieldSpells?.length && wingReadyIssue(w, d)
  const supply = onDuty && supplyIssue(w, d)
  return `<div class="wing-status">
    ${crystals.map((good) => {
      const setting = d.pouchMode?.[good] ?? 'auto'
      return `<div class="row" role="group" aria-label="${good} pouch">
        <strong style="color:${colors[good]}">${good} ${d.pouch?.[good] ?? 0}/${cap}</strong>
        ${['auto', 'preload', 'return'].map(mode =>
          `<button ${attr('pouchMode', { actor: d.id, good, mode })} aria-pressed="${mode === setting}"
            class="${mode === setting ? 'selected' : ''}">${title(mode)}</button>`).join('')}</div>`
    }).join('')}
    <small>Auto fills for learned spells. Preload fills in advance. Return empties the pouch at nearby storage and stops refills.</small>
    <small>${individual && d.fieldSpells?.length
      ? d.fieldSpells.map((id) => fieldNames[id] + ' · ' + fieldEffect(id, d)).join('<br>')
      : spellList(d)}</small>
    ${blocked ? '<small class="warn">' + esc(blocked) + '</small>' : onDuty && d.fieldSpells?.length ? '<small class="good">Ready to cast</small>' : ''}
    ${supply && supply !== blocked ? '<small>' + esc(supply) + '</small>' : ''}
    ${d.post === station.id ? firstLesson(w, d, individual) : ''}
    <div class="row" role="group" aria-label="${esc(dotName(w, d))} casting priority">
      ${['balanced', 'attack', 'support'].map((value) =>
        `<button ${attr('fieldMode', { actor: d.id, mode: value })} aria-pressed="${mode === value}"
          class="${mode === value ? 'selected' : ''}">${title(value)}</button>`).join('')}
    </div></div>`
}

export function wingRoster(w: World, b: Entity) {
  if (!b.improvements?.outpost) return ''
  const members = wingSeats.map((seat) => occupant(w, b, seat))
  return `<section><h3>Military Faith Outpost · ${members.filter(Boolean).length}/2</h3>
    <small>These Faith dots march with this unit. Spells require training and crystals.</small>
    <div class="seats wing-seats">${members.map((d, i) => {
      if (!d) return btn('Assign Faith · ' + (i + 1), 'panel', { panel: 'assign', id: b.id, seat: wingSeats[i] }, 'open-seat')
      const inSchool = d.post !== b.id
      return `<div class="seat"><div>${dotDetails(w, d)}
        <small>Level ${ranks[d.level - 1]} · ${inSchool ? 'Seat reserved · ' : ''}${esc(output(w, d))}</small>
        ${casterPanel(w, d)}
        <div class="row">${queueControl(w, d)}${d.assignment ? btn('View area', 'viewAssignment', { actor: d.id }) : btn(inSchool ? 'Pause training' : 'Release', 'release', { actor: d.id }, '', !canEnroll(d))}</div>
        </div></div>`
    }).join('')}</div></section>`
}

export function wingSupplies(w: World, b: Entity) {
  return b.improvements?.outpost ? reserveControls(w) : ''
}

export function wingStaffing(w: World, b: Entity, seat: number, candidate?: string) {
  if (!b.improvements?.outpost || occupant(w, b, seat))
    return '<p>This Faith position is unavailable.</p>' + details(b)
  const eligible = rankedCandidates(w, b)
  const header = `<h3>${esc(stationLabel(b))} · Military Faith Outpost</h3>
    <p>Faith dots keep their specialization. They leave prayer to collect crystals, learn field magic and join expeditions.</p>`
  if (candidate && !eligible.some((d) => d.id === candidate))
    return '<p>This Faith dot is no longer available.</p>' + details(b)
  return header + (eligible.filter((d) => !candidate || d.id === candidate).map((d) => {
    const warning = transferWarning(w, d)
    return `<div class="card between"><div><h4>${icon('Triangle')}${esc(dotName(w, d))} · Faith ${ranks[d.level - 1]}</h4>
      <small>${esc(d.status)} · ${spellList(d)}</small>
      ${energyMeter(d, w)}
      ${warning ? '<small class="warn">' + esc(warning) + '</small>' : ''}</div>
      <div class="row">${candidate
        ? btn('Cancel', 'prev') + btn(d.post ? 'Confirm transfer' : 'Assign to outpost', 'assign', {
          actor: d.id, target: b.id, seat, confirm: true,
        }, 'primary')
        : btn('Choose ' + d.name, 'panel', { panel: 'wing', id: b.id, seat, candidate: d.id })}</div></div>`
  }).join('') || '<p>No available Faith dots. Assign a worker to prayer at the temple first.</p>' + details(w.entities[w.factions.p.temple]))
}
