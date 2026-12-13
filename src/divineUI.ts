import { interference } from './gates'
import { formations, nextWave, ruinRank, ruinStats, wounded } from './encounters'
import { expeditionForecast } from './expeditionForecast'
import { energyFraction, unavailable } from './energy'
import { activePrayer, manaCap } from './faith'
import { canCast, redirectSpent, spells, spellTerms } from './divine'
import { goods, numerals, processors } from './data'
import { dotName, fieldNames, maxHealth, soldierSeats, soldierStats, stationOf } from './military'
import { pouchCapacity } from './outpost'
import { unitCounts, unitIssue, unitRoster, unitStation } from './units'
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
  return `<small>${Math.min(max, Math.ceil(hp))} / ${max} health</small>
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
    return `<div class="row">${go('Star', f.age === 1 ? 'Ascension' : f.work?.synced ? 'Age III' : 'Age II', 'ages')}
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
  else if (e.returningHome) duty = '<small>Returning to recover</small>'
  else {
    const station = unitStation(w, e)
    duty = station ? nav('Command at station', 'inspect', station.id)
      : '<small>Assign to a military station to join a unit.</small>'
  }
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
      <small>${coordinates(g.entrance)} → ${coordinates(g.exit)}</small>
      <small>${g.active ? 'Paying' : 'Idle · when active'} ${1 + (index === 0 ? interference(f,w.tick) : 0)} mana/s${index === 0 && interference(f,w.tick) ? ' · Interference' : ''}</small></div>
      <div class="row">${btn('Locate', 'locateGate', { index })}${btn(g.enabled ? 'Deactivate' : 'Activate', 'toggleGate', { index })}
      ${f.gift === 'gates' ? btn(redirectSpent(f) ? 'Redirect next cycle' : 'Redirect exit', 'aim',
        { type: 'spell', spell: 'gate', redirect: index }, '', redirectSpent(f)) : ''}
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
        ${id === 'revelation' ? '<small>Active worshippers · ' + activePrayer(w).length + ' of 2 needed to consecrate a site</small>' : ''}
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
    <small>${hp} HP · ${rank - 1} escort${rank === 2 ? '' : 's'} · ${reward} crystals of each color</small>`
}

function challengeEstimate(w: World, ruin: Entity, station: Entity, formation: Formation) {
  const estimate = expeditionForecast(w, ruin, station, formation)
  if (!estimate) return ''
  const { outcome, remainingHP, losses, seconds, arrivalEnergy, firstLoss, exhausted } = estimate
  if (outcome === 'uncertain') return '<small>Journey or battle exceeds the three-minute forecast.</small>'
  const win = outcome === 'victory'
  const issue = exhausted ? 'Soldiers run out of energy. Rest before setting out.' :
    losses ? 'First frontline loss after ' + firstLoss + 's in combat. Bring healing or more soldiers.' :
    'The frontline holds.'
  const arrival = Number.isFinite(arrivalEnergy) ? ' · At least ' + arrivalEnergy + 's of energy on arrival' : ''
  return `<section class="card"><strong class="${win ? 'good' : 'warn'}">
    ${win ? 'Likely victory' : 'Likely retreat'} in ${seconds}s · ${losses} soldier${losses === 1 ? '' : 's'} withdrawn</strong>
    <small>${win ? '' : Math.ceil(remainingHP) + ' guardian HP left. '}${issue}</small>
    <small>Current gates and field magic, without God spells${arrival}</small></section>`
}

// Keep only a station ID, so membership can change while the panel is open.
export function editParty(w: World, selection: string[], id: string) {
  const station = w.entities[id]
  if (id === selection[0]) return []
  if (!station || station.type !== 'station' || unitIssue(w, station)) return selection
  return [id]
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
    <small>${esc(d.status)} · ${d.infinite ? 'Infinite energy' : Math.ceil(100 * energyFraction(d, w)) + '% energy'}</small>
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
  const station = w.entities[party[0]]
  const members = station?.type === 'station' ? unitRoster(w, station) : []
  const ready = station?.type === 'station' && !unitIssue(w, station, members)
  const summary = ready ? unitCounts(members).label : 'Choose a ready unit'
  const formation = chosen ?? f.formation ?? 'shield'
  return `<div class="between expedition-confirm"><strong>${summary}</strong>
    ${btn('Confirm challenge', 'challenge', { target: ruin.id, actor: station?.id, formation }, 'primary', !ready)}</div>`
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

  const stations = live(w, 'p').filter((b) => b.type === 'station' && b.built)
  let members: Entity[] = []
  const choices = stations.map((station) => {
    const selected = party[0] === station.id
    const roster = unitRoster(w, station)
    const issue = unitIssue(w, station, roster)
    if (selected && !issue) members = roster
    const { soldiers, faith } = unitCounts(roster)
    const capacity = `${soldiers}/${soldierSeats(station)} soldiers` +
      (station.improvements?.outpost ? ` · ${faith}/2 Faith` : '')
    const label = esc(station.name) + ' · ' + coordinates(station)
    return `<div class="card between" role="group" aria-label="${label}"><div><strong>${label}</strong>
      <small>${capacity}</small>${issue ? '<small class="warn">' + esc(issue) + '</small>' : ''}</div>
      ${btn(selected ? 'Deselect unit' : 'Select unit', 'party', { id: station.id },
        selected ? 'primary' : '', !selected && !!issue)}</div>`
  }).join('')
  const cards = members.map((d, i) =>
    combatant(w, d, '', i === 0 ? '<small class="good">Front · Takes direct hits</small>' : ''),
  ).join('')
  return `${head}<h3>Formation</h3>
    <div class="formations">${formations.map((key) =>
      `<button ${attr('formation', { formation: key })} aria-pressed="${formation === key}">
      <strong>${formationInfo[key][0]}</strong><small>${formationInfo[key][1]}</small></button>`).join('')}</div>
    <h3>Choose your expedition</h3>
    <small>Choose one station. All available soldiers and attached Faith dots march together in seat order.</small>
    ${choices || '<p>Build a military station and assign a soldier.</p>' + go('Home', 'Buildings', 'buildings')}
    ${cards ? challengeEstimate(w, ruin, w.entities[party[0]], formation) +
      '<h3>Marching order</h3><div class="expedition-grid">' + cards + '</div>' : ''}`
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
    redirect: aim.params.redirect,
    ...(aim.from || aim.pos),
    exit: aim.from ? aim.pos : undefined,
    target: aim.target,
  }
}

export function aimPanel(w: World, aim: Aim) {
  const spell = aim.params.spell
  const redirect = aim.params.redirect
  const issue = spell ? canCast(w, spell, spellParams(aim)) : ''
  const entrance = spell === 'gate' && redirect === undefined && !aim.from
  const desc = redirect !== undefined
    ? `Choose a new exit for Gate ${redirect + 1}. Free once per Great Work cycle.`
    : !spell
      ? 'Choose the far end of the patrol route.'
      : spell === 'gate'
        ? entrance ? 'Choose the entrance.' : 'Choose the one-way exit.'
        : aim.target ? w.entities[aim.target].name : spells[spell].description
  return `<div class="aim glass"><strong>${spell ? spells[spell].name : 'Set patrol route'}</strong>
    <small>${esc(desc)}</small>
    ${spell === 'gate' ? '<small>1 mana/s while active' + (interference(w.factions.p, w.tick) ? ' · Interference adds 1 mana/s to the first gate' : '') + '</small>' : ''}
    ${issue ? '<small class="warn">' + esc(issue) + '</small>' : ''}
    <div class="row">${btn('Cancel', 'cancelAim')}${btn(entrance ? 'Set entrance' : 'Confirm', 'commit', {}, 'primary', !!issue)}</div></div>`
}
