// Against npm run dev. Work orders and copied plans on a loaded Age III fixture.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
})
try {
  for (const [width, height] of [
    [390, 844],
    [1366, 768],
  ]) {
    const touch = width < 1000
    const p = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.setDefaultTimeout(10000)
    await p.goto(process.env.URL || 'http://localhost:5173')
    const button = (label) => p.getByRole('button', { name: label, exact: true }).first()
    const hit = async (target) => {
      const b = typeof target === 'string' ? button(target) : target
      await (touch ? b.tap() : b.click())
    }
    await button('New Universe').waitFor()
    await p.evaluate(async () => {
      const { saveWorld, releaseWorld, newSlot } = await import('/src/archive.ts')
      const { createWorld } = await import('/src/sim.ts')
      const { spawn } = await import('/src/model.ts')
      const w = createWorld({ seed: 'forge', aggression: 0 })
      const f = w.factions.p
      f.age = 3
      const identity = { home: f.temple, owner: 'p' }
      const dot = spawn(w, { ...identity, kind: 'dot', name: 'Rowan', x: -52, y: 24, maxHp: 12 })
      f.firstDot = dot.id
      spawn(w, { ...identity, kind: 'building', name: 'North Forge', type: 'foundry', x: -72, y: 0, r: 15 })
      spawn(w, { ...identity, kind: 'building', name: 'North Sun', type: 'solar', x: -72, y: -42, r: 12 })
      await saveWorld(newSlot(), w, {}, true)
      releaseWorld()
    })
    await p.reload()
    await hit('Continue')
    await hit('Resume')
    await hit('Civilization')
    await hit('Labor')
    await hit(button('Add Research'))
    await hit(button('Release Research'))
    await hit(button('Add Prayer'))
    await hit(button('Release Prayer'))
    await hit(p.locator('summary:text-is("Automatic priorities")'))
    await p.getByLabel('Haul', { exact: true }).selectOption('4')
    await hit(p.locator('summary:text-is("Auto birth · off")'))
    await p.getByLabel('Residents', { exact: true }).fill('5')
    await p.getByLabel('Residents', { exact: true }).blur()
    await p.locator('summary:has-text("1 / 5")').waitFor()
    await hit('People')
    await hit('Rowan')
    await hit('Pin')
    await button('Unpin').waitFor()
    await hit(p.locator('[data-a=close]').first())
    await hit('Civilization')
    await hit('Buildings')
    await hit('North Forge')
    await hit('Enable cooling')
    await button('Stop cooling').waitFor()
    await hit('Copy cluster')
    await hit('Save district')
    await hit('Place valid sites')
    await (touch ? p.touchscreen.tap(width * 0.7, height * 0.35) : p.mouse.click(width * 0.7, height * 0.35))
    if (touch) await hit('Confirm')
    await button('Build').waitFor()
    await hit('Menu')
    await hit('Saved Worlds')
    const download = p.waitForEvent('download')
    await hit(p.locator('button[data-a=export]'))
    const stream = await (await download).createReadStream()
    let json = ''
    for await (const chunk of stream) json += chunk
    const { world: w, view } = JSON.parse(json)
    const f = w.factions.p
    assert.equal(w.entities[f.temple].jobs.Haul, 4)
    assert.equal(w.entities[f.temple].census, 5)
    assert.equal(f.plans[0].sites.length, 2)
    assert.ok(
      Object.values(w.entities).find((e) => !e.built && e.owner === 'p' && e.type === 'foundry' && e.cool),
    )
    assert.deepEqual(errors, [])
    console.log('Labor, birth policy, pin, district copy and export verified', width, height)
    await p.close()
  }
} finally {
  await browser.close()
}
