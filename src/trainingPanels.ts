import { type Entity, type World } from './model'
import { schools, numerals as ranks } from './data'
import { faithMana, faithPonder, faithTeaching, isFaithCourse, schoolReduction } from './faith'
import { faith as teachings, science } from './curriculum'
import { queueInfo, teamPreview } from './progression'
import { projectName } from './projectQueue'
import { isScientistCourse, notesCap, researchBoost, scientistCourses, scientistEffects, scientistNames } from './university'
import {
  canAttend, canEnroll, courseName, energyCourses, faithSchoolCourses, slots, trainingIssue, trainingSeconds,
  trainingFraction, workerCourses, militarySchoolCourses, universityCourses,
} from './education'
import { details, dotDetails, title, roster, meter, description, roles, locate } from './inspectorParts'
import {
  dotName, fieldCooldown, fieldCosts, fieldEffect, fieldNames, fieldUnlock, isFieldCourse, isMilitaryCourse, militaryTitles,
  soldierStats, stationOf,
} from './military'
import { action, attr, btn, esc, icon } from './ui'
import { improvements } from './industryPanels'

export function queueControl(w: World, dot: Entity) {
  const { eligible, position } = queueInfo(w, dot)
  if (!position && !eligible) return ''
  return `<span class="school-queue" role="group" aria-label="Training for ${esc(dotName(w, dot))}">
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
    return courseName(d, d.training.course, w) + ' · ' + left + 's left'
  }
  if (d.dotType === 'faith' && post.type === 'temple')
    return rank + ' · +' + faithMana(d) + ' mana/s · +' + faithPonder(d) + ' pondering/s'
  if (d.dotType === 'military') return militaryTitles[d.level - 1] + ' ' + ranks[d.level - 1] + ' · ' + d.status
  if (d.dotType === 'scientist') {
    const work = teamPreview(w, post).find((entry) => entry.dot.id === d.id)
    if (work?.project) return rank + ' · ' + researchOutput(w, work)
    return rank + ' · ' + (d.assignment ? d.status : 'Waiting for an eligible project')
  }
  return d.status
}

export function researchOutput(w: World, work: ReturnType<typeof teamPreview>[number]) {
  const { project, dot, rate, active } = work
  const name = projectName(project, w.factions.p.levels[project] ?? 0)
  return name + ' · +' + Number(rate.toFixed(4)) + ' research/s' +
    (active && active !== 'labNotes' ? ' · ' + scientistNames[active] + ' +' + researchBoost[active] + '%' : '') +
    (dot.scientistCourses?.includes('labNotes') ? ' · Lab Notes ' + Number((dot.labNotes ?? 0).toFixed(2)) +
      ' ready · ' + Number((dot.pendingNotes?.[project] ?? 0).toFixed(2)) + ' pending' : '')
}

const ponderUpgrades = () => action('Sparkles', 'Ponder upgrades', 'panel', { panel: 'ponder', candidate: 'faithSchool' })
export const schoolResearch = (candidate: 'education' | 'university' | 'militarySchool' | 'outpost') => action(
  candidate === 'education' || candidate === 'university' ? 'Atom' : 'Shield',
  candidate === 'university' ? 'University research' : candidate === 'education' ? 'Research upgrades' : candidate === 'outpost' ? 'Outpost research' : 'Military research',
  'panel', { panel: 'research', candidate },
)

// The university shows the settlement's curriculum. On a scientist, show
// that graduate's personal progress and their outstanding project notes.
export function scientistCurriculum(w: World, dot?: Entity) {
  const { levels } = w.factions.p
  const ready = dot ? dot.scientistCourses?.length ?? 0 : scientistCourses.filter((id) => levels[id]).length
  const rows = scientistCourses.map((id) => {
    const learned = dot?.scientistCourses?.includes(id)
    const status = learned ? 'Learned' : dot?.training?.course === id ? Math.floor(trainingFraction(dot) * 100) + '% studied'
      : levels[id] ? 'Available' : 'Locked · ' + science[id].costs[0] + ' RP'
    return `<li><div><strong>${esc(scientistNames[id])}</strong>
      <small class="${learned || (!dot && levels[id]) ? 'good' : ''}">${status}</small></div>
      <small>${esc(scientistEffects[id])}</small></li>`
  }).join('')
  const notes = dot?.scientistCourses?.includes('labNotes') ?
    `<small class="good">Lab Notes · ${Number((dot.labNotes ?? 0).toFixed(2))} / ${notesCap} RP ready</small>` +
    Object.entries(dot.pendingNotes ?? {}).map(([id, points]) =>
      `<small>${esc(projectName(id, levels[id] ?? 0))} · ${Number(points.toFixed(2))} RP on completion</small>`).join('') : ''
  return `<h3>Electives · ${ready}/${scientistCourses.length} ${dot ? 'learned' : 'unlocked'}</h3>
    <ul class="scientist-courses">${rows}</ul>${notes}`
}

function schoolBlessings(w: World) {
  const { levels } = w.factions.p
  const unlocked = (id: string) => {
    const tier = levels[id]
    if (!tier) return ''
    return teachings[id].name + (teachings[id].costs.length > 1 ? ' ' + ranks[tier - 1] : '')
  }
  const blessings = ['sacredHalls', 'instruction', 'faithEnergy', 'faithSleep', 'faithInfinite'].map(unlocked).filter(Boolean)
  const classes = faithSchoolCourses.filter((course) => course !== 'level' && !energyCourses.includes(course))
    .map((course) => isFieldCourse(course) ? levels[fieldUnlock[course]] && fieldNames[course] :
      unlocked(faithTeaching(course))).filter(Boolean)
  return `${blessings.length ? '<small class="good">' + blessings.join(' · ') + '</small>' : ''}
    <small>Core classes · Role training, Energy reserves, Efficient sleep. Master both rest courses in Age II to choose a rest path.</small>
    ${classes.length ? '<small>Unlocked classes · ' + classes.join(', ') + '</small>' : ''}`
}

export function school(w: World, b: Entity) {
  const list = roster(w).filter((d) => d.post === b.id)
  const seats = slots(w, b)
  const speed = schoolReduction(w, b)
  const faith = b.type === 'faithSchool'
  const university = b.type === 'university'
  const military = b.type === 'militarySchool'
  const doctrine = w.factions.p.levels.doctrine || 0
  const rows = Array.from({ length: seats }, (_, seat) => {
    const d = list.find((d) => d.seat === seat)
    if (!d) return btn('Enroll · ' + (seat + 1), 'panel', { panel: 'enroll', id: b.id, seat }, 'open-seat')
    return `<div class="seat"><div>${dotDetails(w, d)}<small>${esc(output(w, d))}</small>
        ${d.training?.reason ? '<small class="good">' + esc(d.training.reason) + '</small>' : ''}
        ${meter(trainingFraction(d), 1)}</div>
        ${btn('Pause training', 'release', { actor: d.id }, '', !canEnroll(d))}</div>`
  })
  return `<div class="catalog"><div class="inspect-grid"><section>
    <h3>${title(schools[b.type])} education</h3>
    <p>${description[b.type]}</p>
    ${faith ? schoolBlessings(w) : ''}
    ${faith || b.type === 'university' ? '<small>Choose a permanent specialty on each level III graduate.</small>' : ''}
    ${military ? `<small>${doctrine ? 'Doctrine ' + ranks[doctrine] + ' · Courses through tier ' + ranks[doctrine - 1] :
      'Research Doctrine II to promote recruits.'}</small>` : ''}
    ${b.type === 'workerSchool' ? '<small>Master energy and sleep to choose a permanent rest path. Choose trades on level II workers.</small>' : ''}
    <small>${speed ? speed + '% shorter classes' : 'Standard class duration'}</small>
    <div class="row">${university ? schoolResearch('university') : ''}${schoolSwitch(b)}${locate(b)}
      ${faith ? ponderUpgrades() : university ? '' : schoolResearch(military ? 'militarySchool' : 'education')}</div>
    <small>${!b.autoAssign ? 'Enroll dots manually in open seats.' :
      university ? 'Bumped scientists go first, then essential levels and electives suited to current work. The last researcher on a project stays until it finishes.' :
      military ? 'Bumped soldiers go first, then promotions and qualifying courses. The last soldier stays on duty.' :
      faith && w.factions.p.levels.outpost ? 'Bumped dots go first, then Faith Military recruits who need a first spell.' :
      'Bumped dots go first. Other seats go to dots who can unblock work or advance their skills.' + (b.type === 'workerSchool' ? ' Spare seats offer energy and sleep training.' : '')}</small>
    </section><section><h3>Students · ${list.length}/${seats}</h3><div class="seats">${rows.join('')}</div>
    <small>Students stop working during class. Graduates return to their previous post if available.</small>
    </section>${university ? `<section>${scientistCurriculum(w)}
      <small>Level I · ${trainingSeconds(undefined, b, 'peerReview', w)}s per class · All four can be learned.</small></section>` : ''}
    </div>${faith ? '' : improvements(w, b)}</div>`
}

export function enrollment(w: World, b: Entity, candidate?: string, seat?: number) {
  const students = roster(w).filter(
    (d) => canAttend(d, b) && canEnroll(d) && !(d.post && schools[w.entities[d.post].type]),
  )
  if (candidate) {
    const d = students.find((d) => d.id === candidate)
    if (!d) return '<p>This dot is unavailable for study.</p>' + details(b)
    const faith = b.type === 'faithSchool'
    const military = b.type === 'militarySchool'
    const attached = faith && stationOf(w, d)
    const lessons = attached ? ['level', ...faithSchoolCourses.filter(isFieldCourse),
        ...faithSchoolCourses.filter((id) => id !== 'level' && !isFieldCourse(id))]
      : faith ? faithSchoolCourses : military ? militarySchoolCourses : b.type === 'university' ? universityCourses :
      d.dotType === 'worker' ? workerCourses : energyCourses
    // A previous world can have this class paused. Resume it only at the original
    // type of school. New students choose their rest path on the dot.
    const choices = d.training?.course === 'infinite' && (faith || b.type === 'workerSchool')
      ? ['infinite', ...lessons] : lessons
    const options = choices.map((course) => ({
      course, blocked: trainingIssue(w, d, b, course), resume: d.training?.course === course,
    }))
    // On a narrow sheet, keep unfinished work and available classes in reach.
    if (b.type === 'university') {
      const priority = ({ course, blocked, resume }: typeof options[number]) =>
        resume ? 0 : !blocked ? 1 : isScientistCourse(course) && d.scientistCourses?.includes(course) ? 3 : 2
      options.sort((a, b) => priority(a) - priority(b))
    }
    const next = military && d.level < 4 ? soldierStats(w, { ...d, level: d.level + 1 }) : undefined
    const role = attached ? '' : ' · ' + (military ? militaryTitles[d.level - 1] : title(d.dotType))
    return `<h3>${esc(dotName(w, d))}${role} ${ranks[d.level - 1]}</h3>
    <p>Work pauses while this dot studies. Pausing a course saves progress until the student starts a different course.</p>
    ${b.type === 'university' ? `<div class="row">${schoolResearch('university')}<small>Each scientist can learn all four electives.</small></div>` : ''}
    ${faith ? `<div class="row">${ponderUpgrades()}<small>Energy and sleep classes need no teaching. Temple rest blessings benefit every Faith dot.</small></div>` : ''}
    ${!d.career && d.level >= (d.dotType === 'worker' ? 2 : 3) ?
      '<div class="row"><small>Choose a permanent specialty on this dot.</small>' + details(d) + '</div>' : ''}
    ${military ? `<div class="row">${schoolResearch('militarySchool')}<small>Promotion unlocks the next course tier. Veteran requires two tier I skills. Choose a Veteran specialty to unlock the higher skills needed for Elite.</small></div>` : ''}
    <div class="plans">${options
      .map(({ course, blocked, resume }) => {
        const fraction = resume ? trainingFraction(d) : 0
        const duration = timeLeft(trainingSeconds(d, b, course, w), fraction)
        const learned = isFaithCourse(course) ? d.faithRanks?.[course]
          : isMilitaryCourse(course) ? d.militaryRanks?.[course]
          : course === 'energy' ? d.energyRank : course === 'sleep' ? d.sleepRank : undefined
        const futureClass = isScientistCourse(course) ? !d.scientistCourses?.includes(course)
          : isFieldCourse(course) ? !d.fieldSpells?.includes(course)
          : isMilitaryCourse(course) ? (learned ?? 0) < 3
          : faith && course !== 'level' && (course === 'infinite'
            ? !d.infinite : (learned ?? 0) < teachings[faithTeaching(course)].costs.length)
        const cost = isFieldCourse(course) && fieldCosts[course]
        const label = isScientistCourse(course) ? scientistNames[course] : course === 'level' && d.level < 4 ?
          'Advance to level ' + ranks[d.level] + (military ? ' · ' + militaryTitles[d.level] : '') : courseName(d, course, w)
        const completed = isScientistCourse(course) && d.scientistCourses?.includes(course)
        return `<div class="card"><h4>${completed ? icon('Check', 16) : ''}${esc(label)}</h4>
        ${isScientistCourse(course) ? '<p>' + esc(scientistEffects[course]) + '</p>' : ''}
        ${course === 'level' && next ? `<p>${next.hp} maximum health · ${next.damage} attack · Unlock tier ${ranks[d.level - 1]} courses</p>` : ''}
        ${isFieldCourse(course) && cost ? `<p>${esc(fieldEffect(course, d))}</p><small>${cost.count} ${cost.good} · ${fieldCooldown(course, d)}s cooldown</small>` : ''}
        ${learned ? '<small class="good">Learned tier ' + ranks[learned - 1] + '</small>' : ''}
        ${
          blocked
            ? `<small class="${completed ? 'good' : ''}">${esc(blocked)}</small>${futureClass ? '<small>' + duration + 's of training</small>' : ''}`
            : `
        ${resume ? meter(fraction, 1) : d.training ? '<p class="warn">Starting this course clears saved progress in ' + esc(courseName(d, d.training.course, w)) + '.</p>' : ''}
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
    <div><h4>${icon(roles[d.dotType])}${esc(dotName(w, d))} · ${ranks[d.level - 1]}</h4><small>${esc(output(w, d))}</small></div>
    <div class="row">${btn('Choose ' + dotName(w, d), 'panel', { panel: 'courses', id: b.id, candidate: d.id, seat })}${queueControl(w, d)}</div></div>`,
      )
      .join('') ||
      (b.type === 'workerSchool'
        ? '<p>No dots available. Spawn a worker or wait for a dot to become available.</p>'
        : `<p>No available ${schools[b.type]} dots. Convert a worker at a matching post first.</p>`))
  )
}
