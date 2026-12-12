import { World, Faction, spawn } from './model'
import { startFrontier } from './vision'
export const palette = ['#62e9d5', '#ffba69', '#a794ff', '#ff7886', '#78baff', '#c7ed77', '#ff9adf']
export const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
export function rivalColors(color: string) {
  const distance = (a: string, b: string) => Math.hypot(...hex(a).map((v, i) => v - hex(b)[i]))
  const all = palette.slice().sort((a, b) => distance(color, b) - distance(color, a))
  return [all[0], all.find((c) => distance(color, c) > 115 && distance(all[0], c) > 140) ?? all[1]]
}
export function foundFaction(w: World, id: string, name: string, color: string, x: number, y: number) {
  const temple = id + '-home',
    god = id + '-ship'
  const f: Faction = (w.factions[id] = {
    id,
    name,
    color,
    god,
    temple,
    age: 1,
    state: 'Alive',
    knowledge: 0,
    devotion: 0,
    tech: [],
    charge: 100,
  })
  spawn(w, {
    id: temple,
    x,
    y,
    kind: 'building',
    type: 'temple',
    owner: id,
    home: temple,
    name: id === 'p' ? 'First Light' : name,
    r: 29,
    maxHp: 1200,
  })
  spawn(w, {
    id: god,
    x: x + 50,
    y: y - 10,
    angle: -0.51,
    kind: 'god',
    role: 'god',
    owner: id,
    home: temple,
    name: 'God',
    r: 11,
    maxHp: 320,
  })
  startFrontier(w, f)
  return f
}
