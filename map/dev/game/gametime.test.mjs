// 12-21 晝夜系統：時間換算、相位邊界、跨日、不同時區同相位、伺服器校正與退回本機時間、正午＝原本光線
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  ANCHOR, CYCLE, SEGMENTS, PHASES, gameTimeAt, phaseOfHour, minuteOfHour, clockText,
  createClock, serverTimeSocket, lookAt, NOON_DIR, sunPath, DAWN, DUSK,
} from './gametime.mjs'

const MIN = 60e3
const at = (min) => gameTimeAt(ANCHOR + min * MIN)

test('錨點：台灣時間 2026-01-01 00:00＝遊戲第 0 天的午夜', () => {
  assert.equal(new Date(ANCHOR).toISOString(), '2025-12-31T16:00:00.000Z')
  const g = at(0)
  assert.equal(g.hour, 0)
  assert.equal(g.phase, 'night')
  assert.equal(g.night, true)
  assert.equal(g.day, 0)
  assert.equal(clockText(g.hour), '00:00')
  // 台灣時間奇數整點＝正午
  assert.equal(clockText(gameTimeAt(Date.UTC(2026, 5, 3, 5)).hour), '12:00') // 台灣 13:00
  assert.equal(clockText(gameTimeAt(Date.UTC(2026, 5, 3, 6)).hour), '00:00') // 台灣 14:00
})

test('一天＝現實 2 小時：夜晚 30、黎明 7、白天 76、黃昏 7 分鐘（白天連晨昏 90 分鐘）', () => {
  assert.equal(CYCLE, 120 * MIN)
  const len = { night: 0, dawn: 0, day: 0, dusk: 0 }
  for (let s = 0; s < 120 * 60; s++) len[at(s / 60).phase] += 1 / 60
  for (const k in len) len[k] = Math.round(len[k] * 1000) / 1000
  assert.deepEqual(len, { night: 30, dawn: 7, day: 76, dusk: 7 })
  assert.equal(len.day + len.dawn + len.dusk, 90)
  assert.deepEqual(Object.values(PHASES), ['白天', '黃昏', '夜晚', '黎明'])
})

test('相位邊界：剛好在邊界上屬於下一段，前 1 毫秒屬於上一段', () => {
  const cases = [
    [15, 'night', 'dawn', 4.5],
    [22, 'dawn', 'day', 7],
    [98, 'day', 'dusk', 17],
    [105, 'dusk', 'night', 19.5],
  ]
  for (const [m, before, after, hour] of cases) {
    assert.equal(gameTimeAt(ANCHOR + m * MIN - 1).phase, before, `${m} 分前`)
    const g = at(m)
    assert.equal(g.phase, after, `${m} 分`)
    assert.ok(Math.abs(g.hour - hour) < 1e-9, `${m} 分＝${hour} 時`)
  }
  // 正午在白天正中間（第 60 分鐘）
  assert.ok(Math.abs(at(60).hour - 12) < 1e-9)
  // 遊戲時刻連續、單調（不會倒退或跳格）
  let prev = -1
  for (let s = 0; s < 7200; s += 7) {
    const h = at(s / 60).hour
    assert.ok(h > prev, String(s))
    prev = h
  }
})

test('跨日：週期最後一刻是 23:59 夜晚，下一刻回到 00:00 而且天數加一；錨點以前也算得出來', () => {
  const end = gameTimeAt(ANCHOR + CYCLE - 1)
  assert.equal(end.phase, 'night')
  assert.equal(clockText(end.hour), '23:59')
  assert.equal(end.day, 0)
  const next = gameTimeAt(ANCHOR + CYCLE)
  assert.equal(next.hour, 0)
  assert.equal(next.day, 1)
  // 錨點之前（負的經過時間）照樣循環，不會出現負時刻
  const before = gameTimeAt(ANCHOR - 30 * MIN)
  assert.equal(before.day, -1)
  assert.ok(before.hour >= 0 && before.hour < 24)
  assert.ok(Math.abs(before.hour - at(90).hour) < 1e-9, '錨點前 30 分＝前一天的第 90 分鐘')
  assert.equal(before.phase, at(90).phase)
  // 遠在未來也一樣（12 個月後）
  for (let i = 0; i < 50; i++) {
    const ms = ANCHOR + 4380 * CYCLE + i * 997 * 1000
    assert.equal(gameTimeAt(ms).phase, gameTimeAt(ms - 4380 * CYCLE).phase)
  }
})

test('固定時刻（?gt=）：時刻→相位、時刻→週期內分鐘，跟 gameTimeAt 互為反函數', () => {
  for (let s = 0; s < 120 * 60; s += 13) {
    const g = at(s / 60)
    assert.equal(phaseOfHour(g.hour), g.phase, String(s))
    assert.ok(Math.abs(minuteOfHour(g.hour) - s / 60) < 1e-6, String(s))
  }
  assert.equal(phaseOfHour(24), 'night')
  assert.equal(phaseOfHour(-6), 'dusk') // -6 ≡ 18 時
})

