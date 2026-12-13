// Run against Vite or the production build using the browser.mjs flags.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'
import { loadGame } from './loadGame.mjs'

const engine = process.env.WEBKIT ? webkit : chromium
const browser = await engine.launch({ executablePath: process.env.WEBKIT ? undefined : process.env.CHROMIUM })

async function run(width, height, touch) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' })
  page.setDefaultTimeout(25000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e))
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const press = (name) => (touch ? button(name).tap() : button(name).click())
  const capture = (step) =>
    process.env.CAPTURES
      ? page.screenshot({ path: process.env.CAPTURES + '/network-' + width + '-' + step + '.png' })
      : undefined
  const snapshot = async () => {
    await press('Menu')
    const download = page.waitForEvent('download')
    await press('Export')
    return JSON.parse(await readFile(await (await download).path(), 'utf8'))
  }
  try {
    await loadGame(page)
    await press('New Universe')
    await press('Begin universe')
    await press('Pause')
    const fixture = await snapshot()
    await press('Exit to title')
    const {
      entities,
      factions: { p: f },
    } = fixture.world
    const home = entities[f.temple]
    home.inv = { Fe: 12 }
    f.autoSpawn = false
    entities[f.god].task = { kind: 'hold', manual: true }
    const plant = Object.values(entities).find((b) => b.type === 'ironPlant')
    Object.assign(plant, { built: true, status: 'Complete', inv: {} })
    entities.hub = { ...plant, improvements: undefined, id: 'hub', name: 'Storehouse', type: 'storehouse', x: 125, y: -80, inv: {} }
    entities.east = { ...entities.hub, id: 'east', name: 'East Store', x: -180, inv: {} }
    entities.dot = {
      ...entities[f.god],
      id: 'dot',
      name: 'Mira',
      kind: 'dot',
      role: 'auto',
      x: 0,
      y: 0,
      r: 4,
      task: undefined,
      inv: {},
    }
    await press('Saved Worlds')
    const chooser = page.waitForEvent('filechooser')
    await press('Import world')
    await (
      await chooser
    ).setFiles({
      name: 'network.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(fixture)),
    })
    await press('Resume')
    if (!touch) await press('Pause')
    await press('Supply network')
    const form = page.locator('.net-setup')
    await form.getByLabel('From').selectOption(f.temple)
    await form.getByLabel('Material').selectOption('Fe')
    await form.getByLabel('Minimum space').fill('4')
    await press('Set space')
    await form.getByLabel('Keep').fill('5')
    await press('Set keep')
    await button('Release').waitFor()
    await form.getByRole('combobox', { name: 'To' }).selectOption('hub')
    await form.getByLabel('Priority').selectOption('3')
    await form.getByLabel('Supply').fill('6')
    await form.getByLabel('Refill at').fill('2')
    await capture('edit')
    await press('Connect supply line')
    const line = page.locator('.net-leg')
    if (!touch) {
      await line.getByText('0 / 6', { exact: true }).waitFor()
      await press('Play')
    }
    await line.getByText('6 / 6', { exact: true }).waitFor()
    await press('Suspend')
    await line.getByLabel('Priority').selectOption('1')
    await line.getByLabel('Supply').fill('7')
    await line.getByLabel('Supply').blur()
    await press('Apply to this line')
    await line.getByText('6 / 7', { exact: true }).waitFor()
    await press('Undo policy')
    await line.getByText('6 / 6', { exact: true }).waitFor()
    await press('Undo policy')
    await line.getByText('6 / 7', { exact: true }).waitFor()
    await press('Select line')
    await page.getByLabel('New destination').selectOption('east')
    await press('Create independent lines')
    await line.nth(1).getByText('0 / 7', { exact: true }).waitFor()
    await press('Select line')
    await press('Suspend selected')
    await press('Clear selection')
    await press('Down')
    await capture('result')
    assert.deepEqual(
      await page
        .locator('.net, .net-grid, .net-path, .net-leg, .net button')
        .evaluateAll((nodes) => nodes.filter((e) => e.scrollWidth > e.clientWidth + 2).map((e) => e.innerText)),
      [],
    )
    await press('Close')
    const saved = (await snapshot()).world
    assert.equal(saved.entities[home.id].keep.Fe, 5)
    assert.equal(saved.entities.hub.inv.Fe, 6)
    assert.equal(saved.entities[home.id].minSpace.Fe, 4)
    assert.deepEqual(saved.factions.p.network.routes.map(r => r.target), ['east', 'hub'])
    assert(saved.factions.p.network.routes.every(r => r.low === 2 && r.supply === 7 && r.suspended))
    assert.equal(saved.factions.p.network.routes[0].priority, 1)
    assert.equal(saved.factions.p.network.routes[0].suspended, true)
    assert.deepEqual(errors, [])
    console.log(engine.name(), width, 'supply route passed')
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
