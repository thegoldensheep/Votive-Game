import { confirmed } from './orderReview'
import { dist, live, log, type DotType, type Entity, type Faction, type World } from './model'
import { maxEnergy, unavailable, useEnergy } from './energy'
import { travelUnit, walkingSeconds } from './gates'
import { divineWork, schools } from './data'
import { btn, esc, icon } from './ui'

type CareerDef = { role: DotType; name: string; effect: string; lessons?: readonly string[] }

export const careers = {
  artisan: {
    role: 'worker',
    name: 'Artisan',
    lessons: ['craft'],
    effect: '+50% construction after 5s of uninterrupted work on one site. Can study Masonry.',
  },
  prospector: {
    role: 'worker',
    name: 'Prospector',
    lessons: ['mining'],
    effect: '+75% mining beyond 300 units or at half deposit capacity or less. Can study Prospecting.',
  },
  porter: {
    role: 'worker',
    name: 'Porter',
    lessons: ['hauling'],
    effect: 'Carries 4 extra items per trip. Builds 25% slower. Can study Portage.',
  },
  engineer: {
    role: 'worker',
    name: 'Engineer',
    lessons: ['craft'],
    effect: '+75% installation speed. Mines 25% slower. Operates district machinery 25% faster. Can study Masonry.',
  },
  devotion: { role: 'faith', name: 'Devotion', effect: '+1 mana/s and −1 pondering/s at the Temple.' },
  revelation: {
    role: 'faith',
    name: 'Revelation',
    effect: '+1 pondering/s, −1 mana/s. Improves spell discounts by 10 percentage points while praying.',
  },
  pilgrimage: {
    role: 'faith',
    name: 'Pilgrimage',
    effect: '+50% field healing and 25% quicker field cooldowns. Gives up Temple class bonuses.',
  },
  theorist: {
    role: 'scientist',
    name: 'Theorist',
    effect: '+1 research/s when studying the first rank of any discovery.',
  },
  inventor: {
    role: 'scientist',
    name: 'Engineer',
    effect: 'Release from the Hall to assist the staffed upgrade where travel and advice save the most time. Builders there work 50% faster.',
  },
  analyst: {
    role: 'scientist',
    name: 'Analyst',
    effect: 'Cuts contract service times by 20% while seated at a hall. +1 research/s on repeat ranks.',
  },
  sentinel: {
    role: 'military',
    name: 'Sentinel',
    lessons: ['conditioning', 'armor'],
    effect: 'After 4s in battle, reduces incoming damage to the whole party by 15%. Health and armor courses.',
  },
  vanguard: {
    role: 'military',
    name: 'Vanguard',
    lessons: ['masteryArms', 'sweep', 'conditioning'],
    effect: '+50% damage during the first 6s of battle. Damage, sweep and health courses.',
  },
  ranger: {
    role: 'military',
    name: 'Ranger',
    lessons: ['march', 'pathfinding'],
    effect: '+25% travel speed and +50% patrol vision. March and scouting courses.',
  },
  templar: {
    role: 'military',
    name: 'Templar',
    lessons: ['rhythmArms', 'recovery', 'armor'],
    effect:
      'With a Faith companion, takes 20% less damage and recovers 2 HP/s. Attack speed, healing and armor courses.',
  },
} as const satisfies Record<string, CareerDef>

export type Career = keyof typeof careers
export const restPaths = {
  endurance: { name: 'Endurance', effect: '15 minutes of activity, then normal sleep.' },
  restoration: { name: 'Restoration', effect: '10 minutes of activity, then 15 seconds of sleep.' },
  shift: {
    name: 'Shift Training',
    effect:
      'An idle peer can cover research or prayer, or take over mining, construction or patrol duty when this dot sleeps. Both must have matching roles. Cargo and assignments stay with their owners.',
  },
}
export type RestPath = keyof typeof restPaths

