// 從 map 執行。兩版使用同一對幀序列、死亡時點與傳輸延遲，隔離同步程式本身的影響。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createMobSync } from '../../../mp/mobsync.mjs'

const src = readFileSync(process.argv[2], 'utf8').replace('./mobview.mjs', new URL('../../../mp/mobview.mjs', import.meta.url).href)
const old = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'))
// 對照組只在記憶體中停用 200 ms 條件，保留心跳、交棒等其他修改。
const current = readFileSync(new URL('../../../mp/mobsync.mjs', import.meta.url), 'utf8')
assert.ok(current.includes('now - lastTick < 200'))
const control = current.replace('now - lastTick < 200', 'true')
  .replace('./mobview.mjs', new URL('../../../mp/mobview.mjs', import.meta.url).href)
const baseline = await import('data:text/javascript;base64,' + Buffer.from(control).toString('base64'))
const data = JSON.parse(gunzipSync(readFileSync(new URL('../../docs/t202/t202b.json.gz', import.meta.url))))
let now
Object.defineProperty(performance, 'now', { value: () => now })

function replay(create, pair, delay, drop, shift, tail) {
  const timers = [], rewards = [], queue = []
  globalThis.window = { setInterval(fn, ms) {
    assert.equal(ms, 500)
    timers.push(fn)
    return timers.length
  } }
  const zero = pair[0].kills[0][0]
  const events = []
  const clients = pair.map((record, i) => {
    const wolf = { sp: 'wolf', X: 423, Y: 239, head: 0, cb: { hp: 332, max: 332, st: 'roam', moves: {}, mcd: {} } }
    const world = {
      MOBS: [wolf], P: { X: 420, Y: 239 }, CB: { mode: true },
      freePack() {}, hideTel() {}, mobDie() {}, reward() { rewards.push(now - zero) },
    }
    // 固定為已完成選主的同版雙人房。只測死亡快照的傳遞及獎勵判定。
    const peer = { peer: i ? 'a' : 'b', presence: { g: 'm1', mv: 6, s: [420,239] } }
    const room = {
      peerId: i ? 'b' : 'a',
      connected: () => true,
      peers() {
        peer.presence.b72 = [Math.floor(now / 1000), i, 1, 0]
        return [peer]
      },
      presence(p) {
        if (!p.w72?.length) return
        if (p.w72[0][5] === 0 && drop) {
          drop = false
          return
        }
        queue.push([now + delay, p.w72])
      },
    }
    for (const t of record.frames) if (!tail || t >= zero - 1500) events.push([t + i * shift, i])
    return { sync: create(room, world), peer, wolf, last: null }
  })
  // 取樣點在每幀結束，死亡套在主控第一個達到擊殺時間的樣本。
  events.sort(([a, i], [b, j]) => a - b || i - j)
  let next = events[0][0] + 500
  for (const [t, i] of events) {
    while (next <= t) {
      now = next
      for (const timer of timers) timer()
      next += 500
    }
    now = t
    const c = clients[i]
    if (i) {
      while (queue.length && queue[0][0] <= t) c.peer.presence.w72 = queue.shift()[1]
    } else if (t >= zero && c.wolf.cb.hp) {
      Object.assign(c.wolf.cb, { hp: 0, st: 'dead' })
      c.wolf.net.book.set('b', 166)
      c.wolf.net.credit()
    }
    c.sync.tick(c.last === null ? 0.1 : Math.min(0.05, (t - c.last) / 1000))
    c.last = t
    assert.equal(c.sync.host, 'a')
    if (i) c.wolf.net.mine = 166
  }
  assert.equal(rewards.length, 1)
  return rewards[0]
}

// 把隊友整條時間軸平移 0～119 ms，檢查封包落在同步週期不同位置的影響。
for (const mode of ['最後 1.5 秒', '全場', '隊友時間平移']) {
  const tail = mode === '最後 1.5 秒'
  const count = mode === '隊友時間平移' ? 120 : 1
  for (const drop of [false, true]) {
    for (const net of ['normal', 'weak']) {
      const delta = [], pre = [], post = []
      for (const [key, pair] of Object.entries(data)) {
        if (!key.includes(net)) continue
        for (let k = 0; k < count; k++) {
          const args = [pair, net === 'weak' ? 150 : 1, drop, k, tail]
          const a = replay(old.createMobSync, ...args), b = replay(createMobSync, ...args)
          assert.equal(replay(baseline.createMobSync, ...args), a)
          pre.push(a)
          post.push(b)
          const diff = b - a
          if (diff && count === 1) console.log(key, diff)
          delta.push(diff)
        }
      }
      function stats(values) {
        values.sort((a, b) => a - b)
        const n = values.length
        return [(values[n / 2 - 1] + values[n / 2]) / 2, values[Math.ceil(n * .9) - 1], values[n - 1]]
      }
      console.log('中位數、P90、最長值', stats(pre), stats(post))
      console.log(mode, net, drop ? '漏首包' : '送達', delta.length,
        '較快', delta.filter(d => d < 0).length, '較慢', delta.filter(d => d > 0).length,
        '平均差', delta.reduce((a, b) => a + b, 0) / delta.length, '範圍', Math.min(...delta), Math.max(...delta))
    }
  }
}
