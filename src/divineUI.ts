import { ready } from './encounters'
import { unavailable } from './energy'
import { manaCap } from './faith'
import { canCast, spells, spellTerms } from './divine'
import { goods, processors } from './data'
import { stored } from './production'
import { live, type Entity, type Point, type World } from './model'
import { attr, btn, esc, focus, go, icon, nav, type Icon } from './ui'
import type { Session } from './display'

type Aim = NonNullable<Session['aim']>
const spellGlyph: Record<string, Icon> = {
  gate: 'Orbit',
  revelation: 'Eye',
  fleetfoot: 'Navigation',
  haste: 'Hammer',
  renewal: 'Layers',
  bolt: 'Star',
  burst: 'Sparkles',
  mend: 'Plus',
  circle: 'CircleDot',
}
const coordinates = (p: Point) => Math.round(p.x) + ', ' + Math.round(p.y)
const health = (e: Entity, max = 100) => {
  const hp = e.hp ?? max
  return `<small>${Math.ceil(hp)} / ${max} health</small>
    <span class="meter"><i style="width:${(100 * hp) / max}%"></i></span>`
}

export function divineControls(w: World, e: Entity) {
  const f = w.factions.p
  if (e.type === 'temple') {
    return `<div class="row">${go('Star', f.age === 1 ? 'Ascension' : 'Age II', 'ages')}
      ${go('Sparkles', 'Spellbook', 'spells')}${f.age === 2 ? go('Snowflake', 'Pure Ice', 'ice') : ''}</div>`
  }
  if (e.type === 'ruin') {
    if (e.defeated)
      return '<h3>Scouting beacon</h3><p>Your expedition claimed this ruin. Its light reveals the surrounding area.</p>'
    if (f.age < 2) return '<p>A guardian sleeps here. Return in Age II to challenge it.</p>'
    return `<div class="row">${nav(f.encounter?.ruin === e.id ? 'View battle' : 'Plan a challenge', 'challenge', e.id)}</div>`
  }
  if (e.dotType !== 'military') return ''
  if (unavailable(e)) return health(e)
  const duty =
    e.inBattle && f.encounter
      ? nav('View battle', 'challenge', f.encounter.ruin)
      : e.patrol
        ? btn('Recall patrol', 'recall', { actor: e.id })
        : e.returningHome
          ? '<small>Returning to recover</small>'
          : !f.levels.patrol
            ? go('Atom', 'Research patrols', 'research')
            : !ready(w, e)
              ? '<small>Assign to a military station to patrol.</small>'
              : btn('Set patrol route', 'aim', { type: 'patrol', actor: e.id })
  return `<h3>Military duty</h3>${health(e)}<div class="row">${duty}
    ${(e.hp ?? 100) < 100 && f.levels.mend ? castButton(w, 'mend', e.id) : ''}</div>`
}

export function icePanel(w: World) {
  const f = w.factions.p,
    cap = manaCap(f),
    ice = stored(w, 'Ice', true)
  return `<div class="card"><h4>${icon('Snowflake')}${ice} Pure Ice</h4>
    <p>Restore 25 mana for each Pure Ice. Mana above ${cap} is lost.</p>
    <div class="between"><strong>${Math.floor(f.charge)} / ${cap} mana</strong>
    ${btn('Refuel · 1 Pure Ice', 'ice', {}, 'primary', !ice || f.charge >= cap)}</div>
    <span class="meter"><i style="width:${100 * f.charge / cap}%"></i></span></div>
    <button role="switch" aria-checked="${!!f.autoIce}" ${attr('autoIce', { enabled: !f.autoIce })}>
    ${icon('RotateCcw')}Auto-refuel below 25 mana · ${f.autoIce ? 'On' : 'Off'}</button>`
}
function castButton(w: World, id: string, target?: string) {
  const spell = spells[id]
  const issue = canCast(w, id, target ? { target } : undefined)
  const wait = Math.ceil(((w.factions.p.cooldowns?.[id] || 0) - w.tick) / 20)
  const label =
    wait > 0
      ? wait + 's'
      : spellTerms(w, id).mana + ' mana' + (spell.crystal ? ' · ' + spell.count + ' ' + spell.crystal : '')
  return `<button class="primary ${target ? 'quick-cast' : ''}" ${issue ? 'disabled' : ''} title="${esc(issue || spell.description)}"
      ${target ? attr('cast', { id, target }) : attr('aim', { type: 'spell', spell: id })}>
      ${target ? esc(spell.name) + '<small>' + label + '</small>' : 'Aim spell'}</button>`
}

