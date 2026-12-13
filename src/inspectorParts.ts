import { energyFraction } from './energy'
import { type World, type Entity, type Good, type DotType, type Cost, live } from './model'
import { colors, goods, processors, schools } from './data'
import { action, icon, type Icon } from './ui'
import { dotName } from './military'

export const roles: Record<DotType, Icon> = {
  worker: 'CircleDot',
  faith: 'Triangle',
  military: 'Square',
  scientist: 'Hexagon',
}
const buildingIcons: Record<string, Icon> = {
  temple: 'Landmark',
  house: 'Home',
  hall: 'Atom',
  station: 'Shield',
  storehouse: 'Boxes',
}
export const symbols: Record<Good, Icon> = {
  O: 'Hexagon',
  C: 'Orbit',
  I: 'Snowflake',
  R: 'Diamond',
  X: 'Diamond',
  Z: 'Diamond',
  N: 'Diamond',
  Fe: 'Layers',
  Cu: 'Layers',
  Ice: 'Droplet',
  Orange: 'Star',
  Purple: 'Star',
  Lime: 'Star',
}
export function buildingGlyph(type: string): Icon {
  if (schools[type]) return 'BookOpen'
  if (processors[type]) return 'Layers'
  return buildingIcons[type] || 'Landmark'
}
export function glyph(e: Entity): Icon {
  if (e.kind === 'resource') return symbols[e.type as Good]
  if (e.kind === 'dot') return roles[e.dotType]
  if (e.kind === 'god') return 'Navigation'
  return buildingGlyph(e.type)
}
export const codes = Object.keys(goods) as Good[]
export const material = (g: Good, n: number) =>
  `<span class="stat" style="color:${colors[g]}" title="${goods[g]}">${icon(symbols[g], 16)}<span>${n}</span></span>`
export const manifest = (c: Cost) =>
  codes
    .filter((g) => c[g])
    .map(
      (g) =>
        c[g] +
        ' ' +
        goods[g].toLowerCase() +
        (c[g] !== 1 && ['Fe', 'Cu', 'Orange', 'Purple', 'Lime'].includes(g) ? 's' : ''),
    )
    .join(' · ') || 'Empty'
export const cargo = (e: Entity) => Object.values(e.inv).reduce((a, b) => a + b, 0)
export const meter = (n: number, total: number) =>
  `<span class="meter"><i style="width:${Math.min(100, (100 * n) / total)}%"></i></span>`
export const locate = (e: Entity) => action('LocateFixed', 'Locate', 'focus', { id: e.id })
export const roster = (w: World) => live(w, 'p').filter((e) => e.kind === 'dot')
export const details = (e: Entity) => action(glyph(e), e.name, 'panel', { panel: 'inspect', id: e.id })
export const dotDetails = (w: World, d: Entity) =>
  action(glyph(d), dotName(w, d), 'panel', { panel: 'inspect', id: d.id })
export const title = (role: string) => role[0].toUpperCase() + role.slice(1)
export const description: Record<string, string> = {
  temple: 'Seated worshippers restore mana and ponder together.',
  house: 'Adds six beds. After the first six dots, sleep takes 25% longer without a nearby Retreat or active Waystation (12 residents within 150 units).',
  hall: 'Two scientists can collaborate on one project or pursue separate discoveries.',
  station: 'Command up to four soldiers as one unit. Expand to six or eight seats and add two Faith positions with a Military Faith Outpost.',
  storehouse: 'Holds 160 items at first. Each upgrade adds space and one outbound line. Dedication gives 50% extra space. Build a frontier base from a secured beacon.',
  militarySchool: 'Promote soldiers and teach individual skills. Research each doctrine at a Military Science Hall.',
  workerSchool: 'Train builders and tradespeople. Workers, scientists and military dots can study energy and sleep here.',
  university: 'Train scientists to lead advanced projects. Research each elective at a standard or Industrial Science Hall, then teach it here.',
  faithSchool: 'Train worshippers in energy and sleep here. Ponder at the Temple to unlock specialist classes and improve every Faith School.',
}

export function energyMeter(d: Entity, w: World) {
  const fraction = energyFraction(d, w)
  const low = fraction <= 0.2 && d.rest === undefined
  const label = d.infinite ? 'Infinite energy' :
    (low ? 'Low energy' : 'Energy') + ' · ' + Math.ceil(fraction * 100) + '%'
  return `<span class="reserve${low ? ' low' : ''}" title="${label}">
    <small>${label}</small><span class="meter" role="meter" aria-label="Energy" aria-valuemin="0"
    aria-valuemax="100" aria-valuenow="${Math.ceil(fraction * 100)}"><i style="width:${fraction * 100}%"></i></span></span>`
}
