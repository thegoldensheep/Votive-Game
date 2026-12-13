import { ready, casterReady, formations, nextWave, ruinRank, ruinStats, wounded } from './encounters'
import { energyFraction, unavailable } from './energy'
import { manaCap } from './faith'
import { canCast, spells, spellTerms } from './divine'
import { goods, numerals, processors } from './data'
import { dotName, fieldNames, maxHealth, soldierStats, stationOf } from './military'
import { pouchCapacity, wingReadyIssue } from './outpost'
import { stored } from './production'
import { dist, live, type Entity, type Formation, type Point, type World } from './model'
import { attr, btn, esc, focus, go, icon, nav, type Icon } from './ui'
import type { Session } from './display'
import './expedition.css'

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
const health = (hp: number, max: number) => {
  return `<small>${Math.ceil(hp)} / ${max} health</small>
    <span class="meter"><i style="width:${(100 * hp) / max}%"></i></span>`
}
const vitals = (e: Entity) => health(e.hp ?? maxHealth(e), maxHealth(e))

function stats(w: World, d: Entity) {
  const { damage, attackSpeed, armor, targets, splash, healing } = soldierStats(w, d)
  const area = targets ? ` · ${Math.round(splash * 100)}% splash to ${targets}` : ''
  return `<small>${damage} attack · ${attackSpeed}/s · ${Math.round(armor * 100)}% armor${area} · Recover ${healing} HP/s</small>`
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
    return ruinSummary(w, e) + `<div class="row">${nav(f.encounter?.ruin === e.id ? 'View battle' : 'Plan a challenge', 'challenge', e.id)}</div>`
  }
  const caster = stationOf(w, e)
  if (e.dotType !== 'military' && !caster) return ''
  const profile = vitals(e) + (caster ? '' : stats(w, e))
  if (unavailable(e)) return profile
  let duty: string
  if (e.inBattle && f.encounter) duty = nav('View battle', 'challenge', f.encounter.ruin)
  else if (e.patrol) duty = btn('Recall patrol', 'recall', { actor: e.id })
  else if (e.returningHome) duty = '<small>Returning to recover</small>'
  else if (caster) duty = go('Shield', 'Known ruins', 'ruins')
  else if (!f.levels.patrol) duty = go('Atom', 'Research patrols', 'research')
  else if (!ready(w, e)) duty = '<small>Assign to a military station to patrol.</small>'
  else duty = btn('Set patrol route', 'aim', { type: 'patrol', actor: e.id })
  return `<h3>Military duty</h3>${profile}<div class="row">${duty}
    ${wounded(w, e) && f.levels.mend ? castButton(w, 'mend', e.id) : ''}</div>`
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

const formationInfo: Record<Formation, [string, string]> = {
  shield: ['Shield Wall', '25% less direct damage taken · 10% less damage dealt'],
  assault: ['Assault', '15% more damage dealt · 10% more damage taken'],
  spread: ['Spread', '50% less area damage taken · 5% less damage dealt'],
}

export function ruinSummary(w: World, ruin: Entity) {
  const rank = ruinRank(w, ruin)
  const { name, reward, hp } = ruinStats(w, ruin)
  return `<strong>${numerals[rank - 1]} · ${name}</strong>
    <small>${hp} HP · ${rank - 1} escort${rank === 2 ? '' : 's'} · ${reward} crystals of each color</small>
    <small>Recommended level ${numerals[rank - 1]}${rank === 4 ? ' with spell support' : ''}</small>`
}

// Re-check availability as time passes while the player assembles an expedition.
// A station can send its casters only while represented by at least one soldier.
function roster(w: World, selection: string[]) {
  const actors = selection.filter((id) => ready(w, w.entities[id]))
  const stations = new Set(actors.map((id) => w.entities[id].post))
  const support = selection.filter((id) => {
    const d = w.entities[id]
    return d && d.dotType === 'faith' && stations.has(d.post) && casterReady(w, d)
  })
  return { actors, stations, support }
}

export function editParty(w: World, selection: string[], id: string, move?: number) {
  const { actors, support } = roster(w, selection)
  const list = w.entities[id]?.dotType === 'faith' ? support : actors
  const index = list.indexOf(id)
  if (move) {
    if (index >= 0 && list[index + move]) list.splice(index + move, 0, ...list.splice(index, 1))
  } else if (index >= 0) list.splice(index, 1)
  else if (list.length < (list === support ? 2 : 4)) list.push(id)
  return [...actors, ...roster(w, [...actors, ...support]).support]
}

