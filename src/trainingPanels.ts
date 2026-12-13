import { type Entity, type World } from './model'
import { schools, numerals as ranks } from './data'
import { faithMana, faithPonder, faithTeaching, isFaithCourse, schoolReduction } from './faith'
import { faith as teachings } from './curriculum'
import { projects, queueInfo, scientistProject } from './progression'
import {
  canAttend, canEnroll, courseName, energyCourses, faithSchoolCourses, slots, trainingIssue, trainingSeconds,
  trainingFraction, workerCourses,
} from './education'
import { details, title, roster, meter, description, roles, locate } from './inspectorParts'
import { action, attr, btn, esc, icon, go } from './ui'
import { improvements } from './industryPanels'

export function queueControl(w: World, dot: Entity) {
  const { eligible, position } = queueInfo(w, dot)
  if (!position && !eligible) return ''
  return `<span class="school-queue" role="group" aria-label="Training for ${esc(dot.name)}">
    ${position ? '<small>School queue · #' + position + '</small>' : ''}
    ${btn(position ? 'Undo' : 'Bump in school queue', 'schoolQueue', { actor: dot.id, enabled: !position })}
  </span>`
}

export function schoolSwitch(b: Entity) {
  return `<button role="switch" aria-checked="${!!b.autoAssign}" ${attr('schoolAuto', { target: b.id, enabled: !b.autoAssign })}>Auto-assign students · ${b.autoAssign ? 'On' : 'Off'}</button>`
}

// Show exact course lengths (including 10.5s at tuition I) before starting.
// Round an active countdown up without adding a second for floating-point noise.
function timeLeft(seconds: number, fraction: number) {
  return Math.min(seconds, Math.max(1, Math.ceil((1 - fraction) * seconds - 1e-9)))
}

export function output(w: World, d: Entity) {
  if (d.rest !== undefined)
    return d.rest < 0 ? d.status : 'Sleeping · ' + Math.ceil(d.rest / 20) + 's left'
  if (d.conversion && d.status === 'Training') return 'Training · ' + Math.ceil(d.conversion / 20) + 's left'
  if (!d.seated || !d.post) return d.status
  const rank = 'Level ' + ranks[d.level - 1]
  const post = w.entities[d.post]
  if (schools[post.type] && d.training) {
    const left = timeLeft(trainingSeconds(d, post, d.training.course, w), trainingFraction(d))
    return courseName(d, d.training.course) + ' · ' + left + 's left'
  }
  if (d.dotType === 'faith')
    return rank + ' · +' + faithMana(d) + ' mana/s · +' + faithPonder(d) + ' pondering/s'
  if (d.dotType === 'scientist') {
    const id = scientistProject(w, d)
    const name = id && projects(w, 'research', post).find((item) => item.id === id)?.name
    return rank + ' · ' + (name || 'Waiting for an eligible project')
  }
  return d.status
}

const ponderUpgrades = () => action('Sparkles', 'Ponder upgrades', 'panel', { panel: 'ponder', candidate: 'faithSchool' })

function schoolBlessings(w: World) {
  const { levels } = w.factions.p
  const unlocked = (id: string) => {
    const tier = levels[id]
    if (!tier) return ''
    return teachings[id].name + (teachings[id].costs.length > 1 ? ' ' + ranks[tier - 1] : '')
  }
  const blessings = ['sacredHalls', 'instruction'].map(unlocked).filter(Boolean)
  const classes = faithSchoolCourses.filter((course) => course !== 'level')
    .map((course) => unlocked(faithTeaching(course))).filter(Boolean)
  return `${blessings.length ? '<small class="good">' + blessings.join(' · ') + '</small>' : ''}
    <small>${classes.length ? 'Unlocked classes · ' + classes.join(', ') : 'Only role training is available.'}</small>`
}

