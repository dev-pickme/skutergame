import { Race, isJoin } from './race.js'

export const cameras = ['Otomatis', 'Kejar', 'Duel', 'Udara']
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
    this.paused = false
    this.lastEvent = null
    this.events = []
    this.race.onEvent = (type, value) => {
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
      if (!external && this.race.riders.includes(p)) this.race.focusId = p.id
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
        break
      case 'graphics':
        if (!validGraphics(value)) return false
        this.graphics = value
        break
      case 'focus':
        if (!this.race.riders.some(p => p.id === value)) return false
        this.race.focusId = value
        break
      case 'start': this.race.start(); break
      case 'reset': this.reset(value === 'demo'); break
      default: return false
    }
    return true
  }
  snapshot(overlays) {
    const { id, camera, paused, live, graphics, lastEvent, race: r } = this
    const { phase, round, demo, time, elapsed, now, arena, laps, endDistance, focusId, countdown, voteStage } = r
    return {
      id, camera, paused, live, graphics, overlays, lastEvent,
      race: { phase, round, demo, time, elapsed, now, arena, laps, endDistance, focusId, countdown, voteStage,
        first: r.first ?? null, replay: r.replay ?? null, riders: r.riders, wait: r.wait,
        gifts: [...r.users.values()].filter(p => p.credits.length && !r.riders.includes(p) && !r.wait.includes(p)),
        counts: { arena: r.voteCounts('arena'), lap: r.voteCounts('lap') },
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
  race.voteCounts = stage => counts[stage]
  Object.defineProperty(race, 'replay', { configurable: true, value: replay })
}
