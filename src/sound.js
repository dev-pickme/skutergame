const MUSIC_KEY = './race.mp3'
const MUSIC_URLS = ['./race.dat', './race.mp3']

function decodeBase64(dataUrl) {
  const b64 = dataUrl.split(',')[1]
  const bin = atob(b64)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return bytes.buffer
}

function createHarborImpulse(ctx) {
  const len = Math.floor(ctx.sampleRate * 0.72)
  const ir = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch)
    for (let i = 0; i < len; i++) {
      const t = i / len
      const env = Math.pow(1 - t, 3.1)
      // Subtle early pit-wall slapback reflection around 45-70ms + open harbor tail
      const slap = i > ctx.sampleRate * 0.045 && i < ctx.sampleRate * 0.065 ? 1.55 : 1
      data[i] = (Math.random() * 2 - 1) * env * 0.42 * slap
    }
  }
  return ir
}

export class RaceSound {
  active = false
  wanted = true
  musicBuffer = null
  musicLoading = null
  musicSource = null
  musicGain = null
  musicStarted = false
  musicBlocked = false
  lastRubAt = 0

  constructor() {
    const bundle = typeof document !== 'undefined' ? document.getElementById('assets') : null
    if (bundle && !globalThis.__assetUrls) globalThis.__assetUrls = JSON.parse(bundle.textContent)
  }

  async create() {
    if (this.ctx) return
    const ctx = (this.ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)())
    ctx.onstatechange = () => {
      this.active = this.wanted && ctx.state === 'running'
    }
    const gain = (this.master = ctx.createGain())
    gain.connect(ctx.destination)
    gain.gain.value = 0.24

    // Environmental stereo harbor reverb bus (subtle pit-wall acoustic depth)
    const dryBus = (this.dryBus = ctx.createGain())
    dryBus.gain.value = 1.0
    dryBus.connect(gain)

    const reverb = ctx.createConvolver()
    reverb.buffer = createHarborImpulse(ctx)
    const wetBus = (this.wetBus = ctx.createGain())
    wetBus.gain.value = 0.16
    reverb.connect(wetBus).connect(gain)
    this.reverb = reverb

    const sendSfx = (node) => {
      node.connect(dryBus)
      node.connect(reverb)
    }

    this.musicGain = ctx.createGain()
    this.musicGain.gain.value = 0.42
    this.musicGain.connect(gain)

    // Dual-harmonic brushless electric motor + inverter whine through dynamic lowpass filter
    this.motorFilter = ctx.createBiquadFilter()
    this.motorFilter.type = 'lowpass'
    this.motorFilter.frequency.value = 650
    this.motorFilter.Q.value = 2.4

    this.level = ctx.createGain()
    this.level.gain.value = 0
    this.motorFilter.connect(this.level)
    sendSfx(this.level)

    this.motor = ctx.createOscillator()
    this.motor.type = 'triangle'
    this.motor.connect(this.motorFilter)
    this.motor.start()

    this.inverter = ctx.createOscillator()
    this.inverterGain = ctx.createGain()
    this.inverter.type = 'sine'
    this.inverterGain.gain.value = 0.24
    this.inverter.connect(this.inverterGain).connect(this.motorFilter)
    this.inverter.start()

    // Shared noise buffer for wind, road, tire scrub, curb rumble, crowd, rain & rival whoosh
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = 2 * Math.random() - 1
    this.noiseBuf = buf

    for (const [name, type, freq, q, rev] of [
      ['wind', 'bandpass', 420, 0.85, false],
      ['road', 'bandpass', 2400, 1.1, true],
      ['tire', 'bandpass', 1480, 3.8, true],
      ['curb', 'lowpass', 165, 1.8, false],
      ['crowd', 'bandpass', 980, 0.9, true],
      ['rain', 'highpass', 3200, 0.6, true],
    ]) {
      const source = ctx.createBufferSource()
      const filter = ctx.createBiquadFilter()
      source.buffer = buf
      source.loop = true
      filter.type = type
      filter.frequency.value = freq
      filter.Q.value = q
      this[name] = ctx.createGain()
      this[name].gain.value = 0
      this[name + 'Filter'] = filter
      source.connect(filter).connect(this[name])
      if (rev) sendSfx(this[name])
      else this[name].connect(dryBus)
      source.start(0, Math.random())
    }

