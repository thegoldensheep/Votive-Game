import {
  Archive,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Focus,
  Hammer,
  Home,
  Landmark,
  Menu,
  Minus,
  Pause,
  Play,
  Plus,
  Settings,
  Star,
  Users,
  X,
  Volume2,
  Boxes,
  Navigation,
  Compass,
  Sparkles,
  Triangle,
  Shield,
  Clock,
  Clipboard,
  Hexagon,
  Eye,
  Square,
  Diamond,
  Snowflake,
  Atom,
  Droplet,
  RotateCcw,
  Orbit,
  ScrollText,
  LocateFixed,
  Layers,
  LockKeyhole,
  Map,
  Pin,
} from 'lucide'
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

const icons = {
  Archive,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Focus,
  Hammer,
  Home,
  Landmark,
  Menu,
  Minus,
  Pause,
  Play,
  Plus,
  Settings,
  Star,
  Users,
  X,
  Volume2,
  Boxes,
  Navigation,
  Compass,
  Sparkles,
  Triangle,
  Shield,
  Clock,
  Clipboard,
  Hexagon,
  Eye,
  Square,
  Diamond,
  Snowflake,
  Atom,
  Droplet,
  RotateCcw,
  Orbit,
  ScrollText,
  LocateFixed,
  Layers,
  LockKeyhole,
  Map,
  Pin,
}
export type Icon = keyof typeof icons
export function icon(i: Icon, size = 18) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${icons[
    i
  ]
    .map(
      ([tag, attrs]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(attrs)
          .map(([k, v]) => k + '="' + v + '"')
          .join(' ') +
        '/>',
    )
    .join('')}</svg>`
}
export const ib = (i: Icon, label: string, a: string, p: any = {}, cls = '') =>
  `<button ${attr(a, p)} class="ib ${cls}" title="${esc(label)}" aria-label="${esc(label)}">${icon(i, 20)}</button>`
export function action(i: Icon, label: string, a: string, p: any = {}, cls = '') {
  return `<button ${attr(a, p)} class="act ${cls}" aria-label="${esc(label)}">${icon(i, 19)}<span>${esc(label)}</span></button>`
}
export const go = (i: Icon, label: string, panel: string, cls = '') =>
  action(i, label, 'panel', { panel }, cls)
