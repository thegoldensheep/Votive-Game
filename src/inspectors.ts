import { manaReserve } from './economyUI'
import { nextPanel, recoveryPanel } from './nextUI'
import { conversionReview } from './education'
import { birthCommitment, peopleOverview, housingComparison, nextShift, restPanel, porterWarning } from './peopleUI'
import { bonus, growthPanel } from './growth'
import {careerPanel} from './careers'
import {fittingPanel} from './fittings'
import { assignmentAvailability } from './assignments'
import { actionLabel } from './assignmentSuggestions'
import { outpostRange } from './frontier'
import { renewalSeconds } from './regions'
import { walkingSeconds } from './gates'
import { maxEnergy, restCoverage, sleepTicks, unavailable } from './energy'
import './inspectors.css'
import { type World, type Entity, type Good, type DotType, live } from './model'
import {
  divineWork,
  miningTech,
  numerals as ranks,
  goods,
  colors,
  spawnIron,
  spawnMana,
  workRates,
  speeds,
  processors,
  schools,
} from './data'
import { availableWorker, workRate, capacity, canRekindle, canSurvey, canMine } from './economy'
import { canAttend, canEnroll, specialistType, slots, courses } from './education'
import {
  dotName, fieldNames, isWingSeat, militaryCourses, militaryEffect, militaryNames, militaryTitles, stationOf,
} from './military'
import { casterPanel, wingRoster, wingStaffing, wingSupplies, wingTransfers } from './outpostPanels'
import { manaFlow } from './progression'
import { activePrayer, faithClassName, faithCourses, manaCap, prayerDiscounts } from './faith'
import { godReason } from './focus'
import { spawnStatus } from './sim'
import { deletionPlan } from './displacement'
import { action, attr, btn, esc, focus, go, icon, nav } from './ui'
import { unitIssue, unitRoster, unitStatus } from './units'
import { divineControls } from './divineUI'
import {
  energyMeter,
  glyph,
  roles,
  description,
  cargo,
  manifest,
  meter,
  locate,
  roster,
  details,
  dotDetails,
  title,
} from './inspectorParts'
import { projectSummary, researchTeam } from './projectPanels'
import { school, schoolSwitch, enrollment, output, queueControl, schoolResearch, scientistCurriculum } from './trainingPanels'
import { batch, construction, dedication, improvements, processor, storehouse } from './industryPanels'
export { glyph, cargo, material } from './inspectorParts'
export { projectList } from './projectPanels'
export { stock, buildList } from './industryPanels'

export const inspectorTitles: Record<string, string> = {
  clearPlan: 'Clear assignment',
  demolish: 'Delete Building',
  dedication: 'Dedicate storehouse',
  specialize: 'Specialize Science Hall',
  batch: 'Transmutation',
  enroll: 'Choose a student',
  courses: 'Choose a course',
  wing: 'Join Military Faith Outpost',
}
export function inspectorPanel(w: World, panel: string, id: string, candidate?: string, seat?: number) {
  const b = w.entities[id]
  if (!b) return
  switch (panel) {
    case 'clearPlan': {
      const plan = b.assignment
      if (!plan) return details(b)
      return `<div class="card"><h3>Clear the assignment for ${esc(b.name)}?</h3>
        <p>This removes all ${plan.actions.length} assigned actions. Regular duties and school eligibility resume. Cargo and training progress are kept.</p>
        <div class="row">${btn('Keep assignment', 'prev')}${btn('Confirm clear', 'clearAssignment', {
          actor: id, expectedRevision: plan.revision, confirm: true,
        }, 'danger')}</div></div>`
    }
    case 'demolish': {
      const affected = roster(w).filter((d) => d.assignment?.actions.some((a) =>
        ('post' in a && a.post === id) || ('source' in a && a.source === id) || ('target' in a && a.target === id)))
      const { issue } = deletionPlan(w, b)
      const relocation = b.type === 'house' ? 'Residents move to open beds. The Temple shelters anyone still waiting and gives them priority for new beds.' :
        schools[b.type] ? 'Students transfer to another school of this type or get first priority for a seat. Class progress is saved.' :
        b.type === 'hall' ? 'Scientists transfer to another hall, preferring the same specialization, or get first priority for a seat. Shared research progress is saved.' :
        b.type === 'station' ? 'Soldiers and Faith dots transfer to compatible seats or get first priority when seats open.' : ''
      return `<div class="card"><h3>${b.built ? 'Delete' : 'Cancel construction of'} ${esc(b.name)}?</h3>
        ${relocation && b.built ? '<p>' + relocation + '</p>' : ''}
        ${affected.length ? '<p class="warn">These dots will need a replacement target in their assignment · ' +
          affected.map((d) => esc(dotName(w, d))).join(', ') + '</p>' : ''}
        <p>Stock and unused supplies move to storage. Spent materials are lost. Work and queues at this building are canceled.</p>
        ${issue ? '<p class="warn" role="alert">' + esc(issue) + '</p>' : ''}
        <div class="row">${btn('Cancel', 'prev')}${btn('Confirm deletion', 'deleteBuilding', { target: id, confirm: true }, 'danger', !!issue)}</div></div>`
    }
    case 'wing':
      if (b.type === 'station' && seat !== undefined && isWingSeat(seat)) return wingStaffing(w, b, seat, candidate)
      return ''
    case 'dedication':
      return dedication(b, candidate as Good | undefined,w)
    case 'specialize':
      return improvements(w, b, candidate)
    case 'batch':
      return batch(w, b, candidate as Good)
    case 'enroll':
    case 'courses':
      return enrollment(w, b, candidate, seat)
  }
}

