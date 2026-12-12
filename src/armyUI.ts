import { World, Entity, Faction, ID, Point, dist, live } from './model'
import { esc, attr, btn, nav, focus, UI } from './ui'
import { finishes, military as M, Objective, Stance } from './military'
import { forecast, journey, people, Ritual } from './ritual'
import { candidates, companies, Company } from './companies'
import { labor } from './labor'
import { beds } from './economy'
import { count } from './stock'
import { bonus } from './civic'

const seconds = (t: number) => (t / 20).toFixed(1) + ' s'
function select(key: string, choices: [string, string][], value: string) {
  return (
    '<select ' +
    attr('set', { key }) +
    '>' +
    choices
      .map(
        ([k, label]) =>
          '<option value="' +
          esc(k) +
          '" ' +
          (k === value ? 'selected' : '') +
          '>' +
          esc(label) +
          '</option>',
      )
      .join('') +
    '</select>'
  )
}
function set(label: string, key: string, value: any, cls = '', disabled = false) {
  return btn(label, 'set', { key, value }, cls, disabled)
}
export function ritualStrip(u: UI) {
  const { f, w } = u,
    r: Ritual = f.ritual
  if (!r || f.state === 'Alive') return ''
  if (f.state === 'Extinct')
    return '<div class="row"><strong>' + esc(r.cause) + '</strong>' + nav('Final record', 'ritual') + '</div>'
  if (f.state === 'Reviving') return '<strong>Returning · ' + r.q + ' gave their lives</strong>'
  return `<div class="procession-strip"><div>
  <strong>${r.offered} / ${r.q} offered</strong> · ${r.queue.length} approaching
  <br><small class="${r.remaining < 160 ? 'warn' : ''}">${seconds(r.remaining)} left · Temple ${Math.ceil(w.entities[f.temple].hp)} / 1,200</small>
  <div class="meter"><i style="width:${(100 * r.offered) / r.q}%"></i></div></div>
  ${u.panel === 'ritual' ? '' : nav('Altar', 'ritual')}</div>`
}
function procession(u: UI, r: Ritual) {
  const { w, f, q, view } = u,
    t = w.entities[f.temple],
    n = 8
  const all = r.eligible
    .map((id) => w.entities[id])
    .filter((e) =>
      (e.name + ' ' + e.id + ' ' + w.entities[e.home]?.name).toLowerCase().includes(q.toLowerCase()),
    )
  const page = Math.min(Math.max(0, Math.ceil(all.length / n) - 1), Number(view.volunteerPage || 0))
  const arrivals = finishes(
    r.queue.map((item) => journey(w.entities[item.id], t)),
    r.service,
  )
  const next = r.queue[0],
    last = arrivals.at(-1) || 0
  const full = r.offered + r.queue.length >= r.q
  const single = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block'
  // Fixed slots keep the next person's action in place even while someone
  // ahead of them arrives, disappears or causes a warning.
  return `<p style="margin:0 0 6px">Choose civilians to pray. Each one who reaches the altar gives their life.</p>
  <div class="procession-order">
  ${set('‹', 'volunteerPage', page - 1, '', !page).replace('<button ', '<button aria-label="Previous page" ')}
  <div>
  <strong style="${single}">${next ? `Next · ${esc(w.entities[next.id].name)} in ${seconds(arrivals[0])}` : 'No one approaching yet'}</strong>
  <div class="meter"><i style="width:${(r.service / 17) * 100}%"></i></div>
  <small style="display:block;overflow:auto;white-space:nowrap" tabindex="0">${last > r.remaining ? '<span class="warn">Line exceeds deadline</span> · ' : ''}
  ${page + 1}/${Math.max(1, Math.ceil(all.length / n))} · ${r.queue.map((p) => esc(w.entities[p.id].name)).join(' → ') || 'Late choices delay all.'}</small></div>
  ${set('›', 'volunteerPage', page + 1, '', n * (page + 1) >= all.length).replace('<button ', '<button aria-label="Next page" ')}</div>
  ${all
    .slice(n * page, n * (page + 1))
    .map((e) => {
      const p = r.queue.find((v) => v.id === e.id),
        travel = journey(e, t),
        late = Math.max(last, travel) + (r.q - r.offered - r.queue.length) * 17 > r.remaining
      const label = e.dead ? (e.offered ? 'Offered' : 'Lost') : p ? '№ ' + p.seq : 'Pray'
      const name = esc(e.name),
        job = esc(p?.role || e.role)
      const detail = esc(w.entities[e.home]?.name) + ' · ' + esc(e.history.at(-1) || 'Born at tick ' + e.born)
      const action = btn(
        label,
        'offer',
        { target: e.id, death: r.tick },
        late ? 'danger' : 'primary',
        e.dead || !!p || full,
      )
      return `<div class="card" style="padding:8px;margin:6px 0" id="candidate-${esc(e.id)}">
    <div style="display:grid;grid-template-columns:minmax(0,1fr) auto 5.1em;gap:5px">
    <span><strong style="${single}">${name}</strong><small style="${single}" class="${late && !p && !full ? 'warn' : ''}">${late && !p && !full ? 'Too late' : seconds(travel)} · ${job}</small></span>
    ${focus('Find', e.id).replace('<button ', '<button aria-label="Find ' + name + '" ')}
    ${action.replace('<button ', '<button aria-label="' + label + ' · ' + name + ' · ' + job + '" ')}</div>
    <small style="display:block;white-space:nowrap;overflow:auto" tabindex="0">${detail}</small></div>`
    })
    .join('')}`
}
function legacy(u: UI, r: Ritual) {
  const { w, f } = u
  const people = Object.values(w.entities)
    .filter((e) => e.owner === f.id && e.kind === 'dot')
    .sort((a, b) => (b.died || w.tick) - b.born - ((a.died || w.tick) - a.born))
  const homes = Object.values(w.entities).filter(
    (e) => e.owner === f.id && ['temple', 'hub'].includes(e.type),
  )
  const known = Object.values(w.factions).filter(
    (v) => v !== f && v.state === 'Extinct' && f.sightings?.[v.temple],
  )
  return `<h3>${esc(f.name)} · final record</h3><p class="warn">${esc(r.cause)}</p>
  <p>${r.offered} / ${r.q} offered · ${r.lost.length} lost during prayer<br>${f.peak || r.p} at the height of the settlement · ${people.filter((e) => !e.dead).length} survived</p>
  ${people[0] ? '<h4>Longest service</h4><p>' + esc(people[0].name) + ' · ' + seconds((people[0].died || w.tick) - people[0].born) + '<br>' + esc(people[0].history.join(' · ')) + '</p>' : ''}
  <h4>Settlements</h4><div class="row">${homes.map((e) => focus(e.name, e.id)).join('')}</div>
  ${known.length ? '<h4>Fallen neighbors</h4>' + known.map((v) => esc(v.name)).join(', ') : ''}
  <p>${r.losses.map((p) => esc(w.entities[p.id].name)).join(' · ')}</p>`
}
function inheritance(u: UI) {
  const { w, e, f } = u
  const open = live(w, f.id)
    .filter((b) => b.built && ['hub', 'temple'].includes(b.type))
    .reduce((n, b) => n + Math.max(0, beds(w, b)), 0)
  return (
    `<h3>${esc(e.name)} · ${esc(w.factions[e.owner].name)}</h3><p>Bring the living ship within 80. Current distance ${Math.round(dist(e, w.entities[f.god]))}.</p>` +
    (e.survivor
      ? `<p>Former ${esc(e.oldRole)} · ${e.xp || 0} XP. ${open} beds open. One bed reserved until arrival.</p>${btn(e.destination ? 'On the way' : 'Offer sanctuary', 'inherit', { target: e.id }, 'primary', !!e.destination)}`
      : e.foundation && e.type === 'temple'
        ? `<p>${esc(e.relic)} · ${M.relics.find((v) => v.name === e.relic)?.description}. The first investigation preserves this memory. Does not stack.</p>${btn(e.investigator ? 'Already claimed' : 'Investigate', 'inherit', { target: e.id }, 'primary', !!e.investigator)}`
        : e.kind !== 'building' || !e.built || e.type === 'hub'
          ? '<p>The site is beyond recovery.</p>'
          : `<p>One idle civilian and a city center within 360. Work takes 12 seconds on site and stops during combat. Dismantling yields 60% of installed costs in a cache here.</p>
     ${e.claimant ? 'Work underway · ' + Math.floor(e.restore / 2.4) + '%' : '<div class="row">' + btn('Restore structure', 'inherit', { target: e.id }, 'primary') + btn('Dismantle', 'inherit', { target: e.id, salvage: true }, 'danger') + '</div>'}`)
  )
}
function ritualPanel(u: UI) {
  const { w, f, e } = u,
    r: Ritual = f.ritual
  if (f.state === 'Fallen') return procession(u, r)
  if (f.state === 'Extinct') return legacy(u, r)
  if (f.state === 'Reviving') return '<p>The altar is quiet. Your god is returning.</p>'
  if (w.factions[e.owner]?.state === 'Extinct') return inheritance(u)
  const p = forecast(w, f),
    t = w.entities[f.temple]
  const ore = live(w)
    .filter((v) => v.kind === 'resource' && v.type === 'O' && v.surveyed?.[f.id])
    .sort((a, b) => dist(a, t) - dist(b, t))[0]
  const route = (w.routes ?? []).filter(
    (v: any) => v.f === f.id && !v.founding && w.entities[v.a]?.home !== w.entities[v.b]?.home,
  )
  const vacant = r?.losses?.find((v) => v.route || v.site)
  const recovering = r?.returned
    ? `<h3>A second dawn</h3><p>${r.q} lives given · ${r.lost.length} lost on the way.</p>
    <p>${r.losses.map((a) => esc(w.entities[a.id].name) + ' · ' + esc(a.role)).join('<br>')}</p>
    ${f.restored ? focus(w.entities[f.restored.id].name + ' took over', f.restored.id) : vacant?.route ? nav('Check the missing carrier', 'routes') : vacant?.site ? focus('Check the vacant post', vacant.site) : ''}
    ${ore ? focus('Nearest ore', ore.id) : ''}
    <p>${route.filter((v: any) => v.paused).length} of ${route.length} export routes paused.
    Emergency work suspends optional exports and raises enabled mining, hauling, building and repair to maximum. It sets study and worship to Off. Existing job locks stay in place.</p>
    ${btn(f.emergency ? 'Restore priorities' : 'Start emergency work', 'emergency')}<hr>`
    : ''
  return `${recovering}<h3>If I fall now</h3>
  <p>${p.c} civilians · ${p.p} people worldwide<br>Temple integrity ${Math.ceil(t.hp)} / 1,200</p>
  <div class="card"><h3>${p.q} lives · ${seconds(p.d)}</h3>
  <p>The price is set by ${p.c === 0 && p.p === 0 ? 'the minimum of one life' : 40 * p.c >= 12 * p.p ? '40% of civilians' : '12% of everyone'}, rounded up. This includes distant cities. Service takes 0.85 seconds per person.</p>
  <p><strong class="${p.likely >= p.q ? 'good' : 'warn'}">${p.likely} / ${p.q} likely</strong> at one choice per second<br>
  ${p.reach} possible with instant choices</p>
  <small>Nearest first, direct travel, no further losses. Actual order and combat may change the outcome. No volunteers selected.</small></div>
  <h4>Journey to the altar</h4>
  ${people(w, f)
    .filter((e) => e.role !== 'soldier' && e.name.toLowerCase().includes(u.q.toLowerCase()))
    .sort((a, b) => dist(a, t) - dist(b, t))
    .slice(0, 30)
    .map(
      (e) =>
        `<div class="between">${focus(e.name, e.id)}<span>${esc(e.role)} · ${seconds(journey(e, t))}</span></div>`,
    )
    .join('')}
  ${focus('Find temple', f.temple)}`
}
function policies(u: UI, b: Entity) {
  const { w, f, view } = u,
    reserve = Math.min(100, Math.max(0, Math.trunc(view.refitReserve ?? 4)))
  const seniors = people(w, f).filter((e) => e.role === 'soldier' && e.rank > 0)
  const tutor = w.entities[b.instructor]
  const teacher = bonus(f, 'g5')
    ? `<h4>Veteran school</h4>
  <p>${tutor && !tutor.dead ? esc(tutor.name) + (dist(tutor, b) < 80 ? ' on site' : ' beyond range') : 'No instructor'}. Rally a veteran within 80 for ${bonus(f, 'g5')} XP on first graduation.</p>
  <label>Instructor ${select('teacher', [['', 'No instructor'], ...seniors.map((e) => [e.id, e.name] as [ID, string])], view.teacher ?? b.instructor ?? '')}</label>
  ${btn('Assign instructor', 'instructor', { target: b.id, id: view.teacher ?? b.instructor ?? '' })}`
    : ''
  return `<details><summary>Refit policy${b.keepRefit === undefined ? '' : ' · automatic'}</summary>
    <p>Call an eligible soldier back for a refit when safe and close to home. Only order materials if each local stock will stay above the reserve.</p>
    ${b.keepRefit === undefined ? `<label>Reserve per good<input type="number" min="0" max="100" value="${reserve}" ${attr('set', { key: 'refitReserve' })}></label>` : '<p>Keep ' + b.keepRefit + ' of each good.</p>'}
    ${btn(b.keepRefit === undefined ? 'Enable automatic refits' : 'Manual refits only', 'autoRefit', { target: b.id, reserve })}</details>${teacher}`
}
function draft(u: UI, grounds: Entity[]) {
  const { w, f, view, e } = u
  const b = grounds.find((v) => v.id === view.ground) || grounds.find((v) => v.id === e.id) || grounds[0]
  if (!b)
    return (
      '<p>At Industry, build and power a training ground. Each recruit keeps a bed and needs 2 alloy and 12 seconds in a training bay.</p>' +
      nav('Build', 'build')
    )
  const role = view.jobs || 'all',
    limit = Math.min(40, Math.max(1, Math.trunc(view.amount ?? 4))),
    min = Math.max(0, Math.trunc(view.minimum ?? 4))
  const pool = candidates(w, b).filter((v) => role === 'all' || v.role === role)
  const selected = pool.includes(e) ? [e, ...pool.filter((v) => v !== e)] : pool
  const crew = selected.slice(0, limit),
    ids = crew.map((v) => v.id)
  const local = people(w, f).filter(
    (v) => v.home === b.home && v.role !== 'soldier' && !v.service && !v.draft,
  )
  const after = local.length - ids.length
  const trainees = people(w, f).filter((e) => e.service?.ground === b.id || e.draft?.ground === b.id)
  const lines = companies(f).filter((c) => c.members.length && c.members.length + ids.length <= M.companySize)
  const company = lines.find((v) => v.id === view.reinforce)?.id
  const params = { target: b.id, ids, minimum: min, company }
  return `<h3>Training ground</h3>
  <label>Location ${select(
    'ground',
    grounds.map((v) => [v.id, v.name + ' · ' + w.entities[v.home].name]),
    b.id,
  )}</label>
  <p>${b.powered ? 'Powered' : 'No power'} · ${count(b.inv, 'A')} alloy here · ${trainees.length} waiting or training</p>
  ${trainees.map((v) => '<small>' + esc(v.name) + ' · ' + esc(v.status) + '</small><br>').join('')}
  <div class="row"><label>Enlist <input type="number" min="1" max="40" value="${limit}" ${attr('set', { key: 'amount' })}></label>
  <label>Keep working <input type="number" min="0" value="${min}" ${attr('set', { key: 'minimum' })}></label></div>
  <label>Eligible roles ${select(
    'jobs',
    [
      ['all', 'Any unlocked worker'],
      ['auto', 'Idle'],
      ['mine', 'Miners'],
      ['haul', 'Haulers'],
      ['build', 'Builders'],
      ['operate', 'Operators'],
    ],
    role,
  )}</label>
  ${lines.length ? `<label>Join ${select('reinforce', [['', 'New company'], ...lines.map((v) => [v.id, v.name + ' · ' + v.members.length + '/40'] as [ID, string])], company || '')}</label>` : ''}
  ${labor(w, f, ids, 'draft')}
  <p>${crew.length * 2} alloy · ${crew.reduce((n, v) => n + count(v.inv), 0)} goods to deliver first. Two bays, 12 s each before research. A trainee remains civilian until graduation.</p>
  ${after < min ? `<p class="warn">Leaves ${after} civilians. This breaks your reserve.</p>${btn('Break reserve · enlist ' + ids.length, 'enlist', { ...params, minimum: 0 }, 'danger', !ids.length || !b.powered)}` : btn('Enlist ' + ids.length, 'enlist', params, 'primary', !ids.length || !b.powered)}<hr>${policies(u, b)}`
}
function companyPanel(u: UI, c: Company) {
  const { w, f, view } = u
  const units = c.members.map((id) => w.entities[id]).filter((v) => v && !v.dead)
  const lead = units.find((v) => v.id === c.commander) || units[0]
  if (!lead) return '<p>Awaiting recruits.</p>'
  const objective: Objective = view.objective || 'Guard',
    stance: Stance = view.stance || 'Balanced'
  const group = !!view.groupOrder && companies(f).filter((v) => v.members.length).length > 1
  const params = { company: c.id, objective, stance, group }
  const recall = {
    company: c.id,
    group,
    objective: 'Rally',
    stance: 'Cautious',
    target: f.temple,
    x: w.entities[f.temple].x,
    y: w.entities[f.temple].y,
  }
  const options = (obj: object): [string, string][] => Object.keys(obj).map((key) => [key, key])
  return `<div class="card"><div class="between"><strong>${esc(c.phase)} · ${esc(c.order.stance)}</strong>${focus('Find', lead.id)}</div>
  <p>${units.length} in uniform · ${c.losses} lost · ${c.queue.length} queued<br>Commander ${esc(lead.name)}</p>
  ${c.report ? '<small>' + esc(c.report) + '</small>' : ''}</div>
  <div class="row"><label>Objective ${select('objective', options(M.order), objective)}</label>
  <label>Stance ${select('stance', options(M.stance), stance)}</label></div>
  <p>${M.order[objective]} Withdraw at ${M.stance[stance]}% losses or critical health.</p>
  ${companies(f).filter((v) => v.members.length).length > 1 ? `<label><input type="checkbox" ${attr('set', { key: 'groupOrder' })} ${group ? 'checked' : ''}>Send to every company</label>` : ''}
  <div class="row">${btn('Set target', 'aim', { action: 'objective', params, label: objective + ' · ' + stance }, 'primary')}
  ${btn('Queue', 'aim', { action: 'objective', params: { ...params, queue: true }, label: 'Queue ' + objective })}${btn('Recall', 'objective', recall)}</div>
  <h4>Service record</h4>
  ${units
    .filter((e) => e.name.toLowerCase().includes(u.q.toLowerCase()))
    .map((e) => {
      const rank = M.soldier[e.rank || 0],
        next = M.soldier[(e.rank || 0) + 1]
      return `<div class="card"><div class="between"><strong>${esc(e.name)} · ${rank.name}</strong>${focus('Find', e.id)}</div>
    <p>${e.xp || 0} XP · ${Math.ceil(e.hp)} / ${e.maxHp} HP<br>${rank.detail}</p>
    ${
      e.service
        ? esc(e.status)
        : `<div class="row">${
            next
              ? btn(
                  next.name +
                    ' · ' +
                    next.xp +
                    ' XP · ' +
                    Object.entries(next.cost)
                      .map(([k, n]) => n + k)
                      .join(' '),
                  'refit',
                  { target: e.id },
                  '',
                  e.xp < next.xp,
                )
              : ''
          }
    ${btn('Demobilize', 'demobilize', { target: e.id })}</div>`
    }</div>`
    })
    .join('')}`
}
export function panelWar(u: UI) {
  if (u.panel === 'ritual') return ritualPanel(u)
  if (u.panel !== 'army') return ''
  const { w, f, view, e } = u
  const grounds = live(w, f.id).filter((b) => b.type === 'training' && b.built)
  const lines = companies(f).filter((c) => c.members.length)
  const selected =
    view.company ?? e.company ?? (e.type === 'training' || e.kind === 'dot' ? 'new' : lines[0]?.id)
  const c = lines.find((v) => v.id === selected)
  return (
    '<div class="row">' +
    lines.map((v) => set(v.name, 'company', v.id, c === v ? 'primary' : '')).join('') +
    set('Enlist', 'company', 'new', c ? '' : 'primary') +
    '</div>' +
    (c ? companyPanel(u, c) : draft(u, grounds))
  )
}
