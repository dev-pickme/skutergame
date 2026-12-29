const RACE_TRACK = './race.mp3'

export class RaceSound {
  active = false
  raceMusic = null
  musicStarted = false
  musicBlocked = false

  constructor() {
    const bundle = typeof document !== 'undefined' ? document.getElementById('assets') : null
    if (bundle && !globalThis.__assetUrls) globalThis.__assetUrls = JSON.parse(bundle.textContent)
    this.raceMusic = new Audio(globalThis.__assetUrls?.[RACE_TRACK] || RACE_TRACK)
    this.raceMusic.preload = 'auto'
    this.raceMusic.loop = true
    this.raceMusic.volume = 0.42
    this.raceMusic.addEventListener('error', () => {
      this.musicBlocked = true
    })
  }

  async create() {
    if (this.ctx) return
    const ctx = (this.ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)())
    const gain = (this.master = ctx.createGain())
    gain.connect(ctx.destination)
    gain.gain.value = 0.22
    this.motor = ctx.createOscillator()
    this.level = ctx.createGain()
    this.motor.type = 'triangle'
    this.motor.connect(this.level).connect(gain)
    this.level.gain.value = 0
    this.motor.start()
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = 2 * Math.random() - 1
    for (const [name, freq] of [
      ['wind', 460],
      ['road', 2900],
      ['crowd', 980],
    ]) {
      const source = ctx.createBufferSource()
      const filter = ctx.createBiquadFilter()
      source.buffer = buf
      source.loop = true
      filter.type = 'bandpass'
      filter.frequency.value = freq
      this[name] = ctx.createGain()
      this[name].gain.value = 0
      source.connect(filter).connect(this[name]).connect(gain)
      source.start(0, Math.random())
    }
  }

  async enable() {
    try {
      await this.create()
      await this.ctx.resume()
      this.active = true
      this.musicBlocked = false
      this.raceMusic.muted = false
    } catch {
      this.active = false
    }
  }

  async toggle() {
    if (!this.active) {
      await this.enable()
      return
    }
    this.active = false
    this.raceMusic.pause()
    if (this.ctx) await this.ctx.suspend()
  }

  async startRaceMusic() {
    if (!this.active || this.musicBlocked || this.musicStarted) return
    this.musicStarted = true
    try {
      await this.raceMusic.play()
    } catch {
      this.musicBlocked = true
      this.musicStarted = false
    }
  }

  stopRaceMusic() {
    this.raceMusic.pause()
    this.raceMusic.currentTime = 0
    this.musicStarted = false
  }

  beep(value) {
    if (!this.active || !this.ctx) return
    this.tone(value === 0 ? 920 : value === 1 ? 720 : 560, value === 0 ? 0.32 : 0.18, value === 0 ? 0.16 : 0.11)
  }

  tone(hz, duration = 0.2, volume = 0.3) {
    if (!this.active || !this.ctx) return
    const ctx = this.ctx
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    const vol = ctx.createGain()
    osc.type = 'square'
    osc.connect(vol).connect(this.master)
    osc.frequency.setValueAtTime(hz, t)
    vol.gain.setValueAtTime(volume, t)
    vol.gain.exponentialRampToValueAtTime(0.001, t + duration)
    osc.start(t)
    osc.stop(t + duration + 0.02)
  }

  nos() {
    if (!this.active || !this.ctx) return
    const ctx = this.ctx
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    const sub = ctx.createOscillator()
    const vol = ctx.createGain()
    const subVol = ctx.createGain()
    osc.type = 'sawtooth'
    sub.type = 'triangle'
    osc.frequency.setValueAtTime(110, t)
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.28)
    sub.frequency.setValueAtTime(55, t)
    sub.frequency.exponentialRampToValueAtTime(220, t + 0.38)
    vol.gain.setValueAtTime(0.22, t)
    vol.gain.exponentialRampToValueAtTime(0.001, t + 0.42)
    subVol.gain.setValueAtTime(0.18, t)
    subVol.gain.exponentialRampToValueAtTime(0.001, t + 0.5)
    osc.connect(vol).connect(this.master)
    sub.connect(subVol).connect(this.master)
    osc.start(t)
    sub.start(t)
    osc.stop(t + 0.45)
    sub.stop(t + 0.54)
  }

  cue(hz) {
    this.tone(hz, 0.24, 0.22)
  }

  update(p, race, paused) {
    if (!this.active || !this.ctx) return
    const t = this.ctx.currentTime
    const v = Math.min(1.25, (p?.speed || 0) / 24)
    const set = (param, val) => param.setTargetAtTime(val, t, 0.08)
    set(this.master.gain, paused ? 0 : 0.25)
    set(this.motor.frequency, 75 + v * 310 + (p?.nos ? 95 : 0))
    set(this.level.gain, v * 0.14)
    set(this.road.gain, v * 0.115)
    set(this.wind.gain, v * v * 0.83)
    set(this.crowd.gain, race.phase === 'podium' ? 0.96 : race.phase === 'lights' ? 0.39 : 0.08)
    this.raceMusic.volume = paused ? 0 : race.phase === 'race' ? 0.42 : race.phase === 'lights' ? 0.12 : 0.04
    if (race.phase === 'race') this.startRaceMusic()
    if (race.phase === 'podium') this.stopRaceMusic()
  }
}