function surveyReport(w: World, e: Entity, actor: Entity) {
  const home = w.entities[w.factions.p.temple]
  const dot = actor.kind === 'dot' && actor.dotType === 'worker' ? actor :
    live(w, 'p').find(d => d.kind === 'dot' && d.dotType === 'worker')
  const renewal = renewalSeconds(e)
  const rate = 60 / renewal
  const refill = '<small>' + (e.favoredSeam ? 'Favored seam · ' : '') + 'Renews 1 every ' + renewal + 's · ' + rate + ' units/min</small>'
  if (!dot) return refill + '<small>Spawn a worker for hauling estimates.</small>'
  const load = capacity(w, dot)
  const mining = load / workRate(w, dot, 'mining')
  const out = walkingSeconds(w, { ...dot, x: home.x, y: home.y }, e, 55, dot.r + e.r + 1)
  const back = walkingSeconds(w, { ...dot, x: e.x, y: e.y }, home, 55, dot.r + home.r + 1,
    w.tick + (out + mining) * 20)
  const carried = load * 60 / (out + back + mining)
  return refill + '<small>' + esc(dot.name) + ' · Temple round trip ~' + Math.ceil(out + back) +
    's travel + ' + Math.ceil(mining) + 's to mine ' + load + '. Up to ' + carried.toFixed(1) +
    '/min now, ~' + Math.min(rate, carried).toFixed(1) + '/min sustained before rest.</small>'
}

function deposit(w: World, e: Entity, actor: Entity) {
  const g = w.entities[w.factions.p.god],
    target = e.id,
    code = e.type as Good
  const mining = canMine(w, e),
    surveying = g.task?.kind === 'survey' && g.task.target === e.id
  const unlock = miningTech[code]
  const locked = unlock && !w.factions.p.levels[unlock]
  const worker = availableWorker(actor)
  return `<div class="inspect-grid"><section><h3>${e.surveyed ? 'Surveyed' : 'Unsurveyed'} deposit</h3>
    <strong style="color:${colors[code]}">${goods[code]}</strong>
    <p>${code === 'N' ? 'Rare black diamond · Cannot be mined' : e.surveyed ? e.stock + ' of ' + e.cap + ' units remaining' : 'Survey to reveal the reserves.'}</p>
    ${e.surveyed && code !== 'N' ? surveyReport(w, e, actor) : ''}
    ${locate(e)}</section>
    <section><h3>Extraction</h3>
    ${surveying ? '<strong>Survey in progress</strong>' + meter(g.task?.progress || 0, divineWork.surveySeconds) : !canSurvey(w, e) ? action('Eye', 'Survey with God', 'survey', { target }, 'primary') + '<small>' + divineWork.surveySeconds + ' seconds · ' + divineWork.survey + ' mana plus travel</small>' : ''}
    ${
      !mining
        ? `<div class="row">${action('Navigation', 'Mine with God', 'mine', { target }, 'primary')}${worker ? btn('Mine with ' + actor.name, 'mine', { actor: actor.id, target }) : ''}</div>
      <p>God and workers can mine automatically. God mines ${divineWork.miningRate} units per second for ${divineWork.miningPerUnit} mana each.</p>`
        : locked
          ? '<p>Requires ' + unlock + ' extraction.</p>' + go('Atom', 'View research', 'research')
          : ''
    }
    </section></div>`
}

