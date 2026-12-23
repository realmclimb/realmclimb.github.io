import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createAudio } from '../../game/audio.mjs'

// 假時鐘固定每 100ms 輪詢；區分實際起音、想播曲目和顯示曲名。
async function setup(t, { file, fault, zone = '艾柏城', night = false }) {
  const state = { fault, zone, night, on: true, now: 0 }
  const hits = [], sources = []
  let tick
  const stub = (key, value) => {
    const before = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => before ? Object.defineProperty(globalThis, key, before) : Reflect.deleteProperty(globalThis, key))
  }
  stub('performance', { now: () => state.now })
  stub('setInterval', fn => { tick = fn })
  stub('fetch', async url => {
    if (url.endsWith('audio-index.json')) return { json: async () => ({ sprites: {}, music: { tracks: {}, noCombatIn: ['town'] } }) }
    const target = url.includes(file)
    if (target) hits.push(state.now)
    if (target && state.fault === '404') return { ok: false, status: 404 }
    if (target && state.fault === 'offline') throw new Error('offline')
    const bad = target && state.fault === 'bad'
    return { ok: true, arrayBuffer: async () => ({ slice: () => ({ url, bad }) }) }
  })
  const node = () => ({
    connect: next => next, disconnect() {},
    gain: { value: 0, cancelScheduledValues() {}, setValueAtTime(x) { this.value = x }, linearRampToValueAtTime(x) { this.value = x } },
  })
  const ctx = {
    get currentTime() { return state.now / 1000 },
    createGain: node, createWaveShaper: node,
    async decodeAudioData(data) {
      if (data.bad) throw new Error('invalid mp3')
      return { duration: 100, url: data.url }
    },
    createBufferSource: () => ({
      ...node(), start() { sources.push(this) }, stop() { this.stopped = true },
    }),
  }
  const audio = createAudio({
    ctx: () => ctx, musicOn: () => state.on, sfxOn: () => false, combat: () => false,
    zone: () => state.zone, night: () => state.night,
  })
  const flush = () => new Promise(resolve => setImmediate(resolve))
  const advance = async ms => {
    for (let i = 0; i < ms; i += 100) {
      state.now += 100
      tick()
      await flush()
    }
  }
  await audio.init()
  audio.startMusic()
  await flush()
  return { audio, state, hits, sources, advance }
}

test('404 用 2、5、15、30 秒退避，區域曲不可無聲', async t => {
  const { audio, hits, advance } = await setup(t, { zone: '葛雷高地・惠斯崖', file: 'highland_cliffs', fault: '404' })
  await advance(53000)
  assert.deepEqual(hits, [0, 2000, 7000, 22000, 52000])
  assert.equal(audio.music.cur, 'meadow')
  assert.equal(audio.music.want, 'highland')
  assert.equal(audio.nowPlaying(), 'Sunlit Breeze')
})

test('解碼壞檔清掉壓縮快取，只在退避後重抓', async t => {
  const { audio, hits, advance, state, sources } = await setup(t, { zone: '瑞德灣・霍姆洲', file: 'act3_reed', fault: 'bad' })
  await advance(1900)
  assert.deepEqual(hits, [0])
  state.fault = null
  await advance(200)
  assert.deepEqual(hits, [0, 2000])
  assert.equal(audio.music.cur, 'reed')
  assert.match(sources.at(-1).buffer.url, /act3_reed/)
  assert.equal(audio.nowPlaying(), 'Where the Reeds Remember')
})

test('離線關開音樂，先用梅朵原，恢復後自動接回迷斯林', async t => {
  const { audio, hits, state, advance } = await setup(t, { file: 'mislin', fault: 'offline' })
  state.on = false
  await advance(800)
  state.zone = '迷斯林'
  state.on = true
  await advance(500)
  assert.equal(audio.music.cur, 'meadow')
  assert.equal(audio.nowPlaying(), 'Sunlit Breeze')
  state.fault = null
  await advance(900)
  assert.equal(audio.music.cur, 'mislin')
  assert.equal(audio.nowPlaying(), 'Footfalls in the Fir Mist')
  assert.deepEqual(hits, [0, 2000])
})

test('入夜抓不到夜曲，白天曲不斷，成功才換曲名', async t => {
  const { audio, hits, state, sources, advance } = await setup(t, { file: 'town_night', fault: '404' })
  state.night = true
  await advance(1900)
  assert.equal(sources.length, 1)
  assert.ok(!sources[0].stopped)
  assert.equal(audio.nowPlaying(), 'Lanterns and Market Voices')
  assert.deepEqual(hits, [0])
  state.fault = null
  await advance(200)
  assert.equal(audio.nowPlaying(), 'Harbor Lamps After Dark')
  assert.match(sources.at(-1).buffer.url, /town_night/)
  assert.ok(sources[0].stopped)
})

test('結尾播完夜曲失敗，先用同城快取，標題不留結尾曲', async t => {
  const { audio, state, sources, advance } = await setup(t, { file: 'town_night', fault: '404' })
  audio.story('ending')
  await advance(100)
  assert.equal(audio.music.cur, 'ending')
  state.night = true
  sources.at(-1).onended()
  await advance(600)
  assert.equal(audio.music.cur, 'town')
  assert.equal(audio.music.want, 'town_night')
  assert.equal(audio.nowPlaying(), 'Lanterns and Market Voices')
  state.fault = null
  await advance(1400)
  assert.equal(audio.music.cur, 'town_night')
})

test('快取也沒有時不可顯示失敗的曲名，重試成功才接手', async t => {
  const { state, audio, sources, advance } = await setup(t, { zone: '梅朵原', file: '_full.mp3', fault: 'offline' })
  await advance(1900)
  assert.equal(audio.nowPlaying(), '')
  assert.equal(sources.length, 0)
  state.fault = null
  await advance(200)
  assert.equal(audio.music.cur, 'meadow')
  assert.equal(audio.nowPlaying(), 'Sunlit Breeze')
})

test('墊播中離開原區，重試到期不能搶回舊曲', async t => {
  const { state, audio, advance, hits } = await setup(t, { zone: '迷斯林', file: 'mislin', fault: '404' })
  await advance(500)
  assert.equal(audio.music.cur, 'meadow')
  state.zone = '葛雷高地・惠斯崖'
  state.fault = null
  await advance(2200)
  assert.equal(audio.music.cur, 'highland')
  assert.equal(audio.nowPlaying(), 'Above the Roaring Cliffs')
  assert.deepEqual(hits, [0])
})
