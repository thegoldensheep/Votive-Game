// Exercise the live build panel on a world with an established wire mill.
import { chromium } from 'playwright'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'

const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.votive-buildings-test',
  server: { host: '127.0.0.1', port: 5197, ws: false, hmr: false },
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  for (const [width, height] of [[320, 568], [844, 390], [1366, 768]]) {
    const mobile = width < 1000
    const page = await browser.newPage({ viewport: {width, height}, hasTouch: mobile, isMobile: mobile })
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.setDefaultTimeout(15000)
    await page.goto(server.resolvedUrls.local[0])
    const button = name => page.getByRole('button', {name, exact: true}).first()
    const hit = async name => {
      const b = typeof name === 'string' ? button(name) : name
      if (mobile) await b.tap()
      else await b.click()
    }
    const fits = async () => assert.ok(await page.locator('#sheet .body')
      .evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    await button('New Universe').waitFor()
    await page.evaluate(async () => {
      const { createWorld } = await import('/src/sim.ts')
      const { saveWorld, newSlot, releaseWorld } = await import('/src/archive.ts')
      const { spawn } = await import('/src/model.ts')
      const w = createWorld({ seed: 'spark', aggression: 0 })
      w.factions.p.age = 3
      spawn(w, { kind: 'building', type: 'mill', x: -60, y: 0, owner: 'p',
        name: 'West mill', home: w.factions.p.temple })
      await saveWorld(newSlot(), w, {}, true)
      releaseWorld()
    })
    await page.reload()
    await hit('Continue')
    await hit('Resume')
    await hit('Build')
    await button('Place Circuit fabricator').waitFor()
    await fits()
    await hit('Next age')
    await page.getByText('Star forge', {exact: false}).first().waitFor()
    assert.equal(await button('Place Star forge').count(), 0)
    await hit('Materials')
    const material = page.getByLabel('Material', {exact: true})
    await material.selectOption('B')
    await button('Place Circuit fabricator').waitFor()
    await fits()
    await hit('1 copper wire')
    assert.equal(await material.inputValue(), 'W')
    await hit('Inspect West mill')
    await hit(page.locator('summary:text-is("Specialization")'))
    await fits()
    await hit('Rapid line')
    await button('Rapid line · Installing').waitFor()
    assert.equal(await button('Buffer bay').isDisabled(), true)
    await hit('Close')
    await hit('Menu')
    await hit('Return to title')
    await button('New Universe').waitFor()
    const names = await page.evaluate(async () => {
      const { createWorld } = await import('/src/sim.ts')
      const { saveWorld, newSlot, releaseWorld } = await import('/src/archive.ts')
      const { buildings } = await import('/src/data.ts')
      const { spawn } = await import('/src/model.ts')
      const w = createWorld({ seed: 'gallery', aggression: 0 })
      const f = w.factions.p
      f.age = 5
      const names = [w.entities[f.temple].name]
      for (const [type, def] of Object.entries(buildings)) {
        if (type === 'temple') continue
        const i = names.length
        const b = spawn(w, {
          kind: 'building', type, owner: f.id, home: f.temple, name: def.name,
          x: (i % 5 - 2) * 40, y: 55 + Math.floor(i / 5) * 40, r: def.r,
        })
        if (type === 'hub') b.home = b.id
        names.push(def.name)
      }
      await saveWorld(newSlot(), w, {}, true)
      releaseWorld()
      return names
    })
    await page.reload()
    await hit('Continue')
    await hit('Resume')
    await hit('Civilization')
    await hit('Buildings')
    const sheet = page.locator('#sheet')
    for (const name of names) {
      const search = sheet.getByRole('searchbox')
      await search.fill(name)
      await hit(sheet.getByRole('button', { name, exact: true }))
      await sheet.locator('.inspect-grid').first().waitFor()
      await fits()
      await hit('Back')
      assert.equal(await search.inputValue(), name)
    }
    console.log('Inspected all', names.length, 'building types', width, height)
    assert.deepEqual(errors, [])
    console.log('Build, tier preview, material links and refit passed', width, height)
    await page.close()
  }
} finally {
  await browser?.close()
  await server.close()
}
