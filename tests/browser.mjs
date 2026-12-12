// Run against the built game or Vite. Use real UI controls and elapsed game time.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'

const engine = process.env.WEBKIT ? webkit : chromium
const browser = await engine.launch({ executablePath: process.env.WEBKIT ? undefined : process.env.CHROMIUM })
const base = process.env.URL || 'http://localhost:5173'

async function play(width, height, phone) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: phone,
    reducedMotion: 'reduce',
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e))
  page.setDefaultTimeout(12000)
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' }).first()
  const press = async (name) => (phone ? button(name).tap() : button(name).click())
  const clickMap = async (x, y) => {
    const z = Math.max(0.94, Math.min(width / 455, height / 328, 3.3))
    const at = [width / 2 + (x - 38) * z, height / 2 + (y + 12) * z]
    if (phone) await page.touchscreen.tap(...at)
    else await page.mouse.click(...at)
  }
  const fits = async () => {
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll('header,.orders,.body,button')]
        .filter(
          (e) =>
            e.offsetWidth &&
            (e.scrollWidth > e.clientWidth + 2 || e.getBoundingClientRect().right > innerWidth + 1),
        )
        .map((e) => e.innerText.slice(0, 44)),
    )
    assert.deepEqual(clipped, [])
  }
  try {
    await page.goto(base)
    await press('New Universe')
    await page.getByLabel('Seed', { exact: true }).fill('first-light')
    await press('Begin universe')
    await fits()
    await press('Time')
    await press('4×')
    await clickMap(98, -26)
    await press('Survey with God')
    await page.getByText('Survey complete', { exact: true }).first().waitFor()
    await clickMap(98, -26)
    await press('Mine with God')
    await press('Spawn dot')
    await press('Main temple')
    await press('Assign prayer · 1')
    await press('Choose Dot 01')
    await fits()
    await press('Confirm permanent change')
    await page.getByText(/Level I · \+1 mana/).waitFor()
    await press('Ponder upgrades')
    await press('Ponder')
    await press('Close')
    await press('God cargo')
    await page.getByRole('switch').click()
    await press('Close')
    await press('Build')
    await press('Place Science Hall')
    await clickMap(-68, 20)
    if (phone) await press('Confirm')
    await press('Menu')
    await press('Buildings')
    await button('Science Hall').waitFor()
    await press('Close')
    await press('Pause')
    await press('Menu')
    await press('Save now')
    await page.getByText(/Saved ·/).waitFor()
    await press('Exit to title')
    await press('Continue')
    await press('Resume')
    await press('Main temple')
    await page.getByText(/Prayer seats · 1\/4/).waitFor()
    await press('Ponder upgrades')
    await page
      .getByText(/Divine creation/)
      .first()
      .waitFor()
    await fits()
    await press('Close')
    await press('God cargo')
    assert.equal(await page.getByRole('switch').getAttribute('aria-checked'), 'true')
    await fits()
    assert.deepEqual(errors, [])
    console.log('Passed ' + width + '×' + height)
  } catch (e) {
    console.error(errors, await page.locator('body').innerText())
    await page.screenshot({ path: '/tmp/votive-failure-' + width + '.png' })
    throw e
  } finally {
    await page.close()
  }
}
try {
  await play(1280, 800, false)
  await play(390, 844, true)
} finally {
  await browser.close()
}
