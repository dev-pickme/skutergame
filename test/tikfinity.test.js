import assert from 'node:assert/strict'
import test from 'node:test'
import { Studio } from '../src/session.js'
import { desktopBridge, tikEvent } from '../tikfinity.mjs'

test('TikFinity chat, vote, streak and reconnect do not duplicate players or credits', () => {
  const studio = new Studio()
  let socket
  class MockSocket {
    constructor(url) {
      assert.equal(url, 'ws://localhost:21213/')
      socket = this
    }
    close() { this.onclose() }
  }
  const bridge = desktopBridge(e => studio.input(e, true), MockSocket)
  bridge.enable(true)
  socket.onopen()
  assert.equal(bridge.state, 'connected')
  const send = (event, data) => socket.onmessage({data:JSON.stringify({event, data})})
  socket.onmessage({data:'not json'})
  const user = { userId: '123', uniqueId: 'test', nickname: 'Uji' }
  send('chat', {...user, comment: 'halo'})
  assert.equal(studio.race.users.size, 0)
  send('chat', { user, comment: '!akubang', msgId: '1' })
  assert.equal(studio.race.phase, 'grid')
  studio.command({ action: 'start' })
  assert.equal(studio.race.phase, 'arenaVote')
  send('chat', { ...user, comment: 'B', msgId: '1b' })
  assert.equal(studio.race.voteCounts('arena').B, 1)
  studio.race.finishVote('arena')
  assert.equal(studio.race.phase, 'lapVote')
  send('chat', { ...user, comment: '5', msgId: '2' })
  assert.equal(studio.race.voteCounts('lap')[5], 1)
  for (const repeatCount of [1,2,3,3]) send('gift', { ...user, giftName: 'Rose', groupId:'gr', giftType:1, repeatCount })
  send('gift', {user, giftType:1, repeatEnd:false, giftName:'Rose'})
  for (let i=0; i<2; i++) send('gift', {user, msgId:'42', giftDetails:{giftName:'Galaxy'}})
  assert.equal(studio.race.focus.credits.reduce((s,g)=>s+g.count,0), 4)
  socket.onclose()
  assert.equal(bridge.state, 'waiting')
  bridge.enable(false)
  assert.equal(bridge.state, 'off')
  send('chat', {userId:'other',comment:'!akubang'})
  assert.equal(studio.race.riders.length,1)
  assert.equal(tikEvent({event:'gift',data:{user,giftName:'Lion',repeatCount:-1}}),undefined)
  assert.equal(tikEvent({event:'follow',data:user}),undefined)
})
