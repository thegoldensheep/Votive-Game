// Run with Vite or the built game on URL. Exercise each selection exactly once.
import assert from 'node:assert/strict'
import { chromium, devices, webkit } from 'playwright'

const base = process.env.URL || 'http://localhost:5173'

async function check(browser, profile) {
  const options = profile ? devices[profile] : { viewport: { width: 1280, height: 800 } }
  const page = await browser.newPage({ ...options, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', (err) => errors.push(err))
  page.setDefaultTimeout(25000)
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const press = (name) => options.hasTouch ? button(name).tap() : button(name).click()
  const selected = async (name) => {
    assert.equal(await page.locator('.blueprint[aria-pressed=true]').getAttribute('aria-label'), name)
    assert.equal(await page.locator('.blueprint-detail h4').textContent(), name)
  }
  const place = async (x, y) => {
    const { width, height } = page.viewportSize()
    const z = Math.max(.94, Math.min(width / 455, height / 328, 3.3))
    const pos = [width / 2 + (x - 38) * z, height / 2 + (y + 12) * z]
    if (options.hasTouch) {
      await page.touchscreen.tap(...pos)
      await press('Confirm')
    } else await page.mouse.click(...pos)
  }
  try {
    await page.goto(base)
    await press('New Universe')
    await page.getByLabel('Seed', { exact: true }).fill('first-light')
    await press('Begin universe')
    await press('Build')
    await selected('House')
    if (options.hasTouch) {
      if (browser.browserType() === chromium) {
        // This native tap produced a click over Storehouse but kept House selected.
        const session = await page.context().newCDPSession(page)
        const { x, y } = await button('Storehouse').boundingBox()
        const touch = (type, dx) => session.send('Input.dispatchTouchEvent', {
          type, touchPoints: dx === undefined ? [] : [{ x: x + 30 + dx, y: y + 25 }],
        })
        await touch('touchStart', 0)
        await touch('touchMove', 10)
        await touch('touchEnd')
        await selected('Storehouse')
        await press('House')
        await session.detach()
      }
      // WebKit may end a valid touch without synthesizing a compatibility click.
      await page.evaluate(() => {
        document.addEventListener('touchend', (e) => e.preventDefault(), { capture: true, passive: false, once: true })
      })
      await press('Storehouse')
      await selected('Storehouse')
      await press('House')
      // Drift within a tile and a visual viewport update during a tap should
      // still select it. Native scroll cancellation must leave selection alone.
      const gesture = (end) => button('Storehouse').evaluate((tile, end) => {
        const { x, y } = tile.getBoundingClientRect()
        const send = (type, dx) => tile.dispatchEvent(new PointerEvent(type, {
          pointerType: 'touch', pointerId: 12, clientX: x + 24 + dx, clientY: y + 20, bubbles: true,
        }))
        send('pointerdown', 0)
        send('pointermove', 10)
        visualViewport.dispatchEvent(new Event('scroll'))
        send(end, 10)
      }, end)
      await gesture('pointercancel')
      await selected('House')
      await gesture('pointerup')
      await selected('Storehouse')
    } else {
      await page.keyboard.press('ArrowRight')
      await selected('Iron Processor')
      await page.keyboard.press('ArrowDown')
      await selected('Copper Processor')
      await page.keyboard.press('ArrowUp')
      await page.keyboard.press('Enter')
      assert.equal(await page.locator('.aim strong').textContent(), 'Iron Processor')
      await press('Cancel')
      await press('Build')
    }
    for (const name of ['Science Hall', 'House', 'Iron Processor', 'Copper Processor']) {
      await press(name)
      await selected(name)
    }
    assert.equal(await button('Place Once').count(), 0)
    assert.match(await page.locator('.blueprint-issue').innerText(), /Copper extraction/)
    await press('Science Hall')
    await selected('Science Hall')
    assert.match(await page.locator('.blueprint-detail strong').innerText(), /12 iron ingots/)
    await press('Place Once')
    assert.equal(await page.locator('.aim strong').textContent(), 'Science Hall')
    await place(-68, 20)
    await press('Pause')
    await press('Build')
    await press('Storehouse')
    await selected('Storehouse')
    await press('Place Multiple')
    assert.equal(await page.locator('.aim strong').textContent(), 'Storehouse · Place Multiple')
    await place(-8, -70)
    await place(-68, -153)
    await press('Done')
    await press('Time')
    assert.equal(await page.locator('#sheet').getByText('Build · Storehouse').count(), 2)
    await press('Play')
    await press('Menu')
    await press('Buildings')
    await button('Science Hall').waitFor()
    await button('Storehouse 01').waitFor()
    await button('Storehouse 02').waitFor()
    assert.deepEqual(errors, [])
    console.log(browser.browserType().name(), profile || 'desktop', 'passed')
  } finally {
    await page.close()
  }
}

for (const [engine, profiles] of [[chromium, [undefined, 'Pixel 7']], [webkit, ['iPhone 13', 'iPad (gen 7)']]]) {
  const browser = await engine.launch({ executablePath: engine === chromium ? process.env.CHROMIUM : undefined })
  try {
    for (const profile of profiles) await check(browser, profile)
  } finally {
    await browser.close()
  }
}
