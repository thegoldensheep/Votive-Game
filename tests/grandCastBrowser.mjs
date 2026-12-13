// Import an independently provisioned checkpoint through the public save UI.
// Transfer surcharge crystals from existing warehouses without adding resources.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { loadGame } from './loadGame.mjs'

const fixture = JSON.parse(await readFile(new URL('./fixtures/Votive-Convergence-r9.json', import.meta.url), 'utf8'))
const { entities, factions } = fixture.world
for (const [site, good] of Object.entries({ exchange: 'Lime', reliquary: 'Purple', crucible: 'Orange' })) {
  const stock = Object.values(entities).find((b) => b.type === 'storehouse' && b.inv[good])
  stock.inv[good]--
  entities[factions.p.work.sites[site].id].inv[good]++
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
try {
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 600, reducedMotion: 'reduce' })
    const errors = []
    page.on('pageerror', (e) => errors.push(e))
    page.on('dialog', (d) => d.accept())
    const press = (text) => page.getByRole('button', { name: text, exact: true }).first().click()
    try {
      await loadGame(page)
      await press('Saved Worlds')
      const picker = page.waitForEvent('filechooser')
      await press('Import world')
      await (
        await picker
      ).setFiles({ name: 'prepared.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture)) })
      await press('Resume')
      await press('Pause')
      await page.locator('.horizon button').first().click()
      await press('The Great Passage')
      const card = page.locator('.grand-cast')
      await card.waitFor()
      assert.equal(await card.locator('select').count(), 3)
      await card.getByRole('button', { name: 'Preview sockets' }).click()
      const chart = page.locator('.work-hero .orrery')
      for (const site of ['Exchange', 'Reliquary', 'Crucible'])
        assert.ok((await chart.getAttribute('aria-label')).includes(site + ' planned'))
      assert.ok(await card.evaluate((e) => e.scrollWidth <= e.clientWidth + 2))
      await press('Pay for Grand Cast')
      await page.getByRole('heading', { name: /^Grand Cast · 120s/ }).waitFor()
      await press('Play')
      await page.getByRole('heading', { name: /^Grand Cast · 11[0-9]s/ }).waitFor()
      await press('Pause')
      await press('Save checkpoint')
      assert.deepEqual(errors, [])
      console.log('Grand Cast', width, 'passed')
    } catch (error) {
      console.error(errors, (await page.locator('body').innerText()).slice(0, 2300))
      throw error
    } finally {
      await page.close()
    }
  }
} finally {
  await browser.close()
}
