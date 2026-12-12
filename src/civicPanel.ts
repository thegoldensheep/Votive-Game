import { UI, esc, attr, focus, nav, btn } from './ui'
import { live, Entity, Point, Good, Faction } from './model'
import { canRekindle, isSpell, manaCap, manaRate, nextUpgrade, spellLesson, spellPaths, upgrades } from './mana'
import { goods, ages } from './data'
import { recipes } from './economy'
import { supply } from './materialUI'
import { evidence, retrofitNeed, rawBudget, staff, pendingPosts, canPost, halls, powerInfo, landmarks } from './civic'
import {
  prayers,
  devotionCosts,
  active,
  blessings,
  numerals,
  rows,
  schools,
  prices,
  tech,
  prerequisite,
  pathTo,
  pathCost,
  bills,
  works,
  stageBill,
  Bill,
} from './discoveries'
import { labor, siteJobs, siteStaffing, type SiteRole } from './labor'
import { key, signatures } from './regions'
import { codes, count } from './stock'
const pick = (text: string, key: string, value: string | number, on = false) =>
  btn(text, 'set', { key, value }, on ? 'primary' : '')
function time(s: number) {
  const seconds = Math.ceil(s)
  return !Number.isFinite(s)
    ? 'unstaffed'
    : seconds < 60
      ? seconds + ' s'
      : Math.floor(seconds / 60) + 'm ' + (seconds % 60) + 's'
}
const receipt = (r: { tick: number; label: string; target: string }) =>
  focus(time(Math.floor(r.tick / 20)) + ' · ' + r.label, r.target)
const tips = [
  'Pilot your ship, start a mine and put a civilian to work.',
  'Draw copper wire, cool your foundry or train a company.',
  'Put wire to work in a circuit line. Fit an Ember or Tide upgrade, or copy an entire district.',
  'Lead an expedition and tap a rift for energy cells and Starsteel.',
  'Spend Starsteel on an observatory, an assembly hall and a lasting work.',
]
const nums = [1, 2, 3, 4, 5]
const row = (body: string) => '<div class="row">' + body + '</div>'
const card = (body: string) => '<div class="card">' + body + '</div>'
const p = (s: string) => '<p>' + s + '</p>'
const h = (s: string) => '<h3>' + s + '</h3>'
const h4 = (s: string) => '<h4>' + s + '</h4>'
const small = (s: string) => '<small>' + s + '</small>'
const meter = (v: number) =>
  '<div class="meter"><i style="width:' + Math.max(0, Math.min(100, v * 100)) + '%"></i></div>'
