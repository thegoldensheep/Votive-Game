import { expect, it } from 'vitest'
import { aimTarget, challengeFooter, challengePanel, divineControls, editParty, ruinSummary } from '../src/divineUI'
import { command, createWorld } from '../src/sim'
import { spawn } from '../src/model'

function expedition() {
  const w = createWorld()
  const f = w.factions.p
  f.age = 2
  f.gift = 'scholar'
  const ruin = spawn(w, { x: 2100, y: 0, seen: true, type: 'ruin', kind: 'landmark', r: 29 })
  const station = (x: number) => {
    const common = { x, y: 0, owner: 'p', home: f.temple }
    const b = spawn(w, { ...common, kind: 'building', type: 'station', name: 'Station', improvements: { outpost: 1 } })
    const unit = { ...common, post: b.id, seated: true, kind: 'dot' as const }
    const d = spawn(w, { ...unit, name: 'Scout ' + x, dotType: 'military', seat: 0 })
    const c = spawn(w, {
      ...unit, name: 'Healer ' + x, dotType: 'faith', level: 3, seat: 8,
      fieldSpells: ['ray'], pouch: { Lime: 3 },
    })
    return { d, c }
  }
  return { w, f, ruin, a: station(100), b: station(200) }
}

it('links casters to their own soldiers and preserves march order across station groups', () => {
  const { w, ruin, a, b } = expedition()
  let party = editParty(w, [], a.c.id)
  expect(party).toEqual([])
  expect(challengePanel(w, ruin, party)).toContain('Select a soldier from this station first')
  for (const d of [a.d, a.c, b.d, b.c]) party = editParty(w, party, d.id)
  party = editParty(w, party, b.d.id, -1)
  expect(party).toEqual([b.d.id, a.d.id, a.c.id, b.c.id])
  const panel = challengePanel(w, ruin, party, 'spread')
  expect(panel).toContain('Front · Scout 200')
  expect(challengeFooter(w, ruin, party)).toContain('2/4 soldiers · 2/2 casters')
  expect(panel).toContain('Healer 100 · Faith Military')
  expect(panel).toContain('3/5 Lime')
  expect(panel).toContain('aria-pressed="true"')
  expect(panel).toContain('Spread')
  expect(editParty(w, party, b.d.id)).toEqual([a.d.id, a.c.id])
  a.d.rest = 20
  expect(challengeFooter(w, ruin, party)).toContain('1/4 soldiers · 1/2 casters')
})

it('displays difficulty, changing battle health, wave warning and field magic cooldowns', () => {
  const { w, f, ruin, a } = expedition()
  const summary = ruinSummary(w, ruin)
  expect(summary).toContain('IV · Exalted')
  expect(summary).toContain('3 escorts')
  expect(summary).toContain('18 crystals')
  a.d.level = 4
  a.d.militaryRanks = { conditioning: 3, armor: 3 }
  expect(command(w, 'challenge', { target: ruin.id, actors: [a.d.id], support: [a.c.id], formation: 'assault' })).toBe('')
  f.encounter!.engagedAt = 0
  w.tick = 70
  a.c.fieldCooldowns = { ray: 140 }
  a.c.hp = 87
  a.d.hp = 165
  f.encounter!.escorts![0] = 32
  const panel = challengePanel(w, ruin, [])
  expect(panel).toContain('165 / 190 health')
  expect(panel).toContain('87 / 100 health')
  expect(panel).toContain('32 / 120 health')
  expect(panel).toContain('Wave in 1s')
  expect(panel).toContain('Mending Ray (4s)')
  expect(panel).toContain('Expedition · Assault')
  expect(divineControls(w, a.d)).toContain('15% armor')
  expect(aimTarget(w, { params: { type: 'spell', spell: 'mend' }, pos: a.c }, [a.c])).toBe(a.c.id)
})
