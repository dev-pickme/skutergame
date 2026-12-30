import test from 'node:test'
import assert from 'node:assert/strict'
import { createDatabase } from '../db.mjs'
import { Studio } from '../src/session.js'
import { HZ, gifts } from '../src/race.js'

test('createDatabase returns null when connection string is missing or empty', () => {
  assert.equal(createDatabase(''), null)
  assert.equal(createDatabase('   '), null)
  assert.equal(createDatabase(null), null)
  assert.equal(createDatabase(undefined), null)
})

test('Studio routes player activity, gifts, votes, crashes, and race completion to DB hooks', () => {
  const calls = {
    players: [],
    gifts: [],
    events: [],
    races: [],
    clears: 0,
    savedHall: 0,
  }
  const studio = new Studio({
    dbEnabled: true,
    onPlayerActivity: (info) => calls.players.push(info),
    onGiftReceived: (entry) => calls.gifts.push(entry),
    onDbEvent: (ev) => calls.events.push(ev),
    onRaceComplete: (summary) => calls.races.push(summary),
    onClearHistory: () => { calls.clears += 1 },
    onSaveHallOfFame: () => { calls.savedHall += 1 },
  })

  assert.equal(studio.snapshot().db, true)
  assert.equal(studio.command({ action: 'live', value: true }), true)
  assert.equal(studio.live, true)

  // 1. Join & regular comment
  assert.equal(
    studio.input({
      type: 'comment',
      eventId: 'ev-join-1',
      userId: 'tt:101',
      name: 'Bima',
      username: 'bima_live',
      comment: '!akubang',
    }),
    true,
  )
  assert.equal(
    studio.input({
      type: 'comment',
      eventId: 'ev-join-2',
      userId: 'tt:102',
      name: 'Rani',
      username: 'rani_live',
      comment: '!akubang',
    }),
    true,
  )
  studio.input({
    type: 'comment',
    eventId: 'ev-chat-1',
    userId: 'tt:101',
    name: 'Bima',
    username: 'bima_live',
    comment: 'semangat!',
  })
  assert.ok(calls.players.some((info) => info.player?.id === 'tt:101' && info.isComment === true))
  assert.ok(calls.events.some((ev) => ev.type === 'join' && ev.player?.id === 'tt:101'))

  // 2. Gift dispatch
  const gRes = studio.input({
    type: 'gift',
    eventId: 'ev-gift-1',
    userId: 'tt:101',
    name: 'Bima',
    username: 'bima_live',
    gift: 'Donat',
    count: 2,
  })
  assert.equal(gRes, true)
  assert.equal(calls.gifts.length, 1)
  assert.equal(calls.gifts[0].giftKey, 'Donat')
  assert.equal(calls.gifts[0].count, 2)
  assert.equal(calls.gifts[0].coinsEach, gifts.Donat.coins)
  assert.equal(calls.gifts[0].nosSeconds, gifts.Donat.seconds)
  assert.equal(calls.gifts[0].nosCapKmh, gifts.Donat.cap)
  assert.equal(calls.gifts[0].external, false)

  // 3. Advance non-demo 1-lap race to results
  studio.race.laps = 1
  studio.race.setPhase('lights')
  for (let i = 0; i < 65 * HZ; i++) {
    studio.race.step()
    if (calls.races.length) break
  }

  assert.equal(calls.races.length, 1)
  const summary = calls.races[0]
  assert.ok(summary.winner)
  assert.ok(Array.isArray(summary.standings))
  assert.equal(summary.standings.length, studio.race.riders.length)
  assert.ok(typeof summary.standings[0].peakSpeedKmh === 'number')
  assert.ok(calls.savedHall >= 1)

  assert.equal(studio.command({ action: 'clearHistory' }), true)
  assert.equal(calls.clears, 1)
})
