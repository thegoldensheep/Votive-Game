// Run node tests/war-browser.mjs. Set CHROMIUM_PATH to override the local browser.
// The only fixtures are local saves. Commands after Continue use the ordinary UI.
import { strict as assert } from 'node:assert'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'
const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.votive-war-test',
  server: { ws: false, hmr: false, host: '127.0.0.1', port: 5196 },
})
await server.listen()
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
})
const errors = []
let p
async function prepare(width, height, fallen) {
  const touch = width < 1000
  const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch })
  p = await context.newPage()
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(15000)
  await p.goto(server.resolvedUrls.local[0])
  await p.waitForSelector('[data-a="panel"]')
  await p.evaluate(async (fallen) => {
    const { createWorld } = await import('/src/sim.ts')
    const { spawn } = await import('/src/model.ts')
    const { fall } = await import('/src/ritual.ts')
    const { recruit, train } = await import('/src/companies.ts')
    const { newSlot, saveWorld, releaseWorld } = await import('/src/archive.ts')
    const w = createWorld({ seed: 'touch-command' })
    const f = w.factions.p,
      home = f.temple
    f.age = 2
    const dots = Array.from({ length: 10 }, (_, i) =>
      spawn(w, {
        name: 'Dot ' + (i + 1),
        x: 10 + i * 2,
        y: 4,
        kind: 'dot',
        owner: 'p',
        home,
        maxHp: 12,
        history: ['First alloy at the foundry'],
      }),
    )
    const b = spawn(w, {
      name: 'Training',
      type: 'training',
      x: 25,
      y: 4,
      kind: 'building',
      owner: 'p',
      home,
      r: 12,
      inv: [{ g: 'A', n: 10, owner: 'p', origin: home }],
    })
    spawn(w, { type: 'solar', x: -40, y: 42, kind: 'building', owner: 'p', home, r: 12 })
    spawn(w, { type: 'habitat', x: -75, y: 12, kind: 'building', owner: 'p', home, r: 12 })
    if (fallen) fall(w, f)
    else {
      if (recruit(w, f, b.id, [dots[9].id], 4)) throw new Error('Recruitment failed')
      for (let i = 0; i < 240; i++) {
        w.tick++
        train(w, Object.values(w.entities))
      }
    }
    await saveWorld(newSlot(), w, { selected: f.god }, true)
    releaseWorld()
  }, fallen)
  await p.reload()
  const click = async (loc) => (touch ? loc.tap() : loc.click())
  await click(p.locator('[data-a="continue"]'))
  return { click, context }
}
try {
  const cases = [
    [844, 390, true],
    [1366, 768, false],
    [1366, 768, true],
    [320, 568, true],
    [390, 844, true],
    [390, 844, false],
  ]
  for (const [width, height, fallen] of cases) {
    const { click, context } = await prepare(width, height, fallen)
    const button = (name) => p.getByRole('button', { name, exact: true }).first()
    if (fallen) {
      const choices = p.locator('[data-a="offer"]')
      await choices.first().waitFor()
      assert.equal(await choices.count(), 8)
      if (process.env.VOTIVE_SHOTS) await p.screenshot({ path: '/tmp/altar-' + width + '.png' })
      assert(
        await p.locator('.body').evaluate((e) => e.scrollWidth === e.clientWidth),
        'horizontal overflow at ' + width,
      )
      for (let i = 0; i < 4; i++) {
        await click(choices.nth(i))
        await p.waitForFunction((i) => document.querySelectorAll('[data-a="offer"]')[i]?.disabled, i)
        await p.waitForTimeout(195)
      }
      await p.getByText('A second dawn', { exact: true }).first().waitFor({ timeout: 25000 })
    } else {
      await click(button('Resume'))
      await click(button('Civilization'))
      await click(button('Companies'))
      await click(button('Line 1'))
      if (process.env.VOTIVE_SHOTS) await p.screenshot({ path: '/tmp/army-' + width + '.png' })
      await p.getByLabel('Objective', { exact: false }).selectOption('Secure')
      await click(button('Set target'))
      if (width < 1000) await p.touchscreen.tap(width * 0.65, height * 0.51)
      else await p.mouse.click(width * 0.65, height * 0.51)
      await click(button('Confirm'))
      await click(button('Civilization'))
      await click(button('Companies'))
      await p.getByText('Secure · Balanced').waitFor()
    }
    console.log(width, height, fallen ? 'ritual' : 'order', 'passed')
    await context.close()
  }
  assert.deepEqual(errors, [])
} catch (error) {
  if (p) {
    console.log(await p.locator('body').innerText())
    await p.screenshot({ path: '/tmp/war-error.png' })
  }
  console.log(errors.slice(0, 4))
  throw error
} finally {
  await browser.close()
  await server.close()
}
