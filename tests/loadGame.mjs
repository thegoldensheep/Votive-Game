// Supply the exact release bytes on an isolated origin. No dev server or
// network is available to fetch missing assets, fonts or playable chapters.
import { readFile } from 'node:fs/promises'

export async function loadGame(page) {
  const file = process.env.STANDALONE
  if (file) {
    const url = 'https://votive.test/Votive.html'
    const body = await readFile(file)
    await page.context().setOffline(true)
    await page.route(url, route => route.fulfill({ body, contentType: 'text/html; charset=utf-8' }))
    await page.goto(url)
    return
  }
  const url = process.env.URL || 'http://localhost:5173'
  if (url.startsWith('file:')) await page.context().setOffline(true)
  await page.goto(url)
}
