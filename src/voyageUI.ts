import { Entity, ID, dist, live } from './model'
import { ages, goods, buildings, uses, canMine, mineAge } from './data'
import { codes, count } from './stock'
import { bonus, way, rawBudget } from './civic'
import { bills } from './discoveries'
import { routes, store, candidates } from './frontier'
import { known, site, visible } from './vision'
import { biome, eclipse, regionGuide, rift, solar, transit } from './regions'
import { labor } from './labor'
import { materialLink, supply } from './materialUI'
import { canDirect } from './economy'
import { UI, attr, btn, esc, focus, nav } from './ui'

const row = (s: string) => '<div class="row">' + s + '</div>'
const card = (s: string) => '<div class="card">' + s + '</div>'
const para = (s: string) => '<p>' + s + '</p>'
const int = (n: number) => Math.round(n)
function choose(key: string, name: string, items: string[][], selected: string) {
  return (
    '<label>' +
    name +
    ' <select ' +
    attr('set', { key }) +
    '>' +
    items
      .map(
        ([v, t]) =>
          '<option value="' + esc(v) + '"' + (v === selected ? ' selected' : '') + '>' + esc(t) + '</option>',
      )
      .join('') +
    '</select></label>'
  )
}
const number = (key: string, label: string, n: number, max: number, min = 0) =>
  '<label>' +
  label +
  ' <input type="number" min="' +
  min +
  '" max="' +
  max +
  '" value="' +
  n +
  '" ' +
  attr('set', { key }) +
  '></label>'