test('不同時區的電腦同一刻算出同一個相位（只用 UTC 毫秒，不看本機時區）', () => {
  const url = new URL('./gametime.mjs', import.meta.url).href
  const ms = [ANCHOR + 37 * 60e3, Date.UTC(2026, 11, 21, 2, 25), Date.UTC(2027, 2, 9, 23, 59, 30)]
  const code = `import(${JSON.stringify(url)}).then(G=>console.log(JSON.stringify(${JSON.stringify(ms)}.map(t=>{const g=G.gameTimeAt(t);return [g.phase,g.hour.toFixed(6),g.day]}))))`
  const runs = ['Asia/Taipei', 'America/Los_Angeles', 'Europe/London', 'Pacific/Kiritimati', 'UTC'].map((TZ) =>
    execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, TZ } }).toString().trim(),
  )
  for (const r of runs) assert.equal(r, runs[0])
  // 子行程真的換了時區（對照組：本地時間的小時數不同）
  const hours = ['Asia/Taipei', 'America/Los_Angeles'].map((TZ) =>
    execFileSync(process.execPath, ['-e', `console.log(new Date(${ms[1]}).getHours())`], { env: { ...process.env, TZ } }).toString().trim(),
  )
  assert.notEqual(hours[0], hours[1])
})

test('伺服器校正：用中繼的伺服器時間把本機時鐘差補回來；取不到時退回本機時間', () => {
  let local = 1_000_000
  const c = createClock({ now: () => local })
  // 取不到校正值：就是本機時間
  assert.equal(c.source, 'local')
  assert.equal(c.offset, 0)
  assert.equal(c.now(), local)
  // 本機時鐘慢了 7 分鐘：伺服器時間 = 本機 + 420000
  assert.equal(c.relay(local + 420000, local), true)
  assert.equal(c.source, 'relay')
  assert.equal(c.offset, 420000)
  local += 5000
  assert.equal(c.now(), local + 420000)
  // 本機慢 7 分鐘的電腦和準的電腦，校正後算出同一個相位
  const real = ANCHOR + 101 * MIN // 黃昏；慢 7 分鐘的電腦會以為還是白天
  const slow = createClock({ now: () => real - 420000 })
  slow.relay(real, real - 420000)
  assert.equal(gameTimeAt(slow.now()).phase, gameTimeAt(real).phase)
  assert.notEqual(gameTimeAt(real - 420000).phase, gameTimeAt(real).phase, '對照：沒校正會差一個時段')
  // 壞資料不採用
  assert.equal(c.relay(NaN, local), false)
  assert.equal(c.relay(undefined, local), false)
  assert.equal(c.offset, 420000)
})

test('伺服器校正：Date 標頭（只到秒）比中繼粗，只在還沒有中繼時間時採用；壞標頭退回原值', () => {
  const c = createClock({ now: () => 0 })
  assert.equal(c.header('garbage', 0), false)
  assert.equal(c.header(null, 0), false)
  assert.equal(c.source, 'local')
  const at = Date.UTC(2026, 11, 21, 2, 0, 0)
  assert.equal(c.header('Mon, 21 Dec 2026 02:00:10 GMT', at), true)
  assert.equal(c.source, 'http')
  assert.equal(c.offset, 10500) // 整秒取中間值
  // 有中繼之後，較粗的 Date 標頭不會蓋掉
  assert.equal(c.relay(at + 10234, at), true)
  assert.equal(c.header('Mon, 21 Dec 2026 02:00:15 GMT', at), false)
  assert.equal(c.offset, 10234)
  assert.equal(c.source, 'relay')
})

test('WebSocket 包裝：只從 welcome 讀伺服器時間，其他訊息、壞 JSON 都不影響；原本的 onmessage 照常收到', () => {
  class FakeWS {
    constructor(url) {
      this.url = url
      this.l = []
    }
    addEventListener(type, f) {
      if (type === 'message') this.l.push(f)
    }
    emit(data) {
      for (const f of this.l) f({ data })
      this.onmessage?.({ data })
    }
  }
  const got = []
  const W = serverTimeSocket(FakeWS, (t, at) => got.push([t, at]), () => 555)
  const w = new W('wss://x')
  assert.ok(w instanceof FakeWS)
  assert.equal(w.url, 'wss://x')
  const seen = []
  w.onmessage = (e) => seen.push(e.data)
  w.emit('pong')
  w.emit('{"t":"m","e":"p","d":{"now":1}}')
  w.emit('{"t":"welcome", broken')
  w.emit(JSON.stringify({ t: 'welcome', peer: 'a', members: [], now: 1766282400123 }))
  assert.deepEqual(got, [[1766282400123, 555]])
  assert.equal(seen.length, 4, '原本的處理照常收到每一則')
  // 沒有 WebSocket（舊瀏覽器、測試環境）就原樣回傳
  assert.equal(serverTimeSocket(undefined, () => {}), undefined)
})

