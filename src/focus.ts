import { offering, savingOffering, upgradedCopper } from './ascension'
import { activeSite, needs, ready, siteCost, siteLevel } from './construction'
import { faith, science } from './curriculum'
import { buildings, goods, miningTech, numerals } from './data'
import { live, type Entity, type Good, type World } from './model'
import { birthReserve } from './spawning'
import { contents, isPlant, recipe, room, stored } from './production'

const memory = 60 * 20

function splitKey(key: string) {
  const colon = key.indexOf(':')
  return [key.slice(0, colon), key.slice(colon + 1)]
}

export function validFocusKey(w: World, key: string) {
  if (typeof key !== 'string' || !key.includes(':')) return false
  const [kind, value] = splitKey(key)
  if (!value) return false
  if (kind === 'site') {
    const b = w.entities[value]
    return b?.kind === 'building' && b.owner === 'p'
  }
  if (kind === 'item') return Object.hasOwn(goods, value) && value !== 'N'
  return kind === 'study' && (Object.hasOwn(science, value) || Object.hasOwn(faith, value))
}

// Only successful orders pass through here. The simulation clock keeps paused
// orders, saves and replay independent of frame rate and wall time.
export function recordFocus(w: World, type: string, p: Record<string, any>) {
  const f = w.factions.p
  let key: string
  switch (type) {
    case 'build': {
      const b = live(w, 'p').find((b) => activeSite(b) && b.type === p.type && b.x === p.x && b.y === p.y)
      if (!b) return
      key = 'site:' + b.id
      break
    }
    case 'fit':
    case 'upgrade':
    case 'assist':
    case 'transmute':
      key = 'site:' + p.target
      break
    case 'teamMode':
      if (!p.junior) return
      key = 'study:' + p.junior
      break
    case 'research':
    case 'ponder':
      if (!p.id) return
      key = 'study:' + p.id
      break
    case 'mine':
    case 'survey':
      key = 'item:' + w.entities[p.target].type
      break
    case 'dedicate':
      key = 'item:' + p.good
      break
    case 'unload': {
      const actor = w.entities[p.actor ?? f.god]
      if (!actor?.task?.target) return
      const target = w.entities[actor.task.target]
      if (!target) return
      const good = contents(actor.inv).find((g) => actor.inv[g] && room(target, g))
      key = isPlant(target) ? 'site:' + target.id : 'item:' + good
      break
    }
    default:
      return
  }
  if (!validFocusKey(w, key)) return
  f.focus = (f.focus ?? []).filter((e) => w.tick - e.tick < memory).slice(-31)
  f.focus.push({ key, tick: w.tick })
}

function relatedStudy(id: string, b: Entity) {
  if (Object.hasOwn(faith, id)) return b.type === 'faithSchool'
  if (b.type === 'hall') return !b.upgrade || b.upgrade === id || b.upgrade === science[id].branch
  if (b.type === 'university') return id === 'university' || science[id].branch === 'university' || science[id].levels[0] > 1
  if (b.type === 'workerSchool') return ['education', 'craft', 'mining', 'hauling'].includes(id)
  if (isPlant(b)) return miningTech[recipe(b).input] === id || (['ironPlant', 'copperPlant'].includes(b.type) && id === 'mastery')
  return false
}

interface Goal {
  building: Entity
  feed: boolean
  essential: boolean
  focus: number
  age: boolean
  reason: string
}

function compare(a: Goal, b: Goal) {
  return (
    Number(b.essential) - Number(a.essential) ||
    b.focus - a.focus ||
    Number(b.age) - Number(a.age) ||
    Number(a.feed) - Number(b.feed) ||
    (a.feed ? 0 : Number(ready(b.building)) - Number(ready(a.building)))
  )
}

