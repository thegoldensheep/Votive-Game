import { type World, type Entity, type Good, dist, live } from './model'
import { activeSite, needs, ready, siteCost } from './construction'
import { offering, savingOffering } from './ascension'
import { stored, contents, total } from './production'
import { canRekindle } from './economy'
import { manaFlow } from './progression'
import { prayerCandidate, prayerNeed } from './faithPrompt'
import { faithMana } from './faith'
import { walkingSeconds } from './gates'
import { renewalSeconds } from './regions'
import { spawnStatus } from './spawning'
import { advanceBlocker, hasWorker, nextClaim, nextName } from './next'
import { openingComparison } from './openingForecast'
import { btn, esc, go, nav } from './ui'
import { manifest } from './inspectorParts'

export function priorityPreview(w: World, type: string, price?: number) {
  if (!price) return ''
  const { dots, beds } = spawnStatus(w)
  const birth = dots + (hasWorker(w) ? 1 : 2)
  const wait =
    birth > beds
      ? 'Another bed is needed first.'
      : 'Auto-birth ' + birth + ' may wait. Birth first sets aside 2 iron instead.'
  return (
    '<small>' +
    price +
    ' iron for construction after the first or replacement worker. ' +
    wait +
    '</small>' +
    (type === 'hall' ? '<small>Set Next at placement, or change it at the site before pickup.</small>' : '')
  )
}

export function nextPanel(w: World, project?: Entity) {
  const f = w.factions.p
  const { dots, beds, near, autoCargo, remaining } = spawnStatus(w)
  const n = f.next
  const own = live(w, 'p')
  const available = hasWorker(w)
  const sites = (project ? [project] : own.filter(activeSite)).filter((b) => !ready(b))
  const ritual = savingOffering(w)
  const held = own.reduce((sum, b) => sum + nextClaim(b, 'Fe'), 0)
  const recipients = sites
    .map((b) => {
      const missing: Partial<Record<Good, number>> = {}
      for (const g of contents(siteCost(b))) if (needs(b, g)) missing[g] = needs(b, g)
      const picked = n?.kind === 'project' && n.target === b.id
      const ahead =
        n?.kind === 'birth' && missing.Fe
          ? 'One birth takes up to two iron before this project.'
          : missing.Fe
            ? 'An automatic birth waits for surplus iron.'
            : ''
      return (
        '<div><strong>' +
        esc(b.name) +
        ' · ' +
        manifest(missing) +
        ' left</strong>' +
        '<small>' +
        ahead +
        '</small><div class="row">' +
        btn('Fund ' + b.name, 'next', { kind: 'project', target: b.id }, picked ? 'primary' : '', picked) +
        (!project ? nav('Open site', 'inspect', b.id) : '') +
        '</div>' +
        (b.type === 'hall' && !b.built && !f.levels.copper && dots < 6 ? openingComparison(w, b) : '') +
        '</div>'
      )
    })
    .join('')
  const iron = stored(w, 'Fe', false, 'ascension') + (n?.kind === 'birth' ? held : 0)
  const birthIron = Math.max(0, 2 - autoCargo)
  const extra = Math.max(0, offering.Fe + birthIron - iron) - Math.max(0, offering.Fe - iron)
  const override =
    available &&
    n &&
    n.kind !== 'birth' &&
    near &&
    !remaining &&
    dots < beds &&
    f.charge >= 8 &&
    stored(w, 'Fe') < birthIron &&
    stored(w, 'Fe') + held >= birthIron
  return (
    '<section class="next-choice"><h3>Next · ' +
    esc(nextName(w)) +
    '</h3>' +
    '<small>' +
    (!available ? 'First or replacement worker comes first. ' : '') +
    (n ? held + ' iron reserved now. Change free until pickup. ' : '') +
    'Loaded and delivered goods stay put.</small>' +
    '<div class="row">' +
    btn('One more birth', 'next', { kind: 'birth' }, n?.kind === 'birth' ? 'primary' : '', n?.kind === 'birth') +
    (n ? btn('Cancel priority', 'next', { kind: 'cancel' }) : '') +
    (override ? btn('Review birth override', 'birth', { target: f.god }) : '') +
    '</div>' +
    '<small>2 iron · 8 mana · ' +
    (dots >= beds ? 'Waiting for a bed' : f.autoSpawn ? 'Automatic when ready' : 'Auto-spawn off · spawn manually') +
    '</small>' +
    recipients +
    (ritual
      ? '<strong>Ascension · 20 iron and 10 copper</strong><small>Auto-spawn protects the offering. One birth adds ' +
        extra +
        ' iron to the shortfall. The gift is a separate decision.</small><div class="row">' +
        btn('Protect offering', 'next', { kind: 'ascension' }, '', n?.kind === 'ascension') +
        nav('Choose gift', 'ages') +
        '</div>'
      : '') +
    '</section>'
  )
}

export function prayerTerms(w: World, d: Entity) {
  const home = w.entities[w.factions.p.temple]
  const convert = d.dotType === 'worker'
  const load = total(d.inv) ? 'unload first, then ' : ''
  const travel = Math.ceil(walkingSeconds(w, d, { x: home.x + home.r + 8, y: home.y }))
  return (
    load +
    '~' +
    travel +
    's walk' +
    (convert ? ' + 15s training' : '') +
    ' · +' +
    (convert ? 1 : faithMana(d)) +
    ' mana/s gross'
  )
}

