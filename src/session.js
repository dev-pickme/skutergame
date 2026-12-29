import { Race, isJoin } from './race.js'

export const cameras = ['Otomatis', 'Kejar', 'POV', 'Duel', 'Udara']
export const defaults = {
  quality: 'Auto', scale: 100, brightness: 100, saturation: 100, fov: 0,
  shadows: true, reflections: true, blur: true,
}
export const sliders = {
  scale: ['Resolusi render', 50, 120, 5],
  brightness: ['Kecerahan', 60, 150, 5],
  saturation: ['Saturasi', 0, 150, 5],
  fov: ['Sudut pandang', -10, 20, 1],
}
export function validGraphics(g) {
  return g && ['Auto', 'Tinggi', 'Hemat'].includes(g.quality) &&
    Object.entries(sliders).every(([k, [, min, max]]) => Number.isFinite(g[k]) && g[k] >= min && g[k] <= max) &&
    ['shadows', 'reflections', 'blur'].every(k => typeof g[k] === 'boolean')
}

export class Studio {
  constructor() {
    this.graphics = { ...defaults }
    this.camera = cameras[0]
    this.live = true
    this.reset(false)
  }
  reset(demo) {
    this.id = crypto.randomUUID()
    this.race = new Race(demo, { voting: !demo })
    this.race.autoCamera = this.camera === 'Otomatis'
    this.paused = false
    this.lastEvent = null
    this.events = []
    this.race.onEvent = (type, value) => {
      if (type === 'camera') this.camera = value
      if (type !== 'vote') this.events.push([type, type === 'boost' ? value.id : value])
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
    const result = this.race.input(e)
    if (result) {
      const [kind, p, choice] = result
      if (!external && this.race.riders.includes(p) && (this.race.phase !== 'race' || this.race.canSpectate(p.id)))
        this.race.focusId = p.id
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
        break
      case 'graphics':
        if (!validGraphics(value)) return false
        this.graphics = value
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
      case 'start': this.race.start(); break
      case 'reset': this.reset(value === 'demo'); break
      default: return false
    }
    return true
  }
  snapshot(overlays) {
    const { id, camera, paused, live, graphics, lastEvent, race: r } = this
    const { phase, round, demo, voting, time, elapsed, now, arena, laps, endDistance, focusId, countdown, voteStage } = r
    return {
      id, camera, paused, live, graphics, overlays, lastEvent,
      race: { phase, round, demo, voting, time, elapsed, now, arena, laps, endDistance, focusId, autoCamera: r.autoCamera, giftFocusId: r.giftFocusId, countdown, voteStage,
        first: r.first ?? null, replay: r.replay ?? null, riders: r.riders, wait: r.wait,
        lastWinner: r.lastWinner ?? null, topRank: r.topRank ?? null,
        reigningChamp: r.reigningChamp ?? null, streakChampion: r.streakChampion ?? null,
        gifts: [...r.users.values()].filter(p => p.credits.length && !r.riders.includes(p) && !r.wait.includes(p)),
        counts: { lap: r.voteCounts('lap') },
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
  race.voteCounts = (stage = 'lap') => counts?.[stage] || { 3: 0, 5: 0, 10: 0 }
  Object.defineProperty(race, 'replay', { configurable: true, value: replay })
}