const careerLevel = (role: DotType) => (role === 'worker' ? 2 : 3)
export function careerLessonIssue(d: Entity, course: string) {
  if (d.training?.course === course) return '' // finish a lesson already underway in an older world
  const path: CareerDef | undefined = d.career && careers[d.career]
  if (!path) return 'Choose a permanent specialty on this dot first'
  return path.lessons?.includes(course) ? '' : 'Locked by ' + path.name
}

function restIssue(d: Entity) {
  if (d.restPath || d.infinite || d.training?.course === 'infinite') return 'Rest path already chosen'
  if (d.energyRank !== 2 || d.sleepRank !== 2) return 'Complete Energy reserves II and Efficient sleep II'
  return ''
}

function peers(w: World, d: Entity) {
  return live(w, 'p').filter((e) => e.kind === 'dot' && e !== d && e.dotType === d.dotType)
}

export function validCareer(w: World, d: Entity): boolean {
  if ([d.career, d.restPath, d.shiftMate, d.craftStreak, d.advicePin].every((field) => field === undefined)) return true
  if ((w.revision ?? 0) < 6 || d.kind !== 'dot' || d.owner !== 'p') return false
  if (
    d.career !== undefined &&
    (typeof d.career !== 'string' ||
      !Object.hasOwn(careers, d.career) ||
      careers[d.career].role !== d.dotType ||
      d.level < careerLevel(d.dotType))
  )
    return false
  if (
    d.restPath !== undefined &&
    (typeof d.restPath !== 'string' ||
      !Object.hasOwn(restPaths, d.restPath) ||
      d.energyRank !== 2 ||
      d.sleepRank !== 2 ||
      d.infinite ||
      d.training?.course === 'infinite')
  )
    return false
  if (
    d.shiftMate !== undefined &&
    (d.restPath !== 'shift' || typeof d.shiftMate !== 'string' || !peers(w, d).some((p) => p.id === d.shiftMate))
  )
    return false
  if (d.advicePin !== undefined && (d.career !== 'inventor' ||
      typeof d.advicePin !== 'string' || !installation(w.entities[d.advicePin]) ||
      live(w, 'p').some((other) => other !== d && other.advicePin === d.advicePin))) return false
  if (d.craftStreak !== undefined) {
    const s = d.craftStreak
    if (
      d.career !== 'artisan' ||
      !s ||
      typeof s.site !== 'string' ||
      w.entities[s.site]?.kind !== 'building' ||
      !Number.isInteger(s.since) ||
      !Number.isInteger(s.last) ||
      s.since < 0 ||
      s.since > s.last ||
      s.last > w.tick
    )
      return false
  }
  return true
}

export function cmdCareer(w: World, action: string, p: Record<string, unknown>): string | undefined {
  if (action !== 'career' && action !== 'shiftMate' && action !== 'pinAdvice') return
  const d = typeof p.actor === 'string' ? w.entities[p.actor] : undefined
  if (!d || d.kind !== 'dot' || d.dead || d.owner !== 'p') return 'Choose one of your dots'
  if (action === 'pinAdvice') {
    if (d.career !== 'inventor') return 'Choose a scientist Engineer'
    if (p.target === '') delete d.advicePin
    else if (typeof p.target === 'string' && installation(w.entities[p.target])) {
      if (live(w, 'p').some((peer) => peer !== d && peer.advicePin === p.target)) return 'Another Engineer is pinned here'
      d.advicePin = p.target
    } else return 'Choose an upgrade in progress'
    return ''
  }
  if (action === 'shiftMate') {
    if (d.restPath !== 'shift') return 'Choose Shift Training first'
    if (p.target === '') delete d.shiftMate
    else if (typeof p.target === 'string' && peers(w, d).some((e) => e.id === p.target && e.level >= d.level))
      d.shiftMate = p.target
    else return 'Choose another dot of the same profession and at least this level'
    return ''
  }
  if (typeof p.path !== 'string') return 'Choose a path'
  if (p.confirm !== true) return 'Confirm this permanent choice'
  if (d.inBattle || d.deployed || d.patrol || d.returningHome || unavailable(d))
    return 'Wait for this dot to return to duty'
  let name: string
  if (Object.hasOwn(careers, p.path)) {
    const path = p.path as Career
    if (d.career) return 'This dot has a permanent specialty'
    if (d.level < careerLevel(d.dotType) || careers[path].role !== d.dotType)
      return 'This specialty requires the matching role and level'
    d.career = path
    name = careers[path].name
  } else if (Object.hasOwn(restPaths, p.path)) {
    const issue = restIssue(d)
    if (issue) return issue
    const spent = maxEnergy(d, w) - (d.energy ?? maxEnergy(d, w))
    d.restPath = p.path as RestPath
    d.energy = maxEnergy(d, w) - spent
    name = restPaths[d.restPath].name
  } else return 'Choose a valid path'
  d.history.push('Chose ' + name)
  log(w, d.name + ' chose ' + name, d.id)
  return ''
}