function manaStatus(w: World) {
  const f = w.factions.p
  const cap = manaCap(f)
  const { generated, work, gates, net } = manaFlow(w)
  const { mana, cooldown } = prayerDiscounts(w)
  return `<strong>${Math.floor(f.charge)} / ${cap} mana · ${net > 0 ? '+' : ''}${net}/s net</strong>
    ${meter(f.charge, cap)}${manaReserve(w)}
    <small>Prayer +${generated}/s · Work ${work ? '−' + work : 0}/s${gates ? ' · Gates −' + gates + '/s' : ''}</small>
    ${mana ? '<small class="good">Intercession · ' + mana + '% less mana per spell</small>' : ''}
    ${cooldown ? '<small class="good">Sacred Rhythm · ' + cooldown + '% shorter spell cooldowns</small>' : ''}`
}

function learnedCourses(d: Entity) {
  if (d.dotType === 'military') return militaryCourses.map((course) => {
    const rank = d.militaryRanks?.[course]
    return rank ? `<small class="good">${militaryNames[course]} ${ranks[rank - 1]} · ${militaryEffect(course, rank)}</small>` : ''
  }).join('')
  if (d.dotType !== 'faith') return (d.courses ?? []).map((c) => '<small>' + courses[c] + '</small>').join('')
  return faithCourses.map((course) => {
    const rank = d.faithRanks?.[course]
    return rank ? '<small class="good">' + esc(faithClassName(course, rank)) + '</small>' : ''
  }).join('')
}

function assignmentControls(w: World, d: Entity) {
  const plan = d.assignment
  const reason = assignmentAvailability(w, d)
  const edit = btn(plan ? 'Edit' : 'Assignment', 'assignment', { actor: d.id }, 'primary', !!reason)
  const hint = reason ? '<small>' + esc(reason) + '</small>' : ''
  if (!plan) return '<div class="row">' + edit + hint + '</div>'
  const active = plan.actions.find((a) => a.id === plan.activeActionId)
  const missing = plan.actions.some((a) => a.missing)
  const done = plan.actions.every((a) => a.completed)
  return `<h3>Assignment · ${plan.actions.length}/10 actions · ${plan.radius} units</h3>
    ${active ? '<small>' + esc(actionLabel(w, active)) + '</small>' : ''}
    ${missing ? '<small class="warn">Missing target · Edit to choose a replacement.</small>' : ''}
    ${done ? '<small class="good">All actions complete</small>' : ''}
    <small>School is paused while assigned.</small>
    <div class="row">${btn('View area', 'viewAssignment', { actor: d.id })}${edit}
      ${btn('Clear', 'panel', { panel: 'clearPlan', id: d.id }, '', !!reason)}</div>${hint}`
}

