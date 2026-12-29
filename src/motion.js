import { clamp } from './track.js'

// Keep a short timeline of simulation poses. Only drawing uses this clock.
export class MotionBuffer {
  frames = []
  cursor = 0
  reset() {
    this.frames.length = 0
    this.cursor = -1
  }
  push(race) {
    if (race.phase !== 'race') return this.reset()
    const time = race.time
    const last = this.frames.at(-1)
    if (last && (time < last.time || time - last.time > 0.25)) this.reset()
    if (this.frames.length && last.time === time) return
    const poses = race.riders.map(({ d, speed, finish, side, lean, steer, drift, acc, rub, rubDir, fall, fallDir, wheelie, nosCorner }) => ({
      d: finish == null ? d : d + Math.min(38, (time - finish) * speed),
      speed, side, lean, steer: steer || 0, drift, acc, rub: rub || 0, rubDir: rubDir || 0, fall: fall || 0, fallDir: fallDir || 1, wheelie: wheelie || 0, nosCorner: Boolean(nosCorner),
    }))
    this.frames.push({ time, poses })
    if (this.frames.length > 16) this.frames.shift()
  }
  sample(race, dt, delay) {
    const frames = this.frames
    if (frames.length < 2 || race.phase !== 'race') return null
    const end = frames.at(-1).time
    if (this.cursor < frames[0].time || this.cursor > end || dt > 0.2)
      this.cursor = Math.max(frames[0].time, end - delay)
    else {
      const error = end - this.cursor - delay
      this.cursor = Math.min(end, this.cursor + dt * clamp(1 + error * 4, 0.88, 1.12))
    }
    while (frames.length > 2 && frames[1].time <= this.cursor) frames.shift()
    const [a, b] = frames
    const span = Math.max(1e-4, b.time - a.time)
    const t = clamp((this.cursor - a.time) / span, 0, 1.35)
    const uClamped = clamp(t, 0, 1)
    const s = uClamped * uClamped * (3 - 2 * uClamped)
    const extraT = Math.max(0, t - 1)
    return race.riders.map((p, i) => {
      const u = a.poses[i], v = b.poses[i]
      const mix = key => u[key] + (v[key] - u[key]) * uClamped
      const smooth = key => u[key] + (v[key] - u[key]) * s
      const extD = v.d + (v.d - u.d) * extraT * 0.72
      return { id: p.id, d: extraT > 0 ? extD : mix('d'), speed: mix('speed'), side: smooth('side'),
        lean: smooth('lean'), steer: smooth('steer'), drift: smooth('drift'), acc: smooth('acc'),
        rub: v.rub > 0 ? smooth('rub') : 0, rubDir: v.rubDir || 0,
        fall: v.fall > 0 ? mix('fall') : 0, fallDir: v.fallDir || 1,
        wheelie: smooth('wheelie'), nosPaused: false, nosCorner: v.nosCorner,
        nos: p.finish == null ? p.nos : null }
    })
  }
}
