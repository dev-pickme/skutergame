import './build.mjs'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Studio } from './src/session.js'
import { DT } from './src/race.js'
import { setArena } from './src/track.js'
import { desktopBridge } from './tikfinity.mjs'
import { createDatabase } from './db.mjs'

try {
  process.loadEnvFile?.(fileURLToPath(new URL('./.env', import.meta.url)))
} catch {}

const port = Number(process.env.PORT || 5187)
const defaultHistoryPath = fileURLToPath(new URL('./data/hall-of-fame.json', import.meta.url))
const historyPath =
  process.env.HISTORY_FILE === 'none'
    ? null
    : process.env.HISTORY_FILE || (port === 5187 ? defaultHistoryPath : null)
const useDb =
  Boolean(process.env.DATABASE_URL) &&
  process.env.HISTORY_FILE !== 'none' &&
  (port === 5187 || process.env.USE_DB === '1')
const db = useDb ? createDatabase(process.env.DATABASE_URL) : null

function loadSavedHistory() {
  if (!historyPath) return null
  try {
    return JSON.parse(readFileSync(historyPath, 'utf8'))
  } catch {
    return null
  }
}
let initialHistory = loadSavedHistory()
if (db) {
  try {
    await db.init()
    const dbHof = await db.loadHallOfFame()
    if (dbHof) initialHistory = dbHof
    else if (initialHistory) await db.saveHallOfFame(initialHistory)
  } catch (err) {
    console.warn('[db] Gagal inisialisasi PostgreSQL, lanjut dengan fallback lokal:', err.message)
  }
}
let saveChain = Promise.resolve()
function persistHistory(data) {
  if (!historyPath) return
  saveChain = saveChain
    .then(async () => {
      await mkdir(dirname(historyPath), { recursive: true })
      await writeFile(historyPath, JSON.stringify(data || { version: 1, topChampions: [], raceHistory: [], records: [] }, null, 2), 'utf8')
    })
    .catch(() => {})
}
const types = {
  css: 'text/css',
  html: 'text/html',
  js: 'text/javascript',
  json: 'application/json',
  jpg: 'image/jpeg',
  png: 'image/png',
  glb: 'model/gltf-binary',
  woff2: 'font/woff2',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  webm: 'video/webm',
}
const listeners = new Set()
const clients = new Map()
const studio = new Studio({
  hallOfFame: initialHistory,
  dbEnabled: Boolean(db),
  onSaveHallOfFame: (data) => {
    persistHistory(data)
    db?.saveHallOfFame(data)
  },
  onClearHistory: () => {
    persistHistory(null)
    db?.clearAll()
  },
  onRaceComplete: (summary) =>
    db?.recordRaceComplete({
      ...summary,
      weather: studio.graphics.weather,
      timeOfDay: studio.graphics.timeOfDay,
    }),
  onGiftReceived: (entry) =>
    db?.recordGift({
      ...entry,
      source: entry.external ? (desktop.state === 'connected' ? 'tikfinity' : 'relay') : 'sim',
    }),
  onPlayerActivity: (ev) => db?.recordPlayer(ev.player, { isComment: ev.isComment }),
  onDbEvent: (ev) => db?.recordEvent(ev),
})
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
  let stepped = false
  if (!studio.paused && r.phase !== 'idle') {
    remainder += Math.min((now - last) / 1000, 0.5)
    while (remainder >= DT) {
      setArena(r.arena)
      r.step()
      remainder -= DT
      stepped = true
    }
  }
  last = now
  const interval = studio.paused ? 250 : r.phase === 'race' ? 14 : (r.phase === 'results' || r.phase === 'podium') ? (r.replay ? 33 : 200) : 250
  if ((r.phase === 'race' && stepped) || now - sent >= interval || studio.events.length) {
    publish()
    sent = now
  }
}, 8)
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
    res.socket?.setNoDelay?.(true)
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
  if (req.method === 'GET' && path.startsWith('/api/')) {
    const query = new URL(req.url, 'http://localhost').searchParams
    const sendJson = (code, payload) => {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(payload))
    }
    if (!db) {
      const hof = studio.race.exportHallOfFame()
      return sendJson(200, {
        status: { enabled: false, ready: false },
        totals: { total_races: hof.round || 0, total_players: hof.records.length, human_players: hof.records.length, total_gifts: 0, total_coins: 0 },
        winners: hof.raceHistory || [],
        gifts: [],
        players: hof.records || [],
        arenas: [],
        giftSummary: [],
        events: [],
      })
    }
    try {
      await db.flush()
      if (path === '/api/overview') return sendJson(200, await db.getOverview())
      if (path === '/api/winners') return sendJson(200, { winners: await db.getWinners(query.get('limit')) })
      if (path === '/api/gifts') return sendJson(200, { gifts: await db.getGifts(query.get('limit'), query.get('playerId')) })
      if (path === '/api/players') return sendJson(200, { players: await db.getPlayers(query.get('limit')) })
      if (path === '/api/player') {
        const detail = await db.getPlayerDetail(query.get('id'))
        return detail ? sendJson(200, detail) : sendJson(404, { error: 'Pemain tidak ditemukan' })
      }
      if (path === '/api/events') return sendJson(200, { events: await db.getEvents(query.get('limit')) })
      return sendJson(404, { error: 'Endpoint tidak dikenal' })
    } catch (err) {
      return sendJson(500, { error: err.message })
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
        : /^(media\/|index\.html$|terms\.html$|privacy\.html$|site\.css$|site\.js$)/.test(page)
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
  db?.close().catch(() => {})
})
server.listen(port, '127.0.0.1', () => console.log('Skuterran berjalan di http://127.0.0.1:' + port))
