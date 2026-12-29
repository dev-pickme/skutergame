import './build.mjs'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { Studio } from './src/session.js'
import { DT } from './src/race.js'
import { setArena } from './src/track.js'
import { desktopBridge } from './tikfinity.mjs'

const port = Number(process.env.PORT || 5187)
const types = {
  css: 'text/css',
  html: 'text/html',
  js: 'text/javascript',
  jpg: 'image/jpeg',
  glb: 'model/gltf-binary',
  woff2: 'font/woff2',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  webm: 'video/webm',
}
const listeners = new Set()
const clients = new Map()
const studio = new Studio()
const desktop = desktopBridge(event => {
  if (studio.input(event, true)) publish()
})
function publish() {
  const events = studio.events.splice(0)
  if (!clients.size) return
  const overlays = [...clients.values()].filter(Boolean).length
  const packet = 'data: ' + JSON.stringify({ ...studio.snapshot(overlays), desktop: desktop.state, events }) + '\n\n'
  for (const res of clients.keys()) {
    if (!res.writableNeedDrain) res.write(packet)
  }
}
let last = performance.now(), remainder = 0, sent = 0
const timer = setInterval(() => {
  const now = performance.now()
  const r = studio.race
  if (!studio.paused && r.phase !== 'idle') {
    remainder += Math.min((now - last) / 1000, 0.5)
    while (remainder >= DT) {
      setArena(r.arena)
      r.step()
      remainder -= DT
    }
  }
  last = now
  const interval = studio.paused ? 250 : r.phase === 'race' ? 16 : r.phase === 'podium' ? 0 : 250
  if (now - sent >= interval || studio.events.length) {
    publish()
    sent = now
  }
}, 1000 / 60)
timer.unref()
const normalizeEvent = (raw) => {
  const e = raw && typeof raw === 'object' ? raw : {}
  const type = String(e.type || e.event || e.kind || '').toLowerCase()
  const user = e.user && typeof e.user === 'object' ? e.user : {}
  const gift = e.gift && typeof e.gift === 'object' ? e.gift : {}
  const isGift = type === 'gift' || type === 'sendgift' || type === 'gift_event'
  const isComment = type === 'comment' || type === 'chat' || type === 'message'
  const userId = e.userId ?? e.uniqueId ?? e.unique_id ?? e.user_id ?? user.userId ?? user.uniqueId ?? user.unique_id
  const username = e.username ?? e.uniqueId ?? e.unique_id ?? user.username ?? user.uniqueId ?? user.unique_id ?? userId
  const name = e.name ?? e.nickname ?? e.displayName ?? user.nickname ?? user.displayName ?? username ?? userId
  const comment = e.comment ?? e.message ?? e.text ?? e.content
  const giftName = e.giftName ?? e.gift_name ?? e.itemName ?? gift.name ?? gift.giftName ?? e.gift
  const count = e.count ?? e.repeatCount ?? e.repeat_count ?? e.giftCount ?? gift.count ?? 1
  return {
    streakId: e.streakId,
    type: isGift ? 'gift' : isComment ? 'comment' : type === 'end' ? 'end' : type,
    eventId: String(e.eventId ?? e.event_id ?? e.id ?? crypto.randomUUID()),
    userId: userId == null ? undefined : String(userId),
    username: username == null ? undefined : String(username),
    name: name == null ? undefined : String(name),
    comment: comment == null ? undefined : String(comment),
    gift: giftName == null ? undefined : String(giftName),
    count: Number(count) || 1,
  }
}
export const server = createServer(async (req, res) => {
  const send = (status, message) => {
    res.writeHead(status)
    res.end(message)
  }
  if (!['localhost:' + port, '127.0.0.1:' + port].includes(req.headers.host)) return send(403)
  const path = req.url.split('?')[0]
  if (path === '/state' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' })
    clients.set(res, new URL(req.url, 'http://localhost').searchParams.get('role') === 'overlay')
    res.on('close', () => clients.delete(res))
    publish()
    return
  }
  if (path === '/events' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
    })
    res.write(': connected\n\n')
    listeners.add(res)
    req.on('close', () => listeners.delete(res))
    return
  }
  if (['/events', '/control'].includes(path) && req.method === 'POST') {
    if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) return send(403)
    if (!req.headers['content-type']?.startsWith('application/json')) return send(415)
    try {
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > 4096) return send(413)
      }
      const data = JSON.parse(body)
      const external = path === '/events'
      if (!external && data.action !== 'input') {
        if (data.action === 'source') {
          if (!['local', 'live', 'tikfinity'].includes(data.value)) return send(400)
          studio.live = data.value !== 'local'
          studio.lastEvent = null
          desktop.enable(data.value === 'tikfinity')
        } else {
          if (!studio.command(data)) return send(400)
          if (data.action === 'live') desktop.enable(false)
        }
        publish()
        return send(202, 'OK')
      }
      const e = normalizeEvent(external ? data : data.value)
      if (external && desktop.state !== 'off') return send(409, 'TikFinity aktif')
      if (!['comment', 'gift', 'end'].includes(e.type) || !e.eventId || (e.type !== 'end' && !e.userId))
        return send(400)
      if (!studio.input(e, external)) return send(409, 'Mode offline')
      publish()
      for (const client of listeners) client.write('data: ' + JSON.stringify(e) + '\n\n')
      return send(202, 'OK')
    } catch {
      return send(400)
    }
  }
  if (req.method !== 'GET' || !/^\/(fonts\/|media\/)?[\w.-]*$/.test(path)) return send(404)
  const query = new URL(req.url, 'http://localhost').searchParams
  const game = path === '/admin' || path === '/overlay' ||
    (path === '/' && ['demo', 'stream', 'local'].some(k => query.get(k) === '1'))
  const pages = new Map([['/', 'index.html'], ['/index.html', 'index.html'],
    ['/terms', 'terms.html'], ['/privacy', 'privacy.html']])
  const page = pages.get(path) || path.slice(1)
  const name =
    path === '/race.dat'
      ? 'race.mp3'
      : game
        ? 'index.html'
        : /^(media\/|index\.html$|terms\.html$|privacy\.html$|site\.css$)/.test(page)
          ? 'site/' + page
          : page
  try {
    const data = await readFile(new URL('./dist/' + name, import.meta.url))
    res.writeHead(200, {
      'Content-Type': path === '/race.dat' ? 'application/octet-stream' : types[name.split('.').pop()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    })
    res.end(data)
  } catch {
    send(404)
  }
})
server.once('close', () => {
  desktop.enable(false)
  clearInterval(timer)
})
server.listen(port, '127.0.0.1', () => console.log('Skuterran berjalan di http://127.0.0.1:' + port))
