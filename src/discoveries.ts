import type { Cost } from './model'
// Improvements apply to the bonus only. Percentages are in points, time in s.
export const rows = ['i', 'l', 's', 'g'] as const
export const schools = ['Industry', 'Logistics', 'Stewardship', 'Guardians']
export const numerals = ['', 'I', 'II', 'III', 'IV', 'V']
export const prices = [0, 20, 400, 1250, 2600, 4000]
export const tech: Record<string, [string, string, number, number?]> = {
  i1: ['Efficient holds', '+# worker capacity', 1, 2],
  i2: ['Smelting rhythm', '−#% alloy cycle time', 15],
  i3: ['Parallel assembly', '+# output buffer cycles', 1, 2],
  i4: ['Heat recovery', '−#% cell cycle time', 15],
  i5: ['Precision tooling', '−#% construction work', 20],
  l1: ['Dock signals', '+#% unloading speed', 20],
  l2: ['Safe detours', 'Compare # alternative paths', 2, 3],
  l3: ['Convoy racks', '+# long-haul capacity', 2, 3],
  l4: ['Return manifests', 'Hold return cargo for # s before leaving', 40, 50],
  l5: ['District library', '+# district plans', 5, 6],
  s1: ['Shared quarters', '+# beds per habitat', 2, 3],
  s2: ['Crystal cutting', '+#% crystal extraction speed', 25],
  s3: ['Apprentices', '+#% worker fabrication speed', 15],
  s4: ['Frontier charter', '+# beds per hub', 6, 7],
  s5: ['Mutual aid', 'Check opted-in docks for relief every # s', 60, 45],
  g1: ['Lookouts', '+#% temple sight', 15],
  g2: ['Field drills', '+#% training speed', 20],
  g3: ['Recovery rotation', '+#% garden healing', 15],
  g4: ['Formation beacons', '+#% regrouping speed outside combat', 15],
  g5: ['Veteran school', '+# XP when trained by a veteran', 10, 12],
}
export function prerequisite(id: string, known: string[]) {
  const col = +id[1] - 1
  return (
    !!Object.hasOwn(tech, id) &&
    (!col || known.includes(id[0] + col) || rows.filter((r) => known.includes(r + col)).length >= 2)
  )
}
export function pathCost(path: string[]) {
  return path.reduce((a, id) => a + prices[+id[1]], 0)
}
export function pathTo(id: string, known: string[]) {
  const memo = new Map<string, string[]>()
  function solve(col: number, wanted: string): string[] {
    if (!col) return []
    const key = wanted + col
    if (memo.has(key)) return memo.get(key)!
    const need = [...wanted].filter((r) => !known.includes(r + col))
    if (!need.length) return []
    // Either take all matching predecessors or a pair that opens the whole column.
    const choices = [...new Set([need.join(''), 'il', 'is', 'ig', 'ls', 'lg', 'sg'])]
    const prefix = choices.map((s) => solve(col - 1, s)).sort((a, b) => pathCost(a) - pathCost(b))[0]
    const result = [...prefix, ...need.map((r) => r + col)]
    memo.set(key, result)
    return result
  }
  return solve(+id[1], id[0])
}
export const prayers = [
  ['Hasten', 'Abundance', 'Inspiration', 'Renewal'],
  ['Shelter', 'Mercy', 'Refuge', 'Sanctuary'],
  ['Pulse', 'Clarity', 'Resolve', 'Convergence'],
]
export const devotionCosts = [20, 100, 300, 700]
export const blessings: Record<string, string> = {
  Hasten: 'Workers move and work 35% faster for 10 s.',
  Abundance: 'Increases your hold to 40 goods.',
  Inspiration: 'Hasten gives another 15% to construction.',
  Renewal: 'Restore up to 100 reserves at a surveyed depleted seam. Each seam recovers for 10 min.',
  Shelter: 'Share a shield absorbing 200 damage for 8 s.',
  Mercy: 'Escorted dots recover 1 HP/s outside combat.',
  Refuge: 'Extend Shelter to carriers within 150 units.',
  Sanctuary: 'Reduce incoming damage by 40% in a stationary zone for 12 s.',
  Pulse: 'Push enemies away from the ship and deal 18 damage.',
  Clarity: 'Your god sees 25% farther.',
  Resolve: 'Nearby companies regroup 20% faster.',
  Convergence: 'Unite nearby companies in a coordinated push for 12 s, then resume their orders.',
}
export const active: Record<string, number> = {
  Hasten: 10,
  Shelter: 8,
  Pulse: 0,
  Renewal: 0,
  Sanctuary: 12,
  Convergence: 12,
}
export const works = ['Meridian Array', 'Pilgrim Way', 'Archive of Colors']
export type Bill = Cost
export const bills: Bill[] = [
  { A: 270, B: 120, E: 80, T: 30 },
  { A: 210, K: 100, B: 100, E: 60, T: 30 },
  { A: 170, B: 150, E: 90, T: 30 },
]
export function stageBill(i: number, stage: number, total: Bill = bills[i]) {
  const result: Bill = {}
  for (const [g, n] of Object.entries(total)) {
    const third = Math.floor(n / 3)
    result[g as keyof Bill] = stage === 2 ? n - 2 * third : third
  }
  return result
}
