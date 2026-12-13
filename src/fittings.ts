import { confirmed } from './orderReview'
import { startUpgrade, universityConflict } from './construction'
import { science } from './curriculum'
import { numerals } from './data'
import { fittings, fittingOptions, hasAdvancedPlant, isFitting, type Fitting } from './fittingRules'
import { manifest } from './inspectorParts'
import type { Entity, World } from './model'
import { operational, policyVolume, storageCapacity, total } from './production'
import { btn, esc, icon } from './ui'
import { fittingForecast } from './batchForecast'

function fittingIssue(w: World, b: Entity, fit: Fitting) {
  if (!operational(b) || !fittingOptions(b).includes(fit)) return 'Choose a compatible completed building'
  if (b.fit || b.branch || b.upgraded || hasAdvancedPlant(b)) return 'This building already has a permanent specialization'
  if (b.upgrading) return 'Finish the installation queue first'
  if (fit === 'waystation' && (b.dedicated || b.pending)) return 'Choose an unrestricted Storehouse'
  if (fit === 'waystation' || fit === 'depot') {
    const limit = storageCapacity({ ...b, fit })
    if (total(b.inv) > limit) return 'Move ' + (total(b.inv) - limit) + ' items out first'
    if (policyVolume(b) > limit) return 'Reduce protected stock and reserved space to ' + limit + ' items first'
  }
  const { tech, rank } = fittings[fit]
  const label = science[tech].name
  if ((w.factions.p.levels[tech] ?? 0) < rank) return 'Research ' + label + (rank > 1 ? ' II' : '') + ' first'
  if (fit === 'logistics') return universityConflict(w, b)
  if (rank > 1 && !b.improvements?.[tech]) return 'Install ' + label + ' I here first'
  return ''
}

export function cmdFitting(w: World, action: string, p: Record<string, unknown>): string | undefined {
  if (action !== 'fit') return
  const b = typeof p.target === 'string' && w.entities[p.target]
  if (!b || typeof p.fit !== 'string' || !isFitting(p.fit)) return 'Choose a building and specialization'
  const issue = fittingIssue(w, b, p.fit)
  if (issue) return issue
  if (p.confirm !== true) return 'Confirm a permanent specialization'
  // Use the same materials, crew, assignment, and completion path as an ordinary installation.
  startUpgrade(w, b, p.fit)
  return ''
}

export function validFitting(w: World, b: Entity): boolean {
  if (b.order?.catalytic !== undefined && b.order.catalytic !== true) return false
  if (b.order?.catalytic && (b.fit !== 'catalytic' || typeof b.order.good !== 'string' || b.order.good === 'Cu' || b.order.substitute ||
      w.factions.p.gift === 'alchemy' || !w.factions.p.levels[b.order.good.toLowerCase()])) return false
  if (b.fit === 'catalytic' && b.order && b.order.good !== 'Cu' &&
      w.factions.p.gift !== 'alchemy' && !b.order.catalytic) return false
  if (b.improvements && Object.keys(b.improvements).some(isFitting)) return false
  const pending = isFitting(b.upgrade) ? b.upgrade : undefined
  if (b.fit === undefined && !pending) return true
  if ((w.revision ?? 0) < 6 || !operational(b) || b.branch || (b.fit !== undefined && (pending || !isFitting(b.fit)))) return false
  const fit = pending ?? b.fit!
  if (!fittingOptions(b).includes(fit)) return false
  if (fit === 'waystation' && (b.dedicated || b.pending)) return false
  if (!!b.upgraded !== (b.fit === 'tenement')) return false
  if (b.fit && (b.type === 'hall' || b.type === 'house') && b.upgrading) return false
  const { tech, rank } = fittings[fit]
  if ((w.factions.p.levels[tech] ?? 0) < rank) return false
  if (rank === 2) {
    const installed = b.improvements?.[tech] ?? 0
    if (pending ? installed !== 1 : installed < 2) return false
    if (['speed', 'yield', 'transmute'].some((k) => k !== tech && (b.improvements?.[k] ?? 0) > 1)) return false
    if (b.upgrade && !pending &&
        ((b.improvements?.[b.upgrade] ?? 0) === 1 ||
         (fit === 'overdrive' && b.upgrade === 'yield') || (fit === 'precision' && b.upgrade === 'speed'))) return false
  }
  return true
}

export function fittingPanel(w: World, b: Entity) {
  if (!operational(b)) return ''
  const options = fittingOptions(b)
  if (!options.length || b.branch) return ''
  const chosen = b.fit ?? (isFitting(b.upgrade) ? b.upgrade : undefined)
  if (chosen) {
    const { name, effect } = fittings[chosen]
    return `<section class="card"><h4>${icon('LockKeyhole')} ${name} · ${b.fit ? 'Permanent' : 'Installing'}</h4>
      <p>${effect}</p></section>`
  }
  if (b.upgraded || hasAdvancedPlant(b)) return '<small>Existing advanced upgrades retained. Specialize another building instead.</small>'
  const category = b.type === 'hall' ? 'education' : b.type === 'house' || b.type === 'storehouse' ? 'storage' : 'industry'
  const known = options.filter((fit) => (w.factions.p.levels[fittings[fit].tech] ?? 0) >= fittings[fit].rank)
  const preview = `<h3>Permanent specialization</h3>
    <small>Choose one path here. Other buildings can choose differently.</small>
    <div class="plans">${options.map((fit) => {
      const { name, effect, cost, level, time } = fittings[fit]
      const issue = fittingIssue(w, b, fit)
      const locked = b.type === 'hall' ? 'Industrial, Military'
        : options.filter((f) => f !== fit).map((f) => fittings[f].name).join(', ')
      return `<section class="card"><h4>${name}</h4><p>${effect}</p>
        ${fittingForecast(w, b, fit)}
        <strong>${manifest(cost)}</strong><small>Builder ${numerals[level - 1]} · ${time}s</small>
        ${issue ? `<small>${esc(issue)}</small>` : `<details><summary>Choose ${name}</summary>
          <p>Locks out ${locked} at this building permanently.</p>
          ${btn('Confirm ' + name, 'inspectOrder', confirmed(w,'fit',{target:b.id,fit}), 'primary')}</details>`}
      </section>`
    }).join('')}</div>
    ${known.length < options.length ? btn('View required research', 'panel', { panel: 'research', candidate: category }) : ''}`
  return known.length ? preview : `<details><summary>Compare paths · ${options.map((fit) => fittings[fit].name).join(' / ')}</summary>${preview}</details>`
}
