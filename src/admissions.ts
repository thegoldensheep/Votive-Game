import type { Entity, World } from './model'
import { numerals, schools } from './data'
import { faith, science } from './curriculum'
import { upgradedCopper } from './ascension'
import { activeSite, ready, siteLevel } from './construction'
import { walkingSeconds } from './gates'
import { courses, nextCourse, slots, staff } from './education'
import type { scientistProject } from './progression'

type Project = typeof scientistProject
type Need = { priority: number; reason: string; gap?: number }

// Recalculate after each admission. A student already training to cover a
// shortage counts towards that need, but cannot keep a project running now.
function assess(w: World, own: Entity[], school: Entity, project: Project) {
  const f = w.factions.p
  const role = schools[school.type]
  const team = own.filter((d) => d.kind === 'dot' && d.dotType === role)
  const workers = role === 'worker' ? team.filter((d) => !d.post) : []
  const praying = role === 'faith' ? team.filter((d) => d.post === f.temple && d.seated) : []
  const contributors = new Map<string, number>()
  const incoming = new Set<string>()
  if (role === 'scientist') {
    for (const d of team) {
      const id = d.seated && project(w, d)
      if (id) contributors.set(id, (contributors.get(id) ?? 0) + 1)
      if (d.training?.post && d.post && schools[w.entities[d.post].type]) {
        const graduate = { ...d, post: d.training.post, override: d.training.override }
        incoming.add(project(w, graduate, d.level + 1))
      }
    }
  }
  let best = 0
  for (const d of team) {
    const studying = d.post && schools[w.entities[d.post].type]
    if (role !== 'worker' && (!d.post || (studying && !d.training?.post))) continue
    const level = studying && d.training?.course === 'level' ? d.level + 1 : d.level
    best = Math.max(best, level)
  }
  const sites = role === 'worker' ? own.filter(activeSite) : []
  const blocked = sites
    .filter((b) => siteLevel(b) > best)
    .sort((a, b) => Number(ready(b)) - Number(ready(a)) || siteLevel(a) - siteLevel(b))[0]
  const awakening = f.age === 1 && best < 2
  const needsUpgrade = role === 'worker' && awakening && !own.some(upgradedCopper)

  return (dot: Entity, course: string): Need | undefined => {
    if (dot.training || dot.task?.manual || (dot.post && !dot.seated)) return
    let idle = !dot.post && !dot.task
    if (role === 'worker') {
      // Keep the only qualified builder available for existing work.
      const soleBuilder = sites.some((b) => {
        const level = siteLevel(b)
        return level <= dot.level && !workers.some((d) => d !== dot && d.level >= level)
      })
      if (soleBuilder) return
      if (blocked && dot.level === best && course === 'level')
        return { priority: 0, reason: 'Builder needed for ' + blocked.name }
      if (needsUpgrade) return { priority: 2, reason: 'Prepare for the Copper Processor upgrade' }
      if (workers.length <= 1) return
    }
    if (role === 'scientist' && dot.post) {
      const current = project(w, dot)
      if (current && contributors.get(current) === 1) return
      // At full skill the same project resolver reveals an assignment
      // concealed by a junior fallback or by the scientist's level.
      const target = project(w, dot, 4)
      idle = !current
      if (target && current !== target && !contributors.has(target) && !incoming.has(target)) {
        const level = science[target].levels[f.levels[target] ?? 0]
        const hall = w.entities[dot.post]
        return {
          priority: hall.fallback === target && hall.project !== target ? 1 : 0,
          gap: level - dot.level,
          reason: 'Level ' + numerals[level - 1] + ' needed for ' + science[target].name,
        }
      }
      if (awakening && !f.levels.mastery) return { priority: 2, reason: 'Prepare for Mastery of Metallurgy' }
    }
    if (role === 'faith' && dot.post === f.temple) {
      const last = praying.length <= 1
      if (last && f.charge < 25) return
      const needed = f.ponder ? faith[f.ponder].levels[f.levels[f.ponder] ?? 0] : 0
      if (needed && dot.level >= needed && !praying.some((d) => d !== dot && d.level >= needed)) return
      if (needed > best && dot.level === best)
        return { priority: 0, reason: 'Level ' + numerals[needed - 1] + ' needed to lead prayer' }
      if (awakening && !f.levels.rite) return { priority: 2, reason: 'Prepare for the Rite of Awakening' }
      if (last) return
    }
    if (course !== 'level') return { priority: 5, reason: 'Learn ' + courses[course].split(' · ')[0] }
    return idle
      ? { priority: 3, reason: 'Available for role training' }
      : { priority: 4, reason: 'Advance to level ' + numerals[dot.level] }
  }
}

function choose(w: World, own: Entity[], school: Entity, project: Project) {
  const role = schools[school.type]
  for (const id of w.factions.p.schoolQueue ?? []) {
    const dot = w.entities[id]
    if (dot?.dotType !== role) continue
    const course = nextCourse(w, dot)
    if (course) return { dot, course, reason: 'Bumped in school queue' }
  }
  let need: ReturnType<typeof assess> | undefined
  const candidates = []
  for (const dot of own) {
    if (dot.kind !== 'dot' || dot.dotType !== role) continue
    const course = nextCourse(w, dot)
    if (!course) continue
    need ??= assess(w, own, school, project)
    const priority = need(dot, course)
    if (!priority) continue
    const travel = walkingSeconds(w, dot, school)
    candidates.push({ dot, course, travel, ...priority })
  }
  return candidates.sort((a, b) =>
    a.priority - b.priority || (a.gap ?? a.dot.level) - (b.gap ?? b.dot.level) || a.travel - b.travel,
  )[0]
}

export function tickSchools(w: World, own: Entity[], project: Project) {
  for (const school of own) {
    if (!school.autoAssign || !school.built || !schools[school.type]) continue
    const occupied = own.filter((dot) => dot.post === school.id).length
    const capacity = slots(w, school)
    for (let n = occupied; n < capacity; n++) {
      const choice = choose(w, own, school, project)
      if (!choice) break
      const { dot, course, reason } = choice
      if (staff(w, w.factions.p, 'assign', { actor: dot.id, target: school.id, course })) break
      dot.training!.reason = reason
    }
  }
}