export function spellbook(w: World) {
  const f = w.factions.p
  const gates = (f.gates || [])
    .map(
      (g, index) =>
        `<div class="between gate-control"><div><strong>Gate ${index + 1} · ${g.active ? 'Active' : g.enabled ? 'Dormant' : 'Off'}</strong>
      <small>${coordinates(g.entrance)} → ${coordinates(g.exit)}</small></div>
      <div class="row">${btn('Locate', 'locateGate', { index })}${btn(g.enabled ? 'Deactivate' : 'Activate', 'toggleGate', { index })}
      ${btn('Dismiss', 'dismissGate', { index }, 'danger')}</div></div>`,
    )
    .join('')
  return `<div class="between"><div class="row">${icon('Droplet')}<strong>${Math.floor(f.charge)} / ${manaCap(f)} mana</strong>
    ${f.age === 2 ? (['Orange', 'Purple', 'Lime'] as const).map((g) => `<span class="gem ${g}">${stored(w, g, true)} ${g}</span>`).join('') : ''}</div>
    <div class="row">${go('Triangle', 'Ponder blessings', 'ponder')}${f.age === 2 ? go('Shield', 'Known ruins', 'ruins') : ''}${f.age === 2 ? go('Snowflake', 'Pure Ice', 'ice') : ''}</div></div>
    ${f.encounter ? nav('Return to battle', 'challenge', f.encounter.ruin) : ''}
    ${gates ? '<h3>One-way routes · 1 mana/s each</h3>' + gates : ''}
    <div class="projects spells">${Object.entries(spells)
      .map(([id, s]) => {
        const { mana, cooldown } = spellTerms(w, id)
        const ready = !!f.levels[id]
        const target = s.aim === 'guardian' ? f.encounter?.ruin : undefined
        const issue = !ready
          ? 'Learn through pondering'
          : s.aim === 'guardian' && !target
            ? 'Challenge a guardian first'
            : canCast(w, id, target ? { target } : undefined)
        const cost = s.crystal ? ` · ${s.count ?? 1} ${goods[s.crystal]}` : ''
        return `<div class="card spell ${ready ? 'learned' : ''}"><h4>${icon(spellGlyph[id])}${esc(s.name)}</h4>
        <small>${mana} mana${cost} · ${cooldown}s cooldown</small>
        <p>${esc(s.description)}</p>
        ${id === 'revelation' && f.consecration ? btn('Place Faith School', 'aim', { type: 'faithSchool' }) : ''}
        ${issue ? '<small>' + esc(issue) + '</small>' : castButton(w, id, target)}</div>`
      })
      .join('')}</div>`
}

export function challengePanel(w: World, ruin: Entity, party: string[]) {
  const f = w.factions.p
  const reward = f.loot
    ? '<p class="warn">Some crystals await storage. Make room in the temple or a storehouse before the next challenge.</p>' +
      go('Boxes', 'View storage', 'stock')
    : ''
  if (ruin.defeated) return divineControls(w, ruin) + focus('Locate beacon', ruin.id) + reward
  if (reward) return reward
  const battle = f.encounter
  if (battle && ruin.id !== battle.ruin) return nav('Resolve current challenge', 'challenge', battle.ruin)
  const soldiers = battle
    ? battle.units.map((id) => w.entities[id])
    : live(w, 'p').filter((d) => ready(w, d))
  return `<div class="card"><div class="between"><h4>${icon('Shield')}Ruin guardian</h4>${focus('Locate', ruin.id)}</div>
      ${health(ruin, 300)}
      ${
        battle
          ? `<div class="row">${['bolt', 'burst']
              .filter((id) => f.levels[id])
              .map((id) => castButton(w, id, ruin.id))
              .join('')}
      ${go('Sparkles', 'Spellbook', 'spells')}${btn('Retreat', 'retreat', {}, 'danger')}</div>`
          : '<p>Send up to four stationed dots to fight automatically. Fallen dots retreat to heal. Each cleared ruin grants five crystals of each color and becomes a permanent scouting beacon.</p>'
      }</div>
    <h3>${battle ? 'Expedition' : 'Choose your expedition · ' + party.length + '/4'}</h3>
    ${soldiers
      .map(
        (d) => `<div class="between"><div><strong>${esc(d.name)}</strong>
        <small>${esc(d.status)}</small>${health(d)}</div>
        ${
          battle
            ? f.levels.mend
              ? castButton(w, 'mend', d.id)
              : ''
            : btn(
                party.includes(d.id) ? 'Remove ' + d.name : 'Send ' + d.name,
                'party',
                { id: d.id },
                party.includes(d.id) ? 'primary' : '',
                party.length >= 4 && !party.includes(d.id),
              )
        }</div>`,
      )
      .join('')}
    ${!battle && !soldiers.length ? '<p>Assign military dots to a station or recall a patrol.</p>' + go('Home', 'Buildings', 'buildings') : ''}
    ${!battle ? btn('Confirm challenge', 'challenge', { target: ruin.id, actors: party }, 'primary', !party.length) : ''}`
}

export function aimTarget(aim: Aim, selected: Entity[]) {
  const kind = spells[aim.params.spell || '']?.aim
  if (kind === 'plant') return selected.find((e) => e.kind === 'building' && processors[e.type])?.id
  if (kind === 'deposit') return selected.find((e) => e.kind === 'resource')?.id
  if (kind === 'soldier') return selected.find((e) => e.kind === 'dot' && e.dotType === 'military')?.id
}

export function spellParams(aim: Aim) {
  return {
    id: aim.params.spell,
    ...(aim.from || aim.pos),
    exit: aim.from ? aim.pos : undefined,
    target: aim.target,
  }
}

export function aimPanel(w: World, aim: Aim) {
  const spell = aim.params.spell
  const issue = spell ? canCast(w, spell, spellParams(aim)) : ''
  const desc = !spell
    ? 'Choose the far end of the patrol route.'
    : spell === 'gate'
      ? aim.from
        ? 'Choose the one-way exit.'
        : 'Choose the entrance.'
      : aim.target
        ? w.entities[aim.target].name
        : spells[spell].description
  return `<div class="aim glass"><strong>${spell ? spells[spell].name : 'Set patrol route'}</strong>
    <small>${esc(desc)}</small>${issue ? '<small class="warn">' + esc(issue) + '</small>' : ''}
    <div class="row">${btn('Cancel', 'cancelAim')}${btn(spell === 'gate' && !aim.from ? 'Set entrance' : 'Confirm', 'commit', {}, 'primary', !!issue)}</div></div>`
}
