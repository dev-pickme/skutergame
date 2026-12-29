import test from 'node:test'
import assert from 'node:assert/strict'
import { Race, HZ, gifts, END, GRID_SECONDS, formatTime } from '../src/race.js'
import { track, LAP, bend, setArena, getArena } from '../src/track.js'
let seq = 0
function send(r, id = 1, type = 'comment', details = {}) {
  return r.input({ type, eventId: String(++seq), name: 'Rani', userId: id, comment: '!akubang', ...details })
}
function steps(r, n) {
  for (let i = 0; i < n; i++) r.step()
}
test('Only !akubang joins, even during voting and in the pit queue', () => {
  const r = new Race(false, { voting: true })
  for (const comment of ['', 'gas', '!akubang ayo', 'A', '!AKUBANG']) send(r, 1, 'comment', { comment })
  assert.equal(r.users.size, 0)
  send(r, 1)
  send(r, 2, 'comment', { comment: 'B' })
  assert.equal(r.riders.length, 1)
  assert.equal(r.voteCounts('arena').B, 0)
  send(r, 1, 'comment', { comment: 'B' })
  assert.equal(r.voteCounts('arena').B, 1)
  steps(r, 10 * HZ)
  send(r, 1, 'comment', { comment: '5' })
  steps(r, 10 * HZ)
  assert.equal(r.laps, 5)
  r.start()
  send(r, 2, 'comment', { comment: 'gas' })
  assert.equal(r.wait.length, 0)
  send(r, 2)
  assert.equal(r.wait.length, 1)
})
function live(n = 1) {
  const r = new Race(false)
  for (let i = 1; i <= n; i++) send(r, i)
  r.start()
  steps(r, HZ * 3)
  return r
}
test('Closed loop · 550 metres · signed offsets', () => {
  const a = track(0),
    b = track(-LAP)
  assert.deepEqual(a, b)
  let length = 0
  for (let i = 0; i < LAP; i++) {
    const u = track(i),
      v = track(i + 1)
    length += Math.hypot(u.x - v.x, u.z - v.z)
  }
  assert.ok(Math.abs(length - LAP) < 0.3)
})
test('Grid colors stay distinct after the player palette wraps', () => {
  const r = new Race(false)
  const players = Array.from({ length: 32 }, (_, i) => r.user(i, String(i)))
  for (let i = 0; i < 16; i++) r.grid(players[i % 2 ? i + 15 : i])
  assert.equal(new Set(r.riders.map(p => p.color)).size, 16)
})
test('Both arenas accelerate at the tightest apex and still brake for traffic', () => {
  const previous = getArena()
  try {
    for (const arena of ['A', 'B']) {
      const r = live()
      setArena(arena)
      const [p, front] = r.riders
      r.riders = [p]
      let apex = 0
      for (let d = 0; d < LAP; d += 0.25) {
        if (Math.abs(bend(d)) > Math.abs(bend(apex))) apex = d
      }
      Object.assign(p, { d: apex, speed: 13, side: 0 })
      r.drive(p)
      assert.ok(p.acc > 4 && p.speed > 13)
      Object.assign(front, { d: p.d + 2, speed: 10, side: p.side })
      r.riders.push(front)
      r.drive(p)
      assert.ok(p.acc < 0)
    }
  } finally {
    setArena(previous)
  }
})
test('One identity per account, grid timeout, lights, duplicates, queue', () => {
  const r = new Race(false)
  steps(r, 30 * HZ)
  assert.equal(r.phase, 'idle')
  for (let i = 0; i < 10; i++) send(r)
  assert.equal(r.riders.length, 1)
  for (let i = 2; i <= 18; i++) send(r, i)
  assert.equal(r.riders.length, 16)
  assert.equal(r.wait.length, 2)
  assert.notEqual(r.riders[0], r.riders[1])
  steps(r, HZ * GRID_SECONDS)
  assert.equal(r.phase, 'lights')
  steps(r, 180)
  assert.equal(r.phase, 'race')
  send(r, 19)
  send(r, 19)
  assert.equal(r.wait.length, 3)
  steps(r, 2400)
  assert.equal(r.first, null)
  while (r.phase === 'race' && r.time < 125) r.step()
  assert.equal(r.phase, 'podium')
  assert.ok(r.order.every((p) => p.finish && p.d >= END && p.check === 10))
  assert.ok(r.order.slice(1).every((p, i) => p.finish >= r.order[i].finish))
  steps(r, 481)
  assert.equal(r.phase, 'grid')
  assert.deepEqual(
    r.riders.map((p) => p.id),
    ['17', '18', '19'],
  )
})
test('30-second grid countdown and final beeps', () => {
  const r = new Race(false)
  const events = []
  r.onEvent = (type, value) => events.push([type, value])
  send(r)
  assert.equal(r.phase, 'grid')
  assert.equal(r.countdown, GRID_SECONDS)
  steps(r, HZ * (GRID_SECONDS - 3))
  assert.equal(r.countdown, 3)
  steps(r, HZ * 3)
  assert.equal(r.phase, 'lights')
  assert.deepEqual(
    events.filter(([type]) => type === 'countdown').map(([, value]) => value),
    [GRID_SECONDS, 3, 2, 1, 3],
  )
  steps(r, HZ)
  assert.equal(r.countdown, 2)
  steps(r, HZ)
  assert.equal(r.countdown, 1)
  steps(r, HZ)
  assert.equal(r.phase, 'race')
  assert.equal(r.countdown, 0)
})
test('TikTok-style username updates the same rider identity', () => {
  const r = new Race(false)
  send(r, '42', 'comment', { username: 'rani_live', name: 'Rani' })
  const p = r.users.get('42')
  assert.equal(p.username, 'rani_live')
  send(r, '42', 'comment', { username: 'rani_live', name: 'Rani Baru' })
  assert.equal(r.users.size, 1)
  assert.equal(p.name, 'Rani Baru')
})
for (const fps of [30, 60])
  for (const [name, config] of Object.entries(gifts)) {
    test(name + ' · ' + config.seconds + ' seconds at ' + fps + ' FPS', () => {
      const r = live(),
        p = r.focus
      assert.equal(r.riders.length, 4)
      send(r, 1, 'gift', { gift: name })
      // Measure the cap on a clear straight, independently of turns and traffic.
      r.riders = [p, r.riders[1]]
      const dt = HZ / fps
      for (let frame = 1; frame <= config.seconds * fps; frame++) {
        p.d = 70
        r.riders[1].d = -200
        steps(r, dt)
        assert.equal(p.remain, config.seconds * HZ - frame * dt)
        if (frame !== config.seconds * fps) assert.equal(p.nos, name)
        assert.equal(r.riders[1].remain, 0)
      }
      assert.equal(p.nos, null)
      assert.ok(Math.abs(p.speed * 3.6 - config.cap) < 0.1)
      const before = p.speed
      r.step()
      assert.ok(p.speed < before && p.speed > before - 0.1)
    })
  }
