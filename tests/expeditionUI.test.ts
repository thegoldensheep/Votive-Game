import { expect, it } from 'vitest'
import { aimTarget, challengeFooter, challengePanel, divineControls, editParty, ruinSummary } from '../src/divineUI'
import { command, createWorld } from '../src/sim'
import { spawn } from '../src/model'
import { attr } from '../src/ui'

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
    return { station: b, d, c }
  }
  return { w, f, ruin, a: station(100), b: station(200) }
}

it('chooses a single station, including its Faith wing, and rechecks readiness before departure', () => {
  const { w, ruin, a, b } = expedition()
  expect(editParty(w, [], a.c.id)).toEqual([])
  expect(editParty(w, [], a.d.id)).toEqual([])
  expect(challengeFooter(w, ruin, [])).toContain('disabled')
  let party = editParty(w, [], a.station.id)
  expect(party).toEqual([a.station.id])
  const panel = challengePanel(w, ruin, party, 'spread')
  expect(panel).toContain('Front · Takes direct hits')
  expect(panel).toContain('Healer 100 · Faith Military')
  expect(panel).toContain('3/5 Lime')
  expect(panel).not.toContain('Scout 200')
  expect(panel.match(/data-a="party"/g)).toHaveLength(2)
  expect(panel).toContain('aria-pressed="true"')
  expect(panel).toContain('Spread')
  const footer = challengeFooter(w, ruin, party, 'spread')
  expect(footer).toContain('1 soldier · 1 Faith')
  expect(footer).toContain(attr('challenge', { target: ruin.id, actor: a.station.id, formation: 'spread' }))
  party = editParty(w, party, b.station.id)
  expect(party).toEqual([b.station.id])
  expect(editParty(w, party, b.station.id)).toEqual([])
  b.d.rest = 20
  expect(challengeFooter(w, ruin, party)).toContain('disabled')
  expect(editParty(w, [], b.station.id)).toEqual([])
})

it('shows every filled seat after garrison upgrades and includes Faith dots before a first spell', () => {
  const { w, ruin, a } = expedition()
  const party = editParty(w, [], a.station.id)
  a.station.improvements!.garrison = 2
  const common = { kind: 'dot' as const, post: a.station.id, seated: true, owner: 'p', x: 100, y: 0 }
  for (let seat = 7; seat > 0; seat--) {
    spawn(w, { ...common, dotType: 'military', seat, name: 'Guard ' + seat })
  }
  spawn(w, { ...common, dotType: 'faith', seat: 9, name: 'Novice' })
  const panel = challengePanel(w, ruin, party)
  expect(panel).toContain('8/8 soldiers · 2/2 Faith')
  expect(panel).toContain('Novice · Faith Military')
  expect(panel).toContain('No field spells learned')
  expect(panel.match(/class="expedition-unit"/g)).toHaveLength(10)
  expect(panel.indexOf('Guard 1')).toBeLessThan(panel.indexOf('Guard 7'))
  expect(challengeFooter(w, ruin, party)).toContain('8 soldiers · 2 Faith')
})

it('displays difficulty, changing battle health, wave warning and field magic cooldowns', () => {
  const { w, f, ruin, a } = expedition()
  const summary = ruinSummary(w, ruin)
  expect(summary).toContain('IV · Exalted')
  expect(summary).toContain('3 escorts')
  expect(summary).toContain('18 crystals')
  a.d.level = 4
  a.d.militaryRanks = { conditioning: 3, armor: 3 }
  expect(command(w, 'challenge', { target: ruin.id, actor: a.station.id, formation: 'assault' })).toBe('')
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
