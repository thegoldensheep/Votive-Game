// Test Next from the build preview to the first prayer, including the
// no-time-passes comparison. Use STANDALONE for the offline build.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { loadGame } from './loadGame.mjs'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
async function play(width, height, phone) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: phone, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', (err) => errors.push(err))
  page.setDefaultTimeout(30000)
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const press = (name) => (phone ? button(name).tap() : button(name).click())
  const title = (name) => page.getByRole('heading', { name, exact: true }).first().waitFor()
  const fits = async () => {
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll('.body, .next-choice, .blueprint-detail, button')]
        .filter(
          (e) =>
            e.offsetWidth &&
            !e.closest('.build-scroll') &&
            (e.scrollWidth > e.clientWidth + 2 || e.getBoundingClientRect().right > innerWidth + 1),
        )
        .map((e) => e.innerText.slice(0, 60)),
    )
    assert.deepEqual(clipped, [])
  }
  try {
    await loadGame(page)
    await press('New Universe')
    await page.getByLabel('Seed', { exact: true }).fill('first-light')
    await press('Begin universe')
    await press('Pause')
    await press('Build')
    await press('Science Hall')
    await fits()
    await press('Birth first')
    const z = Math.max(0.94, Math.min(width / 455, height / 328, 3.3))
    const point = [width / 2 + (-75 - 38) * z, height / 2 + (35 + 12) * z]
    if (phone) {
      await page.touchscreen.tap(...point)
      await press('Confirm')
    } else await page.mouse.click(...point)
    await press('Main temple')
    await title('Next · One birth')
    await fits()
    await press('Fund Science Hall')
    await title('Next · Science Hall')
    await press('Cancel priority')
    await title('Next · Normal priorities')
    await press('One more birth')
    await press('Compare sixth birth and copper')
    await page
      .getByText(/Estimated time from/)
      .first()
      .waitFor({ timeout: 90000 })
    assert.match(await page.locator('.next-choice').innerText(), /First copper \d+s/)
    await fits()
    await press('Close')
    await press('Play')
    await press('Time')
    await press('4×')
    await title('Pray or keep mining?')
    await fits()
    if (phone) {
      await press('Keep mining')
      // Freeze the last duty shown in the confirmation while we review
      // it. At 4× speed a worker can switch jobs between two taps.
      await press('Pause')
      await press('Main temple')
      await press('Review prayer assignment')
      await press('Confirm permanent change')
      assert.match(await button('Time').innerText(), /\+1/)
      await press('Play')
    } else {
      await press('Auto-assign faith worker')
      await press('Main temple')
    }
    await page
      .getByText(/Level I · \+1 mana/)
      .first()
      .waitFor()
    await fits()
    assert.deepEqual(errors, [])
    console.log('Passed Next', width, height)
  } catch (e) {
    console.error(errors, await page.locator('body').innerText())
    await page.screenshot({ path: '/tmp/votive-next-' + width + '.png' })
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
