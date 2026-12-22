// 狀態文字：先逐一對照，再用正式 room.js＋transport-ws.js 接假的 WebSocket，照真的關閉碼跑一遍。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { wsPhase, statusText, PHASES } from './net_status.mjs'
import { createRoom } from './room.js'
import { wsTransport } from '../../js/sb/transport-ws.js'

const now = 1e6, base = { room: true, connected: false, ever: false, downAt: now - 1000, connectedAt: 0, error: null, now }
const say = s => statusText(wsPhase({ ...base, ...s }), 3)[1]

test('每種狀態都有自己的一句話', () => {
  assert.equal(say({}), '連線中')
  assert.equal(say({ ever: true }), '重新連線中')
  assert.equal(say({ connected: true }), '線上 3 人')
  assert.equal(say({ error: { code: 4003, at: now - 20000 }, downAt: 0 }), '人數已滿，先單機遊玩，有空位會自動加入')
  assert.equal(say({ error: { code: 'full', at: now } }), '人數已滿，先單機遊玩，有空位會自動加入')
  assert.equal(say({ error: { code: 4005, at: now, tries: 1 } }), '連線中')
  assert.equal(say({ error: { code: 4005, at: now - 1, tries: 2 } }), '多人暫停，單機可以玩')
  assert.equal(say({ downAt: now - 70000 }), '多人暫停，單機可以玩')
  assert.equal(say({ room: false }), '多人暫停，單機可以玩')
  assert.match(say({ error: { code: 4002, at: now } }), /請重新整理/)
  assert.equal(say({ moved: true, connected: true }), '多人已移到另一個分頁')
  assert.equal(new Set(Object.values(PHASES).map(v => v[1])).size, Object.keys(PHASES).length)
})
test('地圖載入超過一分鐘、還沒開始連線，不能說成多人暫停', () => {
  assert.equal(say({ waiting: true, room: null, downAt: now - 200000 }), '連線中')
  assert.match(readFileSync(new URL('./mp.js', import.meta.url), 'utf8'), /wsPhase\(\{ waiting: netWaiting\(\), room,/)
})
test('連上之前的舊錯誤、太久以前的滿員都不再顯示', () => {
  assert.equal(say({ ever: true, connectedAt: now - 500, error: { code: 4003, at: now - 9000 } }), '重新連線中')
  assert.equal(say({ error: { code: 4003, at: now - 50000 }, downAt: now - 90000 }), '多人暫停，單機可以玩')
})

// 真的連線程式：伺服器回關閉碼，HUD 就要說對應的話
for (const [name, close, want] of [['滿員', 4003, 'full'], ['被取代', 4002, 'replaced'], ['驗證兩次不過', 4005, 'paused'], ['網路斷線', 1006, 'connecting']])
  test('接上正式連線程式：' + name, async () => {
    let tries = 0
    class WS {
      constructor() { tries++; this.readyState = 1; setTimeout(() => this.onopen?.()) }
      send(s) { if (s === 'ping') return; if (close === 4003) this.onmessage({ data: '{"t":"err","code":"full"}' }); this.readyState = 3; setTimeout(() => this.onclose?.({ code: close })) }
      close() {}
    }
    const room = createRoom({ peerId: 'p1', getUid: async () => 'u', transport: async e => wsTransport({ ...e, url: 'x', WebSocket: WS, getToken: null, setTimeout: (f, ms) => setTimeout(f, ms / 50) }) })
    await new Promise(r => setTimeout(r, 120))
    assert.equal(wsPhase({ ...base, now: Date.now(), downAt: Date.now() - 1000, error: room.stats.wsError }), want)
    if (close === 4002) assert.equal(tries, 1)
    if (close === 4005) assert.equal(tries, 2)
    room.destroy()
  })

test('標題畫面不顯示連線與存檔狀態', () => {
  const src = readFileSync(new URL('./mp.js', import.meta.url), 'utf8')
  assert.match(src, /body:has\(#load:not\(\.out\)\) #mpHud\{display:none\}/)
  assert.doesNotMatch(src, /連線中…/)
})