function fieldLoadout(w: World, d: Entity) {
  const cap = pouchCapacity(w)
  const lessons = (d.fieldSpells ?? []).map((spell) => {
    const wait = Math.ceil(((d.fieldCooldowns?.[spell] ?? 0) - w.tick) / 20)
    return fieldNames[spell] + (wait > 0 ? ' (' + wait + 's)' : '')
  })
  return `<small>${lessons.join(' · ') || 'No field spells learned'}</small>
    <div class="row"><small class="gem Purple">${d.pouch?.Purple ?? 0}/${cap} Purple</small>
    <small class="gem Lime">${d.pouch?.Lime ?? 0}/${cap} Lime</small>
    <small>${d.fieldMode ?? 'balanced'} priority</small></div>`
}

function combatant(w: World, d: Entity, controls: string, label: string) {
  return `<div class="expedition-unit">
    <strong>${icon(d.dotType === 'faith' ? 'Triangle' : 'Square', 15)}${esc(dotName(w, d))} · ${numerals[d.level - 1]}</strong>
    <small>${esc(d.status)} · ${d.infinite ? 'Infinite energy' : Math.ceil(100 * energyFraction(d)) + '% energy'}</small>
    ${vitals(d)}${d.dotType === 'faith' ? fieldLoadout(w, d) : stats(w, d)}
    ${label}${controls}</div>`
}

function enemies(w: World, ruin: Entity) {
  const battle = w.factions.p.encounter
  const { hp, damage, escortHP, escortDamage, wave } = ruinStats(w, ruin)
  const escorts = battle?.escorts ?? Array<number>(ruinRank(w, ruin) - 1).fill(escortHP)
  const wait = nextWave(w)
  const pulse = wait === undefined ? '' :
    `<strong class="${wait <= 1 ? 'warn' : ''}"> · Wave in ${Math.ceil(wait)}s</strong>`
  return `<div class="expedition-grid enemies"><div>
    <strong>Guardian</strong><small>${damage} direct damage/s</small>${health(ruin.hp ?? hp, hp)}
    </div>${escorts.map((n, i) => `<div><strong>Escort ${i + 1}</strong>
      <small>${escortDamage} damage/s</small>${health(n, escortHP)}</div>`).join('')}</div>
    ${wave && (ruin.hp ?? hp) > 0 ? `<small>${wave} area damage every 4s${pulse}</small>` : ''}`
}

export function challengeFooter(w: World, ruin: Entity, party: string[], chosen?: Formation) {
  const f = w.factions.p
  if (f.encounter || f.loot || ruin.defeated) return ''
  const { actors, support } = roster(w, party)
  const formation = chosen ?? f.formation ?? 'shield'
  return `<div class="between expedition-confirm"><strong>${actors.length}/4 soldiers · ${support.length}/2 casters</strong>
    ${btn('Confirm challenge', 'challenge', { target: ruin.id, actors, support, formation }, 'primary', !actors.length)}</div>`
}