export function school(w: World, b: Entity) {
  const list = roster(w).filter((d) => d.post === b.id)
  const seats = slots(w, b)
  const speed = schoolReduction(w, b)
  const faith = b.type === 'faithSchool'
  const rows = Array.from({ length: seats }, (_, seat) => {
    const d = list.find((d) => d.seat === seat)
    if (!d) return btn('Enroll · ' + (seat + 1), 'panel', { panel: 'enroll', id: b.id, seat }, 'open-seat')
    return `<div class="seat"><div>${details(d)}<small>${esc(output(w, d))}</small>
        ${d.training?.reason ? '<small class="good">' + esc(d.training.reason) + '</small>' : ''}
        ${meter(trainingFraction(d), 1)}</div>
        ${btn('Pause training', 'release', { actor: d.id }, '', !canEnroll(d))}</div>`
  })
  return `<div class="catalog"><div class="inspect-grid"><section>
    <h3>${title(schools[b.type])} education</h3>
    <p>${description[b.type]}</p>
    ${faith ? schoolBlessings(w) : ''}
    ${b.type === 'workerSchool' ? '<small>Master both skills to unlock infinite energy.</small>' : ''}
    <small>${speed ? speed + '% shorter classes' : 'Standard class duration'}</small>
    <div class="row">${schoolSwitch(b)}${locate(b)}${faith ? ponderUpgrades() : go('Atom', 'Research upgrades', 'research')}</div>
    <small>${b.autoAssign ? 'Bumped dots go first. Other seats go to dots who can unblock work or advance their skills.' + (b.type === 'workerSchool' ? ' Spare seats offer energy and sleep training.' : '') : 'Enroll dots manually in open seats.'}</small>
    </section><section><h3>Students · ${list.length}/${seats}</h3><div class="seats">${rows.join('')}</div>
    <small>Students stop working during class. Graduates return to their previous post if available.</small>
    </section></div>${faith ? '' : improvements(w, b)}</div>`
}

export function enrollment(w: World, b: Entity, candidate?: string, seat?: number) {
  const students = roster(w).filter(
    (d) => canAttend(d, b) && canEnroll(d) && !(d.post && schools[w.entities[d.post].type]),
  )
  if (candidate) {
    const d = students.find((d) => d.id === candidate)
    if (!d) return '<p>This dot is unavailable for study.</p>' + details(b)
    const faith = b.type === 'faithSchool'
    const choices = faith ? faithSchoolCourses : b.type !== 'workerSchool' ? ['level'] :
      d.dotType === 'worker' ? workerCourses : energyCourses
    return `<h3>${esc(d.name)} · ${title(d.dotType)} ${ranks[d.level - 1]}</h3>
    <p>Work pauses while this dot studies. Pausing a course saves progress until the student starts a different course.</p>
    ${faith ? `<div class="row">${ponderUpgrades()}<small>Unlock each tier at the Temple, then train each worshipper here.</small></div>` : ''}
    <div class="plans">${choices
      .map((course) => {
        const blocked = trainingIssue(w, d, b, course)
        const resume = d.training?.course === course
        const fraction = resume ? trainingFraction(d) : 0
        const duration = timeLeft(trainingSeconds(d, b, course, w), fraction)
        const learned = isFaithCourse(course) ? d.faithRanks?.[course]
          : course === 'energy' ? d.energyRank : course === 'sleep' ? d.sleepRank : undefined
        const futureClass = faith && course !== 'level' && (course === 'infinite'
          ? !d.infinite : (learned ?? 0) < teachings[faithTeaching(course)].costs.length)
        return `<div class="card"><h4>${course === 'level' && d.level < 4 ? 'Advance to level ' + ranks[d.level] : esc(courseName(d, course))}</h4>
        ${learned ? '<small class="good">Learned tier ' + ranks[learned - 1] + '</small>' : ''}
        ${
          blocked
            ? `<small>${esc(blocked)}</small>${futureClass ? '<small>' + duration + 's of training</small>' : ''}`
            : `
        ${resume ? meter(fraction, 1) : d.training ? '<p class="warn">Starting this course clears saved progress in ' + esc(courseName(d, d.training.course)) + '.</p>' : ''}
        <div class="row">${btn((resume ? 'Resume' : 'Enroll') + ' · ' + duration + 's', 'assign', { actor: d.id, target: b.id, seat, course }, 'primary')}</div>`
        }</div>`
      })
      .join('')}</div>`
  }
  return (
    `<h3>${esc(b.name)}</h3>` +
    (students
      .map(
        (d) => `<div class="card between">
    <div><h4>${icon(roles[d.dotType])}${esc(d.name)} · ${ranks[d.level - 1]}</h4><small>${esc(output(w, d))}</small></div>
    <div class="row">${btn('Choose ' + d.name, 'panel', { panel: 'courses', id: b.id, candidate: d.id, seat })}${queueControl(w, d)}</div></div>`,
      )
      .join('') ||
      (b.type === 'workerSchool'
        ? '<p>No dots available. Spawn a worker or wait for a dot to become available.</p>'
        : `<p>No available ${schools[b.type]} dots. Convert a worker at a matching post first.</p>`))
  )
}