function ageView({ w, f, view }: UI) {
  const age = nums.includes(+view.ageView) ? +view.ageView : Math.min(5, f.age + 1)
  const proof = evidence(w, f, age)
  const display = (checks: typeof proof.required) =>
    checks
      .map((c) => {
        const amount = c.goal > 1 ? ' · ' + c.value + '/' + c.goal : ''
        const title =
          '<strong class="' +
          (c.met ? 'good' : '') +
          '">' +
          (c.met ? '✓ ' : '○ ') +
          esc(c.label) +
          '</strong>' +
          amount
        const foreign =
          !c.met && ['dock', 'accumulator'].includes(c.key)
            ? live(w, f.id)
                .filter((b) => b.type === c.key && b.built && b.installed && retrofitNeed(b).missing > 0)
                .map((b) => {
                  const { g, missing, total } = retrofitNeed(b)
                  return (
                    p(
                      total -
                        missing +
                        ' / ' +
                        total +
                        ' domestic ' +
                        goods[g].toLowerCase() +
                        ' installed. Replaced components become a pickup cache.',
                    ) +
                    row(
                      focus(b.name, b.id) +
                        btn(b.retrofit ? 'Cancel retrofit' : 'Replace ' + missing + ' ' + g, 'retrofit', {
                          target: b.id,
                        }),
                    )
                  )
                })
                .join('')
            : ''
        return card(
          title +
            (c.current ? small(' · current') : '') +
            (c.receipts.length ? row(c.receipts.map(receipt).join('')) : '') +
            foreign,
        )
      })
      .join('')
  const past = (f.awards?.[age] ?? [])
    .filter((key: string) => ![...proof.required, ...proof.choice].some((c) => c.key === key))
    .flatMap((key: string) => f.proof?.[key] ?? [])
  return (
    small('Current age · ' + numerals[f.age] + ' ' + ages[f.age]) +
    row(nums.map((i) => pick(numerals[i] + (i <= f.age ? ' ✓' : ''), 'ageView', i, i === age)).join('')) +
    h(numerals[age] + ' · ' + ages[age]) +
    p(tips[age - 1]) +
    (age === 1
      ? p('Found a color.')
      : (f.proof?.['age' + age] ?? []).map(receipt).join('') +
        (past.length ? h4('Earlier receipts') + row(past.map(receipt).join('')) : '') +
        h('Required') +
        display(proof.required) +
        h('Choose one') +
        display(proof.choice)) +
    '<hr>' +
    row(
      nav('Research', 'research') +
        nav('Worship', 'worship') +
        nav('Records', 'chronicle') +
        nav('Works', 'works'),
    )
  )
}
function roster(u: UI, role: 'study' | 'pray' | 'project') {
  const { w, f, view } = u
  const sites = halls(w, f, role)
  const total = role === 'study' ? 1 : role === 'pray' ? 4 : 3
  const posts = staff(w, f).filter((e) => e.role === role)
  const key = 'for' + role
  const selected = w.entities[view[key] ?? u.selected]
  const pending = pendingPosts(w, f, role)
  const opening = sites.filter((b) =>
    posts.filter((e) => e.civicHost === b.id).length + pending.filter((e) => e.nextPost.site === b.id).length < total)
  const match = (e: Entity) => !u.q || e.name.toLowerCase().includes(u.q.toLowerCase())
  const options = live(w, f.id)
    .filter((e) => canPost(e) && opening.some((b) => b.home === e.home || (role === 'pray' && b.id === f.temple)) && match(e))
    .sort((x, y) => Number(!!x.task) - Number(!!y.task))
  const title = role === 'study' ? 'Study' : role === 'pray' ? 'Living worship' : 'Builders'
  const body = pending.filter(match).map((e) =>
    row(focus(e.name, e.id) + btn('Release', 'pinJob', { target: e.id, value: '' })) +
      small('Finishing delivery')).join('') + posts
    .filter(match)
    .map((e) => row(focus(e.name, e.id) + btn('Release', 'unpost', { target: e.id })) + small(esc(e.status)))
    .join('')
  const choose = (e: Entity) => pick(e.name + ' · ' + e.role, key, e.id, selected === e)
  const who = options.includes(selected) ? selected : undefined
  const warning = who
    ? labor(w, f, [who.id], role === 'pray' ? 'pray' : 'study') +
      (role === 'pray' && !w.entities[who.home]?.jobs?.Pray
        ? small('Assignment sets local Pray priority to Normal.')
        : '')
    : ''
  const commit = who
    ? row(
        opening
          .filter((b) => who.home === b.home || (role === 'pray' && b.id === f.temple))
          .map((b) => btn('Assign at ' + b.name, role, { target: who.id, site: b.id }, 'primary'))
          .join(''),
      )
    : ''
  const open = options.length
    ? (view[key + 'Open'] ?? who)
      ? row(options.slice(0, 30).map(choose).join('')) +
        warning +
        commit +
        pick('Close roster', key + 'Open', 0)
      : pick('Assign a civilian', key + 'Open', 1)
    : p('Choose a local civilian between loads with no job lock.')
  return card(
    h4(title + ' · ' + (posts.length + pending.length) + ' / ' + sites.length * total) + body + (opening.length ? open : ''),
  )
}
const postTitles = { study: 'Researchers', pray: 'Worshippers', project: 'Builders', operate: 'Operator' }
const siteRoleLabel = (role: string) =>
  ({ auto: 'Idle', mine: 'Mining', haul: 'Hauling', build: 'Building', operate: 'Operating', recover: 'Recovering' }[role] ?? role)
function workerImpact({ w, f, city }: UI, d: Entity, role: SiteRole) {
  const to = { study: 'research', pray: 'prayer', project: 'project work', operate: 'manual operation' }[role]
  const last = d.task && !live(w, f.id).some((other) =>
    other !== d && other.kind === 'dot' && other.home === d.home && other.role === d.role)
  const transition = d.inv.length ? 'after delivery' : d.task ? 'leaves current job' : 'available now'
  const enable = (role === 'pray' && !city.jobs?.Pray) || (role === 'study' && city.jobs?.Research === 0)
  const warning = (last ? 'Last on duty. ' : '') + (enable ? siteJobs[role] + ' priority will switch to Normal.' : '')
  return small(esc(d.name + ' · ' + siteRoleLabel(d.role)) + ' → ' + to + ' · ' + transition) +
    (warning ? '<small class="warn"> ' + warning + '</small>' : '')
}