function unit(w: World, e: Entity) {
  const f = w.factions.p,
    god = e.kind === 'god',
    worker = e.dotType === 'worker' && !e.post,
    actor = e.id
  const { blocked, autoBlocked, near, iron, duration, remaining } = spawnStatus(w)
  const returning = e.task?.kind === 'rekindle'
  const wing = stationOf(w, e)
  const waiting = f.displaced
  const role = wing ? 'Faith Military' : e.dotType === 'military' ? militaryTitles[e.level - 1] : title(e.dotType)
  const status = `<section><h3>${god ? 'Divine work' : role + ' · Level ' + ranks[e.level - 1]}</h3>
    <strong>${esc(output(w, e))}</strong>
    ${waiting?.homes.includes(e.id) ? '<small class="warn">Sheltering at the Temple · Priority for a bed</small>' : ''}
    ${waiting?.jobs.some((job) => job.dot === e.id) ? '<small class="warn">Priority for a replacement post</small>' : ''}
    ${waiting?.classes.includes(e.id) ? '<small class="warn">Priority to resume class</small>' : ''}
    ${god ? `<p>${esc(godReason(w) || 'God helps build marked sites automatically. Your orders take priority.')}</p><small>${divineWork.miningRate}× mining · ${divineWork.constructionRate}× construction</small>` : worker ? `<p>${Number((workRates[f.levels.efficiency || 0] * bonus(e, 'mining')).toFixed(3))}× mining · ${Number((speeds[f.levels.movement || 0] * bonus(e, 'movement')).toFixed(3))}× movement</p>` : ''}
    ${god ? '' : energyMeter(e, w) + (e.infinite ? '' : `<small>${Math.ceil((e.energy ?? maxEnergy(e, w)) / 20)} / ${maxEnergy(e, w) / 20}s of activity · Sleep ${sleepTicks(e,w) / 20}s</small>
    ${nextShift(w, e)}
    ${restCoverage(w).covered.has(e.id) ? '' : '<small class="warn">Home lacks rest service · +25% sleep</small>'}
    <div class="row">${nav('Home · ' + w.entities[e.home].name, 'inspect', e.home)}</div>`)}
    ${god ? '' : assignmentControls(w, e)}
    ${divineControls(w, e)}
    ${wing ? casterPanel(w, e, true) : e.fieldSpells?.length ? '<small>Field magic · ' + e.fieldSpells.map((id) => fieldNames[id]).join(' · ') + '</small>' : ''}
    ${learnedCourses(e)}
    <div class="row">${locate(e)}${action('Star', 'Follow', 'follow', { id: e.id })}
    ${god && (e.task?.kind !== 'hold' || e.task.resumeAt) ? btn('Stop', 'hold', { actor }, '', returning) : ''}
    ${(god ? e.task?.manual : availableWorker(e)) ? btn('Auto', 'auto', { actor }, '', returning) : ''}</div>
    ${
      god || worker
        ? `<small>Cargo ${cargo(e)}/${capacity(w, e)} · ${manifest(e.inv)}</small>
    ${cargo(e) && !e.assignment && !unavailable(e) ? btn('Return and unload', 'unload', { actor }) : ''}`
        : ''
    }</section>`
  if (god)
    return `<div class="inspect-grid">${status}<section>
    <h3>Spawn a worker</h3><strong>${spawnIron} iron ingots · ${spawnMana} mana · ${duration}s cooldown</strong>
    ${birthCommitment(w, false)}
    <small>${iron} ingots available · ${near ? 'Cargo and settlement' : 'Cargo only outside temple range'}</small>
    ${remaining ? meter(duration * 20 - remaining, duration * 20) : ''}
    <div class="row">${btn('Spawn dot', 'birth', { target: e.id }, 'primary', !!blocked)}
    <button role="switch" aria-checked="${f.autoSpawn}" ${attr('autoSpawn', { enabled: !f.autoSpawn })}>Auto-spawn · ${f.autoSpawn ? 'On' : 'Off'}</button></div>
    <small>${esc(blocked || (f.autoSpawn && autoBlocked) || 'Ready to spawn')}</small></section>
    ${nextPanel(w)}${recoveryPanel(w)}<section><h3>Mana</h3>${manaStatus(w)}
    <h4>Work costs</h4>
    <small>Flight ${divineWork.flightPerSecond}/s · Building ${divineWork.constructionPerSecond}/s</small>
    <small>Mining ${divineWork.miningPerUnit * divineWork.miningRate}/s · Surveying ${divineWork.survey / divineWork.surveySeconds}/s</small>
    <small>${divineWork.transfer} mana per pickup or delivery</small>
    ${f.kindling ? '<p>' + Math.ceil(f.kindling) + ' starter mana for nearby iron and your first dot.</p>' : ''}
    <div class="row">${nav('Temple prayer', 'inspect', f.temple)}${canRekindle(w) ? btn('Rekindle', 'rekindle') : ''}</div>
    <div class="row">${go('Boxes', 'Find resources', 'stock')}${go('Sparkles', 'Spellbook', 'spells')}</div></section></div>`
  const posts = live(w, 'p').filter(
    (b) => !unavailable(e) && slots(w, b) && !schools[b.type] && (worker || specialistType(b) === e.dotType),
  )
  const training = e.post && schools[w.entities[e.post].type]
  const academies = canEnroll(e) ? live(w, 'p').filter((b) => b.built && canAttend(e, b)) : []
  const queue = queueControl(w, e)
  const trainingOptions = academies.map((b) => btn(b.name, 'panel', { panel: 'courses', id: b.id, candidate: e.id })).join('')
  return `<div class="inspect-grid">${status}
    <section><h3>${e.post ? 'Current post' : 'Available posts'}</h3>
      <div class="row">${
        e.assignment && !worker
          ? (e.post ? details(w.entities[e.post]) : '') + '<small>Edit the assignment to change posts.</small>'
          : e.post
          ? details(w.entities[e.post]) +
            btn(
              training ? 'Pause training' : 'Release',
              'release',
              { actor },
              '',
              !canEnroll(e),
            )
          : posts.map((b) => btn(b.name, 'panel', { panel: 'assign', id: b.id, candidate: e.id })).join('') ||
            (unavailable(e) ? '<p>Available after sleep.</p>' : '<p>No compatible posts.</p>')
      }</div>
      ${wing && e.post !== wing.id ? '<div class="row">Reserved seat · ' + details(wing) + '</div>' : ''}
      <small>${training ? 'Pausing training preserves progress in the current course.' : worker ? 'Choosing a specialist role is permanent.' : 'This dot keeps its specialization when released.'}</small>
      ${e.assignment && worker ? '<small class="warn">Converting this worker will permanently delete the assignment.</small>' : ''}
      ${wingTransfers(w, e)}
      ${!training && (queue || trainingOptions) ? '<h3>Training</h3><div class="row">' + queue + trainingOptions + '</div>' : ''}
      ${queue ? '<small>Bumped dots keep working until an automatic seat opens, even if their school hasn’t been built yet.</small>' : ''}
      ${e.dotType === 'scientist' ? scientistCurriculum(w, e) : ''}
    </section>
    ${growthPanel(e)}
    <section><h3>Record</h3>
      <div class="slider"><input id="rename" aria-label="Dot name" value="${esc(e.name)}" maxlength="36">${btn('Rename', 'rename', { target: e.id })}</div>
      ${e.history.map((h) => '<small>' + esc(h) + '</small>').join('')}</section></div>`
}

