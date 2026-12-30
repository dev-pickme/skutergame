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
  Database,
  RefreshCw,
  ArrowLeft,
  Search,
} from 'lucide'
import {
  applySnapshot,
  cameras as modes,
  colorGrades,
  defaults,
  normalizeGraphics,
  qualityPresets,
  sliders,
  timeModes,
  validGraphics,
  weatherModes,
} from './session.js'
import { Race, isJoin, formatTime, gifts, giftTiers, DT, HZ, GRID_SECONDS, RESULTS_SECONDS } from './race.js'
import { arenaLap, mod, arenaInfo, arenaIds } from './track.js'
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
      Database,
      RefreshCw,
      ArrowLeft,
      Search,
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
  lastRows = '',
  lastHudPhase = '',
  preloadTimer = 0,
  preloadHideTimer = 0,
  pfCapturedKey = '',
  pfImageUrl = '',
  pfWaitFrames = 0
const audio = new RaceSound()
let audioIcon = false
const syncAudio = () => {
  audioIcon = audio.active
  button(
    'audio',
    audio.active ? 'volume-2' : 'volume-x',
    audio.active ? 'Matikan suara' : 'Aktifkan suara',
    'M',
  )
}
const unlockAudio = async () => {
  if (!audio.wanted || audio.active) return
  await audio.enable()
  syncAudio()
  if (audio.active && race?.phase === 'race') audio.startRaceMusic()
}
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
function loadLocalHallOfFame() {
  try {
    const raw = localStorage.getItem('kilat.hallOfFame')
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}
function saveLocalHallOfFame(data) {
  try {
    if (data) localStorage.setItem('kilat.hallOfFame', JSON.stringify(data))
    else localStorage.removeItem('kilat.hallOfFame')
  } catch {}
}
function session(demo) {
  motion.reset()
  const initArena = query.get('arena') || 'A'
  race = new Race(demo, { voting: !demo, arena: initArena })
  if (!demo && !shared) {
    const saved = loadLocalHallOfFame()
    if (saved) race.importHallOfFame(saved)
  }
  lastRows = ''
  pfCapturedKey = ''
  pfImageUrl = ''
  race.onEvent = (event, p) => {
    if (event === 'boost') audio.nos()
    if (event === 'camera') setCamera(p, true)
    if (event === 'countdown' && (p === 0 || p <= 3)) audio.beep(p)
    if (event === 'voteResult') {
      toast(p.stage === 'arena' ? 'Arena terpilih · ' + arenaInfo(p.choice).name : 'LAP terpilih · ' + p.choice + ' LAP')
    }
    if (event === 'hallOfFame' && !shared && !race.demo) saveLocalHallOfFame(p)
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
    if (action === 'focus' && race.canSpectate(value)) {
      race.focusId = value
      const target = race.users.get(value)
      if (target) target.pulse = race.now + 1.4
      race.autoLockUntil = race.now + 6
    }
    if (action === 'start') race.start()
    if (action === 'arena' && arenaIds.includes(value)) {
      if (race.setArenaChoice(value)) {
        motion.reset()
        lastRows = ''
        toast('Arena: ' + arenaInfo(value).name)
      }
    }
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
  }).catch(() => toast(action === 'arena'
    ? 'Gagal memuat arena — tutup & jalankan ulang Jalankan.cmd jika server versi lama masih aktif.'
    : 'Perintah gagal. Periksa server lokal.'))
}
function input(e) {
  if (shared) return command('input', e)
  if (race.demo && (isJoin(e) || (e.type === 'gift' && !race.users.has(e.userId)))) session(false)
  const result = race.input(e)
  if (!result) return
  const [type, p, choice] = result
  if (race.riders.includes(p) && (race.phase !== 'race' || race.canSpectate(p.id))) race.focusId = p.id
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
    if ($('dbMonitor')) {
      $('dbMonitor').textContent = studio?.db
        ? 'PostgreSQL Neon · Aktif (pemenang, gift, pemain & event tersimpan)'
        : 'PostgreSQL Neon · Nonaktif / mode lokal'
    }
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
      if (state.graphics && !('colorGrade' in state.graphics)) {
        toast('Server lokal versi lama masih aktif — tutup & jalankan ulang Jalankan.cmd.')
      }
    }
    if (studio?.race?.arena && studio.race.arena !== state.race.arena) motion.reset()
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
function modal(title, html, submit, options = {}) {
  $('heading').textContent = title
  dialog.classList.toggle('dialog-wide', Boolean(options.wide))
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
      unlockAudio()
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
  const groupsHtml = giftTiers
    .map((tier) => {
      const items = Object.entries(gifts).filter(([, d]) => d.tierId === tier.id)
      if (!items.length) return ''
      return `<div class="gift-tier">
        <div class="gift-tier-head"><span style="--tc:${tier.color}">${tier.label}</span><small>${tier.seconds} dtk · ${tier.cap} km/j</small></div>
        <div class="gift-options">${items
          .map(
            ([g, d]) =>
              `<label title="${escape(d.label)} · ${d.coins} koin"><input type="radio" name="gift" value="${escape(g)}" ${selected === g ? 'checked' : ''}><b>${d.icon}</b><span>${escape(d.label)}</span><small>${d.coins} koin</small></label>`,
          )
          .join('')}</div>
      </div>`
    })
    .join('')
  modal(
    'Kirim Gift',
    `
    <p>Simulasi tanpa transaksi. Semakin tinggi koin Gift, semakin cepat dan lama NOS aktif.</p>
    <label>Pengirim<select name="sender">${users.map((p) => `<option value="${escape(p.id)}" ${p === initial ? 'selected' : ''}>#${p.number} · ${escape(p.name)}</option>`).join('')}
    <option value="">Penonton baru</option></select></label>
    <label id="newUser" hidden>Nama penonton<input name="name" maxlength="22" placeholder="Nama pengirim" autocomplete="off"></label>
    <div class="gift-catalog">${groupsHtml}</div>
    <p id="giftDesc"></p>
    <button class="primary"><i data-lucide="zap"></i>Kirim Gift</button>`,
    (data) => {
      const id = data.get('sender'),
        name = data.get('name').trim()
      if (!id && !name) return false
      if (!id) lastName = name
      selected = data.get('gift')
      unlockAudio()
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
      g = data.get('gift') || 'Rose',
      info = gifts[g] || gifts.Rose
    $('newUser').hidden = !!p
    $('newUser').querySelector('input').required = !p
    $('giftDesc').textContent =
      `${info.icon} ${info.label} (${info.coins} koin) · ${info.seconds} detik · ${info.cap} km/jam · ` +
      (p ? 'Antrean NOS ' + credit(p) : 'Ketik !akubang untuk ikut setelah mengirim Gift.')
  }
  fields.onchange = sync
  sync()
}
function roster() {
  modal(
    'Daftar pembalap',
    '<p>Pilih pembalap yang masih berlomba untuk mengikuti kameranya.</p><div class="list">' +
      race.order
        .map(
          (p, i) =>
            `<button type="button" class="list-row" data-row="${i}" ${p.finish != null ? 'disabled title="Sudah finis"' : ''}><b>${i + 1}</b>${escape(p.name)} <span>#${p.number}  ·  ${p.finish != null ? formatTime(p.finish) : Math.round(p.speed * 3.6) + ' km/jam'}</span></button>`,
        )
        .join('') +
      '</div>' +
      (race.wait.length
        ? '<p>Start berikutnya · ' + race.wait.map((p) => escape(p.name)).join(', ') + '</p>'
        : ''),
  )
  const frozen = [...race.order]
  fields.querySelectorAll('[data-row]:not(:disabled)').forEach(
    (el) =>
      (el.onclick = () => {
        command('focus', frozen[el.dataset.row].id)
        dialog.close()
      }),
  )
}
function applyGraphics(next) {
  const merged = normalizeGraphics(next)
  if (Object.keys(defaults).every(k => graphics[k] === merged[k])) return
  graphics = merged
  view.setGraphics(graphics)
}
function settings() {
  const unit = key => key === 'fov' ? '°' : '%'
  modal('Pengaturan', `
    <div class="studio-links">
      <button type="button" class="secondary" id="monitorButton">Monitor sesi</button>
      <button id="stream" type="button" class="secondary">Pratinjau 9:16</button>
      <button id="dbHistorySettings" type="button" class="secondary" ${shared ? '' : 'disabled title="Aktifkan mode server /admin"'}>Database</button>
    </div>
    <label>Arena sirkuit<select id="arenaSelect">${arenaIds.map(id => {
      const info = arenaInfo(id)
      return `<option value="${id}" ${id === race.arena ? 'selected' : ''}>${id} · ${info.name} (${info.length} m)</option>`
    }).join('')}</select></label>
    <div class="studio-links">
      <label>Kualitas grafis<select id="quality">${qualityPresets.map(([id, label]) =>
        `<option value="${id}" ${id === graphics.quality ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <label>Color Grade<select id="colorGrade">${colorGrades.map(([id, label]) =>
        `<option value="${id}" ${id === graphics.colorGrade ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
    </div>
    <div class="studio-links">
      <label>Waktu<select id="timeOfDay">${timeModes.map(t =>
        `<option value="${t}" ${t === graphics.timeOfDay ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Cuaca<select id="weather">${weatherModes.map(w =>
        `<option value="${w}" ${w === graphics.weather ? 'selected' : ''}>${w}</option>`).join('')}</select></label>
    </div>
    <p id="fps">${fps} FPS · ${$('view').width} × ${$('view').height} piksel</p>
    ${Object.entries(sliders).map(([k, [label, min, max, step]]) =>
      `<label class="slider"><span>${label} <output id="${k}Value">${graphics[k]}${unit(k)}</output></span>
      <input type="range" id="${k}" min="${min}" max="${max}" step="${step}" value="${graphics[k]}"></label>`).join('')}
    <div class="toggles">${Object.entries({
      shadows: 'Bayangan',
      reflections: 'Refleksi SSR',
      ao: 'AO & Volumetrik',
      dof: 'Depth of Field',
      blur: 'Blur gerak',
    })
      .map(([k, label]) => `<label><input type="checkbox" id="${k}" ${graphics[k] ? 'checked' : ''}>${label}</label>`).join('')}</div>
    <p>${shared ? 'Grafis berlaku untuk admin dan overlay.' : 'Grafis disimpan di browser ini.'} Mode Low (Hemat) menonaktifkan SSR, AO, dan DOF.</p>
    <div class="studio-links"><button type="button" class="secondary" id="restore">Grafis awal</button>
    <button type="button" class="primary" id="done">Selesai</button></div>`)
  $('monitorButton').onclick = showStatus
  $('stream').onclick = () => { dialog.close(); stream(true) }
  if (shared) $('dbHistorySettings').onclick = () => openDbModal()
  $('done').onclick = () => dialog.close()
  $('arenaSelect').onchange = (e) => {
    command('arena', e.target.value)
    toast('Arena: ' + arenaInfo(e.target.value).name)
  }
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
      <p id="dbMonitor" class="db-inline-status"></p>
      <label>Sumber komentar dan Gift<select id="source">
        <option value="local">Offline · Simulasi saja</option>
        <option value="live" ${studio?.live ? 'selected' : ''}>LIVE · Relai + simulasi</option>
        <option value="tikfinity">LIVE · TikFinity Desktop</option>
      </select></label>
      <p id="bridge"></p>
      <p>OBS Studio → Sources → + → Browser. Matikan Local file, isi URL berikut, lalu atur 1080 × 1920 dan 60 FPS.</p>
      <a class="overlay-link" href="/overlay" target="_blank" rel="noopener">Buka overlay 9:16 ↗</a>
      <div class="studio-links">
        <input readonly aria-label="Alamat overlay OBS" value="${location.origin}/overlay" id="overlayURL">
        <button type="button" class="secondary" id="copyOBS">Salin URL OBS</button>
      </div>
      <button type="button" class="secondary" id="dbHistory"><i data-lucide="database"></i>Database &amp; Riwayat (Neon)</button>`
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
    $('dbHistory').onclick = () => openDbModal()
  }
  $('newComment').onclick = comment
  for (const key of ['reset', 'demo']) $(key).onclick = () =>
    modal('Ganti sesi?', `<p>Semua pembalap, antrean, dan saldo NOS akan dihapus${shared ? ' di admin dan overlay' : ''}.</p>
      <button class="primary">${key === 'demo' ? 'Mulai demo' : 'Kosongkan sesi'}</button>`,
      () => command('reset', key))
}
const dbNum = new Intl.NumberFormat('id-ID')
function formatStamp(value) {
  if (!value) return '–'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '–'
  return date.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}
function formatEventDetail(detail) {
  if (!detail || typeof detail !== 'object') return '–'
  if (detail.text) return String(detail.text)
  const parts = Object.entries(detail)
    .filter(([, v]) => v != null && v !== '')
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`)
  return parts.length ? parts.join(' · ') : '–'
}
function openDbModal(initialTab = 'winners', initialPlayerId = null) {
  if (!shared) {
    toast('Database hanya tersedia pada mode server /admin')
    return
  }
  modal(
    'Database & Riwayat (Neon)',
    `<div class="db-shell">
      <div class="db-toolbar">
        <div class="db-tabs" role="tablist">
          <button type="button" class="db-tab" data-tab="winners">Pemenang</button>
          <button type="button" class="db-tab" data-tab="gifts">History Gift</button>
          <button type="button" class="db-tab" data-tab="players">Player Detail</button>
          <button type="button" class="db-tab" data-tab="other">Data Lainnya</button>
        </div>
        <div class="db-actions">
          <span id="dbConnBadge" class="db-badge">Memuat…</span>
          <button type="button" class="secondary db-refresh" id="dbRefresh" title="Muat ulang dari PostgreSQL Neon"><i data-lucide="refresh-cw"></i>Muat ulang</button>
        </div>
      </div>
      <div id="dbContent" class="db-content"><div class="db-loading">Mengambil data dari PostgreSQL Neon…</div></div>
    </div>`,
    null,
    { wide: true },
  )
  const state = {
    tab: initialPlayerId ? 'players' : initialTab,
    playerId: initialPlayerId,
    search: '',
    playerFilter: 'all',
    expandedRaceId: null,
    cache: { playerDetails: {} },
  }
  const alive = () => Boolean(dialog.open && fields.querySelector('.db-shell'))
  const fetchJson = async (url) => {
    const res = await fetch(url)
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
    return data
  }
  const syncTabs = () => {
    for (const btn of fields.querySelectorAll('.db-tab')) {
      btn.classList.toggle('is-active', btn.dataset.tab === state.tab)
    }
  }
  const updateConnBadge = (status) => {
    const badge = $('dbConnBadge')
    if (!badge || !status) return
    badge.className = 'db-badge ' + (status.ready ? 'ok' : status.enabled ? 'warn' : 'off')
    badge.textContent = status.ready ? 'Neon · Terhubung' : status.enabled ? 'Neon · Menunggu' : 'DB Nonaktif'
    if (status.lastError) badge.title = status.lastError
  }
  const loadTab = async (force = false) => {
    if (!alive()) return
    syncTabs()
    const host = $('dbContent')
    if (!host) return
    if (force) {
      state.cache = { playerDetails: {} }
    }
    host.innerHTML = '<div class="db-loading">Mengambil data dari PostgreSQL Neon…</div>'
    try {
      if (!state.cache.overview) {
        state.cache.overview = await fetchJson('/api/overview')
        if (!alive()) return
        updateConnBadge(state.cache.overview.status)
      }
      if (state.tab === 'winners') {
        if (!state.cache.winners) state.cache.winners = await fetchJson('/api/winners?limit=50')
      } else if (state.tab === 'gifts') {
        if (!state.cache.gifts) state.cache.gifts = await fetchJson('/api/gifts?limit=120')
      } else if (state.tab === 'players') {
        if (state.playerId) {
          if (!state.cache.playerDetails[state.playerId]) {
            state.cache.playerDetails[state.playerId] = await fetchJson(
              '/api/player?id=' + encodeURIComponent(state.playerId),
            )
          }
        } else if (!state.cache.players) {
          state.cache.players = await fetchJson('/api/players?limit=120')
        }
      } else if (state.tab === 'other') {
        if (!state.cache.events) state.cache.events = await fetchJson('/api/events?limit=80')
      }
      if (!alive()) return
      renderContent()
    } catch (err) {
      if (!alive()) return
      host.innerHTML = `<div class="db-error">Gagal memuat database: ${escape(err.message || err)}</div>`
    }
  }
  const renderPlayerLink = (id, name, color = '#37BD6B', number = null) => {
    if (!id) return `<span class="db-who"><i style="--color:${escape(color)}"></i><strong>${escape(name || '–')}</strong></span>`
    return `<button type="button" class="db-link" data-player-id="${escape(id)}"><i style="--color:${escape(color)}"></i>${number != null ? `<em>#${String(number).padStart(2, '0')}</em>` : ''}<strong>${escape(name || id)}</strong></button>`
  }
  const renderContent = () => {
    const host = $('dbContent')
    if (!host) return
    const ov = state.cache.overview || {}
    const totals = ov.totals || {}

    if (state.tab === 'winners') {
      const winners = state.cache.winners?.winners || []
      if (!winners.length) {
        host.innerHTML = '<div class="db-empty">Belum ada riwayat pemenang balapan tersimpan di PostgreSQL.</div>'
        return
      }
      host.innerHTML = `
        <div class="db-kpis db-kpis-compact">
          <div><small>Total Balapan</small><b>${dbNum.format(Number(totals.total_races) || winners.length)}</b></div>
          <div><small>Photo Finish</small><b>${dbNum.format(winners.filter((r) => r.is_photo_finish).length)}</b></div>
          <div><small>Streak Tertinggi</small><b>${Math.max(1, ...winners.map((r) => Number(r.winner_streak) || 1))}×</b></div>
        </div>
        <div class="db-table-wrap">
          <table class="db-table">
            <thead><tr><th>Ronde</th><th>Juara</th><th>Waktu</th><th>Arena</th><th>Runner-up</th><th>Klasemen</th><th>Selesai</th></tr></thead>
            <tbody>
              ${winners
                .map((r) => {
                  const standings = Array.isArray(r.standings) ? r.standings : []
                  const expanded = state.expandedRaceId != null && String(state.expandedRaceId) === String(r.id)
                  const gapLabel = r.gap_ms != null ? `+${(Number(r.gap_ms) / 1000).toFixed(3)}s` : '–'
                  return `
                    <tr>
                      <td><b>#${r.round_no}</b></td>
                      <td>${renderPlayerLink(r.winner_id, r.winner_name, r.winner_color || '#37BD6B', r.winner_number)}
                        ${Number(r.winner_streak) > 1 ? `<span class="db-pill gold">${r.winner_streak}× beruntun</span>` : ''}
                        ${r.is_photo_finish ? '<span class="db-pill pink">PHOTO</span>' : ''}
                      </td>
                      <td class="num">${r.winner_finish_sec != null ? formatTime(Number(r.winner_finish_sec)) : '–'}</td>
                      <td><span>${escape(r.arena_name || r.arena_id)}</span><small class="db-sub">${r.laps} lap · ${r.player_count} pembalap</small></td>
                      <td>${r.runner_up_name ? `<span>${escape(r.runner_up_name)}</span><small class="db-sub">${gapLabel}</small>` : '–'}</td>
                      <td><button type="button" class="db-mini-btn" data-expand-race="${r.id}">${expanded ? 'Tutup' : `Lihat (${standings.length})`}</button></td>
                      <td class="db-sub">${formatStamp(r.finished_at)}</td>
                    </tr>
                    ${
                      expanded
                        ? `<tr class="db-subrow"><td colspan="7">
                            <div class="db-standings">
                              ${standings
                                .map(
                                  (st) => `<div class="db-st-item">
                                    <b>#${st.rank_pos}</b>
                                    ${renderPlayerLink(st.player_id, st.player_name, st.avatar_color, st.rider_number)}
                                    <span class="num">${st.finish_sec != null ? formatTime(Number(st.finish_sec)) : 'DNF'}</span>
                                    <small>${st.top_speed_kmh ? `${Math.round(Number(st.top_speed_kmh))} km/j` : ''}${Number(st.crashes) ? ` · ${st.crashes}× crash` : ''}</small>
                                  </div>`,
                                )
                                .join('')}
                            </div>
                          </td></tr>`
                        : ''
                    }`
                })
                .join('')}
            </tbody>
          </table>
        </div>`
    } else if (state.tab === 'gifts') {
      const giftsRows = state.cache.gifts?.gifts || []
      const q = state.search.trim().toLowerCase()
      const filtered = q
        ? giftsRows.filter((g) =>
            [g.player_name, g.username, g.gift_label, g.gift_key, g.source].some((v) =>
              String(v || '').toLowerCase().includes(q),
            ),
          )
        : giftsRows
      const sumCoins = filtered.reduce((acc, g) => acc + Number(g.total_coins || 0), 0)
      host.innerHTML = `
        <div class="db-filter-row">
          <div class="db-search"><i data-lucide="search"></i><input id="dbSearchInput" value="${escape(state.search)}" placeholder="Cari pengirim / @username / nama gift…"></div>
          <span class="db-count-pill">${filtered.length} transaksi · ${dbNum.format(sumCoins)} koin</span>
        </div>
        ${
          filtered.length
            ? `<div class="db-table-wrap"><table class="db-table">
                <thead><tr><th>Waktu</th><th>Pengirim</th><th>Gift</th><th class="num">Qty</th><th class="num">Total Koin</th><th>Efek NOS</th><th>Arena / Sumber</th></tr></thead>
                <tbody>
                  ${filtered
                    .map((g) => {
                      const info = gifts[g.gift_key] || {}
                      return `<tr>
                        <td class="db-sub">${formatStamp(g.created_at)}</td>
                        <td>${renderPlayerLink(g.player_id, g.player_name || g.username)}${g.username ? `<small class="db-sub">@${escape(g.username)}</small>` : ''}</td>
                        <td><span class="db-gift-cell"><b>${escape(info.icon || '🎁')}</b><span>${escape(g.gift_label || g.gift_key)}</span></span></td>
                        <td class="num">${g.count}×</td>
                        <td class="num gold"><b>${dbNum.format(Number(g.total_coins) || 0)}</b></td>
                        <td class="db-sub">${g.nos_seconds} dtk · ${g.nos_cap_kmh} km/j</td>
                        <td><span>Arena ${escape(g.arena_id || '–')}</span><small class="db-sub">${escape(g.source || 'sim')}${g.round_no ? ` · R${g.round_no}` : ''}</small></td>
                      </tr>`
                    })
                    .join('')}
                </tbody>
              </table></div>`
            : '<div class="db-empty">Belum ada riwayat gift yang cocok.</div>'
        }`
    } else if (state.tab === 'players') {
      if (state.playerId) {
        const detail = state.cache.playerDetails[state.playerId]
        if (!detail?.player) {
          host.innerHTML = `
            <button type="button" class="secondary db-back" id="dbPlayerBack"><i data-lucide="arrow-left"></i>Kembali ke daftar pemain</button>
            <div class="db-empty">Data pembalap tidak ditemukan.</div>`
        } else {
          const p = detail.player
          const racesList = detail.races || []
          const giftsList = detail.gifts || []
          const eventsList = detail.events || []
          host.innerHTML = `
            <div class="db-detail-head">
              <button type="button" class="secondary db-back" id="dbPlayerBack"><i data-lucide="arrow-left"></i>Semua Pembalap</button>
              <div class="db-profile" style="--color:${escape(p.avatar_color || '#37BD6B')}">
                <i></i>
                <div>
                  <strong>#${String(p.rider_number || 7).padStart(2, '0')} ${escape(p.display_name)}</strong>
                  <small>${p.username ? '@' + escape(p.username) + ' · ' : ''}${p.is_cpu ? 'Pembalap CPU' : 'Penonton LIVE'} · Terakhir aktif ${formatStamp(p.last_seen_at)}</small>
                </div>
              </div>
            </div>
            <div class="db-kpis db-kpis-8">
              <div><small>Juara</small><b>${dbNum.format(Number(p.wins_count) || 0)}×</b></div>
              <div><small>Podium (Top 3)</small><b>${dbNum.format(Number(p.podiums_count) || 0)}×</b></div>
              <div><small>Total Balapan</small><b>${dbNum.format(Number(p.races_count) || 0)}</b></div>
              <div><small>Streak / Rekor</small><b>${p.current_streak || 0} / ${p.best_streak || 0}×</b></div>
              <div><small>Waktu Tercepat</small><b>${p.best_finish_sec != null ? formatTime(Number(p.best_finish_sec)) : '–'}</b></div>
              <div><small>Total Gift</small><b>${dbNum.format(Number(p.total_gifts_count) || 0)}×</b></div>
              <div><small>Total Koin</small><b class="gold">${dbNum.format(Number(p.total_coins) || 0)}</b></div>
              <div><small>Komentar / Crash</small><b>${p.total_comments || 0} / ${p.crashes_count || 0}</b></div>
            </div>
            <div class="db-split">
              <section class="db-card">
                <h3>Riwayat Balapan (${racesList.length})</h3>
                ${
                  racesList.length
                    ? `<div class="db-table-wrap db-mini-wrap"><table class="db-table">
                        <thead><tr><th>Ronde</th><th>Pos</th><th>Waktu</th><th>Top</th></tr></thead>
                        <tbody>${racesList
                          .map(
                            (r) => `<tr>
                              <td><b>#${r.round_no}</b> <small class="db-sub">${escape(r.arena_name || r.arena_id)}</small></td>
                              <td><span class="db-pill ${Number(r.rank_pos) === 1 ? 'gold' : ''}">#${r.rank_pos}</span></td>
                              <td class="num">${r.finish_sec != null ? formatTime(Number(r.finish_sec)) : 'DNF'}</td>
                              <td class="db-sub">${r.top_speed_kmh ? Math.round(Number(r.top_speed_kmh)) + ' km/j' : '–'}${Number(r.crashes) ? ` · ${r.crashes}c` : ''}</td>
                            </tr>`,
                          )
                          .join('')}</tbody></table></div>`
                    : '<div class="db-empty-sm">Belum ada riwayat balapan.</div>'
                }
              </section>
              <section class="db-card">
                <h3>Riwayat Gift (${giftsList.length})</h3>
                ${
                  giftsList.length
                    ? `<div class="db-table-wrap db-mini-wrap"><table class="db-table">
                        <thead><tr><th>Gift</th><th class="num">Qty</th><th class="num">Koin</th><th>Waktu</th></tr></thead>
                        <tbody>${giftsList
                          .map((g) => {
                            const info = gifts[g.gift_key] || {}
                            return `<tr>
                              <td>${escape(info.icon || '🎁')} ${escape(g.gift_label || g.gift_key)}</td>
                              <td class="num">${g.count}×</td>
                              <td class="num gold">${dbNum.format(Number(g.total_coins) || 0)}</td>
                              <td class="db-sub">${formatStamp(g.created_at)}</td>
                            </tr>`
                          })
                          .join('')}</tbody></table></div>`
                    : '<div class="db-empty-sm">Belum pernah mengirim gift.</div>'
                }
              </section>
            </div>
            <section class="db-card">
              <h3>Log Aktivitas Pemain (${eventsList.length})</h3>
              ${
                eventsList.length
                  ? `<div class="db-table-wrap db-mini-wrap"><table class="db-table">
                      <thead><tr><th>Waktu</th><th>Event</th><th>Arena</th><th>Detail</th></tr></thead>
                      <tbody>${eventsList
                        .map(
                          (ev) => `<tr>
                            <td class="db-sub">${formatStamp(ev.created_at)}</td>
                            <td><span class="db-pill">${escape(ev.event_type)}</span></td>
                            <td>${escape(ev.arena_id || '–')}</td>
                            <td class="db-sub">${escape(formatEventDetail(ev.detail))}</td>
                          </tr>`,
                        )
                        .join('')}</tbody></table></div>`
                  : '<div class="db-empty-sm">Belum ada log aktivitas.</div>'
              }
            </section>`
        }
      } else {
        const playersRows = state.cache.players?.players || []
        const q = state.search.trim().toLowerCase()
        const filtered = playersRows.filter((p) => {
          if (state.playerFilter === 'human' && p.is_cpu) return false
          if (state.playerFilter === 'cpu' && !p.is_cpu) return false
          if (!q) return true
          return [p.display_name, p.username, p.player_id, '#' + p.rider_number].some((v) =>
            String(v || '').toLowerCase().includes(q),
          )
        })
        host.innerHTML = `
          <div class="db-filter-row">
            <div class="db-search"><i data-lucide="search"></i><input id="dbSearchInput" value="${escape(state.search)}" placeholder="Cari nama / @username / #nomor…"></div>
            <div class="db-seg">
              <button type="button" class="${state.playerFilter === 'all' ? 'on' : ''}" data-pfilter="all">Semua</button>
              <button type="button" class="${state.playerFilter === 'human' ? 'on' : ''}" data-pfilter="human">Penonton</button>
              <button type="button" class="${state.playerFilter === 'cpu' ? 'on' : ''}" data-pfilter="cpu">CPU</button>
            </div>
          </div>
          ${
            filtered.length
              ? `<div class="db-table-wrap"><table class="db-table">
                  <thead><tr><th>Pembalap</th><th class="num">Race</th><th class="num">Juara</th><th class="num">Podium</th><th>Tercepat</th><th class="num">Gift</th><th class="num">Koin</th><th>Aksi</th></tr></thead>
                  <tbody>
                    ${filtered
                      .map(
                        (p) => `<tr>
                          <td>${renderPlayerLink(p.player_id, p.display_name, p.avatar_color, p.rider_number)}
                            <small class="db-sub">${p.is_cpu ? 'CPU' : p.username ? '@' + escape(p.username) : 'Penonton'}</small>
                          </td>
                          <td class="num">${p.races_count}</td>
                          <td class="num gold"><b>${p.wins_count}</b></td>
                          <td class="num">${p.podiums_count}</td>
                          <td class="num">${p.best_finish_sec != null ? formatTime(Number(p.best_finish_sec)) : '–'}</td>
                          <td class="num">${p.total_gifts_count}</td>
                          <td class="num gold">${dbNum.format(Number(p.total_coins) || 0)}</td>
                          <td><button type="button" class="db-mini-btn" data-player-id="${escape(p.player_id)}">Detail</button></td>
                        </tr>`,
                      )
                      .join('')}
                  </tbody>
                </table></div>`
              : '<div class="db-empty">Tidak ada data pembalap yang cocok.</div>'
          }`
      }
    } else if (state.tab === 'other') {
      const arenas = ov.arenas || []
      const giftSummary = ov.giftSummary || []
      const eventsRows = state.cache.events?.events || ov.events || []
      host.innerHTML = `
        <div class="db-kpis">
          <div><small>Penonton Terdaftar</small><b>${dbNum.format(Number(totals.human_players) || 0)}</b></div>
          <div><small>Total Pembalap</small><b>${dbNum.format(Number(totals.total_players) || 0)}</b></div>
          <div><small>Total Balapan</small><b>${dbNum.format(Number(totals.total_races) || 0)}</b></div>
          <div><small>Gift Masuk</small><b>${dbNum.format(Number(totals.total_gifts) || 0)}</b></div>
          <div><small>Total Koin</small><b class="gold">${dbNum.format(Number(totals.total_coins) || 0)}</b></div>
        </div>
        <div class="db-split">
          <section class="db-card">
            <h3>Statistik Arena</h3>
            ${
              arenas.length
                ? `<div class="db-table-wrap db-mini-wrap"><table class="db-table">
                    <thead><tr><th>Arena</th><th class="num">Balapan</th><th>Rekor Tercepat</th></tr></thead>
                    <tbody>${arenas
                      .map(
                        (a) => `<tr>
                          <td><b>${escape(a.arena_id)}</b> · ${escape(a.arena_name)}</td>
                          <td class="num">${a.races}</td>
                          <td class="num">${a.best_time_sec != null ? formatTime(Number(a.best_time_sec)) : '–'}</td>
                        </tr>`,
                      )
                      .join('')}</tbody></table></div>`
                : '<div class="db-empty-sm">Belum ada data balapan arena.</div>'
            }
          </section>
          <section class="db-card">
            <h3>Gift Paling Sering Dikirim</h3>
            ${
              giftSummary.length
                ? `<div class="db-table-wrap db-mini-wrap"><table class="db-table">
                    <thead><tr><th>Gift</th><th class="num">Jumlah</th><th class="num">Total Koin</th></tr></thead>
                    <tbody>${giftSummary
                      .map((gs) => {
                        const info = gifts[gs.gift_key] || {}
                        return `<tr>
                          <td>${escape(info.icon || '🎁')} ${escape(gs.gift_label || gs.gift_key)}</td>
                          <td class="num">${dbNum.format(Number(gs.sent_count) || 0)}×</td>
                          <td class="num gold"><b>${dbNum.format(Number(gs.sum_coins) || 0)}</b></td>
                        </tr>`
                      })
                      .join('')}</tbody></table></div>`
                : '<div class="db-empty-sm">Belum ada gift masuk.</div>'
            }
          </section>
        </div>
        <section class="db-card">
          <h3>Log Event Lainnya (Join, Vote, Crash)</h3>
          ${
            eventsRows.length
              ? `<div class="db-table-wrap db-mini-wrap"><table class="db-table">
                  <thead><tr><th>Waktu</th><th>Event</th><th>Pemain</th><th>Arena / Ronde</th><th>Detail</th></tr></thead>
                  <tbody>${eventsRows
                    .map(
                      (ev) => `<tr>
                        <td class="db-sub">${formatStamp(ev.created_at)}</td>
                        <td><span class="db-pill">${escape(ev.event_type)}</span></td>
                        <td>${ev.player_id ? renderPlayerLink(ev.player_id, ev.player_name) : escape(ev.player_name || 'Sistem')}</td>
                        <td class="db-sub">${escape(ev.arena_id || '–')}${ev.round_no ? ` · R${ev.round_no}` : ''}</td>
                        <td class="db-sub">${escape(formatEventDetail(ev.detail))}</td>
                      </tr>`,
                    )
                    .join('')}</tbody></table></div>`
              : '<div class="db-empty-sm">Belum ada log event tersimpan.</div>'
          }
        </section>`
    }

    icons()
    const searchEl = $('dbSearchInput')
    if (searchEl) {
      searchEl.oninput = (e) => {
        state.search = e.target.value
        const pos = e.target.selectionStart
        renderContent()
        const restored = $('dbSearchInput')
        if (restored) {
          restored.focus()
          restored.setSelectionRange(pos, pos)
        }
      }
    }
    const backBtn = $('dbPlayerBack')
    if (backBtn) {
      backBtn.onclick = () => {
        state.playerId = null
        loadTab(false)
      }
    }
    for (const btn of host.querySelectorAll('[data-pfilter]')) {
      btn.onclick = () => {
        state.playerFilter = btn.dataset.pfilter
        renderContent()
      }
    }
    for (const btn of host.querySelectorAll('[data-expand-race]')) {
      btn.onclick = () => {
        const rid = String(btn.dataset.expandRace)
        state.expandedRaceId = String(state.expandedRaceId) === rid ? null : rid
        renderContent()
      }
    }
    for (const btn of host.querySelectorAll('[data-player-id]')) {
      btn.onclick = () => {
        state.tab = 'players'
        state.playerId = btn.dataset.playerId
        loadTab(false)
      }
    }
  }

  for (const btn of fields.querySelectorAll('.db-tab')) {
    btn.onclick = () => {
      state.tab = btn.dataset.tab
      if (state.tab !== 'players') state.playerId = null
      state.search = ''
      loadTab(false)
    }
  }
  $('dbRefresh').onclick = () => loadTab(true)
  loadTab(false)
}
function pause(on, synced = false) {
  if (shared && !synced) return command('pause', on)
  paused = on
  $('paused').hidden = !on
  button('pause', on ? 'play' : 'pause', on ? 'Lanjutkan' : 'Jeda', 'Spasi')
}
function setCamera(m, synced = false) {
  if (shared && !synced) return command('camera', m)
  if (race) {
    if (!synced) race.setAutoCamera(m === 'Otomatis')
    else race.autoCamera = m === 'Otomatis'
    race.setDuelMode?.(m === 'Duel')
  }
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
    dialog.classList.remove('dialog-wide')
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
    syncAudio()
    if (audio.active && race?.phase === 'race') audio.startRaceMusic()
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
    $('arenaChoices').hidden = true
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
  $('arenaBtn').onclick = () => {
    $('choices').hidden = true
    $('arenaChoices').hidden = !$('arenaChoices').hidden
    $('arenaChoices').innerHTML = arenaIds
      .map((id) => {
        const info = arenaInfo(id)
        const on = id === race.arena
        return `<button data-arena="${id}" class="${on ? 'on' : ''}">${on ? '<i data-lucide="check"></i>' : ''}${id} · ${info.short} (${info.length}m)</button>`
      })
      .join('')
    icons()
    for (const el of $('arenaChoices').children) {
      el.onclick = () => {
        const next = el.dataset.arena
        $('arenaChoices').hidden = true
        if (!race.demo && race.phase === 'race') {
          toast('Ganti arena hanya tersedia saat jeda/grid sebelum start')
          return
        }
        command('arena', next)
        toast('Arena: ' + arenaInfo(next).name)
      }
    }
  }
  const selectRider = (e) => {
    const el = e.target.closest('[data-idx]')
    if (!el || el.disabled) return
    const rider = race.riders[Number(el.dataset.idx)]
    if (rider && race.canSpectate(rider.id)) command('focus', rider.id)
  }
  $('rows').onpointerdown = selectRider
  $('rows').onclick = selectRider
  $('info').onclick = (e) => {
    if (e.target.closest('button')) {
      unlockAudio()
      command('start')
    }
  }
  $('exitStream').onclick = () => { if (!overlay) stream(false) }
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.camera')) $('choices').hidden = true
    if (!e.target.closest('.arena-pick')) $('arenaChoices').hidden = true
    if (!e.target.closest('#audio')) unlockAudio()
  })
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'm' && e.key !== 'M') unlockAudio()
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
  const lap = arenaLap(mapArena)
  for (let i = 0; i <= lap; i += 2) c.lineTo(...mapPos(i))
  c.strokeStyle = '#0B0D10e0'
  c.lineWidth = 20
  c.stroke()
  c.strokeStyle = '#FEFFFF'
  c.lineWidth = 9
  c.stroke()
  const [x, y] = mapPos(0)
  for (let i = 0; i < 12; i++) {
    c.fillStyle = (i + Math.floor(i / 4)) % 2 ? '#0B0D10' : '#FEFFFF'
    c.fillRect(x - 12 + (i % 4) * 6, y - 28 + Math.floor(i / 4) * 6, 6, 6)
  }
}
function minimap() {
  if (race.arena !== mapArena) cacheMap()
  const c = map
  c.clearRect(0, 0, 520, 296)
  c.drawImage(mapBase, 0, 0)
  const duelOther = $('game').classList.contains('duel') ? view?.lastFollow2Id : null
  const ordered = [...race.riders].sort(
    (a, b) => Number(a === race.focus || a.id === duelOther) - Number(b === race.focus || b.id === duelOther),
  )
  for (const p of ordered) {
    const focus = p === race.focus
    const rival = !focus && p.id === duelOther
    const [mx, my] = mapPos(p.d)
    const r = focus ? 14 : rival ? 12 : 9
    c.beginPath()
    c.arc(mx, my, r, 0, Math.PI * 2)
    c.fillStyle = p.color
    c.fill()
    c.strokeStyle = focus ? '#FEFFFF' : rival ? '#835FE8' : '#0B0D10'
    c.lineWidth = focus || rival ? 4.5 : 3.5
    c.stroke()
    if (focus || rival) {
      c.beginPath()
      c.arc(mx, my, r + 4, 0, Math.PI * 2)
      c.strokeStyle = focus ? p.color : '#FEFFFFc8'
      c.lineWidth = 2.5
      c.stroke()
    }
  }
}
function applyPovWarp(ndcX, ndcY) {
  // Exact inverse of postFX strong convex fisheye: c_src = c * (0.64 + 0.52*r^2 + 0.40*r^4)
  const sx = ndcX * 0.5,
    sy = ndcY * 0.5
  const rs = Math.hypot(sx, sy)
  if (rs < 1e-5) return [ndcX, ndcY]
  let r = rs / 0.64
  for (let k = 0; k < 5; k++) {
    const r2 = r * r
    const f = r * (0.64 + 0.52 * r2 + 0.4 * r2 * r2) - rs
    const df = 0.64 + 1.56 * r2 + 2.0 * r2 * r2
    r -= f / df
  }
  const scale = r / rs
  return [sx * scale * 2, sy * scale * 2]
}
function projectTags(riders, models, cam, ox, oy, w, fullH, yMin, yMax, keyPrefix, activeFocus, mode, blockRects, boardBounds, mapBounds, used, shown) {
  const halfH = yMax - yMin
  const projY = (ndcY) => oy + yMin + (1 - ndcY) * 0.5 * halfH - 8
  const projectPoint = (worldPos) => {
    const camZ = worldPos.clone().applyMatrix4(cam.matrixWorldInverse).z
    if (camZ > -0.45) return null
    const ndc = worldPos.clone().project(cam)
    if (ndc.z < -1 || ndc.z > 1) return null
    if (mode === 'POV') {
      const [wx, wy] = applyPovWarp(ndc.x, ndc.y)
      ndc.x = wx
      ndc.y = wy
    }
    return ndc
  }
  const helmets = []
  for (const p of riders) {
    const m = models.get(p)
    if (!m?.root.visible) continue
    const top = projectPoint(m.tag)
    if (!top) continue
    const foot = projectPoint(m.root.position) || top
    const height = Math.max(0, (top.y - foot.y) * halfH * 0.5)
    helmets.push({ x: ox + (top.x + 1) * 0.5 * w, y: oy + yMin + (1 - top.y) * 0.5 * halfH, height, z: top.z })
  }
  const lap = arenaLap(race.arena),
    loopDist = (a, b) => Math.abs(mod(a - b + lap / 2, lap) - lap / 2)
  const ref = activeFocus || race.focus || { d: 0 }
  const order = [...riders].sort(
    (a, b) =>
      (b.id === ref.id) - (a.id === ref.id) ||
      (b.pulse > race.now) - (a.pulse > race.now) ||
      loopDist(a.d, ref.d) - loopDist(b.d, ref.d),
  )
  for (const p of order) {
    const m = models.get(p)
    if (!m?.root.visible || mode === 'Finis' || race.phase === 'results' || race.phase === 'podium') continue
    const t = projectPoint(m.tag)
    if (!t || Math.abs(t.x) > 0.94 || Math.abs(t.y) > 0.88) continue
    const rawX = ox + (t.x + 1) * 0.5 * w,
      y = projY(t.y),
      isFocus = p.id === ref.id
    if (mode === 'POV' && isFocus) continue
    if (y < oy + yMin + 14 || y > oy + yMax - 6) continue
    const pad = isFocus ? 52 : 44
    // Do not detach non-focus tags sideways away from their helmet when clipped near viewport edges
    if (!isFocus && (rawX < ox + pad - 10 || rawX > ox + w - pad + 10)) continue
    const x = Math.min(ox + w - pad, Math.max(ox + pad, rawX))
    const tipOff = Math.max(-34, Math.min(34, rawX - x))
    const coveredByHud = blockRects.some((b) => x + 76 > b.l && x - 76 < b.r && y > b.t && y - 34 < b.b)
    if (coveredByHud) continue
    if (!isFocus) {
      const blocked = helmets.some(
        (a) =>
          a.z < t.z && Math.abs(a.x - x) < a.height * 0.16 + 37 && y > a.y - 4 && y < a.y + a.height * 0.81,
      )
      const isAerial = mode === 'Udara'
      const tagGapX = isAerial ? w * 0.042 + 44 : w * 0.075 + 56
      const tagGapY = isAerial ? fullH * 0.025 + 6 : fullH * 0.034 + 8
      const maxTags = keyPrefix ? 6 : isAerial ? 10 : 4
      if (
        blocked ||
        used.some((a) => Math.abs(a.x - x) < tagGapX && Math.abs(a.y - y) < tagGapY) ||
        used.length > maxTags
      )
        continue
      if (y < boardBounds.b && x < boardBounds.r) continue
      if (y < mapBounds.b && x > mapBounds.l) continue
    }
    used.push({ x, y })
    const key = keyPrefix + p.id
    shown.add(key)
    let el = tags.get(key)
    if (!el) {
      el = document.createElement('div')
      $('tags').append(el)
      tags.set(key, el)
    }
    const isPulse = p.pulse > race.now
    const cls = 'tag' + (isFocus ? ' focus' : '') + (isPulse ? ' pulse' : '')
    if (el.className !== cls) el.className = cls
    const nosCol = gifts[p.nos]?.color || '#FEFFFF'
    if (el._col !== p.color) {
      el.style.setProperty('--color', p.color)
      el._col = p.color
    }
    if (el._nos !== nosCol) {
      el.style.setProperty('--nos', nosCol)
      el._nos = nosCol
    }
    const tipCss = `${tipOff.toFixed(1)}px`
    if (el._tip !== tipCss) {
      el.style.setProperty('--tip', tipCss)
      el._tip = tipCss
    }
    const tf = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)${isPulse ? ' scale(1.08)' : ''} translate(-50%,-100%)`
    if (el._tf !== tf) {
      el.style.transform = tf
      el._tf = tf
    }
    const camDot = isFocus ? '<i class="cam-dot" aria-hidden="true"></i>' : ''
    const content = `<b>${String(p.number).padStart(2, '0')}</b><span>${camDot}${escape(p.name)}</span>${p.nos ? '<em>ϟ ' + (p.remain / HZ).toFixed(1) + 's' + (p.nosCorner ? ' ↓' : '') + (credit(p) ? ' +' + credit(p) : '') + '</em>' : ''}`
    if (el.last !== content) {
      el.innerHTML = content
      el.last = content
    }
  }
}
function labels({ models, cam, cam2, follow, follow2, split, view: mode }) {
  const used = [],
    shown = new Set(),
    game = $('game'),
    gRect = game.getBoundingClientRect(),
    cRect = $('view').getBoundingClientRect(),
    ox = cRect.left - gRect.left,
    oy = cRect.top - gRect.top,
    w = cRect.width,
    h = cRect.height
  const board = $('standing'),
    mapBox = $('map')
  const boardBounds = {
    r: board.offsetLeft + board.offsetWidth + 44,
    b: board.offsetTop + board.offsetHeight + 24,
  }
  const mr = mapBox.getBoundingClientRect()
  const mapBounds = {
    l: mr.left - gRect.left - 40,
    b: mr.bottom - gRect.top + 23,
  }
  const blockRects = ['banner', 'info', 'champTable', 'line', 'vote', 'waiting', 'hall', 'duelBar']
    .map((id) => $(id))
    .filter((el) => el && !el.hidden)
    .map((el) => {
      const r = el.getBoundingClientRect()
      return {
        l: r.left - gRect.left - 14,
        r: r.right - gRect.left + 14,
        t: r.top - gRect.top - 10,
        b: r.bottom - gRect.top + 14,
      }
    })
  game.classList.toggle('duel', Boolean(split))
  $('duelBar').hidden = !split
  if (view) view.lastFollow2Id = split && follow2 ? follow2.id : null
  if (split && cam2) {
    const half = h * 0.5
    const rTop = race.riders.find((q) => q.id === follow?.id) || race.focus
    const rBot = race.riders.find((q) => q.id === follow2?.id) || rTop
    if (rTop) {
      const rankTop = race.order.indexOf(rTop) + 1
      $('duelTopDot').style.background = rTop.color
      $('duelTop').textContent = `#${String(rTop.number).padStart(2, '0')} ${rTop.name} · P${rankTop} · ${Math.round((follow?.speed ?? rTop.speed) * 3.6)} km/j`
    }
    if (rBot) {
      const rankBot = race.order.indexOf(rBot) + 1
      $('duelBotDot').style.background = rBot.color
      $('duelBot').textContent = `#${String(rBot.number).padStart(2, '0')} ${rBot.name} · P${rankBot} · ${Math.round((follow2?.speed ?? rBot.speed) * 3.6)} km/j`
    }
    projectTags(race.riders, models, cam, ox, oy, w, h, 0, half, 't:', follow, mode, blockRects, boardBounds, mapBounds, used, shown)
    projectTags(race.riders, models, cam2, ox, oy, w, h, half, h, 'b:', follow2, mode, blockRects, boardBounds, mapBounds, used, shown)
  } else {
    projectTags(race.riders, models, cam, ox, oy, w, h, 0, h, '', follow || race.focus, mode, blockRects, boardBounds, mapBounds, used, shown)
  }
  for (const [key, el] of tags)
    if (!shown.has(key)) {
      el.remove()
      tags.delete(key)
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
function triggerPreload(message = 'Menyiapkan arena & layar pendaftaran…', durationMs = 1400) {
  const el = $('preload')
  if (!el) return
  clearTimeout(preloadTimer)
  clearTimeout(preloadHideTimer)
  const label = el.querySelector('p')
  if (label) label.textContent = message
  el.style.setProperty('--preload-dur', `${durationMs}ms`)
  el.classList.remove('fade', 'run')
  el.hidden = false
  void el.offsetWidth
  el.classList.add('run')
  preloadTimer = setTimeout(() => {
    el.classList.add('fade')
    preloadHideTimer = setTimeout(() => {
      el.hidden = true
      el.classList.remove('fade', 'run')
    }, 360)
  }, durationMs)
}
function clearPreload() {
  const el = $('preload')
  if (!el || el.hidden) return
  clearTimeout(preloadTimer)
  clearTimeout(preloadHideTimer)
  el.hidden = true
  el.classList.remove('fade', 'run')
}
function hud() {
  const p = race.focus,
    leader = race.order[0],
    phase = race.phase
  if (lastHudPhase === 'podium' && phase === 'idle') {
    triggerPreload('Menyiapkan arena & layar pendaftaran…', 1350)
  } else if (lastHudPhase === 'results' && phase === 'podium') {
    triggerPreload('Menyiapkan Podium Juara…', 950)
  } else if (lastHudPhase === 'race' && phase === 'podium') {
    triggerPreload('Menyiapkan Podium Juara…', 950)
  } else if (phase !== 'idle' && phase !== 'podium') {
    clearPreload()
  }
  lastHudPhase = phase
  const resultsScreen = phase === 'results'
  const victory = phase === 'podium' && !race.replay
  const postRace = phase === 'idle' || resultsScreen || victory
  $('joinHint').hidden = postRace
  $('standing').hidden = !p || resultsScreen || victory
  $('gauge').hidden = !p || (phase !== 'lights' && phase !== 'race')
  $('map').hidden = postRace || Boolean(race.voteStage)
  $('game').classList.toggle('voting', Boolean(race.voteStage))
  $('game').classList.toggle('idle', phase === 'idle')
  $('game').classList.toggle('race-results', resultsScreen)
  $('game').classList.toggle('victory', victory)
  $('game').classList.toggle('grid', phase === 'grid')
  $('total').textContent = race.riders.length
  const pendingLap = race.voteStage || (race.voting && phase === 'grid')
  $('lap').textContent = pendingLap ? '–' : leader ? Math.max(1, Math.min(race.laps, Math.floor(leader.d / arenaLap(race.arena)) + 1)) : 1
  $('lapTotal').textContent = pendingLap ? '' : '/' + race.laps
  $('arenaName').textContent = arenaInfo(race.arena).name
  const arenaBtnSpan = $('arenaBtn')?.querySelector('span')
  if (arenaBtnSpan) {
    const shortLabel = race.arena === 'B' ? 'NYC Night' : 'Pelabuhan'
    if (arenaBtnSpan.textContent !== shortLabel) arenaBtnSpan.textContent = shortLabel
  }
  if ($('arenaBtn')) $('arenaBtn').disabled = !race.demo && phase === 'race'
  $('timer').textContent = formatTime(race.first ?? race.time)
  const rows = [
    ...race.order.map((q, n) => {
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
                  (leader.finish != null
                    ? Math.max(0, race.time - leader.finish) + Math.max(0, race.endDistance - q.d) / Math.max(15, q.speed || 25)
                    : Math.max(0, leader.d - q.d) / Math.max(1, leader.speed)
                  ).toFixed(2)
      const off = q.finish != null
      const picked = q === p
      return `<button ${off ? 'disabled ' : ''}title="${off ? 'Sudah finis' : 'Ikuti ' + escape(q.name)}" data-idx="${q.idx}" style="--color:${q.color}" class="row ${picked ? 'picked' : ''}"><b>${n + 1}</b><i style="--color:${q.color}"></i><span class="who">${escape(q.name)}</span>${picked ? '<span class="cam-pill">CAM</span>' : ''}${q.nos ? 'ϟ' : ''}<span class="gap">${gap}</span></button>`
    }),
    ...race.wait.map(
      (w) =>
        `<div class="row pit" title="Antrean start berikutnya"><b>PIT</b><i style="--color:${w.color}"></i><span class="who">${escape(w.name)}</span><span class="gap">#${w.number}</span></div>`,
    ),
  ].join('')
  if (rows !== lastRows) {
    $('rows').style.setProperty('--count', Math.max(1, race.order.length + race.wait.length))
    $('rows').innerHTML = rows
    lastRows = rows
  }
  const speed = Math.round((p?.speed || 0) * 3.6)
  $('speed').textContent = speed
  Array.from($('segments').children).forEach((s, i) =>
    s.setAttribute('stroke', i < (speed / maxSpeed) * 44 ? (i > 35 ? '#835FE8' : '#37BD6B') : '#ffffff45'),
  )
  $('nos').textContent = p?.nos ? (p.nosCorner ? 'TIKUNG ' : '') + (p.remain / HZ).toFixed(1) + 's' : p && credit(p) ? '×' + credit(p) : ''
  for (const [i, b] of Array.from($('bars').children).entries()) {
    const lit = p?.nos && i < 10 * p.remain / (HZ * gifts[p.nos].seconds)
    b.style.background = lit ? gifts[p.nos].color : ''
    b.style.opacity = lit && p.nosCorner ? '0.78' : ''
  }
  minimap()
  const winHtml = race.lastWinner
    ? `<div class="hall-row"><small>JUARA TERAKHIR</small><span class="hall-who"><i style="--color:${race.lastWinner.color}"></i><b>${escape(race.lastWinner.name)}</b><em>${formatTime(race.lastWinner.finish)}</em></span></div>`
    : ''
  const best = race.topRank
  const liveLead = !best && leader ? { name: leader.name, color: leader.color, badge: 'P1 · Live' } : null
  const topHtml = best
    ? `<div class="hall-row"><small>TOP RANKING</small><span class="hall-who"><i style="--color:${best.color}"></i><b>${escape(best.name)}</b><em>${best.wins}× ★ · ${formatTime(best.bestTime)}</em></span></div>`
    : liveLead
      ? `<div class="hall-row"><small>TOP RANKING</small><span class="hall-who"><i style="--color:${liveLead.color}"></i><b>${escape(liveLead.name)}</b><em>${liveLead.badge}</em></span></div>`
      : ''
  panel('hall', victory || resultsScreen || phase === 'idle' || Boolean(race.voteStage) ? '' : winHtml + topHtml)
  showVote($('vote'), race)
  if (dialog.open) updateCommentOptions()
  const gridRemain = Math.max(0, Math.ceil(GRID_SECONDS - race.elapsed))
  const idleMarkup = `<div class="idle-card"><img class="idle-logo" src="./logo-wordmark.png" alt="Skuterran"><div class="idle-cta">Ketik <b>!akubang</b> untuk ikut balapan</div></div>`
  const fastestRec =
    race.fastestRecord ||
    (race.topRank?.bestTime != null && Number.isFinite(race.topRank.bestTime)
      ? { name: race.topRank.name, color: race.topRank.color, finish: race.topRank.bestTime }
      : race.lastWinner)
  const hist = Array.isArray(race.raceHistory) ? race.raceHistory : []
  const champs = Array.isArray(race.topChampions) ? race.topChampions.slice(0, 10) : []
  const bestTimeVal = fastestRec?.finish ?? Infinity
  const summaryHtml = `<div class="hist-summary">
    <div class="hs-item hs-fast"><small>⚡ WAKTU TERCEPAT</small>${fastestRec ? `<span class="ct-who"><i style="--color:${fastestRec.color}"></i><b>${escape(fastestRec.name)}</b><em>${formatTime(fastestRec.finish)}</em></span>` : `<span class="ct-empty">Belum ada</span>`}</div>
    <div class="hs-item hs-streak"><small>🔥 STREAK TERPANJANG</small>${race.streakChampion ? `<span class="ct-who"><i style="--color:${race.streakChampion.color}"></i><b>${escape(race.streakChampion.name)}</b><em>${race.streakChampion.streak}×</em></span>` : `<span class="ct-empty">Belum ada</span>`}</div>
  </div>`
  const top10Rows = champs.length
    ? champs
        .map((c, idx) => {
          const rankCls = idx === 0 ? 'ct-r1' : idx === 1 ? 'ct-r2' : idx === 2 ? 'ct-r3' : ''
          const isFast = c.bestTime != null && Math.abs(c.bestTime - bestTimeVal) < 0.002
          const streakTxt = c.bestStreak >= 2 ? `<span class="h-badge h-streak">🔥 ${c.bestStreak}×</span>` : `<span class="h-margin">${c.podiums} pod</span>`
          return `<tr class="${rankCls}"><td class="ct-rank"><b>${idx + 1}</b></td><td><span class="ct-who"><i style="--color:${c.color}"></i><b>${escape(c.name)}</b></span></td><td class="ct-wins"><b>${c.wins}×</b></td><td class="ct-note">${streakTxt}${isFast ? ' <span class="h-badge h-fast">⚡</span>' : ''}</td><td class="ct-val">${c.bestTime != null ? formatTime(c.bestTime) : '–'}</td></tr>`
        })
        .join('')
    : `<tr><td colspan="5" class="ct-empty ct-empty-center">Belum ada juara tersimpan — ketik !akubang untuk mulai</td></tr>`
  const recentStrip = hist.length
    ? `<div class="hist-recent"><small>RIWAYAT TERAKHIR</small><div class="hr-list">${hist
        .slice(0, 4)
        .map(
          (h) =>
            `<span class="hr-chip"><b class="hr-r">#${h.round}</b><i style="--color:${h.winner.color}"></i><strong>${escape(h.winner.name)}</strong><em>${formatTime(h.finish)}</em>${h.laps ? `<small>${h.laps}L</small>` : ''}</span>`,
        )
        .join('')}</div></div>`
    : ''
  const champTableMarkup =
    phase === 'idle'
      ? `<div class="hist-head"><span>🏆 TOP 10 JUARA TERBESAR</span><b>${champs.length}/10 · ${hist.length} RONDE</b></div>${summaryHtml}<div class="hist-scroll"><table class="champ-table top10-table" aria-label="Top 10 Juara Terbesar Skuterran"><thead><tr><th>#</th><th>Pembalap</th><th class="ct-wins">Juara</th><th class="ct-note">Rekor</th><th class="ct-val">Tercepat</th></tr></thead><tbody>${top10Rows}</tbody></table></div>${recentStrip}`
      : ''
  panel('champTable', champTableMarkup)
  const pf = phase === 'results' || phase === 'podium' ? race.photoFinish : null
  const showPf = Boolean(pf && pfImageUrl && phase === 'podium' && race.elapsed >= 0.9 && race.elapsed < 5.5)
  panel(
    'photoFinish',
    showPf
      ? `<div class="pf-head"><span>📸 PHOTO FINISH</span><b>SELISIH +${(pf.gapMs / 1000).toFixed(3)} DTK</b></div>
         <div class="pf-frame"><img src="${pfImageUrl}" alt="Photo finish ${escape(pf.winner.name)} vs ${escape(pf.runnerUp.name)}"><div class="pf-laser" aria-hidden="true"><span>GARIS FINIS</span></div></div>
         <div class="pf-foot">
           <div class="pf-p1" style="--color:${pf.winner.color}"><em>1ST</em><i></i><strong>#${String(pf.winner.number).padStart(2, '0')} ${escape(pf.winner.name)}</strong><b>${formatTime(pf.winner.finish)}</b><small>MENYENTUH GARIS DULUAN</small></div>
           <div class="pf-p2" style="--color:${pf.runnerUp.color}"><em>2ND</em><i></i><strong>#${String(pf.runnerUp.number).padStart(2, '0')} ${escape(pf.runnerUp.name)}</strong><b>+${(pf.gapMs / 1000).toFixed(3)}s</b></div>
         </div>`
      : '',
  )
  const resultsRemain = Math.max(1, Math.ceil(RESULTS_SECONDS - race.elapsed))
  const resultsPfHtml =
    resultsScreen && pf && pfImageUrl
      ? `<div class="rr-pf"><div class="pf-head"><span>📸 PHOTO FINISH</span><b>+${(pf.gapMs / 1000).toFixed(3)} DTK</b></div><div class="pf-frame"><img src="${pfImageUrl}" alt="Photo finish"><div class="pf-laser" aria-hidden="true"><span>GARIS FINIS</span></div></div></div>`
      : ''
  const resultsRows = resultsScreen
    ? race.order
        .map((q, idx) => {
          const rankCls = idx === 0 ? 'rr-r1' : idx === 1 ? 'rr-r2' : idx === 2 ? 'rr-r3' : ''
          const lapsDone = q.finish != null ? race.laps : Math.min(race.laps, Math.floor(Math.max(0, q.d) / arenaLap(race.arena)))
          const timeText = q.finish != null ? formatTime(q.finish) : 'DNF'
          const gapText =
            idx === 0 && q.finish != null
              ? 'JUARA'
              : q.finish != null && leader?.finish != null
                ? '+' + (q.finish - leader.finish).toFixed(3) + 's'
                : 'DNF'
          return `<tr class="${rankCls}"><td class="rr-pos"><b>${idx + 1}</b></td><td><span class="rr-who" style="--color:${q.color}"><i></i><em>#${String(q.number).padStart(2, '0')}</em><strong>${escape(q.name)}</strong></span></td><td class="rr-lap">${lapsDone}/${race.laps} LAP</td><td class="rr-time">${timeText}</td><td class="rr-gap">${gapText}</td></tr>`
        })
        .join('')
    : ''
  panel(
    'raceResults',
    resultsScreen
      ? `<div class="rr-head">
           <div class="rr-title"><strong>★ HASIL BALAPAN</strong><span class="rr-meta">${race.laps} LAP · ${escape(arenaInfo(race.arena).name)}</span></div>
           <span class="rr-next">Menuju Podium · <b>${resultsRemain} dtk</b></span>
         </div>
         ${resultsPfHtml}
         <div class="rr-scroll">
           <table class="rr-table" aria-label="Daftar pemenang dan waktu finis">
             <thead><tr><th>#</th><th>Pembalap</th><th>Lap</th><th class="rr-time">Waktu Finis</th><th class="rr-gap">Selisih</th></tr></thead>
             <tbody>${resultsRows}</tbody>
           </table>
         </div>`
      : '',
  )
  panel(
    'info',
    phase === 'grid'
      ? `Grid <b>${race.riders.length}/16</b> · ${race.voting ? 'vote' : 'mulai'} dalam <b>${gridRemain} dtk</b> <button>${race.voting ? 'Lanjut vote' : 'Mulai sekarang'}</button>`
      : phase === 'idle'
        ? idleMarkup
        : '',
  )
  const lightsHtml = (step) => {
    const cls = step === 3 ? 'red' : step === 2 ? 'red' : step === 1 ? 'yellow' : 'green'
    const label = step > 0 ? String(step) : 'GO!'
    const l1 = step >= 1 && step <= 3 ? 'red on' : 'red'
    const l2 = step >= 1 && step <= 2 ? 'red on' : 'red'
    const l3 = step === 1 ? 'yellow on' : 'yellow'
    const l4 = step === 0 ? 'green on' : 'green'
    return `<span class="cd-lights" aria-hidden="true"><i class="${l1}"></i><i class="${l2}"></i><i class="${l3}"></i><i class="${l4}"></i></span><strong class="cd-num cd-${cls}">${label}</strong>`
  }
  const bannerEl = $('banner')
  const bannerMode =
    phase === 'lights'
      ? 'lights'
      : phase === 'race' && race.elapsed < 1.0 && race.time < 1.2
        ? 'go'
        : ''
  bannerEl.dataset.mode = bannerMode
  panel(
    'banner',
    phase === 'lights'
      ? lightsHtml(race.countdown > 0 ? race.countdown : 0)
      : phase === 'race' && race.elapsed < 1.0 && race.time < 1.2
        ? lightsHtml(0)
        : '',
  )
  const finishedCount = phase === 'race' && race.first != null ? race.riders.filter((q) => q.finish != null).length : 0
  panel(
    'line',
    phase === 'race' && race.first != null
      ? `Menunggu semua finis · <b>${finishedCount}/${race.riders.length}</b> selesai`
      : '',
  )
  const pit = race.wait.at(-1)
  panel(
    'waiting',
    !resultsScreen && pit ? '<b>PIT #' + race.wait.length + '</b> · ' + escape(pit.name) + '<br>Start berikutnya' : '',
  )
  panel(
    'podium',
    victory
      ? `<div class="podium-head"><h2>★ Hasil Balapan</h2><span class="podium-next">Ronde berikutnya · ${Math.ceil(8 - race.elapsed)} dtk</span></div><div class="results">${[1, 0, 2]
          .map((i) => {
            const q = race.order[i]
            return q
              ? `<div class="p-rank-${i + 1}"><b>${i + 1}</b><strong style="--color:${q.color}"><i></i>${escape(q.name)}</strong><span>${q.finish == null ? 'DNF' : i ? '+' + (q.finish - leader.finish).toFixed(3) : formatTime(q.finish)}</span></div>`
              : ''
          })
          .join('')}</div>`
      : '',
  )
  if ($('fps')) $('fps').textContent = fps + ' FPS · ' + $('view').width + ' × ' + $('view').height + ' piksel'
  if (audioIcon !== audio.active) syncAudio()
  audio.update(p, race, paused, view?.envState)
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
  if (ms - stats > 1300) {
    fps = Math.round((frames * 1000) / (ms - stats))
    if (stats && !paused) view.adapt(fps)
    frames = 0
    monitor()
    stats = ms
  }
  // Trigger preload immediately on phase transition before any podium/photo-finish work so the screen never stalls visibly
  if (race.phase !== lastHudPhase) {
    lastHud = ms
    hud()
    pfWaitFrames = race.phase === 'results' || race.phase === 'podium' ? 2 : 0
  }
  const poses = paused ? null : motion.sample(race, dt, shared ? 0.068 : 0.026)
  // Capture real 3D Photo Finish snapshot once on a close finish
  if ((race.phase === 'results' || race.phase === 'podium') && race.photoFinish) {
    if (pfWaitFrames > 0) {
      pfWaitFrames--
    } else {
      const pf = race.photoFinish
      const key = `${pf.round}:${pf.winner.id}:${pf.gapMs}`
      if (key !== pfCapturedKey) {
        pfCapturedKey = key
        pfImageUrl = view.capturePhotoFinish?.(race, pf) || ''
      }
    }
  } else if (race.phase !== 'results' && race.phase !== 'podium' && pfImageUrl) {
    pfImageUrl = ''
  }
  const image = view.draw(race, paused ? 0 : dt, poses)
  $('game').dataset.view = image.view
  labels(image)
  if (ms - lastHud >= 1000 / 30 || !lastHud) {
    lastHud = ms
    hud()
  }
  $('loading').hidden = true
  requestAnimationFrame(tick)
}
async function main() {
  await Promise.race([
    Promise.all(
      [
        'italic 900 48px Barlow',
        'italic 900 48px "Barlow Condensed"',
        'italic 800 24px Barlow',
        '700 16px Barlow',
      ].map((f) => document.fonts.load(f)),
    ).catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ])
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
  const reqArena = query.get('arena')
  if (shared && reqArena && arenaIds.includes(reqArena)) command('arena', reqArena)
  document.addEventListener('visibilitychange', () => {
    last = 0
    stats = 0
    frames = 0
  })
  requestAnimationFrame(tick)
  void unlockAudio()
}
main().catch((err) => {
  console.error(err)
  $('loading').querySelector('p').textContent =
    'Gagal memuat. Pastikan WebGL 2 aktif, lalu muat ulang. ' + err.message
})
