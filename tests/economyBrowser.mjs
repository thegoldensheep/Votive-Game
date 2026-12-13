// Use STANDALONE=dist/Votive.html for an offline run, or URL for a test server.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'
import { loadGame } from './loadGame.mjs'

const engine = process.env.WEBKIT ? webkit : chromium
const browser = await engine.launch({ executablePath: process.env.WEBKIT ? undefined : process.env.CHROMIUM })

async function play(width, height, touch) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e))
  page.setDefaultTimeout(15000)
  const button = (name, inView = page) => inView.getByRole('button', { name, exact: true }).first()
  const click = (node) => (touch ? node.tap() : node.click())
  const press = (name, inView) => click(button(name, inView))
  const download = async (node = button('Export')) => {
    const pending = page.waitForEvent('download')
    await click(node)
    return JSON.parse(await readFile(await (await pending).path(), 'utf8'))
  }
  const fits = async (selector) => {
    const clipped = await page
      .locator(selector)
      .evaluateAll((nodes) =>
        nodes
          .filter(
            (node) =>
              node.offsetWidth &&
              (node.scrollWidth > node.clientWidth + 2 || node.getBoundingClientRect().right > innerWidth + 1),
          )
          .map((node) => node.innerText.slice(0, 80)),
      )
    assert.deepEqual(clipped, [])
  }
  const trend = page.locator('#flow-Fe')
  const timeline = page.locator('#economy-timeline')
  const expand = async (details) => {
    if (!(await details.evaluate((el) => el.open))) await click(details.locator('summary'))
  }
  try {
    await loadGame(page)
    await press('New Universe')
    await page.getByLabel('Seed', { exact: true }).fill('ledger-site')
    await press('Begin universe')
    await press('Pause')
    await press('Menu')
    const fixture = await download()
    await press('Exit to title')

    // Give the new branch a stable baseline. All observations below come from
    // simulated ticks and UI commands, including the before/after history.
    const { world } = fixture
    delete world.economy
    const f = world.factions.p
    f.name = 'Ledger branch'
    f.autoSpawn = false
    world.entities[f.god].task = { kind: 'hold', manual: true }
    world.entities[f.temple].inv = { Fe: 12 }
    await press('Saved Worlds')
    const chooser = page.waitForEvent('filechooser')
    await press('Import world')
    await (
      await chooser
    ).setFiles({
      name: 'ledger.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(fixture)),
    })
    await press('Resume')
    await press('Resources')
    await expand(trend)
    await trend.getByRole('img', { name: /over (?:[3-9]|\d{2,}) seconds, from 12 to 12/ }).waitFor()
    await press('Pause')
    await press('Supply network')
    const form = page.locator('.net-setup')
    await form.getByLabel('From').selectOption(f.temple)
    await form.getByLabel('Material').selectOption('Fe')
    await form.getByLabel('Keep').fill('4')
    await press('Set keep')
    await form.getByLabel('Material').selectOption('Cu')
    await form.getByLabel('Minimum space').fill('40')
    await press('Set space')
    await press('Time')
    const cards = page.locator('#sheet section.card')
    await cards
      .nth(1)
      .getByText(/First conflict/)
      .waitFor()
    assert.match(await cards.first().innerText(), /Keep.*[\s\S]*Ready/)
    await press('Earlier', cards.nth(1))
    await cards
      .nth(1)
      .getByText(/First conflict/)
      .waitFor()
    assert.match(await cards.first().innerText(), /Reserve space/)
    assert.match(await cards.nth(1).innerText(), /Keep/)
    await fits('#sheet .card, #sheet .card button')
    await press('Remove', cards.first())
    assert.equal(await cards.count(), 1)
    assert.match(await cards.first().innerText(), /Ready/)
    await press('Resources')
    await expand(trend)
    assert.match(await trend.innerText(), /8 spendable[\s\S]*Stores 12 · Keep 4/)
    await press('Menu')
    const queued = await download()
    assert.equal(queued.world.entities[f.temple].keep, undefined)
    assert.equal(queued.view.plans.length, 1)
    assert.equal(queued.view.plans[0].type, 'networkKeep')
    await press('Close')
    await press('Play')
    await press('Resources')
    await expand(timeline)
    await click(timeline.getByRole('button', { name: /network Keep/ }))
    await expand(trend)
    await trend.getByText(/Before 12\.0/).waitFor()
    assert.match(await trend.innerText(), /After 8\.0/)
    assert.match(await trend.locator('svg').getAttribute('aria-label'), /from 12 to 8/)
    await fits('#economy-timeline, #flow-Fe, #flow-Fe svg')
    await press('Pause')
    await press('Menu')
    const saved = await download()
    assert.equal(saved.world.entities[f.temple].keep.Fe, 4)
    assert.equal(saved.world.entities[f.temple].minSpace, undefined)
    assert.equal(saved.world.economy.markers.filter((m) => m.label.includes('network Keep')).length, 1)
    assert.equal(saved.world.economy.samples.at(-1).free.Fe, 8)
    await press('Exit to title')
    await press('Saved Worlds')

    // The original and imported branch share one seed. Replaying a branch must
    // create a third slot and preserve the exact source revision.
    const compare = page.locator('[data-archive^="compare:"]:visible')
    assert.equal(await compare.count(), 2)
    const source = (await compare.first().getAttribute('data-archive')).slice('compare:'.length)
    await click(compare.first())
    await page
      .locator('#comparison')
      .getByText(/Choose Compare/)
      .waitFor()
    await click(compare.nth(1))
    const table = page.locator('#comparison table')
    await table.waitFor()
    assert.match(await table.locator('caption').innerText(), /ledger-site/)
    for (const metric of ['First copper', 'Victory', 'Grand Casts', 'Contracts', 'Ice spent casting']) {
      assert.equal(await table.getByRole('rowheader', { name: metric, exact: true }).count(), 1)
    }
    await fits('#comparison, #comparison table, #comparison td')
    await press('Clear comparison')
    await page.locator('#comparison').waitFor({ state: 'detached' })
    await click(page.locator('[data-archive="replay:' + source + '"]'))
    await press('Resume')
    await press('Pause')
    await press('Menu')
    const replay = (await download()).world
    assert.equal(replay.seed, world.seed)
    assert.equal(replay.factions.p.name, f.name)
    assert.equal(replay.factions.p.color, f.color)
    assert.equal(replay.factions.p.autoSpawn, true)
    assert.equal(replay.entities[f.temple].keep, undefined)
    assert.equal(replay.economy?.markers.length ?? 0, 0)
    await press('Exit to title')
    await press('Saved Worlds')
    assert.equal(await compare.count(), 3)
    const old = (await download(page.locator('[data-archive="export:' + source + '"]'))).world
    assert.equal(old.tick, saved.world.tick)
    assert.deepEqual(old.economy, saved.world.economy)
    assert.equal(old.entities[f.temple].keep.Fe, 4)
    assert.deepEqual(errors, [])
    console.log(engine.name(), width, 'economic history, pause conflicts, comparison and replay passed')
  } catch (error) {
    console.error(
      errors,
      (await page.locator('#app').innerText()).slice(0, 2200),
      await page.locator('#notice').innerText(),
    )
    throw error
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
