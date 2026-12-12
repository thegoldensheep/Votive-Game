// Run against npm run dev, with WEBKIT=1 for Safari's browser engine.
// Only the initial save is prepared. All orders go through the visible UI.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium, webkit } from 'playwright'

const browser = process.env.WEBKIT
  ? await webkit.launch()
  : await chromium.launch({
      executablePath: process.env.CHROMIUM || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    })

try {
  for (const [width, height] of [[390, 844], [1366, 768]]) {
    const touch = width < 1000
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(30000)
    const button = (name) => page.getByRole('button', { name, exact: true }).first()
    const hit = (b) => touch ? b.tap() : b.click()
    const camera = { x: 20, y: 0, z: 1.35 }
    const at = ({ x, y }, button = 'left') => {
      const left = width / 2 + camera.z * (x - camera.x)
      const top = height / 2 + camera.z * (y - camera.y)
      return touch ? page.touchscreen.tap(left, top) : page.mouse.click(left, top, { button })
    }
    await page.goto(process.env.URL || 'http://localhost:5173')
    await button('New Universe').waitFor()
    const { rowan, ore } = await page.evaluate(async (camera) => {
      const { saveWorld, releaseWorld, newSlot } = await import(location.origin + '/src/archive.ts')
      const { createWorld } = await import(location.origin + '/src/sim.ts')
      const { spawn, live } = await import(location.origin + '/src/model.ts')
      const w = createWorld({ seed: 'candle', aggression: 0 })
      const f = w.factions.p
      w.entities[f.temple].reserve = 1
      const rowan = spawn(w, {
        owner: f.id, home: f.temple, kind: 'dot', name: 'Rowan', x: -52, y: 24, maxHp: 12,
      })
      f.firstDot = rowan.id
      const ore = live(w).find((e) => e.type === 'O' && e.surveyed?.p && e.x > 0 && e.x < 125)
      await saveWorld(newSlot(), w, { camera, hints: false }, true)
      releaseWorld()
      return { rowan, ore }
    }, camera)
    await page.reload()
    await hit(button('Continue'))
    await hit(button('Resume'))
    await hit(page.locator('header button[data-p*="time"]'))
    await hit(button('4×'))
    if (!touch) {
      await page.mouse.move(width / 2 + camera.z * (rowan.x - camera.x), height / 2 + camera.z * rowan.y)
      await page.locator('#map-preview').filter({ hasText: 'Rowan' }).waitFor()
      // A preview cannot change the commanded unit.
      await page.locator('.unit.pilot').waitFor()
      assert.equal(await page.locator('#sheet').count(), 0)
    }
    await at(rowan)
    await page.locator('#sheet').filter({ hasText: 'Rowan' }).waitFor()
    assert.equal(await page.locator('#map-preview').count(), 0)
    const selected = page.locator('.unit.worker .subject').filter({ hasText: 'Rowan' })
    // An empty tap should move the controlled dot even with its own inspector open.
    const x = width / 2 - 80, y = height * 0.19
    if (touch) await page.touchscreen.tap(x, y)
    else await page.mouse.click(x, y)
    await selected.filter({ hasText: 'Holding position' }).waitFor()
    await hit(selected)
    await hit(page.locator('aside [data-a=close]'))
    await selected.waitFor()
    // Restore a known map center after any pan to reveal the inspected worker.
    await page.keyboard.press('h')
    camera.x = 0
    await at(ore)
    const mine = button('Mine with Rowan')
    await mine.waitFor()
    if (!touch) {
      // An empty click in a different inspector dismisses it without moving.
      await page.mouse.click(x, y)
      await selected.filter({ hasText: 'Holding position' }).waitFor()
      await at(ore, 'right')
    } else {
      await hit(mine)
    }
    await page.locator('#sheet').waitFor({ state: 'detached' })
    await selected.filter({ hasText: 'Mining' }).waitFor()
    await hit(button('Find god'))
    await page.locator('.unit.pilot').waitFor()
    // The same dot must keep making trips while the god is selected.
    await page.waitForFunction(() =>
      Number.parseInt(document.querySelector('[aria-label="Local stores"] .stat')?.innerText) >= 8,
    )
    await hit(button('Follow Rowan'))
    await selected.waitFor()
    await hit(button('Auto'))
    await button('Auto').waitFor({ state: 'detached' })
    await selected.waitFor()
    await hit(button('Assign'))
    await page.locator('.workforce-row').first().waitFor()
    assert.deepEqual(errors, [])
    console.log('Direct worker control passed', browser.browserType().name(), width, height)
    await page.close()
  }
} finally {
  await browser.close()
}
