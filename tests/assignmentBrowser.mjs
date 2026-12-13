// Run against either Vite or a built game, using the same browser flags as browser.mjs.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'

const engine = process.env.WEBKIT ? webkit : chromium
const browser = await engine.launch({ executablePath: process.env.WEBKIT ? undefined : process.env.CHROMIUM })
const base = process.env.URL || 'http://localhost:5173'
async function play(width, height, touch) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' })
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e))
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' }).first()
  const press = (name) => touch ? button(name).tap() : button(name).click()
  const at = (x, y) => touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y)
  const screenshot = async (step) => {
    if (process.env.CAPTURES)
      await page.screenshot({ path: process.env.CAPTURES + '/' + engine.name() + '-' + width + '-' + step + '.png' })
  }
  const snapshot = async () => {
    await press('Menu')
    const download = page.waitForEvent('download')
    await press('Export')
    return JSON.parse(await readFile(await (await download).path(), 'utf8'))
  }
  const middle = () => page.evaluate(() => {
    const header = document.querySelector('header')
    const sheet = document.getElementById('sheet')
    const top = header.offsetTop + header.offsetHeight
    return { x: innerWidth / 2, y: (top + sheet.offsetTop) / 2, size: Math.min(innerWidth, sheet.offsetTop - top) }
  })
  try {
    await page.goto(base)
    await press('New Universe')
    await page.getByLabel('Seed', { exact: true }).fill('first-light')
    await press('Begin universe')
    await press('Pause')
    // Use an actual exported world as the fixture for a small, fully surveyed route.
    const fixture = await snapshot()
    await press('Exit to title')
    const { entities, factions: { p: f } } = fixture.world
    f.autoSpawn = false
    const god = entities[f.god]
    god.task = { kind: 'hold', manual: true }
    const ore = Object.values(entities).find((e) => e.type === 'O')
    Object.assign(ore, { surveyed: true, x: 95, y: -20 })
    const plant = Object.values(entities).find((e) => e.type === 'ironPlant')
    Object.assign(plant, { built: true, status: 'Complete', inv: {} })
    entities.worker = { ...god, id: 'worker', kind: 'dot', role: 'auto', name: 'Dot 01', status: 'Idle',
      x: 45, y: -20, r: 4, task: { kind: 'hold' }, inv: {} }
    entities.warehouse = { ...plant, improvements: undefined, type: 'storehouse', id: 'warehouse', name: 'Storehouse 01', x: 105, y: 40 }
    await press('Saved Worlds')
    const chooser = page.waitForEvent('filechooser')
    await press('Import world')
    await (await chooser).setFiles({
      name: 'route.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture)),
    })
    await press('Resume')
    await press('Pause')
    await press('Population')
    await press('Dot 01')
    await page.getByRole('heading', { name: 'Personal Growth' }).waitFor()
    assert.equal(await page.locator('.growth-ap dd').count(), 4)
    await press('Assignment')
    await screenshot('place')
    const slider = page.locator('#assignment-radius')
    await slider.focus()
    await page.keyboard.press('ArrowRight')
    assert.equal(await page.locator('output').innerText(), '130 units')
    const place = await middle()
    await at(place.x + place.size * .072, place.y)
    await press('Next')
    assert(await button('Save').isDisabled())
    const actions = await middle()
    await at(actions.x + actions.size * .9 * 25 / 260, actions.y)
    await press(/Mine iron ore/i)
    await press(/Deliver iron ore to Iron Processor/)
    await screenshot('suggestions')
    await press(/Haul iron ingot from Iron Processor .* to Storehouse 01/)
    await page.getByText('Complete production route').waitFor({ state: 'attached' })
    await screenshot('route')
    await press('Back')
    assert.equal(await slider.inputValue(), '130')
    await press('Next')
    await press('Save')
    await press('Close')
    await press('Time')
    await page.locator('#sheet').getByText(/Assign Dot 01 · 3 actions/).waitFor()
    await press('Play')
    await press('Population')
    await press('Assigned Dot 01')
    await press('View area')
    await screenshot('view')
    await press('Edit')
    await press('Next')
    await press(/Remove Mine/)
    await page.keyboard.press('Escape')
    await press('Close')
    const saved = await snapshot()
    const assignment = saved.world.entities.worker.assignment
    assert.equal(assignment.radius, 130)
    assert(Math.abs(assignment.center.x - 70) < 1)
    assert.deepEqual(assignment.actions.map((a) => a.kind), ['mine', 'deliver', 'haul'])
    assert.equal(assignment.actions[2].target, 'warehouse')
    await press('Close')
    await press('Main temple')
    await press('Assign prayer · 1')
    await press('Choose Assigned Dot 01')
    await button('Convert & delete assignment').waitFor()
    await press('Keep assignment')
    await press('Close')
    await press('Population')
    await press('Assigned Dot 01')
    await press('Clear')
    await press('Confirm clear')
    await button('Assignment').waitFor()
    assert.deepEqual(errors, [])
    console.log(engine.name(), width, 'assignment workflow passed')
  } catch (e) {
    console.error(errors, await page.locator('#app').innerText(), await page.locator('#notice').innerText())
    await screenshot('failed')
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
