import { Race, isJoin } from './race.js'
import { arenaIds } from './track.js'

export const cameras = ['Otomatis', 'Kejar', 'POV', 'Duel', 'Sisi Arena', 'Udara']
export const qualityPresets = [
  ['Auto', 'Auto (Adaptif)'],
  ['Hemat', 'Low (Hemat)'],
  ['Medium', 'Medium'],
  ['Tinggi', 'High (Tinggi)'],
  ['Ultra', 'Ultra'],
  ['Cinematic', 'Cinematic (AAA)'],
]
export const timeModes = ['Senja', 'Pagi', 'Siang', 'Malam', 'Dinamis']
export const weatherModes = ['Cerah', 'Kabut', 'Hujan', 'Dinamis']
export const colorGrades = [
  ['Cinematic', 'Cinematic (Filmic)'],
  ['Golden', 'Golden Warm'],
  ['Cool', 'Cyber Cool'],
  ['Vivid', 'Motorsport Vivid'],
  ['Natural', 'Neutral PBR'],
]
export const defaults = {
  quality: 'Auto',
  timeOfDay: 'Senja',
  weather: 'Cerah',
  colorGrade: 'Cinematic',
  scale: 100,
  brightness: 100,
  saturation: 100,
  fov: 0,
  shadows: true,
  reflections: true,
  ao: true,
  dof: true,
  blur: true,
}
export const sliders = {
  scale: ['Resolusi render', 50, 120, 5],
  brightness: ['Kecerahan', 60, 150, 5],
  saturation: ['Saturasi', 0, 150, 5],
  fov: ['Sudut pandang', -10, 20, 1],
}
const validQualities = qualityPresets.map(([id]) => id)
const validColorGrades = colorGrades.map(([id]) => id)
export function normalizeGraphics(g) {
  return g && typeof g === 'object' ? { ...defaults, ...g } : { ...defaults }
}
export function validGraphics(g) {
  if (!g || typeof g !== 'object') return false
  const n = normalizeGraphics(g)
  return (
    validQualities.includes(n.quality) &&
    timeModes.includes(n.timeOfDay) &&
    weatherModes.includes(n.weather) &&
    validColorGrades.includes(n.colorGrade) &&
    Object.entries(sliders).every(([k, [, min, max]]) => Number.isFinite(n[k]) && n[k] >= min && n[k] <= max) &&
    ['shadows', 'reflections', 'ao', 'dof', 'blur'].every((k) => typeof n[k] === 'boolean')
  )
}