function unitOrders(w: World, station: Entity) {
  const members = unitRoster(w, station)
  const issue = unitIssue(w, station, members)
  const actor = station.id
  const deployed = station.unitOrder || members.some((d) => d.patrol)
  const patrol = w.factions.p.levels.patrol
    ? btn('Set patrol route', 'aim', { type: 'patrol', actor }, '', !!issue)
    : go('Atom', 'Research patrols', 'research')
  return `<strong>Military unit · ${unitStatus(w, station, members)}</strong>
    <p>Tap open ground to move the whole unit. Soldiers and attached Faith dots hold there until recalled.</p>
    <div class="row">${btn('Command unit', 'commandUnit', { id: actor }, 'primary', !!issue)}
      ${deployed ? btn('Recall unit', 'recall', { actor }) : ''}
      ${members.length ? action('LocateFixed', 'Follow unit', 'follow', { id: members[0].id }) : ''}
      ${patrol}</div>`
}

function institution(w: World, e: Entity) {
  const role = specialistType(e)!,
    list = roster(w).filter((d) => d.dotType === role &&
      (d.post === e.id || (d.training?.reserved && d.training.post === e.id))),
    count = slots(w, e)
  const prayer = role === 'faith'
  const active = prayer ? activePrayer(w) : []
  const substitutes = active.filter((d) => w.entities[d.id] !== d)
  const station = e.type === 'station'
  const seats = Array.from({ length: count }, (_, seat) => {
    const d = list.find((x) => (x.post === e.id ? x.seat : x.training?.seat) === seat)
    if (d && d.post !== e.id) return `<div class="seat">${dotDetails(w, d)}<small>Reserved during training</small></div>`
    return d
      ? `<div class="seat"><div>${dotDetails(w, d)}<small>${esc(output(w, d))}</small></div>
        <div class="row">${queueControl(w, d)}
        ${!d.assignment && role === 'scientist' ? btn(d.override ? 'Override' : 'Project', 'panel', { panel: 'research', id: e.id, seat }) : ''}
        ${d.assignment ? btn('View area', 'viewAssignment', { actor: d.id }) : btn('Release', 'release', { actor: d.id }, '', !canEnroll(d))}</div></div>`
      : btn(
          'Assign ' + (prayer ? 'prayer' : role) + ' · ' + (seat + 1),
          'panel',
          { panel: 'assign', id: e.id, seat },
          'open-seat',
        )
  })
  return `<div class="catalog"><div class="inspect-grid"><section><h3>${prayer ? 'Main temple' : esc(e.name)}</h3>
    ${prayer ? manaStatus(w) + '<small>Active worshippers · ' + active.length + '</small>' : ''}
    ${substitutes.map((d) => '<div class="row"><small>Covering seat ' + (d.seat! + 1) + '</small>' +
      dotDetails(w, d) + '<small>' + esc(output(w, d)) + '</small></div>').join('')}
    ${prayer && w.factions.p.displaced?.homes.length ?
      '<h4>Temporary shelter · Priority for beds</h4><div class="row">' +
        w.factions.p.displaced.homes.map((id) => dotDetails(w, w.entities[id])).join('') + '</div>' : ''}
    ${prayer ? divineControls(w, e) : station
      ? unitOrders(w, e) : '<p>' + description[e.type] + '</p>'}
    <div class="row">${locate(e)}${prayer ? go('Boxes', 'Stores · ' + cargo(e) + '/40', 'stock') : ''}
      ${station ? go('Shield', 'Plan expedition', 'ruins') + schoolResearch('outpost') : ''}</div>
    ${station ? wingSupplies(w, e) : e.type === 'hall' ? researchTeam(w, e) : ''}</section>
    <section><h3>${prayer ? 'Prayer seats' : station ? 'Military garrison' : 'Staff'} · ${list.length}/${count}</h3><div class="seats">${seats.join('')}</div></section>
    ${station ? wingRoster(w, e) : '<section>' + projectSummary(w, e) + '</section>'}
    ${prayer ? nextPanel(w) + recoveryPanel(w) : ''}
  </div>${improvements(w, e)}</div>`
}
export function staffing(w: World, b: Entity, candidate?: string, seat?: number) {
  if (b.type === 'station' && seat !== undefined && isWingSeat(seat)) return wingStaffing(w, b, seat, candidate)
  const role = specialistType(b)!,
    dots = roster(w)
  if (dots.filter((d) => d.post === b.id && d.dotType === role).length >= slots(w, b))
    return '<p>All positions are occupied. Release a specialist to open a position.</p>' + details(b)
  const eligible = dots.filter((d) => !unavailable(d) && !d.post && (d.dotType === 'worker' || (!d.assignment && d.dotType === role)))
  const header = `<h3>${esc(b.name)} · ${title(role)}</h3><p>${description[b.type]}</p>`
  if (candidate) {
    const dot = eligible.find((d) => d.id === candidate)
    if (!dot) return '<p>This dot is no longer available.</p>' + details(b)
    const convert = dot.dotType === 'worker'
    const review = convert ? conversionReview(w, dot, b, seat) : undefined
    return (
      header +
      `<div class="card"><h4>${icon(roles[role])} ${esc(dotName(w, dot))} → ${title(role)}</h4>
      <p>${convert ? 'This permanently replaces the worker’s level, specialization and trade courses with a level I specialist. Personal growth, AP, energy and sleep upgrades carry over. Training takes 15s at the new post.' : 'This specialist will return to duty.'}</p>
      ${porterWarning(w, dot)}
      ${review ? '<small>' + esc(review.message) + '</small>' : ''}
      ${review?.vacancy ? nav('Review delivery vacancy', 'inspect', review.vacancy) : ''}
      ${dot.assignment ? `<p class="warn" role="alert"><strong>This dot has an active assignment.</strong>
        Converting ${esc(dotName(w, dot))} permanently deletes the assignment and all ${dot.assignment.actions.length} assigned actions.</p>` : ''}
      <div class="row">${btn(dot.assignment ? 'Keep assignment' : 'Cancel', 'prev')}
      ${btn(dot.assignment ? 'Convert & delete assignment' : convert ? 'Confirm permanent change' : 'Assign to post',
        'assign', { target: b.id, actor: dot.id, seat, confirm: true, consent: review?.consent, confirmAssignment: dot.assignment?.revision },
        dot.assignment ? 'danger' : 'primary')}</div></div>`
    )
  }
  return (
    header +
    (eligible.length
      ? eligible
          .map(
            (d) => `<div class="card between">
    <div><h4>${icon(roles[d.dotType])}${esc(dotName(w, d))} · ${title(d.dotType)}</h4><small>${esc(d.status)}</small></div>
    <div class="row">${btn('Choose ' + dotName(w, d), 'panel', { panel: 'convert', id: b.id, candidate: d.id, seat })}${queueControl(w, d)}</div></div>`,
          )
          .join('')
      : '<p>Spawn a new worker or release a compatible specialist first.</p>' +
        nav('View God', 'inspect', w.factions.p.god))
  )
}

