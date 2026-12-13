import { expect } from 'vitest'
import { destination, offers, readyCrew } from '../src/campaign'
import { stored } from '../src/production'
import { command } from '../src/sim'
import { supplierIds, supplierBlocker } from '../src/trade'
import type { Good } from '../src/model'
import type { playOpening } from './playthrough'

// Build no advanced plants. Restore all three districts and buy enough stock
// for the synchronization test and four casts, without recalling any quotes.
export function supplyByTrade(game: ReturnType<typeof playOpening>) {
  const { w, f, until, order, build, hall } = game
  const a = f.work!
  for (const post of [f.temple, hall.id]) order('projectAuto', { target: post, enabled: false })
  const stock = (g: Good) => stored(w, g)
  const found = (site: 'exchange' | 'reliquary' | 'crucible') => {
    until(site + ' courier', () => !!readyCrew(w).length && game.own().some(d => d.post === hall.id && d.seated))
    order('work', { op: 'found', site, path: 'peace' })
    until(site, () => a.sites[site].open)
  }
  found('exchange')
  const warehouse = build('storehouse', 72, -120)
  until('merchant warehouse', () => warehouse.built)
  const end = w.tick + 20 * 60 * 150
  let accepted = 0
  const enough = () => stock('Lime') >= 16 && stock('Orange') >= 6 && stock('Purple') >= 16 && stock('Ice') >= 22
  while (!a.sites.crucible.open || !enough()) {
    if (w.tick > end) throw new Error('Merchant stalled ' + JSON.stringify({
      accepted, suppliers: a.suppliers, counts: a.exchangeContracts, offers: offers(w), stock: game.own().filter(e => e.built && e.kind === 'building').map(e => [e.type,e.inv]),
    }))
    if (!a.sites.reliquary.open && stock('Ice') >= 6) {
      found('reliquary')
      continue
    }
    if (!a.sites.crucible.open && stock('Orange') >= 4 && stock('Ice') >= 10 && a.suppliers?.astral) {
      found('crucible')
      continue
    }
    const supplier = supplierIds.find(id => !supplierBlocker(a, id))
    if (supplier) {
      until('supplier crew', () => !!readyCrew(w).length)
      order('work', { op: 'supplier', supplier })
      until(supplier, () => !!a.suppliers?.[supplier])
      continue
    }
    // Each glass shipment also takes two Orange and two Lime. Prefer metal
    // trades over exchanging one strategic input for another.
    const glass = Math.max(0, Math.ceil((16 - stock('Purple')) / 5))
    const needs = {
      Purple: glass,
      Orange: 6 + 2 * glass + (a.sites.crucible.open ? 0 : 4) - stock('Orange'),
      Lime: 16 + 2 * glass - stock('Lime'),
      Ice: 22 + (a.sites.crucible.open ? 0 : 8) - stock('Ice'),
    }
    const choices = offers(w).map((offer, index) => {
      const score = needs[Object.keys(offer.reward)[0] as keyof typeof needs] ?? 0
      const inv = destination(w, offer.site).inv
      const affordable = Object.entries(offer.cost).every(([key, price]) => {
        const good = key as Good
        return stock(good) + (inv[good] ?? 0) >= price * (offer.service === 'relay' ? 3 : 1)
      })
      return { index, offer, score, affordable }
    }).filter(c => c.affordable && c.score > 0 && !['Night passage', 'Beacon repair'].includes(c.offer.name))
      .sort((x, y) => y.score - x.score)
    if (!choices.length || !readyCrew(w).length) {
      game.advance(20)
      continue
    }
    const { index, offer } = choices[0]
    expect(command(w, 'work', { op: 'contract', index, ticket: a.offerIndex, quote: offer.quote })).toBe('')
    accepted++
    until('trade complete', () => !a.jobs.length)
  }
  for (const tech of ['ice', 'lime', 'purple', 'orange']) {
    expect(f.levels[tech]).toBeUndefined()
    expect(game.own().some(e => e.type === tech + 'Plant')).toBe(false)
  }
  expect(supplierIds.every(id => a.suppliers?.[id])).toBe(true)
  return accepted
}
