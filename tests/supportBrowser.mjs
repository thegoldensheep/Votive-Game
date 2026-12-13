// Run against Vite or the built game with the same flags as browser.mjs.
import assert from 'node:assert/strict'
import { loadGame } from './loadGame.mjs'
import { readFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'

const engine = process.env.WEBKIT ? webkit : chromium
const browser = await engine.launch({ executablePath: process.env.WEBKIT ? undefined : process.env.CHROMIUM })

// Start with an exported world so map, save revision and campaign data stay current.
function supportTeam({ entities, factions: { p: f } }) {
  f.age = 2
  f.gift = 'scholar'
  f.levels = { storage: 1, military: 1, station: 1, revelation: 1, outpost: 1 }
  f.autoSpawn = false
  const home = entities[f.temple]
  home.inv = { Lime: 8, Purple: 8 }
  const god = entities[f.god]
  god.task = { kind: 'hold', manual: true }
  const plant = Object.values(entities).find((b) => b.type === 'ironPlant')
  Object.assign(plant, { built: true, status: 'Complete', inv: {} })
  const store = {
    ...plant, type: 'storehouse', work: 0, improvements: undefined, batch: undefined, upgrading: true,
    upgrade: 'storage', materials: {}, status: 'Waiting for supplies', x: -85, y: 0, r: 15,
  }
  entities.west = { ...store, id: 'west', name: 'West Store' }
  entities.east = { ...store, id: 'east', name: 'East Store', x: 125, materials: { Fe: 4, Cu: 2 } }
  entities.station = {
    ...plant, id: 'station', name: 'Station', type: 'station', x: 0, y: 85, r: 15, batch: undefined,
    improvements: { outpost: 1 },
  }
  const dot = { ...god, kind: 'dot', role: 'auto', r: 4, x: 125, y: 0, level: 2, inv: {}, task: undefined, status: 'Idle' }
  entities.builder = {
    ...dot, id: 'builder', name: 'Rowan', task: { kind: 'assist', target: 'east', manual: true },
  }
  entities.engineer = {
    ...dot, id: 'engineer', name: 'Ada', dotType: 'scientist', level: 3, career: 'inventor',
  }
  entities.caster = {
    ...dot, id: 'caster', name: 'Mira', dotType: 'faith', fieldSpells: [], post: 'station', seat: 8,
    seated: true, x: 0, y: 85,
  }
}

async function run(width, height, touch) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' })
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e))
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true }).first()
  const press = (name, scope) => touch ? button(name, scope).tap() : button(name, scope).click()
  const capture = (step) => process.env.CAPTURES &&
    page.screenshot({ path: process.env.CAPTURES + '/support-' + width + '-' + step + '.png' })
  const snapshot = async () => {
    await press('Menu')
    const download = page.waitForEvent('download')
    await press('Export')
    return JSON.parse(await readFile(await (await download).path(), 'utf8'))
  }
  const load = async (data) => {
    await press('Exit to title')
    await press('Saved Worlds')
    const chooser = page.waitForEvent('filechooser')
    await press('Import world')
    await (await chooser).setFiles({
      name: 'support.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
    })
    await press('Resume')
  }
  const sheet = page.locator('#sheet')
  const inspect = async (name) => {
    await press('Population')
    await press(name)
  }
  const pin = 'Pinned · West Store (-85, 0)'
  const lime = sheet.getByRole('group', { name: 'Lime pouch' })
  const purple = sheet.getByRole('group', { name: 'Purple pouch' })
  try {
    await loadGame(page)
    await press('New Universe')
    await press('Begin universe')
    await press('Pause')
    const fixture = await snapshot()
    supportTeam(fixture.world)
    await load(fixture)
    await inspect('Ada')
    await sheet.getByText('Advising East Store', { exact: true }).waitFor()
    await press('Pin · West Store (-85, 0)')
    await sheet.getByText('Waiting for a supplied crew at West Store', { exact: true }).waitFor()
    assert(await button(pin).isDisabled())
    await capture('pinned')
    await press('Automatic')
    await sheet.getByText('Advising East Store', { exact: true }).waitFor()
    await press('Pause')
    await press('Pin · West Store (-85, 0)')
    await button(pin).waitFor()
    await press('Play')
    await sheet.getByText('Waiting for a supplied crew at West Store', { exact: true }).waitFor()
    await press('Close')

    await inspect('Mira · Faith Military')
    await lime.getByText('Lime 0/5').waitFor()
    assert.equal(await button('Auto', purple).getAttribute('aria-pressed'), 'true')
    await press('Preload', lime)
    await lime.getByText('Lime 5/5').waitFor()
    assert.equal(await button('Preload', lime).getAttribute('aria-pressed'), 'true')
    await purple.getByText('Purple 0/5').waitFor()
    await capture('preload')
    await press('Return', lime)
    await lime.getByText('Lime 0/5').waitFor()
    assert.equal(await button('Return', lime).getAttribute('aria-pressed'), 'true')
    assert.deepEqual(await sheet.locator('.wing-status, .wing-status .row, .wing-status button')
      .evaluateAll((nodes) => nodes.filter((e) => e.scrollWidth > e.clientWidth + 2).map((e) => e.innerText)), [])
    await press('Close')
    const saved = await snapshot()
    const { entities, factions: { p: f } } = saved.world
    assert.equal(entities.engineer.advicePin, 'west')
    assert.equal(entities.west.work, 0)
    assert(entities.east.work > 0)
    assert.deepEqual(entities.caster.pouchMode, { Lime: 'return' })
    assert.equal(entities.caster.pouch?.Lime ?? 0, 0)
    assert.equal(entities[f.temple].inv.Lime, 8)
    assert.equal(entities[f.temple].inv.Purple, 8)
    await load(saved)
    await inspect('Ada')
    assert(await button(pin).isDisabled())
    await press('Close')
    await inspect('Mira · Faith Military')
    assert.equal(await button('Return', lime).getAttribute('aria-pressed'), 'true')
    await press('Auto', lime)
    await lime.getByRole('button', { name: 'Auto', pressed: true }).waitFor()
    assert.deepEqual(errors, [])
    console.log(engine.name(), width, 'Engineer advice and caster pouches passed')
  } catch (e) {
    console.error(errors, await page.locator('#app').innerText(), await page.locator('#notice').innerText())
    await capture('failed')
    throw e
  } finally {
    await page.close()
  }
}
try {
  await run(1280, 800, false)
  await run(375, 740, true)
} finally {
  await browser.close()
}
