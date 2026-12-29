import { clamp } from './track.js'

const catmull = (p0, p1, p2, p3, t) => {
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
    if (this.frames.length > 20) this.frames.shift()
  }
  sample(race, dt, delay) {
    const frames = this.frames
    if (frames.length < 2 || race.phase !== 'race') return null
    const end = frames.at(-1).time
    if (this.cursor < frames[0].time || this.cursor > end || dt > 0.2)
      this.cursor = Math.max(frames[0].time, end - delay)
    else {
      const error = end - this.cursor - delay
      this.cursor = Math.min(end, this.cursor + dt * clamp(1 + error * 4.5, 0.9, 1.1))
    }
    while (frames.length > 4 && frames[2].time <= this.cursor) frames.shift()
    const idx = Math.max(0, frames.findIndex((_, k) => k < frames.length - 1 && frames[k + 1].time >= this.cursor))
    const aIdx = frames[idx + 1] ? idx : Math.max(0, frames.length - 2)
    const bIdx = aIdx + 1
    const a = frames[aIdx], b = frames[bIdx]
    const f0 = frames[Math.max(0, aIdx - 1)], f3 = frames[Math.min(frames.length - 1, bIdx + 1)]
    const span = Math.max(1e-4, b.time - a.time)
    const t = clamp((this.cursor - a.time) / span, 0, 1.35)
    const uClamped = clamp(t, 0, 1)
    const extraT = Math.max(0, t - 1)
    const cubicOk = frames.length >= 4 && a.poses.length === b.poses.length && f0.poses.length === f3.poses.length
    return race.riders.map((p, i) => {
      const u = a.poses[i], v = b.poses[i]
      if (!u || !v) return { ...p, nos: p.finish == null ? p.nos : null }
      const p0 = f0.poses[i] || u, p3 = f3.poses[i] || v
      const mix = key => u[key] + (v[key] - u[key]) * uClamped
      const smooth = key => (cubicOk ? catmull(p0[key], u[key], v[key], p3[key], uClamped) : mix(key))
      const extD = v.d + (v.d - u.d) * extraT * 0.72
      return { id: p.id, d: extraT > 0 ? extD : smooth('d'), speed: mix('speed'), side: smooth('side'),
        lean: smooth('lean'), steer: smooth('steer'), drift: mix('drift'), acc: mix('acc'),
        rub: v.rub > 0 ? mix('rub') : 0, rubDir: v.rubDir || 0,
        fall: v.fall > 0 ? mix('fall') : 0, fallDir: v.fallDir || 1,
        wheelie: smooth('wheelie'), nosPaused: false, nosCorner: v.nosCorner,
        nos: p.finish == null ? p.nos : null }
    })
  }
}
