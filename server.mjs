import './build.mjs'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'

const port = Number(process.env.PORT || 5187)
const types = {
  css: 'text/css',
  html: 'text/html',
  js: 'text/javascript',
  jpg: 'image/jpeg',
  woff2: 'font/woff2',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
}
const listeners = new Set()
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
    ...e,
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
  if (path === '/events' && req.method === 'POST') {
    if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) return send(403)
    if (!req.headers['content-type']?.startsWith('application/json')) return send(415)
    try {
      let body = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        body += chunk
        if (body.length > 4096) return send(413)
      }
      const e = normalizeEvent(JSON.parse(body))
      if (!['comment', 'gift', 'end'].includes(e.type) || !e.eventId || (e.type !== 'end' && !e.userId))
        return send(400)
      if (!listeners.size) return send(503, 'Buka simulator terlebih dahulu')
      for (const client of listeners) client.write('data: ' + JSON.stringify(e) + '\n\n')
      return send(202, 'OK')
    } catch {
      return send(400)
    }
  }
  if (req.method !== 'GET' || !/^\/(overlay|fonts\/)?[\w.-]*$/.test(path)) return send(404)
  const name = path === '/' || path === '/overlay' ? 'index.html' : path.slice(1)
  try {
    const data = await readFile(new URL('./dist/' + name, import.meta.url))
    res.writeHead(200, {
      'Content-Type': types[name.split('.').pop()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    })
    res.end(data)
  } catch {
    send(404)
  }
})
server.listen(port, '127.0.0.1', () => console.log('Sirkuit Kilat berjalan di http://127.0.0.1:' + port))