test('光線：正午是原本的光線（倍率全為 1、方向＝原本固定的太陽方向）；夜晚有下限、看得清楚', () => {
  const L = lookAt(12)
  assert.equal(L.sun, 1)
  assert.deepEqual(L.sunColor, [1, 1, 1])
  assert.equal(L.hemi, 1)
  assert.deepEqual(L.hemiColor, [1, 1, 1])
  assert.equal(L.exposure, 1)
  assert.equal(L.fogMix, 0)
  assert.equal(L.lamps, 0)
  assert.equal(L.useMoon, false)
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(L.dir[i] - NOON_DIR[i]) < 1e-12)
  // 白天中段（9～15 時）都不動顏色、曝光
  for (let h = 9; h <= 15; h += 0.25) {
    const D = lookAt(h)
    assert.equal(D.exposure, 1, String(h))
    assert.equal(D.fogMix, 0, String(h))
  }
  // 夜晚：月光、天光、曝光都有下限
  for (let h = 19.5; h < 28.5; h += 0.25) {
    const N = lookAt(h)
    assert.equal(N.useMoon, true, String(h))
    assert.ok(N.sun >= 0.35 && N.hemi >= 0.45 && N.exposure >= 0.55, String(h))
    assert.equal(N.lamps, 1)
    assert.ok(N.dir[1] >= Math.sin((22 * Math.PI) / 180) - 1e-9, '月亮不會低到拉出整片長影')
  }
  // 太陽：06 時、18 時在地平線，主光最低抬到 12°
  assert.ok(Math.abs(sunPath(6)[1]) < 1e-9 && Math.abs(sunPath(18)[1]) < 1e-9)
  for (let h = 0; h < 24; h += 0.1) assert.ok(lookAt(h).dir[1] >= Math.sin((12 * Math.PI) / 180) - 1e-9, String(h))
})

test('光線連續：一輪之中每 2 秒取樣，主光強度、曝光不會突然跳（看起來是慢慢變）', () => {
  let prev = null
  for (let s = 0; s <= 7200; s += 2) {
    const L = lookAt(at(s / 60).hour)
    const cur = [L.sun, L.exposure, L.hemi, L.fogMix, L.lamps]
    // 燈火在黎明約一分鐘內熄完，其他每 2 秒變化不超過 3%
    if (prev) for (let i = 0; i < cur.length; i++) assert.ok(Math.abs(cur[i] - prev[i]) < (i === 4 ? 0.05 : 0.03), `${s} 秒 第 ${i} 項 ${prev[i]}→${cur[i]}`)
    prev = cur
  }
  assert.equal(SEGMENTS.length, 5)
})

test('黎明和黃昏一眼分得出來：黎明冷、淡、有晨霧、影子短而淡；黃昏暖橘金、飽和、影子長、對比強', () => {
  const sat = (c) => (Math.max(...c) - Math.min(...c)) / Math.max(...c)
  const deg = (y) => (Math.asin(y) * 180) / Math.PI
  // 截圖用的時刻（黎明 06:12、黃昏 18:00），以及晨昏最濃前後一小時都成立
  for (const [d, k] of [[6.2, 18.0], [5.9, 18.1], [6.5, 17.6], [6.8, 17.3]]) {
    const A = lookAt(d), B = lookAt(k)
    assert.equal(A.dawn, true)
    assert.equal(B.dawn, false)
    // 影子：黎明主光仰角 ≥ 38°（短），黃昏 ≤ 15°（長）
    if (!A.useMoon) assert.ok(deg(A.dir[1]) >= 38 - 1e-9, `${d} 黎明仰角 ${deg(A.dir[1])}`)
    if (!B.useMoon) assert.ok(deg(B.dir[1]) <= 15, `${k} 黃昏仰角 ${deg(B.dir[1])}`)
    // 影子淡／對比強：主光÷天光
    assert.ok(A.sun / A.hemi < B.sun / B.hemi, `${d}/${k} 對比`)
    // 晨霧：黎明霧更濃、黃昏霧更少
    assert.ok(A.fogDensity > B.fogDensity, `${d}/${k} 霧`)
  }
  const A = lookAt(6.2), B = lookAt(18.0)
  assert.ok(A.fogDensity > 1.8 && B.fogDensity <= 1, '晨霧')
  // 顏色：黎明的霧、雲、天光偏冷（藍 ≥ 紅），黃昏偏暖（紅 ≫ 藍）；黃昏的飽和度明顯比黎明高
  assert.ok(A.fogColor[2] >= A.fogColor[0] && B.fogColor[0] > 2 * B.fogColor[2])
  assert.ok(A.cloudTint[2] >= A.cloudTint[0] && B.cloudTint[0] > 1.5 * B.cloudTint[2])
  assert.ok(A.hemiColor[2] > A.hemiColor[0] && B.hemiColor[0] > B.hemiColor[2])
  assert.ok(DAWN.skyGlow[2] > DAWN.skyGlow[0] && DUSK.skyGlow[0] > 5 * DUSK.skyGlow[2])
  for (const key of ['fog', 'cloud', 'sunColor', 'skyGlow']) assert.ok(sat(DUSK[key]) > 2 * sat(DAWN[key]), key + ' 飽和度')
  // 燈火：黃昏開始亮、黎明已熄
  assert.ok(B.lamps > 0.2 && A.lamps < 0.05)
})
