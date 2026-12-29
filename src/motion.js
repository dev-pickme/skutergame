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
    const poses = race.riders.map(({ d, speed, finish, side, lean, drift, acc }) => ({
      d: finish == null ? d : d + Math.min(38, (time - finish) * speed),
      speed, side, lean, drift, acc,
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
    const t = clamp((this.cursor - a.time) / (b.time - a.time), 0, 1)
    return race.riders.map((p, i) => {
      const u = a.poses[i], v = b.poses[i]
      const mix = key => u[key] + (v[key] - u[key]) * t
      return { id: p.id, d: mix('d'), speed: mix('speed'), side: mix('side'),
        lean: mix('lean'), drift: mix('drift'), acc: mix('acc'), nos: p.finish == null ? p.nos : null }
    })
  }
}
