import { World, Faction, Entity } from './model'
export interface UI {
  w: World
  f: Faction
  e: Entity
  city: Entity // selected entity (or temple), local root
  panel: string
  selected: string
  q: string
  filter: string
  view: any // transient view fields
}
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';')
export const attr = (a: string, p: any = {}) =>
  'data-a="' + esc(a) + '" data-p="' + esc(JSON.stringify(p)) + '"'
export const btn = (label: string, a: string, p: any = {}, cls = '', disabled = false) =>
  '<button ' +
  attr(a, p) +
  ' class="' +
  cls +
  '" ' +
  (disabled ? 'disabled' : '') +
  '>' +
  esc(label) +
  '</button>'
export const nav = (label: string, panel: string, id?: string) => btn(label, 'panel', { panel, id })
export const focus = (label: string, id: string) => btn(label, 'focus', { id })
