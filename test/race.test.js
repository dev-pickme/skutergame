import test from 'node:test'
import assert from 'node:assert/strict'
import { Race, HZ, gifts, END, GRID_SECONDS, RESULTS_SECONDS, formatTime, trainTrackLine } from '../src/race.js'
import { Studio, applySnapshot } from '../src/session.js'
import { track, LAP, bend, setArena, getArena, arenaLap, arenaIds } from '../src/track.js'
import { auditHarborLayout, buildHarborLayout } from '../src/harborLayout.js'
import { auditNewYorkLayout, buildNewYorkLayout } from '../src/newyorkLayout.js'
let seq = 0
function send(r, id = 1, type = 'comment', details = {}) {
  return r.input({ type, eventId: String(++seq), name: 'Rani', userId: id, comment: '!akubang', ...details })
}
function steps(r, n) {
  for (let i = 0; i < n; i++) r.step()
}
test('Only !akubang joins, then 60s grid before separate arena & lap voting, and late joins queue in pit', () => {
  const r = new Race(false, { voting: true })
  for (const comment of ['', 'gas', '!akubang ayo', 'A', '!AKUBANG']) send(r, 1, 'comment', { comment })
  assert.equal(r.users.size, 0)
  send(r, 1)
  assert.equal(r.phase, 'grid')
  assert.equal(r.countdown, 60)
  send(r, 2, 'comment', { comment: '5' })
  assert.equal(r.riders.length, 1)
  steps(r, 60 * HZ)
  assert.equal(r.phase, 'arenaVote')
  // Lap votes are ignored during arena voting; only A/B count
  send(r, 1, 'comment', { comment: '5' })
  assert.equal(r.voteCounts('lap')[5], 0)
  send(r, 2, 'comment', { comment: 'B' })
  assert.equal(r.voteCounts('arena').B, 0)
  send(r, 2)
  assert.equal(r.riders.length, 1)
  assert.equal(r.wait.length, 1)
  send(r, 1, 'comment', { comment: 'A' })
  assert.equal(r.voteCounts('arena').A, 1)
  steps(r, 10 * HZ)
  assert.equal(r.arena, 'A')
  assert.equal(r.phase, 'lapVote')
  // Arena votes are ignored during lap voting; only 3/5/10 count
  send(r, 1, 'comment', { comment: 'B' })
  assert.equal(r.arena, 'A')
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
    assert.deepEqual(arenaIds, ['A', 'B'])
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
  assert.equal(r.phase, 'results')
  assert.ok(r.order.every((p) => p.finish && p.d >= END && p.check === 10))
  assert.ok(r.order.slice(1).every((p, i) => p.finish >= r.order[i].finish))
  steps(r, RESULTS_SECONDS * HZ)
  assert.equal(r.phase, 'podium')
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
  for (const name of ['Rose', 'Jari Hati', 'Gamepad', 'Parfum', 'Donat', 'Mahkota', 'Ciuman', 'Kupu-kupu', 'Kacamata', 'Sarung Tinju', 'Mimpi Indah', 'Heart Me', 'Galaxy', 'Lion']) {
    const config = gifts[name]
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
test('Finish preserves unused NOS and enters results list before podium with close replay', () => {
  const r = live(2)
  for (const [i, p] of r.riders.entries()) Object.assign(p, { d: END - 0.1 - i * 0.6, speed: 14, check: 9 })
  send(r, 1, 'gift', { gift: 'Lion', count: 2 })
  steps(r, 8)
  assert.equal(r.phase, 'results')
  const winner = r.order[0]
  assert.equal(winner.id, '1')
  assert.equal(winner.remain, gifts.Lion.seconds * HZ - 1)
  assert.ok(r.replay)
  assert.equal(winner.credits.length, 1)
  send(r)
  // After RESULTS_SECONDS, advances cleanly into 3D podium, then after 8s into next grid
  steps(r, RESULTS_SECONDS * HZ)
  assert.equal(r.phase, 'podium')
  steps(r, 8 * HZ)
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
test('Race waits for all riders to finish before showing results list and then podium', () => {
  const r = live(2)
  Object.assign(r.focus, { d: END - 0.001, speed: 14, check: 9 })
  // After 15s, trailing rider is still racing — must NOT prematurely cut off to podium!
  steps(r, HZ * 15 + 1)
  assert.equal(r.phase, 'race')
  assert.ok(r.order[0].finish != null)
  assert.equal(r.order[1].finish, null)
  // Once trailing rider also finishes, enters 'results' first, then 'podium' after RESULTS_SECONDS
  Object.assign(r.order[1], { d: END - 0.05, speed: 20, check: 9 })
  steps(r, 12)
  assert.equal(r.phase, 'results')
  assert.ok(r.order[1].finish != null)
  steps(r, RESULTS_SECONDS * HZ)
  assert.equal(r.phase, 'podium')
  assert.equal(formatTime(65.017), '01:05.017')
})
test('Selecting Otomatis camera immediately chooses and highlights an active player and rotates highlights', () => {
  const studio = new Studio()
  const r = studio.race
  for (let i = 1; i <= 4; i++) r.input({ type: 'comment', eventId: 'auto-' + i, name: 'P' + i, userId: String(i), comment: '!akubang' })
  studio.command({ action: 'start' })
  steps(r, 20 * HZ)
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
  // Complete Round 1 cleanly so lastWinner & topRank are recorded during results -> podium
  Object.assign(a, { d: END - 0.1, speed: 24, check: 9 })
  Object.assign(b, { d: END - 20, speed: 24, check: 9 })
  steps(r, 12)
  Object.assign(b, { d: END - 0.1, speed: 24, check: 9 })
  steps(r, 12)
  assert.equal(r.phase, 'results')
  assert.equal(r.lastWinner.id, a.id)
  assert.equal(r.topRank.id, a.id)
  assert.equal(r.topRank.wins, 1)
  // Queue a rider into Round 2 and verify lastWinner & topRank persist through podium -> grid
  send(r, 3)
  steps(r, RESULTS_SECONDS * HZ)
  assert.equal(r.phase, 'podium')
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
  assert.equal(r.phase, 'results')
  steps(r, RESULTS_SECONDS * HZ)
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
  steps(r, (RESULTS_SECONDS + 8) * HZ + 1)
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

  // Studio snapshot + applySnapshot preserves lastWinner, fastestRecord & streakChampion for /admin and /overlay
  const s = new Studio(false)
  Object.assign(s.race, {
    lastWinner: r.lastWinner,
    reigningChamp: r.reigningChamp,
    streakChampion: r.streakChampion,
    fastestRecord: r.fastestRecord,
  })
  const snap = s.snapshot(1)
  const target = new Race(false)
  applySnapshot(target, snap.race)
  assert.equal(target.lastWinner.id, p2.id)
  assert.equal(target.streakChampion.id, p1.id)
  assert.equal(target.streakChampion.streak, 2)
  assert.ok(target.fastestRecord && Number.isFinite(target.fastestRecord.finish))
})

test('Duel lock prevents A<->B camera focus ping-pong during 2-rider duel and Studio supports Sisi Arena camera', () => {
  const studio = new Studio()
  const r = studio.race
  assert.equal(studio.command({ action: 'camera', value: 'Sisi Arena' }), true)
  assert.equal(studio.camera, 'Sisi Arena')
  assert.equal(r.duelMode, false)
  assert.equal(studio.command({ action: 'camera', value: 'Duel' }), true)
  assert.equal(r.duelMode, true)
  studio.command({ action: 'camera', value: 'Otomatis' })
  assert.equal(r.duelMode, false)

  // Start a 2-rider race and place them in a sustained head-to-head duel
  send(r, 1)
  send(r, 2)
  r.launch()
  steps(r, 3 * HZ + 2)
  assert.equal(r.phase, 'race')
  r.focusId = '1'
  r.autoLockUntil = 0
  r.autoCooldown = 0

  // Keep riders within 3m of each other for 0.5s so duel lock engages, then trade lead back and forth for 10s
  for (let i = 0; i < 30; i++) {
    Object.assign(r.riders[0], { d: 80 + i * 0.4, speed: 28 })
    Object.assign(r.riders[1], { d: 78 + i * 0.4, speed: 28 })
    r.step()
  }
  assert.equal(r.focusId, '1')
  for (let cycle = 0; cycle < 10; cycle++) {
    const aAhead = cycle % 2 === 0
    r.autoLockUntil = 0
    r.autoCooldown = 0
    Object.assign(r.riders[0], { d: 140 + cycle * 12 + (aAhead ? 1.8 : -1.8), speed: 29 })
    Object.assign(r.riders[1], { d: 140 + cycle * 12 + (aAhead ? -1.8 : 1.8), speed: 29 })
    steps(r, 30)
    assert.equal(r.focusId, '1', `focus must not swap from A to B on duel cycle ${cycle}`)
  }

  // In a 4-rider race where A and B are dueling berdua far ahead of C and D, focus also never swaps A<->B
  const r4 = live(4)
  r4.focusId = '1'
  r4.autoCamera = true
  r4.autoLockUntil = 0
  r4.autoCooldown = 0
  for (let i = 0; i < 30; i++) {
    Object.assign(r4.riders[0], { d: 220 + i * 0.4, speed: 28 })
    Object.assign(r4.riders[1], { d: 218.5 + i * 0.4, speed: 28 })
    Object.assign(r4.riders[2], { d: 120 + i * 0.3, speed: 26 })
    Object.assign(r4.riders[3], { d: 110 + i * 0.3, speed: 26 })
    r4.step()
  }
  for (let cycle = 0; cycle < 6; cycle++) {
    r4.autoLockUntil = 0
    r4.autoCooldown = 0
    Object.assign(r4.riders[0], { d: 260 + cycle * 10 + (cycle % 2 ? -1.5 : 1.5), speed: 29 })
    Object.assign(r4.riders[1], { d: 260 + cycle * 10 + (cycle % 2 ? 1.5 : -1.5), speed: 29 })
    Object.assign(r4.riders[2], { d: 140 + cycle * 8, speed: 26 })
    Object.assign(r4.riders[3], { d: 130 + cycle * 8, speed: 26 })
    steps(r4, 25)
    assert.equal(r4.focusId, '1', `isolated 2-rider duel must stay on A (cycle ${cycle})`)
  }
})

test('Corner holds camera focus on timer expiry, switches on overtake, AI avoids fallen rider, hard impact crashes, and history + photoFinish persist', () => {
  // 1. Corner focus hold (timer expiry in a bend does not move focus A->B, while an overtake does)
  const r = live(3)
  r.autoCamera = true
  r.focusId = '1'
  // Find a curved track distance on Sirkuit Pelabuhan (around d = 175m)
  let bendD = 170
  for (let d = 120; d < 420; d += 2) {
    Object.assign(r.riders[0], { d, side: 0, speed: 24, lean: 0.45 })
    if (Math.abs(r.riders[0].lean) >= 0.3) { bendD = d; break }
  }
  Object.assign(r.riders[0], { d: bendD, side: 0, speed: 22, lean: 0.42 })
  Object.assign(r.riders[1], { d: bendD - 30, side: 0, speed: 22, lean: 0 })
  Object.assign(r.riders[2], { d: bendD - 60, side: 0, speed: 22, lean: 0 })
  r.rank()
  r.prevRank = new Map(r.order.map((p, i) => [p.id, i]))
  r.autoLockUntil = 0
  r.autoCooldown = 0
  r.step()
  assert.equal(r.focusId, '1', 'timer expiry mid-corner must NOT switch focus away from rider in bend')
  // Overtake event by rider 2 passing rider 1 in the corner DOES switch focus
  r.prevRank = new Map([['1', 0], ['2', 1], ['3', 2]])
  r.duelRivalId = ''
  r.duelTime = 0
  r.autoCooldown = 0
  Object.assign(r.riders[0], { d: bendD, side: 0, speed: 20, lean: 0.4 })
  Object.assign(r.riders[1], { d: bendD + 1.4, side: 1.8, speed: 25, lean: 0.35 })
  r.step()
  assert.equal(r.focusId, '2', 'overtake event in corner switches camera focus')

  // 2. Smart crash avoidance: fast rider proactively steers around a fallen rider ahead
  const rAvoid = live(2)
  Object.assign(rAvoid.riders[0], { d: 55, side: 0, smoothGoal: 0, goal: 0, speed: 26, drift: 0 })
  Object.assign(rAvoid.riders[1], { d: 63, side: 0, smoothGoal: 0, goal: 0, speed: 12, drift: 0, fall: 0.9 })
  steps(rAvoid, 18)
  assert.ok(Math.abs(rAvoid.riders[0].goal) > 0.85, `approaching rider should pick clear avoidance lane, got goal=${rAvoid.riders[0].goal}`)

  // 3. Hard rear/side impact triggers crash (fall > 0)
  const rCrash = live(2)
  Object.assign(rCrash.riders[0], { d: 60, side: 0, speed: 28, drift: 0, fall: 0, fallCooldown: 0 })
  Object.assign(rCrash.riders[1], { d: 61.0, side: 0.25, speed: 19, drift: 0, fall: 0, fallCooldown: 0 })
  rCrash.step()
  assert.ok(rCrash.riders[0].fall > 0 || rCrash.riders[1].fall > 0, 'high-delta hard impact should trigger crash fall')

  // 4. Multi-race history & close Photo Finish capture + Studio snapshot persistence
  const s = new Studio()
  s.race.voting = false
  // Round 1: close photo finish (< 0.25s)
  send(s.race, 1)
  send(s.race, 2)
  s.race.launch()
  steps(s.race, 3 * HZ + 2)
  Object.assign(s.race.riders[0], { d: END - 0.1, speed: 26, check: 9 })
  Object.assign(s.race.riders[1], { d: END - 1.2, speed: 26, check: 9 })
  steps(s.race, 14)
  assert.equal(s.race.phase, 'results')
  assert.ok(s.race.photoFinish, 'close finish must record photoFinish data')
  assert.equal(s.race.photoFinish.winner.id, '1')
  assert.equal(s.race.photoFinish.runnerUp.id, '2')
  assert.ok(s.race.photoFinish.gapMs > 0 && s.race.photoFinish.gapMs < 250)
  assert.equal(s.race.raceHistory.length, 1)
  assert.equal(s.race.raceHistory[0].photoFinish, true)
  steps(s.race, RESULTS_SECONDS * HZ)
  assert.equal(s.race.phase, 'podium')

  // Round 2: another race adds a 2nd entry to raceHistory (newest first)
  steps(s.race, 8 * HZ + 2)
  assert.equal(s.race.phase, 'idle')
  send(s.race, 1)
  send(s.race, 2)
  s.race.launch()
  steps(s.race, 3 * HZ + 2)
  Object.assign(s.race.riders[1], { d: END - 0.1, speed: 26, check: 9 })
  Object.assign(s.race.riders[0], { d: END - 18, speed: 22, check: 9 })
  steps(s.race, 80)
  assert.equal(s.race.phase, 'results')
  assert.equal(s.race.raceHistory.length, 2)
  assert.equal(s.race.raceHistory[0].winner.id, '2')
  assert.equal(s.race.raceHistory[1].winner.id, '1')

  // Snapshot preserves raceHistory & photoFinish cleanly
  const snap = s.snapshot(1)
  const copy = new Race(false)
  applySnapshot(copy, snap.race)
  assert.equal(copy.raceHistory.length, 2)
  assert.equal(copy.raceHistory[0].winner.id, '2')

  // 5. AI online efficiency learning populates bestSectorScore & tightens policy over laps
  const rLearn = live(2)
  const a0 = rLearn.riders[0]
  steps(rLearn, HZ * 22)
  assert.ok(a0.bestSectorScore.some((v) => Number.isFinite(v)), 'AI should record learned sector efficiency scores')
  assert.ok(a0.learnEpochs >= 10, `expected continuous online learning epochs, got ${a0.learnEpochs}`)
})

test('Redesigned harbor environment has zero track/environment clipping and replaces non-finish banners', () => {
  const audit = auditHarborLayout('A')
  assert.deepEqual(audit.trackClips, [], 'no 3D structure may clip the track corridor')
  assert.deepEqual(audit.envClips, [], 'no two 3D environment objects may clip each other')
  assert.deepEqual(audit.floatingStructures, [], 'all grounded buildings, grandstands, cranes & palms must rest on solid deck')
  assert.deepEqual(audit.groundedShips, [], 'all moored ships, tugboats & buoys must sit in open water')
  assert.deepEqual(audit.skylineOffLand, [], 'all distant skyline towers must stand on coastal land embankments')
  assert.deepEqual(audit.poleArchClips, [], 'no trackside pole or flag may clip any overhead gantry arch')
  assert.deepEqual(audit.trackOffDeck, [], 'entire 550m track + outer barriers must sit cleanly on peninsula concrete')
  assert.ok(audit.counts.grandstands >= 3 && audit.counts.cranes >= 6 && audit.counts.ships >= 4 && audit.counts.containers >= 30)
  // Banner rule: ONLY finish gate (d=0) keeps SKUTERRAN; all other arches & flags show IKLAN DISINI MURAH / SPACE AVAILABLE
  const finishArch = audit.archLabels.find((a) => a.d === 0)
  assert.equal(finishArch?.label, 'SKUTERRAN')
  const otherArches = audit.archLabels.filter((a) => a.d !== 0)
  assert.equal(otherArches.length, 3)
  for (const a of otherArches) {
    assert.ok(['IKLAN DISINI MURAH', 'SPACE AVAILABLE'].includes(a.label), `unexpected arch banner: ${a.label}`)
  }
  const layout = buildHarborLayout('A')
  const flags = layout.poleStations.filter((p) => p.hasFlag)
  assert.ok(flags.length >= 10)
  for (const f of flags) {
    assert.ok(['IKLAN DISINI MURAH', 'SPACE AVAILABLE'].includes(f.flagVariant), `unexpected flag banner: ${f.flagVariant}`)
  }
})

test('Hall of Fame persists Top 10 Juara Terbesar and raceHistory across resets and snapshots', () => {
  let savedBlob = null
  const studio = new Studio({
    onSaveHallOfFame: (data) => {
      savedBlob = data ? JSON.parse(JSON.stringify(data)) : null
    },
  })
  studio.race.voting = false
  // Simulate 12 distinct winners (p1 wins 3x, p2 wins 2x, p3..p12 win 1x each) + a 0-win participant p13
  const winSchedule = ['1', '1', '1', '2', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']
  for (const [roundIdx, winId] of winSchedule.entries()) {
    const r = studio.race
    send(r, winId, 'comment', { name: 'Juara' + winId })
    send(r, '13', 'comment', { name: 'RunnerUp' })
    r.launch()
    steps(r, 3 * HZ + 2)
    const winner = r.riders.find((q) => q.id === winId)
    const other = r.riders.find((q) => q.id === '13')
    // Faster finish times for lower IDs so tie-breaking is deterministic
    Object.assign(winner, { d: END - 0.1, speed: 28 - (Number(winId) * 0.25), check: 9 })
    Object.assign(other, { d: END - 12, speed: 20, check: 9 })
    steps(r, 90)
    assert.equal(r.phase, 'results', `round ${roundIdx + 1} should finish cleanly into results`)
    steps(r, (RESULTS_SECONDS + 8) * HZ + 2)
    assert.equal(r.phase, 'idle')
  }
  // Must store ONLY the Top 10 biggest champions (never > 10, never include 0-win RunnerUp)
  assert.ok(savedBlob, 'onSaveHallOfFame must be called automatically after real races')
  assert.equal(studio.race.topChampions.length, 10)
  assert.equal(studio.race.topChampions[0].id, '1')
  assert.equal(studio.race.topChampions[0].wins, 3)
  assert.equal(studio.race.topChampions[0].bestStreak, 3)
  assert.equal(studio.race.topChampions[1].id, '2')
  assert.equal(studio.race.topChampions[1].wins, 2)
  assert.ok(studio.race.topChampions.every((c) => c.wins >= 1 && c.id !== '13'))
  assert.equal(studio.race.raceHistory.length, 15)

  // Resetting Studio preserves the saved Top 10 & history
  studio.reset(false)
  assert.equal(studio.race.topChampions.length, 10)
  assert.equal(studio.race.topChampions[0].wins, 3)
  assert.equal(studio.race.raceHistory.length, 15)

  // Restoring into a brand-new Studio (simulating server restart from disk JSON) restores all 10 champions + history
  const restarted = new Studio({ hallOfFame: savedBlob })
  assert.equal(restarted.race.topChampions.length, 10)
  assert.equal(restarted.race.topChampions[0].id, '1')
  assert.equal(restarted.race.topChampions[0].wins, 3)
  assert.equal(restarted.race.topChampions[1].id, '2')
  assert.equal(restarted.race.raceHistory.length, 15)

  // Snapshot + applySnapshot transmits topChampions cleanly to /admin & /overlay
  const snap = restarted.snapshot(1)
  const clientRace = new Race(false)
  applySnapshot(clientRace, snap.race)
  assert.equal(clientRace.topChampions.length, 10)
  assert.equal(clientRace.topChampions[0].name, 'Juara1')
  assert.equal(clientRace.topChampions[0].wins, 3)
})

test('Arena B New York City Night has longer 820m track, zero clipping, voting & realistic racing physics', () => {
  const prev = getArena()
  try {
    assert.ok(arenaLap('B') > arenaLap('A'), 'NYC Night track must be longer than Pelabuhan')
    assert.equal(arenaLap('B'), 820)
    const audit = auditNewYorkLayout('B')
    assert.deepEqual(audit.trackClips, [], 'no NYC building or prop may clip the 820m track')
    assert.deepEqual(audit.envClips, [], 'no two NYC 3D structures may clip each other')
    assert.deepEqual(audit.poleArchClips, [], 'no NYC pole/flag may clip an overhead arch')
    assert.ok(audit.counts.landmarks >= 2 && audit.counts.mediaTowers >= 10 && audit.counts.taxis >= 10 && audit.counts.skylineTowers >= 120)
    const finishArch = audit.archLabels.find((a) => a.d === 0)
    assert.equal(finishArch?.label, 'SKUTERRAN')
    for (const a of audit.archLabels.filter((x) => x.d !== 0)) {
      assert.ok(['IKLAN DISINI MURAH', 'SPACE AVAILABLE'].includes(a.label))
    }
    const nyLayout = buildNewYorkLayout('B')
    assert.ok(nyLayout.poleStations.filter((p) => p.hasFlag).length >= 16)

    // Separate Arena voting ("B") followed by Lap voting ("5") selects New York City Night (820m) with 5 laps!
    const studio = new Studio()
    send(studio.race, 'ny1', 'comment', { name: 'Brooklyn' })
    send(studio.race, 'ny2', 'comment', { name: 'Queens' })
    assert.equal(studio.command({ action: 'arena', value: 'B' }), true)
    assert.equal(studio.race.arena, 'B')
    studio.command({ action: 'start' })
    assert.equal(studio.race.phase, 'arenaVote')
    studio.race.input({ type: 'comment', eventId: 'ny-vote-a', userId: 'ny1', name: 'Brooklyn', comment: 'B' })
    assert.equal(studio.race.voteCounts('arena').B, 1)
    steps(studio.race, 10 * HZ + 1)
    assert.equal(studio.race.phase, 'lapVote')
    assert.equal(studio.race.arena, 'B')
    studio.race.input({ type: 'comment', eventId: 'ny-vote-l', userId: 'ny1', name: 'Brooklyn', comment: '5' })
    assert.equal(studio.race.voteCounts('lap')[5], 1)
    steps(studio.race, 10 * HZ + 1)
    assert.equal(studio.race.phase, 'lights')
    assert.equal(studio.race.arena, 'B')
    assert.equal(studio.race.laps, 5)
    assert.equal(studio.race.endDistance, 5 * 820)

    // Verify scooter reaches 100 km/h on NYC Broadway straight and slows cleanly in curves
    steps(studio.race, 3 * HZ + 1)
    assert.equal(studio.race.phase, 'race')
    let maxStraight = 0,
      maxCorner = 0
    for (let i = 0; i < HZ * 36; i++) {
      studio.race.step()
      const p = studio.race.riders[0]
      const kmh = p.speed * 3.6
      const c = Math.abs(bend(p.d))
      if (c < 0.002 && i > HZ * 6) maxStraight = Math.max(maxStraight, kmh)
      if (c > 0.025) maxCorner = Math.max(maxCorner, kmh)
    }
    assert.ok(maxStraight > 99.5, `expected NYC straight > 99.5 km/h, got ${maxStraight}`)
    assert.ok(maxCorner > 45 && maxCorner < 88, `expected realistic NYC corner speed, got ${maxCorner}`)
    // Demo mode can switch directly to Arena B and re-initialize showcase cleanly on 820m NYC Night
    const demoStudio = new Studio()
    demoStudio.command({ action: 'reset', value: 'demo' })
    assert.equal(demoStudio.race.demo, true)
    assert.equal(demoStudio.command({ action: 'arena', value: 'B' }), true)
    assert.equal(demoStudio.race.arena, 'B')
    assert.equal(demoStudio.race.endDistance, 2 * 820)
    assert.equal(demoStudio.race.riders.length, 8)
  } finally {
    setArena(prev)
  }
})

test('Finished rider smoothly decelerates from 100 km/h down to 25 km/h and keeps rolling while waiting', () => {
  const r = live(2)
  const [winner, trailer] = r.riders
  Object.assign(winner, { d: r.endDistance - 0.1, speed: 100 / 3.6, check: r.laps * 5 - 1 })
  Object.assign(trailer, { d: 40, speed: 20, check: 1 })
  send(r, winner.id, 'gift', { gift: 'Galaxy', count: 1 })
  r.step()
  assert.ok(winner.finish != null)
  const remainAtFinish = winner.remain
  const finishD = winner.d

  // During next ~12 seconds while trailing rider catches up:
  // winner must roll past 38m without stopping, remain unused NOS intact, and settle cleanly at ~25 km/h
  let dHalfway = finishD
  for (let i = 0; i < 12 * HZ; i++) {
    r.step()
    if (i === 4 * HZ) {
      const kmhMid = winner.speed * 3.6
      assert.ok(kmhMid <= 101 && kmhMid >= 24.5, `expected cooldown speed in [25, 100] km/h, got ${kmhMid.toFixed(1)}`)
    }
    if (i === 6 * HZ) dHalfway = winner.d
  }
  assert.equal(r.phase, 'race')
  assert.ok(winner.d - finishD > 95, `expected finished rider to roll cleanly beyond 38m, got ${winner.d - finishD}m`)
  assert.ok(winner.d > dHalfway + 20, 'finished rider must keep cruising forward while waiting')
  assert.ok(Math.abs(winner.speed * 3.6 - 25) < 1.0, `expected cooldown speed near 25 km/h, got ${(winner.speed * 3.6).toFixed(2)}`)
  assert.equal(winner.remain, remainAtFinish)
})