export class Studio {
  constructor(options = {}) {
    this.graphics = { ...defaults }
    this.camera = cameras[0]
    this.live = true
    this.hallOfFame = options.hallOfFame || null
    this.onSaveHallOfFame = typeof options.onSaveHallOfFame === 'function' ? options.onSaveHallOfFame : null
    this.onClearHistory = typeof options.onClearHistory === 'function' ? options.onClearHistory : null
    this.onRaceComplete = typeof options.onRaceComplete === 'function' ? options.onRaceComplete : null
    this.onGiftReceived = typeof options.onGiftReceived === 'function' ? options.onGiftReceived : null
    this.onPlayerActivity = typeof options.onPlayerActivity === 'function' ? options.onPlayerActivity : null
    this.onDbEvent = typeof options.onDbEvent === 'function' ? options.onDbEvent : null
    this.dbEnabled = Boolean(options.dbEnabled)
    this.reset(false)
  }
  loadHallOfFame(data) {
    if (!data || typeof data !== 'object') return false
    this.hallOfFame = data
    if (!this.race.demo) this.race.importHallOfFame(data)
    return true
  }
  reset(demo, { clearHistory = false } = {}) {
    this.id = crypto.randomUUID()
    if (clearHistory) {
      this.hallOfFame = null
      this.onSaveHallOfFame?.(null)
      this.onClearHistory?.()
    } else if (this.race && !this.race.demo && (this.race.records.size || this.race.raceHistory.length)) {
      this.hallOfFame = this.race.exportHallOfFame()
    }
    this.race = new Race(demo, { voting: !demo })
    if (!demo && this.hallOfFame) this.race.importHallOfFame(this.hallOfFame)
    this.race.autoCamera = this.camera === 'Otomatis'
    this.paused = false
    this.lastEvent = null
    this.events = []
    this._lastExternal = false
    this.race.onEvent = (type, value) => {
      if (type === 'camera') this.camera = value
      if (type === 'hallOfFame') {
        this.hallOfFame = value
        this.onSaveHallOfFame?.(value)
        return
      }
      if (type === 'raceComplete') {
        this.onRaceComplete?.({ ...value, sessionId: this.id })
        return
      }
      if (type === 'giftReceived') {
        this.onGiftReceived?.({ ...value, sessionId: this.id, external: this._lastExternal })
        return
      }
      if (type === 'crash' && value && !this.race.demo) {
        this.onDbEvent?.({
          sessionId: this.id,
          round: Math.max(0, this.race.round),
          arenaId: this.race.arena,
          type: 'crash',
          player: { id: value.id, name: value.name, username: value.username || '', color: value.color, number: value.number, cpu: Boolean(value.cpu) },
          detail: { d: Math.round(value.d), speedKmh: Math.round((value.speed || 0) * 3.6) },
        })
      }
      if (type !== 'vote') this.events.push([type, type === 'boost' || type === 'crash' ? value.id : value])
    }
  }
  input(e, external) {
    if (external && !this.live) return false
    if (e.type === 'end') {
      if (this.lastEnd !== e.eventId) {
        this.reset(false)
        this.lastEnd = e.eventId
      }
      return true
    }
    if (this.race.demo && (isJoin(e) || (e.type === 'gift' && (external || !this.race.users.has(e.userId)))))
      this.reset(false)
    if (external) this.lastEvent = { at: Date.now(), type: e.type }
    this._lastExternal = Boolean(external)
    const result = this.race.input(e)
    this._lastExternal = false
    if (result) {
      const [kind, p, choice] = result
      if (!external && this.race.riders.includes(p) && (this.race.phase !== 'race' || this.race.canSpectate(p.id)))
        this.race.focusId = p.id
      if (!this.race.demo && p) {
        const playerInfo = { id: p.id, name: p.name, username: p.username || '', color: p.color, number: p.number, cpu: Boolean(p.cpu) }
        this.onPlayerActivity?.({ player: playerInfo, isComment: e.type === 'comment' })
        if (kind === 'join' || kind === 'waiting' || kind === 'vote') {
          this.onDbEvent?.({
            eventId: e.eventId ? String(e.eventId) : null,
            sessionId: this.id,
            round: Math.max(0, this.race.round),
            arenaId: this.race.arena,
            type: kind === 'vote' ? 'vote_' + (this.race.voteStage || 'lap') : kind,
            player: playerInfo,
            detail: kind === 'vote' ? { choice } : { comment: e.comment || '!akubang' },
          })
        }
      }
      this.events.push(['input', [kind, p.id, choice]])
    }
    return true
  }
  command({ action, value }) {
    switch (action) {
      case 'pause': case 'live':
        if (typeof value !== 'boolean') return false
        if (action === 'pause') this.paused = value
        else this.live = value
        break
      case 'camera':
        if (!cameras.includes(value)) return false
        this.camera = value
        this.race.setAutoCamera(value === 'Otomatis')
        this.race.setDuelMode(value === 'Duel')
        break
      case 'graphics':
        if (!validGraphics(value)) return false
        this.graphics = normalizeGraphics(value)
        break
      case 'focus':
        if (!this.race.canSpectate(value)) return false
        this.race.focusId = value
        {
          const target = this.race.users.get(value)
          if (target) target.pulse = this.race.now + 1.4
          this.race.autoLockUntil = this.race.now + 6
        }
        break
      case 'arena':
        if (!arenaIds.includes(value)) return false
        return this.race.setArenaChoice(value)
      case 'start': this.race.start(); break
      case 'reset': this.reset(value === 'demo'); break
      case 'clearHistory': this.reset(false, { clearHistory: true }); break
      default: return false
    }
    return true
  }
  snapshot(overlays) {
    const { id, camera, paused, live, graphics, lastEvent, race: r } = this
    const { phase, round, demo, voting, time, elapsed, now, arena, laps, endDistance, focusId, countdown, voteStage } = r
    const pack = ({ policy, bestSectorScore, sectorMinSpeed, sectorBrakeSum, sectorSamples, bestLap, learnEpochs, explore, sector, sectorStart, lapStart, decision, smoothGoal, goal, lane, seed, style, ...rest }) => rest
    return {
      id, camera, paused, live, graphics, overlays, lastEvent, db: this.dbEnabled,
      race: { phase, round, demo, voting, time, elapsed, now, arena, laps, endDistance, focusId, autoCamera: r.autoCamera, giftFocusId: r.giftFocusId, countdown, voteStage,
        first: r.first ?? null, replay: r.replay ?? null, riders: r.riders.map(pack), wait: r.wait.map(pack),
        lastWinner: r.lastWinner ?? null, topRank: r.topRank ?? null,
        topChampions: r.topChampions ?? [],
        reigningChamp: r.reigningChamp ?? null, streakChampion: r.streakChampion ?? null,
        fastestRecord: r.fastestRecord ?? null,
        raceHistory: r.raceHistory ?? [],
        photoFinish: r.photoFinish
          ? ((r.phase === 'results' || (r.phase === 'podium' && r.elapsed < 2.5)) ? r.photoFinish : { ...r.photoFinish, poses: null })
          : null,
        gifts: [...r.users.values()].filter(p => p.credits.length && !r.riders.includes(p) && !r.wait.includes(p)).map(pack),
        counts: { lap: r.voteCounts('lap'), arena: r.voteCounts('arena') },
      },
    }
  }
}

// Retain player identities so the renderer can reuse the same rigs and materials.
export function applySnapshot(race, { riders, wait, gifts, counts, replay, ...state }) {
  Object.assign(race, state)
  const users = new Map()
  const update = p => {
    const player = Object.assign(race.users.get(p.id) || {}, p)
    users.set(p.id, player)
    return player
  }
  race.riders = riders.map(update)
  race.wait = wait.map(update)
  gifts.forEach(update)
  race.users = users
  race.rank()
  race.voteCounts = (stage = 'lap') =>
    stage === 'arena'
      ? counts?.arena || Object.fromEntries(arenaIds.map((id) => [id, 0]))
      : counts?.lap || { 3: 0, 5: 0, 10: 0 }
  Object.defineProperty(race, 'replay', { configurable: true, value: replay })
}
