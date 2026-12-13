// Run against Vite or static output. Edit an exported fixture, then exercise
// the same import, pause, map placement and persistence paths as a player.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'

const engine = process.env.WEBKIT ? webkit : chromium
const browser = await engine.launch({ executablePath: process.env.WEBKIT ? undefined : process.env.CHROMIUM })

async function check(width, height, touch) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' })
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', e => errors.push(e))
  const click = loc => touch ? loc.tap() : loc.click()
  const press = name => click(page.getByRole('button', { name, exact: true }).first())
  const snapshot = async () => {
    await press('Menu')
    const download = page.waitForEvent('download')
    await press('Export')
    return JSON.parse(await readFile(await (await download).path(), 'utf8'))
  }
  try {
    await page.goto(process.env.URL || 'http://localhost:5173')
    await press('New Universe')
    await page.getByLabel('Seed', { exact: true }).fill('first-light')
    await press('Begin universe')
    await press('Pause')
    const fixture = await snapshot()
    await press('Exit to title')
    const { entities, factions: { p: f } } = fixture.world
    f.age = 2
    f.gift = 'gates'
    f.levels.storage = 1
    f.autoSpawn = false
    f.work.blueprint = 'exchange'
    const ruin = Object.values(entities).find(e => e.type === 'ruin' && !e.seen)
    Object.assign(ruin, { seen: true, defeated: true, beacon: true, hp: 0 })
    fixture.view.camera = { x: 0, y: 0, z: 1 }
    await press('Saved Worlds')
    const chooser = page.waitForEvent('filechooser')
    await press('Import world')
    await (await chooser).setFiles({
      name: 'frontier.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture)),
    })
    await press('Resume')
    await press('Pause')
    await click(page.locator('.horizon button').first())
    const district = page.locator('.work-card.district').filter({ hasText: 'Reliquary' })
    await click(district.locator('summary').first())
    await click(district.getByRole('button', { name: 'Choose site' }).first())
    await district.getByRole('button', { name: 'Claim beacon' }).waitFor()
    assert.match(await district.locator('summary').first().innerText(), /secured/)
    assert.equal(await district.evaluate(el => el.scrollWidth <= el.clientWidth + 2), true)
    await press('Close')
    await press('Focus')
    await press('Known ruins')
    await press('Frontier base')
    const fit = touch ? 'depot' : 'waystation'
    await press(touch ? 'Place Exchange Depot' : 'Place Waystation')
    assert.match(await page.locator('.aim strong').innerText(), /Frontier/)
    const x = width / 2 - Math.sign(ruin.x) * 68
    if (touch) {
      await page.touchscreen.tap(x, height / 2)
      await press('Confirm')
    } else await page.mouse.click(x, height / 2)
    await press('Time')
    await page.getByText('Build · Frontier', { exact: false }).first().waitFor()
    await press('Play')
    const saved = (await snapshot()).world
    assert.equal(saved.factions.p.work.sites.reliquary.id, ruin.id)
    const claims = Object.values(saved.entities).filter(e => e.frontier)
    assert.equal(claims.length, 1)
    assert.deepEqual(claims[0].frontier, { beacon: ruin.id, fit })
    assert.deepEqual(errors, [])
    console.log(engine.name(), width, 'district choice and frontier placement passed')
  } catch (error) {
    console.error(errors, await page.locator('#app').innerText(), await page.locator('#notice').innerText())
    throw error
  } finally {
    await page.close()
  }
}

try {
  await check(1280, 800, false)
  await check(390, 844, true)
} finally {
  await browser.close()
}