function frontierPanel(w: World, e: Entity) {
  if (!e.beacon || !e.defeated) return ''
  const existing = live(w, 'p').find(b => b.frontier?.beacon === e.id)
  if (existing) return '<h3>Frontier base</h3>' + details(existing)
  const base = { type: 'storehouse', beacon: e.id }
  return '<h3>Frontier base</h3><p>One per beacon, within ' + outpostRange +
    ' units and outside Temple range. 8 iron, 2 copper · Builder II · 135s. Deliver 1 iron every 120s for service.</p>' +
    (w.factions.p.levels.storage ?
      '<div class="row">' + btn('Place Waystation', 'aim', { ...base, fit: 'waystation' }) +
      btn('Place Exchange Depot', 'aim', { ...base, fit: 'depot' }) + '</div>' :
      '<small>Research Storehouse capacity I first.</small>')
}

function housingPanel(w: World, e: Entity) {
  const { covered, loads } = restCoverage(w)
  const residents = roster(w).filter(d => d.home === e.id)
  const delayed = residents.filter(d => !d.infinite && !covered.has(d.id)).length
  return '<h3>' + (e.upgraded ? 12 : 6) + ' beds</h3>' +
    (e.fit === 'retreat' ? '<small>Rest service · ' + (loads.get(e.id) ?? 0) + '/12</small>' : '') +
    (delayed ? '<small class="warn">' + delayed + ' without service · +25% sleep. Build a Retreat or Waystation within 150 units.</small>' : '') +
    '<div class="row">' + residents.map(d => dotDetails(w, d)).join('') + '</div>' + locate(e) + housingComparison(w, e) + improvements(w, e)
}

