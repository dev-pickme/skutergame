import './style.css'
import {
  createIcons,
  Volume2,
  VolumeX,
  Pause,
  Play,
  Maximize,
  Minimize,
  Timer,
  Video,
  MessageCircle,
  Gift,
  Zap,
  UsersRound,
  Settings,
  MapPin,
  X,
  FlagTriangleRight,
  ChevronUp,
  ChevronDown,
  Check,
} from 'lucide'
import { applySnapshot, cameras as modes, defaults, sliders, validGraphics } from './session.js'
import { Race, isJoin, formatTime, gifts, DT, HZ, GRID_SECONDS } from './race.js'
import { LAP, arenaInfo } from './track.js'
import { createView } from './render.js'
import { RaceSound } from './sound.js'
import { showVote, mapProjection } from './vote.js'
import { MotionBuffer } from './motion.js'
const motion = new MotionBuffer()
const maxSpeed = Math.max(...Object.values(gifts).map(g => g.cap))

const $ = (id) => document.getElementById(id)
const icons = () =>
  createIcons({
    icons: {
      Volume2,
      VolumeX,
      Pause,
      Play,
      Maximize,
      Minimize,
      Timer,
      Video,
      MessageCircle,
      Gift,
      Zap,
      UsersRound,
      Settings,
      MapPin,
      X,
      FlagTriangleRight,
      ChevronUp,
      ChevronDown,
      Check,
    },
  })
const escape = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (v) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[v],
  )
const button = (id, icon, label, key) => {
  const el = $(id)
  el.innerHTML = '<i data-lucide="' + icon + '"></i>'
  icons()
  el.title = label + ' (' + key + ')'
  el.setAttribute('aria-label', label)
}
let race,
  view,
  paused = false,
  camera = 'Otomatis',
  selected = 'Rose',
  lastName = '',
  connected = false
let last = 0,
  lastHud = 0,
  acc = 0,
  stats = 0,
  frames = 0,
  fps = 0,
  delay,
  lastRows = ''
const audio = new RaceSound()
const tags = new Map()
const credit = (p) => p.credits.reduce((a, g) => a + g.count, 0)
const dialog = $('dialog'),
  fields = $('fields')