export function careerPanel(w: World, d: Entity) {
  if (d.kind !== 'dot' || d.owner !== 'p') return ''
  const path = d.career && careers[d.career]
  const rest = d.restPath && restPaths[d.restPath]
  const chosen = (choice: { name: string; effect: string }) =>
    '<h4>' + icon('LockKeyhole', 15) + choice.name + '</h4><small>' + choice.effect + '</small>'
  const busy = d.inBattle || d.deployed || d.returningHome || d.patrol || unavailable(d)
  const choices = (options: Record<string, { name: string; effect: string }>) =>
    (busy
      ? '<small class="warn">Wait for this dot to return to duty.</small>'
      : '<small>Choose one permanently. This locks the other paths in this group.</small>') +
    '<div class="plans">' +
    Object.entries(options)
      .map(
        ([path, option]) =>
          '<div class="card"><h4>' +
          option.name +
          '</h4><p>' +
          option.effect +
          '</p>' +
          btn('Choose ' + option.name, 'career', confirmed(w,'career',{actor:d.id,path}), '', !!busy) +
          '</div>',
      )
      .join('') +
    '</div>'
  const specialty = path
    ? chosen(path)
    : d.level < careerLevel(d.dotType)
      ? '<small>Unlock at level ' + (d.dotType === 'worker' ? 'II' : 'III') + '.</small>'
      : choices(Object.fromEntries(Object.entries(careers).filter(([, choice]) => choice.role === d.dotType)))
  const relief =
    d.restPath === 'shift'
      ? '<small>Cover by ' +
        esc(w.entities[d.shiftMate ?? '']?.name ?? 'any qualified peer') +
        (d.shiftMate && w.entities[d.shiftMate]?.level < d.level
          ? ' · train this peer to level ' + d.level + ' to cover again'
          : '') +
        '</small><div class="row">' +
        [
          btn('Automatic', 'shiftMate', { actor: d.id, target: '' }),
          ...peers(w, d).map((p) =>
            btn(p.name + ' · L' + p.level, 'shiftMate', { actor: d.id, target: p.id }, '', p.level < d.level),
          ),
        ].join('') +
        '</div>'
      : ''
  const energy = rest
    ? '<h3>Rest path</h3>' + chosen(rest) + relief
    : d.infinite || d.training?.course === 'infinite' || d.sleepRank !== 2 || d.energyRank !== 2
      ? ''
      : '<h3>Rest paths</h3>' + (restIssue(d) || choices(restPaths))
  const advice = d.career === 'inventor' ? '<h3>Installation advice</h3>' +
    '<small>Pin an upgrade to wait for its crew and supplies. Waiting costs no energy. Only one Engineer helps each crew.</small><div class="row">' +
    btn('Automatic', 'pinAdvice', { actor: d.id, target: '' }, '', !d.advicePin) +
    live(w, 'p').filter(installation).map((site) =>
      btn((d.advicePin === site.id ? 'Pinned · ' : 'Pin · ') + site.name + ' (' + Math.round(site.x) + ', ' + Math.round(site.y) + ')',
        'pinAdvice', { actor: d.id, target: site.id }, '', d.advicePin === site.id)).join('') + '</div>' : ''
  return '<section><h3>Specialization</h3>' + specialty + advice + energy + '</section>'
}