function gateDelay(w: World, index: number) {
  const f = w.factions.p
  const gates = f.gates!.map((g, i) => (i === index ? { ...g, active: false } : g))
  const copy = { ...w, factions: { ...w.factions, p: { ...f, gates } } }
  const delays = live(w, 'p')
    .flatMap((d) => {
      const t = d.task
      const id = t?.source ?? t?.target
      const b = id && w.entities[id]
      if (d.kind !== 'dot' || !b || (!t?.route && !t?.good && !t?.quantity)) return []
      const delay = walkingSeconds(copy, d, b) - walkingSeconds(w, d, b)
      return delay > 0 ? [{ d, delay }] : []
    })
    .sort((a, b) => b.delay - a.delay)
  const first = delays[0]
  return first
    ? 'Delays ' + esc(first.d.name) + ' by ~' + Math.ceil(first.delay) + 's on this leg.'
    : 'No current hauling leg uses this gate.'
}

function renewalHint(w: World) {
  const home = w.entities[w.factions.p.temple]
  const seams = live(w)
    .filter((e) => e.type === 'O' && e.seen && e.surveyed)
    .sort((a, b) => dist(a, home) - dist(b, home))
  const seam = seams[0]
  if (!seam || seam.stock >= 1) return ''
  const period = 20 * renewalSeconds(seam)
  const next = Math.ceil((period - (w.tick % period)) / 20)
  const other = seams.find((e) => e.stock >= 1)
  const dot = live(w, 'p').find((d) => d.kind === 'dot' && d.dotType === 'worker' && !d.assignment && !d.mission)
  const round =
    other &&
    (dot
      ? walkingSeconds(w, dot, other) + walkingSeconds(w, { ...dot, x: other.x, y: other.y }, home)
      : (dist(w.entities[w.factions.p.god], other) + dist(other, home)) / 125)
  return (
    '<small>Iron seam renews one ore in ' +
    next +
    's.' +
    (round ? ' Another surveyed deposit is ~' + Math.ceil(round) + 's round trip before mining.' : '') +
    '</small>' +
    (other ? nav('Check other deposit', 'inspect', other.id) : '')
  )
}

export function recoveryPanel(w: World) {
  const f = w.factions.p
  const status = spawnStatus(w)
  const { net, generated, repayment } = manaFlow(w)
  const issue = advanceBlocker(w)
  const need = prayerNeed(w)
  const candidate = prayerCandidate(w)
  const gates =
    f.gates
      ?.map((gate, i) =>
        !gate.enabled
          ? ''
          : '<div class="row">' +
            btn('Suspend gate ' + (i + 1), 'toggleGate', { index: i }) +
            '<small>' +
            gateDelay(w, i) +
            '</small></div>',
      )
      .join('') ?? ''
  const blocked = need || status.blocked || (f.autoSpawn && status.autoBlocked)
  const project = live(w, 'p').find(
    (b) => activeSite(b) && !ready(b) && contents(siteCost(b)).some((g) => needs(b, g) > stored(w, g, false, b.id)),
  )
  return (
    '<section><h3>Birth and mana help</h3>' +
    (blocked ? '<small class="warn">' + esc(blocked) + '</small>' : '') +
    (need || f.charge < 8 ? '<small>A full iron store cannot supply the 8 mana needed for one birth.</small>' : '') +
    (net < 0
      ? '<small>Ongoing drain · ' +
        (-net).toFixed(2) +
        ' mana/s. An advance buys time while the drain continues.</small>'
      : generated
        ? '<small>Prayer restores ' + (generated - repayment) + ' mana/s after repayment.</small>'
        : '') +
    (candidate
      ? '<strong>' +
        esc(candidate.name) +
        ' · ' +
        prayerTerms(w, candidate) +
        '</strong>' +
        (candidate.dotType === 'worker'
          ? '<small>Permanent conversion. Keep mining by leaving this seat open.</small>'
          : '') +
        '<div class="row">' +
        btn('Review prayer assignment', 'panel', { panel: 'convert', id: f.temple, candidate: candidate.id }) +
        '</div>'
      : '') +
    (f.advanceDebt
      ? '<strong>Temple debt · ' +
        Number(f.advanceDebt.toFixed(4)) +
        ' mana left</strong><small>Half of prayer income repays the advance · −' +
        repayment +
        '/s</small>'
      : f.lastSpawn !== null && f.charge < 8
        ? '<div class="row">' +
          btn('Advance · 4 iron for 8 mana', 'templeAdvance', {}, '', !!issue) +
          '</div><small>Half of prayer income repays 4 mana. ' +
          (generated ? 'Prayer falls from ' + generated + ' to ' + generated / 2 + ' mana/s. ' : '') +
          esc(issue) +
          '</small>'
        : '') +
    gates +
    renewalHint(w) +
    '<div class="row">' +
    (canRekindle(w) ? btn('Rekindle', 'rekindle') : '') +
    (status.dots >= status.beds ? btn('Add beds', 'panel', { panel: 'build', blueprint: 'house' }) : '') +
    (f.next ? btn('Release earmark', 'next', { kind: 'cancel' }) : '') +
    (project ? nav('Check materials · ' + project.name, 'inspect', project.id) : '') +
    (blocked || project || f.advanceDebt || net < 0 ? go('Archive', 'Fork a checkpoint', 'saves') : '') +
    '</div></section>'
  )
}
