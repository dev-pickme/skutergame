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
import { Race, formatTime, gifts, DT, HZ, GRID_SECONDS } from './race.js'
import { track, LAP, arenaInfo } from './track.js'
import { createView } from './render.js'
import { RaceSound } from './sound.js'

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
  quality = 'Auto',
  camera = 'Otomatis',
  selected = 'Rose',
  lastName = '',
  connected = false,
  external = false
let last = 0,
  acc = 0,
  count = 0,
  stats = 0,
  frames = 0,
  fps = 0,
  delay,
  lastRows = '',
  sessionEnd = ''
const audio = new RaceSound()
const modes = ['Otomatis', 'Kejar', 'Duel', 'Udara']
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
  race = new Race(demo, { voting: !demo })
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
  $('status').querySelector('span').textContent = demo ? 'DEMO' : external ? 'RELAI' : 'LOKAL'
}
function input(e, fromServer = false) {
  if (e.type === 'end') {
    if (e.eventId === sessionEnd) return
    sessionEnd = e.eventId
    external = false
    lastName = ''
    session(false)
    toast('Sesi berakhir · Saldo NOS dihapus')
    return
  }
  if (fromServer) external = true
  if (race.demo && (fromServer || e.type === 'comment')) session(false)
  if (fromServer) $('status').querySelector('span').textContent = 'RELAI'
  const result = race.input(e)
  if (!result) return
  const [type, p, choice] = result
  if (type === 'gift') {
    const next = !race.riders.includes(p) && !race.wait.includes(p)
    toast(
      p.name +
        ' · ' +
        (next ? 'NOS siap · Komen untuk ikut' : (e.gift || 'Gift') + ' · ' + credit(p) + ' NOS dalam antrean'),
    )
  } else if (type === 'waiting') toast(p.name + ' · Start berikutnya · Antrean ' + (race.wait.indexOf(p) + 1))
  else if (type === 'vote') toast(p.name + ' vote ' + (race.voteStage === 'arena' ? 'Arena ' : 'LAP ') + choice)
  else if (type === 'join') toast(p.name + ' masuk ke grid')
  else toast(p.name + ' sudah ikut balapan')
  if (!fromServer && race.riders.includes(p)) race.focusId = p.id
}
function relay() {
  if (location.protocol === 'file:') return
  const source = new EventSource('./events')
  source.onopen = () => (connected = true)
  source.onerror = () => {
    if (connected) toast('Relai terputus · Balapan berlanjut')
    connected = false
  }
  source.onmessage = (e) => {
    try {
      input(JSON.parse(e.data), true)
    } catch (err) {
      console.warn(err)
    }
  }
}
function modal(title, html, submit) {
  $('heading').textContent = title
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
  const voteHint =
    race.phase === 'arenaVote'
      ? 'Vote arena dengan menulis A atau B.'
      : race.phase === 'lapVote'
        ? 'Vote jarak dengan menulis 3, 5, atau 10.'
        : ''
  modal(
    'Ikut balap',
    `
    <p>${voteHint || (race.demo ? 'Komentar pertama akan membuka grid baru dan mengakhiri demo.' : (race.phase === 'grid' && race.riders.length < 16) || race.phase === 'idle' ? 'Kirim komentar apa saja untuk masuk ke grid.' : 'Kamu akan masuk antrean start berikutnya.')}</p>
    <label>Nama penonton<input name="name" required autocomplete="off" maxlength="22" placeholder="Contoh: Rani" value="${escape(lastName)}"></label>
    <label>Komentar<input name="message" required maxlength="140" value="Gas!" autocomplete="off"></label>
    <button class="primary"><i data-lucide="message-circle"></i>Kirim komentar</button>`,
    (data) => {
      const name = data.get('name').trim()
      if (!name || !data.get('message').trim()) return false
      lastName = name
      audio.enable()
      input({
        type: 'comment',
        eventId: crypto.randomUUID(),
        userId: 'local:' + name.toLowerCase(),
        name,
        comment: data.get('message').trim(),
      })
    },
  )
  fields.querySelector('input').select()
}
function sendGift() {
  const users = Array.from(race.users.values()).filter((p) => !p.cpu)
  const initial = race.focus?.cpu ? users[0] : race.focus
  modal(
    'Kirim Gift',
    `
    <p>Simulasi tanpa transaksi. Setiap Gift menambah 5 detik NOS untuk skuter pengirim.</p>
    <label>Pengirim<select name="sender">${users.map((p) => `<option value="${escape(p.id)}" ${p === initial ? 'selected' : ''}>#${p.number} · ${escape(p.name)}</option>`).join('')}
    <option value="">Penonton baru</option></select></label>
    <label id="newUser" hidden>Nama penonton<input name="name" maxlength="22" placeholder="Nama pengirim" autocomplete="off"></label>
    <div class="gift-options">${Object.entries(gifts)
      .map(
        ([g, d]) =>
          `<label><input type="radio" name="gift" value="${g}" ${selected === g ? 'checked' : ''}><b>${d.icon}</b>${g}<small>+${Math.round(d.torque * 100)}% torsi</small></label>`,
      )
      .join('')}</div>
    <p id="giftDesc"></p>
    <button class="primary"><i data-lucide="zap"></i>Kirim Gift</button>`,
    (data) => {
      const id = data.get('sender'),
        name = data.get('name').trim()
      if (!id && !name) return false
      if (!id && race.demo) session(false)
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
      gifts[g].cap +
      ' km/jam · ' +
      (p ? 'Antrean NOS ' + credit(p) : 'Komen untuk ikut setelah mengirim Gift.')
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
        race.focusId = frozen[el.dataset.row].id
        dialog.close()
      }),
  )
}
function settings() {
  modal(
    'Pengaturan',
    `<label>Kualitas grafis<select id="quality">${['Auto', 'Tinggi', 'Hemat'].map((s) => `<option ${s === quality ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
    <p id="fps">${fps} FPS · ${$('view').width} × ${$('view').height} piksel</p>
    <button id="stream" type="button" class="primary">Mode siaran 9:16</button>
    <p>Kontrol disembunyikan saat siaran. Tekan Esc atau ketuk bagian atas untuk keluar.</p>
    <button id="reset" type="button" class="secondary">Atur ulang sesi</button>`,
  )
  $('quality').onchange = (e) => {
    quality = e.target.value
    view.setQuality(quality)
  }
  $('stream').onclick = () => {
    dialog.close()
    stream(true)
  }
  $('reset').onclick = () =>
    modal(
      'Atur ulang sesi?',
      `<p>Semua pembalap, antrean, dan saldo NOS akan dihapus. Mode demo akan dimulai kembali.</p>
    <button class="primary">Mulai ulang demo</button>`,
      () => {
        external = false
        lastName = ''
        session(true)
        pause(false)
      },
    )
}
function stream(on) {
  document.body.classList.toggle('broadcast', on)
  $('exitStream').hidden = !on
  view.resize()
}
function showStatus() {
  modal(
    'Status sesi',
    `<p>${race.demo ? 'Mode demo menampilkan delapan pembalap contoh. Kirim komentar untuk membuka grid baru.' : 'Ronde ' + race.round + ' · ' + race.riders.length + ' pembalap · ' + race.wait.length + ' dalam antrean'}</p>
    <p>${location.protocol === 'file:' ? 'Versi offline berjalan tanpa relai. Buka Jalankan.cmd untuk menerima data dari konektor.' : 'Relai lokal ' + (connected ? 'terhubung' : 'tidak terhubung') + '. ' + (external ? 'Data masuk melalui relai lokal.' : 'Belum ada peristiwa dari konektor eksternal.')} Akun TikTok LIVE memerlukan konektor tersendiri.</p>
    <button class="primary" type="button" id="newComment">Simulasikan komentar</button>`,
  )
  $('newComment').onclick = comment
}
function pause(on) {
  paused = on
  $('paused').hidden = !on
  button('pause', on ? 'play' : 'pause', on ? 'Lanjutkan' : 'Jeda', 'Spasi')
}
function setCamera(m) {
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
    if (el) race.focusId = race.riders[Number(el.dataset.idx)].id
  }
  $('rows').onpointerdown = selectRider
  $('rows').onclick = selectRider
  $('info').onclick = (e) => {
    if (e.target.closest('button')) {
      audio.enable()
      race.start()
    }
  }
  $('exitStream').onclick = () => stream(false)
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.camera')) $('choices').hidden = true
  })
  document.addEventListener('keydown', (e) => {
    if (dialog.open || e.repeat) return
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
    if (e.key === 'j') comment()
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
function mapPos(d) {
  const { x, z } = track(d)
  return [251 - z * 1.82 + (x - 50) * 0.44, 148 + (x - 50) * 1.73 + z * 0.32]
}
function minimap() {
  const c = map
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
  $('standing').hidden = !p || victory
  $('gauge').hidden = !p || phase === 'podium'
  $('map').hidden = victory
  $('game').classList.toggle('victory', victory)
  $('total').textContent = race.riders.length
  $('lap').textContent = leader ? Math.min(race.laps, Math.floor(leader.d / LAP) + 1) : 1
  $('lapTotal').textContent = '/' + race.laps
  $('arenaName').textContent = arenaInfo(race.arena).name
  $('timer').textContent = formatTime(race.first ?? race.time)
  const top = race.order.slice(0, 5)
  if (p && !top.includes(p)) top[4] = p
  const rows = top
    .map((q) => {
      const n = race.order.indexOf(q)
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
    $('rows').innerHTML = rows
    lastRows = rows
  }
  const speed = Math.round((p?.speed || 0) * 3.6)
  $('speed').textContent = speed
  Array.from($('segments').children).forEach((s, i) =>
    s.setAttribute('stroke', i < (speed / 72) * 44 ? (i > 37 ? '#ff642b' : '#ffdf12') : '#ffffff55'),
  )
  $('nos').textContent = p?.nos ? (p.remain / HZ).toFixed(1) + 's' : p && credit(p) ? '×' + credit(p) : ''
  for (const [i, b] of Array.from($('bars').children).entries())
    b.style.background = p?.nos && i < p.remain / 30 ? gifts[p.nos].color : ''
  minimap()
  panel(
    'info',
    phase === 'arenaVote'
      ? `Vote arena <b>A · ${race.voteCounts('arena').A}</b> / <b>B · ${race.voteCounts('arena').B}</b> · ${race.countdown} dtk`
      : phase === 'lapVote'
        ? `Vote LAP <b>3 · ${race.voteCounts('lap')[3]}</b> / <b>5 · ${race.voteCounts('lap')[5]}</b> / <b>10 · ${race.voteCounts('lap')[10]}</b> · ${race.countdown} dtk`
        : phase === 'grid'
      ? `Grid <b>${race.riders.length}/16</b> · mulai dalam <b>${Math.max(0, Math.ceil(GRID_SECONDS - race.elapsed))} dtk</b> <button>Mulai sekarang</button>`
      : phase === 'idle'
        ? 'Komen untuk ikut balapan'
        : race.replay
          ? 'Putar ulang · Finis'
          : '',
  )
  panel(
    'banner',
    phase === 'arenaVote'
      ? `<strong>VOTE ARENA</strong> <b>${race.countdown}</b>`
      : phase === 'lapVote'
        ? `<strong>VOTE LAP</strong> <b>${race.countdown}</b>`
        : phase === 'grid'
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
  if (!paused) acc += Math.min(dt, 0.5)
  while (acc >= DT - 1e-9) {
    race.step()
    acc -= DT
  }
  frames++
  if (ms - stats > 2200) {
    fps = Math.round((frames * 1000) / (ms - stats))
    if (stats && !paused) view.adapt(fps)
    frames = 0
    stats = ms
  }
  const image = view.draw(race, paused ? 0 : dt)
  labels(image)
  if (count++ % 2 === 0 || dt > 0.03 || paused) hud()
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
  session(!location.search.includes('local=1'))
  bind()
  gauge()
  if (location.search.includes('stream=1') || location.pathname === '/overlay') stream(true)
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
