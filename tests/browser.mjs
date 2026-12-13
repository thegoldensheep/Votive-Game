// Run against the built game or Vite. Use real UI controls and elapsed game time.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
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
  page.setDefaultTimeout(25000)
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
      [...document.querySelectorAll('header,.orders,.body,.build-scroll,button')]
        .filter(
          (e) =>
            e.offsetWidth &&
            // The matrix deliberately scrolls sideways. Check its viewport and each tile's contents.
            ((!e.matches('.build-scroll') && e.scrollWidth > e.clientWidth + 2) ||
              (!e.matches('.build-scroll button') && e.getBoundingClientRect().right > innerWidth + 1)),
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
    await press('Pause')
    await press('Deselect')
    await page.getByText('No selection', { exact: true }).waitFor()
    await clickMap(-68, 20)
    assert.doesNotMatch(await button('Time').innerText(), /\+/, 'Map taps with no selection must not queue orders')
    await fits()
    await press('Find God')
    await press('Focus')
    await press('Previous view')
    await press('Play')
    await press('Time')
    await press('4×')
    assert.equal(await page.getByRole('switch').getAttribute('aria-checked'), 'true')
    await press('God cargo')
    await press('Stop')
    await press('God cargo')
    await press('Auto')
    assert(await button('Spawn dot').isDisabled(), 'Raw ore cannot spawn a worker')
    // The starter blueprint should take the settlement to its first birth unaided.
    await button('Population').filter({ hasText: '1/6' }).waitFor()
    await press('Spellbook')
    await page.getByText('One-Way Gate', { exact: true }).waitFor()
    await fits()
    await press('Close')
    await press('Goals')
    await page.getByText('Requirements for Ascension').waitFor()
    assert.equal(await page.locator('.ascension li').count(), 6)
    await page.getByText('Choose a permanent gift').waitFor()
    assert(await button(/Ascend ·/).isDisabled())
    await fits()
    await press('Close')
    await press('Main temple')
    await press('Assign prayer · 1')
    await press('Choose Dot 01')
    await fits()
    await press('Confirm permanent change')
    await page.getByText(/Training · \d+s left/).waitFor()
    await page.getByText(/Level I · \+1 mana/).waitFor()
    await press('Bump in school queue')
    await page.getByText('School queue · #1').waitFor()
    await fits()
    await press('Undo')
    await button('Bump in school queue').waitFor()
    await press('Ponder upgrades')
    await page.getByText('Divine Reservoir I', { exact: true }).waitFor()
    assert.equal(await button('Faith School').count(), 0)
    await page.getByText('Devotion I', { exact: true }).waitFor()
    await page.getByText('Sacred Halls I', { exact: true }).waitFor()
    await fits()
    assert.equal(await button('Blessings & spells').count(), 0)
    await page.locator('#project-reservoir').getByRole('button', { name: 'Ponder' }).click()
    await press('Close')
    await press('God cargo')
    await page.getByRole('switch').click()
    assert.equal(await page.getByRole('switch').getAttribute('aria-checked'), 'false')
    await page.getByRole('switch').click()
    await press('Close')
    await press('Build')
    await press('Science Hall')
    await fits()
    await press('Place Once')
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
    // Build a late Age I fixture from a real export. The separate opening
    // simulation tests cover earning the materials and research on three seeds.
    await press('Close')
    await page.keyboard.press('Escape')
    assert.equal(await button('God cargo').count(), 0)
    await page.keyboard.press('g')
    await button('God cargo').waitFor()
    await press('Menu')
    const exported = page.waitForEvent('download')
    await press('Export')
    const fixture = JSON.parse(await readFile(await (await exported).path(), 'utf8'))
    const world = fixture.world
    const f = world.factions.p
    f.autoSpawn = false
    // Finish the hall in this fixture so a worker cannot spend the offering on it.
    const hall = Object.values(world.entities).find((b) => b.type === 'hall')
    Object.assign(hall, { built: true, inv: {}, status: 'Complete' })
    world.entities.secondHall = { ...hall, id: 'secondHall', x: -155, y: -145 }
    hall.branch = 'industrial'
    f.work.blueprint = 'exchange'
    f.work.completed = 3
    f.work.lineTrial = true
    world.entities[f.god].task = { kind: 'hold', manual: true }
    world.entities[f.god].status = 'Holding position'
    f.charge = 100
    f.ponder = ''
    delete world.entities[f.temple].autoProjectAt
    f.progress = {}
    Object.assign(f.levels, {
      copper: 1,
      industrial: 1,
      speed: 1,
      mastery: 1,
      revelation: 1,
      rite: 1,
      gate: 1,
    })
    const temple = world.entities[f.temple]
    temple.inv = { Fe: 20, Cu: 10, Ice: 2 }
    world.entities.copper = {
      ...temple,
      id: 'copper',
      type: 'copperPlant',
      name: 'Copper Processor',
      x: -150,
      y: -40,
      r: 15,
      inv: {},
      improvements: { speed: 1 },
    }
    world.entities.warehouse = {
      ...temple,
      id: 'warehouse',
      type: 'storehouse',
      name: 'Storehouse 01',
      x: -100,
      y: 88,
      r: 15,
      inv: {},
    }
    delete fixture.view.camera
    const importFixture = async () => {
      await press('Saved Worlds')
      const imported = page.waitForEvent('filechooser')
      await press('Import world')
      const chooser = await imported
      await chooser.setFiles({
        name: 'ready.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(fixture)),
      })
      await press('Resume')
    }
    // Resume the final second of the Temple's automatic project countdown.
    temple.autoProjectAt = world.tick + 20
    await importFixture()
    delete temple.autoProjectAt
    await page.locator('#notice').filter({ hasText: 'Temple automatically started Devotion I' }).waitFor()
    await press('Science')
    const allHalls = button('All halls · 2')
    await allHalls.click()
    await page.getByText('Selected', { exact: true }).first().waitFor()
    assert(await allHalls.isDisabled())
    await fits()
    await press('Close')
    await press('Main temple')
    await press('Ascension')
    assert.equal(await page.locator('.ascension li.done').count(), 5)
    page.once('dialog', (dialog) => dialog.accept())
    await press('Ascend · Keeper of Gates')
    await press('Spellbook')
    const gate = page
      .locator('.spell')
      .filter({ hasText: /one-way gate/i })
      .getByRole('button', { name: 'Aim spell' })
    if (phone) await gate.tap()
    else await gate.click()
    await clickMap(-60, -42)
    if (phone) await press('Set entrance')
    await clickMap(140, 42)
    if (phone) await press('Confirm')
    await press('Spellbook')
    await press('Deactivate')
    await press('Activate')
    await press('Redirect exit')
    await clickMap(145, 18)
    if (phone) await press('Confirm')
    await press('Spellbook')
    assert(await button('Redirect next cycle').isDisabled())
    await press('Pure Ice')
    await press('Refuel · 1 Pure Ice')
    await page.getByText('1 Pure Ice', { exact: true }).waitFor()
    await fits()
    await press('Close')
    await press('Menu')
    await press('Buildings')
    await press('Storehouse 01')
    await press('Dedicate storehouse')
    await press('Iron ingot')
    await press('Confirm permanent dedication')
    await page.getByText('Iron Ingot Storehouse 01', { exact: true }).waitFor()
    await fits()
    // Exercise optional encounters through a second, independent Age II save.
    f.age = 2
    f.gift = 'gates'
    Object.assign(f.levels, { military: 1, station: 1, outpost: 1, patrol: 1, bolt: 1, purple: 1, ice: 1 })
    temple.inv = { Purple: 2 }
    world.entities.station = {
      ...temple,
      id: 'station',
      type: 'station',
      name: 'Military station',
      improvements: { outpost: 1 },
      x: -5,
      y: -88,
      r: 18,
      inv: {},
    }
    const dot = Object.values(world.entities).find((e) => e.kind === 'dot')
    // Keep room in the temple for both members regardless of opening auto-spawn timing.
    for (const e of Object.values(world.entities))
      if (e.kind === 'dot' && e.id !== dot.id) delete world.entities[e.id]
    world.entities.scout = {
      ...dot,
      id: 'scout',
      name: 'Scout',
      dotType: 'military',
      post: 'station',
      seated: true,
      x: -5,
      y: -65,
      role: 'military',
      status: 'On duty',
      seat: 0,
    }
    world.entities.caster = {
      ...world.entities.scout, id: 'caster', name: 'River', seat: 8,
      role: 'faith', dotType: 'faith', level: 2, fieldSpells: ['violetBolt'], pouch: { Purple: 5 },
    }
    await press('Close')
    await press('Menu')
    await importFixture()
    await press('Menu')
    await press('Buildings')
    await press('Military station')
    await page.getByText('River · Faith Military', { exact: true }).waitFor()
    await press('Attack')
    await press('Increase Purple reserve')
    await fits()
    await press('Command unit')
    const unit = page.locator('.subject').filter({ hasText: 'Military unit' })
    await unit.filter({ hasText: '1 soldier · 1 Faith' }).waitFor()
    await clickMap(133, 46)
    await unit.filter({ hasText: 'Holding position' }).waitFor()
    await fits()
    await press('Deselect')
    await page.getByText('No selection', { exact: true }).waitFor()
    await clickMap(133, 40)
    await unit.filter({ hasText: 'Holding position' }).waitFor()
    await press('Recall')
    await unit.filter({ hasText: 'On duty' }).waitFor()
    await press('Focus')
    await press('Known ruins')
    await press('Plan a challenge')
    await press(/Shield Wall/)
    await press('Deselect unit')
    assert(await button('Confirm challenge').isDisabled())
    await press('Select unit')
    await page.getByText('1 soldier · 1 Faith', { exact: true }).waitFor()
    await press('Confirm challenge')
    await press(/Divine Bolt/)
    await fits()
    await press('Retreat')
    await page.getByText(/Choose your expedition/).waitFor()
    await fits()
    // Exercise one-click conversion and an explicit bump of the only worshipper.
    await press('Close')
    await press('Menu')
    delete world.entities.scout
    delete world.entities.caster
    Object.assign(dot, { dotType: 'worker', role: 'auto', seated: false, status: 'Idle', inv: {} })
    delete dot.post
    delete dot.seat
    f.charge = 0
    f.autoSpawn = true
    f.lastSpawn = null
    world.entities[f.god].inv = { Fe: 2 }
    f.faithPromptDone = false
    world.entities.chapel = {
      ...temple,
      id: 'chapel',
      type: 'faithSchool',
      name: 'Faith School',
      x: -65,
      y: -70,
      inv: {},
      autoAssign: true,
    }
    await importFixture()
    await page.locator('.faith-prompt').getByText(/permanently.*worker training/).waitFor()
    await fits()
    await press('Auto-assign faith worker')
    // At 4×, a full level now lasts less than four real seconds. Keep normal
    // speed while opening the school to verify the student is still in class.
    await press('Main temple')
    await page.getByText(/Level I · \+1 mana/).waitFor()
    await press('Bump in school queue')
    await page.getByText(/Prayer seats · 0\/4/).waitFor()
    await press('Close')
    assert.equal(await button('Auto-assign faith worker').count(), 0)
    await press('Menu')
    await press('Buildings')
    await press('Faith School')
    await button('Pause training').waitFor()
    const toggle = page.getByRole('switch', { name: /Auto-assign students/ })
    assert.equal(await toggle.getAttribute('aria-checked'), 'true')
    await toggle.click()
    assert.equal(await toggle.getAttribute('aria-checked'), 'false')
    await press('Ponder upgrades')
    await page.getByText('Sacred Instruction I', { exact: true }).waitFor()
    assert.equal(await button('Research upgrades').count(), 0)
    await fits()
    await press('Close')
    await press('Population')
    await page.getByRole('meter', { name: 'Energy' }).first().waitFor()
    await press('Close')
    await press('Pause')
    await press('Build')
    await press('House')
    await press('Place Multiple')
    for (const [x, y] of [[42, -57], [-9, 60]]) {
      await clickMap(x, y)
      if (phone) await press('Confirm')
      assert(await button('Confirm').isDisabled(), 'Already queued site must be blocked')
    }
    await press('Done')
    assert.match(await button('Time').innerText(), /\+2/)
    await press('Play')
    await press('Menu')
    await press('Buildings')
    assert.equal(await page.getByRole('button', { name: 'House', exact: true }).count(), 2)
    await press('House')
    await press('Delete Building')
    await fits()
    await press('Cancel')
    await press('Delete Building')
    await press('Confirm deletion')
    await press('Menu')
    await press('Buildings')
    assert.equal(await page.getByRole('button', { name: 'House', exact: true }).count(), 1)
    await press('Close')
    await press('Pause')
    await press('Main temple')
    assert.equal(await button('Delete Building').count(), 0)
    await press('Ponder upgrades')
    await page.locator('#project-reservoir').getByRole('button', { name: 'Ponder', exact: true }).click()
    await press('Queue Divine Reservoir II')
    await press('Queue Divine Reservoir III')
    await page.getByText('Queue · 2/3', { exact: true }).waitFor()
    await fits()
    const entries = page.locator('.upgrade-queue li')
    assert(await entries.first().getByRole('button', { name: 'Remove' }).isDisabled())
    await entries.last().getByRole('button', { name: 'Remove' }).click()
    await page.getByText('Queue · 1/3', { exact: true }).waitFor()
    await press('Close')
    await press('Play')
    await press('Main temple')
    await press('Ponder upgrades')
    await page.getByText('Queue · 1/3', { exact: true }).waitFor()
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
