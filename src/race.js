import { LAP, clamp, bend, mod, arenaIds, arenaInfo, arenaLap, setArena as setTrackArena } from './track.js'

export const HZ = 60,
  DT = 1 / HZ,
  BASE_SPEED = 100,
  END = 2 * LAP,
  GRID_SECONDS = 60,
  VOTE_SECONDS = 10,
  RESULTS_SECONDS = 6,
  FINISH_TIMEOUT = 120,
  LAP_OPTIONS = Object.freeze([3, 5, 10]),
  SECTORS = 44

function sampleLine(line, d, lap = LAP) {
  const f = mod(d / lap, 1) * SECTORS
  const i = Math.floor(f),
    t = f - i
  const g = (k) => line[mod(k, SECTORS)]
  const p0 = g(i - 1),
    p1 = g(i),
    p2 = g(i + 1),
    p3 = g(i + 2)
  const t2 = t * t,
    t3 = t2 * t
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  )
}

const trainedCache = new Map()
export function trainTrackLine(arenaId = 'A') {
  if (trainedCache.has(arenaId)) return trainedCache.get(arenaId)
  const lap = arenaLap(arenaId)
  const ds = lap / SECTORS
  const line = Array.from({ length: SECTORS }, (_, i) => {
    const b = bend((i + 0.5) * ds)
    const bNext = bend((i + 2.5) * ds)
    const bPrev = bend((i - 1.5) * ds)
    if (Math.abs(b) > 0.015) return Math.sign(b) * clamp(Math.abs(b) * 68, 1.5, 3.7)
    if (Math.abs(bNext) > 0.022) return -Math.sign(bNext) * 2.6
    if (Math.abs(bPrev) > 0.022) return -Math.sign(bPrev) * 2.1
    return 0
  })
  const sectorCost = (lineArr, i, x) => {
    const d = (i + 0.5) * ds
    const b = bend(d)
    const bAhead = bend(d + 8)
    const bNext = bend(d + 16)
    const xPrev = lineArr[mod(i - 1, SECTORS)],
      xNext = lineArr[mod(i + 1, SECTORS)]
    const prevSlope = Math.abs(x - xPrev),
      nextSlope = Math.abs(xNext - x)
    const apexAlign = x * b > 0 ? clamp(Math.abs(x) / 3.6, 0, 1) : 0
    const lineHelp = x * b > 0 ? 0.88 - apexAlign * 0.06 : 1.04
    const rawCurv = Math.max(Math.abs(b), Math.abs(bAhead) * 0.84, Math.abs(bNext) * 0.55) * lineHelp
    const effCurv = rawCurv / (1 + rawCurv * 1.65)
    const vmax = Math.min(BASE_SPEED / 3.6, Math.sqrt(10.2 / Math.max(0.006, effCurv)))
    // Also evaluate previous sector speed to penalize unnecessary heavy braking & reward smooth high-exit arcs
    const dPrev = (mod(i - 1, SECTORS) + 0.5) * ds
    const bPrev = bend(dPrev)
    const prevCurv = Math.abs(bPrev) * (xPrev * bPrev > 0 ? 0.84 : 1.04)
    const vPrev = Math.min(BASE_SPEED / 3.6, Math.sqrt(10.2 / Math.max(0.006, prevCurv / (1 + prevCurv * 1.65))))
    const brakeLoss = Math.max(0, vPrev - vmax) * 0.028
    const arcLen = ds * clamp(1 - x * b, 0.72, 1.28)
    const transitionPenalty = (prevSlope * prevSlope + nextSlope * nextSlope) * 0.017
    return arcLen / Math.max(8, vmax) + transitionPenalty + brakeLoss
  }
  const cands = [-3.85, -3.2, -2.4, -1.5, -0.75, 0, 0.75, 1.5, 2.4, 3.2, 3.85]
  for (let epoch = 0; epoch < 36; epoch++) {
    for (let i = 0; i < SECTORS; i++) {
      let bestX = line[i],
        bestCost = sectorCost(line, i, bestX)
      for (const cx of cands) {
        const c = sectorCost(line, i, cx)
        if (c < bestCost) {
          bestCost = c
          bestX = cx
        }
      }
      line[i] = line[i] + (bestX - line[i]) * 0.65
    }
  }
  const sectorTimes = Array.from({ length: SECTORS }, (_, i) => sectorCost(line, i, line[i]))
  const res = {
    policy: line,
    sectorTimes,
    lapTime: sectorTimes.reduce((a, b) => a + b, 0),
  }
  trainedCache.set(arenaId, res)
  return res
}
export const giftTiers = Object.freeze([
  { id: 'c1', coins: 1, label: '1 koin (±Rp240–Rp250)', torque: 0.15, cap: 112, seconds: 5, color: '#409bff' },
  { id: 'c5', coins: 5, label: '5 koin (±Rp1.250)', torque: 0.19, cap: 116, seconds: 6, color: '#38bdf8' },
  { id: 'c10', coins: 10, label: '9–10 koin (±Rp2.250–Rp2.500)', torque: 0.23, cap: 120, seconds: 7, color: '#2dd4bf' },
  { id: 'c20', coins: 20, label: '20 koin (±Rp5.000)', torque: 0.27, cap: 125, seconds: 8, color: '#29f5fa' },
  { id: 'c30', coins: 30, label: '30 koin (±Rp7.500)', torque: 0.31, cap: 129, seconds: 9, color: '#37bd6b' },
  { id: 'c100', coins: 100, label: '99–100 koin (±Rp24.750–Rp25.000)', torque: 0.35, cap: 133, seconds: 10, color: '#84cc16' },
  { id: 'c150', coins: 150, label: '150 koin (±Rp37.500)', torque: 0.39, cap: 137, seconds: 11, color: '#f472b6' },
  { id: 'c177', coins: 177, label: '169–177 koin (±Rp42.250–Rp44.250)', torque: 0.43, cap: 141, seconds: 12, color: '#c084fc' },
  { id: 'c199', coins: 199, label: '199 koin (±Rp49.750)', torque: 0.47, cap: 145, seconds: 13, color: '#a855f7' },
  { id: 'c300', coins: 300, label: '299–300 koin (±Rp74.750–Rp75.000)', torque: 0.51, cap: 149, seconds: 14, color: '#fb923c' },
  { id: 'c399', coins: 399, label: '399 koin (±Rp99.750)', torque: 0.55, cap: 153, seconds: 15, color: '#f59e0b' },
  { id: 'vip1', coins: 1000, label: '1.000 koin (VIP)', torque: 0.59, cap: 157, seconds: 16, color: '#bd78ff' },
  { id: 'vip2', coins: 29999, label: '29.999 koin (Sultan)', torque: 0.65, cap: 163, seconds: 18, color: '#ffc529' },
])
const tierMap = Object.fromEntries(giftTiers.map((t) => [t.id, t]))
const mkGift = (tierId, icon, label, coins, aliases = []) => {
  const t = tierMap[tierId]
  return { torque: t.torque, cap: t.cap, seconds: t.seconds, color: t.color, icon, label, coins, tierId, aliases }
}
export const gifts = {
  // 1 koin (±Rp240–Rp250)
  Rose: mkGift('c1', '🌹', 'Mawar (Rose)', 1, ['mawar', 'mawar (rose)', 'rose']),
  Kopi: mkGift('c1', '☕', 'Kopi', 1, ['coffee', 'kopi']),
  'Love Letter': mkGift('c1', '💌', 'Love Letter', 1, ['love letter', 'surat cinta']),
  'Sepak Bola': mkGift('c1', '⚽', 'Sepak Bola', 1, ['sepak bola', 'football', 'soccer']),
  GG: mkGift('c1', '🎮', 'GG', 1, ['gg']),
  // 5 koin (±Rp1.250)
  'Jari Hati': mkGift('c5', '🫰', 'Jari Hati', 5, ['jari hati', 'finger heart']),
  'Tempe Tofu': mkGift('c5', '🧈', 'Tempe Tofu', 5, ['tempe tofu', 'tempe', 'tofu']),
  // 9–10 koin (±Rp2.250–Rp2.500)
  'Botol Harapan': mkGift('c10', '🍾', 'Botol Harapan', 9, ['botol harapan', 'wishing bottle']),
  Snowboard: mkGift('c10', '🏂', 'Snowboard', 10, ['snowboard']),
  Lollipop: mkGift('c10', '🍭', 'Lollipop', 10, ['lollipop', 'lolipop']),
  Gamepad: mkGift('c10', '🕹️', 'Gamepad', 10, ['gamepad', 'controller']),
  Helm: mkGift('c10', '🪖', 'Helm', 10, ['helm', 'helmet']),
  // 20 koin (±Rp5.000)
  Parfum: mkGift('c20', '🧴', 'Parfum', 20, ['parfum', 'perfume']),
  Bedug: mkGift('c20', '🥁', 'Bedug', 20, ['bedug']),
  'Heart Me': mkGift('c20', '💖', 'Heart Me', 20, ['heart me']),
  // 30 koin (±Rp7.500)
  Donat: mkGift('c30', '🍩', 'Donat', 30, ['donat', 'donut', 'doughnut']),
  'Buket Bunga': mkGift('c30', '💐', 'Buket Bunga', 30, ['buket bunga', 'bouquet', 'flower bouquet']),
  // 99–100 koin (±Rp24.750–Rp25.000)
  Topi: mkGift('c100', '🧢', 'Topi', 99, ['topi', 'hat', 'cap']),
  Mahkota: mkGift('c100', '👑', 'Mahkota', 99, ['mahkota', 'crown']),
  Origami: mkGift('c100', '🦢', 'Origami', 99, ['origami']),
  Hati: mkGift('c100', '❤️', 'Hati', 100, ['hati', 'heart']),
  Konfeti: mkGift('c100', '🎉', 'Konfeti', 100, ['konfeti', 'confetti']),
  // 150 koin (±Rp37.500)
  Ciuman: mkGift('c150', '💋', 'Ciuman', 150, ['ciuman', 'kiss']),
  // 169–177 koin (±Rp42.250–Rp44.250)
  'Kupu-kupu': mkGift('c177', '🦋', 'Kupu-kupu', 169, ['kupu-kupu', 'kupu kupu', 'butterfly']),
  'Not Musik': mkGift('c177', '🎵', 'Not Musik', 169, ['not musik', 'music note']),
  'Topi Penyihir': mkGift('c177', '🧙', 'Topi Penyihir', 177, ['topi penyihir', 'witch hat']),
  // 199 koin (±Rp49.750)
  Kacamata: mkGift('c199', '🕶️', 'Kacamata', 199, ['kacamata', 'sunglasses', 'glasses']),
  'Gembok dan Kunci': mkGift('c199', '🔐', 'Gembok dan Kunci', 199, ['gembok dan kunci', 'lock and key']),
  'Ski Goggles': mkGift('c199', '🥽', 'Ski Goggles', 199, ['ski goggles']),
  // 299–300 koin (±Rp74.750–Rp75.000)
  'Sarung Tinju': mkGift('c300', '🥊', 'Sarung Tinju', 299, ['sarung tinju', 'boxing gloves']),
  "Rock'n'Roll": mkGift('c300', '🤘', "Rock'n'Roll", 299, ["rock'n'roll", 'rock n roll', 'rocknroll']),
  'Nasi Tumpeng': mkGift('c300', '🍚', 'Nasi Tumpeng', 300, ['nasi tumpeng', 'tumpeng']),
  'Balon Joget': mkGift('c300', '🎈', 'Balon Joget', 300, ['balon joget', 'dancing balloon']),
  // 399 koin (±Rp99.750)
  'Mimpi Indah': mkGift('c399', '🌙', 'Mimpi Indah', 399, ['mimpi indah', 'sweet dreams']),
  Ayunan: mkGift('c399', '🎠', 'Ayunan', 399, ['ayunan', 'swing']),
  // VIP Sultan
  Galaxy: mkGift('vip1', '🌌', 'Galaxy', 1000, ['galaxy']),
  Lion: mkGift('vip2', '🦁', 'Lion', 29999, ['lion', 'singa']),
}
const giftAliasLookup = new Map()
for (const [key, cfg] of Object.entries(gifts)) {
  giftAliasLookup.set(key.toLowerCase(), key)
  giftAliasLookup.set(cfg.label.toLowerCase(), key)
  for (const a of cfg.aliases) giftAliasLookup.set(a.toLowerCase(), key)
}
export function resolveGift(raw) {
  if (!raw) return 'Rose'
  const str = String(raw).trim()
  if (Object.hasOwn(gifts, str)) return str
  const norm = str.toLowerCase().replace(/\s+/g, ' ')
  return giftAliasLookup.get(norm) || 'Rose'
}
const colors = [
  '#ffdf09',
  '#ff3033',
  '#2974fc',
  '#00c8ff',
  '#fe6b20',
  '#b65eff',
  '#f944a8',
  '#f5f7fa',
  '#5ba8ff',
  '#ff5c8a',
  '#d33853',
  '#ffa131',
  '#6b7bff',
  '#c99700',
  '#d587ec',
  '#88a9c4',
]
const numbers = [7, 21, 46, 18, 33, 12, 88, 99, 23, 66, 14, 95, 17, 91, 85, 56]
const names = ['Raka', 'Dimas', 'Nadia', 'Ardi', 'Satria', 'Bima', 'Salsa', 'Reza']
const snapshot = (p) => ({
  id: p.id,
  d: p.d,
  side: p.side,
  speed: p.speed,
  lean: p.lean,
  steer: p.steer || 0,
  acc: p.acc,
  nos: p.nos,
  nosPaused: false,
  nosCorner: Boolean(p.nosCorner),
  wheelie: p.wheelie || 0,
  drift: p.drift,
  rub: p.rub || 0,
  rubDir: p.rubDir || 0,
  fall: p.fall || 0,
  fallDir: p.fallDir || 1,
})
export function formatTime(sec) {
  const ms = Math.max(0, Math.floor(sec * 1000 + 0.0001))
  return (
    String(Math.floor(ms / 60000)).padStart(2, '0') +
    ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') +
    '.' +
    String(ms % 1000).padStart(3, '0')
  )
}
export const isJoin = e => e.type === 'comment' && String(e.comment ?? e.message ?? e.text ?? '').trim() === '!akubang'
export class Race {
  constructor(demo = true, options = {}) {
    this.demo = demo
    this.voting = Boolean(options.voting)
    this.users = new Map()
    this.seen = new Set()
    this.streaks = new Map()
    this.riders = []
    this.wait = []
    this.time = this.elapsed = this.now = 0
    this.round = 0
    this.phase = 'idle'
    this.history = []
    this.order = []
    this.focusId = ''
    this.autoCamera = true
    this.giftFocusId = ''
    this.autoLockUntil = 0
    this.autoCooldown = 0
    this.duelRivalId = ''
    this.duelTime = 0
    this.duelMode = false
    this.prevRank = new Map()
    this.preferredArena = arenaInfo(options.arena || 'A').id
    this.arena = this.preferredArena
    this.laps = 2
    this.endDistance = this.laps * arenaLap(this.arena)
    this.lastWinner = null
    this.reigningChamp = null
    this.streakChampion = null
    this.fastestRecord = null
    this.raceHistory = []
    this.photoFinish = null
    this.records = new Map()
    this.topRank = null
    this.topChampions = []
    const baseTrain = trainTrackLine(this.arena)
    this.globalPolicy = [...baseTrain.policy]
    this.bestSector = baseTrain.sectorTimes.map((t) => t * 1.18)
    this.voteStage = null
    this.voteCountdown = 0
    this.votes = { lap: new Map(), arena: new Map() }
    this.onEvent = () => {}
    if (demo) this.showcase()
  }
  setArenaChoice(id) {
    const next = arenaInfo(id).id
    this.preferredArena = next
    if (this.demo) {
      this.arena = next
      setTrackArena(next)
      this.riders = []
      this.order = []
      this.history = []
      this.first = null
      this.users.clear()
      this.endDistance = this.laps * arenaLap(next)
      const baseTrain = trainTrackLine(next)
      this.globalPolicy = [...baseTrain.policy]
      this.bestSector = baseTrain.sectorTimes.map((t) => t * 1.18)
      this.showcase()
      return true
    }
    if (this.phase === 'race') return false
    this.arena = next
    setTrackArena(next)
    this.endDistance = this.laps * arenaLap(next)
    const baseTrain = trainTrackLine(next)
    this.globalPolicy = [...baseTrain.policy]
    this.bestSector = baseTrain.sectorTimes.map((t) => t * 1.18)
    for (const p of this.riders) {
      p.policy = [...this.globalPolicy]
      p.bestSectorScore = Array(SECTORS).fill(Infinity)
    }
    return true
  }
  user(userId, name, cpu = false, username = '') {
    const id = String(userId)
    if (!this.users.has(id)) {
      const i = this.users.size
      this.users.set(id, {
        id,
        name: (String(name || id).trim() || 'Pembalap').slice(0, 24),
        username: (String(username || name || id).trim() || 'pembalap').slice(0, 32),
        color: colors[i % colors.length],
        number: numbers[i % 16] + 100 * Math.floor(i / 16),
        cpu,
        credits: [],
        nos: null,
        remain: 0,
        pulse: 0,
        policy: [...trainTrackLine(this.arena).policy],
        explore: 0.24,
        learnEpochs: 0,
        bestLap: Infinity,
      })
    }
    return this.users.get(id)
  }
  canSpectate(id) {
    const p = this.riders.find((r) => r.id === id)
    return Boolean(p && p.finish == null)
  }
  get focus() {
    const current = this.riders.find((p) => p.id === this.focusId)
    if (this.phase === 'race' && current?.finish != null) {
      return this.order.find((p) => p.finish == null) || current
    }
    return current || this.riders[0]
  }
  get replay() {
    if (this.phase !== 'results' || !this.close || this.elapsed >= 3.6) return null
    const start = this.order[0].finish - 0.55
    return this.history.find((h) => h.t >= start + this.elapsed * 0.28)?.poses
  }
  get close() {
    return this.order[1]?.finish != null && this.order[1].finish - this.order[0].finish < 0.25
  }
  voteChoice(text, stage = 'lap') {
    const raw = String(text || '').trim().toUpperCase()
    if (!raw) return null
    const tokens = raw.match(/[A-Z0-9]+/g) || []
    if (stage === 'arena') {
      for (const token of tokens) {
        if (token === 'A' || token === 'PELABUHAN') return 'A'
        if (token === 'B' || token === 'NYC' || token === 'NY' || token === 'NEWYORK' || token === 'YORK') return 'B'
      }
      return null
    }
    if (stage !== 'lap') return null
    const token = tokens.find((value) => LAP_OPTIONS.includes(Number(value)))
    return token ? Number(token) : null
  }
  voteCounts(stage = 'lap') {
    if (stage === 'arena') {
      const counts = Object.fromEntries(arenaIds.map((id) => [id, 0]))
      for (const choice of this.votes.arena.values()) if (choice in counts) counts[choice]++
      return counts
    }
    const counts = { 3: 0, 5: 0, 10: 0 }
    for (const choice of this.votes.lap.values()) counts[choice]++
    return counts
  }
  pickVote(stage = 'lap') {
    if (stage === 'arena') {
      if (!this.votes.arena.size) return this.preferredArena || this.arena || 'A'
      const counts = this.voteCounts('arena')
      const highest = Math.max(...arenaIds.map((id) => counts[id]))
      const tied = arenaIds.filter((id) => counts[id] === highest)
      return tied.includes(this.arena) ? this.arena : tied[Math.floor(Math.random() * tied.length)]
    }
    const options = [...LAP_OPTIONS]
    const counts = this.voteCounts('lap')
    const highest = Math.max(...options.map((option) => counts[option]))
    const tied = options.filter((option) => counts[option] === highest)
    return tied[Math.floor(Math.random() * tied.length)]
  }
  beginVote(stage = 'arena') {
    this.voteStage = stage
    this.voteCountdown = VOTE_SECONDS
    this.votes[stage].clear()
    this.setPhase(stage + 'Vote')
    this.onEvent('vote', { stage, countdown: this.voteCountdown, counts: this.voteCounts(stage) })
  }
  finishVote(stage = 'lap') {
    if (stage === 'arena') {
      const choice = this.pickVote('arena')
      this.setArenaChoice(choice)
      this.onEvent('voteResult', {
        stage: 'arena',
        choice,
        counts: this.voteCounts('arena'),
        random: ![...this.votes.arena.values()].length,
      })
      this.beginVote('lap')
      return
    }
    const choice = this.pickVote('lap')
    this.laps = choice
    this.endDistance = this.laps * arenaLap(this.arena)
    this.onEvent('voteResult', {
      stage: 'lap',
      choice,
      arena: this.arena,
      counts: this.voteCounts('lap'),
      random: ![...this.votes.lap.values()].length,
    })
    this.voteStage = null
    this.launch()
  }
  castVote(p, stage, choice) {
    if (!choice || !this.votes[stage]) return false
    this.votes[stage].set(p.id, choice)
    this.onEvent('vote', { stage, countdown: this.voteCountdown, counts: this.voteCounts(stage), user: p.id })
    return true
  }
  setPhase(phase) {
    this.phase = phase
    this.elapsed = 0
    this.countdown = phase === 'grid' ? GRID_SECONDS : phase === 'lights' ? 3 : phase.endsWith('Vote') ? VOTE_SECONDS : 0
    if (phase.endsWith('Vote')) this.voteCountdown = VOTE_SECONDS
    if (phase === 'race') this.resultsRecorded = false
    if ((phase === 'results' || phase === 'podium') && !this.resultsRecorded) {
      this.resultsRecorded = true
      this.rank()
      const champ = this.order.find((q) => q.finish != null)
      const runnerUp = this.order[1]?.finish != null ? this.order[1] : null
      this.photoFinish = null
      if (champ && runnerUp && this.close) {
        const ft = champ.finish
        let exactPoses = null
        if (this.history.length >= 2) {
          let hi = this.history.findIndex((h) => h.t >= ft)
          if (hi <= 0) exactPoses = this.history[0].poses
          else {
            const a = this.history[hi - 1],
              b = this.history[hi]
            const frac = clamp((ft - a.t) / Math.max(1e-5, b.t - a.t), 0, 1)
            exactPoses = a.poses.map((pa, idx) => {
              const pb = b.poses[idx] || pa
              return {
                ...pb,
                d: pa.d + (pb.d - pa.d) * frac,
                side: pa.side + (pb.side - pa.side) * frac,
                lean: pa.lean + (pb.lean - pa.lean) * frac,
                steer: (pa.steer || 0) + ((pb.steer || 0) - (pa.steer || 0)) * frac,
                speed: pa.speed + (pb.speed - pa.speed) * frac,
                wheelie: (pa.wheelie || 0) + ((pb.wheelie || 0) - (pa.wheelie || 0)) * frac,
              }
            })
          }
        }
        if (!exactPoses) {
          exactPoses = this.riders.map((q) => ({
            ...snapshot(q),
            d:
              q.id === champ.id
                ? this.endDistance
                : q.finish != null
                  ? this.endDistance - Math.max(0, (q.finish - ft) * Math.max(1, q.speed))
                  : q.d,
          }))
        } else {
          // Align exact winner front tyre onto the checkered finish line for crisp photo-finish framing
          const wp = exactPoses.find((p) => p.id === champ.id)
          const shift = wp ? this.endDistance - wp.d : 0
          if (Math.abs(shift) < 2.2) exactPoses = exactPoses.map((p) => ({ ...p, d: p.d + shift }))
        }
        this.photoFinish = {
          round: Math.max(1, this.round),
          gapMs: Math.max(1, Math.round((runnerUp.finish - champ.finish) * 1000)),
          winner: { id: champ.id, name: champ.name, number: champ.number, color: champ.color, finish: champ.finish },
          runnerUp: { id: runnerUp.id, name: runnerUp.name, number: runnerUp.number, color: runnerUp.color, finish: runnerUp.finish },
          poses: exactPoses,
        }
      }
      if (champ) {
        this.lastWinner = {
          id: champ.id,
          name: champ.name,
          number: champ.number,
          color: champ.color,
          finish: champ.finish,
          round: Math.max(1, this.round),
        }
        const curStreak = this.reigningChamp?.id === champ.id ? this.reigningChamp.streak + 1 : 1
        this.reigningChamp = {
          id: champ.id,
          name: champ.name,
          number: champ.number,
          color: champ.color,
          finish: champ.finish,
          round: Math.max(1, this.round),
          streak: curStreak,
        }
        if (!this.streakChampion || curStreak >= this.streakChampion.streak) {
          this.streakChampion = { ...this.reigningChamp }
        }
        this.raceHistory.unshift({
          round: Math.max(1, this.round),
          winner: { id: champ.id, name: champ.name, number: champ.number, color: champ.color },
          finish: champ.finish,
          runnerUp: runnerUp ? { name: runnerUp.name, color: runnerUp.color, number: runnerUp.number } : null,
          gapMs: runnerUp ? Math.max(1, Math.round((runnerUp.finish - champ.finish) * 1000)) : null,
          streak: curStreak,
          players: this.riders.length,
          laps: this.laps,
          photoFinish: Boolean(this.photoFinish),
        })
        if (this.raceHistory.length > 30) this.raceHistory.length = 30
      }
      for (const [rankIdx, q] of this.order.entries()) {
        if (q.finish == null) continue
        const rec = this.records.get(q.id) || {
          id: q.id,
          name: q.name,
          number: q.number,
          color: q.color,
          wins: 0,
          podiums: 0,
          streak: 0,
          bestStreak: 0,
          bestRank: Infinity,
          bestTime: Infinity,
          races: 0,
        }
        rec.name = q.name
        rec.color = q.color
        rec.number = q.number
        if (rankIdx === 0) {
          rec.wins++
          rec.streak = this.reigningChamp?.id === q.id ? this.reigningChamp.streak : 1
          rec.bestStreak = Math.max(rec.bestStreak || 0, rec.streak)
        } else {
          rec.streak = 0
        }
        if (rankIdx < 3) rec.podiums++
        rec.bestRank = Math.min(rec.bestRank, rankIdx + 1)
        rec.bestTime = Math.min(rec.bestTime, q.finish)
        rec.races++
        this.records.set(q.id, rec)
        if (!this.fastestRecord || q.finish < this.fastestRecord.finish) {
          this.fastestRecord = {
            id: q.id,
            name: q.name,
            number: q.number,
            color: q.color,
            finish: q.finish,
            laps: this.laps,
            round: Math.max(1, this.round),
          }
        }
      }
      this.refreshLeaderboard()
      if (!this.demo) {
        this.onEvent('hallOfFame', this.exportHallOfFame())
        const arena = arenaInfo(this.arena)
        this.onEvent('raceComplete', {
          round: Math.max(1, this.round),
          arenaId: arena.id,
          arenaName: arena.name,
          laps: this.laps,
          totalDistance: this.endDistance,
          playerCount: this.riders.length,
          winner: champ
            ? {
                id: champ.id,
                name: champ.name,
                username: champ.username || '',
                number: champ.number,
                color: champ.color,
                finish: champ.finish,
              }
            : null,
          runnerUp: runnerUp ? { name: runnerUp.name, number: runnerUp.number, color: runnerUp.color } : null,
          gapMs: champ && runnerUp ? Math.max(1, Math.round((runnerUp.finish - champ.finish) * 1000)) : null,
          streak: this.reigningChamp?.id === champ?.id ? this.reigningChamp.streak : 1,
          photoFinish: Boolean(this.photoFinish),
          standings: this.order.map((q, idx) => ({
            id: q.id,
            name: q.name,
            username: q.username || '',
            color: q.color,
            number: q.number,
            cpu: Boolean(q.cpu),
            rank: idx + 1,
            finish: q.finish ?? null,
            d: q.d,
            crashes: q.crashes || 0,
            peakSpeedKmh: Math.round((q.peakSpeed || q.speed || 0) * 3.6),
          })),
        })
      }
    }
    if (phase === 'race') {
      this.autoLockUntil = this.now + 10.5
      this.autoCooldown = this.now + 10.5
    }
    this.onEvent('phase', phase)
    if (this.countdown) this.onEvent('countdown', this.countdown)
  }
  refreshLeaderboard() {
    const ranked = [...this.records.values()].sort(
      (a, b) =>
        b.wins - a.wins ||
        (b.bestStreak || 0) - (a.bestStreak || 0) ||
        b.podiums - a.podiums ||
        a.bestRank - b.bestRank ||
        a.bestTime - b.bestTime,
    )
    this.topRank = ranked[0] ? { ...ranked[0] } : this.topRank
    this.topChampions = ranked
      .filter((r) => r.wins > 0)
      .slice(0, 10)
      .map((r) => ({
      id: r.id,
      name: r.name,
      number: r.number,
      color: r.color,
      wins: r.wins,
      podiums: r.podiums,
      streak: r.streak || 0,
      bestStreak: r.bestStreak || 0,
      bestRank: Number.isFinite(r.bestRank) ? r.bestRank : null,
      bestTime: Number.isFinite(r.bestTime) ? r.bestTime : null,
      races: r.races || 0,
    }))
  }
  exportHallOfFame() {
    return {
      version: 1,
      round: this.round,
      lastWinner: this.lastWinner ? { ...this.lastWinner } : null,
      reigningChamp: this.reigningChamp ? { ...this.reigningChamp } : null,
      streakChampion: this.streakChampion ? { ...this.streakChampion } : null,
      fastestRecord: this.fastestRecord ? { ...this.fastestRecord } : null,
      topRank: this.topRank ? { ...this.topRank } : null,
      topChampions: this.topChampions.map((c) => ({ ...c })),
      raceHistory: this.raceHistory.slice(0, 30).map((h) => ({ ...h })),
      records: [...this.records.values()].map((r) => ({
        ...r,
        bestRank: Number.isFinite(r.bestRank) ? r.bestRank : null,
        bestTime: Number.isFinite(r.bestTime) ? r.bestTime : null,
      })),
    }
  }
  importHallOfFame(data) {
    if (!data || typeof data !== 'object') return false
    if (Number.isFinite(data.round) && data.round >= 0) this.round = Math.floor(data.round)
    this.lastWinner = data.lastWinner || null
    this.reigningChamp = data.reigningChamp || null
    this.streakChampion = data.streakChampion || null
    this.fastestRecord = data.fastestRecord || null
    this.raceHistory = Array.isArray(data.raceHistory) ? data.raceHistory.slice(0, 30) : []
    this.records = new Map()
    const rawRecords = Array.isArray(data.records)
      ? data.records
      : Array.isArray(data.topChampions)
        ? data.topChampions
        : []
    for (const r of rawRecords) {
      if (!r || !r.id) continue
      this.records.set(String(r.id), {
        id: String(r.id),
        name: String(r.name || 'Pembalap'),
        number: Number(r.number) || 7,
        color: String(r.color || '#37BD6B'),
        wins: Number(r.wins) || 0,
        podiums: Number(r.podiums) || 0,
        streak: Number(r.streak) || 0,
        bestStreak: Number(r.bestStreak) || 0,
        bestRank: Number.isFinite(r.bestRank) ? r.bestRank : Infinity,
        bestTime: Number.isFinite(r.bestTime) ? r.bestTime : Infinity,
        races: Number(r.races) || 0,
      })
    }
    this.topRank = data.topRank || null
    this.refreshLeaderboard()
    return true
  }
  showcase() {
    const grid = [
      [0, 0.65],
      [8, 0.3],
      [4.3, -1.35],
      [2.2, 2.75],
      [10, -3.1],
      [-5, -2],
      [-7, 1],
      [-9, 3],
    ]
    names.forEach((name, i) => {
      const p = this.user('demo-' + i, name)
      this.grid(p)
      const [dist, side] = grid[i]
      Object.assign(p, { d: dist + 27, side, lane: side, speed: BASE_SPEED / 3.6 - 0.5 + (i % 3) * 0.18 })
    })
    this.round = 1
    this.time = 3.9
    this.giftFocusId = ''
    this.autoLockUntil = 0
    this.autoCooldown = 0
    this.duelRivalId = ''
    this.duelTime = 0
    this.rank()
    this.prevRank = new Map(this.order.map((p, i) => [p.id, i]))
    this.setPhase('race')
  }
  grid(p) {
    const n = this.riders.length
    const used = new Set(this.riders.map(rider => rider.color))
    if (used.has(p.color)) p.color = colors.find(color => !used.has(color)) ?? p.color
    Object.assign(p, {
      d: -1 - Math.floor(n / 4) * 2.9 - (n % 2) * 0.85,
      side: ((n % 4) - 1.5) * 1.78,
      speed: 0,
      peakSpeed: 0,
      lean: 0,
      steer: 0,
      acc: 0,
      drift: 0,
      rub: 0,
      rubDir: 0,
      fall: 0,
      fallCooldown: 0,
      fallDir: 1,
      crashes: 0,
      nosPaused: false,
      nosCorner: false,
      wheelie: 0,
      wheeliePend: false,
      finish: null,
      check: 0,
      sector: 0,
      sectorStart: 0,
      sectorMinSpeed: 0,
      sectorBrakeSum: 0,
      sectorSamples: 0,
      lapStart: 0,
      idx: n,
      decision: 0,
    })
    p.lane = p.side
    p.goal = p.side
    p.smoothGoal = p.side
    if (!p.policy || p.policy.length !== SECTORS) p.policy = [...(this.globalPolicy || trainTrackLine(this.arena).policy)]
    if (!p.bestSectorScore || p.bestSectorScore.length !== SECTORS) p.bestSectorScore = Array(SECTORS).fill(Infinity)
    if (p.explore == null) p.explore = 0.24
    if (p.learnEpochs == null) p.learnEpochs = 0
    if (p.bestLap == null) p.bestLap = Infinity
    p.seed = (p.number * 13 + this.round * 7) % 53
    p.style = ((p.seed % 11) - 5) / 5
    this.riders.push(p)
    if (n === 0) this.focusId = p.id
    this.rank()
  }
  register() {
    this.riders = []
    this.order = []
    this.first = null
    this.time = 0
    this.history = []
    this.photoFinish = null
    this.resultsRecorded = false
    this.arena = this.preferredArena || 'A'
    setTrackArena(this.arena)
    this.laps = 2
    this.endDistance = this.laps * arenaLap(this.arena)
    const baseTrain = trainTrackLine(this.arena)
    this.globalPolicy = [...baseTrain.policy]
    this.bestSector = baseTrain.sectorTimes.map((t) => t * 1.18)
    this.voteStage = null
    this.giftFocusId = ''
    this.autoLockUntil = 0
    this.autoCooldown = 0
    this.duelRivalId = ''
    this.duelTime = 0
    this.prevRank = new Map()
    this.votes.lap.clear()
    this.votes.arena.clear()
    if (!this.wait.length) {
      this.setPhase('idle')
      return
    }
    this.round++
    while (this.wait.length && this.riders.length < 16) this.grid(this.wait.shift())
    this.setPhase('grid')
  }
  launch() {
    if (this.riders.length === 1) {
      for (let i = 0; i < 3; i++) this.grid(this.user('cpu:' + i, 'CPU ' + (i + 1), true))
    }
    setTrackArena(this.arena)
    this.endDistance = this.laps * arenaLap(this.arena)
    const baseTrain = trainTrackLine(this.arena)
    this.globalPolicy = [...baseTrain.policy]
    this.bestSector = baseTrain.sectorTimes.map((t) => t * 1.18)
    for (const p of this.riders) {
      p.policy = [...this.globalPolicy]
      p.bestSectorScore = Array(SECTORS).fill(Infinity)
    }
    this.setPhase('lights')
  }
  start() {
    if (this.phase !== 'grid') return
    if (this.voting) this.beginVote('arena')
    else this.launch()
  }
  input(e) {
    if (e.type === 'comment' && !isJoin(e)) {
      const voter = this.users.get(String(e.userId))
      const msg = e.comment ?? e.message ?? e.text
      if (!this.voteStage || !this.riders.includes(voter) || !this.voteChoice(msg, this.voteStage)) return
    }
    const key = String(e.eventId)
    if (this.seen.has(key)) return
    this.seen.add(key)
    const p = this.user(e.userId, e.name || e.username, false, e.username)
    if (e.name) p.name = String(e.name).trim().slice(0, 24) || p.name
    if (e.username) p.username = String(e.username).trim().slice(0, 32) || p.username
    if (e.type === 'comment') {
      p.pulse = this.now + 1.3
      const message = e.comment ?? e.message ?? e.text ?? ''
      if (this.phase === 'idle') {
        if (!this.wait.includes(p)) this.wait.push(p)
        this.register()
        return ['join', p]
      }
      if (this.voteStage && !isJoin(e)) {
        const choice = this.voteChoice(message, this.voteStage)
        this.castVote(p, this.voteStage, choice)
        return ['vote', p, choice]
      }
      if (this.riders.includes(p) && p.finish == null && this.phase !== 'podium' && this.phase !== 'results') return ['highlight', p]
      if (this.wait.includes(p)) return ['waiting', p]
      if (this.phase === 'grid' && this.riders.length < 16) this.grid(p)
      else this.wait.push(p)
      return [this.wait.includes(p) ? 'waiting' : 'join', p]
    }
    if (e.type !== 'gift') return
    const type = resolveGift(e.gift)
    let count = clamp(Math.floor(Number(e.count) || 1), 1, 100000)
    if (e.streakId != null) {
      const k = JSON.stringify([p.id, e.streakId, type]),
        old = this.streaks.get(k) || 0
      if (count <= old) return
      this.streaks.set(k, count)
      count -= old
    }
    p.credits.push({ type, count })
    if (this.phase === 'race' && this.canSpectate(p.id)) {
      this.giftFocusId = p.id
      this.focusId = p.id
      p.pulse = this.now + 1.5
    }
    const gInfo = gifts[type]
    this.onEvent('giftReceived', {
      eventId: key,
      round: Math.max(0, this.round),
      phase: this.phase,
      arenaId: this.arena,
      player: { id: p.id, name: p.name, username: p.username || '', color: p.color, number: p.number, cpu: false },
      giftKey: type,
      giftLabel: gInfo?.label || type,
      coinsEach: gInfo?.coins || 0,
      count,
      nosSeconds: gInfo?.seconds || 0,
      nosCapKmh: gInfo?.cap || 0,
      streakId: e.streakId ?? null,
    })
    return ['gift', p]
  }
  rank() {
    this.order = [...this.riders].sort(
      (a, b) => (a.finish ?? Infinity) - (b.finish ?? Infinity) || b.d - a.d || a.idx - b.idx,
    )
  }
  setDuelMode(enabled) {
    this.duelMode = Boolean(enabled)
  }
  setAutoCamera(enabled) {
    this.autoCamera = Boolean(enabled)
    if (!this.autoCamera) return
    this.autoLockUntil = 0
    this.autoCooldown = 0
    if (this.phase === 'race') {
      this.directCamera(true)
    } else {
      const active = this.order.filter((p) => p.finish == null)
      if (active.length) {
        const cur = active.findIndex((p) => p.id === this.focusId)
        const picked = active[(Math.max(0, cur) + (active.length > 1 ? 1 : 0)) % active.length]
        this.focusId = picked.id
        picked.pulse = this.now + 1.5
      }
    }
  }
  directCamera(forcePick = false) {
    const active = this.order.filter((p) => p.finish == null)
    if (!active.length) return
    if (this.giftFocusId) {
      const gf = this.users.get(this.giftFocusId)
      if (!gf || gf.finish != null || (!gf.nos && !gf.credits.length)) {
        this.giftFocusId = ''
        this.autoCamera = true
        this.autoLockUntil = 0
        this.autoCooldown = 0
        this.onEvent('camera', 'Otomatis')
      }
    }
    if (!this.canSpectate(this.focusId)) {
      this.focusId = active[0].id
      active[0].pulse = this.now + 1.5
      this.autoLockUntil = this.now + 3
      this.duelRivalId = ''
      this.duelTime = 0
    }
    const lap = arenaLap(this.arena)
    const curRider = active.find((p) => p.id === this.focusId)
    const nearRivals = []
    if (curRider) {
      for (const o of active) {
        if (o.id === curRider.id) continue
        const gap = Math.abs(mod(o.d - curRider.d + lap / 2, lap) - lap / 2)
        if (gap < 8.5) nearRivals.push({ rider: o, gap })
      }
      nearRivals.sort((a, b) => a.gap - b.gap)
    }
    const duelRival = nearRivals[0]?.rider || null
    if (duelRival) {
      if (duelRival.id === this.duelRivalId) this.duelTime += DT
      else {
        this.duelRivalId = duelRival.id
        this.duelTime = DT
      }
    } else {
      this.duelRivalId = ''
      this.duelTime = 0
    }
    const pairDuel = Boolean(!forcePick && duelRival && (this.duelTime >= 0.25 || this.duelMode))
    const isolatedTwoWayDuel = Boolean(!forcePick && duelRival && (this.duelMode || nearRivals.length === 1 || active.length <= 2))
    const inCorner = Boolean(curRider && (Math.abs(bend(curRider.d)) >= 0.010 || Math.abs(curRider.lean || 0) >= 0.22))
    const blockedId = !forcePick && duelRival ? duelRival.id : ''
    if (this.autoCamera && !this.giftFocusId) {
      let overtaker = null
      const topLimit = Math.min(active.length, 6)
      for (let i = 0; i < topLimit; i++) {
        const p = active[i]
        const old = this.prevRank.get(p.id)
        if (old != null && i < old) {
          // Never swap camera focus between the two riders currently dueling each other
          if (pairDuel && (p.id === blockedId || p.id === this.focusId)) continue
          overtaker = p
          break
        }
      }
      if (overtaker && (forcePick || (!(pairDuel && isolatedTwoWayDuel) && this.now >= this.autoCooldown))) {
        this.focusId = overtaker.id
        overtaker.pulse = this.now + 1.5
        this.autoLockUntil = this.now + (forcePick ? 4.8 : 8.5)
        this.autoCooldown = this.now + (forcePick ? 4.5 : 6.5)
      } else if (forcePick || (!isolatedTwoWayDuel && !inCorner && this.now >= this.autoLockUntil)) {
        let battle = null,
          bestScore = Infinity
        for (let i = 0; i < active.length - 1; i++) {
          const a = active[i],
            b = active[i + 1]
          const gap = Math.abs(a.d - b.d)
          const loopGap = Math.abs(mod(a.d - b.d + lap / 2, lap) - lap / 2)
          const near = gap < 12 ? gap : loopGap < 6 ? loopGap + 2.5 : Infinity
          const score = near + i * 0.45
          if (near < Infinity && score < bestScore) {
            bestScore = score
            battle = [a, b]
          }
        }
        let picked = null
        if (battle && (!battle.some((p) => p.id === this.focusId) || forcePick)) {
          picked = battle.find((p) => p.id !== this.focusId && p.id !== blockedId) || null
        }
        if (!picked && active.length > 1) {
          const boosted = active.find((p) => p.nos && p.id !== this.focusId && p.id !== blockedId)
          if (boosted) picked = boosted
          else {
            const cur = active.findIndex((p) => p.id === this.focusId)
            for (let step = 1; step < active.length; step++) {
              const candidate = active[(Math.max(0, cur) + step) % active.length]
              if (candidate.id !== this.focusId && candidate.id !== blockedId) {
                picked = candidate
                break
              }
            }
          }
        }
        if (picked && picked.id !== this.focusId) {
          this.focusId = picked.id
          picked.pulse = this.now + 1.5
          this.autoLockUntil = this.now + (forcePick ? 4.8 : 8.5)
          this.autoCooldown = this.now + (forcePick ? 4.5 : 6.5)
        } else {
          this.autoLockUntil = this.now + 6.5
        }
      }
    }
    this.prevRank = new Map(active.map((p, i) => [p.id, i]))
  }
  power(p) {
    if (!p.remain && p.credits.length) {
      const first = p.credits[0]
      p.nos = first.type
      if (--first.count === 0) p.credits.shift()
      p.remain = HZ * gifts[p.nos].seconds
      p.wheeliePend = true
      if (this.phase === 'race' && this.canSpectate(p.id)) {
        this.giftFocusId = p.id
        this.focusId = p.id
        p.pulse = this.now + 1.5
      }
      this.onEvent('boost', p)
    }
    if (!p.remain) return
    return gifts[p.nos]
  }
  driveFinished(p) {
    const FINISH_MAX_SPEED = BASE_SPEED / 3.6 // 100 km/h
    const FINISH_MIN_SPEED = 25 / 3.6         // 25 km/h
    p.nosCorner = false
    p.nosPaused = false
    if (p.wheelie > 0) p.wheelie = Math.max(0, p.wheelie - DT * 2.8)

    const lap = arenaLap(this.arena)
    const bendNow = bend(p.d)
    if (!p.policy || p.policy.length !== SECTORS) p.policy = [...(this.globalPolicy || trainTrackLine(this.arena).policy)]
    const lookD = 6 + p.speed * 0.32
    let targetGoal = clamp(sampleLine(p.policy, p.d + lookD, lap), -3.85, 3.85)
    const ahead = this.riders
      .filter((o) => o !== p && o.d > p.d && o.d - p.d < 9.5 && Math.abs(o.side - p.side) < 1.15)
      .sort((a, b) => a.d - b.d)[0]
    if (ahead) {
      const clearDir = ahead.side >= 0 ? -1 : 1
      targetGoal = clamp(ahead.side + clearDir * 1.45, -3.85, 3.85)
    }

    p.goal = targetGoal
    p.smoothGoal = (p.smoothGoal ?? p.side) + (targetGoal - (p.smoothGoal ?? p.side)) * 0.08
    const maxLatVel = Math.min(2.2, Math.max(0.45, p.speed * 0.11))
    const desiredDrift = clamp((p.smoothGoal - p.side) * 1.9, -maxLatVel, maxLatVel)
    p.drift += (desiredDrift - p.drift) * 0.06
    p.side = clamp(p.side + p.drift * DT, -4.15, 4.15)

    // Smooth post-finish cool-down roll: ease down from 100 km/h to 25 km/h and keep cruising until race ends
    const cornerCap = Math.max(FINISH_MIN_SPEED, Math.min(FINISH_MAX_SPEED, Math.sqrt(9.6 / Math.max(0.008, Math.abs(bendNow)))))
    let coastTarget = Math.min(FINISH_MIN_SPEED, cornerCap)
    if (ahead && ahead.d - p.d < 2.8 && Math.abs(ahead.side - p.side) < 0.85) {
      coastTarget = Math.max(FINISH_MIN_SPEED * 0.85, Math.min(coastTarget, ahead.speed - 0.8))
    }
    if (p.speed > FINISH_MAX_SPEED) {
      p.acc = -clamp((p.speed - FINISH_MAX_SPEED) * 4.5 + 5.2, 5.2, 13.5)
    } else if (p.speed > coastTarget + 0.08) {
      p.acc = -clamp((p.speed - coastTarget) * 0.36, 1.35, 3.4)
    } else if (p.speed < coastTarget - 0.08) {
      p.acc = clamp((coastTarget - p.speed) * 2.4, 0.5, 3.2)
    } else {
      p.acc = 0
    }
    const minFloor = ahead && ahead.d - p.d < 2.6 ? FINISH_MIN_SPEED * 0.8 : FINISH_MIN_SPEED
    p.speed = Math.max(minFloor, p.speed + p.acc * DT)

    const steerTarget = clamp((-p.drift / Math.max(5, p.speed)) * 1.85 - bendNow * 6.0, -0.34, 0.34)
    p.steer = (p.steer || 0) + (steerTarget - (p.steer || 0)) * 0.14
    const cornerG = Math.abs(bendNow) * p.speed * p.speed
    const ramp = (val, e0, e1) => {
      const k = clamp((val - e0) / (e1 - e0), 0, 1)
      return k * k * (3 - 2 * k)
    }
    const cornerWeight = ramp(cornerG, 4.0, 7.6) * ramp(Math.abs(bendNow), 0.012, 0.022) * ramp(p.speed, 8.5, 14.0)
    const lateral = bendNow * p.speed * p.speed * 0.96
    p.lean += (clamp(Math.atan(lateral / 9.81), -0.94, 0.94) * cornerWeight - p.lean) * 0.10
    p.d += (p.speed * DT) / clamp(1 - p.side * bendNow, 0.72, 1.28)
  }
  drive(p) {
    if (p.finish != null) {
      this.driveFinished(p)
      return
    }
    const g = this.power(p),
      a = p.seed
    const lap = arenaLap(this.arena)
    const bendNow = bend(p.d)
    const bendAhead = bend(p.d + 8)
    const bendEntry = bend(p.d + 18)
    const ramp = (val, e0, e1) => {
      const k = clamp((val - e0) / (e1 - e0), 0, 1)
      return k * k * (3 - 2 * k)
    }
    const cornerStrength = ramp(Math.abs(bendNow), 0.008, 0.022)
    const inBend = Math.abs(bendNow) >= 0.015
    p.nosPaused = false
    p.nosCorner = Boolean(g && inBend)
    if (g && p.wheeliePend && (!inBend || p.speed > 10)) {
      p.wheeliePend = false
      p.wheelie = 1
    }
    if (p.wheelie > 0) p.wheelie = Math.max(0, p.wheelie - DT * (inBend ? 2.1 : 1.15))
    const torque = g
      ? g.torque * (1 - cornerStrength * 0.55) * clamp((g.seconds * HZ + 1 - p.remain) / 12, 0, 1)
      : 0
    const wet = clamp((Math.abs(p.side) - 3.95) * 1.1, 0, 1)
    const giftBonus = g ? (g.cap - BASE_SPEED) * (1 - cornerStrength * 0.62) : 0
    let limit = (BASE_SPEED + giftBonus) / 3.6
    const nearby = this.riders.filter((o) => o !== p && o.finish == null && Math.abs(o.d - p.d) < 16)
    const front = nearby
      .filter((o) => o.d > p.d && Math.abs(o.side - p.side) < 0.88)
      .sort((a, b) => a.d - b.d)[0]

    // Pre-trained Catmull-Rom racing line + continuous online exploration (no jerky threshold jumps)
    if (!p.policy || p.policy.length !== SECTORS) p.policy = [...(this.globalPolicy || trainTrackLine(this.arena).policy)]
    const lookD = 6 + p.speed * 0.34
    const trainedTarget = sampleLine(p.policy, p.d + lookD, lap)
    const explore = p.explore ?? 0.2
    const exploreWave = explore * (p.style * 1.35 + Math.sin(0.025 * p.d + a) * 0.65)
    const frontDraft = nearby
      .filter((o) => o.d > p.d + 2.4 && o.d < p.d + 11.5 && !(o.fall > 0))
      .sort((a, b) => a.d - b.d)[0]
    const draftPull = (1 - cornerStrength) * (frontDraft ? (frontDraft.side - p.side) * 0.32 : 0)
    const launchBlend = ramp(p.d, 3, 18)
    const ideal =
      p.d < 1
        ? p.lane
        : clamp(
            p.lane * (1 - launchBlend) + (trainedTarget + exploreWave + draftPull) * launchBlend,
            -4.05,
            4.05,
          )
    // Proactive TTC-based crash-avoidance lane planner: riders predict rival trajectories, swerve around crashes, and leave racing room
    let chosenGoal = ideal
    const avoidSkill = 0.84 + ((p.seed % 7) / 28) // slight natural human-like variance so rare dramatic scrapes/crashes still happen in tight packs
    if (nearby.length) {
      const candidates = [
        ideal,
        p.side,
        ideal - 0.95,
        ideal + 0.95,
        ideal - 1.85,
        ideal + 1.85,
        -3.55,
        -2.35,
        -1.15,
        0,
        1.15,
        2.35,
        3.55,
      ]
      let bestScore = Infinity
      for (const x of candidates) {
        if (Math.abs(x) > 4.12) continue
        let score =
          Math.abs(x - ideal) * 0.9 +
          Math.abs(x - (p.smoothGoal ?? p.side)) * 0.34 -
          (Math.abs(x - p.goal) < 0.05 ? 0.28 : 0)
        for (const o of nearby) {
          const diff = o.d - p.d
          if (diff < -1.8 || diff > 13.5) continue
          const closing = Math.max(0, p.speed - o.speed)
          const ttc = diff > 0 && closing > 0.25 ? clamp(diff / closing, 0.12, 1.05) : 0.32
          const predSide = clamp(o.side + (o.drift || 0) * ttc * 0.72, -4.15, 4.15)
          const latGap = Math.min(Math.abs(o.side - x), Math.abs(predSide - x))
          if (o.fall > 0 && diff > -1.0 && diff < 13 && latGap < 1.38) {
            score += (14 - Math.max(0, diff)) * 2.6 * avoidSkill
          }
          if (Math.abs(diff) < 1.85) {
            // Side-by-side: actively leave safe lateral clearance to avoid colliding unless boxed in
            if (latGap < 0.96) score += (1.02 - latGap) * 14.5 * avoidSkill
            if ((x - o.side) * (p.side - o.side) < 0) score += 18 * avoidSkill
          } else if (diff >= 1.85 && diff < 11.5) {
            const safeW = closing > 2.2 ? 1.05 : 0.86
            if (latGap < safeW) {
              score += ((12 - diff) * 0.78 + closing * 0.95) * (1.15 - latGap / safeW) * avoidSkill
            }
          }
        }
        if (score < bestScore) {
          bestScore = score
          chosenGoal = x
        }
      }
    }
    p.goal = chosenGoal
    const urgentEvade = Boolean(front && (front.fall > 0 || (front.d - p.d < 4.5 && p.speed > front.speed + 2.0)))
    const goalBlend = urgentEvade ? 0.16 : 0.085
    p.smoothGoal = (p.smoothGoal ?? p.side) + (chosenGoal - (p.smoothGoal ?? p.side)) * goalBlend
    const targetSide = p.smoothGoal
    const maxLatVel = Math.min(urgentEvade ? 3.2 : 2.6, Math.max(0.55, p.speed * (urgentEvade ? 0.145 : 0.115)))
    const desiredDrift = clamp((targetSide - p.side) * (urgentEvade ? 2.65 : 2.1), -maxLatVel, maxLatVel)
    p.drift += (desiredDrift - p.drift) * (urgentEvade ? 0.095 : 0.055)
    p.side = clamp(p.side + p.drift * DT, -4.25, 4.25)
    const draft = front && front.d - p.d > 2.2 && !(front.fall > 0) ? 1.45 : 0
    // Smart collision-avoidance braking when boxed in directly behind a slower/fallen rider
    const boxedIn = front && Math.abs(targetSide - front.side) < 0.76
    const safeFollowDist = front ? (front.fall > 0 ? 5.2 : 2.4 + Math.max(0, p.speed - front.speed) * 0.24) : 2.4
    if (front && (front.d - p.d < 2.4 || (boxedIn && front.d - p.d < safeFollowDist))) {
      limit = Math.min(limit, Math.max(0, front.speed - (front.fall > 0 ? 3.2 : 1.5)))
    }

    // Smooth speed curve: 100 km/h (or active NOS max) on straights; learned apex alignment minimizes braking and maximizes exit acceleration.
    const onLearnedLine = clamp(1 - Math.abs(p.side - trainedTarget) / 1.8, 0, 1)
    const apexBoost = p.side * bendNow > 0 ? 0.88 - onLearnedLine * 0.065 : 1.04 - onLearnedLine * 0.03
    const rawCurv =
      Math.max(Math.abs(bendNow), Math.abs(bendAhead) * 0.94, Math.abs(bendEntry) * 0.68) * apexBoost
    const cornerBlend = ramp(Math.max(Math.abs(bendNow), Math.abs(bendAhead) * 0.92), 0.003, 0.0068)
    const effCurv = rawCurv / (1 + rawCurv * 1.65)
    const grip = (10.2 + onLearnedLine * 0.48 + (g ? g.torque * (1 - cornerStrength * 0.55) * 3.1 : 0)) * (1 - wet * 0.14)
    const cornerCap = Math.min(limit * 0.84, Math.sqrt(grip / Math.max(0.006, effCurv)))
    limit = limit * (1 - cornerBlend) + Math.min(limit, cornerCap) * cornerBlend

    // Detect corner exit (curvature dropping ahead): roll smoothly back onto power early to accelerate out of corners
    const exitingBend = Math.abs(bendNow) > 0.006 && Math.abs(bendAhead) < Math.abs(bendNow) * 0.85
    const ratio = clamp(p.speed / (BASE_SPEED / 3.6), 0, 1.4)
    const turnFrac = ramp(Math.max(Math.abs(bendNow), Math.abs(bendAhead) * 0.78), 0.004, 0.036)
    const throttle = 1 - turnFrac * (exitingBend ? 0.28 : 0.44)
    const accel =
      (9.4 / (1 + 0.65 * ratio * ratio)) * throttle * (1 + torque * 2.6 + (exitingBend ? onLearnedLine * 0.12 : 0)) +
      draft +
      0.22 * Math.cos(a + p.d * 0.035) -
      0.0008 * p.speed * p.speed
    const target = limit * (1 - wet * 0.03)
    const brakeDecel = front && front.d - p.d < 2.4 ? 5.8 : clamp((p.speed - target) * 2.25, 0.3, 5.2)
    p.acc = p.speed > target ? -brakeDecel : Math.min(accel, (target - p.speed) * 5.4)
    p.speed = Math.max(0, p.speed + p.acc * DT)
    p.peakSpeed = Math.max(p.peakSpeed || 0, p.speed)
    if (p.acc < -0.25) p.sectorBrakeSum = (p.sectorBrakeSum || 0) + -p.acc * DT
    p.sectorMinSpeed = p.sectorSamples ? Math.min(p.sectorMinSpeed, p.speed) : p.speed
    p.sectorSamples = (p.sectorSamples || 0) + 1

    // MotoGP corner lean scales with actual speed & curvature demand (low-G/slow turns use handlebar steering only!).
    const steerTarget = clamp((-p.drift / Math.max(6, p.speed)) * 1.85 - bendNow * 6.0, -0.34, 0.34)
    p.steer = (p.steer || 0) + (steerTarget - (p.steer || 0)) * 0.14
    const cornerG = Math.abs(bendNow) * p.speed * p.speed
    const cornerWeight = ramp(cornerG, 4.0, 7.6) * ramp(Math.abs(bendNow), 0.012, 0.022) * ramp(p.speed, 8.5, 14.0)
    const lateral = bendNow * p.speed * p.speed * 0.96
    p.lean += (clamp(Math.atan(lateral / 9.81), -0.94, 0.94) * cornerWeight - p.lean) * 0.10
    // Distance is measured at the leading tip of the front tyre.
    const ds = (p.speed * DT) / clamp(1 - p.side * bendNow, 0.72, 1.28)
    p.d += ds
    if (Math.abs(bend(p.d)) >= 0.0075 && p.speed > limit * 1.02) p.speed += (limit * 1.02 - p.speed) * 0.45

    // Online racing-line reinforcement optimizing time + minimal braking + high minimum/exit speed across sectors & laps
    if (p.d > 0) {
      const curSec = mod(Math.floor((p.d / lap) * SECTORS), SECTORS)
      if (curSec !== p.sector) {
        const prevSec = p.sector ?? 0
        const secDt = this.time - (p.sectorStart || 0)
        if (secDt > 0.15 && secDt < 8 && this.globalPolicy && this.bestSector) {
          const brakeLoss = p.sectorBrakeSum || 0
          const minCarry = clamp((p.sectorMinSpeed || p.speed) / (BASE_SPEED / 3.6), 0, 1.2)
          const exitCarry = clamp(p.speed / (BASE_SPEED / 3.6), 0, 1.3)
          const effScore = secDt + brakeLoss * 0.11 - (minCarry * 0.12 + exitCarry * 0.16)
          if (!p.bestSectorScore || p.bestSectorScore.length !== SECTORS) p.bestSectorScore = Array(SECTORS).fill(Infinity)
          const prevNeighbor = mod(prevSec - 1, SECTORS)
          const nextNeighbor = mod(prevSec + 1, SECTORS)
          // Personal best momentum line reinforcement
          if (effScore < p.bestSectorScore[prevSec]) {
            p.bestSectorScore[prevSec] = effScore
            p.policy[prevSec] = clamp(p.policy[prevSec] + (p.side - p.policy[prevSec]) * 0.46, -3.9, 3.9)
            p.policy[prevNeighbor] = clamp(p.policy[prevNeighbor] + (p.side - p.policy[prevNeighbor]) * 0.14, -3.9, 3.9)
            p.policy[nextNeighbor] = clamp(p.policy[nextNeighbor] + (p.side - p.policy[nextNeighbor]) * 0.16, -3.9, 3.9)
          }
          // Global track knowledge update when setting a new overall sector efficiency benchmark
          if (effScore < this.bestSector[prevSec]) {
            this.bestSector[prevSec] = effScore
            this.globalPolicy[prevSec] = clamp(
              this.globalPolicy[prevSec] + (p.side - this.globalPolicy[prevSec]) * 0.48,
              -3.9,
              3.9,
            )
            this.globalPolicy[nextNeighbor] = clamp(
              this.globalPolicy[nextNeighbor] + (p.side - this.globalPolicy[nextNeighbor]) * 0.15,
              -3.9,
              3.9,
            )
          }
          p.policy[prevSec] = clamp(
            p.policy[prevSec] + (this.globalPolicy[prevSec] - p.policy[prevSec]) * 0.3,
            -3.9,
            3.9,
          )
          p.policy[nextNeighbor] = clamp(
            p.policy[nextNeighbor] + (this.globalPolicy[nextNeighbor] - p.policy[nextNeighbor]) * 0.14,
            -3.9,
            3.9,
          )
          p.learnEpochs = (p.learnEpochs || 0) + 1
          p.explore = Math.max(0.02, (p.explore ?? 0.24) * 0.99)
        }
        if (prevSec === SECTORS - 1 && curSec === 0) {
          const lapDt = this.time - (p.lapStart || 0)
          if (lapDt > 8) p.bestLap = Math.min(p.bestLap ?? Infinity, lapDt)
          p.lapStart = this.time
          p.explore = Math.max(0.018, (p.explore ?? 0.24) * 0.7)
        }
        p.sector = curSec
        p.sectorStart = this.time
        p.sectorBrakeSum = 0
        p.sectorMinSpeed = p.speed
        p.sectorSamples = 0
      }
    }

    const checks = [0.29, 0.45, 0.67, 0.85, 1.0].map((f) => f * lap)
    if (p.check < this.laps * 5 && p.d >= Math.floor(p.check / 5) * lap + checks[p.check % 5]) p.check++
    if (p.remain > 0) {
      const drain = p.nosCorner ? 0.45 : 1
      p.remain = Math.max(0, p.remain - drain)
      if (p.remain <= 1e-6) {
        p.remain = 0
        p.nos = null
        p.nosCorner = false
      }
    }
    if (p.d >= this.endDistance && p.check === this.laps * 5) {
      p.finish = this.time - ((p.d - this.endDistance) / ds) * DT
      this.first = Math.min(p.finish, this.first ?? Infinity)
      if (this.giftFocusId === p.id) {
        this.giftFocusId = ''
        this.autoCamera = true
        this.onEvent('camera', 'Otomatis')
      }
      if (this.focusId === p.id) {
        this.focusId = this.riders.find((q) => q.finish == null && q.id !== p.id)?.id || p.id
      }
      this.onEvent('finish', p)
    }
  }
  step() {
    setTrackArena(this.arena)
    this.now += DT
    this.elapsed += DT
    if (this.phase === 'arenaVote' || this.phase === 'lapVote') {
      const next = Math.max(0, Math.ceil(VOTE_SECONDS - this.elapsed - 1e-7))
      if (next !== this.countdown) {
        this.countdown = next
        this.voteCountdown = next
        if (next <= 3 && next > 0) this.onEvent('countdown', next)
        this.onEvent('vote', { stage: this.voteStage, countdown: next, counts: this.voteCounts(this.voteStage) })
      }
      if (this.elapsed >= VOTE_SECONDS - 1e-7) this.finishVote(this.voteStage)
    } else if (this.phase === 'grid') {
      const next = Math.max(0, Math.ceil(GRID_SECONDS - this.elapsed - 1e-7))
      if (next !== this.countdown) {
        this.countdown = next
        if (next <= 3 && next > 0) this.onEvent('countdown', next)
      }
      if (this.elapsed >= GRID_SECONDS - 1e-7) this.start()
    } else if (this.phase === 'lights') {
      const next = Math.max(0, 3 - Math.floor(this.elapsed + 1e-6))
      if (next !== this.countdown && next > 0) {
        this.countdown = next
        this.onEvent('countdown', next)
      }
      if (this.elapsed >= 3 - 1e-7) {
        this.countdown = 0
        this.onEvent('countdown', 0)
        this.setPhase('race')
      }
    }
    else if (this.phase === 'race') {
      this.time += DT
      for (const p of this.riders) {
        p.fall = Math.max(0, (p.fall || 0) - DT)
        p.fallCooldown = Math.max(0, (p.fallCooldown || 0) - DT)
        p.rub = Math.max(0, (p.rub || 0) - DT * 2.8)
        this.drive(p)
        if (Math.abs(p.side) > 4.28 && p.speed > 18 && p.fallCooldown <= 0 && p.d < this.endDistance - 35) {
          p.fall = 1.05
          p.fallCooldown = 7.5
          p.fallDir = -Math.sign(p.side) || 1
          p.speed *= 0.74
          p.acc = -4.2
        }
      }
      // Fairing-to-fairing rubbing, rear-end bumps, and hard crash physics between riders
      for (const p of this.riders)
        for (const o of this.riders) {
          if (o.idx <= p.idx || p.finish != null || o.finish != null) continue
          const dx = o.d - p.d
          if (Math.abs(dx) > 1.66) continue
          const gap = o.side - p.side
          if (Math.abs(gap) < 0.84) {
            const dir = Math.sign(gap) || ((p.idx & 1) ? 1 : -1)
            const pen = 0.84 - Math.abs(gap)
            const relLatClose = (p.drift - o.drift) * dir
            const relLong = Math.abs(p.speed - o.speed)
            const hardSide = Math.abs(gap) < 0.62 && Math.abs(dx) < 1.28 && Math.max(p.speed, o.speed) > 16 && (relLong > 2.8 || relLatClose > 1.45)
            const hardRear = Math.abs(gap) < 0.66 && Math.abs(dx) >= 0.68 && Math.abs(dx) < 1.52 && ((dx > 0 && p.speed - o.speed > 3.6) || (dx < 0 && o.speed - p.speed > 3.6))
            if ((hardSide || hardRear) && p.d < this.endDistance - 35) {
              const victim = hardRear ? (dx > 0 ? p : o) : (p.speed <= o.speed ? p : o)
              const other = victim === p ? o : p
              if (victim.fallCooldown <= 0) {
                victim.fall = 1.15
                victim.fallCooldown = 7.5
                victim.fallDir = Math.sign(victim.side - other.side) || (dir * (victim === p ? -1 : 1)) || 1
                victim.speed *= 0.72
                victim.acc = -5.2
                victim.crashes = (victim.crashes || 0) + 1
                other.speed *= 0.94
                this.onEvent('crash', victim)
              }
            }
            const push = dir * pen * 0.24
            p.side = clamp(p.side - push, -4.35, 4.35)
            o.side = clamp(o.side + push, -4.35, 4.35)
            const latImp = clamp(relLatClose * 0.34 + pen * 1.85, 0.14, 1.05)
            p.drift = clamp(p.drift - dir * latImp, -2.9, 2.9)
            o.drift = clamp(o.drift + dir * latImp, -2.9, 2.9)
            const leanBump = Math.min(0.036, 0.01 + pen * 0.045)
            p.lean = clamp(p.lean - dir * leanBump, -0.98, 0.98)
            o.lean = clamp(o.lean + dir * leanBump, -0.98, 0.98)
            if (dx > 0.68 && p.speed > o.speed) {
              const dv = Math.min(0.55, (p.speed - o.speed) * 0.22)
              p.speed = Math.max(0, p.speed - dv)
              o.speed += dv * 0.62
            } else if (dx < -0.68 && o.speed > p.speed) {
              const dv = Math.min(0.55, (o.speed - p.speed) * 0.22)
              o.speed = Math.max(0, o.speed - dv)
              p.speed += dv * 0.62
            }
            p.speed *= 0.9965
            o.speed *= 0.9965
            const hit = clamp(0.32 + pen * 1.4, 0.3, 1)
            p.rub = Math.max(p.rub || 0, hit)
            p.rubDir = dir
            o.rub = Math.max(o.rub || 0, hit)
            o.rubDir = -dir
          }
        }
      this.rank()
      this.directCamera()
      if (this.order[0].d > this.endDistance - 34 && (this.first == null || this.time - this.first < 1.1)) {
        this.history.push({
          t: this.time,
          poses: this.riders.map((p) => snapshot(p)),
        })
        if (this.history.length > 180) this.history.shift()
      }
      if (
        this.first != null &&
        (this.riders.every((p) => p.finish != null) || this.time - this.first >= FINISH_TIMEOUT)
      ) {
        this.setPhase('results')
      }
    } else if (this.phase === 'results' && this.elapsed >= RESULTS_SECONDS - 1e-7) {
      this.setPhase('podium')
    } else if (this.phase === 'podium' && this.elapsed >= 8 - 1e-7) {
      if (this.demo) {
        this.riders = []
        this.history = []
        this.first = null
        this.users.clear()
        this.showcase()
      } else this.register()
    }
  }
}
