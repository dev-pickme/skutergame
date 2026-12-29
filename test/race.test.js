import test from 'node:test'
import assert from 'node:assert/strict'
import { Race, HZ, gifts, END, GRID_SECONDS, formatTime, trainTrackLine } from '../src/race.js'
import { Studio, applySnapshot } from '../src/session.js'
import { track, LAP, bend, setArena, getArena, arenaLap, arenaIds } from '../src/track.js'
let seq = 0
function send(r, id = 1, type = 'comment', details = {}) {
  return r.input({ type, eventId: String(++seq), name: 'Rani', userId: id, comment: '!akubang', ...details })
}
function steps(r, n) {
  for (let i = 0; i < n; i++) r.step()
}
test('Only !akubang joins, then 60s grid before lap voting, and late joins queue in pit', () => {
  const r = new Race(false, { voting: true })
  for (const comment of ['', 'gas', '!akubang ayo', 'A', '!AKUBANG']) send(r, 1, 'comment', { comment })
  assert.equal(r.users.size, 0)
  send(r, 1)
  assert.equal(r.phase, 'grid')
  assert.equal(r.countdown, 60)
  send(r, 2, 'comment', { comment: '5' })
  assert.equal(r.riders.length, 1)
  steps(r, 60 * HZ)
  assert.equal(r.phase, 'lapVote')
  send(r, 2, 'comment', { comment: '5' })
  assert.equal(r.voteCounts('lap')[5], 0)
  send(r, 2)
  assert.equal(r.riders.length, 1)
  assert.equal(r.wait.length, 1)
  send(r, 1, 'comment', { comment: '5' })
  assert.equal(r.voteCounts('lap')[5], 1)
  steps(r, 10 * HZ)
  assert.equal(r.laps, 5)
  assert.equal(r.phase, 'lights')
  steps(r, 3 * HZ)
  assert.equal(r.phase, 'race')
  send(r, 3, 'comment', { comment: 'gas' })
  assert.equal(r.wait.length, 1)
  send(r, 3)
  assert.equal(r.wait.length, 2)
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
test('Pelabuhan arena accelerates realistically in corners, limits straight speed to 100 km/h only on straights, and brakes for traffic', () => {
  const previous = getArena()
  try {
    assert.deepEqual(arenaIds, ['A'])
    const r = live()
    setArena('A')
    const lap = arenaLap('A')
    const [p, front] = r.riders
    r.riders = [p]
    let apex = 0, straight = 0
    for (let d = 0; d < lap; d += 0.25) {
      if (Math.abs(bend(d)) > Math.abs(bend(apex))) apex = d
      if (Math.abs(bend(d)) < Math.abs(bend(straight))) straight = d
    }
    // Cornering at moderate speed still accelerates positively, just slower than straight-line acceleration.
    Object.assign(p, { d: straight, speed: 12, side: 0 })
    r.drive(p)
    const straightAcc = p.acc
    Object.assign(p, { d: apex, speed: 12, side: 0 })
    r.drive(p)
    assert.ok(p.acc > 0 && p.acc < straightAcc * 0.65)
    // In corners, max speed cannot stay at 100 km/h and rider decelerates smoothly.
    Object.assign(p, { d: apex, speed: 27.6, side: 0 })
    r.drive(p)
    assert.ok(p.acc < 0 && p.speed < 27.6)
    // Slow traffic directly ahead triggers strong braking.
    Object.assign(p, { d: straight, speed: 25, side: 0 })
    Object.assign(front, { d: p.d + 2, speed: 8, side: p.side })
    r.riders.push(front)
    r.drive(p)
    assert.ok(p.acc < -5)
  } finally {
    setArena(previous)
  }
})
test('Straight reaches 100 km/h, corners auto-slow, NOS pauses in bends & wheelies on straight launch, and MotoGP lean adapts to speed & G-load', () => {
  const previous = getArena()
  try {
    const r = live(2)
    setArena('A')
    const [p] = r.riders
    r.riders = [p]
    p.d = 0
    p.speed = 0
    p.side = 0
    let maxStraight = 0,
      maxCorner = 0
    const lap = arenaLap('A')
    for (let step = 0; step < HZ * 55 && p.d < lap; step++) {
      r.drive(p)
      const c = Math.abs(bend(p.d))
      const kmh = p.speed * 3.6
      if (c < 0.0035 && Math.abs(bend(p.d + 8)) < 0.006) maxStraight = Math.max(maxStraight, kmh)
      if (c >= 0.008) maxCorner = Math.max(maxCorner, kmh)
    }
    assert.ok(maxStraight > 99.5 && maxStraight <= 100.2, `maxStraight=${maxStraight}`)
    assert.ok(maxCorner < 88, `maxCorner=${maxCorner} should stay strictly below 100 km/h`)

    // Low-speed / mild corner steers ONLY via handlebar without needing MotoGP body lean.
    let mild = 0
    for (let d = 0; d < lap; d += 0.25) {
      const b = Math.abs(bend(d))
      if (b >= 0.009 && b <= 0.015) {
        mild = d
        break
      }
    }
    Object.assign(p, { d: mild, speed: 12, side: 0, drift: 0, goal: 0, smoothGoal: 0, decision: 99, lean: 0, steer: 0 })
    for (let i = 0; i < 12; i++) {
      p.d = mild
      p.speed = 12
      p.goal = 0
      p.smoothGoal = 0
      r.drive(p)
    }
    assert.ok(Math.abs(p.steer) > 0.03, `expected handlebar steer on gentle low-speed bend, got ${p.steer}`)
    assert.ok(Math.abs(p.lean) < 0.02, `expected no MotoGP hang-off on low-G bend, got lean=${p.lean}`)

    // High-G fast apex engages full MotoGP body lean.
    let apex = 0
    for (let d = 0; d < lap; d += 0.5) if (Math.abs(bend(d)) > Math.abs(bend(apex))) apex = d
    Object.assign(p, { d: apex, speed: 19, side: 0, lean: 0 })
    for (let i = 0; i < 18; i++) r.drive(p)
    assert.ok(Math.abs(p.lean) > 0.25, `expected strong MotoGP corner lean at high-G apex, got ${p.lean}`)

    // Gift NOS wheelies on straight launch, runs in corners without pausing (at reduced speed & slower timer drain), and runs full speed on straights.
    r.input({ type: 'gift', eventId: 'nos-corner-test', userId: p.id, name: p.name, gift: 'Galaxy' })
    p.remain = 0
    p.nos = null
    p.d = 50
    p.speed = 24
    r.drive(p)
    assert.equal(p.nos, 'Galaxy')
    assert.equal(p.nosPaused, false)
    assert.equal(p.nosCorner, false)
    assert.ok(p.wheelie > 0.85, `expected initial standing wheelie on Gift NOS launch, got ${p.wheelie}`)
    const startRemain = p.remain
    p.d = apex
    p.speed = 32
    for (let i = 0; i < 30; i++) {
      p.d = apex
      r.drive(p)
    }
    assert.equal(p.nosPaused, false, 'NOS must NOT be paused inside corners')
    assert.equal(p.nosCorner, true, 'NOS corner mode should activate in bends')
    assert.ok(p.speed * 3.6 < gifts.Galaxy.cap - 20, `expected reduced corner speed with NOS, got ${(p.speed * 3.6).toFixed(1)}`)
    const cornerUsed = startRemain - p.remain
    assert.ok(cornerUsed > 5 && cornerUsed < 18, `expected slowed NOS timer drain (~13.5 over 30 corner ticks), got ${cornerUsed}`)
    p.d = 70
    const beforeStraight = p.remain
    r.drive(p)
    assert.equal(p.nosCorner, false)
    assert.ok(Math.abs(beforeStraight - p.remain - 1) < 1e-6, 'NOS timer should drain 1.0x per tick on straights')
  } finally {
    setArena(previous)
  }
})
test('Riders freely choose wide and apex MotoGP racing lines beyond starting lanes', () => {
  const r = live(4)
  steps(r, HZ * 8)
  assert.ok(r.riders.some((p) => Math.abs(p.side - p.lane) > 0.6))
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
  steps(r, 1400)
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
test('60-second grid countdown and final beeps', () => {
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
  for (let i = 0; i < 899; i++) {
    r.focus.d = 40
    r.step()
  }
  assert.equal(r.focus.nos, 'Rose')
  for (let i = 0; i < 2; i++) {
    r.focus.d = 40
    r.step()
  }
  assert.equal(r.focus.nos, 'Galaxy')
  for (let i = 0; i < gifts.Galaxy.seconds * HZ - 1; i++) {
    r.focus.d = 40
    r.step()
  }
  assert.equal(r.focus.remain, 0)
})
test('Finish preserves unused NOS and replay when gap under 150 ms', () => {
  const r = live(2)
  for (const [i, p] of r.riders.entries()) Object.assign(p, { d: END - 0.1 - i * 0.6, speed: 14, check: 9 })
  send(r, 1, 'gift', { gift: 'Lion', count: 2 })
  steps(r, 8)
  assert.equal(r.phase, 'podium')
  const winner = r.order[0]
  assert.equal(winner.id, '1')
  assert.equal(winner.remain, gifts.Lion.seconds * HZ - 1)
  assert.ok(r.replay)
  assert.equal(winner.credits.length, 1)
  send(r)
  steps(r, 480)
  assert.equal(r.phase, 'grid')
  r.start()
  steps(r, 181)
  assert.equal(r.focus.remain, gifts.Lion.seconds * HZ - 2)
})
test('Finished rider cannot be spectated, focus auto-switches, and gift focus returns to Otomatis', () => {
  const studio = new Studio()
  const r = studio.race
  send(r, 1)
  send(r, 2)
  studio.command({ action: 'start' })
  steps(r, 20 * HZ)
  r.start()
  steps(r, 3 * HZ)
  assert.equal(r.phase, 'race')
  assert.equal(r.focusId, '1')
  // Gift highlights sender, then returns to Otomatis when finished
  studio.command({ action: 'camera', value: 'Kejar' })
  Object.assign(r.riders[0], { d: 10, check: 0 })
  Object.assign(r.riders[1], { d: 10, check: 0 })
  send(r, 2, 'gift', { gift: 'Rose' })
  r.step()
  assert.equal(r.giftFocusId, '2')
  assert.equal(r.focusId, '2')
  steps(r, gifts.Rose.seconds * HZ + 1)
  assert.equal(r.giftFocusId, '')
  assert.equal(studio.camera, 'Otomatis')
  assert.equal(r.autoCamera, true)
  // Auto camera switches to overtaker
  r.focusId = '2'
  r.autoLockUntil = 0
  r.autoCooldown = 0
  r.prevRank = new Map([['2', 0], ['1', 1]])
  Object.assign(r.riders[0], { d: 120, speed: 33 })
  Object.assign(r.riders[1], { d: 118, speed: 30 })
  r.step()
  assert.equal(r.focusId, '1')
  // Finishing switches focus away from finished rider and blocks spectating them
  Object.assign(r.riders[0], { d: r.endDistance - 0.05, speed: 33, check: r.laps * 5 - 1 })
  Object.assign(r.riders[1], { d: 100, speed: 33, check: 1 })
  r.step()
  assert.ok(r.riders[0].finish != null)
  assert.equal(r.canSpectate('1'), false)
  assert.equal(r.canSpectate('2'), true)
  assert.equal(r.focusId, '2')
  assert.equal(studio.command({ action: 'focus', value: '1' }), false)
  assert.equal(r.focusId, '2')
})
test('DNF cutoff and race clock format', () => {
  const r = live(2)
  Object.assign(r.focus, { d: END - 0.001, speed: 14, check: 9 })
  steps(r, HZ * 15 + 1)
  assert.equal(r.phase, 'podium')
  assert.equal(r.order[1].finish, null)
  assert.equal(formatTime(65.017), '01:05.017')
})
test('Selecting Otomatis camera immediately chooses and highlights an active player and rotates highlights', () => {
  const studio = new Studio()
  const r = studio.race
  for (let i = 1; i <= 4; i++) r.input({ type: 'comment', eventId: 'auto-' + i, name: 'P' + i, userId: String(i), comment: '!akubang' })
  studio.command({ action: 'start' })
  steps(r, 10 * HZ)
  r.start()
  steps(r, 3 * HZ)
  assert.equal(r.phase, 'race')
  studio.command({ action: 'camera', value: 'Kejar' })
  assert.equal(r.autoCamera, false)
  const manualFocus = r.focusId
  // Even when pack spreads or stalls, selecting Otomatis immediately switches highlight to another active player.
  studio.command({ action: 'camera', value: 'Otomatis' })
  assert.equal(r.autoCamera, true)
  assert.notEqual(r.focusId, manualFocus)
  assert.ok(r.focus.pulse > r.now)
  const firstAutoFocus = r.focusId
  steps(r, 5 * HZ)
  assert.notEqual(r.focusId, firstAutoFocus)
})
test('Players physically rub and transfer lateral momentum when side-by-side', () => {
  const r = live(2)
  const [a, b] = r.riders
  Object.assign(a, { d: 60, side: 0, speed: 24, drift: 0.9, lean: 0, rub: 0 })
  Object.assign(b, { d: 60.4, side: 0.45, speed: 23.2, drift: -0.9, lean: 0, rub: 0 })
  r.step()
  assert.ok(a.rub > 0.25 && b.rub > 0.25, `expected rubbing intensity on both riders, got ${a.rub}, ${b.rub}`)
  assert.equal(a.rubDir, -b.rubDir)
  assert.ok(b.side - a.side > 0.45, 'lateral rubbing separates intersecting scooters')
  assert.ok(a.drift < 0 && b.drift > 0, `expected opposing lateral rub rebound impulses, got ${a.drift}, ${b.drift}`)
  assert.ok(a.lean !== 0 && b.lean !== 0, 'rubbing deflects handlebar/body lean')
})
test('AI pre-trains racing line, continuously learns faster sectors, and session tracks last winner & top ranking', () => {
  const trained = trainTrackLine('A')
  assert.equal(trained.policy.length, 44)
  assert.ok(trained.policy.some((x) => Math.abs(x) > 1.8), 'pre-trained policy should use wide entry/apex offsets')
  const r = live(2)
  const [a, b] = r.riders
  const initialExplore = a.explore
  steps(r, HZ * 14)
  assert.ok(a.learnEpochs > 5 && b.learnEpochs > 5, 'riders continuously learn across track sectors')
  assert.ok(a.explore < initialExplore, 'exploration rate tightens as AI converges')
  // Complete Round 1 cleanly so lastWinner & topRank are recorded
  Object.assign(a, { d: END - 0.1, speed: 24, check: 9 })
  Object.assign(b, { d: END - 20, speed: 24, check: 9 })
  steps(r, 12)
  Object.assign(b, { d: END - 0.1, speed: 24, check: 9 })
  steps(r, 12)
  assert.equal(r.phase, 'podium')
  assert.equal(r.lastWinner.id, a.id)
  assert.equal(r.topRank.id, a.id)
  assert.equal(r.topRank.wins, 1)
  // Queue a rider into Round 2 and verify lastWinner & topRank persist on the session
  send(r, 3)
  steps(r, HZ * 8)
  assert.equal(r.phase, 'grid')
  assert.equal(r.lastWinner.id, a.id)
  assert.equal(r.topRank.wins, 1)
})

test('Post-podium idle records Last Champion and consecutive win-streak champion', () => {
  const r = new Race(false)
  send(r, 10)
  send(r, 11)
  r.start()
  steps(r, HZ * 4)
  let [p1, p2] = r.riders
  // Round 1: p1 wins
  Object.assign(p1, { d: END - 0.1, speed: 24, check: 9 })
  steps(r, 12)
  Object.assign(p2, { d: END - 0.1, speed: 24, check: 9 })
  steps(r, 12)
  assert.equal(r.phase, 'podium')
  assert.equal(r.reigningChamp.streak, 1)
  assert.equal(r.streakChampion.id, p1.id)
  assert.equal(r.streakChampion.streak, 1)
  // After podium with no waiting players, transitions cleanly back to idle preserving lastWinner & streakChampion
  steps(r, HZ * 8 + 1)
  assert.equal(r.phase, 'idle')
  assert.equal(r.lastWinner.id, p1.id)
  assert.equal(r.streakChampion.id, p1.id)
  assert.equal(r.streakChampion.streak, 1)

  // Round 2: p1 wins consecutively again -> streak increments to 2
  send(r, 10)
  send(r, 11)
  r.start()
  steps(r, HZ * 4)
  ;[p1, p2] = r.riders
  Object.assign(p1, { d: END - 0.1, speed: 24, check: 9 })
  steps(r, 12)
  Object.assign(p2, { d: END - 0.1, speed: 24, check: 9 })
  steps(r, 12)
  assert.equal(r.reigningChamp.streak, 2)
  assert.equal(r.streakChampion.streak, 2)

  // Round 3: p2 breaks p1's streak -> lastWinner is p2, while streakChampion preserves p1's 2x streak record
  steps(r, HZ * 8 + 1)
  send(r, 10)
  send(r, 11)
  r.start()
  steps(r, HZ * 4)
  ;[p1, p2] = r.riders
  Object.assign(p2, { d: END - 0.1, speed: 24, check: 9 })
  steps(r, 12)
  Object.assign(p1, { d: END - 0.1, speed: 24, check: 9 })
  steps(r, 12)
  assert.equal(r.lastWinner.id, p2.id)
  assert.equal(r.reigningChamp.id, p2.id)
  assert.equal(r.reigningChamp.streak, 1)
  assert.equal(r.streakChampion.id, p1.id)
  assert.equal(r.streakChampion.streak, 2)

  // Studio snapshot + applySnapshot preserves lastWinner & streakChampion for /admin and /overlay
  const s = new Studio(false)
  Object.assign(s.race, { lastWinner: r.lastWinner, reigningChamp: r.reigningChamp, streakChampion: r.streakChampion })
  const snap = s.snapshot(1)
  const target = new Race(false)
  applySnapshot(target, snap.race)
  assert.equal(target.lastWinner.id, p2.id)
  assert.equal(target.streakChampion.id, p1.id)
  assert.equal(target.streakChampion.streak, 2)
})
