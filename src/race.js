import { LAP, clamp, bend, mod, arenaIds, arenaInfo, arenaLap } from './track.js'

export const HZ = 60,
  DT = 1 / HZ,
  BASE_SPEED = 100,
  END = 2 * LAP,
  GRID_SECONDS = 60,
  VOTE_SECONDS = 10,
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
    const xPrev = lineArr[mod(i - 1, SECTORS)],
      xNext = lineArr[mod(i + 1, SECTORS)]
    const prevSlope = Math.abs(x - xPrev),
      nextSlope = Math.abs(xNext - x)
    const lineHelp = x * b > 0 ? 0.88 : 1.04
    const rawCurv = Math.max(Math.abs(b), Math.abs(bAhead) * 0.82) * lineHelp
    const effCurv = rawCurv / (1 + rawCurv * 1.65)
    const vmax = Math.min(BASE_SPEED / 3.6, Math.sqrt(10.2 / Math.max(0.006, effCurv)))
    const arcLen = ds * clamp(1 - x * b, 0.72, 1.28)
    const transitionPenalty = (prevSlope * prevSlope + nextSlope * nextSlope) * 0.019
    return arcLen / Math.max(8, vmax) + transitionPenalty
  }
  const cands = [-3.7, -2.9, -2.0, -1.0, 0, 1.0, 2.0, 2.9, 3.7]
  for (let epoch = 0; epoch < 28; epoch++) {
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
export const gifts = {
  Rose: { torque: 0.14, cap: 112, seconds: 5, color: '#409bff', icon: '🌹' },
  'Heart Me': { torque: 0.25, cap: 125, seconds: 8, color: '#29f5fa', icon: '💖' },
  Galaxy: { torque: 0.38, cap: 140, seconds: 12, color: '#bd78ff', icon: '🌌' },
  Lion: { torque: 0.54, cap: 155, seconds: 18, color: '#ffc529', icon: '🦁' },
}
const colors = [
  '#ffdf09',
  '#ff3033',
  '#2974fc',
  '#26dbac',
  '#fe6b20',
  '#b65eff',
  '#f944a8',
  '#f5f7fa',
  '#5bdbff',
  '#9ee82e',
  '#d33853',
  '#ffa131',
  '#6b7bff',
  '#18bea1',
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
    this.prevRank = new Map()
    this.arena = 'A'
    this.laps = 2
    this.endDistance = END
    this.lastWinner = null
    this.reigningChamp = null
    this.streakChampion = null
    this.records = new Map()
    this.topRank = null
    const baseTrain = trainTrackLine(this.arena)
    this.globalPolicy = [...baseTrain.policy]
    this.bestSector = baseTrain.sectorTimes.map((t) => t * 1.18)
    this.voteStage = null
    this.voteCountdown = 0
    this.votes = { lap: new Map() }
    this.onEvent = () => {}
    if (demo) this.showcase()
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
    if (this.phase !== 'podium' || !this.close || this.elapsed >= 3.6) return null
    const start = this.order[0].finish - 0.55
    return this.history.find((h) => h.t >= start + this.elapsed * 0.28)?.poses
  }
  get close() {
    return this.order[1]?.finish != null && this.order[1].finish - this.order[0].finish < 0.15
  }
  voteChoice(text, stage = 'lap') {
    const raw = String(text || '').trim().toUpperCase()
    if (!raw || stage !== 'lap') return null
    const tokens = raw.match(/[A-Z0-9]+/g) || []
    const token = tokens.find((value) => LAP_OPTIONS.includes(Number(value)))
    return token ? Number(token) : null
  }
  voteCounts() {
    const counts = { 3: 0, 5: 0, 10: 0 }
    for (const choice of this.votes.lap.values()) counts[choice]++
    return counts
  }
  pickVote() {
    const options = [...LAP_OPTIONS]
    const counts = this.voteCounts('lap')
    const highest = Math.max(...options.map((option) => counts[option]))
    const tied = options.filter((option) => counts[option] === highest)
    return tied[Math.floor(Math.random() * tied.length)]
  }
  beginVote(stage = 'lap') {
    this.voteStage = stage
    this.voteCountdown = VOTE_SECONDS
    this.votes.lap.clear()
    this.setPhase('lapVote')
    this.onEvent('vote', { stage, countdown: this.voteCountdown, counts: this.voteCounts(stage) })
  }
  finishVote(stage = 'lap') {
    const choice = this.pickVote(stage)
    this.laps = choice
    this.endDistance = this.laps * arenaLap(this.arena)
    this.onEvent('voteResult', { stage, choice, counts: this.voteCounts(stage), random: ![...this.votes.lap.values()].length })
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
    if (phase === 'podium') {
      this.rank()
      const champ = this.order.find((q) => q.finish != null)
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
      }
      const ranked = [...this.records.values()].sort(
        (a, b) =>
          b.wins - a.wins ||
          b.podiums - a.podiums ||
          a.bestRank - b.bestRank ||
          a.bestTime - b.bestTime,
      )
      this.topRank = ranked[0] ? { ...ranked[0] } : this.topRank
    }
    if (phase === 'race') {
      this.autoLockUntil = this.now + 4.2
      this.autoCooldown = this.now + 2.2
    }
    this.onEvent('phase', phase)
    if (this.countdown) this.onEvent('countdown', this.countdown)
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
      lean: 0,
      steer: 0,
      acc: 0,
      drift: 0,
      rub: 0,
      rubDir: 0,
      fall: 0,
      fallCooldown: 0,
      fallDir: 1,
      nosPaused: false,
      nosCorner: false,
      wheelie: 0,
      wheeliePend: false,
      finish: null,
      check: 0,
      sector: 0,
      sectorStart: 0,
      lapStart: 0,
      idx: n,
      decision: 0,
    })
    p.lane = p.side
    p.goal = p.side
    p.smoothGoal = p.side
    if (!p.policy || p.policy.length !== SECTORS) p.policy = [...(this.globalPolicy || trainTrackLine(this.arena).policy)]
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
    this.arena = 'A'
    this.laps = 2
    this.endDistance = END
    this.voteStage = null
    this.giftFocusId = ''
    this.autoLockUntil = 0
    this.autoCooldown = 0
    this.prevRank = new Map()
    this.votes.lap.clear()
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
    this.endDistance = this.laps * arenaLap(this.arena)
    this.setPhase('lights')
  }
  start() {
    if (this.phase !== 'grid') return
    if (this.voting) this.beginVote('lap')
    else this.launch()
  }
  input(e) {
    if (e.type === 'comment' && !isJoin(e)) {
      const voter = this.users.get(String(e.userId))
      if (!this.voteStage || !this.riders.includes(voter) ||
          !this.voteChoice(e.comment ?? e.message ?? e.text, this.voteStage)) return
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
      if (this.riders.includes(p) && p.finish == null && this.phase !== 'podium') return ['highlight', p]
      if (this.wait.includes(p)) return ['waiting', p]
      if (this.phase === 'grid' && this.riders.length < 16) this.grid(p)
      else this.wait.push(p)
      return [this.wait.includes(p) ? 'waiting' : 'join', p]
    }
    if (e.type !== 'gift') return
    const type = Object.hasOwn(gifts, e.gift) ? e.gift : 'Rose'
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
    return ['gift', p]
  }
  rank() {
    this.order = [...this.riders].sort(
      (a, b) => (a.finish ?? Infinity) - (b.finish ?? Infinity) || b.d - a.d || a.idx - b.idx,
    )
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
    }
    if (this.autoCamera && !this.giftFocusId) {
      let overtaker = null
      for (let i = 0; i < active.length; i++) {
        const p = active[i]
        const old = this.prevRank.get(p.id)
        if (old != null && i < old) {
          overtaker = p
          break
        }
      }
      if (overtaker && (forcePick || this.now >= this.autoCooldown)) {
        this.focusId = overtaker.id
        overtaker.pulse = this.now + 1.5
        this.autoLockUntil = this.now + 4.2
        this.autoCooldown = this.now + 2.2
      } else if (forcePick || this.now >= this.autoLockUntil) {
        let battle = null,
          bestScore = Infinity
        for (let i = 0; i < active.length - 1; i++) {
          const a = active[i],
            b = active[i + 1]
          const gap = Math.abs(a.d - b.d)
          const lap = arenaLap(this.arena)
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
          picked = battle.find((p) => p.id !== this.focusId) || battle[1]
        } else if (active.length > 1) {
          const boosted = active.find((p) => p.nos && p.id !== this.focusId)
          if (boosted) picked = boosted
          else {
            const cur = active.findIndex((p) => p.id === this.focusId)
            picked = active[(Math.max(0, cur) + 1) % active.length]
          }
        }
        if (picked && picked.id !== this.focusId) {
          this.focusId = picked.id
          picked.pulse = this.now + 1.5
          this.autoLockUntil = this.now + 4.2
          this.autoCooldown = this.now + 2.0
        } else {
          this.autoLockUntil = this.now + 2.2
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
  drive(p) {
    if (p.finish != null) return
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
    const nearby = this.riders.filter((o) => o !== p && o.finish == null && Math.abs(o.d - p.d) < 13)
    const front = nearby
      .filter((o) => o.d > p.d && Math.abs(o.side - p.side) < 0.78)
      .sort((a, b) => a.d - b.d)[0]

    // Pre-trained Catmull-Rom racing line + continuous online exploration (no jerky threshold jumps)
    if (!p.policy || p.policy.length !== SECTORS) p.policy = [...(this.globalPolicy || trainTrackLine(this.arena).policy)]
    const lookD = 6 + p.speed * 0.34
    const trainedTarget = sampleLine(p.policy, p.d + lookD, lap)
    const explore = p.explore ?? 0.2
    const exploreWave = explore * (p.style * 1.35 + Math.sin(0.025 * p.d + a) * 0.65)
    const frontDraft = nearby
      .filter((o) => o.d > p.d + 2 && o.d < p.d + 11)
      .sort((a, b) => a.d - b.d)[0]
    const draftPull = (1 - cornerStrength) * (frontDraft ? (frontDraft.side - p.side) * 0.35 : 0)
    const launchBlend = ramp(p.d, 3, 18)
    const ideal =
      p.d < 1
        ? p.lane
        : clamp(
            p.lane * (1 - launchBlend) + (trainedTarget + exploreWave + draftPull) * launchBlend,
            -4.05,
            4.05,
          )
    let chosenGoal = ideal
    if (nearby.length) {
      const candidates = [ideal, p.side, ideal - 1.1, ideal + 1.1, -3.5, -1.8, 0, 1.8, 3.5]
      let bestScore = Infinity
      for (const x of candidates) {
        if (Math.abs(x) > 4.15) continue
        let score = Math.abs(x - ideal) * 0.95 + Math.abs(x - (p.smoothGoal ?? p.side)) * 0.35 - (Math.abs(x - p.goal) < 0.05 ? 0.08 : 0)
        for (const o of nearby) {
          const diff = o.d - p.d
          if (diff < -1.2 || diff > 8.5) continue
          if (Math.abs(o.side - x) < 0.62) score += diff > 1.8 ? (9 - diff) * 0.62 : (9 - diff) * 1.3
          if (Math.abs(diff) < 0.9 && (x - o.side) * (p.side - o.side) < 0) score += 14
        }
        if (score < bestScore) {
          bestScore = score
          chosenGoal = x
        }
      }
    }
    p.goal = chosenGoal
    p.smoothGoal = (p.smoothGoal ?? p.side) + (chosenGoal - (p.smoothGoal ?? p.side)) * 0.085
    const targetSide = p.smoothGoal
    const maxLatVel = Math.min(2.6, Math.max(0.55, p.speed * 0.115))
    const desiredDrift = clamp((targetSide - p.side) * 2.1, -maxLatVel, maxLatVel)
    p.drift += (desiredDrift - p.drift) * 0.055
    p.side = clamp(p.side + p.drift * DT, -4.25, 4.25)
    const draft = front && front.d - p.d > 2.1 ? 1.45 : 0
    if (front && front.d - p.d < 2.4) limit = Math.min(limit, Math.max(0, front.speed - 1.5))

    // Smooth speed curve: 100 km/h (or active NOS max) on straights; realistic corner acceleration below fullspeed.
    const lineHelp = p.side * bendNow > 0 ? 0.88 : 1.04
    const rawCurv =
      Math.max(Math.abs(bendNow), Math.abs(bendAhead) * 0.96, Math.abs(bendEntry) * 0.72) * lineHelp
    const cornerBlend = ramp(Math.max(Math.abs(bendNow), Math.abs(bendAhead) * 0.92), 0.003, 0.0068)
    const effCurv = rawCurv / (1 + rawCurv * 1.65)
    const grip = (10.2 + (g ? g.torque * (1 - cornerStrength * 0.55) * 3.1 : 0)) * (1 - wet * 0.14)
    const cornerCap = Math.min(limit * 0.84, Math.sqrt(grip / Math.max(0.006, effCurv)))
    limit = limit * (1 - cornerBlend) + Math.min(limit, cornerCap) * cornerBlend

    const ratio = clamp(p.speed / (BASE_SPEED / 3.6), 0, 1.4)
    const turnFrac = ramp(Math.max(Math.abs(bendNow), Math.abs(bendAhead) * 0.78), 0.004, 0.036)
    const throttle = 1 - turnFrac * 0.48
    const accel =
      (9.4 / (1 + 0.65 * ratio * ratio)) * throttle * (1 + torque * 2.6) +
      draft +
      0.22 * Math.cos(a + p.d * 0.035) -
      0.0008 * p.speed * p.speed
    const target = limit * (1 - wet * 0.03)
    const brakeDecel = front && front.d - p.d < 2.4 ? 5.8 : clamp((p.speed - target) * 2.4, 0.35, 5.4)
    p.acc = p.speed > target ? -brakeDecel : Math.min(accel, (target - p.speed) * 5.2)
    p.speed = Math.max(0, p.speed + p.acc * DT)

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

    // Online racing-line reinforcement as rider clears each track sector & lap
    if (p.d > 0) {
      const curSec = mod(Math.floor((p.d / lap) * SECTORS), SECTORS)
      if (curSec !== p.sector) {
        const prevSec = p.sector ?? 0
        const secDt = this.time - (p.sectorStart || 0)
        if (secDt > 0.15 && secDt < 8 && this.globalPolicy && this.bestSector) {
          if (secDt < this.bestSector[prevSec]) {
            this.bestSector[prevSec] = secDt
            this.globalPolicy[prevSec] = clamp(
              this.globalPolicy[prevSec] + (p.side - this.globalPolicy[prevSec]) * 0.42,
              -3.9,
              3.9,
            )
          }
          p.policy[prevSec] = clamp(
            p.policy[prevSec] + (this.globalPolicy[prevSec] - p.policy[prevSec]) * 0.28,
            -3.9,
            3.9,
          )
          const nextSec = mod(prevSec + 1, SECTORS)
          p.policy[nextSec] = clamp(
            p.policy[nextSec] + (this.globalPolicy[nextSec] - p.policy[nextSec]) * 0.12,
            -3.9,
            3.9,
          )
          p.learnEpochs = (p.learnEpochs || 0) + 1
          p.explore = Math.max(0.025, (p.explore ?? 0.24) * 0.992)
        }
        if (prevSec === SECTORS - 1 && curSec === 0) {
          const lapDt = this.time - (p.lapStart || 0)
          if (lapDt > 8) p.bestLap = Math.min(p.bestLap ?? Infinity, lapDt)
          p.lapStart = this.time
          p.explore = Math.max(0.02, (p.explore ?? 0.24) * 0.72)
        }
        p.sector = curSec
        p.sectorStart = this.time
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
    this.now += DT
    this.elapsed += DT
    if (this.phase === 'lapVote') {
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
      // Fairing-to-fairing rubbing & physical bump physics between any players close on track.
      for (const p of this.riders)
        for (const o of this.riders) {
          if (o.idx <= p.idx || p.finish != null || o.finish != null) continue
          const dx = o.d - p.d
          if (Math.abs(dx) > 1.66) continue
          const gap = o.side - p.side
          if (Math.abs(gap) < 0.84) {
            const dir = Math.sign(gap) || ((p.idx & 1) ? 1 : -1)
            const pen = 0.84 - Math.abs(gap)
            if (
              Math.abs(gap) < 0.62 &&
              Math.abs(dx) < 1.25 &&
              Math.max(p.speed, o.speed) > 17 &&
              Math.abs(p.speed - o.speed) > 3.2 &&
              p.d < this.endDistance - 35
            ) {
              const victim = p.speed <= o.speed ? p : o
              if (victim.fallCooldown <= 0) {
                victim.fall = 1.15
                victim.fallCooldown = 7.5
                victim.fallDir = Math.sign(victim.side - (victim === p ? o.side : p.side)) || 1
                victim.speed *= 0.74
                victim.acc = -5
              }
            }
            const push = dir * pen * 0.24
            p.side = clamp(p.side - push, -4.35, 4.35)
            o.side = clamp(o.side + push, -4.35, 4.35)
            const relLat = (p.drift - o.drift) * dir
            const latImp = clamp(relLat * 0.34 + pen * 1.85, 0.14, 1.05)
            p.drift = clamp(p.drift - dir * latImp, -2.9, 2.9)
            o.drift = clamp(o.drift + dir * latImp, -2.9, 2.9)
            const leanBump = Math.min(0.036, 0.01 + pen * 0.045)
            p.lean = clamp(p.lean - dir * leanBump, -0.98, 0.98)
            o.lean = clamp(o.lean + dir * leanBump, -0.98, 0.98)
            if (dx > 0.72 && p.speed > o.speed) {
              const dv = Math.min(0.35, (p.speed - o.speed) * 0.18)
              p.speed = Math.max(0, p.speed - dv)
              o.speed += dv * 0.65
            } else if (dx < -0.72 && o.speed > p.speed) {
              const dv = Math.min(0.35, (o.speed - p.speed) * 0.18)
              o.speed = Math.max(0, o.speed - dv)
              p.speed += dv * 0.65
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
          poses: this.riders.map((p) => ({
            ...snapshot(p),
            d: p.d + (p.finish != null ? p.speed * (this.time - p.finish) : 0),
          })),
        })
        if (this.history.length > 180) this.history.shift()
      }
      if (this.first != null && (this.time - this.first >= 15 || this.riders.every((p) => p.finish != null))) {
        this.setPhase('podium')
      }
    } else if (this.phase === 'podium' && this.elapsed >= 8) {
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
