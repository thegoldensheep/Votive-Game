import { expect } from 'vitest'
import { destination, districts, offers, readyCrew, sites } from '../src/campaign'
import { storageCapacity, stored } from '../src/production'
import { command, step } from '../src/sim'
import { contracts, supplierIds, supplierBlocker } from '../src/trade'
import type { Cost, Good, World } from '../src/model'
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
  let accepted = 0, delayed = false
  // Synchronization + eight installations. Two successful triples and a
  // final pair use the same sockets as four pairs, plus two surcharges.
  const surcharge = process.env.VOTIVE_GRAND === '1' ? 2 : 0
  const { exchange, reliquary, crucible } = districts
  const target = {
    Lime: 4 * exchange.recipe.Lime + surcharge,
    Purple: 4 * reliquary.recipe.Purple + surcharge,
    Orange: 2 * crucible.recipe.Orange + surcharge,
    Ice: 4 * (exchange.recipe.Ice + reliquary.recipe.Ice) + 2,
  }
  // Long board waits fill every mixed bay with spare iron unless imports have protected room.
  for (const [good, count] of Object.entries(target)) order('networkSpace', { target: warehouse.id, good, count: count + 12 })
  const enough = () => Object.entries(target).every(([g, n]) => stock(g as Good) >= n)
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
    const needs = { ...target }
    if (!a.sites.crucible.open) {
      needs.Orange += crucible.cost.Orange
      needs.Ice += crucible.cost.Ice
    }
    if (!acceptTrade(w, needs, stock)) {
      game.advance(20)
      continue
    }
    accepted++
    if (process.env.VOTIVE_DELAY_IMPORT && !delayed) {
      until('service complete', () => !a.jobs.length)
      const trip = a.imports?.[0]
      if (trip) {
        // Reserve all mixed bays for iron for thirty seconds. Release them
        // using the same player orders, then wait for the exact same ticket.
        const stores = game.own().filter(b => b.built && storageCapacity(b) && !b.dedicated && !b.pending)
          .map(b => ({ target: b.id, volume: storageCapacity(b), policy: { ...b.minSpace } }))
        for (const { target, volume, policy } of stores) {
          for (const good of Object.keys(policy)) order('networkSpace', { target, good, count: 0 })
          order('networkSpace', { target, good: 'Fe', count: volume })
        }
        game.advance(600)
        expect(a.imports?.[0].ticket).toBe(trip.ticket)
        expect(trip.loaded).toBeGreaterThan(0)
        for (const { target, policy } of stores) {
          order('networkSpace', { target, good: 'Fe', count: 0 })
          for (const [good, count] of Object.entries(policy)) order('networkSpace', { target, good, count })
        }
        delayed = true
      }
    }
    until('trade received', () => !a.jobs.length && !a.imports?.length)
  }
  for (const tech of ['ice', 'lime', 'purple', 'orange']) {
    expect(f.levels[tech]).toBeUndefined()
    expect(game.own().some(e => e.type === tech + 'Plant')).toBe(false)
  }
  expect(supplierIds.every(id => a.suppliers?.[id])).toBe(true)
  if (process.env.VOTIVE_DELAY_IMPORT) expect(delayed).toBe(true)
  return accepted
}

// A quote may be funded by staged goods at this particular district, never
// by stock at a different one. Budget the inputs consumed by Temple glass.
function acceptTrade(w: World, requirements: Cost, stock: (g: Good) => number) {
  const a = w.factions.p.work!
  if (!readyCrew(w).length) return false
  const glass = contracts.find(c => c.name === 'Temple glass')!
  const orders = Math.max(0, Math.ceil(((requirements.Purple ?? 0) - stock('Purple')) / glass.reward.Purple!))
  const needs: Cost = { Purple: orders }
  for (const g of ['Orange', 'Lime', 'Ice'] as const) {
    const extra = (glass.cost[g] ?? 0) * orders
    needs[g] = Math.max((requirements[g] ?? 0) + extra - stock(g), extra - stored(w, g))
  }
  const choices = offers(w).map((offer, index) => {
    const score = needs[Object.keys(offer.reward)[0] as Good] ?? 0
    const inv = destination(w, offer.site).inv
    const affordable = Object.entries(offer.cost).every(([key, price]) => {
      const good = key as Good
      return stored(w, good) + (inv[good] ?? 0) >= price * (offer.service === 'relay' ? 3 : 1)
    })
    return { index, offer, score, affordable }
  }).filter(c => c.affordable && c.score > 0 && !['Night passage', 'Beacon repair'].includes(c.offer.name))
    .sort((x, y) => y.score - x.score)
  for (const { index, offer } of choices)
    if (!command(w, 'work', { op: 'contract', index, ticket: a.offerIndex, quote: offer.quote })) return true
  return false
}

// Run only legal orders from a post-sync branch. Count staged goods toward
// remaining bills. Wait for each physical import before ordering another.
export function restockMerchant(w: World, requirements: Cost) {
  const a = w.factions.p.work!
  const stock = (g: Good) => stored(w, g) + sites.reduce((n, s) => n + (destination(w, s).inv[g] ?? 0), 0)
  const enough = () => Object.entries(requirements).every(([g, n]) => stock(g as Good) >= n)
  const end = w.tick + 60 * 60 * 20
  let count = 0
  while (a.jobs.length || a.imports?.length || !enough()) {
    if (w.tick >= end) throw new Error('Merchant resupply stalled · ' + JSON.stringify({ requirements,
      stock: Object.fromEntries(Object.keys(requirements).map(g => [g, stock(g as Good)])), imports: a.imports }))
    if (!a.jobs.length && !a.imports?.length && acceptTrade(w, requirements, stock)) count++
    step(w, 20)
  }
  return count
}
