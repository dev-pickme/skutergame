import { clamp } from './track.js'

// Time-normalized monotonic cubic Hermite interpolation (exact on non-uniform packet intervals, zero overshoot)
function hermite(t0, p0, t1, p1, t2, p2, t3, p3, u, monotonic = false) {
  const span = Math.max(1e-4, t2 - t1)
  const sec = (p2 - p1) / span
  let m1 = t1 > t0 + 1e-5 ? (p2 - p0) / Math.max(1e-4, t2 - t0) : sec
  let m2 = t3 > t2 + 1e-5 ? (p3 - p1) / Math.max(1e-4, t3 - t1) : sec
  if (monotonic) {
    if (Math.abs(sec) < 1e-6) {
      m1 = 0
      m2 = 0
    } else {
      const sgn = Math.sign(sec)
      m1 = Math.sign(m1) === sgn ? clamp(Math.abs(m1), 0, Math.abs(sec) * 2.2) * sgn : 0
      m2 = Math.sign(m2) === sgn ? clamp(Math.abs(m2), 0, Math.abs(sec) * 2.2) * sgn : 0
    }
  }
  const u2 = u * u,
    u3 = u2 * u
  return (
    (2 * u3 - 3 * u2 + 1) * p1 +
    (u3 - 2 * u2 + u) * m1 * span +
    (-2 * u3 + 3 * u2) * p2 +
    (u3 - u2) * m2 * span
  )
}

// Keep a short timeline of simulation poses. Only drawing uses this clock.
export class MotionBuffer {
  frames = []
  cursor = -1
  reset() {
    this.frames.length = 0
    this.cursor = -1
  }
  push(race) {
    if (race.phase !== 'race') return this.reset()
    const time = race.time
    const last = this.frames.at(-1)
    if (last && (time < last.time || time - last.time > 0.35)) this.reset()
    if (this.frames.length && last.time === time) return
    const poses = []
    const byId = new Map()
    for (const r of race.riders) {
      const pose = {
        id: r.id,
        d: r.d,
        speed: r.speed,
        side: r.side,
        lean: r.lean,
        steer: r.steer || 0,
        drift: r.drift,
        acc: r.acc,
        rub: r.rub || 0,
        rubDir: r.rubDir || 0,
        fall: r.fall || 0,
        fallDir: r.fallDir || 1,
        wheelie: r.wheelie || 0,
        nosCorner: Boolean(r.nosCorner),
      }
      poses.push(pose)
      byId.set(r.id, pose)
    }
    this.frames.push({ time, poses, byId })
    if (this.frames.length > 24) this.frames.shift()
  }
  sample(race, dt, delay) {
    const frames = this.frames
    if (frames.length < 2 || race.phase !== 'race') return null
    const end = frames.at(-1).time
    const safeDt = clamp(dt || 0, 0, 0.1)
    if (this.cursor < frames[0].time - 0.05 || this.cursor > end + 0.25 || dt > 0.25) {
      this.cursor = Math.max(frames[0].time, end - delay)
    } else {
      const error = end - delay - this.cursor
      const rate = clamp(1 + error * 2.2, 0.94, 1.06)
      // Allow brief bounded dead-reckoning (up to 90ms) so late SSE packets never freeze scooters
      this.cursor = Math.min(end + 0.09, this.cursor + safeDt * rate)
    }
    while (frames.length > 5 && frames[2].time <= this.cursor) frames.shift()
    let aIdx = frames.length - 2
    for (let k = 0; k < frames.length - 1; k++) {
      if (frames[k + 1].time >= this.cursor) {
        aIdx = k
        break
      }
    }
    const bIdx = aIdx + 1
    const a = frames[aIdx],
      b = frames[bIdx]
    const f0 = frames[Math.max(0, aIdx - 1)],
      f3 = frames[Math.min(frames.length - 1, bIdx + 1)]
    const span = Math.max(1e-4, b.time - a.time)
    const extraSec = Math.max(0, this.cursor - b.time)
    const uClamped = clamp((this.cursor - a.time) / span, 0, 1)
    const lookup = (frame, id, idx) => (frame.poses[idx]?.id === id ? frame.poses[idx] : frame.byId.get(id))
    return race.riders.map((p, i) => {
      const u = lookup(a, p.id, i),
        v = lookup(b, p.id, i)
      if (!u || !v) return { ...p, nos: p.finish == null ? p.nos : null }
      const p0 = lookup(f0, p.id, i) || u,
        p3 = lookup(f3, p.id, i) || v
      const mix = (key) => u[key] + (v[key] - u[key]) * uClamped
      const smooth = (key, mono = false) =>
        hermite(f0.time, p0[key], a.time, u[key], b.time, v[key], f3.time, p3[key], uClamped, mono)
      let d, side
      if (extraSec > 0) {
        const velD = clamp((v.d - u.d) / span, 0, 56)
        // Smooth damped velocity extrapolation prevents sudden snap-back when next packet arrives
        const damped = extraSec * (1 - extraSec * 2.2)
        d = v.d + velD * Math.max(0, damped)
        side = clamp(v.side + clamp(v.drift, -2.4, 2.4) * Math.max(0, damped) * 0.6, -4.35, 4.35)
      } else {
        d = smooth('d', true)
        side = smooth('side', false)
      }
      return {
        id: p.id,
        d,
        speed: mix('speed'),
        side,
        lean: extraSec > 0 ? v.lean : smooth('lean', false),
        steer: extraSec > 0 ? v.steer : smooth('steer', false),
        drift: mix('drift'),
        acc: mix('acc'),
        rub: v.rub > 0 ? mix('rub') : 0,
        rubDir: v.rubDir || 0,
        fall: v.fall > 0 ? mix('fall') : 0,
        fallDir: v.fallDir || 1,
        wheelie: extraSec > 0 ? v.wheelie : smooth('wheelie', true),
        nosPaused: false,
        nosCorner: v.nosCorner,
        nos: p.finish == null ? p.nos : null,
      }
    })
  }
}