export function inspect(w: World, e: Entity, actor: Entity) {
  if (e.kind === 'resource') return deposit(w, e, actor) + (e.type==='N'?nav('The Crucible','work'):'')
  if (e.kind === 'god' || e.kind === 'dot') return unit(w, e)+(e.kind==='dot'?careerPanel(w,e):'')
  if (e.kind === 'landmark')
    return nav('The Great Work','work') + `<h3>Landmark</h3><p>${e.type === 'ruin' ? 'The remains of an abandoned temple.' : 'A temple belonging to another civilization.'}</p>${divineControls(w, e)}${locate(e)}${frontierPanel(w, e)}`
  const deletion = e.type === 'temple' || e.owner !== 'p' || e.dead ? '' :
    '<hr>' + btn('Delete Building', 'panel', { panel: 'demolish', id: e.id }, 'danger')
  if (!e.built) return construction(w, e, actor) + (schools[e.type] ? schoolSwitch(e) : '') + deletion
  let body = ''
  if (processors[e.type]) body = processor(w, e, actor)
  else if (schools[e.type]) body = school(w, e)
  else if (e.type === 'storehouse') body = storehouse(w, e, actor)
  else if (e.type === 'house') body = housingPanel(w, e)
  else body = institution(w, e)
  return (e.upgrading ? construction(w, e, actor) + '<hr>' : '') + (e.type==='temple'?nav('The Great Work','work'):'') + body + restPanel(w,e) + fittingPanel(w,e) + (e.type==='storehouse'?nav('Supply network','network'):'') + deletion
}
export function people(w: World) {
  const all = roster(w)
  return peopleOverview(w) + (Object.keys(roles) as DotType[])
    .map((role) => {
      const group = all.filter((d) => d.dotType === role)
      return `<div class="card"><h4>${icon(roles[role])}${title(role)} · ${group.length}</h4>
      ${group.map((d) => `<div class="between">
        <div>${dotDetails(w, d)}<small>${!d.seated && d.dotType !== 'military' ? 'Level ' + ranks[d.level - 1] + ' · ' : ''}${esc(output(w, d))}</small>${energyMeter(d, w)}</div>
        <div class="row">${queueControl(w, d)}${focus('Locate', d.id)}</div></div>`).join('')}</div>`
    })
    .join('')
}
