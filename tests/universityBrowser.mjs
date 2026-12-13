// Run against Vite, or set URL to the standalone Votive.html on disk or a preview server.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'

const engine = process.env.WEBKIT ? webkit : chromium
const browser = await engine.launch({ executablePath: process.env.WEBKIT ? undefined : process.env.CHROMIUM })
const base = process.env.URL || 'http://localhost:5173'

// Use a fresh export so the workflow also exercises the built game's save validation.
function prepare({ entities, factions: { p: f } }) {
  f.autoSpawn = false
  Object.assign(f.levels, { copper: 1, university: 1, education: 1, industrial: 1, science: 1,
    peerReview: 1, crossDiscipline: 1 })
  // The final point should unlock Lab Notes when the player chooses it.
  f.progress.labNotes = 107
  const god = entities[f.god]
  god.task = { kind: 'hold', manual: true }
  const building = (id, name, x, type = 'hall') =>
    ({ ...entities[f.temple], id, name, x, y: -65, r: 20, type, inv: {} })
  entities.hall = { ...building('hall', 'Science Hall', -60), project: 'science' }
  entities.industry = { ...building('industry', 'Industrial Science Hall', 75), branch: 'industrial' }
  entities.routes = { ...building('routes', 'Logistics Hall', 140), fit: 'logistics' }
  entities.campus = { ...building('campus', 'Scientist University', 10, 'university'), autoAssign: false }
  for (const [seat, id] of ['Ada', 'Lin'].entries()) {
    entities[id] = { ...god, kind: 'dot', id, name: id, role: 'auto', dotType: 'scientist', level: 2,
      post: 'hall', seat, seated: true, task: undefined, status: 'Researching', inv: {},
      x: -60 + seat * 8, y: -65, r: 4, scientistCourses: ['peerReview', 'crossDiscipline'] }
  }
}

async function play(width, height, touch) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, reducedMotion: 'reduce' })
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e))
  const standalone = new URL(base).pathname.endsWith('/Votive.html')
  if (standalone) await page.route(/^https?:/, (route) => {
    if (route.request().isNavigationRequest() && route.request().url() === base) return route.continue()
    errors.push('External request from standalone game: ' + route.request().url())
    return route.abort()
  })
  if (base.startsWith('file:')) await page.context().setOffline(true)
  const sheet = page.locator('#sheet')
  const team = sheet.locator('.research-team')
  const button = (name, scope = page) => scope.getByRole('button', { name, exact: true }).first()
  const press = (name, scope) => touch ? button(name, scope).tap() : button(name, scope).click()
  const open = async (name) => {
    await press('Menu')
    await press('Buildings')
    await press(name, sheet)
  }
  const snapshot = async () => {
    await press('Menu')
    const download = page.waitForEvent('download')
    await press('Export')
    return JSON.parse(await readFile(await (await download).path(), 'utf8'))
  }
  const capture = async (stage) => {
    if (process.env.CAPTURES)
      await page.screenshot({ path: process.env.CAPTURES + '/' + engine.name() + '-' + width + '-' + stage + '.png' })
  }
  const fits = async () => {
    const clipped = await sheet.locator('.body, button').evaluateAll((controls) => controls
      .filter((el) => el.offsetWidth && (el.scrollWidth > el.clientWidth + 2 || el.getBoundingClientRect().right > innerWidth + 1))
      .map((el) => el.innerText.slice(0, 64)))
    assert.deepEqual(clipped, [])
  }
  try {
    await page.goto(base)
    if (standalone) await page.context().setOffline(true)
    await press('New Universe')
    await press('Begin universe')
    await press('Pause')
    const fixture = await snapshot()
    await press('Exit to title')
    prepare(fixture.world)
    await press('Saved Worlds')
    const chooser = page.waitForEvent('filechooser')
    await press('Import world')
    await (await chooser).setFiles({
      name: 'university.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fixture)),
    })
    await press('Resume')
    await open('Science Hall')
    await button('Together', team).filter({ hasText: '3.5 RP/s' }).waitFor()
    assert.equal(await button('Together', team).getAttribute('aria-pressed'), 'true')
    assert.match(await sheet.innerText(), /Peer Review \+40%/)
    await fits()
    await press('Split', team)
    await press('Split here', sheet.locator('#project-universitySeats'))
    await button('Split', team).filter({ hasText: '3.75 RP/s' }).waitFor()
    assert.equal(await button('Split', team).getAttribute('aria-pressed'), 'true')
    assert.match(await sheet.innerText(), /Cross-Discipline \+50%/)
    assert.doesNotMatch(await sheet.innerText(), /Junior · Research blocked/)
    await fits()
    await capture('split')
    await press('Pause')
    await press('Together', team)
    assert.equal(await button('Together', team).getAttribute('aria-pressed'), 'true')
    await press('Play')
    assert.match(await sheet.innerText(), /Peer Review \+40%/)

    await open('Scientist University')
    await capture('campus')
    await press('University research', sheet)
    const group = sheet.locator('#projects-university')
    const notes = group.locator('#project-labNotes')
    await button('All halls · 2', notes).waitFor()
    await fits()
    await press('Logistics Hall 3', sheet)
    await notes.locator('.project-lock').waitFor()
    assert.equal(await button('Research', notes).count(), 0)
    await press('Industrial Science Hall 2', sheet)
    await button('Research', notes).waitFor()
    await press('Science Hall 1', sheet)
    await press('Research', notes)
    await group.locator('#project-labNotes.complete').waitFor()

    await open('Scientist University')
    await press('Enroll · 1', sheet)
    await press('Choose Ada', sheet)
    const course = sheet.locator('.card').filter({ hasText: 'Lab Notes' })
    await button('Enroll · 7.5s', course).waitFor()
    await fits()
    await capture('enrollment')
    await press('Enroll · 7.5s', course)
    await button('Pause training', sheet).waitFor()
    await button('Enroll · 1', sheet).waitFor()
    await press('Population')
    await press('Ada', sheet)
    await sheet.locator('.scientist-courses li').filter({ hasText: 'Lab Notes' }).getByText('Learned').waitFor()
    await sheet.getByText('RP on completion').first().waitFor()
    await fits()
    const { world } = await snapshot()
    assert.equal(world.factions.p.levels.labNotes, 1)
    assert(world.entities.Ada.scientistCourses.includes('labNotes'))
    assert(world.entities.Ada.pendingNotes.universitySeats > 0)
    assert(!world.entities.Lin.scientistCourses.includes('labNotes'))
    assert(world.factions.p.progress.universitySeats > 0)
    assert.deepEqual(errors, [])
    console.log(engine.name(), width, 'University research, team controls and training passed')
  } catch (e) {
    console.error(errors, await page.locator('#app, #notice').allInnerTexts())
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