export function challengePanel(w: World, ruin: Entity, party: string[], chosen?: Formation) {
  const f = w.factions.p
  const reward = f.loot
    ? '<p class="warn">Some crystals await storage. Make room in the temple or a storehouse before the next challenge.</p>' +
      go('Boxes', 'View storage', 'stock')
    : ''
  if (ruin.defeated) return divineControls(w, ruin) + focus('Locate beacon', ruin.id) + reward
  if (reward) return reward
  const battle = f.encounter
  if (battle && ruin.id !== battle.ruin) return nav('Resolve current challenge', 'challenge', battle.ruin)
  const formation = battle?.formation ?? chosen ?? f.formation ?? 'shield'
  const head = `<div class="between"><div>${ruinSummary(w, ruin)}</div><div>
    <small>${Math.round(dist(ruin, w.entities[f.temple]))} away</small>${focus('Locate', ruin.id)}</div></div>
    ${enemies(w, ruin)}`
  if (battle) {
    const buffs = ([['Battle Blessing', battle.blessingUntil], ['Swift Passage', battle.swiftUntil]] as const)
      .filter(([, end]) => end && end > w.tick)
      .map(([name, end]) => name + ' · ' + Math.ceil((end! - w.tick) / 20) + 's')
    return `${head}<div class="row">${['bolt', 'burst'].filter((id) => f.levels[id])
        .map((id) => castButton(w, id, ruin.id)).join('')}
      ${go('Sparkles', 'Spellbook', 'spells')}${btn('Retreat', 'retreat', {}, 'danger')}</div>
      <h3>Expedition · ${battle.legacy ? 'Classic' : formationInfo[formation][0]}</h3><small class="good">${buffs.join(' · ')}</small>
      <div class="expedition-grid">${[...battle.units, ...(battle.support ?? [])].map((id) => {
        const d = w.entities[id]
        const station = w.entities[d.post!]
        const cast = d.fieldCast && d.fieldCastAt !== undefined && w.tick - d.fieldCastAt < 40
          ? `<small class="good">Cast ${fieldNames[d.fieldCast]}</small>` : ''
        return combatant(w, d, f.levels.mend ? castButton(w, 'mend', id) : '',
          `<small>${esc(station.name)} · ${coordinates(station)}</small>` + cast)
      }).join('')}</div>`
  }

  const { actors, stations, support } = roster(w, party)
  const positions = actors.map((id, i) => {
    const d = w.entities[id]
    return `<div class="between"><strong>${i === 0 ? 'Front' : i + 1} · ${esc(d.name)}</strong>
      <div class="row">
      ${btn('Earlier', 'party', { id, move: -1 }, '', !i)}
      ${btn('Later', 'party', { id, move: 1 }, '', i === actors.length - 1)}</div></div>`
  }).join('')
  const groups = new Map<Entity, Entity[]>()
  for (const d of live(w, 'p')) {
    const station = ready(w, d) ? w.entities[d.post!] : stationOf(w, d)
    if (!station) continue
    if (!groups.has(station)) groups.set(station, [])
    groups.get(station)!.push(d)
  }
  const staff = [...groups].map(([station, group]) => {
    const cards = group.sort((a, b) => Number(a.dotType === 'faith') - Number(b.dotType === 'faith')).map((d) => {
      const caster = d.dotType === 'faith'
      const list = caster ? support : actors
      const selected = list.includes(d.id)
      const blocker = caster && (wingReadyIssue(w, d) ||
        (!stations.has(station.id) && 'Select a soldier from this station first.'))
      const button = btn((selected ? 'Remove ' : 'Send ') + d.name, 'party', { id: d.id }, selected ? 'primary' : '',
        !selected && (!!blocker || list.length >= (caster ? 2 : 4)))
      return combatant(w, d, button, blocker ? `<small class="warn">${esc(blocker)}</small>` : '')
    })
    return `<h3>${esc(station.name)} · ${coordinates(station)}</h3><div class="expedition-grid">${cards.join('')}</div>`
  }).join('')
  const low = actors.some((id) => w.entities[id].level < ruinRank(w, ruin))
  return `${head}<h3>Formation</h3>
    <div class="formations">${formations.map((key) =>
      `<button ${attr('formation', { formation: key })} aria-pressed="${formation === key}">
      <strong>${formationInfo[key][0]}</strong><small>${formationInfo[key][1]}</small></button>`).join('')}</div>
    <h3>Choose your expedition</h3>
    <small>The front soldier takes direct hits. Each caster needs a soldier from their station. Injured dots retreat to recover.</small>
    ${staff || '<p>Assign military dots to a station or recall a patrol.</p>' + go('Home', 'Buildings', 'buildings')}
    ${positions ? '<h3>Marching order</h3>' + positions : ''}
    ${low ? '<p class="warn">Some soldiers are below the recommended level. Bring magic or train them before departure.</p>' : ''}`
}

export function aimTarget(w: World, aim: Aim, selected: Entity[]) {
  const kind = spells[aim.params.spell || '']?.aim
  if (kind === 'plant') return selected.find((e) => e.kind === 'building' && processors[e.type])?.id
  if (kind === 'deposit') return selected.find((e) => e.kind === 'resource')?.id
  if (kind === 'soldier') return selected.find((e) => wounded(w, e))?.id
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