export function siteStaff(u: UI, role: SiteRole): string {
  const { w, f, e, view } = u
  const { posts, pending, capacity, reason, candidates } = siteStaffing(w, f, e, role)
  const args = { target: e.home, site: e.id, job: siteJobs[role] }
  const occupied = [...posts, ...pending]
  let body = h(postTitles[role] + ' · ' + occupied.length + '/' + capacity)
  for (const d of occupied) {
    const automatic = role === 'operate' && !d.manual
    const status = pending.includes(d) ? 'Finishing delivery' : d.status
    body += row(nav(d.name, 'inspect', d.id) +
      btn(automatic ? 'Stop job' : 'Release to Auto', 'workforce', { ...args, worker: d.id, delta: -1 })) +
      small(esc((automatic ? 'Automatic · ' : '') + status))
  }
  if (occupied.length >= capacity) return body
  if (reason) return body + p(reason)
  const assign = (label: string, worker?: string) =>
    btn(label, 'workforce', { ...args, worker, delta: 1 }, 'primary')
  const picker = role + e.id
  if (view.choosingStaff !== picker)
    return body + workerImpact(u, candidates[0], role) +
      row(assign('Assign best') + pick('Choose worker', 'choosingStaff', picker))

  const chosen = candidates.find((d) => d.id === view.chosenWorker)
  const options = candidates.map((d) =>
    '<option value="' + esc(d.id) + '"' + (chosen === d ? ' selected' : '') + '>' +
    esc(d.name + ' · ' + siteRoleLabel(d.role)) + '</option>').join('')
  return body +
    row('<select class="wide" aria-label="Choose local worker" ' + attr('set', { key: 'chosenWorker' }) +
      '><option value="">Choose a local worker</option>' + options + '</select>') +
    (chosen ? workerImpact(u, chosen, role) : small('Available local workers above reserve.')) +
    row((chosen ? assign('Assign ' + chosen.name, chosen.id) : '') + pick('Cancel', 'choosingStaff', ''))
}

function allResearchers(u: UI) {
  const { w, f, e, view } = u
  const posts = staff(w, f).filter((d) => d.role === 'study')
  const pending = pendingPosts(w, f, 'study')
  const all = [...posts, ...pending]
  const open = view.allResearchers === e.id
  const title = 'All researchers · ' + posts.length + (pending.length ? ' + ' + pending.length + ' pending' : '')
  const toggle = pick(title, 'allResearchers', open ? '' : e.id, open)
  if (!open) return row(toggle)
  return row(toggle) + (all.length ? all.map((d) => {
    const waiting = pending.includes(d)
    const site = w.entities[waiting ? d.nextPost.site : d.civicHost]
    return row(nav(d.name, 'inspect', d.id) + (site ? nav(site.name, 'inspect', site.id) : '')) +
      small(waiting ? 'Finishing delivery' : esc(d.status))
  }).join('') : small('No researchers assigned.'))
}

function spellEffect(id: string) {
  const { rank, school } = spellLesson(id)
  const ember = school === 'ember'
  const damage = ember ? String(30 + 6 * rank) : (10 + 2 * rank) + ' → ' + (2 + rank)
  const extra = Math.floor((rank - 1) / 2)
  return damage + ' damage' + (extra ? ' · ' + (ember ? 'Splash' : 'Chain') + ' 25% to ' + extra + ' more' : '')
}

const researchName = (id: string) => isSpell(id) ? spellLesson(id).name : tech[id][0]
function queueAction(id: string, move = false) {
  const label = move ? 'Move ' + researchName(id) + ' earlier' : 'Remove ' + researchName(id)
  return '<button aria-label="' + esc(label) + '" ' +
    attr(move ? 'earlier' : 'unlearnQueue', { target: id }) + '>' + (move ? 'Move earlier' : 'Remove') + '</button>'
}

