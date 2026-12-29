// TikFinity Desktop Event API. Only forward fields used by the race.
export function tikEvent(packet) {
  const { event, data: d } = packet ?? {}
  if (!['chat', 'gift'].includes(event) || !d || typeof d !== 'object') return
  const user = d.user ?? d
  const id = user.userId ?? user.id ?? d.userId ?? user.uniqueId ?? d.uniqueId
  if (id == null || !String(id).trim()) return
  const userId = String(id).slice(0, 96)
  const username = String(user.uniqueId || d.uniqueId || userId).slice(0, 32)
  const msg = d.msgId || d.common?.msgId || d.eventId || crypto.randomUUID()
  const result = { userId, username, name: String(user.nickname || d.nickname || username).slice(0, 24),
    eventId: 'tf:' + event + ':' + userId + ':' + String(msg).slice(0, 100) }
  if (event === 'chat') {
    const comment = String(d.comment ?? '').trim()
    if (!/^(?:!akubang|(?:vote\s+)?[AaBb]|(?:lap\s+)?(?:3|5|10))$/.test(comment)) return
    return { ...result, type: 'comment', comment }
  }
  const gift = d.giftName || d.giftDetails?.giftName || d.gift?.name
  if (typeof gift !== 'string' || !gift.trim()) return
  const count = Number(d.repeatCount ?? 1)
  if (!Number.isSafeInteger(count) || count < 1 || count > 100000) return
  // A streak reports a cumulative count. Without a group ID, accept only the final total.
  const group = d.groupId ?? d.group_id
  const streak = Number(d.giftType ?? d.giftDetails?.giftType ?? d.gift?.gift_type) === 1
  if (streak && group && String(group) !== '0') {
    result.streakId = 'tf:' + String(group).slice(0, 96)
    result.eventId += ':' + result.streakId + ':' + count
  } else if (streak && [false, 0, '0', 'false'].includes(d.repeatEnd)) return
  return { ...result, type: 'gift', gift: gift.trim().slice(0, 64), count }
}

export function desktopBridge(receive, Socket = WebSocket) {
  let socket, retry, enabled = false, state = 'off'
  function connect() {
    if (!enabled) return
    state = 'connecting'
    const ws = socket = new Socket('ws://localhost:21213/')
    ws.onopen = () => { if (socket === ws) state = 'connected' }
    ws.onmessage = ({ data }) => {
      if (socket !== ws || typeof data !== 'string' || data.length > 524288) return
      let packet
      try { packet = JSON.parse(data) } catch { return }
      const event = tikEvent(packet)
      if (event) receive(event)
    }
    const reconnect = () => {
      if (socket !== ws) return
      socket = null
      state = 'waiting'
      retry = setTimeout(connect, 4000)
      retry.unref()
    }
    ws.onerror = reconnect
    ws.onclose = reconnect
  }
  return {
    get state() { return state },
    enable(on) {
      if (enabled === on) return
      enabled = on
      if (enabled) return connect()
      clearTimeout(retry)
      const ws = socket
      socket = null
      state = 'off'
      ws?.close()
    },
  }
}