const list = (items: Entity[]) => items.map((e) => [e.id, e.name + ' · ' + e.id])
function region({ w, f }: UI, e: Entity) {
  const b = biome(w, e)
  let subtitle = regionGuide[b]
  if (b === 'Solar Reach') {
    const dark = eclipse(w)
    const secs = Math.ceil(((dark ? 6000 : 5400) - (w.tick % 6000)) / 20)
    const cells = live(w, f.id).filter((u) => u.built && biome(w, u) === b)
    const loss = cells.filter((u) => u.type === 'solar').length * 13.5
    const bank = cells.reduce((n, u) => n + (u.charge || 0), 0)
    subtitle += ' · ' + (dark ? 'Recovers' : 'Next eclipse') + ' in ' + secs + ' s'
    if (loss) subtitle += ' · ' + loss + ' generation at risk · ' + int(bank / loss) + ' s aggregate reserve'
  }
  if (b === 'Rift Garden') {
    const cycle = w.tick % 1800
    const slow = cycle >= 1100 && cycle < 1320
    subtitle +=
      ' · ' +
      (slow
        ? 'Transit recovers in ' + Math.ceil((1320 - cycle) / 20)
        : 'Next 11 s flare in ' + Math.ceil(((1100 - cycle + 1800) % 1800) / 20)) +
      ' s'
  }
  return '<h3>' + b + '</h3>' + para(subtitle)
}
function resource(u: UI) {
  const { f, w, e } = u
  if (e.kind !== 'resource' || e.seen?.[f.id] === undefined) return para('No recorded reading.')
  const god = w.entities[f.god],
    actor = w.entities[f.controlled] ?? god,
    target = e.id,
    scanned = e.scanned[f.id],
    seen = visible(w, f, e)
  const eligible = e.surveyed[f.id],
    out: string[] = []
  out.push(region(u, e))
  const amount = seen ? e.stock : e.lastStock?.[f.id]
  out.push('<h4>' + esc(e.name) + '</h4>')
  out.push(para(uses[e.type as keyof typeof uses]))
  if (mineAge[e.type] > f.age) out.push(para('Extraction unlocks in ' + ages[mineAge[e.type]] + '.'))
  if (e.type === 'F') {
    const active = rift(w, e)
    out.push(
      para(
        (active ? 'Active for ' : 'Reopens in ') +
          Math.ceil(((active ? 1200 : 1800) - (w.tick % 1800)) / 20) +
          ' s · 60 s bloom · Position a staffed Age IV collector within 80.',
      ),
    )
  } else if (eligible) {
    out.push(
      para(
        (seen ? 'Available' : 'At ' + int(e.seen[f.id] / 20) + ' s') +
          ' · ' +
          amount +
          ' / ' +
          e.cap +
          '<br>Renewal ' +
          Math.round(e.regen * 600) / 10 +
          ' / min · ' +
          Math.ceil((e.cap - amount) / e.regen) +
          ' s to recover',
      ),
    )
  } else out.push(para('Survey this deposit with the god or a scout before mining.'))
  if (scanned) {
    out.push(para('Survey complete · ' + int(dist(e, w.entities[f.temple])) + ' from capital'))
    if (site(w, f, e)) out.push(para('Viable settlement site') + row(nav('Compare sites', 'frontier')))
    if (e.type === 'O' && f.age >= 3)
      out.push(
        row(
          btn('Mark site', 'aim', {
            action: 'propose',
            params: { ore: target },
            label: 'Within 360 of ore · 720 from home',
          }) + (f.outpost?.ore === e.id ? btn('Clear site', 'propose', { clear: true }) : ''),
        ),
      )
  } else if (god.role === 'survey' && god.scan === e.id) out.push(para(esc(god.status)))
  else out.push(btn('Send god to survey', 'survey', { target }, 'primary'))
  out.push(
    row(
      (eligible && canMine(e.type, f.age)
        ? canDirect(actor)
          ? btn('Mine with ' + actor.name, 'dotOrder', { actor: actor.id, kind: 'mine', target }, 'primary')
          : btn(actor === god ? 'Mine ' + goods[e.type as keyof typeof goods].toLowerCase() : 'Send god to mine',
            'mine', { target }, 'primary')
        : '') +
        focus('Focus', target) +
        btn(f.mark === target ? 'Unpin' : 'Pin', 'pinSurvey', { target }),
    ),
  )
  out.push(row(materialLink(e.type as keyof typeof goods, 'Materials') + nav('All surveys', 'frontier') + nav('Transport', 'routes')))
  return out.join('')
}
function expedition(u: UI, docks: Entity[], deposits: Entity[]) {
  const { w, f, view } = u
  const dock = docks.find((e) => e.id === view.dock) ?? docks[0]
  if (!dock) return para('Build an Age III trade dock to reserve the 88 goods needed for a hub.')
  const out = [choose('dock', 'Departure', list(docks), dock.id)]
  out.push(
    para(
      codes
        .filter((g) => buildings.hub.cost[g])
        .map((g) => goods[g] + ' ' + count(dock.inv, g) + ' / ' + buildings.hub.cost[g])
        .join(' · '),
    ),
  )
  if (dock.expedition) return out.join('') + nav('Track expedition', 'routes')
  out.push(
    row(
      btn(dock.staging ? 'Release goods' : 'Stage manifest', dock.staging ? 'unstage' : 'stage', {
        target: dock.id,
      }) + focus('Focus', dock.id),
    ),
  )
  const people = candidates(w, dock)
  const cap = 8 + bonus(f, 'l3'),
    crew = Math.min(people.length, +(view.pcrew ?? 2))
  const settle = Math.max(1, Math.min(crew, +(view.settle ?? 1)))
  const pioneer = people.find((e) => e.id === view.pioneer) ?? people[0]
  out.push(
    para(Math.ceil(88 / cap) + ' trips · ' + cap + ' per carrier. The pioneer and selected crew stay.'),
  )
  if (pioneer)
    out.push(
      choose('pioneer', 'Pioneer', list(people), pioneer.id),
      number('pcrew', 'Crew limit', +(view.pcrew ?? 2), 12, 1),
      number('settle', 'Residents to transfer', settle, Math.max(1, crew), 1),
    )
  const viable = deposits.filter((e) => site(w, f, e))
  for (const e of viable) {
    const p = site(w, f, e)!,
      flight = dist(dock, p),
      leg = flight / 45 + flight / 55 + 2,
      rate = Math.min(e.regen * 60, (crew * cap * 60) / leg)
    const specialty =
      biome(w, e) === 'Rift Garden'
        ? 'Flux industry'
        : biome(w, e) === 'Solar Reach'
          ? 'Power reserve'
          : e.regen >= 2
            ? 'Smelting'
            : 'Transit'
    out.push(
      card(
        region(u, e) +
          para('Suggested use · ' + specialty + (deposits.some(d => d.type === 'C' && dist(d, p) <= 360)
            ? ' · Local copper available' : ' · No nearby copper recorded')) +
          para(
            'Round trip ' +
              int(leg) +
              ' s · ' +
              solar(w, p) +
              ' power now · ' +
              int(rate) +
              ' ore/min at sustained yield, direct flight, no queues.' +
              '<br>Altar at least ' +
              int(dist(p, w.entities[f.temple]) / 55) +
              ' s away at normal speed.',
          ) +
          row(
            btn('View site', 'lookAt', p) +
              btn('Adjust', 'aim', {
                action: 'propose',
                params: { ore: e.id },
                label: 'Choose position near ore',
              }) +
              btn(view.ore === e.id ? 'Selected' : 'Choose site', 'set', { key: 'ore', value: e.id }),
          ),
      ),
    )
  }
  if (view.ore && viable.some((e) => e.id === view.ore) && pioneer) {
    const selected = [pioneer, ...people.filter((e) => e !== pioneer)].slice(0, crew).map((e) => e.id)
    out.push(
      labor(w, f, selected, 'voyage'),
      para(
        'Stay at hub · ' +
          selected
            .slice(0, settle)
            .map((id) => esc(w.entities[id].name))
            .join(', '),
      ),
      btn(
        'Dispatch to ' + biome(w, w.entities[view.ore]),
        'found',
        {
          target: dock.id,
          pioneer: pioneer.id,
          ore: view.ore,
          crew,
          settle,
          ids: selected,
          _panel: 'routes',
        },
        'primary',
        f.age < 4,
      ),
    )
    if (f.age < 4) out.push(para('Dispatch unlocks at Expansion.'))
  }
  return out.join('')
}
function frontier(u: UI) {
  const { w, f } = u
  const own = live(w, f.id)
  const deposits = live(w).filter((e) => e.kind === 'resource' && e.seen?.[f.id] !== undefined)
  const docks = own.filter((e) => e.type === 'dock' && e.built)
  const out = [row(nav('Routes', 'routes') + focus('Find god', f.god) + focus('Home', f.temple))]
  if (f.mark) out.push(focus('Pinned site', f.mark))
  out.push(region(u, w.entities[f.god]))
  if (docks.length) {
    out.push(
      '<h3>Colony purpose</h3><select aria-label="Colony purpose" ' +
        attr('purpose') +
        '>' +
        [
          '',
          'Cooled district · 3 ice per 2 coolant',
          'Eclipse reserve · 10 A + 3 B + 2 cells',
          'Pilgrim Way · ' + Object.entries(bills[1]).map(([g, n]) => n + ' ' + g).join(' + '),
        ]
          .map(
            (t) =>
              '<option value="' +
              esc(t) +
              '"' +
              (f.purpose === t || (t.startsWith('Pilgrim') && f.purpose?.startsWith('Pilgrim')) ? ' selected' : '') +
              '>' +
              esc(t || 'No plan') +
              '</option>',
          )
          .join('') +
        '</select>',
    )
  }
  if (f.purpose && docks.length) {
    const dock = docks.find((e) => e.id === u.view.dock) ?? docks[0]
    const goal = f.purpose.startsWith('Pilgrim')
      ? bills[1]
      : f.purpose.startsWith('Eclipse')
        ? buildings.accumulator.cost
        : { K: 2 }
    const stock = Object.fromEntries(codes.map((g) => [g, supply(w, dock, g)]))
    const { raw } = rawBudget(goal, stock)
    out.push(
      para(
        'Raw balance after unreserved dock stock · ' +
          (codes
            .filter((g) => raw[g as keyof typeof raw])
            .map((g) => raw[g as keyof typeof raw] + ' ' + goods[g])
            .join(' · ') || 'covered'),
      ),
    )
  }
  out.push(
    '<h3>First voyage</h3>' +
      para(
        'Survey a renewable ore seam at least 720 units from home. Scout north for flux or east for sunlight.',
      ),
  )
  out.push(expedition(u, docks, deposits))
  const sightings = Object.values<any>(f.sightings ?? {})
    .sort((a, b) => b.tick - a.tick)
    .slice(0, 10)
  if (sightings.length) {
    out.push('<h3>Last sightings</h3>')
    for (const e of sightings)
      out.push(
        row(btn(e.name + ' · ' + int((w.tick - e.tick) / 20) + ' s ago', 'lookAt', { x: e.x, y: e.y })),
      )
  }
  out.push('<h3>Recorded sites</h3>')
  for (const e of deposits
    .sort((a, b) => dist(a, w.entities[f.god]) - dist(b, w.entities[f.god]))
    .slice(0, 32)) {
    const survey = e.scanned[f.id] ? '' : btn('Survey', 'survey', { target: e.id })
    out.push(row(nav(e.name + ' · ' + biome(w, e), 'resource', e.id) + focus('Focus', e.id) + survey))
  }
  return out.join('')
}
function comparison({ w, f }: UI, a: Entity, b: Entity, target: ID) {
  const num = bonus(f, 'l2')
  if (!num) return ''
  const out = [
    '<h4>Safe detours</h4>',
    para('Estimated loaded flight at current conditions. Uncharted space assumes clear passage.'),
  ]
  const scale = dist(a, b),
    dx = (b.x - a.x) / scale,
    dy = (b.y - a.y) / scale
  const reports = Object.values<any>(f.sightings ?? {}).filter((e) => w.tick - e.tick < 1200)
  for (const side of [0, -1, 1, 2].slice(0, num + 1)) {
    const p = { x: (a.x + b.x) / 2 - side * dy * scale * 0.28, y: (a.y + b.y) / 2 + side * dx * scale * 0.28 }
    let seconds = 0,
      slow = 0,
      risk = false,
      unknown = false
    for (const [start, end] of [
      [a, p],
      [p, b],
    ]) {
      for (let i = 0; i < 20; i++) {
        const sample = {
          x: start.x + ((end.x - start.x) * i) / 20,
          y: start.y + ((end.y - start.y) * i) / 20,
        }
        const seen = known(w, f, sample)
        const modifier = seen ? transit(w, sample) : 1
        seconds += dist(start, end) / 20 / 45 / modifier
        if (!seen) unknown = true
        if (modifier < 1) slow++
        if (reports.some((e) => dist(e, sample) < 130)) risk = true
      }
    }
    const label =
      (side === 0 ? 'Direct' : side < 0 ? 'Port' : side === 1 ? 'Starboard' : 'Wide') +
      ' · ' +
      int(seconds / way(w, a.home, b.home)) +
      ' s'
    out.push(
      row(
        btn(label, 'waypoint', { ...p, target, clear: !side }) +
          esc(
            [risk ? 'Recent sighting' : '', slow ? 'Slow transit' : '', unknown ? 'Uncharted' : '']
              .filter(Boolean)
              .join(' · '),
          ),
      ),
    )
  }
  return out.join('')
}
function service(u: UI) {
  const { f, w, view } = u
  const own = live(w, f.id),
    stores = own.filter((e) => store(f, e))
  const out = [row(nav('Explore & found', 'frontier') + nav('Industry', 'buildings'))]
  for (const e of stores.filter((e) => e.type === 'hub' || e.type === 'temple')) {
    const pop = own.filter((d) => d.kind === 'dot' && d.home === e.id)
    const first = pop.find((d) => d.born > e.settled)
    out.push(
      card(
        row(focus(e.name, e.id) + nav('Inspect', 'inspect', e.id)) +
          para(
            pop.length + ' residents · ' + count(e.inv) + ' stored · ' + (e.incomingRoute || 0) + ' inbound',
          ) +
          (e.type === 'hub' && e.parent
            ? para(
                'Founded from ' +
                  esc(w.entities[e.parent]?.name) +
                  ' · ' +
                  esc((e.founders ?? []).map((id: ID) => w.entities[id]?.name).join(', ')),
              ) +
              (first
                ? row(btn('Follow ' + first.name, 'follow', { id: first.id }) + focus('Parent', e.parent))
                : '')
            : '') +
          (e.type === 'hub' && !e.census
            ? btn(e.autoStart ? 'Cancel first birth target' : 'Fabricate at 8 ore', 'hubBirth', {
                target: e.id,
              })
            : ''),
      ),
    )
  }
  for (const r of routes(w).filter((r) => r.f === f.id)) {
    const a = w.entities[r.a],
      b = w.entities[r.b],
      target = r.id
    const name = a.name + ' → ' + b.name
    if (u.q && !name.toLowerCase().includes(u.q.toLowerCase())) continue
    const n = r.shots.reduce((n, t, i) => (i % 2 && r.shots[i - 1] > w.tick - 1200 ? n + t : n), 0)
    const lead = w.entities[r.crew[0]]
    const escort = lead
      ? (f.companies ?? [])
          .filter((c: any) => c.members.length > 0)
          .map((c: any) =>
            btn(c.name + ' escort ' + lead.name, 'objective', {
              company: c.id,
              target: lead.id,
              x: lead.x,
              y: lead.y,
              objective: 'Escort',
              stance: 'Balanced',
            }),
          )
          .join('')
      : ''
    out.push(
      card(
        '<h3 id="route-' +
          esc(target) +
          '">' +
          esc(name) +
          '</h3>' +
          para(
            (r.founding
              ? 'Founding · ' + count(b.inv) + ' / 88 · ' + esc(b.status)
              : goods[r.g] +
                ' to ' +
                r.goal +
                ' · retain ' +
                r.keep +
                (r.back ? ' · ' + goods[r.back] + ' back' : '')) +
              '<br>' +
              r.loads +
              ' loads · ' +
              n +
              ' in last 60 s · ' +
              r.lost +
              ' lost',
          ) +
          para(esc(r.retire ? 'Returning' : r.paused ? 'Suspended' : r.status)) +
          (r.last ? para(esc(r.last)) : '') +
          (r.longest ? row(focus('Slowest leg · ' + int(r.longest.ticks / 20) + ' s', r.longest.id)) : '') +
          (escort ? row(escort) : '') +
          row(
            r.crew
              .map((id) => btn(w.entities[id].name + ' · ' + w.entities[id].status, 'follow', { id }))
              .join(''),
          ) +
          (!r.retire
            ? row(
                btn(r.paused ? 'Resume' : 'Suspend', 'suspend', { target }) +
                  btn('Add carrier', 'crew', { target }) +
                  btn('Recall', 'withdraw', { target }),
              ) +
              row(
                btn('Set waypoint', 'aim', {
                  action: 'waypoint',
                  params: { target },
                  label: 'Via this point',
                }) +
                  (r.waypoint ? btn('Direct', 'waypoint', { target, clear: true }) : '') +
                  nav('Escort', 'army'),
              )
            : '') +
          row(focus('Origin', r.a) + focus('Destination', r.b)) +
          (!r.retire ? comparison(u, a, b, target) : ''),
      ),
    )
  }
  if (stores.length < 2) return out.join('') + para('Build a depot to move surplus between stores.')
  const a = stores.find((e) => e.id === view.source) ?? stores[0],
    others = stores.filter((e) => e !== a),
    b = others.find((e) => e.id === view.receiver) ?? others[0]
  const choices = codes.map((g) => [g, goods[g]])
  const p = {
    target: a.id,
    to: b.id,
    g: view.good ?? 'O',
    back: view.back ?? '',
    keep: +(view.keep ?? 4),
    goal: +(view.goal ?? 16),
    max: +(view.backGoal ?? 8),
    crew: +(view.crew ?? 1),
  }
  out.push(
    '<h3>New service</h3><div class="stack">',
    choose('source', 'From', list(stores), a.id),
    choose('receiver', 'To', list(others), b.id),
    choose('good', 'Outbound', choices, p.g),
    number('keep', 'Leave behind', p.keep, 240),
    number('goal', 'Receiver target', p.goal, 240, 1),
    choose('back', 'Return', [['', 'Empty'], ...choices], p.back),
  )
  if (p.back) out.push(number('backGoal', 'Return target', p.max, 240, 1))
  out.push(number('crew', 'Crew limit', p.crew, 12, 1), '</div>')
  const ids = candidates(w, a)
    .slice(0, p.crew)
    .map((e) => e.id)
  out.push(
    para(
      'Outbound ' +
        int(dist(a, b) / 45) +
        ' s · empty return ' +
        int(dist(a, b) / 55) +
        ' s. A partial load waits 10 s.',
    ),
    labor(w, f, ids, 'voyage'),
  )
  out.push(
    row(
      btn('Start route', 'route', { ...p, ids }, 'primary', !ids.length) +
        btn('One shipment', 'route', { ...p, ids: ids.slice(0, 1), once: true }, '', !ids.length),
    ),
  )
  if (bonus(f, 'l4') && p.back)
    out.push(para('Reserve return freight for ' + bonus(f, 'l4') + ' s on departure.'))
  if (bonus(f, 's5') && a.type === 'dock') {
    out.push('<h4>Mutual aid</h4>')
    if (a.aid)
      out.push(
        para(
          esc(
            'Supply ' +
              w.entities[a.aid.to]?.name +
              ' with ' +
              goods[a.aid.g as keyof typeof goods] +
              ' below ' +
              a.aid.goal,
          ),
        ) + btn('Stop automatic aid', 'aid', { target: a.id }),
      )
    else
      out.push(
        para(
          'Every ' +
            bonus(f, 's5') +
            ' s, send one available carrier when the other city falls short of target.',
        ) + btn('Enable aid', 'aid', p, '', a.home === b.home),
      )
  }
  return out.join('')
}
export function panelFrontier(u: UI): string {
  if (u.panel === 'resource') return resource(u)
  if (u.panel === 'frontier') return frontier(u)
  if (u.panel === 'routes') return service(u)
  return ''
}
