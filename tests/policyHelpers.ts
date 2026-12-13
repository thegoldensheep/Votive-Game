import {
  castingOptions,
  countParts,
  destination,
  fitsSockets,
  forecastCost,
  grandCost,
  grandProposal,
  need,
  sites,
  strain,
  type Site,
} from '../src/campaign'
import { dist, live, type World } from '../src/model'
import { command, step } from '../src/sim'
import { available, total } from '../src/production'
import * as merchantGame from './merchant'

export function casts(
  w: World,
  merchant: boolean,
  network: boolean,
  doctrine: 'forge' | 'temple' | 'passage',
  active: boolean,
  grand: boolean,
) {
  const start = w.tick,
    f = w.factions.p,
    a = f.work!
  const order = (op: string, p: Record<string, unknown> = {}) => command(w, 'work', { op, ...p })
  function wait(label: string, until: () => boolean) {
    const end = w.tick + 12000
    while (!until()) {
      if (w.tick > end)
        throw Error([w.seed, doctrine, active, grand, label, w.tick, JSON.stringify(a.history.slice(0, 2))].join(' '))
      step(w, 10)
    }
  }
  const issue = order('doctrine', { doctrine, confirm: true })
  if (issue) throw Error(issue)
  const ice = active && doctrine === 'forge'
  // All additional purchases and travel are on the clock, after forking.
  if (merchant)
    merchantGame.restockMerchant(w, {
      Lime: 12 + (grand ? 2 : 0),
      Purple: 12 + (grand ? 2 : 0),
      Orange: 6 + (grand ? 2 : 0),
      Ice: 15 + (ice ? 8 : 0),
    })
  if (network && grand) {
    for (const route of f.network!.routes) {
      const site = sites.find((s) => a.sites[s].id === route.target)
      if (!site) continue
      const supply = grandCost(site)[route.good]
      if (supply && route.supply < supply) {
        const error = command(w, 'networkChange', { id: route.id, supply })
        if (error) throw Error(error)
      }
    }
  }
  let interventions = 0
  while (!a.wonAt && a.cycleIndex < 15) {
    const triple = grand && fitsSockets(a, sites) && sites.every((s) => !a.sites[s].cold)
    const weight = (batch: Site[]) => batch.reduce((n, s) => n + countParts(a, s) * 10 + sites.indexOf(s), 0)
    const batch = triple ? [...sites] : castingOptions(a).sort((x, y) => weight(x) - weight(y))[0]
    if (!network && triple) {
      for (const site of batch)
        if (total(need(destination(w, site).inv, grandCost(site)))) order('stage', { site, grand: true })
    }
    for (const site of batch) {
      const bill = triple ? grandCost(site) : forecastCost(w, site)
      const ready = () => !total(need(destination(w, site).inv, bill))
      if (!ready() && !network && !a.jobs.some((j) => j.site === site))
        wait('assign ' + site, () => ready() || !order('stage', { site, grand: triple }))
      wait('stage ' + site, () => ready() && !a.jobs.some((j) => j.site === site))
    }
    const slow = strain(a)
    const useForge = ice && batch.includes(slow) && !a.sites[slow].cold && !a.pressPass
    if (useForge) {
      const target = destination(w, slow),
        supply = (forecastCost(w, slow).Ice ?? 0) + 2
      if (!network && (target.inv.Ice ?? 0) < supply) {
        const source = live(w, 'p')
          .filter((e) => available(e, 'Ice'))
          .sort((x, y) => available(y, 'Ice') - available(x, 'Ice'))[0]
        if (
          source &&
          !command(w, 'networkRoute', { source: source.id, good: 'Ice', target: target.id, supply, priority: 1 })
        ) {
          const id = f.network!.routes.at(-1)!.id
          wait(
            'ice',
            () =>
              (target.inv.Ice ?? 0) >= supply ||
              (!available(source, 'Ice') && !live(w, 'p').some((d) => d.task?.route === id)),
          )
          command(w, 'networkRemove', { id })
        }
      }
      if (network) wait('network Ice', () => (target.inv.Ice ?? 0) >= supply)
    }
    if (active && doctrine === 'temple') {
      command(w, 'move', { x: 0, y: 0 })
      wait('home', () => dist(w.entities[f.god], w.entities[f.temple]) <= 60)
      command(w, 'hold')
    }
    wait('operators ' + batch, () => {
      if (!triple) return !order('cycle', { sites: batch })
      const proposal = grandProposal(w)
      return !!proposal && !command(w, 'work', proposal)
    })
    if (
      active &&
      (doctrine !== 'forge' || useForge) &&
      !order('intervene', { site: batch.includes(slow) ? slow : batch[0] })
    )
      interventions++
    wait('finish', () => !a.cycle)
  }
  if (!a.wonAt) throw Error('Unable to finish ' + JSON.stringify(a.history.slice(0, 4)))
  return {
    seed: w.seed,
    gift: f.gift,
    path: merchant ? 'merchant' : process.env.VOTIVE_EXPEDITION ? 'expedition' : 'local',
    network,
    doctrine,
    active,
    grand,
    interventions,
    start,
    wonAt: a.wonAt,
    elapsed: a.wonAt - start,
    cycles: a.cycleIndex,
    attempts: a.grandAttempts ?? 0,
    misses: a.missedCycles ?? 0,
    ...w.campaignTotals,
  }
}