export const cargoBonus = (d: Entity) => (d.career === 'porter' ? 4 : 0)
export function scienceBonus(d: Entity, id: string, f: Faction) {
  return Number(f.levels[id] ? d.career === 'analyst' : d.career === 'theorist')
}

export function recordConstruction(w: World, d: Entity, site: Entity) {
  const advisor = advising(w, site)
  if (advisor && d.kind === 'dot') useEnergy(advisor)
  if (d.career !== 'artisan') return
  const s = d.craftStreak
  if (s && s.site === site.id && s.last === w.tick - 1) s.last = w.tick
  else d.craftStreak = { site: site.id, since: w.tick, last: w.tick }
}

export function workerRate(w: World, d: Entity, course: 'mining' | 'craft', withAdvice = true) {
  const site = d.task?.target && w.entities[d.task.target]
  if (!site) return 1
  if (course === 'mining') {
    if (d.career === 'engineer') return 0.75
    return d.career === 'prospector' &&
      (site.stock * 2 <= site.cap || dist(site, w.entities[w.factions.p.temple]) > 300)
      ? 1.75
      : 1
  }
  const s = d.craftStreak
  let rate =
    d.career === 'porter'
      ? 0.75
      : d.career === 'engineer' && site.upgrading
        ? 1.75
        : s?.site === site.id && s.last === w.tick && w.tick - s.since >= 100
          ? 1.5
          : 1
  if (withAdvice && advising(w, site)) rate *= 1.5
  return rate
}

// Cover existing seats without creating new posts or overriding a replacement.
// The projected duty follows the specialist's level and consumes their own energy.
export function understudies(w: World, own: Entity[]) {
  const cover: Entity[] = []
  let scholar = w.factions.p.gift === 'scholar'
  for (const absent of own) {
    if (absent.kind !== 'dot' || (absent.dotType !== 'faith' && absent.dotType !== 'scientist')) continue
    const relief = absent.restPath === 'shift' && absent.rest !== undefined
    if ((!scholar && !relief) || absent.mission) continue
    const student = absent.training && absent.post && schools[w.entities[absent.post]?.type]
    const post = student ? absent.training?.post : absent.rest !== undefined ? absent.post : undefined
    const seat = student ? absent.training?.seat : absent.seat
    if (
      !post ||
      !(post === w.factions.p.temple || w.entities[post]?.type === 'hall') ||
      own.some((other) => other !== absent && other.post === post && other.seat === seat) ||
      cover.some((d) => d.post === post && d.seat === seat)
    )
      continue
    const replacement = own.find(
      (d) =>
        d.kind === 'dot' &&
        d.dotType === absent.dotType &&
        !d.post &&
        !unavailable(d) &&
        !d.training &&
        !d.assignment &&
        !d.returningHome &&
        d.level >= absent.level &&
        !(d.career === 'inventor' && own.some((e) => e.upgrading)) &&
        (!relief || !absent.shiftMate || d.id === absent.shiftMate) &&
        !cover.some((p) => p.id === d.id),
    )
    if (!replacement) continue
    cover.push({
      ...replacement,
      post,
      seat,
      seated: true,
      override: student ? absent.training?.override : absent.override,
    })
    if (!relief) scholar = false
  }
  return cover
}

const installation = (site: Entity) => site?.kind === 'building' && site.owner === 'p' &&
  !site.dead && site.built && !!site.upgrading && !!site.upgrade
const released = (d: Entity) => d.career === 'inventor' && !d.post && !d.assignment && !unavailable(d)
const advisers = new WeakMap<Entity, { dot: Entity; tick: number }>()