function currentResearch({ w, f }: UI) {
  const id = f.learnQueue?.[0]
  const rate = f.studyRate ?? 0
  const speed = ' · +' + Number(rate.toFixed(3)) + '/s'
  const heading = h('Current research')
  const bank = Math.floor(f.knowledge)
  if (!id) return heading + h4('No active research') + small(bank + ' knowledge' + speed)
  const spell = isSpell(id) ? spellLesson(id) : undefined
  const cost = spell?.knowledge ?? prices[+id[1]]
  const effect = spell ? spellEffect(id) : tech[id][1].replace('#', String(tech[id][2]))
  const blockers: string[] = []
  const age = spell?.rank ?? +id[1]
  if (f.age < age) blockers.push('Requires Age ' + numerals[age])
  if (spell) {
    if (spell.requires && !f.tech.includes(spell.requires)) blockers.push('Needs ' + researchName(spell.requires))
    for (const [key, n] of Object.entries(spell.cost)) {
      const g = key as Good
      const stock = count(w.entities[f.temple].inv, g)
      if (stock < n) blockers.push(stock + '/' + n + ' ' + goods[g] + ' at temple')
    }
  } else if (!prerequisite(id, f.tech)) {
    blockers.push('Needs ' + researchName(id[0] + (age - 1)) + ' or two Age ' + numerals[age - 1] + ' discoveries')
  }
  const left = cost - f.knowledge
  if (left > 0 && !rate) blockers.push('No active researchers')
  const status = blockers.length ? blockers.join(' · ') : left > 0 ? time(left / rate) + ' left' : 'Ready'
  return heading + '<strong>' + researchName(id) + '</strong>' + p(effect) +
    small(bank + '/' + cost + ' knowledge' + speed) + meter(f.knowledge / cost) +
    row(small(status) + queueAction(id))
}

function upNext(f: Faction, browse = '') {
  const queue: string[] = f.learnQueue ?? []
  const title = h('Up next') + small('Shared queue · ' + queue.length + '/3 including current')
  const header = browse ? '<div class="between" style="margin-top:0"><div>' + title + '</div>' + browse + '</div>' : title
  return header +
    (queue.length < 2 ? p('Nothing waiting') : queue.slice(1).map((id) =>
      '<div class="between"><strong>' + researchName(id) + '</strong><span>' +
        queueAction(id, true) + ' ' + queueAction(id) + '</span></div>',
    ).join(''))
}

export function hallOverview(u: UI): string {
  return '<div class="inspect-grid"><section>' + currentResearch(u) +
    '</section><section>' + upNext(u.f, btn(u.f.learnQueue?.length ? 'Browse research' : 'Choose research', 'panel',
      { panel: 'research', id: u.e.id }, u.f.learnQueue?.length ? '' : 'primary')) +
    '</section><section>' + siteStaff(u, 'study') + allResearchers(u) + '</section></div>'
}

function spellResearch(u: UI, queue: string[]) {
  const { w, f } = u
  const school = spellPaths[u.view.school === 'tide' ? 1 : 0]
  const ember = school === 'ember'
  return row(pick('Ember Strike', 'school', 'ember', ember) + pick('Tide Bolt', 'school', 'tide', !ember)) +
    p(ember ? 'Within 30 units · 8 mana. Select your god to use this strike.'
      : 'From 30 to 95 units · 5 mana. Damage falls with distance. Your god also uses Tide while guarding.') +
    small('Both spells share a 0.8 s cooldown. Structures take at most 12. Deliver crystals once to the temple.') +
    nums.map(rank => {
      const id = school + rank
      const lesson = spellLesson(id)
      const known = rank === 1 || f.tech.includes(id)
      const ready = !lesson.requires || [...f.tech, ...queue].includes(lesson.requires)
      const locked = rank > f.age || !ready
      const material = Object.entries(lesson.cost).map(([g, n]) =>
        ' · ' + count(w.entities[f.temple].inv, g as Good) + '/' + n + ' ' + goods[g as Good]).join('')
      return card(h4(lesson.name + (known ? ' ✓' : '')) +
        p(spellEffect(id)) +
        (known ? '' : small(lesson.knowledge + ' knowledge' + material) +
          row(btn(queue.includes(id) ? 'Queued' : rank > f.age ? 'Age ' + numerals[rank] :
            !ready ? 'Needs ' + spellLesson(lesson.requires).name : 'Queue ' + lesson.name,
            'learn', { target: id }, 'primary', locked || queue.includes(id) || queue.length >= 3))))
    }).join('') + row(nav('Materials', 'materials') + nav('Mana', 'worship'))
}

