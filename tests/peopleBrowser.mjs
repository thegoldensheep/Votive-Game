// Exercise the public archive, priority comparison and live staff policies.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'

const engine = process.env.WEBKIT ? webkit : chromium
const browser = await engine.launch({ executablePath: process.env.WEBKIT ? undefined : process.env.CHROMIUM })

function neighborhood({ entities, factions: { p: f } }) {
  f.autoSpawn = false
  f.levels.houses = 1
  const god = entities[f.god]
  god.task = { kind: 'hold', manual: true }
  for (const [index, id] of ['retreat', 'meadow', 'hill'].entries()) {
    entities[id] = {
      ...entities[f.temple],
      id,
      type: 'house',
      x: 70 + 50 * index,
      y: 50,
      r: 13,
      inv: {},
      name: index ? 'House ' + index : 'Meadow Retreat',
      fit: index ? undefined : 'retreat',
    }
  }
  entities.hall = {
    ...entities[f.temple],
    id: 'hall',
    type: 'hall',
    x: 60,
    y: -60,
    r: 20,
    inv: {},
    name: 'Science Hall',
  }
  for (let i = 0; i < 19; i++) {
    const home = entities[[f.temple, 'retreat', 'meadow', 'hill'][Math.floor(i / 6)]]
    const id = 'local' + i
    entities[id] = {
      ...god,
      kind: 'dot',
      id,
      role: 'auto',
      name: i === 18 ? 'Robin' : 'Worker ' + i,
      x: home.x,
      y: home.y,
      home: home.id,
      r: 4,
      inv: {},
      status: 'Waiting',
      task: { kind: 'hold', manual: true },
    }
  }
}

async function run(width, height, touch) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' })
  page.setDefaultTimeout(25000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e))
  const click = (l) => (touch ? l.tap() : l.click())
  const press = (name) => click(page.getByRole('button', { name, exact: true }).first())
  const save = async () => {
    await press('Menu')
    const download = page.waitForEvent('download')
    await press('Export')
    return JSON.parse(await readFile(await (await download).path(), 'utf8'))
  }
  const sheet = page.locator('#sheet')
  const fits = async () => {
    assert.deepEqual(
      await sheet
        .locator('button, .body')
        .evaluateAll((nodes) =>
          nodes.filter((el) => el.offsetWidth && el.scrollWidth > el.clientWidth + 2).map((el) => el.innerText),
        ),
      [],
    )
  }
  try {
    await page.goto(process.env.URL || 'http://localhost:5173')
    await press('New Universe')
    await press('Begin universe')
    await press('Pause')
    const original = await save()
    await press('Exit to title')
    neighborhood(original.world)
    await press('Saved Worlds')
    const chooser = page.waitForEvent('filechooser')
    await press('Import world')
    await (
      await chooser
    ).setFiles({
      name: 'neighborhood.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(original)),
    })
    await press('Resume')
    await press('Population')
    await click(sheet.getByRole('switch', { name: /Auto-spawn with covered beds only/ }))
    await click(sheet.locator('summary').filter({ hasText: 'Restore rest coverage' }))
    assert.match(await sheet.innerText(), /Robin/)
    await press('Meadow Retreat')
    await click(sheet.locator('summary').filter({ hasText: 'Compare 13 nearby residents' }))
    const robin = sheet
      .locator('details .card')
      .filter({ has: page.getByRole('button', { name: 'Robin' }) })
      .first()
    assert.match(await robin.innerText(), /gains 15s/)
    assert.match(await robin.innerText(), /loses 15s/)
    await fits()
    await click(robin.getByRole('button', { name: 'Reserve next slot' }))
    await sheet.getByText('Reserved for Robin').waitFor()
    await press('Close')
    await press('Science')
    await click(sheet.getByRole('switch', { name: /Skip blocked projects/ }))
    await sheet.getByText('Skip blocked projects · On').waitFor()
    await fits()
    const { world } = await save()
    assert.equal(world.entities.retreat.restResident, 'local18')
    assert.equal(world.factions.p.coveredBirths, true)
    assert.equal(world.entities.hall.skipProject, true)
    assert.deepEqual(errors, [])
    console.log(engine.name(), width, 'rest priority, covered births and research policy passed')
  } catch (error) {
    console.error(errors, await sheet.innerText().catch(() => 'unavailable'))
    throw error
  } finally {
    await page.close()
  }
}
try {
  await run(1280, 800, false)
  await run(390, 844, true)
} finally {
  await browser.close()
}
