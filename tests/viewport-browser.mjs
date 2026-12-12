// WebKit and Chromium emulation. Use real multi-touch in Chromium through CDP.
import { chromium, webkit } from 'playwright'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
const server = await createServer({
  configFile: false, cacheDir: 'node_modules/.votive-viewport-test',
  server: { host: '127.0.0.1', port: 5205, hmr: false, ws: false },
})
const sizes = [[320,568],[390,844],[844,390],[768,1024],[1366,768],[1920,1080]]
const errors = []

async function gestureTest(page) {
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const pinch = async (x,y,dx) => {
    await touch('touchStart', { x, y }, { x: x+30, y })
    await touch('touchMove', { x: x-dx, y }, { x: x+30+dx, y })
    await touch('touchEnd')
  }
  const zoom = () => page.evaluate(() => window.visualViewport.scale)
  const initial = await zoom()
  await pinch(100,32,42)
  await pinch(155,815,60)
  await touch('touchStart', { x: 260, y: 400 }, { x: 55, y: 34 })
  await touch('touchMove', { x: 280, y: 400 }, { x: 35, y: 34 })
  await touch('touchEnd')
  assert.equal(await zoom(),initial)
  assert.equal(await page.locator('aside').count(),0)
  // No tap from the canceled gesture. Only an intentional map pinch changes the camera.
  assert.match(await page.locator('.unit').innerText(), /Idle/)
  await pinch(180,422,15)
  assert.equal(await zoom(),initial)
  assert.match(await page.locator('.unit').innerText(), /Idle/)
  await page.setViewportSize({width:844,height:390})
  await page.setViewportSize({width:390,height:844})
  await page.waitForTimeout(250)
  await page.touchscreen.tap(195+64*1.88,422-26*1.88)
  await page.locator('#sheet [data-a=mine]').tap()
  await page.waitForFunction(() => document.querySelector('.unit').innerText.includes('Mining'))
}

async function sweep(engine) {
  const browser = await engine.launch(engine === chromium ? {
    executablePath: process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  } : {})
  try {
    for (const scale of [100,150]) {
      const p = await browser.newPage({ viewport: {width:390,height:844}, hasTouch: true, isMobile: true })
      p.setDefaultTimeout(15000)
      p.on('pageerror',e=>errors.push(e.message))
      await p.addInitScript(scale=>localStorage.setItem('votive.pref',JSON.stringify({scale})),scale)
      await p.goto(server.resolvedUrls.local[0])
      await p.getByRole('button',{name:'New Universe'}).tap()
      await p.getByLabel('Seed',{exact:true}).fill('candle')
      assert.ok(await p.getByLabel('Seed',{exact:true}).evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>=16))
      await p.locator('button[data-a=begin]').tap()
      await p.locator('.unit').waitFor()
      if (engine === chromium && scale===100) await gestureTest(p)
      for (const [width,height] of sizes) {
        await p.setViewportSize({width,height})
        await p.waitForTimeout(170)
        const name = [engine.name(),scale,width].join('-')
        const bad = await p.evaluate(()=>{
          const result = []
          const elements = [...document.querySelectorAll('button')]
            .filter(el=>el.offsetWidth)
          for (const el of elements) {
            const {x,y,width:w,height:h} = el.getBoundingClientRect()
            if (x<-.5 || y<-.5 || x+w > visualViewport.width+.5 || y+h>visualViewport.height+.5 ||
                w<43.5 || h<43.5 || !el.contains(document.elementFromPoint(x+w/2,y+h/2)))
              result.push([el.title || el.innerText, x,y,w,h])
          }
          return result
        })
        if (process.env.VOTIVE_SHOTS || bad.length) await p.screenshot({path:'/tmp/'+name+'.png'})
        if (bad.length) errors.push([name,bad])
        console.log(name, JSON.stringify(bad))
      }
      await p.setViewportSize({width:320,height:568})
      for (const selector of ['.mana button', '[aria-label="Free labor"]', '[aria-label="Build"]']) {
        await p.locator(selector).first().tap()
        await p.locator('#sheet').waitFor()
        assert.equal(await p.locator('.objective').isVisible(), false, 'Sheet should hide the mobile objective')
        const overflow = await p.locator('.body').evaluate(el=>el.scrollWidth-el.clientWidth)
        if (overflow>1) errors.push([engine.name(),scale,selector,overflow])
        await p.locator('[data-a=close]').first().tap()
      }
      await p.close()
    }
  } finally {
    await browser.close()
  }
}
try {
  await server.listen()
  for (const engine of [webkit,chromium]) await sweep(engine)
  assert.deepEqual(errors,[])
} finally {
  await server.close()
}
