import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

process.env.PORT = '5189'
const { server } = await import('../server.mjs')
let browser
try {
  await mkdir('.qa', { recursive: true })
  browser = await chromium.launch({ channel: process.env.TEST_BROWSER || 'chrome', headless: true })
  const context = await browser.newContext({ viewport: { width: 1152, height: 720 } })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const url = 'http://127.0.0.1:5189/'
  const shot = async (name) => page.screenshot({ path: '.qa/check-' + name + '.jpg', quality: 90 })
  const click = async (s) => page.locator(s).click({ timeout: 16000 })
  const post = async (data) => {
    const r = await fetch(url + 'events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    })
    assert.equal(r.status, 202)
  }
  await page.goto(url + 'admin', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#loading[hidden]', { state: 'attached' })
  await shot('demo')
  await click('#join')
  await page.locator('input[name=name]').fill('Rani')
  await page.locator('input[name=message]').fill('Halo')
  await click('#fields .primary')
  await page.waitForSelector('#toast:has-text("Komentar biasa")')
  assert.equal(await page.locator('#rows .row').count(), 0)
  await click('#join')
  await click('[data-message="!akubang"]')
  await click('#fields .primary')
  await page.waitForSelector('#rows .row')
  // Advance from the 60-second registration grid into separate Arena voting, then Lap voting.
  await page.locator('#info button').click()
  await page.waitForSelector('#vote[data-stage="arena"]')
  await page.keyboard.press('j')
  assert.equal(await page.locator('input[name=name]').inputValue(), 'Rani')
  await click('[data-message="B"]')
  await click('#fields .primary')
  await page.waitForSelector('#vote .leading:has-text("NEW YORK NIGHT")')
  // Wait for 10-second arena voting to transition automatically into 10-second lap voting.
  await page.waitForSelector('#vote[data-stage="lap"]', { timeout: 25000 })
  await page.keyboard.press('j')
  await click('[data-message="5"]')
  await click('#fields .primary')
  await page.waitForSelector('#vote .leading:has-text("5 LAP")')
  await click('#gift')
  await click('input[value=Galaxy]')
  await click('#fields .primary')
  // 10-second lap voting phase precedes the start lights.
  await page.waitForSelector('#banner strong', { timeout: 60000 })
  await page.waitForSelector('#tags .focus em')
  await shot('boost')
  await post({ eventId: 'again', type: 'comment', userId: 'local:rani', name: 'Rani' })
  await post({ eventId: 'new', type: 'comment', userId: 'user2', name: 'Andreas', comment: '!akubang' })
  await page.waitForSelector('#waiting')
  await click('#camera')
  await page.getByRole('button', { name: 'Duel', exact: true }).click()
  await click('#pause')
  await click('#resume')
  await click('#settings')
  await click('#stream')
  await shot('stream')
  await page.keyboard.press('Escape')
  await click('#camera')
  await page.getByRole('button', { name: 'Udara', exact: true }).click()
  assert.equal(await page.locator('#total').textContent(), '4')
  assert.match(await page.locator('#waiting').textContent(), /Andreas/)
  // Advance only this test tab's animation timestamps to inspect a complete demo.
  await page.addInitScript(() => {
    let time = 0
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (fn) =>
      raf(() => fn((time += document.querySelector('#podium:not([hidden])') ? 16.67 : 475)))
  })
  await page.setViewportSize({ width: 420, height: 865 })
  await page.goto(url + '?demo=1', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#podium:not([hidden])', { timeout: 65000 })
  await shot('podium')
  assert.equal(await page.locator('.results>div').count(), 3)
  assert.ok((await page.locator('#podium').boundingBox()).height < 230)
  assert.deepEqual(errors, [])
  console.log('Browser checks passed')
} finally {
  await browser?.close()
  server.closeAllConnections()
  server.close()
}
