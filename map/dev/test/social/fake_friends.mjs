// 好友資料層的替身。照 mp/friends.mjs 的介面與 install.sql 的限制回話，不連任何伺服器。
const X = (window.fakeF = { calls: [], subs: new Set(), slow: 0, fail: '', seq: 100 })
const ago = (min) => new Date(Date.now() - min * 60000).toISOString()
const msg = (mine, body, min, seen = true) => ({ seq: ++X.seq, mine, body, sent: ago(min), seen })
X.db = {
  f1: [msg(false, '我在橋邊打野豬，要一起嗎？', 42), msg(true, '好，我先去補藥水', 41), msg(false, '幫我買兩瓶，等等給你', 40)],
  f2: [msg(false, '夜鉤猞太快了，我打不到', 9, false), msg(false, '你有空來幫忙嗎？', 8, false)],
  f3: [], f4: [msg(true, '明天一樣九點？', 1500), msg(false, '可以，我會準時上線', 1495)], f5: [],
}
const c = (id, handle, status, peer, online, changed) => ({ id, handle, status, peer, online, changed: ago(changed) })
X.enabled = true; X.linked = true
X.contacts = [c('f1', 'a1b2c3', 'friend', 'p2', true, 50), c('f2', 'b2c3d4', 'friend', 'p4', true, 60), c('f3', 'c3d4e5', 'friend', 'n2', true, 70), c('f4', 'd4e5f6', 'friend', null, false, 80), c('f5', 'e5f6a7', 'friend', null, false, 90), c('q1', '3f2a99', 'incoming', null, null, 5)]
X.blocked = ['9c8b7a']
// 伺服器帶來的名字、等級、外觀版本。送出去還沒回覆的那邊沒有
X.cards = { a1b2c3: ['米朵', 9], b2c3d4: ['白露', 10], c3d4e5: ['石墨', 11], d4e5f6: ['阿澈', 7], e5f6a7: ['小滿', 3], '3f2a99': ['青禾', 6] }
X.looks = { a1b2c3: 'TE9PSzE=', d4e5f6: 'TE9PSzQ=' }
const card = (q) => (q.status === 'outgoing' ? {} : { name: X.cards[q.handle]?.[0] ?? null, lv: X.cards[q.handle]?.[1] ?? null, face: X.looks[q.handle]?.slice(-4) ?? null })
const unread = (id) => (X.db[id] || []).filter((m) => !m.mine && !m.seen).length
const state = () => (X.enabled ? { ok: true, enabled: true, linked: X.linked, code: X.linked ? 'K7M2QX94TB3H' : null, blocked: [...X.blocked], contacts: X.contacts.map((q) => ({ ...q, ...card(q), unread: unread(q.id) })) } : { enabled: false, linked: false, code: null, contacts: [], blocked: [] })
X.push = () => { for (const f of X.subs) f(state()) }
X.receive = (id, body) => { X.db[id].push(msg(false, body, 0, false)); X.db[id] = X.db[id].slice(-50); X.push() }
const op = (name, fn) => async (...a) => {
  X.calls.push([name, ...a.map((v) => v?.handle || v?.peer || v)].join(' '))
  if (X.slow) await new Promise((r) => setTimeout(r, X.slow))
  if (X.fail) return { ok: false, reason: X.fail }
  const r = fn(...a) || { ok: true }
  if (name !== 'history' && name !== 'looks') X.push()
  return r
}
const drop = (v) => { X.contacts = X.contacts.filter((q) => q.id !== v.id); delete X.db[v.id] }
window.RC_FRIEND = {
  state, subscribe(f) { X.subs.add(f); f(state()); return () => X.subs.delete(f) },
  add: op('add', (v) => { X.contacts.push(c('o' + ++X.seq, 'ff00' + X.seq, 'outgoing', null, null, 0)) }),
  accept: op('accept', (v) => { const q = X.contacts.find((y) => y.id === v.id); q.status = 'friend'; q.online = true; q.peer = 'n1'; X.db[q.id] = [] }),
  decline: op('decline', drop), remove: op('remove', drop), block: op('block', (v) => { drop(v); X.blocked.push(v.handle) }), unblock: op('unblock', (v) => { X.blocked = X.blocked.filter((y) => y !== v) }),
  send: op('send', (v, body) => { if ([...body].length > 120) return { ok: false, reason: 'unavailable' }; X.db[v.id].push(msg(true, body, 0, false)); X.db[v.id] = X.db[v.id].slice(-50) }),
  history: op('history', (v) => ({ ok: true, messages: structuredClone(X.db[v.id] || []) })),
  looks: op('looks', (list) => ({ ok: true, looks: Object.fromEntries(list.map((q) => [q.handle, X.looks[q.handle]]).filter((e) => e[1])) })),
  read: op('read', (v, top) => { for (const m of X.db[v.id]) if (!m.mine && m.seq <= top) m.seen = true }),
  invite: op('invite', () => ({ ok: true, msg: '已邀請 米朵' })),
}
