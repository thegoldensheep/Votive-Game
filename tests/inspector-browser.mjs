// Two halls share a queue but must never share a local staffing control.
// The only injected state is a normal save. Exercise the real UI thereafter.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.votive-inspector-test',
  server: { host: '127.0.0.1', port: 5207, ws: false, hmr: false },
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  for (const [width, height] of [[1366, 768], [390, 844], [320, 568], [844, 390]]) {
    const mobile = width < 1000
    const page = await browser.newPage({ viewport: {width, height}, hasTouch: mobile, isMobile: mobile })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.setDefaultTimeout(12000)
    const button = name => page.getByRole('button', {name, exact: true})
    const hit = async target => {
      const b = typeof target === 'string' ? button(target) : target
      if (mobile) await b.tap()
      else await b.click()
    }
    const sheet = page.locator('#sheet')
    const fits = async () => {
      const box = await sheet.boundingBox()
      assert.ok(box.y > 0 && box.y + box.height <= height + 1 && box.width > width * 0.8)
      assert.ok(await sheet.locator('.body').evaluate(e => e.scrollWidth <= e.clientWidth + 1))
      return box.height
    }
    await page.goto(server.resolvedUrls.local[0])
    await button('New Universe').waitFor()
    const { west, reed } = await page.evaluate(async () => {
      const { newSlot, saveWorld, releaseWorld } = await import('/src/archive.ts')
      const { createWorld } = await import('/src/sim.ts')
      const { spawn } = await import('/src/model.ts')
      const { jobs } = await import('/src/economy.ts')
      const w = createWorld({ seed: 'ladder', aggression: 0 })
      const f = w.factions.p
      f.age = 2
      f.knowledge = 5
      f.learnQueue = ['i1', 'l1']
      const city = w.entities[f.temple]
      jobs(city).Mine = 0
      const owner = f.id, home = city.id
      const building = (type, name, x, y) => spawn(w, { owner, home, type, name, x, y, kind: 'building', r: 12 })
      const worker = (name, x) => spawn(w, { owner, home, name, x, y: 24, kind: 'dot', maxHp: 12 })
      const stock = n => [{ n, g: 'O', owner, origin: home }]
      city.inv = stock(3)
      building('depot', 'Wharf', 0, 70).inv = stock(4)
      const hub = building('hub', 'Remote settlement', 1100, 90)
      hub.home = hub.id
      hub.inv = stock(42)
      building('solar', 'Sol', 0, -68)
      building('hall', 'East hall', 85, 14)
      const west = building('hall', 'West hall', -72, -28)
      worker('Ora', -62)
      const reed = worker('Reed', 61)
      await saveWorld(newSlot(), w, { camera: {x: 0, y: 0, z: 1.35}, hints: false }, true)
      releaseWorld()
      return { west, reed }
    })
    await page.reload()
    await hit('Continue')
    await hit('Resume')
    assert.equal(await button('Local stores').locator('.stat').first().innerText(), '7')
    if (!mobile) {
      // Keyboard preview and activation share the same path as mouse selection.
      await page.locator('#space').focus()
      await page.keyboard.press('Tab')
      await page.locator('#map-preview').waitFor()
      assert.equal(await sheet.count(), 0)
      await page.keyboard.press('Enter')
      await sheet.waitFor()
      await page.keyboard.press('Escape')
      await sheet.waitFor({ state: 'detached' })
      await page.keyboard.press('h')
    }
    const x = width / 2 + west.x * 1.35, y = height / 2 + west.y * 1.35
    if (mobile) await page.touchscreen.tap(x, y)
    else await page.mouse.click(x, y)
    await sheet.filter({ hasText: 'West hall' }).waitFor()
    const compact = await fits()
    assert.ok(compact < height * 0.6)
    assert.match(await sheet.innerText(), /Efficient holds/)
    assert.match(await sheet.innerText(), /Dock signals/)
    await hit('Expand')
    assert.ok(await fits() > compact)
    await hit('Collapse')
    assert.ok(Math.abs(await fits() - compact) <= 1)
    await hit('Assign best')
    await button('Release to Auto').waitFor()
    await sheet.filter({ hasText: 'Ora' }).waitFor()
    await hit('Release to Auto')
    await hit('Choose worker')
    const picker = sheet.getByLabel('Choose local worker')
    await picker.selectOption(reed.id)
    await hit('Assign Reed')
    await button('Release to Auto').waitFor()
    await sheet.filter({ hasText: /Studying/ }).waitFor()
    if (process.env.VOTIVE_SHOTS) await page.screenshot({ path: '/tmp/research-hall-' + width + '.png' })
    await hit('Browse research')
    assert.ok(await fits() > compact)
    await hit('Shared quarters')
    await hit(sheet.locator('[data-a=learn][data-p*="s1"]'))
    await hit('Back')
    await sheet.filter({ hasText: 'West hall' }).waitFor()
    assert.ok(Math.abs(await fits() - compact) <= 1)
    await hit('Move Dock signals earlier')
    await hit('Remove Efficient holds')
    await button('Remove Efficient holds').waitFor({ state: 'detached' })
    assert.match(await sheet.innerText(), /Shared quarters/)
    await hit('Close')
    await hit('Menu')
    await hit('Saved Worlds')
    const [download] = await Promise.all([page.waitForEvent('download'), hit('Export current')])
    const { world } = JSON.parse(readFileSync(await download.path(), 'utf8'))
    assert.deepEqual(world.factions.p.learnQueue, ['l1', 's1'])
    assert.equal(world.entities[reed.id].civicHost, west.id)
    assert.equal(world.entities[reed.id].role, 'study')
    assert.ok(world.factions.p.knowledge > 5)
    assert.equal(Object.values(world.entities).filter(e => e.owner === 'p' && e.role === 'study').length, 1)
    assert.deepEqual(errors, [])
    console.log('Research hall, local assignment, shared queue, management and Back passed', width, height)
    await page.close()
  }
} finally {
  await browser?.close()
  await server.close()
}