const broadcast = () => document.body.classList.contains('broadcast')
function toast(message) {
  $('toast').textContent = message
  $('toast').hidden = false
  clearTimeout(delay)
  delay = setTimeout(() => ($('toast').hidden = true), 2900)
}
function session(demo) {
  motion.reset()
  race = new Race(demo, { voting: !demo })
  if (demo && query.get('arena') === 'B') race.arena = 'B'
  lastRows = ''
  race.onEvent = (event, p) => {
    if (event === 'boost') audio.nos()
    if (event === 'countdown' && (p === 0 || p <= 3)) audio.beep(p)
    if (event === 'voteResult') {
      if (p.stage === 'arena') toast('Arena terpilih · ' + arenaInfo(p.choice).name)
      if (p.stage === 'lap') toast('LAP terpilih · ' + p.choice)
    }
    if (event === 'phase') {
      if (p === 'race') {
        audio.cue(960)
        audio.startRaceMusic()
      }
      if (p === 'podium') audio.cue(510)
    }
  }
}
const query = new URLSearchParams(location.search)
const overlay = location.pathname === '/overlay' || query.get('stream') === '1'
const shared = location.protocol !== 'file:' && query.get('demo') !== '1'
let studio, pending = Promise.resolve(), graphics = { ...defaults }
function command(action, value) {
  if (overlay) return
  if (!shared) {
    if (action === 'focus') race.focusId = value
    if (action === 'start') race.start()
    if (action === 'reset') {
      session(value === 'demo')
      pause(false, true)
      lastName = ''
    }
    return
  }
  pending = pending.then(async () => {
    const response = await fetch('/control', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, value }),
    })
    if (!response.ok) throw Error('HTTP ' + response.status)
  }).catch(() => toast('Perintah gagal. Periksa server lokal.'))
}
function input(e) {
  if (shared) return command('input', e)
  if (race.demo && (isJoin(e) || (e.type === 'gift' && !race.users.has(e.userId)))) session(false)
  const result = race.input(e)
  if (!result) return
  const [type, p, choice] = result
  if (race.riders.includes(p)) race.focusId = p.id
  notifyInput(type, p, choice)
}
function notifyInput(type, p, choice) {
  if (!p) return
  if (type === 'gift') toast(p.name + ' · ' + credit(p) + ' NOS dalam antrean')
  else if (type === 'waiting') toast(p.name + ' · Antrean ' + (race.wait.indexOf(p) + 1))
  else if (type === 'vote') toast(p.name + ' memilih ' + choice)
  else if (type === 'join') toast(p.name + ' masuk ke grid')
  else toast(p.name + ' sudah ikut balapan')
}
function monitor() {
  if ($('fps')) $('fps').textContent = fps + ' FPS · ' + $('view').width + ' × ' + $('view').height + ' piksel'
  const status = $('status').querySelector('span')
  const mode = !shared ? (race.demo ? 'DEMO' : 'OFFLINE') : !connected ? 'TERPUTUS'
    : race.demo ? 'DEMO' : !studio.live ? 'OFFLINE' : studio.desktop === 'connected' ? 'TIKFINITY'
    : studio.desktop !== 'off' ? 'MENUNGGU' : studio.lastEvent ? 'RELAI' : 'SIAP LIVE'
  status.textContent = mode + (connected ? ' · ' + studio.overlays + ' overlay' : '')
  if ($('monitor')) {
    if ($('source') && studio) {
      const active = studio.desktop !== 'off'
      $('source').value = active ? 'tikfinity' : studio.live ? 'live' : 'local'
      $('bridge').textContent = !connected ? 'Server lokal terputus.' : active ? ({
        connecting: 'Menghubungkan TikFinity Desktop…',
        waiting: 'TikFinity belum terhubung. Buka aplikasi Desktop di PC ini dan hubungkan akun LIVE. Mencoba ulang otomatis.',
        connected: 'TikFinity Desktop tersambung. Periksa event terakhir untuk memastikan data LIVE masuk.',
      })[studio.desktop] : studio.live ? 'Konektor eksternal dapat mengirim event ke /events.' : 'Hanya input simulasi dari admin.'
    }
    const info = studio?.lastEvent
    $('monitor').textContent = mode + ' · ' + race.riders.length + ' pembalap · ' + race.wait.length + ' di pit' +
      (shared ? ' · ' + (studio?.overlays || 0) + ' overlay terhubung' : '')
    if ($('activity')) $('activity').textContent = info ? 'Event terakhir · ' + info.type + ' · ' + new Date(info.at).toLocaleTimeString('id-ID')
      : 'Belum ada data dari konektor.'
  }
}
function relay() {
  if (!shared) return
  const source = new EventSource('/state?role=' + (overlay ? 'overlay' : 'admin'))
  source.onerror = () => {
    connected = false
    monitor()
    $('disconnect').hidden = false
  }
  source.onmessage = e => {
    const state = JSON.parse(e.data)
    if (studio?.id !== state.id) {
      session(state.race.demo)
      lastName = ''
    }
    connected = true
    $('disconnect').hidden = true
    const changed = studio?.desktop !== state.desktop || studio?.live !== state.live || studio?.overlays !== state.overlays
    studio = state
    applySnapshot(race, state.race)
    if (state.paused) motion.reset()
    else motion.push(race)
    if (paused !== state.paused) pause(state.paused, true)
    if (camera !== state.camera) setCamera(state.camera, true)
    if (!fields.querySelector('#quality') || !dialog.open) applyGraphics(state.graphics)
    for (const [type, data] of state.events) {
      if (type === 'input') notifyInput(data[0], race.users.get(data[1]), data[2])
      else race.onEvent(type, data)
    }
    if (changed || state.events.length) monitor()
  }
}
function modal(title, html, submit) {
  $('heading').textContent = title
  fields.onchange = null
  fields.innerHTML = html
  $('form').onsubmit = (e) => {
    e.preventDefault()
    if (submit?.(new FormData(e.target)) !== false) dialog.close()
  }
  $('choices').hidden = true
  if (!dialog.open) dialog.showModal()
  icons()
}
function comment() {
  const players = race.riders.filter(p => p.id === 'local:' + p.name.toLowerCase())
  modal(
    'Simulasi komentar',
    `
    <p>Hanya untuk sesi game ini. Komentar tidak dikirim ke TikTok.</p>
    <label>Nama penonton<input list="simPlayers" name="name" required autocomplete="off" maxlength="22" placeholder="Contoh: Rani" value="${escape(lastName)}"></label>
    <datalist id="simPlayers">${players.map(p => `<option value="${escape(p.name)}"></option>`).join('')}</datalist>
    <label>Komentar<input name="message" required maxlength="140" placeholder="Tulis komentar atau pilih di bawah" autocomplete="off"></label>
    <div class="quick-comments">${['!akubang', 'A', 'B', '3', '5', '10'].map(value =>
      `<button type="button" data-message="${value}">${value}</button>`).join('')}</div>
    <p id="simHint"></p>
    <button class="primary"><i data-lucide="message-circle"></i>Kirim komentar</button>`,
    (data) => {
      const name = data.get('name').trim()
      const message = data.get('message').trim()
      if (!name || !message) return false
      const userId = 'local:' + name.toLowerCase()
      const voting = race.voteStage && race.voteChoice(message, race.voteStage)
      const joined = race.riders.some(p => p.id === userId)
      if (message !== '!akubang' && !(voting && joined)) {
        toast(voting ? 'Daftarkan ' + name + ' dengan !akubang sebelum voting.' :
          name + ' · Komentar biasa, tanpa perubahan balapan.')
      }
      lastName = name
      audio.enable()
      input({
        type: 'comment',
        eventId: crypto.randomUUID(),
        userId,
        name,
        comment: message,
      })
    },
  )
  for (const button of fields.querySelectorAll('[data-message]')) {
    button.onclick = () => {
      const message = fields.querySelector('[name=message]')
      message.value = button.dataset.message
      message.focus()
    }
  }
  updateCommentOptions()
  fields.querySelector('input').select()
}
function updateCommentOptions() {
  const hint = $('simHint')
  if (!hint || hint.dataset.phase === race.phase) return
  hint.dataset.phase = race.phase
  const options = race.voteStage === 'arena' ? ['A', 'B'] : race.voteStage === 'lap' ? ['3', '5', '10'] : []
  for (const button of fields.querySelectorAll('[data-message]')) {
    button.hidden = button.dataset.message !== '!akubang' && !options.includes(button.dataset.message)
  }
  hint.textContent = 'Ketik !akubang untuk ikut. ' + (options.length
    ? 'Gunakan nama peserta simulasi untuk memilih ' + options.join(' / ') + '.'
    : 'Komentar biasa tidak mendaftarkan pemain.')
}
function sendGift() {
  const users = Array.from(race.users.values()).filter((p) => !p.cpu)
  const initial = race.focus?.cpu ? users[0] : race.focus
  modal(
    'Kirim Gift',
    `
    <p>Simulasi tanpa transaksi. Semakin besar Gift, semakin cepat dan lama NOS aktif.</p>
    <label>Pengirim<select name="sender">${users.map((p) => `<option value="${escape(p.id)}" ${p === initial ? 'selected' : ''}>#${p.number} · ${escape(p.name)}</option>`).join('')}
    <option value="">Penonton baru</option></select></label>
    <label id="newUser" hidden>Nama penonton<input name="name" maxlength="22" placeholder="Nama pengirim" autocomplete="off"></label>
    <div class="gift-options">${Object.entries(gifts)
      .map(
        ([g, d]) =>
          `<label><input type="radio" name="gift" value="${g}" ${selected === g ? 'checked' : ''}><b>${d.icon}</b>${g}<small>${d.seconds} dtk</small><small>${d.cap} km/jam</small></label>`,
      )
      .join('')}</div>
    <p id="giftDesc"></p>
    <button class="primary"><i data-lucide="zap"></i>Kirim Gift</button>`,
    (data) => {
      const id = data.get('sender'),
        name = data.get('name').trim()
      if (!id && !name) return false
      if (!id) lastName = name
      selected = data.get('gift')
      audio.enable()
      input({
        type: 'gift',
        eventId: crypto.randomUUID(),
        userId: id || 'local:' + name.toLowerCase(),
        name,
        gift: selected,
      })
    },
  )
  const sync = () => {
    const data = new FormData($('form')),
      p = race.users.get(data.get('sender')),
      g = data.get('gift')
    $('newUser').hidden = !!p
    $('newUser').querySelector('input').required = !p
    $('giftDesc').textContent =
      g +
      ' · ' +
      gifts[g].seconds + ' detik · ' + gifts[g].cap +
      ' km/jam · ' +
      (p ? 'Antrean NOS ' + credit(p) : 'Ketik !akubang untuk ikut setelah mengirim Gift.')
  }
  fields.onchange = sync
  sync()
}
function roster() {
  modal(
    'Daftar pembalap',
    '<p>Pilih pembalap untuk mengikuti kameranya.</p><div class="list">' +
      race.order
        .map(
          (p, i) =>
            `<button type="button" class="list-row" data-row="${i}"><b>${i + 1}</b>${escape(p.name)} <span>#${p.number}  ·  ${p.finish != null ? formatTime(p.finish) : Math.round(p.speed * 3.6) + ' km/jam'}</span></button>`,
        )
        .join('') +
      '</div>' +
      (race.wait.length
        ? '<p>Start berikutnya · ' + race.wait.map((p) => escape(p.name)).join(', ') + '</p>'
        : ''),
  )
  const frozen = [...race.order]
  fields.querySelectorAll('[data-row]').forEach(
    (el) =>
      (el.onclick = () => {
        command('focus', frozen[el.dataset.row].id)
        dialog.close()
      }),
  )
}
function applyGraphics(next) {
  if (Object.keys(defaults).every(k => graphics[k] === next[k])) return
  graphics = { ...next }
  view.setGraphics(graphics)
}
function settings() {
  const unit = key => key === 'fov' ? '°' : '%'
  modal('Pengaturan', `
    <div class="studio-links">
      <button type="button" class="secondary" id="monitorButton">Monitor sesi</button>
      <button id="stream" type="button" class="secondary">Pratinjau 9:16</button>
    </div>
    <label>Kualitas grafis<select id="quality">${['Auto', 'Tinggi', 'Hemat'].map(q =>
      `<option ${q === graphics.quality ? 'selected' : ''}>${q}</option>`).join('')}</select></label>
    <p id="fps">${fps} FPS · ${$('view').width} × ${$('view').height} piksel</p>
    ${Object.entries(sliders).map(([k, [label, min, max, step]]) =>
      `<label class="slider"><span>${label} <output id="${k}Value">${graphics[k]}${unit(k)}</output></span>
      <input type="range" id="${k}" min="${min}" max="${max}" step="${step}" value="${graphics[k]}"></label>`).join('')}
    <div class="toggles">${Object.entries({ shadows: 'Bayangan', reflections: 'Pantulan', blur: 'Blur gerak' })
      .map(([k, label]) => `<label><input type="checkbox" id="${k}" ${graphics[k] ? 'checked' : ''}>${label}</label>`).join('')}</div>
    <p>${shared ? 'Grafis berlaku untuk admin dan overlay.' : 'Grafis disimpan di browser ini.'} Mode Hemat menonaktifkan pantulan.</p>
    <div class="studio-links"><button type="button" class="secondary" id="restore">Grafis awal</button>
    <button type="button" class="primary" id="done">Selesai</button></div>`)
  $('monitorButton').onclick = showStatus
  $('stream').onclick = () => { dialog.close(); stream(true) }
  $('done').onclick = () => dialog.close()
  const change = next => {
    applyGraphics(next)
    if (shared) command('graphics', next)
    else try { localStorage.setItem('kilat.graphics', JSON.stringify(next)) } catch {}
  }
  $('restore').onclick = () => { change(defaults); settings() }
  for (const key of Object.keys(defaults)) {
    const input = $(key)
    input.oninput = () => {
      const value = input.type === 'checkbox' ? input.checked : input.type === 'range' ? input.valueAsNumber : input.value
      if (key in sliders) $(key + 'Value').textContent = value + unit(key)
      const next = { ...graphics, [key]: value }
      if (shared && input.type === 'range') applyGraphics(next)
      else change(next)
    }
    if (shared && input.type === 'range') input.onchange = () => change(graphics)
  }
}
function stream(on) {
  document.body.classList.toggle('broadcast', on)
  $('exitStream').hidden = !on || overlay
  view.resize()
}
function showStatus() {
  modal('Monitor sesi', `
    <p id="monitor"></p>
    ${shared ? `<p id="activity"></p>
      <label>Sumber komentar dan Gift<select id="source">
        <option value="local">Offline · Simulasi saja</option>
        <option value="live" ${studio?.live ? 'selected' : ''}>LIVE · Relai + simulasi</option>
        <option value="tikfinity">LIVE · TikFinity Desktop</option>
      </select></label>
      <p id="bridge"></p>
      <p>OBS Studio → Sources → + → Browser. Matikan Local file, isi URL berikut, lalu atur 1080 × 1920 dan 60 FPS.</p>
      <a class="overlay-link" href="/overlay" target="_blank" rel="noopener">Buka overlay 9:16 ↗</a>
      <input readonly aria-label="Alamat overlay OBS" value="${location.origin}/overlay" id="overlayURL"><button type="button" class="secondary" id="copyOBS">Salin URL OBS</button>`
      : '<p>Mode mandiri. Jalankan Jalankan.cmd dan buka /admin untuk berbagi balapan dengan overlay.</p>'}
    <button class="primary" type="button" id="newComment">Simulasikan komentar</button>
    <div class="studio-links"><button type="button" class="secondary" id="reset">Kosongkan sesi</button>
    <button type="button" class="secondary" id="demo">Mulai demo</button></div>`)
  monitor()
  if (shared) {
    $('source').onchange = e => command('source', e.target.value)
    $('copyOBS').onclick = async () => {
      try {
        await navigator.clipboard.writeText($('overlayURL').value)
        $('copyOBS').textContent = 'URL disalin'
      } catch {
        $('overlayURL').select()
        $('copyOBS').textContent = 'Tekan Ctrl+C'
      }
    }
    $('overlayURL').onclick = e => e.target.select()
  }
  $('newComment').onclick = comment
  for (const key of ['reset', 'demo']) $(key).onclick = () =>
    modal('Ganti sesi?', `<p>Semua pembalap, antrean, dan saldo NOS akan dihapus${shared ? ' di admin dan overlay' : ''}.</p>
      <button class="primary">${key === 'demo' ? 'Mulai demo' : 'Kosongkan sesi'}</button>`,
      () => command('reset', key))
}
function pause(on, synced = false) {
  if (shared && !synced) return command('pause', on)
  paused = on
  $('paused').hidden = !on
  button('pause', on ? 'play' : 'pause', on ? 'Lanjutkan' : 'Jeda', 'Spasi')
}
function setCamera(m, synced = false) {
  if (shared && !synced) return command('camera', m)
  view.setMode(m)
  camera = m
  $('camera').querySelector('span').textContent = m
  $('choices').hidden = true
}
function bind() {
  icons()
  $('close').onclick = () => dialog.close()
  dialog.onclose = () => {
    fields.onchange = null
  }
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close()
  }
  $('join').onclick = comment
  $('gift').onclick = sendGift
  $('more').onclick = roster
  $('settings').onclick = settings
  $('status').onclick = showStatus
  $('pause').onclick = () => pause(!paused)
  $('resume').onclick = () => pause(false)
  $('audio').onclick = async () => {
    await audio.toggle()
    button(
      'audio',
      audio.active ? 'volume-2' : 'volume-x',
      audio.active ? 'Matikan suara' : 'Aktifkan suara',
      'M',
    )
  }
  $('full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      toast('Layar penuh tidak tersedia')
    }
  }
  document.onfullscreenchange = () =>
    button(
      'full',
      document.fullscreenElement ? 'minimize' : 'maximize',
      document.fullscreenElement ? 'Keluar layar penuh' : 'Layar penuh',
      'F',
    )
  $('camera').onclick = () => {
    $('choices').hidden = !$('choices').hidden
    $('choices').innerHTML = modes
      .map(
        (m) =>
          `<button class="${m === camera ? 'on' : ''}">${m === camera ? '<i data-lucide="check"></i>' : ''}${m}</button>`,
      )
      .join('')
    icons()
    for (const el of $('choices').children) el.onclick = () => setCamera(el.textContent.trim())
  }
  const selectRider = (e) => {
    const el = e.target.closest('[data-idx]')
    if (el) command('focus', race.riders[Number(el.dataset.idx)].id)
  }
  $('rows').onpointerdown = selectRider
  $('rows').onclick = selectRider
  $('info').onclick = (e) => {
    if (e.target.closest('button')) {
      audio.enable()
      command('start')
    }
  }
  $('exitStream').onclick = () => { if (!overlay) stream(false) }
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.camera')) $('choices').hidden = true
  })
  document.addEventListener('keydown', (e) => {
    if (overlay || dialog.open || e.repeat) return
    if (e.key === 'Escape') {
      if (broadcast()) stream(false)
      else if (paused) pause(false)
      $('choices').hidden = true
    }
    if (e.code === 'Space') {
      e.preventDefault()
      pause(!paused)
    }
    if (e.key === 'm') $('audio').click()
    if (e.key === 'f') $('full').click()
    if (e.key === 'c') setCamera(modes[(modes.indexOf(camera) + 1) % modes.length])
    if (e.key.toLowerCase() === 'j' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault()
      comment()
    }
    if (e.key === 'g') sendGift()
  })
}
function gauge() {
  let html = ''
  for (let i = 0; i < 44; i++) {
    const angle = -122 + (i * 244) / 43
    html += `<path transform="rotate(${angle} 115 115)" d="M115 7v${i % 4 === 0 ? 16 : 11}" stroke-width="6" stroke="#ffffff55"/>`
  }
  $('segments').innerHTML = html
  $('bars').innerHTML = '<i></i>'.repeat(10)
}
const map = $('map').querySelector('canvas').getContext('2d')
let mapArena, mapPos
const mapBase = document.createElement('canvas')
mapBase.width = 520
mapBase.height = 296
function cacheMap() {
  mapArena = race.arena
  const project = mapProjection(mapArena)
  mapPos = d => {
    const [x, y] = project(d)
    return [32 + x * 2, 12 + y * 2]
  }
  const c = mapBase.getContext('2d')
  c.clearRect(0, 0, 520, 296)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.beginPath()
  for (let i = 0; i <= LAP; i += 2) c.lineTo(...mapPos(i))
  c.strokeStyle = '#10131fc2'
  c.lineWidth = 20
  c.stroke()
  c.strokeStyle = '#f3f5fa'
  c.lineWidth = 9
  c.stroke()
  const [x, y] = mapPos(0)
  for (let i = 0; i < 12; i++) {
    c.fillStyle = (i + Math.floor(i / 4)) % 2 ? '#131922' : 'white'
    c.fillRect(x - 12 + (i % 4) * 6, y - 28 + Math.floor(i / 4) * 6, 6, 6)
  }
}
function minimap() {
  if (race.arena !== mapArena) cacheMap()
  const c = map
  c.clearRect(0, 0, 520, 296)
  c.drawImage(mapBase, 0, 0)
  for (const p of [...race.riders].sort((a, b) => Number(a === race.focus) - Number(b === race.focus))) {
    const focus = p === race.focus
    c.beginPath()
    c.arc(...mapPos(p.d), focus ? 14 : 9, 0, Math.PI * 2)
    c.fillStyle = focus ? '#ffdf12' : p.color
    c.fill()
    c.strokeStyle = focus ? 'white' : '#161925'
    c.lineWidth = 4
    c.stroke()
  }
}
function labels({ models, cam, view: mode }) {
  const used = [],
    shown = new Set(),
    w = $('game').clientWidth,
    h = $('game').clientHeight
  const helmets = []
  for (const p of race.riders) {
    const m = models.get(p)
    if (!m?.root.visible) continue
    const top = m.tag.clone().project(cam)
    const foot = m.root.position.clone().project(cam)
    const height = (top.y - foot.y) * h * 0.5
    helmets.push({ x: (top.x + 1) * 0.5 * w, y: (1 - top.y) * 0.5 * h, height, z: top.z })
  }
  const board = $('standing'),
    mapBox = $('map')
  const order = [...race.riders].sort(
    (a, b) =>
      (b === race.focus) - (a === race.focus) ||
      (b.pulse > race.now) - (a.pulse > race.now) ||
      Math.abs(a.d - race.focus.d) - Math.abs(b.d - race.focus.d),
  )
  for (const p of order) {
    const m = models.get(p)
    if (!m?.root.visible || mode === 'Finis' || race.phase === 'podium') continue
    const t = m.tag.clone().project(cam)
    if (t.z > 1 || t.z < 0 || Math.abs(t.x) > 0.91 || Math.abs(t.y) > 0.82) continue
    const x = (t.x + 1) * 0.5 * w,
      y = (1 - t.y) * 0.5 * h - 9,
      focus = p === race.focus
    if (!focus) {
      const blocked = helmets.some(
        (a) =>
          a.z < t.z && Math.abs(a.x - x) < a.height * 0.16 + 37 && y > a.y - 4 && y < a.y + a.height * 0.81,
      )
      if (
        blocked ||
        used.some((a) => Math.abs(a.x - x) < w * 0.075 + 38 && Math.abs(a.y - y) < h * 0.034 + 8) ||
        used.length > 4
      )
        continue
      if (y < board.offsetTop + board.offsetHeight + 24 && x < board.offsetLeft + board.offsetWidth + 44)
        continue
      if (y < mapBox.offsetTop + mapBox.offsetHeight + 23 && x > mapBox.offsetLeft - 40) continue
    }
    used.push({ x, y })
    shown.add(p)
    let el = tags.get(p)
    if (!el) {
      el = document.createElement('div')
      $('tags').append(el)
      tags.set(p, el)
    }
    el.className = 'tag' + (focus ? ' focus' : '') + (p.pulse > race.now ? ' pulse' : '')
    el.style.cssText = `left:${x}px;top:${y}px;--color:${focus ? '#ffdf12' : p.color};--nos:${gifts[p.nos]?.color || 'white'}`
    const content = `<b>${String(p.number).padStart(2, '0')}</b><span>${escape(p.name)}</span>${p.nos ? '<em>ϟ ' + (p.remain / HZ).toFixed(1) + 's' + (credit(p) ? ' +' + credit(p) : '') + '</em>' : ''}`
    if (el.last !== content) {
      el.innerHTML = content
      el.last = content
    }
  }
  for (const [p, el] of tags)
    if (!shown.has(p)) {
      el.remove()
      tags.delete(p)
    }
}
function panel(id, html) {
  const el = $(id)
  el.hidden = !html
  if (el.dataset.markup !== html) {
    el.innerHTML = html
    el.dataset.markup = html
  }
}
function hud() {
  const p = race.focus,
    leader = race.order[0],
    phase = race.phase
  const victory = phase === 'podium' && !race.replay
  $('joinHint').hidden = phase === 'idle' || phase === 'podium'
  $('standing').hidden = !p || victory
  $('gauge').hidden = !p || phase === 'podium'
  $('map').hidden = victory || Boolean(race.voteStage)
  $('game').classList.toggle('voting', Boolean(race.voteStage))
  $('game').classList.toggle('idle', phase === 'idle')
  $('game').classList.toggle('victory', victory)
  $('total').textContent = race.riders.length
  $('lap').textContent = race.voteStage ? '–' : leader ? Math.max(1, Math.min(race.laps, Math.floor(leader.d / LAP) + 1)) : 1
  $('lapTotal').textContent = race.voteStage ? '' : '/' + race.laps
  $('arenaName').textContent = arenaInfo(race.arena).name
  $('timer').textContent = formatTime(race.first ?? race.time)
  const rows = race.order
    .map((q, n) => {
      const gap =
        phase === 'lights' || phase === 'grid' || phase === 'arenaVote' || phase === 'lapVote'
          ? '#' + q.number
          : n === 0
            ? 'P1'
            : q.finish != null
              ? '+' + (q.finish - leader.finish).toFixed(2)
              : phase === 'podium'
                ? 'DNF'
                : '+' +
                  (
                    (leader.d - q.d) / Math.max(1, leader.speed) +
                    (leader.finish ? race.time - leader.finish : 0)
                  ).toFixed(2)
      return `<button title="Ikuti ${escape(q.name)}" data-idx="${q.idx}" class="row ${q === p ? 'picked' : ''}"><b>${n + 1}</b><i style="--color:${q.color}"></i><span class="who">${escape(q.name)}</span>${q.nos ? 'ϟ' : ''}<span class="gap">${gap}</span></button>`
    })
    .join('')
  if (rows !== lastRows) {
    $('rows').style.setProperty('--count', Math.max(1, race.order.length))
    $('rows').innerHTML = rows
    lastRows = rows
  }
  const speed = Math.round((p?.speed || 0) * 3.6)
  $('speed').textContent = speed
  Array.from($('segments').children).forEach((s, i) =>
    s.setAttribute('stroke', i < (speed / maxSpeed) * 44 ? (i > 37 ? '#ff642b' : '#ffdf12') : '#ffffff55'),
  )
  $('nos').textContent = p?.nos ? (p.remain / HZ).toFixed(1) + 's' : p && credit(p) ? '×' + credit(p) : ''
  for (const [i, b] of Array.from($('bars').children).entries())
    b.style.background = p?.nos && i < 10 * p.remain / (HZ * gifts[p.nos].seconds) ? gifts[p.nos].color : ''
  if (!broadcast()) minimap()
  showVote($('vote'), race)
  if (dialog.open) updateCommentOptions()
  panel(
    'info',
    phase === 'grid'
      ? `Grid <b>${race.riders.length}/16</b> · mulai dalam <b>${Math.max(0, Math.ceil(GRID_SECONDS - race.elapsed))} dtk</b> <button>Mulai sekarang</button>`
      : phase === 'idle'
        ? 'Ketik <b>!akubang</b> untuk ikut balapan'
        : race.replay
          ? 'Putar ulang · Finis'
          : '',
  )
  panel(
    'banner',
    phase === 'grid'
      ? `<strong>START DALAM</strong> <b>${Math.max(0, Math.ceil(GRID_SECONDS - race.elapsed))}</b>`
      : phase === 'lights'
        ? `<strong>${race.countdown > 0 ? race.countdown : 'GO!'}</strong>`
      : phase === 'race' && race.elapsed < 0.8 && race.time < 1
        ? 'MULAI!'
        : '',
  )
  panel(
    'line',
    phase === 'race' && race.first != null ? 'Finis · ' + Math.ceil(race.first + 15 - race.time) + ' dtk' : '',
  )
  const pit = race.wait.at(-1)
  panel(
    'waiting',
    pit ? '<b>PIT #' + race.wait.length + '</b> · ' + escape(pit.name) + '<br>Start berikutnya' : '',
  )
  panel(
    'podium',
    victory
      ? `<h2>Hasil balapan</h2><div class="results">${[1, 0, 2]
          .map((i) => {
            const q = race.order[i]
            return q
              ? `<div><b>${i + 1}</b><strong>${escape(q.name)}</strong><span>${q.finish == null ? 'DNF' : i ? '+' + (q.finish - leader.finish).toFixed(3) : formatTime(q.finish)}</span></div>`
              : ''
          })
          .join('')}</div><p>Ronde berikutnya · ${Math.ceil(8 - race.elapsed)} dtk</p>`
      : '',
  )
  if ($('fps')) $('fps').textContent = fps + ' FPS · ' + $('view').width + ' × ' + $('view').height + ' piksel'
  audio.update(p, race, paused)
}
function tick(ms) {
  const dt = last ? Math.max(0, (ms - last) / 1000) : 0
  last = ms
  if (!shared && !paused) acc += Math.min(dt, 0.5)
  while (acc >= DT - 1e-9) {
    race.step()
    motion.push(race)
    acc -= DT
  }
  frames++
  if (ms - stats > 2200) {
    fps = Math.round((frames * 1000) / (ms - stats))
    if (stats && !paused) view.adapt(fps)
    frames = 0
    monitor()
    stats = ms
  }
  const poses = paused ? null : motion.sample(race, dt, shared ? 0.075 : DT)
  const image = view.draw(race, paused ? 0 : dt, poses)
  labels(image)
  if (ms - lastHud >= 1000 / 30 || !lastHud) {
    lastHud = ms
    hud()
  }
  $('loading').hidden = true
  requestAnimationFrame(tick)
}
async function main() {
  await Promise.all(
    [
      'italic 900 48px Barlow',
      'italic 900 48px "Barlow Condensed"',
      'italic 800 24px Barlow',
      '700 16px Barlow',
    ].map((f) => document.fonts.load(f)),
  )
  view = await createView($('view'))
  session(!shared)
  if (!shared) {
    try {
      const pref = JSON.parse(localStorage.getItem('kilat.graphics'))
      if (validGraphics(pref)) applyGraphics(pref)
    } catch {}
  }
  monitor()
  bind()
  gauge()
  if (overlay) {
    document.body.classList.add('overlay')
    stream(true)
  }
  relay()
  document.addEventListener('visibilitychange', () => {
    last = 0
    stats = 0
    frames = 0
  })
  requestAnimationFrame(tick)
}
main().catch((err) => {
  console.error(err)
  $('loading').querySelector('p').textContent =
    'Gagal memuat. Pastikan WebGL 2 aktif, lalu muat ulang. ' + err.message
})
