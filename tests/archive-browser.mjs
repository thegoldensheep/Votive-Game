// Run with node tests/archive-browser.mjs. Set CHROMIUM_PATH to a local executable if needed.
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { existsSync } from 'node:fs'

const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.votive-archive-test',
  optimizeDeps: { noDiscovery: true },
  server: { ws: false, host: '127.0.0.1', port: 5197, hmr: false },
  plugins: [
    {
      name: 'archive-test',
      configureServer(s) {
        s.middlewares.use('/archive-test', (_req, res) => {
          res.setHeader('Content-Type', 'text/html')
          res.end('<main><button>Start</button></main>')
        })
      },
    },
  ],
})
let browser
try {
  await server.listen()
  const url = server.resolvedUrls.local[0] + 'archive-test'
  browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  const context = await browser.newContext()
  const errors = []
  async function open() {
    const p = await context.newPage()
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto(url)
    await p.evaluate(async () => {
      const a = (window.a = await import('/src/archive.ts'))
      const sound = await import('/src/audio.ts')
      document.querySelector('button').onclick = () => {
        sound.startAudio()
        for (const name of ['birth', 'arrival', 'offer', 'return', 'alert', 'age']) sound.cue(name)
        sound.audioAction('music:-1')
        sound.audioAction('alerts:1')
      }
      await a.initArchive()
    })
    await p.getByText('Start').click()
    return p
  }
  const first = await open()
  const slot = await first.evaluate(async () => {
    const { createWorld, command, step } = await import('/src/sim.ts')
    const w = createWorld({ seed: 'browser', aggression: 0 })
    const { god } = w.factions.p
    const ore = Object.values(w.entities).find((e) => e.type === 'O' && e.surveyed.p)
    if (command(w, 'mine', { target: ore.id })) throw new Error('Mine order failed')
    while (w.tick < 95) step(w)
    if (command(w, 'birth', { target: god })) throw new Error('Birth order failed')
    while (w.tick < 300) step(w)
    if (!w.factions.p.proof?.ore) throw new Error('First receipt missing')
    const slot = window.a.newSlot()
    await window.a.saveWorld(slot, w, { zoom: 1.5 }, true)
    return slot
  })
  const second = await open()
  assert.equal(await second.evaluate(async (id) => (await window.a.loadWorld(id)).readOnly, slot), true)
  // Web Locks must be released even if the writer is abruptly closed.
  await first.close()
  const restored = await second.evaluate(async (id) => await window.a.loadWorld(id), slot)
  assert.equal(restored.readOnly, false)
  assert.equal(restored.world.tick, 300)
  assert.equal(restored.world.entities[restored.world.factions.p.firstDot].name, 'Dot 01')
  assert.equal(restored.view.zoom, 1.5)
  const [download] = await Promise.all([
    second.waitForEvent('download', { timeout: 5000 }),
    second.evaluate(({ world, view }) => window.a.exportWorld(world, view), restored),
  ])
  const pick = second.waitForEvent('filechooser', { timeout: 5000 })
  const loaded = second.evaluate(() => window.a.archiveAction('import'))
  await (await pick).setFiles(await download.path())
  const copy = await loaded
  assert.notEqual(copy.slot, slot)
  assert.deepEqual(copy.world, restored.world)
  assert.deepEqual(copy.view, restored.view)
  assert.equal(await second.evaluate(() => window.a.worlds.length), 2)
  assert.deepEqual(errors, [])
  console.log('Passed Chromium IndexedDB, writer handoff, audio initialization and save file transfer.')
} finally {
  await browser?.close()
  await server.close()
}
