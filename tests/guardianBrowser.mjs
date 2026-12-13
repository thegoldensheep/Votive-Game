// Import a real export with a four-recruit station. Exercise the two different
// guardian screens, the outpost settings and the timed response in real time.
import assert from 'node:assert/strict'
import { loadGame } from './loadGame.mjs'
import { readFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'

const engine = process.env.WEBKIT ? webkit : chromium
const browser = await engine.launch({ executablePath: process.env.WEBKIT ? undefined : process.env.CHROMIUM })

function prepare({ entities, factions: { p: f } }) {
  f.autoSpawn = false
  f.age = 2
  f.gift = 'scholar'
  f.work.blueprint = 'exchange'
  Object.assign(f.levels, { military: 1, station: 1, outpost: 1 })
  const god = entities[f.god]
  god.task = { kind: 'hold', manual: true }
  const site = entities[f.work.sites.crucible.id]
  site.seen = true
  Object.assign(entities[f.work.sites.reliquary.id], { x: 1300, y: 50, seen: true })
  entities.station = {
    ...entities[f.temple], id: 'station', type: 'station', name: 'Military station',
    x: 80, y: -90, r: 18, inv: {}, improvements: { outpost: 1 },
  }
  for (const seat of [0, 1, 2, 3, 8]) {
    const id = 'recruit' + seat
    entities[id] = {
      ...god, kind: 'dot', id, name: 'Recruit ' + seat, role: 'auto', dotType: seat === 8 ? 'faith' : 'military',
      post: 'station', seat, seated: true, task: undefined, status: 'On duty', inv: {},
      x: seat === 8 ? 80 : site.x, y: seat === 8 ? -90 : site.y, r: 4,
    }
  }
}

async function run(width, height) {
  const touch = width < 600
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', e => errors.push(e))
  page.setDefaultTimeout(20000)
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: typeof name === 'string' }).first()
  const press = (name, scope) => touch ? button(name, scope).tap() : button(name, scope).click()
  const check = async tag => {
    const clipped = await page.locator('#sheet .body, #sheet button, .wing-status, .work-card').evaluateAll(
      nodes => nodes.filter(e => e.offsetWidth && e.scrollWidth > e.clientWidth + 2).map(e => e.innerText.slice(0, 70)))
    assert.deepEqual(clipped, [])
    if (process.env.CAPTURES) await page.screenshot({ path: process.env.CAPTURES + '/' + tag + width + '.png' })
  }
  try {
    await loadGame(page)
    await press('New Universe')
    await press('Begin universe')
    await press('Pause')
    await press('Menu')
    const download = page.waitForEvent('download')
    await press('Export')
    const fixture = JSON.parse(await readFile(await (await download).path(), 'utf8'))
    await press('Exit to title')
    prepare(fixture.world)
    await press('Saved Worlds')
    const picker = page.waitForEvent('filechooser')
    await press('Import world')
    await (await picker).setFiles({
      name: 'guardian.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture)),
    })
    await press('Resume')
    await press('Menu')
    await press('Buildings')
    await press('Military station')
    const pouch = page.getByRole('group', { name: 'Purple pouch' })
    await press('Preload', pouch)
    assert.equal(await button('Preload', pouch).getAttribute('aria-pressed'), 'true')
    await press('Return', pouch)
    await check('pouch')
    await press('Close')
    await page.locator('.horizon button').first().click()
    await press('Challenge guardian')
    if (await button('Confirm challenge').isDisabled()) await press('Select unit')
    await press(/Spread/)
    await page.getByText(/Likely retreat/).waitFor()
    await page.getByText(/guardian HP left/).scrollIntoViewIfNeeded()
    await check('forecast')
    await press('Close')
    await page.locator('.horizon button').first().click()
    await page.getByText('Brace or train to survive').waitFor()
    await press('Secure · 4 soldiers')
    await press('Brace · 75% less damage')
    const active = page.locator('#running-crucible')
    await active.getByText(/Squad HP 95 \/ 95 \/ 95 \/ 95/).waitFor()
    await check('braced')
    await press('Recall', active)
    await active.waitFor({ state: 'detached' })
    assert.deepEqual(errors, [])
    console.log(engine.name(), width, 'pouch controls, expedition forecast and guardian pulse passed')
  } catch (error) {
    console.error(errors, (await page.locator('body').innerText()).slice(0, 1500))
    throw error
  } finally {
    await page.close()
  }
}

try {
  await run(1440, 900)
  await run(390, 844)
} finally {
  await browser.close()
}
