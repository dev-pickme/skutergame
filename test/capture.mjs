import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
process.env.PORT = '5194'
const { server } = await import('../server.mjs')
const browser = await chromium.launch({ channel: process.env.TEST_BROWSER || 'chrome' })
try {
  await mkdir('site/media', { recursive: true })
  for (const arena of ['B', 'A']) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
    page.on('pageerror', console.error)
    await page.goto('http://127.0.0.1:5194/admin?demo=1&arena=' + arena)
    await page.waitForSelector('#tags .focus')
    await page.screenshot({ path: 'site/media/race-' + arena + '.jpg', quality: 91 })
    await page.addStyleTag({content: '#game > :not(canvas) {display:none!important}'})
    await page.screenshot({ path: 'site/media/track-' + arena + '.jpg', quality: 92 })
    if (arena === 'B') {
      await page.setViewportSize({width: 960,height:540})
      const download = page.waitForEvent('download')
      await page.evaluate(async () => {
        const stream = document.querySelector('#view').captureStream(30)
        const record = new MediaRecorder(stream, {mimeType: 'video/webm;codecs=vp8',videoBitsPerSecond:4300000})
        const chunks = []
        record.ondataavailable = e => chunks.push(e.data)
        record.onstop = () => {
          const a = document.createElement('a')
          a.href = URL.createObjectURL(new Blob(chunks, {type:'video/webm'}))
          a.download = 'gameplay.webm'
          a.click()
        }
        record.start()
        await new Promise(resolve => setTimeout(resolve, 9500))
        record.stop()
      })
      await (await download).saveAs('site/media/gameplay.webm')
    }
    await page.close()
  }
} finally {
  await browser.close()
  server.closeAllConnections()
  server.close()
}