test('Gift before joining, sequential credit, reconnect and cumulative streaks', () => {
  const r = new Race(false)
  for (const n of [1, 2, 3, 3]) send(r, 1, 'gift', { streakId: 'A', gift: 'Rose', count: n })
  for (let i = 0; i < 2; i++) send(r, 1, 'gift', { eventId: 'same', gift: 'Galaxy' })
  assert.equal(r.riders.length, 0)
  send(r)
  r.start()
  steps(r, 180)
  assert.deepEqual(r.focus.credits, [
    { type: 'Rose', count: 1 },
    { type: 'Rose', count: 1 },
    { type: 'Rose', count: 1 },
    { type: 'Galaxy', count: 1 },
  ])
  steps(r, 899)
  assert.equal(r.focus.nos, 'Rose')
  steps(r, 2)
  assert.equal(r.focus.nos, 'Galaxy')
  steps(r, gifts.Galaxy.seconds * HZ - 1)
  assert.equal(r.focus.remain, 0)
})
test('Finish preserves unused NOS and replay when gap under 150 ms', () => {
  const r = live(2)
  for (const [i, p] of r.riders.entries()) Object.assign(p, { d: END - 0.1 - i * 0.6, speed: 14, check: 9 })
  send(r, 1, 'gift', { gift: 'Lion', count: 2 })
  steps(r, 8)
  assert.equal(r.phase, 'podium')
  assert.equal(r.focus.remain, gifts.Lion.seconds * HZ - 1)
  assert.ok(r.replay)
  assert.equal(r.focus.credits.length, 1)
  send(r)
  steps(r, 480)
  assert.equal(r.phase, 'grid')
  r.start()
  steps(r, 181)
  assert.equal(r.focus.remain, gifts.Lion.seconds * HZ - 2)
})
test('DNF cutoff and race clock format', () => {
  const r = live(2)
  Object.assign(r.focus, { d: END - 0.001, speed: 14, check: 9 })
  steps(r, HZ * 15 + 1)
  assert.equal(r.phase, 'podium')
  assert.equal(r.order[1].finish, null)
  assert.equal(formatTime(65.017), '01:05.017')
})