function advising(w: World, site: Entity) {
  const choice = advisers.get(site)
  if (site.upgrading && choice?.tick === w.tick && released(choice.dot) &&
    (!choice.dot.advicePin || choice.dot.advicePin === site.id) &&
    dist(choice.dot, site) <= site.r + 12.0001) return choice.dot
}

export function dispatchAdvice(w: World, own: Entity[], quote: (site: Entity) =>
  { count: number; rate: number; divine: boolean; workLeft: number }) {
  const available = own.filter(released)
  if (!available.length) return
  // Project from unassisted rates to avoid oscillating between two jobs.
  const jobs = own.filter(installation).map((site) => {
    advisers.delete(site)
    const { count, rate, divine, workLeft } = quote(site)
    const extra = (rate - (divine ? divineWork.constructionRate : 0)) / 2
    return { site, count, rate, extra, workLeft }
  })
  for (const d of available.sort((a, b) => Number(!!b.advicePin) - Number(!!a.advicePin))) {
    let best = 0, target: Entity | undefined
    for (const { site, count, rate, extra, workLeft } of jobs) {
      if (!count || advisers.has(site) || (d.advicePin && d.advicePin !== site.id)) continue
      const travel = walkingSeconds(w, d, site, 55, site.r + 12)
      const remaining = workLeft - rate * travel
      const shift = d.infinite ? Infinity : (d.energy ?? maxEnergy(d, w)) / 20 - travel
      const saved = Math.min(shift, remaining / (rate + extra)) * extra / rate
      if (saved > best) {
        best = saved
        target = site
      }
    }
    if (!target) {
      d.status = d.advicePin ? 'Waiting for a supplied crew at ' + w.entities[d.advicePin].name : 'Available for installation'
      continue
    }
    advisers.set(target, { dot: d, tick: w.tick })
    if (dist(d, target) > target.r + 12.0001) {
      travelUnit(w, d, target, 55, target.r + 12)
      useEnergy(d)
    }
    d.status = (advising(w, target) ? 'Advising ' : 'Going to ') + target.name
  }
}

export function tickCareers(w: World) {
  const own = live(w, 'p')
  for (const d of own) {
    if (d.restPath !== 'shift' || d.rest !== -1 || d.assignment || d.mission) continue
    if (d.dotType === 'military' && d.post && d.deployed && w.entities[d.post]?.unitOrder?.kind === 'patrol') {
      // Transfer the standing patrol post. An active expedition has a fixed roster.
      const reserve = own.find(
        (p) =>
          p.kind === 'dot' &&
          p.dotType === 'military' &&
          !p.post &&
          !p.training &&
          !p.assignment &&
          !unavailable(p) &&
          p.level >= d.level &&
          (!d.shiftMate || d.shiftMate === p.id),
      )
      if (!reserve) continue
      reserve.post = d.post
      reserve.seat = d.seat
      reserve.role = 'military'
      reserve.deployed = true
      delete d.post
      delete d.seat
      delete d.deployed
      d.role = 'idle'
      log(w, reserve.name + ' took over the patrol for ' + d.name, reserve.id)
      continue
    }
    if (d.dotType !== 'worker' || d.task?.route || d.task?.quantity) continue
    if (!d.task || (d.task.kind !== 'mine' && d.task.kind !== 'assist') || Object.values(d.inv).some(Boolean)) continue
    const backup = own.find(
      (p) =>
        p.kind === 'dot' &&
        p.dotType === 'worker' &&
        p.level >= d.level &&
        !unavailable(p) &&
        !p.post &&
        !p.assignment &&
        !p.task?.manual &&
        !p.task?.route && !p.task?.quantity &&
        (!d.shiftMate || d.shiftMate === p.id) &&
        !Object.values(p.inv).some(Boolean),
    )
    if (!backup) continue
    backup.task = d.task
    delete d.task
    log(w, backup.name + ' took over for ' + d.name, backup.id)
  }
}