// Treat feeding a processor as part of the project waiting on its output.
export function godPriorities(w: World, sites: Entity[], plants: Entity[], starter: boolean, needBirth: boolean) {
  const f = w.factions.p
  const saving = savingOffering(w)
  const copper = plants.some(upgradedCopper)
  const stock = new Map<Good, number>()
  const available = (g: Good) => {
    if (!stock.has(g)) stock.set(g, stored(w, g))
    return stock.get(g)!
  }
  const recent = (f.focus ?? [])
    .filter((e) => w.tick - e.tick < memory)
    .map((e) => {
      const [kind, key] = splitKey(e.key)
      return { kind, key, weight: memory - (w.tick - e.tick) }
    })
  const focus = (b: Entity, inputs: Good[]) => {
    let score = 0
    for (const { kind, key, weight } of recent) {
      if (
        (kind === 'site' && key === b.id) ||
        (kind === 'study' && relatedStudy(key, b)) ||
        (kind === 'item' && inputs.includes(key as Good))
      ) score += weight
    }
    return score
  }
  const first = starter && !plants.some((b) => b.type === 'ironPlant') && sites.find((b) => b.type === 'ironPlant')
  const construction: Goal[] = sites.map((b) => {
    const age = f.age === 1 && !saving && (
      (['copperPlant', 'workerSchool'].includes(b.type) && !copper) ||
      (['hall', 'university'].includes(b.type) && !live(w, 'p').some((d) => d.dotType === 'scientist' && d.level >= 2)) ||
      (b.type === 'faithSchool' && !f.levels.rite)
    )
    const score = focus(b, contents(siteCost(b)))
    const name = buildings[b.type].name
    let reason = ''
    if (b === first) reason = 'Building the first Iron Processor'
    else if (score) reason = 'Helping with your ' + name
    else if (age) reason = name + ' for Ascension'
    return { building: b, feed: false, essential: b === first, focus: score, age, reason }
  })
  construction.sort(compare)
  const goals = construction.slice()
  for (const b of plants) {
    const { input, output } = recipe(b)
    const project = construction.find((goal) => {
      const missing = needs(goal.building, output)
      return missing && missing > available(output)
    })
    const target = saving && (output === 'Cu' || output === 'Fe') ? offering[output] : 0
    const count = target ? available(output) : 0
    const score = focus(b, [input, output])
    const essential = needBirth && output === 'Fe'
    let reason = ''
    if (essential) reason = 'Producing iron for the next worker'
    else if (project && project.focus >= score) reason = 'Supplying your ' + buildings[project.building.type].name
    else if (score) reason = 'Supplying your ' + buildings[b.type].name
    else if (count < target) {
      const material = output === 'Cu' ? 'copper' : 'iron'
      reason = 'Gathering ' + material + ' for Ascension · ' + count + '/' + target
    }
    goals.push({
      building: b,
      feed: true,
      essential,
      reason,
      focus: Math.max(score, project?.focus ?? 0),
      age: !!project?.age || count < target,
    })
  }
  const target = f.next?.kind === 'project' ? f.next.target : undefined
  if (target && !starter && !needBirth) {
    const choice = goals.find(g => !g.feed && g.building.id === target)
    if (choice) {
      choice.essential = true
      choice.reason = 'Next · ' + choice.building.name
    }
  }
  return goals.sort(compare)
}

export function godReason(w: World) {
  const f = w.factions.p
  const god = w.entities[f.god]
  if (god.task?.manual) return 'Following your order'
  if (god.task?.kind === 'rekindle') return 'Recovering at the temple'
  if (birthReserve(w, 0)) return 'Saving mana for auto-spawn'
  if (god.status.startsWith('Low mana')) return god.status
  if (god.task) return god.task.reason || ''
  if (!f.charge && !f.kindling) return 'Waiting for mana'
  const own = live(w, 'p')
  const site = own.find((b) => activeSite(b) && ready(b) && siteLevel(b) > 1)
  if (site) return 'Waiting for a level ' + numerals[siteLevel(site) - 1] + ' builder'
  if (f.age !== 1 || f.lastSpawn === null) return ''
  if (!own.some((b) => b.type === 'hall')) return 'Place a Science Hall to research copper'
  if (!f.levels.copper) return 'Waiting for Copper extraction research'
  if (!own.some((b) => b.type === 'copperPlant')) return 'Place a Copper Processor for Ascension'
  if (!f.levels.rite) return 'Waiting for the Rite of Awakening'
  if (!savingOffering(w)) return 'Complete any three Ascension trials in Goals'
  return stored(w, 'Fe') >= offering.Fe && stored(w, 'Cu') >= offering.Cu
    ? 'Choose your Ascension gift'
    : 'Waiting for the Ascension offering'
}
