import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
process.env.PORT = '5193'
const { server } = await import('../server.mjs')
const browser = await chromium.launch({channel: process.env.TEST_BROWSER || 'chrome'})
try {
  await mkdir('.qa', {recursive:true})
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => { if(r.status() >= 400) errors.push(r.url()) })
  page.on('request', r => { if (/\/(state|events|control)\b/.test(r.url())) errors.push(r.url()) })
  for (const width of [1280,390]) {
    await page.setViewportSize({width,height:800})
    for (const path of ['/', '/terms.html', '/privacy.html']) {
      await page.goto('http://127.0.0.1:5193' + path)
      await page.evaluate(()=>document.fonts.ready)
      assert.ok(await page.evaluate(()=>document.body.scrollWidth <= innerWidth))
      if (path !== '/') continue
      await page.screenshot({path:'.qa/home-'+width+'.jpg'})
      await page.click('nav .play')
      await page.locator('video').evaluate(v=>v.play())
      await page.waitForFunction(()=>document.querySelector('video').currentTime > .3)
    }
  }
  assert.deepEqual(errors,[])
  console.log('Homepage, video and policy checks passed')
} finally {
  await browser.close()
  server.closeAllConnections()
  server.close()
}