function research(u: UI) {
  const { w, f, view } = u,
    queue: string[] = f.learnQueue ?? [],
    rate = f.studyRate ?? 0
  const search = u.q.toLowerCase()
  const selected = Object.hasOwn(tech, view.techNode) ? view.techNode : 'i1'
  const graph = rows
    .map((r, i) => {
      const pattern = ['solid', 'dashed', 'double', 'dotted'][i]
      return (
        h4(['◇', '↔', '◯', '△'][i] + ' ' + schools[i]) +
        '<div style="display:flex;justify-content:space-between;border-top:2px ' +
        pattern +
        ' #536274;padding-top:4px">' +
        nums
          .map((n) => {
            const id = r + n,
              title = tech[id][0],
              badge = f.focus?.[n] === id ? '◆' : f.tech.includes(id) ? '✓' : queue.includes(id) ? '•' : ''
            return (
              '<button aria-label="' +
              esc(title) +
              '" aria-pressed="' +
              (selected === id) +
              '" class="' +
              (selected === id ? 'primary' : '') +
              '" ' +
              attr('set', { key: 'techNode', value: id }) +
              ' style="padding:0;flex:1;min-width:44px">' +
              numerals[n] +
              badge +
              '</button>'
            )
          })
          .join('') +
        '</div>'
      )
    })
    .join('')
  const program = (id: string) => {
    const [name, effect, value, focus = value * 1.25] = tech[id],
      n = +id[1],
      cost = prices[n],
      active = f.focus?.[n] === id
    const have = f.tech.includes(id),
      busy = queue.includes(id),
      unlocked = f.age >= n
    const fmt = (x: number) => effect.replace('#', String(x))
    const can = unlocked && prerequisite(id, [...f.tech, ...queue])
    const path = pathTo(id, f.tech),
      total = pathCost(path)
    const estimate = total <= f.knowledge ? 'ready' : time((total - f.knowledge) / rate)
    const detail = have
      ? 'Learned · ' + (active ? 'focused' : 'focus gives ' + fmt(focus))
      : cost + ' knowledge' + (unlocked ? '' : ' · opens at ' + numerals[n])
    const backfill =
      path.length > 1 ? p('Least cost · ' + path.map((x) => tech[x][0]).join(' → ') + ' · ' + total) : ''
    const action = have
      ? active
        ? small('◆ Focused')
        : btn(f.focus?.[n] ? 'Switch focus · 60 s' : 'Focus', 'refocus', { target: id }, '', !!f.switching)
      : btn(
          busy ? 'Queued' : can ? 'Queue · ' + estimate : 'Locked',
          'learn',
          { target: id },
          can ? 'primary' : '',
          !can || busy || queue.length >= 3,
        )
    return card(
      h4(numerals[n] + ' · ' + name) +
        p(fmt(active ? focus : value)) +
        small(detail) +
        backfill +
        row(action),
    )
  }
  const flat = view.techList || search
  const fromHall = u.e.owner === f.id && u.e.type === 'hall' && u.e.built && !u.e.dead
  const overview = currentResearch(u) + upNext(f) +
    (f.switching ? p('Focusing ' + tech[f.switching.id][0] + ' · ' + time(f.switching.left / 20)) : '') +
    (fromHall ? h(esc(u.e.name)) + siteStaff(u, 'study') + allResearchers(u) : roster(u, 'study'))
  const browser = (
    row(pick('Discoveries', 'spellBook', 0, !view.spellBook) + pick('Spells', 'spellBook', 1, !!view.spellBook)) +
    (view.spellBook ? spellResearch(u, queue) : p(
      'Each age opens a column. Learn the previous discovery in its row, or any two in the previous column. Pay on completion.',
    ) +
    row(
      pick('Web', 'techList', 0, !flat) + pick('List', 'techList', 1, !!flat) + nav('Other paths', 'ages'),
    ) +
    (flat
      ? Object.keys(tech)
          .filter((id) =>
            (tech[id].join(' ') + schools[rows.indexOf(id[0] as (typeof rows)[number])])
              .toLowerCase()
              .includes(search),
          )
          .map(program)
          .join('')
      : graph + program(selected)))
  )
  // When coming from a hall, put the new choices first on small screens.
  return '<div class="research-layout' + (fromHall ? ' from-hall' : '') + '">' +
    '<section>' + overview + '</section><section>' + browser + '</section></div>'
}
function manaWork(u: UI) {
  const {w, f} = u
  const sites = halls(w, f, 'pray')
  const conduit = w.entities[f.conduitSite]
  const court = sites.find(b => b.type === 'court' && (!f.manaWork || b.id === f.manaWork.site))
  const site = (b: Entity) => {
    const id = nextUpgrade(f, b)
    if (!id) return ''
    const upgrade = upgrades[id]
    const pending = f.manaWork?.site === b.id
    const cost = Object.entries(upgrade.cost).map(([g, n]) =>
      count(b.inv, g as Good) + '/' + n + ' ' + goods[g as Good]).join(' · ')
    return card(h4(upgrade.name + ' · ' + numerals[upgrade.age]) + p(upgrade.benefit) +
      small(cost) + row(focus(b.name, b.id) + btn(pending ? b.paused || !b.powered ? 'Waiting for power' :
        'Awaiting delivery' : 'Order upgrade', 'manaUpgrade', {target:b.id, upgrade:id}, '',
        !!f.manaWork || f.age < upgrade.age)))
  }
  return site(w.entities[f.temple]) +
    (conduit?.conduit && !conduit.dead ? p(f.conducting ? 'Conduit active · +25% mana' : 'Power your Conduit to restore the bonus.') :
      court ? site(court) : small('A court can host a Conduit in Coordination for 25% faster temple prayer.'))
}
function worship(u: UI) {
  const { w, f, view } = u
  const i = prayers[+view.branch] ? +view.branch : 0,
    occupied = f.worshippers || 0
  const learned: string[] = f.blessings ?? [],
    eq: string[] = f.equipped ?? []
  const ability = (id: string, rank: number, branch: string[]) => {
    const known = learned.includes(id),
      cost = devotionCosts[rank],
      price = powerInfo(w, f, id)
    const can = f.age >= rank + 2 && (rank === 0 || learned.includes(branch[rank - 1]))
    const unlocked = Object.hasOwn(active, id)
    const use = eq.includes(id)
    const effect = unlocked
      ? small(price.price + ' mana · ' + price.radius + ' radius · ' + (rank ? 90 : 25) + ' s cooldown')
      : ''
    const buttons = known
      ? unlocked
        ? row(
            btn(use ? 'Unequip' : 'Equip', 'equip', { target: id }, '', !use && eq.length === 2) +
              (use
                ? btn(
                    price.error || 'Cast',
                    'aim',
                    {
                      action: 'cast',
                      params: { target: id },
                      label: id + ' · ' + price.price + ' mana · ' + price.radius + ' radius',
                    },
                    'primary',
                    !!price.error,
                  )
                : ''),
          )
        : ''
      : row(btn('Learn · ' + cost, 'bless', { target: id }, 'primary', !can || cost > f.devotion)) +
        small(
          !can
            ? 'Needs ' + numerals[rank + 2] + (rank ? ' and ' + branch[rank - 1] : '')
            : cost > f.devotion
              ? 'About ' + time(((cost - f.devotion) * 10) / occupied)
              : '',
        )
    return card(h4(id + (known ? ' ✓' : '')) + p(blessings[id]) + effect + buttons)
  }
  return (
    h(Math.floor(f.charge) + ' / ' + manaCap(f) + ' mana · +' + manaRate(f) + '/s') +
    meter(f.charge / manaCap(f)) +
    small((f.templePrayers || 0) + '/4 praying at the temple · 2, 3, 3.5 or 4 mana/s total') +
    roster(u, 'pray') +
    (canRekindle(w, f) ? row(btn('Rekindle', 'rekindle', {}, 'primary')) : '') +
    p('With no dots and under 20 mana, Rekindle brings you home with up to 8 ore. Extra cargo stays behind as salvage. Starter mana covers nearby iron mining and your first worker.') +
    card(h4('Mana costs') + small('Flight 0.5/s · Mine 1/unit · Load or deliver 1 · Build 1/s · Survey 3 · Create dot 8 plus ore') +
      p('Ember Strike 8 · Tide Bolt 5 · Blessings 35 or 80') + nav('Research', 'research')) +
    manaWork(u) +
    h(f.devotion + ' Devotion') +
    small(f.age >= 2 ? '+' + occupied + ' every 10 s at temple and courts' : 'Blessings open in Industry.') +
    p('Worshippers stay alive. Their prayers never count as offerings.') +
    row(['Creation', 'Protection', 'Command'].map((s, j) => pick(s, 'branch', j, i === j)).join('')) +
    (u.q
      ? prayers
          .flatMap((r) =>
            r.map((id, k) =>
              (blessings[id] + id).toLowerCase().includes(u.q.toLowerCase()) ? ability(id, k, r) : '',
            ),
          )
          .join('')
      : prayers[i].map(ability).join(''))
  )
}
const describe = (bill: Bill) =>
  Object.entries(bill)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => n + ' ' + goods[k as Good].toLowerCase())
    .join(' · ') || 'No shortage'
