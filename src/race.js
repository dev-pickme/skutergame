import { LAP, clamp, bend, arenaIds, arenaInfo } from './track.js'

export const HZ = 60,
  DT = 1 / HZ,
  BASE_SPEED = 80,
  END = 2 * LAP,
  GRID_SECONDS = 30,
  VOTE_SECONDS = 10,
  LAP_OPTIONS = Object.freeze([3, 5, 10])
export const gifts = {
  Rose: { torque: 0.12, cap: 90, seconds: 5, color: '#409bff', icon: '🌹' },
  'Heart Me': { torque: 0.23, cap: 100, seconds: 8, color: '#29f5fa', icon: '💖' },
  Galaxy: { torque: 0.38, cap: 115, seconds: 12, color: '#bd78ff', icon: '🌌' },
  Lion: { torque: 0.55, cap: 130, seconds: 18, color: '#ffc529', icon: '🦁' },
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
  acc: p.acc,
  nos: p.nos,
  drift: p.drift,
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
    this.arena = 'A'
    this.laps = 2
    this.endDistance = END
    this.voteStage = null
    this.voteCountdown = 0
    this.votes = { arena: new Map(), lap: new Map() }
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
      })
    }
    return this.users.get(id)
  }
  get focus() {
    return this.riders.find((p) => p.id === this.focusId) || this.riders[0]
  }
  get replay() {
    if (this.phase !== 'podium' || !this.close || this.elapsed >= 3.6) return null
    const start = this.order[0].finish - 0.55
    return this.history.find((h) => h.t >= start + this.elapsed * 0.28)?.poses
  }
  get close() {
    return this.order[1]?.finish != null && this.order[1].finish - this.order[0].finish < 0.15
  }
  voteChoice(text, stage) {
    const raw = String(text || '').trim().toUpperCase()
    if (!raw) return null
    const tokens = raw.match(/[A-Z0-9]+/g) || []
    if (stage === 'arena') return tokens.find((token) => arenaIds.includes(token)) || null
    const token = tokens.find((value) => LAP_OPTIONS.includes(Number(value)))
    return token ? Number(token) : null
  }
  voteCounts(stage) {
    const counts = stage === 'arena' ? { A: 0, B: 0 } : { 3: 0, 5: 0, 10: 0 }
    for (const choice of this.votes[stage].values()) counts[choice]++
    return counts
  }
  pickVote(stage) {
    const options = stage === 'arena' ? [...arenaIds] : [...LAP_OPTIONS]
    const counts = this.voteCounts(stage)
    const highest = Math.max(...options.map((option) => counts[option]))
    const tied = options.filter((option) => counts[option] === highest)
    return tied[Math.floor(Math.random() * tied.length)]
  }
  beginVote(stage) {
    this.voteStage = stage
    this.voteCountdown = VOTE_SECONDS
    this.votes[stage].clear()
    this.setPhase(stage === 'arena' ? 'arenaVote' : 'lapVote')
    this.onEvent('vote', { stage, countdown: this.voteCountdown, counts: this.voteCounts(stage) })
  }
  finishVote(stage) {
    const choice = this.pickVote(stage)
    if (stage === 'arena') {
      this.arena = choice
      this.onEvent('voteResult', { stage, choice, counts: this.voteCounts(stage), random: ![...this.votes.arena.values()].length })
      this.beginVote('lap')
    } else {
      this.laps = choice
      this.endDistance = this.laps * LAP
      this.onEvent('voteResult', { stage, choice, counts: this.voteCounts(stage), random: ![...this.votes.lap.values()].length })
      this.voteStage = null
      this.setPhase('grid')
    }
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
    this.rank()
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
      acc: 0,
      drift: 0,
      finish: null,
      check: 0,
      idx: n,
      decision: 0,
    })
    p.lane = p.side
    p.seed = (p.number * 13 + this.round * 7) % 53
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
    this.votes.arena.clear()
    this.votes.lap.clear()
    if (!this.wait.length) {
      this.setPhase('idle')
      return
    }
    this.round++
    while (this.wait.length && this.riders.length < 16) this.grid(this.wait.shift())
    if (this.voting) this.beginVote('arena')
    else this.setPhase('grid')
  }
  start() {
    if (this.phase !== 'grid') return
    if (this.riders.length === 1) {
      for (let i = 0; i < 3; i++) this.grid(this.user('cpu:' + i, 'CPU ' + (i + 1), true))
    }
    this.setPhase('lights')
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
      const wasIdle = this.phase === 'idle'
      let stage = this.voteStage
      if (this.phase === 'idle') {
        if (!this.wait.includes(p)) this.wait.push(p)
        this.register()
        stage = this.phase === 'arenaVote' ? 'arena' : null
      }
      if (stage) {
        const already = this.riders.includes(p)
        if (!already) {
          if (this.riders.length < 16) this.grid(p)
          else {
            if (!this.wait.includes(p)) this.wait.push(p)
            return ['waiting', p]
          }
        }
        const choice = this.voteChoice(message, stage)
        if (choice) {
          this.castVote(p, stage, choice)
          return ['vote', p, choice]
        }
        return [already && !wasIdle ? 'highlight' : 'join', p]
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
    return ['gift', p]
  }
  rank() {
    this.order = [...this.riders].sort(
      (a, b) => (a.finish ?? Infinity) - (b.finish ?? Infinity) || b.d - a.d || a.idx - b.idx,
    )
  }
  power(p) {
    if (!p.remain && p.credits.length) {
      const first = p.credits[0]
      p.nos = first.type
      if (--first.count === 0) p.credits.shift()
      p.remain = HZ * gifts[p.nos].seconds
      this.onEvent('boost', p)
    }
    if (!p.remain) return
    return gifts[p.nos]
  }
  drive(p) {
    if (p.finish != null) return
    const g = this.power(p),
      a = p.seed
    const torque = g ? g.torque * clamp((g.seconds * HZ + 1 - p.remain) / 12, 0, 1) : 0
    const bendNow = bend(p.d)
    const wet = clamp((Math.abs(p.side) - 2.3) * 0.48, 0, 1)
    const grip = 12.5 - 2.5 * wet + 0.35 * Math.sin(a)
    const brake = 4.7 - 1.15 * wet
    let limit = (g?.cap || BASE_SPEED) / 3.6,
      corner = 100
    // Carry speed through tight bends, while preserving NOS and the wet edge penalty.
    const apexSpeed = limit * (0.86 - 0.06 * wet)
    for (let ahead = 0; ahead <= 35; ahead += 2.5) {
      const k = Math.abs(bend(p.d + ahead))
      corner = Math.min(
        corner,
        Math.sqrt(
          Math.max(apexSpeed ** 2, grip * (1 / Math.max(k, 0.0001) - p.side * Math.sign(bendNow))) +
            2 * brake * ahead,
        ),
      )
    }
    const nearby = this.riders.filter((o) => o !== p && o.finish == null && Math.abs(o.d - p.d) < 11)
    const front = nearby
      .filter((o) => o.d > p.d && Math.abs(o.side - p.side) < 1.05)
      .sort((a, b) => a.d - b.d)[0]
    if ((p.decision -= DT) <= 0) {
      p.decision = 0.2 + (a % 7) * 0.024
      const preferred = clamp(
        p.lane * 0.82 + Math.sin(0.04 * p.d + a) * 0.55 + clamp(bend(p.d + 3) * 95, -2.2, 2.2),
        -3.7,
        3.7,
      )
      const options = [preferred, p.side, p.side - 1.32, p.side + 1.32, p.side - 2.55, p.side + 2.55]
      let best = Infinity
      for (const x of options) {
        if (Math.abs(x) > 3.85) continue
        let score = Math.abs(x - preferred) + 0.4 * Math.abs(x - p.side)
        for (const o of nearby) {
          const diff = o.d - p.d
          if (diff < -1.7 || diff > 7.5) continue
          if (Math.abs(o.side - x) < 1.18) score += (8 - diff) * 1.5
          if (Math.abs(diff) < 2 && (x - o.side) * (p.side - o.side) < 0) score += 50
        }
        if (score < best) {
          p.goal = x
          best = score
        }
      }
    }
    const prevSide = p.side
    p.side += clamp(p.goal - p.side, -1, 1) * DT * Math.min(1.65, p.speed * 0.15)
    p.drift += ((p.side - prevSide) * HZ - p.drift) * 0.1
    const draft = front && front.d - p.d > 2 ? 0.4 : 0
    if (front && front.d - p.d < 2.4) limit = Math.min(limit, Math.max(0, front.speed - 1.5))
    const driveOut = clamp(Math.abs(bendNow) * 32, 0, 1) * (1 - wet * 0.35)
    const accel = (6.45 + 2.1 * driveOut + 0.34 * Math.cos(a + p.d * 0.035)) * (1 + torque) + draft - 0.0032 * p.speed * p.speed
    const target = Math.min(limit, corner)
    p.acc =
      p.speed > target + 0.03
        ? -(corner < limit || (front && front.d - p.d < 2.4) ? brake : 1.8)
        : Math.min(accel, (target - p.speed) * HZ)
    p.speed = Math.max(0, p.speed + p.acc * DT)
    const lateral = bendNow * p.speed * p.speed + p.drift * 1.3
    p.lean += (clamp(Math.atan(lateral / 9.81), -0.94, 0.94) - p.lean) * 0.095
    // Distance is measured at the leading tip of the front tyre.
    const ds = (p.speed * DT) / clamp(1 - p.side * bendNow, 0.75, 1.25)
    p.d += ds
    const checks = [160, 250, 370, 470, 550]
    if (p.check < this.laps * 5 && p.d >= Math.floor(p.check / 5) * LAP + checks[p.check % 5]) p.check++
    if (p.remain && --p.remain === 0) p.nos = null
    if (p.d >= this.endDistance && p.check === this.laps * 5) {
      p.finish = this.time - ((p.d - this.endDistance) / ds) * DT
      this.first = Math.min(p.finish, this.first ?? Infinity)
      this.onEvent('finish', p)
    }
  }
  step() {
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
      for (const p of this.riders) this.drive(p)
      // Separate touching riders laterally, without adding race distance.
      for (const p of this.riders)
        for (const o of this.riders) {
          if (o.idx <= p.idx || p.finish != null || o.finish != null || Math.abs(o.d - p.d) > 1.58) continue
          const gap = o.side - p.side
          if (Math.abs(gap) < 0.76) {
            const push = (Math.sign(gap) || 1) * (0.77 - Math.abs(gap)) * 0.5
            p.side = clamp(p.side - push, -4.2, 4.2)
            o.side = clamp(o.side + push, -4.2, 4.2)
            p.speed *= 0.996
            o.speed *= 0.996
          }
        }
      this.rank()
      if (this.order[0].d > this.endDistance - 19 && (this.first == null || this.time - this.first < 1.1)) {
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
