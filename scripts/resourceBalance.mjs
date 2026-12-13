// Run matching policies from serialized synchronization checkpoints.
// Each child starts with a clean environment for Votive's opt-in experiments.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const seeds = ['first-light', 'candle', 'votive']
const doctrines = ['forge', 'temple', 'passage']
const gifts = ['scholar', 'gates', 'alchemy']
const paths = { NETWORK: 'local', EXPEDITION: 'expedition', MERCHANT: 'merchant' }
const directory = process.argv[2] ?? 'dist/experiments'
const collect = process.argv.includes('--collect')
mkdirSync(directory, { recursive: true })
const clean = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('VOTIVE_')))
const runs = [],
  campaigns = [],
  comparisons = []
for (const mode of Object.keys(paths))
  for (const gift of gifts) {
    const log = join(directory, 'core-' + mode + '-' + gift + '.log')
    if (!collect) {
      console.log('Playing', mode, gift)
      const result = execFileSync(
        process.execPath,
        ['node_modules/vitest/vitest.mjs', 'run', 'tests/campaignBalance.test.ts', '-t', gift, '--reporter', 'verbose'],
        {
          encoding: 'utf8',
          maxBuffer: 1024 * 1024 * 16,
          env: {
            ...clean,
            NO_COLOR: '1',
            VOTIVE_BALANCE: '3',
            VOTIVE_MATRIX: '1',
            VOTIVE_BRANCHES: '1',
            ['VOTIVE_' + mode]: '1',
          },
        },
      )
      writeFileSync(log, result)
    }
    const lines = readFileSync(log, 'utf8').split(/\r?\n/)
    const rows = lines.filter((l) => l.startsWith('BRANCH ')).map((l) => JSON.parse(l.slice(7)))
    const parents = lines.filter((l) => l.startsWith('{"seed"')).map((l) => JSON.parse(l))
    assert.equal(rows.length, 36, log)
    assert.equal(parents.length, 3, log)
    for (const seed of seeds) {
      const closed = parents.filter((r) => r.seed === seed && r.gift === gift)
      assert.equal(closed.length, 1, log)
      assert.equal(closed[0].merchant, mode === 'MERCHANT')
      assert.equal(closed[0].network, mode === 'NETWORK')
      assert.equal(closed[0].path === 'expedition', mode === 'EXPEDITION')
      const fork = rows.filter((r) => r.seed === seed && r.gift === gift && r.path === paths[mode])
      assert.equal(fork.length, 12, log)
      assert.equal(new Set(fork.map((r) => r.start)).size, 1)
      for (const doctrine of doctrines)
        for (const active of [false, true]) {
          const subset = fork.filter((r) => r.doctrine === doctrine && r.active === active)
          assert.equal(subset.length, 2)
          const pair = subset.find((r) => !r.grand)
          const triple = subset.find((r) => r.grand)
          assert.ok(pair && triple && !pair.attempts && triple.attempts > 0)
          for (const r of subset) {
            assert.equal(r.wonAt, r.start + r.elapsed)
            assert.ok(r.elapsed > 0)
            if (!active) assert.equal(r.interventions, 0)
          }
          comparisons.push({
            seed,
            path: paths[mode],
            gift,
            doctrine,
            active,
            start: pair.start,
            pairs: pair.elapsed,
            grand: triple.elapsed,
            savedSeconds: (pair.elapsed - triple.elapsed) / 20,
          })
        }
    }
    campaigns.push(...parents)
    runs.push(...rows)
  }
const results = (group) => {
  const seconds = group.map((r) => r.savedSeconds).sort((a, b) => a - b)
  const faster = seconds.filter((t) => t > 0).length
  const slower = seconds.filter((t) => t < 0).length
  return {
    faster,
    slower,
    tied: seconds.length - faster - slower,
    medianSavedSeconds: (seconds[seconds.length / 2] + seconds[seconds.length / 2 - 1]) / 2,
  }
}
const summary = { all: results(comparisons) }
for (const id of [...doctrines, ...Object.values(paths)]) {
  summary[id] = results(comparisons.filter((r) => r.path === id || r.doctrine === id))
}
for (const d of doctrines) assert.ok(summary[d].faster > 0 && summary[d].slower > 0, d)
console.table(summary)
const report = {
  version: 14,
  ticksPerSecond: 20,
  units:
    'Campaign milestones use minutes. Branches use ticks. Positive savedSeconds favors Grand Casts. Cycle and resource totals include synchronization.',
  summary,
  comparisons,
  campaigns,
  runs,
}
writeFileSync(join(directory, 'resource-results.json'), JSON.stringify(report, null, 2) + '\n')
writeFileSync(
  join(directory, 'casting.csv'),
  [
    Object.keys(runs[0]).join(','),
    ...runs.map((r) =>
      Object.keys(runs[0])
        .map((k) => r[k])
        .join(','),
    ),
  ].join('\n') + '\n',
)