const titles = ['Foundation', 'Connection', 'Dedication']
const effects = [
  'Reveal the resource signatures around a sector of your choice.',
  'Speed travel between two cities by 25%.',
  'Open a timeline linking the people and places in your history.',
]
function array(w: UI['w'], pos: Point) {
  return [
    pos,
    { x: pos.x + 1024, y: pos.y },
    { x: pos.x - 1024, y: pos.y },
    { x: pos.x, y: pos.y + 1024 },
    { x: pos.x, y: pos.y - 1024 },
  ]
    .map((pt) => p(key(pt) + ' · ' + esc(signatures(w, pt))))
    .join('')
}
function projects(u: UI) {
  const { w, f, view, city } = u
  const inventory = live(w, f.id),
    hosts = inventory.filter((b) => b.type === 'assembly' && b.built)
  const roots = inventory.filter((b) => b.built && ['temple', 'hub'].includes(b.type))
  const list = landmarks(w).filter((m) => m.owner === f.id)
  const projects = list
    .map((m) => {
      const host = w.entities[m.host],
        target = m.host,
        link = focus(host.name, target)
      const builders = m.crew.map((id) => focus(w.entities[id].name, id)).join('')
      const carrier = m.carrier ? focus('Final carrier · ' + w.entities[m.carrier].name, m.carrier) : ''
      const title = h4(works[m.i] + ' · ' + (titles[m.stage] ?? 'Dedicated'))
      const route = () =>
        w.routes?.find(
          (r: any) =>
            [m.a, m.b].includes(w.entities[r.a]?.home) && [m.a, m.b].includes(w.entities[r.b]?.home),
        )
      if (m.stage === 3) {
        const payoff =
          m.i === 0
            ? array(w, m.region) +
              btn('Read sector', 'aim', {
                action: 'scanRegion',
                params: { target },
                label: 'Choose a sector',
              })
            : m.i === 1
              ? row(
                  focus(w.entities[m.a].name, m.a) +
                    focus(w.entities[m.b].name, m.b) +
                    (route()?.crew?.length
                      ? btn('Follow', 'follow', { id: route().crew[0] })
                      : nav('Routes', 'routes')),
                )
              : nav('Read archive', 'chronicle')
        return card(
          title +
            row(link + builders + carrier) +
            small('Dedicated · ' + time(m.completed! / 20)) +
            p(effects[m.i]) +
            payoff,
        )
      }
      const need = stageBill(m.i, m.stage, m.legacyBill)
      const supply = m.funded
        ? 'Installed'
        : Object.entries(need)
            .map(([g, n]) => goods[g as Good] + ' ' + count(host.inv, g as Good) + '/' + n)
            .join(' · ')
      const inbound = inventory
        .filter((e) => e.task?.dest === target)
        .map((e) => focus(e.name, e.id))
        .join('')
      const block = host.dead
        ? 'Hall lost'
        : !host.powered
          ? 'Power lost'
          : !m.active
            ? 'Settlement inactive'
            : m.paused
              ? 'Paused'
              : supply
      return card(
        title +
          row(link + builders + carrier) +
          p(block) +
          meter(m.work / 24000) +
          small(Math.floor(m.work / 200) + ' / 120 builder-seconds') +
          row(inbound) +
          row(
            btn(m.paused ? 'Resume' : 'Pause', 'holdWork', { target }) +
              btn(m.local ? 'Local only' : 'Accept imports', 'localWork', { target }),
          ),
      )
    })
    .join('')
  const i = works[+view.futureWork] ? +view.futureWork : 0
  const stock: Bill = {}
  for (const e of inventory.filter(
    (e) => e.built && e.home === city.id && ['temple', 'depot', 'dock', 'hub'].includes(e.type),
  )) {
    for (const g of codes)
      stock[g] = (stock[g] ?? 0) + supply(w, e, g)
  }
  const { raw, smelts } = rawBudget(bills[i], stock)
  const furnaces = inventory.filter((e) => e.built && e.type === 'foundry' && e.home === city.id).length
  const setup = hosts
    .filter((host) => !list.some((m) => m.host === host.id && m.stage < 3))
    .map((b) => {
      const place = (other?: Entity) =>
        btn('Site near ' + b.name + (other ? ' → ' + other.name : ''), 'aim', {
          action: 'startWork',
          params: { target: b.id, i, other: other?.id },
          label: 'Clear site within 100 of ' + b.name,
        })
      return i !== 1
        ? place()
        : roots
            .filter((r) => r.id !== b.home)
            .map(place)
            .join('')
    })
    .join('')
  return (
    projects +
    (list.some((m) => m.stage < 3) ? roster(u, 'project') : '') +
    h('Sponsor a work') +
    p(
      'In Age V each powered assembly hall can support one work at a time. Supply three stages, each with 120 builder-seconds.',
    ) +
    row(works.map((title, j) => pick(title, 'futureWork', j, i === j)).join('')) +
    p(effects[i]) +
    card(
      h4('Total bill') +
        p(describe(bills[i])) +
        h4(esc(city.name) + ' · available in stores') +
        p(describe(stock)) +
        h4('Remaining raw goods') +
        p(describe(raw)) +
        small(
          'Estimated base smelting · ' +
            time((smelts * recipes.foundry.time) / (furnaces || 1)) +
            ' at ' +
            (furnaces || 1) +
            ' foundries or ' +
            time((smelts * recipes.foundry.time) / ((furnaces || 1) + 1)) +
            ' with one more. Assumes full supply and available stores.',
        ),
    ) +
    row(setup + nav('How to supply', 'materials') + nav('Build', 'build'))
  )
}
const stars = [
  ['First Orbit', 'Bring ore home with the ship elsewhere.'],
  ['In Good Hands', 'Keep ore and alloy arriving for five minutes without ship mining.'],
  ['Far From Home', 'Maintain an isolated colony for ten minutes.'],
  ['The Long Road', 'Complete ten round trips across three regions.'],
  ['A Life in Service', 'Return a hexagon to civilian work.'],
  ['A Second Dawn', 'Restore the civilian population after a return.'],
  ['Inheritance', 'Recover a relic, adopt a survivor and restore a structure.'],
  ['Many Lights', 'Maintain three productive settlements and 200 soldiers.'],
]
export function challengeIntention(f: Faction, view: any) {
  const entry = stars[view.distinction]
  return entry && !f.proof?.['star' + view.distinction] ? entry[0] + ' · ' + entry[1] : undefined
}
function chronicle(u: UI) {
  const { w, f } = u
  const timeline = landmarks(w).some((m) => m.owner === f.id && m.i === 2 && m.stage === 3)
    ? h('Archive of Colors') +
      Object.values(w.entities)
        .filter(
          (e) =>
            (e.owner === f.id &&
              (e.type === 'temple' || e.type === 'hub' || e.founded || e.rank || e.star)) ||
            e.investigator === f.id,
        )
        .sort((a, b) => a.born - b.born)
        .map((e) =>
          card(row(focus(time(e.born / 20) + ' · ' + e.name, e.id)) + small(e.history.map(esc).join('<br>'))),
        )
        .join('')
    : ''
  return (
    timeline +
    h('Distinctions') +
    stars
      .map(([title, description], i) => {
        const entry = f.proof?.['star' + i]?.[0]
        const action =
          u.view.distinction === String(i)
            ? pick('Unpin', 'distinction', '')
            : pick('Pin', 'distinction', String(i))
        return entry ? card(receipt(entry)) : card(h4(title) + p(description) + action)
      })
      .join('')
  )
}
export function panelCivic(u: UI) {
  switch (u.panel) {
    case 'ages':
      return ageView(u)
    case 'research':
      return research(u)
    case 'worship':
      return worship(u)
    case 'works':
      return projects(u)
    case 'chronicle':
      return chronicle(u)
    default:
      return ''
  }
}
