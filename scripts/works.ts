import type { Entity, Point, World, Faction } from '../src/model'

interface Player {
  w: World
  f: Faction
  t: Entity
  home: Entity
  rift: Entity
  order: (type: string, parameters: Record<string, unknown>) => void
  place: (type: string, center: Point) => Entity
  grow: (city: Entity, count: number) => void
  assign: (n: number, job: string, city: Entity) => void
  owned: () => Entity[]
  until: (label: string, test: () => unknown, maxSeconds?: number) => void
  checkpoint: () => void
  dist: (a: Point, b: Point) => number
  previewPlan: (w: World, f: Faction, index: number, p: Point) => { error: string }[]
}

// Optional continuation for node scripts/playthrough.ts candle industry --works.
export function works({
  w,
  f,
  t,
  home,
  rift,
  order,
  place,
  grow,
  assign,
  owned,
  until,
  checkpoint,
  dist,
  previewPlan,
}: Player) {
  function inColony(e: Entity) {
    return e.home === home.id && e.kind === 'building'
  }
  const habitat = place('habitat', home)
  until('housing', () => habitat.built)
  grow(home, 21)
  // Copy and place an existing smelter, including any saved stock targets.
  const smelter = place('foundry', { x: home.x, y: home.y + 161 })
  order('savePlan', { target: smelter.id, name: 'Forge', radius: 70 })
  const plan = f.plans.length - 1
  const spare = place('solar', smelter)
  const copy = Array.from({ length: 50 }, (_, a) => ({
    x: spare.x + Math.round(Math.cos(a * 2.4) * 90),
    y: spare.y + Math.round(Math.sin(a * 2.4) * 90),
  })).find(
    (p) =>
      !owned().some((e) => e.kind === 'building' && dist(e, p) < e.r + 25) &&
      previewPlan(w, f, plan, p).every((s) => !s.error),
  )
  if (!copy) throw new Error('No valid smelter site')
  order('plan', { index: plan, ...copy })
  until(
    'copied district',
    () => owned().filter((e: Entity) => inColony(e) && e.type === 'foundry' && e.built).length >= 3,
  )
  place('solar', home)
  place('solar', home)
  place('solar', home)
  place('depot', home)
  place('forge', home)
  place('fabricator', home)
  place('plant', home)
  place('collector', rift)
  const hall = place('assembly', home)
  until('assembly', () => hall.powered && hall.built, 1500)
  checkpoint()
  const names = ['Meridian Array', 'Pilgrim Way', 'Archive of Colors']
  for (let i = 0; i < 3; i++) {
    let started = false
    for (let j = 0; j < 128; j++) {
      const r = 98 - Math.floor(j / 32) * 15
      const p = {
        x: hall.x + Math.round(Math.cos(j * 2.4) * r),
        y: hall.y + Math.round(Math.sin(j * 2.4) * r),
      }
      if (
        Object.values(w.entities).some(
          (e) => !e.dead && ['building', 'resource'].includes(e.kind) && dist(e, p) < e.r + 20,
        ) ||
        w.landmarks?.some((m: any) => dist(m, p) < 40)
      )
        continue
      order('startWork', { target: hall.id, other: t.id, i, ...p })
      started = true
      break
    }
    if (!started) throw new Error('No space around assembly hall')
    assign(3, 'project', home)
    const monument = w.landmarks.at(-1)
    for (let stage = 1; stage <= 3; stage++) {
      until(names[i] + ' ' + stage, () => monument.stage >= stage, 1500)
      checkpoint()
    }
    until('staff released ' + i, () => !owned().some((u: Entity) => u.role === 'project'), 15)
  }
}
