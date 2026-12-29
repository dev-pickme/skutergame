import test from 'node:test'
import assert from 'node:assert/strict'
import { MotionBuffer } from '../src/motion.js'
import { Race, HZ, gifts } from '../src/race.js'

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
  let previous = { cap: 100, seconds: 0, torque: 0 }
  for (const gift of Object.values(gifts)) {
    for (const key of ['cap', 'seconds', 'torque']) assert.ok(gift[key] > previous[key])
    previous = gift
  }
})

test('Registration precedes 10-second lap voting stage on Sirkuit Pelabuhan', () => {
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
    assert.equal(race.voteStage, 'lap')
    race.step()
  }
  assert.equal(race.phase, 'lights')
})
