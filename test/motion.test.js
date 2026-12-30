import test from 'node:test'
import assert from 'node:assert/strict'
import { MotionBuffer } from '../src/motion.js'
import { Race, HZ, gifts, giftTiers, resolveGift } from '../src/race.js'

test('Uneven delivery produces continuous render poses without changing simulation distance', () => {
  const stream = new MotionBuffer()
  const race = new Race(true)
  let previous
  for (let tick = 0; tick < 240; tick++) {
    // Vary the time between packets from 1 to 3 simulation steps.
    if ([0, 3, 4, 6].includes(tick % 8)) {
      race.time = tick / HZ
      for (const p of race.riders) p.d = race.time * 22
      stream.push(race)
    }
    const distance = race.focus.d
    const sample = stream.sample(race, 1 / HZ, 0.075)
    assert.equal(distance, race.focus.d)
    if (tick > 45) {
      const increment = sample[0].d - previous
      assert.ok(increment > 0.29 && increment < 0.43, 'distance step ' + increment)
    }
    previous = sample?.[0].d
  }
  stream.reset()
  assert.equal(stream.sample(race, 1 / HZ, 0.075), null)
})

test('MotionBuffer glides smoothly through temporary SSE stalls without freezing or snapping backward', () => {
  const stream = new MotionBuffer()
  const race = new Race(true)
  let prevD = null
  for (let tick = 0; tick < 180; tick++) {
    // Simulate a 6-tick (100ms) network stall around tick 90..95, otherwise jittery 1..2 tick delivery
    const stalled = tick >= 90 && tick <= 95
    if (!stalled && (tick % 3 === 0 || tick % 3 === 1)) {
      race.time = tick / HZ
      for (const p of race.riders) {
        p.d = race.time * 28
        p.speed = 28
        p.side = Math.sin(race.time * 1.2) * 2.1
        p.drift = Math.cos(race.time * 1.2) * 2.52
      }
      stream.push(race)
    }
    const sample = stream.sample(race, 1 / HZ, 0.068)
    if (tick > 20 && prevD != null) {
      const step = sample[0].d - prevD
      assert.ok(step > 0.12 && step < 0.72, `expected non-frozen smooth step at tick ${tick}, got ${step}`)
    }
    prevD = sample?.[0].d ?? prevD
  }
})

test('Unboosted scooter reaches 100 km/h and every gift tier increases speed and duration', () => {
  const race = new Race(true)
  const p = race.focus
  race.riders = [p]
  p.speed = 0
  for (let i = 0; i < HZ * 6; i++) {
    p.d = 70
    race.drive(p)
  }
  assert.ok(Math.abs(p.speed * 3.6 - 100) < 0.01)
  let previous = { cap: 100, seconds: 0, torque: 0, coins: 0 }
  for (const tier of giftTiers) {
    for (const key of ['cap', 'seconds', 'torque', 'coins']) assert.ok(tier[key] > previous[key])
    previous = tier
  }
  for (const gift of Object.values(gifts)) {
    assert.ok(gift.cap > 100 && gift.seconds >= 5 && gift.torque > 0)
  }
  assert.equal(resolveGift('Mawar (Rose)'), 'Rose')
  assert.equal(resolveGift('Coffee'), 'Kopi')
  assert.equal(resolveGift('Finger Heart'), 'Jari Hati')
  assert.equal(resolveGift('Doughnut'), 'Donat')
  assert.equal(resolveGift('Confetti'), 'Konfeti')
  assert.equal(resolveGift('Boxing Gloves'), 'Sarung Tinju')
  assert.equal(resolveGift('Sweet Dreams'), 'Mimpi Indah')
  assert.equal(resolveGift('Ayunan'), 'Ayunan')
})

test('Registration precedes separate 10-second arena voting and 10-second lap voting stages', () => {
  const race = new Race(false, { voting: true })
  race.input({ type: 'comment', userId: 'p', eventId: 'one', comment: '!akubang' })
  assert.equal(race.phase, 'grid')
  assert.equal(race.countdown, 60)
  for (let i = 0; i < HZ * 60; i++) {
    assert.equal(race.phase, 'grid')
    race.step()
  }
  assert.equal(race.countdown, 10)
  for (let i = 0; i < HZ * 10; i++) {
    assert.equal(race.voteStage, 'arena')
    race.step()
  }
  assert.equal(race.countdown, 10)
  for (let i = 0; i < HZ * 10; i++) {
    assert.equal(race.voteStage, 'lap')
    race.step()
  }
  assert.equal(race.phase, 'lights')
})
