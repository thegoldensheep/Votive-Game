import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { createServer } from 'vite'
const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.votive-archive-ui',
  server: { host: '127.0.0.1', port: 5199, ws: false, hmr: false },
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const page = await context.newPage()
  const errors = []
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0])
  const press = async (name) => page.getByRole('button', { name, exact: true }).last().tap()
  await press('New Universe')
  await press('Begin universe')
  await press('Pause')
  await press('Menu')
  await press('Save now')
  await page.getByText('Saved ·', { exact: false }).last().waitFor()
  await press('Saved Worlds')
  await page.locator('summary').last().tap()
  await press('Restore copy')
  await page.getByRole('button', { name: 'Resume', exact: true }).waitFor()
  await press('Resume')
  await press('Menu')
  await press('Return to title')
  await press('Saved Worlds')
  assert.equal(await page.getByRole('button', { name: 'Open', exact: true }).count(), 2)
  await press('Open')
  await page.getByRole('button', { name: 'Resume', exact: true }).waitFor()
  await page.reload()
  await press('Continue')
  await page.getByRole('button', { name: 'Resume', exact: true }).waitFor()
  await press('Resume')
  await press('Menu')
  await press('Saved Worlds')
  const [download] = await Promise.all([page.waitForEvent('download'), press('Export current')])
  const [pick] = await Promise.all([page.waitForEvent('filechooser'), press('Import world')])
  await pick.setFiles(await download.path())
  await page.getByRole('button', { name: 'Resume', exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('Live UI manual save, backup restore, continue, export and import succeeded.')
} finally {
  await browser?.close()
  await server.close()
}