    // 3D stereo-panned rival pass-by whoosh layer
    const whooshSrc = ctx.createBufferSource()
    whooshSrc.buffer = buf
    whooshSrc.loop = true
    this.whooshFilter = ctx.createBiquadFilter()
    this.whooshFilter.type = 'bandpass'
    this.whooshFilter.frequency.value = 620
    this.whooshFilter.Q.value = 1.6
    this.whooshGain = ctx.createGain()
    this.whooshGain.gain.value = 0
    this.whooshPan = ctx.createStereoPanner ? ctx.createStereoPanner() : null
    if (this.whooshPan) {
      whooshSrc.connect(this.whooshFilter).connect(this.whooshGain).connect(this.whooshPan)
      sendSfx(this.whooshPan)
    } else {
      whooshSrc.connect(this.whooshFilter).connect(this.whooshGain)
      sendSfx(this.whooshGain)
    }
    whooshSrc.start(0, Math.random())
  }

  async loadMusic() {
    if (this.musicBuffer || !this.ctx) return this.musicBuffer
    if (this.musicLoading) return this.musicLoading
    this.musicLoading = (async () => {
      try {
        const embedded = globalThis.__assetUrls?.[MUSIC_KEY]
        if (embedded?.startsWith('data:')) {
          this.musicBuffer = await this.ctx.decodeAudioData(decodeBase64(embedded))
          return this.musicBuffer
        }
        for (const url of MUSIC_URLS) {
          const res = await fetch(url)
          if (!res.ok) continue
          const buf = await res.arrayBuffer()
          this.musicBuffer = await this.ctx.decodeAudioData(buf)
          return this.musicBuffer
        }
        this.musicBlocked = true
      } catch {
        this.musicBlocked = true
      } finally {
        this.musicLoading = null
      }
      return this.musicBuffer
    })()
    return this.musicLoading
  }

  async enable() {
    this.wanted = true
    try {
      await this.create()
      if (this.ctx.state !== 'running') {
        await Promise.race([
          this.ctx.resume().catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, 60)),
        ])
      }
      this.active = this.ctx.state === 'running'
      this.musicBlocked = false
    } catch {
      this.active = false
    }
  }

  async toggle() {
    if (!this.active) {
      await this.enable()
      return
    }
    this.wanted = false
    this.active = false
    this.stopRaceMusic()
    if (this.ctx) await this.ctx.suspend()
  }

  async startRaceMusic() {
    if (!this.active || this.musicBlocked || this.musicStarted) return
    this.musicStarted = true
    const buffer = await this.loadMusic()
    if (!buffer || !this.active || !this.musicStarted || this.musicSource) {
      if (!this.musicSource) this.musicStarted = false
      return
    }
    const src = this.ctx.createBufferSource()
    src.buffer = buffer
    src.loop = true
    src.connect(this.musicGain)
    src.start()
    this.musicSource = src
  }

  stopRaceMusic() {
    if (this.musicSource) {
      try {
        this.musicSource.stop()
        this.musicSource.disconnect()
      } catch {}
      this.musicSource = null
    }
    this.musicStarted = false
  }

  beep(value) {
    if (!this.active || !this.ctx) return
    this.tone(value === 0 ? 940 : value === 1 ? 740 : 540, value === 0 ? 0.34 : 0.18, value === 0 ? 0.17 : 0.11)
  }

  tone(hz, duration = 0.2, volume = 0.3) {
    if (!this.active || !this.ctx) return
    const ctx = this.ctx
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    const vol = ctx.createGain()
    osc.type = 'triangle'
    osc.connect(vol).connect(this.dryBus)
    vol.connect(this.reverb)
    osc.frequency.setValueAtTime(hz, t)
    vol.gain.setValueAtTime(volume, t)
    vol.gain.exponentialRampToValueAtTime(0.001, t + duration)
    osc.start(t)
    osc.stop(t + duration + 0.02)
  }

  impact(intensity = 0.5, pan = 0) {
    if (!this.active || !this.ctx || !this.noiseBuf) return
    const ctx = this.ctx
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuf
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(480 + intensity * 720, t)
    bp.Q.value = 1.9
    const vol = ctx.createGain()
    vol.gain.setValueAtTime(0.18 * intensity, t)
    vol.gain.exponentialRampToValueAtTime(0.001, t + 0.16)
    const out = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null
    if (out) {
      out.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), t)
      src.connect(bp).connect(vol).connect(out).connect(this.dryBus)
    } else {
      src.connect(bp).connect(vol).connect(this.dryBus)
    }
    src.start(t, Math.random() * 0.8)
    src.stop(t + 0.18)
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
    osc.frequency.exponentialRampToValueAtTime(920, t + 0.28)
    sub.frequency.setValueAtTime(55, t)
    sub.frequency.exponentialRampToValueAtTime(220, t + 0.38)
    vol.gain.setValueAtTime(0.2, t)
    vol.gain.exponentialRampToValueAtTime(0.001, t + 0.42)
    subVol.gain.setValueAtTime(0.18, t)
    subVol.gain.exponentialRampToValueAtTime(0.001, t + 0.5)
    osc.connect(vol).connect(this.dryBus)
    vol.connect(this.reverb)
    sub.connect(subVol).connect(this.dryBus)
    osc.start(t)
    sub.start(t)
    osc.stop(t + 0.45)
    sub.stop(t + 0.54)
  }

  cue(hz) {
    this.tone(hz, 0.24, 0.22)
  }

  update(p, race, paused, env = null) {
    if (!this.active || !this.ctx) return
    const t = this.ctx.currentTime
    const v = Math.min(1.4, (p?.speed || 0) / 34)
    const wet = env?.wetness || 0
    const rain = env?.rain || 0
    const windMult = env?.wind || 1
    const set = (param, val, tc = 0.08) => param.setTargetAtTime(val, t, tc)

    set(this.master.gain, paused ? 0 : 0.25)
    // Dual-harmonic brushless motor whine
    const baseHz = 78 + v * 285 + (p?.nos ? 105 : 0)
    set(this.motor.frequency, baseHz)
    set(this.inverter.frequency, baseHz * 3.05 + 140)
    set(this.motorFilter.frequency, 420 + v * 1550 + (p?.nos ? 650 : 0))
    set(this.level.gain, v * 0.135)

    // Road roar (hisses slightly brighter in rain) + tire corner scrub + curb rumble
    set(this.roadFilter.frequency, 2100 + wet * 1300 + v * 550)
    set(this.road.gain, v * (0.105 + wet * 0.08))
    const cornerLoad = Math.min(1, Math.abs(p?.lean || 0) * v * 1.45)
    set(this.tireFilter.frequency, 1180 + cornerLoad * 920)
    set(this.tire.gain, race.phase === 'race' ? cornerLoad * 0.085 * (1 - wet * 0.45) : 0)
    const onCurb = race.phase === 'race' && Math.abs(p?.side || 0) > 4.62 && v > 0.2
    set(this.curb.gain, onCurb ? 0.22 * v : 0, 0.04)

    // Fairing rub tactile impact sound (debounced)
    if (race.phase === 'race' && (p?.rub || 0) > 0.25 && t - this.lastRubAt > 0.26) {
      this.lastRubAt = t
      this.impact(Math.min(1, p.rub), (p.rubDir || 0) * 0.7)
    }

    // Wind + Rain + Crowd ambience
    set(this.wind.gain, v * v * 0.68 + 0.04 * windMult)
    set(this.rain.gain, rain * 0.16, 0.25)
    set(this.crowd.gain, race.phase === 'podium' ? 0.92 : race.phase === 'lights' ? 0.36 : 0.08)

    // 3D stereo rival pass-by whoosh
    let closest = null,
      bestDist = 4.2
    if (p && race.phase === 'race') {
      for (const o of race.riders) {
        if (o.id === p.id || o.finish != null) continue
        const dd = Math.hypot(o.d - p.d, (o.side || 0) - (p.side || 0))
        if (dd < bestDist) {
          bestDist = dd
          closest = o
        }
      }
    }
    if (closest) {
      const prox = Math.max(0, 1 - bestDist / 4.2)
      const relSpd = Math.abs((closest.speed || 0) - (p?.speed || 0))
      const pan = Math.max(-1, Math.min(1, ((closest.side || 0) - (p?.side || 0)) / 2.6))
      if (this.whooshPan) set(this.whooshPan.pan, pan, 0.05)
      set(this.whooshFilter.frequency, 380 + prox * 900 + relSpd * 40, 0.06)
      set(this.whooshGain.gain, prox * prox * (0.14 + Math.min(0.18, relSpd * 0.03)), 0.06)
    } else {
      set(this.whooshGain.gain, 0, 0.12)
    }

    set(this.musicGain.gain, paused ? 0 : race.phase === 'race' ? 0.42 : race.phase === 'lights' ? 0.12 : 0.04)
    if (race.phase === 'race') this.startRaceMusic()
    if (race.phase === 'podium') this.stopRaceMusic()
  }
}
