// Exercise paused orders and supplier agreements through the player-facing controls.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'

const engine = process.env.WEBKIT ? webkit : chromium
const browser = await engine.launch({ executablePath: process.env.WEBKIT ? undefined : process.env.CHROMIUM })

async function run(width, height, touch) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e))
  page.setDefaultTimeout(12000)
  const activate = (control) => touch ? control.tap() : control.click()
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const press = (name) => activate(button(name))
  const snapshot = async () => {
    await press('Menu')
    const download = page.waitForEvent('download')
    await press('Export')
    return JSON.parse(await readFile(await (await download).path(), 'utf8'))
  }
  try {
    await page.goto(process.env.URL || 'http://localhost:5173')
    await press('New Universe')
    await press('Begin universe')
    await press('Pause')
    const fixture = await snapshot()
    await press('Exit to title')
    // One free courier, three completed contracts, and the exact agreement
    // cost at the Exchange. The player still needs to secure the supplier.
    const { entities, tick, factions: { p: f } } = fixture.world
    Object.assign(f, { age: 2, gift: 'gates', autoSpawn: false })
    Object.assign(f.work, { blueprint: 'exchange', completed: 5, exchangeContracts: 3, expires: tick + 3600,
      lastExport: 'Fe', boardExport: 'Fe', vows: 1, favor: true })
    f.work.sites.exchange.open = true
    const site = entities[f.work.sites.exchange.id]
    site.inv = { Fe: 12, Cu: 6 }
    entities[f.god].task = { kind: 'hold', manual: true }
    entities.dot = {
      ...entities[f.god], id: 'dot', name: 'Mira', kind: 'dot', role: 'auto',
      x: site.x, y: site.y, r: 4, inv: {}, task: undefined,
    }
    await press('Saved Worlds')
    const chooser = page.waitForEvent('filechooser')
    await press('Import world')
    await (await chooser).setFiles({
      name: 'merchant.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture)),
    })
    await press('Resume')
    await press('Pause')
    await activate(page.locator('.horizon button').first())
    await button('Secure Ember').waitFor()
    assert(await button('Secure Verdant').isDisabled())
    assert(await button('Secure Astral').isDisabled())
    const quotes = page.locator('.work-card').filter({ has: page.locator('h4').filter({ hasText: /Bridge repairs|Beacon repair/ }) })
    const before = await quotes.allInnerTexts()
    assert.equal(before.length, 2)
    for (let i = 0; i < 10; i++) {
      await press('Send · 180s')
      await press('Recall')
      await button('Send · 180s').waitFor()
      assert.deepEqual(await quotes.allInnerTexts(), before)
    }
    await press('Secure Ember')
    await page.getByText('Delivery underway', { exact: true }).waitFor()
    await press('Play')
    await page.getByText('Supplying', { exact: true }).waitFor()
    assert(await page.locator('.work-card').evaluateAll((cards) =>
      cards.every((card) => card.scrollWidth <= card.clientWidth + 2)))
    // On this board, exporting copper earns 20s before the 40% Vow cut.
    // Push a normal order through the paused preview and spend the one favor.
    await press('Pause')
    const cold = page.locator('.work-card').filter({ has: page.getByRole('heading', { name: 'Cold metal' }) })
    assert.match(await cold.innerText(), /varied exports \+20s/)
    assert.match(await cold.innerText(), /Missing/)
    await button('Vow · 102s').waitFor()
    await press('Send · 170s')
    await press('Use favor · +20s')
    await page.getByText(/Cold metal .*favor \+20s/).first().waitFor()
    assert.equal(await button('Use favor · +20s').count(), 0)
    await press('Recall')
    await press('Play')
    await button('Secure Verdant').waitFor()
    await press('Close')
    const saved = (await snapshot()).world
    const work = saved.factions.p.work
    assert.equal(work.offerIndex, 0)
    assert.equal(work.expires, tick + 3600)
    assert.equal(work.exchangeContracts, 3)
    assert.equal(work.favor, undefined)
    assert.equal(work.accepted[0].spent, true)
    assert.equal(work.history.filter(h => h.text.includes('Cold metal extended')).length, 1)
    assert.deepEqual(work.suppliers, { ember: true })
    assert.deepEqual(work.jobs, [])
    assert.equal(saved.entities.dot.mission, undefined)
    assert.deepEqual(saved.entities[site.id].inv, { Fe: 0, Cu: 0 })
    assert.deepEqual(errors, [])
    console.log(engine.name(), width, 'contract recall, supplier delivery, varied demand and favor passed')
  } catch (e) {
    console.error(errors, (await page.locator('body').innerText()).slice(-900))
    throw e
  } finally {
    await page.close()
  }
}
try {
  await run(1280, 800, false)
  await run(390, 844, true)
  await run(375, 740, true)
} finally {
  await browser.close()
}
