import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
  args: ['--no-sandbox'],
})
const base = process.env.URL || 'http://localhost:5173'
const sizes = [
  [1366, 768],
  [390, 844],
  [320, 568],
  [844, 390],
  [768, 1024],
  [1920, 1080],
]
const errors = []
try {
  for (const [width, height] of sizes) {
    if (process.env.WIDTH && !process.env.WIDTH.split(',').includes(String(width))) continue
    const touch = width <= 844
    const p = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch })
    p.on('pageerror', (e) => {
      if (errors.length < 4) errors.push(e.message)
    })
    p.setDefaultTimeout(30000)
    const at = (x, y) => (touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y))
    async function hit(selector) {
      const b = p.locator(selector).first()
      await (touch ? b.tap() : b.click())
    }
    const action = (a) => hit('[data-a="' + a + '"]')
    const btn = async (name) => {
      const b = p.getByRole('button', { name, exact: true }).first()
      await (touch ? b.tap() : b.click())
    }
    const snap = async (key) => {
      await p.waitForTimeout(180)
      await p.screenshot({ path: '/tmp/votive-' + width + '-' + key + '.png' })
    }
    await p.goto(base)
    await p.locator('h1').waitFor()
    await snap('title')
    await btn('New Universe')
    await p.locator('input[aria-label="Seed"]').fill('candle')
    await snap('settings')
    await action('begin')
    await p.locator('header').waitFor()
    await snap('game')
    const overlap = await p.evaluate(() =>
      [...document.querySelectorAll('button')]
        .filter((b) => {
          const r = b.getBoundingClientRect()
          return r.width && (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight)
        })
        .map((b) => b.innerText),
    )
    console.log(width, 'out of viewport', overlap)
    if (!process.env.QUICK || width === 1366 || width === 390) {
      const z = Math.max(0.94, Math.min(3.3, width / 455, height / 328))
      await at(width / 2 + 64 * z, height / 2 - 26 * z)
      await hit('#sheet [data-a=mine]')
      await hit('button[data-p*="time"]')
      await btn('4×')
      await p.locator('button[data-a="birth"]:enabled').first().waitFor()
      await action('birth')
      await p.locator('button[title^="Follow Dot" i]').waitFor({ state: 'attached' })
      await p
        .locator('button[aria-label="Local stores"] .stat')
        .first()
        .filter({ hasText: /[1-9]/ })
        .waitFor()
      await snap('receipt')
      await btn('Build')
      await snap('build')
      await hit('[aria-label="Place Depot"]')
      await at(width / 2 - 65 * z, height / 2 - 50 * z)
      if (touch) await action('commit')
      await p.locator('header').waitFor()
      await action('pause')
      await btn('Civilization')
      await btn('Labor')
      await snap('labor')
      await action('close')
      await hit('button[title="Menu"]')
      await action('save')
      await p.getByText(/Saved ·/).waitFor()
      await btn('Saved Worlds')
      const dl = p.waitForEvent('download')
      await action('export')
      const data = JSON.parse(await fs.readFile(await (await dl).path(), 'utf8')).world
      const f = data.factions.p,
        first = f.firstDot
      assert(first && f.proof.ore)
      assert(Object.values(data.entities).some((b) => b.type === 'depot' && b.owner === 'p'))
      await p.reload()
      await btn('Continue')
      await snap('resume')
      await action('resume')
      await hit('button[title^="Follow Dot" i]')
      await snap('follow')
      await action('unfollow')
      await hit('button[title="Menu"]')
      await btn('Saved Worlds')
      const again = p.waitForEvent('download')
      await action('export')
      const restored = JSON.parse(await fs.readFile(await (await again).path(), 'utf8')).world
      assert.equal(restored.factions.p.firstDot, first)
      assert.equal(restored.entities[first].firstDelivery, f.temple)
      console.log('saved', first, data.tick, f.proof.ore[0].label)
    }
    await p.close()
    assert.equal(errors.length, 0, errors.join('; '))
  }
} finally {
  console.log(errors)
  await browser.close()
}
