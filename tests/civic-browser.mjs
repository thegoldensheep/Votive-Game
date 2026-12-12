// Chromium interaction checks on an ordinary save with an Age II staffing fixture.
// Run with node tests/civic-browser.mjs. No production-only hooks or network data.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'

const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.votive-civic-test',
  server: { host: '127.0.0.1', port: 5198, ws: false, hmr: false },
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [844, 390],
    [768, 1024],
    [1366, 768],
    [1920, 1080],
  ]) {
    const mobile = width < 1000
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile })
    page.setDefaultTimeout(20000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(server.resolvedUrls.local[0])
    const button = (name) => page.getByRole('button', { name, exact: true }).first()
    const hit = async (name) => {
      const b = typeof name === 'string' ? button(name) : name
      if (mobile) await b.tap()
      else await b.click()
    }
    await button('New Universe').waitFor()
    await page.evaluate(async () => {
      const { newSlot, saveWorld, releaseWorld } = await import('/src/archive.ts')
      const { createWorld } = await import('/src/sim.ts')
      const { spawn } = await import('/src/model.ts')
      const w = createWorld({ seed: 'beam', aggression: 0 })
      const f = w.factions.p
      f.age = 2
      f.knowledge = 20
      f.devotion = 20
      const dot = spawn(w, { kind: 'dot', home: f.temple, name: 'Reed', x: 42, y: 20, maxHp: 12, owner: 'p' })
      f.firstDot = dot.id
      w.entities[f.temple].reserve = 1
      await saveWorld(newSlot(), w, {}, true)
      releaseWorld()
    })
    await page.reload()
    await hit('Continue')
    await hit('Resume')
    await hit('Civilization')
    await hit('Research')
    const fits = async () =>
      assert.ok(await page.locator('#sheet .body').evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
    await fits()
    await hit('Assign a civilian')
    await hit('Reed · auto')
    await hit('Assign at First Light')
    await hit('Queue · ready')
    await hit(page.locator('#sheet').getByRole('button', { name: 'Focus', exact: true }))
    await hit('Release')
    await hit('Close')
    await hit('Civilization')
    await hit('Worship')
    await hit('Assign a civilian')
    await hit('Reed · auto')
    await hit('Assign at First Light')
    await hit('Learn · 20')
    await button('Cast').waitFor()
    await fits()
    await hit('Close')
    await hit('Civilization')
    await hit('Ages')
    await page.getByText('Choose one', { exact: true }).waitFor()
    await fits()
    await hit('Works')
    await fits()
    assert.deepEqual(errors, [])
    await page.close()
    console.log('Passed', width, height, mobile ? 'touch emulation' : 'mouse')
  }
} finally {
  await browser?.close()
  await server.close()
}
