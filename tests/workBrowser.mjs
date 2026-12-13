// Exercise real saved positions, without injecting campaign state into the running game.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'
import { loadGame } from './loadGame.mjs'

const engine = process.env.WEBKIT ? webkit : chromium
const browser = await engine.launch({ executablePath: process.env.WEBKIT ? undefined : process.env.CHROMIUM })
async function run(name, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 600, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e))
  page.on('dialog', (d) => d.accept())
  page.setDefaultTimeout(15000)
  const press = (text) => page.getByRole('button', { name: text, exact: true }).first().click()
  const capture = (tag) =>
    process.env.CAPTURES && page.screenshot({ path: process.env.CAPTURES + '/' + tag + width + '.png' })
  try {
    await loadGame(page)
    await press('Saved Worlds')
    if (name === 'Victory') {
      const picker = page.waitForEvent('filechooser')
      await press('Import world')
      await (await picker).setFiles(process.env.VICTORY)
      await press('Resume')
      await page.getByText('The stars align', { exact: true }).first().waitFor()
      await capture('won')
      await press('Continue building')
      await press('Pause')
      await capture('wonder')
    } else {
      await page.locator('#scenarios summary').click()
      await press(name)
      await press('Resume')
      await page.locator('.horizon button').first().click()
      await page.locator('.work-hero').waitFor()
      await capture(name)
      if (name === 'Convergence') {
        await press('The Great Passage')
        await page.getByText('The eight returning stars', { exact: false }).first().waitFor()
        assert.equal(await page.getByRole('button', { name: 'The Eternal Forge' }).count(), 0)
        await press('Pause')
        const controls = page.locator('select[data-a="pressOperator"]')
        assert.equal(await controls.count(), 9)
        assert.equal(await page.locator(".grand-cast select").count(), 3)
        assert.equal(await page.getByRole("button", {name: "Pay for Grand Cast"}).count(), 1)
        const first = controls.first()
        const candidate = await first.locator('option').nth(1).getAttribute('value')
        await first.selectOption(candidate)
        assert.equal(await first.inputValue(), candidate)
        await first.selectOption('')
        await press('Play')
        await press('Save checkpoint')
        await press('Network')
        const chapter = JSON.parse(await readFile(new URL('../scenarios/Votive-Convergence.json', import.meta.url), 'utf8'))
        const count = chapter.world.factions.p.network.routes.length
        assert.ok(count >= 20)
        await page.getByText('Supply lines · ' + count + ' active', {exact:true}).waitFor()
        await capture('lines')
        await press('Branches')
        await page.locator('[data-panel="branches"] .work-grid').first().waitFor()
        await press('Chronicle')
        await page.getByText('Civilization record').first().waitFor()
      }
      if (name === 'Districts') await page.getByText('Synchronization test', { exact: false }).first().waitFor()
      if (name === 'Ascension') await page.getByText('CHAPTER I · First Light', { exact: true }).first().waitFor()
      assert(
        await page.evaluate(() =>
          Array.from(document.querySelectorAll('.sheet-content,.work-hero')).every(
            (e) => e.scrollWidth <= e.clientWidth + 2,
          ),
        ),
      )
    }
    assert.deepEqual(errors, [])
    console.log(name, width, 'passed')
  } catch (e) {
    console.error(errors, (await page.locator('body').innerText()).slice(0, 760))
    await capture('failure')
    throw e
  } finally {
    await page.close()
  }
}
try {
  await run('Convergence', 1440, 900)
  await run('Convergence', 390, 844)
  await run('Districts', 390, 844)
  await run('Ascension', 1280, 800)
  if (process.env.VICTORY) await run('Victory', 1440, 960)
} finally {
  await browser.close()
}
