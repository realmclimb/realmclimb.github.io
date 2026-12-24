import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { existsSync, readFileSync } from 'node:fs'
import { cues } from './cues.mjs'
import { createAudio } from './audio.mjs'
import { createInventory } from './inventory.mjs'

const root = new URL('../../../assets/audio/', import.meta.url)
const index = JSON.parse(readFileSync(new URL('audio-index.json', root)))

test('T147 每個事件有間隔，主音和疊音都有實檔與片段', () => {
  for (const [key, cue] of Object.entries(cues)) {
    assert.ok(cue.gap > 0, key)
    for (const part of [cue, ...(cue.layers || []), ...(cue.pick || [])]) {
      if (cue.pick && part === cue) continue
      const g = index.sounds[part.g]
      if (!part.file) assert.ok(g?.segs[part.n ?? 0]?.[1] > 0, key)
      const file = part.file || index.sprites[g.sp].file
      // '~/' 開頭是 map/ 底下的新音效（製作人 ElevenLabs 生成），其餘是 assets/audio 音效庫（要有出處）
      const at = file.startsWith('~/') ? new URL('../../' + file.slice(2), import.meta.url) : new URL(file, root)
      assert.ok(existsSync(at), file)
      if (!part.file) assert.ok(index.credits.some(c => c.files.includes(file)), file)
    }
  }
})

test('T147 音效開關、連發間隔、疊音排程與兩種藥水獨立', async t => {
  const starts = []
  const node = () => ({ connect(next) { return next } })
  const ctx = {
    currentTime: 7,
    createWaveShaper: node,
    createGain: () => ({ ...node(), gain: {} }),
    createBufferSource: () => ({
      ...node(), playbackRate: {},
      start(...args) { starts.push(args) },
    }),
    decodeAudioData: () => ({}),
  }
  let now = 0, enabled = true
  t.mock.method(performance, 'now', () => now)
  t.mock.method(globalThis, 'setInterval', () => 0)
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: () => index, arrayBuffer: () => null }))
  const audio = createAudio({ ctx: () => ctx, sfxOn: () => enabled })
  assert.ok(await audio.init())
  // 用獨立樣本測排程，日後把任一正式事件改為單檔也不用改測試。
  cues.testTone = { g: 'ui-confirm', gap: .35, layers: [{ g: 'ui-confirm', delay: .14 }] }
  t.after(() => { delete cues.testTone })
  audio.play('testTone')
  audio.play('testTone')
  await new Promise(setImmediate)
  assert.deepEqual(starts.map(s => s[0]), [7, 7.14])
  now = 500
  audio.play('testTone')
  audio.play('potion')
  audio.play('qpot')
  await new Promise(setImmediate)
  const n = 6 + (cues.potion.layers?.length || 0) + (cues.qpot.layers?.length || 0)
  assert.equal(starts.length, n)
  assert.notDeepEqual([cues.potion.g, cues.potion.file, cues.potion.n], [cues.qpot.g, cues.qpot.file, cues.qpot.n])
  audio.play('heroDown')
  enabled = false
  assert.equal(audio.play('forge'), false)
  await new Promise(setImmediate)
  assert.equal(starts.length, n)
})

test('T147 完成消耗、整備和拾回才響，中斷及失敗不報成功', () => {
  const events = []
  let finish
  const inv = createInventory({
    store: null, sfx: k => events.push(k),
    heal: (f, d, b, u, done) => { finish = done; return true },
  })
  assert.equal(inv.useScroll(), false)
  inv.gain(1000, [['pelt_wolf', 3], ['tusk', 3], ['tpscroll', 1], ['qpot', 1], ['potion', 1]])
  // 12-19 治療藥水的聲音是 1 秒喝藥動作的聲音（拔塞子、喝兩口），開始喝就響；被打斷由戰鬥端 drinkStop 收掉，喝完不再補一聲
  inv.use('potion', .5)
  assert.deepEqual(events, ['potion'])
  finish()
  assert.deepEqual(events, ['potion'])
  inv.use('qpot', .5)
  finish()
  inv.useScroll()
  inv.upgrade()
  inv.upgrade()
  inv.died(10, 20)
  inv.bagCheck(14, 20)
  inv.bagCheck(10, 20)
  inv.bagCheck(10, 20)
  // 試玩版開到二階後，第二次整備缺鐵礦而失敗，只響拒絕音、不響打鐵
  assert.deepEqual(events, ['potion', 'qpot', 'scroll', 'forge', 'deny', 'bagReturn'])
})

test('12-17 pick 依權重挑版本、stop 收掉播放中的聲音', async t => {
  const starts = [], stops = []
  const node = () => ({ connect(next) { return next } })
  const ctx = {
    currentTime: 3,
    createWaveShaper: node,
    createGain: () => ({ ...node(), gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} } }),
    createBufferSource: () => ({ ...node(), playbackRate: {}, start(...a) { starts.push(a) }, stop(t) { stops.push(t) } }),
    decodeAudioData: (b) => ({ duration: 0.5, b }),
  }
  const got = []
  let r = .699999, ms = 0
  t.mock.method(performance, 'now', () => ms)
  t.mock.method(globalThis, 'setInterval', () => 0)
  t.mock.method(globalThis, 'fetch', async (u) => { got.push(String(u)); return { ok: true, json: () => index, arrayBuffer: () => String(u) } })
  const audio = createAudio({ ctx: () => ctx, sfxOn: () => true })
  await audio.init()
  t.mock.method(Math, 'random', () => r)
  audio.play('dashHit')
  await new Promise(setImmediate)
  assert.ok(got.some(u => u.endsWith('/map/sfx/dash_hit_a.mp3')))
  r = .7
  ms = 200
  audio.play('dashHit')
  await new Promise(setImmediate)
  assert.ok(got.some(u => u.endsWith('/map/sfx/dash_hit_b.mp3')), '權重 7:3，抽到 0.7 應選第二版')
  assert.equal(starts.length, 2)
  audio.play('tpGo')
  await new Promise(setImmediate)
  audio.stop('tpGo')
  assert.equal(stops.length, 1)
})

test('首次傳送尚未解碼時取消，施放與出發都不補播，同一時刻重試只播新的一次', async t => {
  const starts = [], pending = []
  const node = () => ({ connect(next) { return next } })
  const ctx = {
    currentTime: 2,
    createWaveShaper: node,
    createGain: () => ({ ...node(), gain: {} }),
    createBufferSource: () => ({ ...node(), playbackRate: {}, start() { starts.push(this.buffer.file) } }),
    decodeAudioData: file => file.includes('/map/sfx/')
      ? new Promise(resolve => pending.push(() => resolve({ duration: 1, file })))
      : { duration: 1, file },
  }
  t.mock.method(performance, 'now', () => 0)
  t.mock.method(globalThis, 'setInterval', () => 0)
  t.mock.method(globalThis, 'fetch', async u => ({ ok: true, json: () => index, arrayBuffer: () => String(u) }))
  const audio = createAudio({ ctx: () => ctx, sfxOn: () => true })
  await audio.init()
  audio.play('tpCast')
  audio.play('tpGo')
  await new Promise(setImmediate)
  assert.equal(pending.length, 2)
  audio.stop('tpCast')
  audio.stop('tpGo')
  audio.play('tpCast')
  pending.forEach(done => done())
  await new Promise(setImmediate)
  assert.deepEqual(starts.map(file => file.split('/').pop()), ['tp_cast.mp3'])
})

test('入隊音從角色進場計時，靜音期也更新名單，離隊與重播不響', () => {
  const src = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
  const events = {}, played = []
  let now = 0, state
  runInNewContext(src.slice(src.indexOf('const ptSnd='), src.indexOf('function sfx(')), {
    addEventListener: (k, f) => { events[k] = f },
    performance: { now: () => now },
    window: { RC_PARTY: { state: () => state } },
    rca: key => played.push(key),
  })
  function change(id, n) {
    state = { id, members: Array(n) }
    events['rc:party']({ detail: { type: 'change' } })
  }
  now = 45000
  events['rc:player']()
  events['rc:party']({ detail: { type: 'invite' } })
  now += 19999
  change('a', 2)
  now++
  change('a', 2)
  assert.deepEqual(played, ['partyInvite'])
  change('a', 3)
  change('a', 3)
  change('a', 2)
  change('b', 2)
  change('', 0)
  assert.deepEqual(played, ['partyInvite', 'partyJoin', 'partyJoin'])
})

async function musicFixture(t, options, onFirstTrack, beforeDecode, beforeFetch) {
  let now = 0, tick
  const starts = []
  const node = () => ({ connect(next) { return next }, disconnect() { this.disconnected = true } })
  const ctx = {
    currentTime: 0,
    createWaveShaper: node,
    createGain: () => ({ ...node(), gain: {
      value: 1, points: [], cancelScheduledValues() {}, cancelAndHoldAtTime(t) { this.held = t },
      setValueAtTime(v,t) { this.points.push([t,v]); this.value = v },
      setTargetAtTime(v) { this.value = v },
      linearRampToValueAtTime(v,t) { this.points.push([t,v]); this.end = t; this.value = v },
    } }),
    createBufferSource: () => ({ ...node(), connect(g) { this.g = g; return g }, playbackRate: {}, start(t,offset) { this.at = t; this.offset = offset; starts.push(this) }, stop(t) { this.stopAt = t } }),
    async decodeAudioData(file) {
      await beforeDecode?.(file)
      const pcm = new Float32Array(file.includes('amb_') ? 20000 : 90000).fill(.5)
      return { file, sampleRate: 1000, numberOfChannels: 1, length: pcm.length, duration: pcm.length / 1000, getChannelData: () => pcm }
    },
  }
  t.mock.method(performance, 'now', () => now)
  t.mock.method(globalThis, 'setInterval', fn => { tick = fn })
  t.mock.method(globalThis, 'setTimeout', () => 0)
  t.mock.method(globalThis, 'fetch', async u => { await beforeFetch?.(String(u)); return { ok: true, json: () => index, arrayBuffer: () => String(u) } })
  const audio = createAudio({ ctx: () => ctx, musicOn: () => true, combat: () => false, ...options })
  assert.ok(await audio.init())
  audio.startMusic(onFirstTrack)
  async function at(ms) {
    now = ms
    ctx.currentTime = ms / 1000
    tick()
    await new Promise(setImmediate)
  }
  // 折返會把正在淡出的音源拉回，未必再次 start。從實際排定的增益辨認主曲。
  const active = () => {
    const live = starts.filter(s => s.buffer.file.includes('/bgm/') && !s.disconnected && s.stopAt == null && s.g.gain.value > 0)
    assert.equal(live.length,1)
    return live[0]
  }
  return { starts, at, audio, active }
}

test('第一首立刻播；跨區滿 1.3 秒才切；艾柏河（河面、橋）沿用原曲；林谷高地不再播舊曲庫；整首循環', async t => {
  let zone = '梅朵原'
  const fades = []
  const { starts, at: poll } = await musicFixture(t, { zone: () => zone }, seconds => fades.push(seconds))
  await poll(500)
  // 剛進遊戲什麼都沒在播：不等跨區緩衝，第一首直接開播並交接標題曲
  assert.deepEqual(fades, [2.4])
  async function at(ms, name) {
    zone = name
    await poll(ms)
  }
  await at(1000, '薩洛坡')
  await at(2500, '梅朵原')
  await at(3000, '薩洛坡')
  await at(4299, '薩洛坡')
  assert.equal(starts.length, 1)
  await at(4300, '薩洛坡')
  // 過橋、走在河面上：不算換區
  for (let ms = 6500; ms <= 12000; ms += 500) await at(ms, '艾柏河')
  // 迷斯林和葛雷高地有自己的曲子
  for (let ms = 12500; ms <= 17000; ms += 500) await at(ms, ms < 15000 ? '迷斯林' : '葛雷高地・惠斯崖')
  assert.equal(fades.length, 1)
  assert.deepEqual(starts.map(s => s.buffer.file.split('/').pop()), ['meadow_grassland_air_full.mp3', 'salo_open_grassland_full.mp3', 'mislin_misty_firs_full.mp3', 'highland_cliffs_full.mp3'])
  for (const s of starts) {
    assert.ok(s.loop && s.buffer.file.includes('/map/bgm/'))
    assert.equal(s.offset, 0)
    assert.equal(s.loopStart, 2.4)
    assert.equal(s.loopEnd, s.buffer.duration)
    assert.equal(s.buffer.getChannelData(0)[0], .5)
  }
  const src = readFileSync(new URL('./audio.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /return 'forest'|return 'canyon'/)
})

for (const [area, name, level] of [['艾柏城', 'town', .89], ['波默園', 'east', 1]]) {
  test('梅朵原到' + area + '：舊曲播一分鐘仍從原音量交接，新曲從零開始', async t => {
    let zone = '梅朵原'
    const { starts, at, audio } = await musicFixture(t, { zone: () => zone })
    await at(0)
    const title = audio.nowPlaying()
    zone = area
    await at(60000)
    await at(61299)
    assert.equal(starts.length, 1)
    assert.equal(audio.nowPlaying(), title)
    await at(61300)
    assert.equal(audio.music.cur, name)
    assert.ok(audio.nowPlaying() && audio.nowPlaying() !== title)
    const [old, next] = starts
    const a = old.g.gain.points.filter(([time]) => time >= 61.3)
    const b = next.g.gain.points
    assert.equal(old.g.gain.held, next.at)
    assert.equal(old.stopAt, undefined)
    assert.equal(old.g.gain.end, next.at + 2.4)
    await at(63700)
    assert.equal(old.stopAt, 63.7)
    assert.equal(a[0][0], next.at)
    assert.equal(a[0][1], .8 * .5 * .8)
    assert.equal(a[0][1], old.g.gain.points.at(-a.length-1)[1])
    assert.equal(b[0][1], 0)
    assert.ok(a.length >= 3)
    assert.equal(a.length, b.length)
    for (const [i, [time, v]] of a.entries()) {
      assert.equal(time, b[i][0])
      if (i) assert.ok(v < a[i-1][1] && b[i][1] > b[i-1][1])
      assert.ok(Math.abs((v/a[0][1])**2 + (b[i][1]/level/a[0][1])**2 - 1) < 1e-8)
    }
    assert.deepEqual(a.at(-1), [next.at + 2.4, 0])
  })
}

test('進城解碼久候時不先停原曲，曲名跟實際播放同步', async t => {
  let zone = '梅朵原', release
  const gate = new Promise(resolve => { release = resolve })
  const { starts, at, audio } = await musicFixture(t, { zone: () => zone }, null,
    file => file.includes('/town_') ? gate : undefined)
  await at(0)
  const title = audio.nowPlaying()
  zone = '艾柏城'
  await at(9000)
  await at(14000)
  assert.equal(starts[0].stopAt, undefined)
  assert.equal(audio.nowPlaying(), title)
  assert.equal(starts.length, 1)
  release()
  await at(14200)
  assert.equal(starts.length, 2)
  assert.equal(starts[0].g.gain.end, starts[1].at + 2.4)
  await at(16600)
  assert.equal(starts[0].stopAt, 16.6)
  assert.notEqual(audio.nowPlaying(), title)
})

test('開戰 0.3 秒、脫戰 2 秒、收劍立刻回區域曲；夜鉤猞追擊延續菁英曲；城內不播戰鬥曲', async t => {
  let now = 0, fighting = false, boss = false, chasing = false, sheathed = false, zone = '梅朵原'
  const { starts, at, active } = await musicFixture(t, {
    zone: () => zone, combat: () => fighting, elite: () => boss, pursued: () => chasing, calm: () => sheathed,
  })
  const heard = [], tracks = () => heard
  async function advance(ms) {
    for (let i = 0; i < ms; i += 500) {
      now += 500
      await at(now)
      const name=active().buffer.file.split('/').pop().split('_')[0]
      if (heard.at(-1)!==name) heard.push(name)
    }
  }
  await advance(1000)
  boss = true
  await advance(1000)
  assert.deepEqual(tracks(), ['meadow', 'elite'])
  boss = false
  await advance(1500)
  assert.equal(tracks().length, 2)
  await advance(1000)
  assert.deepEqual(tracks(), ['meadow', 'elite', 'meadow'])
  assert.equal(active(),starts[0])
  assert.equal(starts.length,2)
  fighting = true
  await advance(1000)
  boss = true
  await advance(1000)
  boss = fighting = false
  chasing = true
  await advance(5000)
  chasing = false
  await advance(1500)
  assert.deepEqual(tracks(), ['meadow', 'elite', 'meadow', 'battle', 'elite'])
  await advance(1000)
  assert.equal(tracks().at(-1), 'meadow')
  // 收劍：不等 2 秒
  fighting = true
  await advance(1000)
  assert.match(starts.at(-1).buffer.file, /steel_and_wildblood/)
  fighting = false
  sheathed = true
  await advance(500)
  assert.equal(tracks().at(-1), 'meadow')
  sheathed = false
  zone = '艾柏城'
  boss = fighting = true
  await advance(4000)
  assert.equal(tracks().at(-1), 'town')
})

test('萊特岬地點曲優先於薩洛坡區域曲，戰鬥曲仍優先，離開後換回區域曲', async t => {
  let here = null, fighting = false
  const { starts, at } = await musicFixture(t, { zone: () => '薩洛坡', spot: () => here, combat: () => fighting })
  const files = () => starts.map(s => s.buffer.file.split('/').pop())
  await at(6000)
  assert.deepEqual(files(), ['salo_open_grassland_full.mp3'])
  here = 'laite'
  await at(7000)
  await at(13000)
  assert.equal(files().at(-1), 'laite_majestic_full.mp3')
  fighting = true
  await at(14000)
  await at(15500)
  assert.equal(files().at(-1), 'battle_fangs_in_the_grass_full.mp3')
  fighting = false
  here = null
  await at(16000)
  await at(23500)
  assert.equal(files().at(-1), 'salo_open_grassland_full.mp3')
})

test('第一幕結尾曲播一次不循環、立即換上，播完回到區域曲；途中交戰就取消', async t => {
  let fighting = false
  const { starts, at, audio, active } = await musicFixture(t, { zone: () => '梅朵原', combat: () => fighting })
  await at(6000)
  audio.story('ending')
  await at(6500)
  assert.equal(active().buffer.file.split('/').pop(), 'ending_chapter_one_full.mp3')
  const s = starts.at(-1)
  assert.equal(s.loop, false)
  s.onended()
  await at(7000)
  await at(13500)
  assert.equal(active().buffer.file.split('/').pop(), 'meadow_grassland_air_full.mp3')
  audio.story('ending')
  await at(14000)
  assert.equal(active().buffer.file.split('/').pop(), 'ending_chapter_one_full.mp3')
  fighting = true
  await at(14500)
  await at(16000)
  assert.equal(active().buffer.file.split('/').pop(), 'battle_fangs_in_the_grass_full.mp3')
  fighting = false
  await at(16500)
  await at(24000)
  assert.equal(active().buffer.file.split('/').pop(), 'meadow_grassland_air_full.mp3')
})

test('城內殘留交戰計時不蓋過結尾曲，曲終立即回城鎮曲，關開音樂不重播', async t => {
  let on = true
  const { starts, at, audio, active } = await musicFixture(t, { zone: () => '艾柏城', combat: () => true, musicOn: () => on })
  await at(6000)
  audio.story('ending')
  await at(6500)
  assert.match(active().buffer.file, /ending_chapter_one/)
  starts.at(-1).onended()
  await at(7000)
  assert.match(active().buffer.file, /town_ember/)
  audio.story('ending')
  await at(8000)
  assert.match(active().buffer.file, /ending_chapter_one/)
  on = false
  await at(8500)
  on = true
  await at(9000)
  assert.match(active().buffer.file,/ending_chapter_one/)
  assert.equal(active().offset,.5)
  await at(16000)
  assert.equal(audio.music.cur,'ending')
  // 假音源共 90 秒，扣掉已播的 0.5 秒，98.5 秒結束。
  await at(96000)
  assert.match(active().buffer.file, /town_ember/)
  assert.equal(active().g.gain.end,98.4)
})

test('野獸受擊按實播順序輪流，解碼前取消不跳版', async t => {
  const { starts, at, audio } = await musicFixture(t, { zone: () => '艾柏城', sfxOn: () => true })
  audio.play('beastHit')
  audio.stop('beastHit')
  for (let i = 1; i <= 3; i++) {
    await at(100 * i)
    audio.play('beastHit')
    await new Promise(setImmediate)
  }
  assert.deepEqual(starts.map(s => s.buffer.file.split('/').pop()).filter(f => !f.startsWith('amb_') && !f.endsWith('_full.mp3')),
    ['beast_hit_a.mp3', 'beast_hit_b.mp3', 'beast_hit_a.mp3'])
})

test('環境音：城內市集人聲、城外原野風，跨區維持 2 秒才換，關音效就停，不連續同一段', async t => {
  let zone = '艾柏城', on = true
  const { starts, at, audio } = await musicFixture(t, { zone: () => zone, sfxOn: () => on })
  const amb = () => starts.map(s => s.buffer.file.split('/').pop()).filter(f => f.startsWith('amb_'))
  await at(500)
  assert.equal(audio.ambience, 'market')
  assert.match(amb()[0], /^amb_market_[1-4]\.mp3$/)
  zone = '梅朵原'
  await at(1000)
  assert.equal(audio.ambience, 'market')
  zone = '艾柏城'
  await at(1500)
  zone = '梅朵原'
  await at(2000)
  await at(3500)
  assert.equal(audio.ambience, 'market')
  await at(4500)
  assert.equal(audio.ambience, 'wind')
  assert.match(amb().at(-1), /^amb_wind_[134]\.mp3$/)
  assert.ok(starts.filter(s => s.buffer.file.includes('amb_market')).every(s => s.stopAt === 7))
  on = false
  await at(5000)
  assert.ok(starts.filter(s => s.buffer.file.includes('amb_')).every(s => Math.abs(s.stopAt - 5.08) < .001))
  assert.equal(audio.ambience, null)
  on = true
  await at(5500)
  assert.equal(audio.ambience, 'wind')
})

test('一般戰鬥曲兩首輪流：每場新戰鬥換另一首，脫戰換回區域曲前又開打就沿用原曲', async t => {
  let fighting = false
  const { starts, at, active } = await musicFixture(t, { zone: () => '梅朵原', combat: () => fighting })
  const last = () => active().buffer.file.split('/').pop()
  await at(6000)
  fighting = true
  await at(6500); await at(8000)
  assert.equal(last(), 'battle_fangs_in_the_grass_full.mp3')
  fighting = false
  await at(8500); await at(10500)
  assert.equal(active(),starts[0])
  await at(16000)
  assert.equal(last(), 'meadow_grassland_air_full.mp3')
  fighting = true
  await at(16500); await at(18000)
  assert.equal(last(), 'battle_steel_and_wildblood_full.mp3')
  // 脫戰 2 秒內（還沒換回原野曲）又開打：沿用同一首
  fighting = false
  await at(18500); await at(19500)
  fighting = true
  await at(20000); await at(21500)
  assert.equal(last(), 'battle_steel_and_wildblood_full.mp3')
  fighting = false
  await at(23500); await at(31000)
  fighting = true
  await at(31500); await at(33000)
  assert.equal(last(), 'battle_fangs_in_the_grass_full.mp3')
})

test('進曲前就結束的短交戰不跳過下一首，菁英與結尾不佔一般戰曲輪次', async t => {
  let fight = false, boss = false
  const { starts, at, audio } = await musicFixture(t, {
    zone: () => '薩洛坡', spot: () => 'laite', combat: () => fight, elite: () => boss,
  })
  await at(6000)
  fight = true
  await at(6500)
  fight = false
  await at(7000)
  fight = true
  await at(7500); await at(9000)
  boss = true
  await at(9500); await at(11000)
  boss = false
  await at(12000); await at(14000)
  fight = false
  await at(14500); await at(22000)
  audio.story('ending')
  await at(22500)
  fight = true
  await at(23000); await at(24500)
  assert.deepEqual(starts.map(s => s.buffer.file.split('/').pop()), [
    'laite_majestic_full.mp3', 'battle_fangs_in_the_grass_full.mp3',
    'elite_night_hook_full.mp3', 'laite_majestic_full.mp3',
    'ending_chapter_one_full.mp3', 'battle_steel_and_wildblood_full.mp3',
  ])
})

test('翻滾續拔、直接格擋、拔到一半格擋只響一次，礦鎬拿收不用劍聲', () => {
  const src = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
  const played = [], b = { rig: {}, dir: 1, p: 0, idle: 0 }
  const CB = { sword: { userData: {} } }
  const step = runInNewContext(src.slice(src.indexOf('function cancelBlade('), src.indexOf('function cbHeroReady(')) + '\nstepBlade', {
    CB, LO: null, bladeState: b, P: {}, window: {}, heroActs: { MH_DRAW: true },
    DRAW_GRIP: .44, DRAW_TIME: .46, SHEATHE_TIME: .69, STOW_DELAY: 4,
    CL: (v, l, h) => Math.max(l, Math.min(h, v)), rca: k => played.push(k),
  })
  step(.1)
  CB.dodge = true; step(.56)
  CB.dodge = false; CB.engagedT = 1; step(.5)
  CB.engagedT = 0; step(5)
  CB.guardHeld = true; step(.1); step(.1)
  CB.guardHeld = false; step(5)
  b.dir = 1; step(.1)
  CB.guardHeld = true; step(.1)
  CB.guardHeld = false; step(5)
  CB.sword.userData.pick = 1
  b.dir = 1; step(.5); step(5)
  assert.deepEqual(played, [...Array(3).fill(['swordDraw', 'swordSheathe']).flat(), 'pickHandle', 'pickHandle'])
})

test('同場關開音樂沿用原戰曲', async t => {
  let on = true
  const { starts, at } = await musicFixture(t, { zone: () => '梅朵原', combat: () => true, musicOn: () => on })
  await at(1500)
  on = false
  await at(2000)
  on = true
  await at(2500); await at(4000)
  assert.equal(starts.length, 2)
  assert.equal(starts[0].buffer.file, starts[1].buffer.file)
})

test('環境音背景一分鐘才輪詢仍保留淡化接點，凍結後不追播', async t => {
  const { starts, at } = await musicFixture(t, { zone: () => '艾柏城', sfxOn: () => true, musicOn: () => false })
  await at(500)
  assert.ok(starts.at(-1).at > 60)
  await at(60500)
  assert.ok(starts.at(-1).at > 120)
  for (let i = 1; i < starts.length; i++) {
    assert.notEqual(starts[i].buffer.file, starts[i - 1].buffer.file)
    assert.ok(Math.abs(starts[i].at - starts[i - 1].at - 17.5) < .001)
  }
  const n = starts.length
  await at(300000)
  assert.equal(starts[n].at, 300.02)
  assert.equal(starts.length - n, 5)
})

test('郵筒敲三下共用音訊時鐘，間隔 450 ms', async t => {
  const { starts, audio } = await musicFixture(t, { zone: () => '艾柏城', sfxOn: () => true })
  audio.play('mailKnock')
  await new Promise(setImmediate)
  assert.deepEqual(starts.filter(s => s.buffer.file.includes('mail_knock')).map(s => s.at), [0, .45, .9])
})

for (const back of [false, true]) test('跨區解碼延遲時保留舊環境音，' + (back ? '折返取消切換' : '新段就緒才淡出'), async t => {
  let zone = '梅朵原', release
  const pending = new Promise(resolve => { release = resolve })
  const { starts, at, audio } = await musicFixture(t, {
    zone: () => zone, sfxOn: () => true, musicOn: () => false,
  }, null, file => file.includes('amb_market') ? pending : null)
  await at(500)
  zone = '艾柏城'
  await at(1000)
  await at(3500)
  await at(10000)
  assert.equal(audio.ambience, 'wind')
  assert.ok(starts.length && starts.every(s => s.stopAt == null))
  if (back) zone = '梅朵原'
  release()
  await new Promise(setImmediate)
  assert.equal(audio.ambience, back ? 'wind' : 'market')
  assert.equal(starts.some(s => s.buffer.file.includes('amb_market')), !back)
  assert.equal(starts[0].stopAt, back ? undefined : 12.5)
})

test('提前解碼回光與撞台不出聲，也不吞首次播放', async t => {
  const decoded = []
  const { starts, audio, at } = await musicFixture(t, {
    zone: () => '薩洛坡', sfxOn: () => true, musicOn: () => false,
  }, null, file => decoded.push(file.split('/').pop()))
  await at(500)
  audio.prepare('lampReply', 'obsBreak')
  audio.prepare('lampReply', 'obsBreak')
  await new Promise(setImmediate)
  const events = ['lamp_reply.mp3', 'obs_break.mp3']
  const played = () => starts.map(s => s.buffer.file.split('/').pop()).filter(f => events.includes(f))
  assert.deepEqual(played(), [])
  assert.deepEqual(decoded.filter(f => events.includes(f)), events)
  audio.play('lampReply')
  await at(1000)
  audio.play('obsBreak')
  await new Promise(setImmediate)
  assert.deepEqual(played(), events)
  assert.deepEqual(decoded.filter(f => events.includes(f)), events)
})

test('背景預抓與換曲共用解碼，慢請求不擠掉播放中曲目，取消後不搶播', async t => {
  let zone = '梅朵原', fight = false, release
  const gate = new Promise(resolve => { release = resolve })
  const decoded = []
  const { starts, at, audio } = await musicFixture(t, {
    zone: () => zone, combat: () => fight, calm: () => true,
  }, null, file => {
    if (!file.includes('/bgm/')) return
    decoded.push(file)
    return file.includes('meadow') ? null : gate
  })
  await at(0)
  for (const [i, name] of ['艾柏城', '薩洛坡', '艾柏城'].entries()) {
    zone = name
    await at(4000 * i + 100)
    await at(4000 * i + 3100)
  }
  fight = true
  zone = '梅朵原'
  await at(12000)
  await at(12300)
  fight = false
  await at(12400)
  assert.equal(audio.musicCached, 1)
  assert.equal(new Set(decoded).size, decoded.length)
  release()
  await at(13000)
  assert.equal(audio.musicCached, 4)
  assert.equal(starts.length, 1)
  zone = '薩洛坡'
  await at(14000)
  await at(17000)
  zone = '梅朵原'
  await at(18000)
  await at(21000)
  // 淡出時已開始折返，保留原音源，過了確認時間也不從頭播。
  assert.equal(starts.length, 2)
  assert.equal(audio.music.cur, 'meadow')
  assert.equal(starts[0].stopAt, undefined)
  assert.ok(starts[0].g.gain.value > 0)
  await at(23500)
  assert.equal(starts[1].stopAt, 23.5)
  starts[1].onended()
  assert.ok(starts[1].disconnected)
  audio.stopMusic()
  await at(24200)
  starts[0].onended()
  assert.ok(starts[0].disconnected)
})

test('各區配樂逐區核對，反覆換區時解碼快取最多四首', async t => {
  let zone = '艾柏城'
  const { starts, at, audio } = await musicFixture(t, { zone: () => zone })
  await at(0)
  let now = 0
  for (const [track, areas] of [
    ['salo', ['薩洛坡', '邊界山', '法倫谷', '界門谷']],
    ['meadow', ['梅朵原', '諾德水道', '貝洛池', '河口', '艾柏環道']],
    ['act2_east', ['波默園', '克雷渡']],
    ['highland', ['葛雷高地・惠斯崖']],
    ['mislin', ['迷斯林']],
    ['act3_reed', ['瑞德灣・霍姆洲']],
  ]) {
    for (const name of areas) {
      for (const next of [name, '艾柏河', '艾柏城']) {
        zone = next
        await at(now += 100)
        await at(now += 3000)
        const expected = next === '艾柏城' ? 'town' : track
        assert.equal(audio.music.cur, ({act2_east:'east',act3_reed:'reed'})[expected] || expected, next)
        assert.ok(starts.some(s => s.stopAt == null && s.g.gain.value > 0 && s.buffer.file.includes('/' + expected + '_')), next)
        assert.ok(audio.musicCached <= 4)
      }
    }
  }
})

test('等待解碼時走回原區又折返，舊請求不可略過第二次的跨區等待', async t => {
  let zone = '梅朵原', release, decodes = 0
  const gate = new Promise(resolve => { release = resolve })
  const { starts, at } = await musicFixture(t, { zone: () => zone }, null, file => {
    if (file.includes('/salo_')) { decodes++; return gate }
  })
  await at(0)
  zone = '薩洛坡'
  await at(100); await at(3100)
  zone = '梅朵原'
  await at(3200)
  zone = '薩洛坡'
  await at(3300)
  release()
  await at(4599)
  assert.equal(starts.length, 1)
  await at(4600)
  assert.equal(starts.length, 2)
  assert.equal(decodes, 1)
})

test('實際艾柏河水面與橋中央沿用原曲，兩岸依陸地分區，不改房間區名', () => {
  const src = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  const part = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)))
  const P = { X: 620, Y: 240 }, window = { __rcZone: '艾柏城' }
  const zone = runInNewContext([
    part('const L=(a,b,t)', 'function inPoly('),
    part('const RIV=[', 'const REED='),
    part('const dryRivers=', 'function waterAt('),
    part('function musicZone()', 'let RCA=null'),
    'musicZone',
  ].join('\n'), { P, window })
  assert.equal(zone(), '艾柏城')
  P.X = 650
  assert.equal(zone(), '艾柏河')
  assert.equal(window.__rcZone, '艾柏城')
  window.__rcZone = '波默園'
  assert.equal(zone(), '艾柏河')
  P.X = 680
  assert.equal(zone(), '波默園')
  Object.assign(P, { X: 445, Y: 262 })
  window.__rcZone = '梅朵原'
  assert.equal(zone(), '梅朵原')
})

test('揮空、受驚的鹿和回巢都不觸發配樂，追擊與命中會觸發，收劍後只看還有沒有怪在追', () => {
  const src = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
  const CB = { engagedT: 6, fightT: 0, blade: { p: 0, dir: 0 } }
  const cb = { hp: 100, st: 'chase', agg: false }
  const m = { X: 10, Y: 0, cb, g: { visible: true } }
  // 12-21 岩羊：shy（這一刻在逃：野鹿或受驚的岩羊）定義在 combat.js 的 gait3 那一行，原文一起抽出來
  const shyLine = src.slice(src.indexOf('const gait3='), src.indexOf('\n', src.indexOf('const gait3=')))
  const [fight, calm] = runInNewContext(shyLine + '\n' + src.slice(src.indexOf('function fightNow()'), src.indexOf('function eliteFight()')) +
    '\n;[fightNow,fightCalm]', { CB, MOBS: [m], P: { X: 0, Y: 0 } })
  assert.equal(fight(), false)
  cb.agg = true
  assert.equal(fight(), true)
  for (const key of ['timid', 'returning', 'introT']) {
    cb[key] = 1
    assert.equal(fight(), false)
    cb[key] = 0
  }
  cb.hp = 0
  assert.equal(fight(), false)
  // 拔劍中：2.5 秒內打過仍算交戰；已收劍：只看有沒有怪在追（12-18 收劍立刻回區域曲）
  CB.fightT = 2.5
  CB.blade.p = 1
  assert.equal(fight(), true)
  assert.equal(calm(), false)
  CB.blade.p = 0
  assert.equal(fight(), false)
  assert.equal(calm(), true)
  CB.fightT = 0
  assert.equal(calm(), true)
  CB.blade.dir = 1
  assert.equal(calm(), false)
})

test('T173 定點聲折返不重排，靜音收掉預排、解碼中與播放中的聲音', async t => {
  let x = 605.4, on = true, release
  const pending = new Promise(resolve => { release = resolve })
  const { starts, at, audio } = await musicFixture(t, {
    zone: () => '艾柏城', pos: () => [x, 285.7], sfxOn: () => on, musicOn: () => false,
  }, null, file => file.includes('wolf_die') ? pending : null)
  await at(100)
  const smith = () => starts.filter(s => s.buffer.file.includes('amb_smith'))
  const n = smith().length
  assert.ok(n > 1)
  x += 35
  await at(200)
  x -= 35
  await at(400)
  assert.equal(smith().length, n)
  audio.play('voice/die/wolf')
  audio.play('ui-confirm')
  audio.play('step/grass')
  await at(500)
  assert.equal(starts.length, 5 + n + 2)
  on = false
  audio.syncEffects()
  assert.ok(starts.every(s => Math.abs(s.stopAt - .58) < 1e-6))
  for (const s of starts) s.onended()
  assert.ok(starts.every(s => s.disconnected && s.g.disconnected))
  assert.ok(audio.spots().every(s => !s.on && !s.sources))
  on = true
  release()
  await at(900)
  assert.ok(!starts.some(s => s.buffer.file.includes('wolf_die')))
  assert.equal(smith().length, 2 * n)
})

test('T173 同種叫聲、背包、左右腳各自收尾，隱藏時不補播', async t => {
  let change
  globalThis.document = { hidden: false, addEventListener(type, cb) { if (type === 'visibilitychange') change = cb } }
  t.after(() => { delete globalThis.document })
  const { starts, at, audio } = await musicFixture(t, {
    zone: () => '梅朵原', sfxOn: () => true, musicOn: () => false, pos: () => [925, 1092], riverDist: () => 0,
  })
  await at(100)
  assert.deepEqual(audio.spots().map(s => s.on), [false, true, true, false, false, false]) // 後三個是雨聲兩層與暴風（12-18），沒下雨時不播
  for (const key of ['voice/hurt/boar', 'bagOpen', 'step/stone']) audio.play(key)
  await at(217)
  const earlier = starts.slice(-3)
  for (const key of ['voice/die/boar', 'bagClose', 'step/grass']) audio.play(key)
  await at(220)
  assert.ok(earlier.every(s => s.stopAt < .24))
  assert.ok(starts.slice(-3).every(s => s.stopAt === undefined))
  document.hidden = true
  change()
  assert.equal(audio.play('loot'), false)
  assert.ok(starts.every(s => s.stopAt <= .31))
  assert.equal(audio.ambience, null)
  assert.ok(audio.spots().every(s => !s.on))
  document.hidden = false
  change()
  await at(750)
  assert.equal(audio.ambience, 'wind')
})

test('T173 進戰等待與淡入分開，脫戰跨區不重算兩秒，未開播的菁英曲不延續', async t => {
  let zone = '梅朵原', fight = false, elite = false, pursued = false
  const { starts, at, audio } = await musicFixture(t, {
    zone: () => zone, combat: () => fight, elite: () => elite, pursued: () => pursued,
  })
  await at(0)
  elite = true
  await at(100)
  elite = false
  pursued = true
  await at(200)
  assert.equal(audio.music.want, 'meadow')
  fight = true
  await at(300)
  await at(599)
  assert.equal(audio.music.cur, 'meadow')
  await at(600)
  assert.equal(audio.music.cur, 'battle')
  assert.equal(starts.at(-1).g.gain.end, 3)
  fight = false
  await at(700)
  zone = '薩洛坡'
  await at(2600)
  assert.equal(audio.music.cur, 'battle')
  await at(2700)
  assert.equal(audio.music.cur, 'salo')
  audio.story('ending')
  await at(3200)
  fight = true
  await at(3500)
  fight = false
  await at(3600)
  assert.equal(audio.music.cur, 'salo')
})

test('T173 第一聲不被吞，受傷與驚逃分別限頻，流水 400 毫秒才重算', () => {
  const src = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
  let now = 0, samples = 0
  const calls = [], S = { sex: 'f' }, P = { X: 0, Y: 0 }
  const [voice, ouch, river] = runInNewContext(src.slice(src.indexOf('const VOICE_T='), src.indexOf('const CAST_SFX=')) +
    ';[mobVoice,heroOuch,riverDist]', {
    P, CCH: { api: { S } }, GMON: { lynx: ['tiger'] }, performance: { now: () => now },
    rca: (...args) => calls.push(args), gridH: () => 0, waterAt: () => { samples++; return 1 },
  })
  const lynx = { sp: 'lynx', X: 22.5, Y: 0 }, deer = { sp: 'deer', X: 0, Y: 0 }
  voice(lynx, 'hurt')
  voice({ ...lynx, X: 45 }, 'die')
  voice(deer, 'flee')
  voice({ ...deer }, 'flee')
  ouch()
  assert.deepEqual(calls, [['voice/hurt/tiger', .5], ['voice/flee/deer', 1], ['voice/hurt/f', .8]])
  assert.equal(river(), 0)
  now = 399
  river()
  assert.equal(samples, 1)
  now = 400
  river()
  assert.equal(samples, 2)
  now = 649
  voice(lynx, 'hurt')
  now = 650
  voice(lynx, 'hurt')
  S.sex = 'm'
  now = 799
  ouch()
  now = 800
  ouch()
  now = 1200
  voice(deer, 'flee')
  assert.deepEqual(calls.slice(3), [['voice/hurt/tiger', .5], ['voice/hurt/m', .8], ['voice/flee/deer', 1]])
})

test('只下載需要的曲目，菁英下載未完成不阻擋一般戰鬥，兩首各解碼一次', async t => {
  const fetched=[],decoded=[]
  let release, elite=false, fight=false, on=false
  const wait=new Promise(resolve=>{release=resolve})
  const { at,active }=await musicFixture(t,{zone:()=>'梅朵原',musicOn:()=>on,elite:()=>elite,combat:()=>fight},null,
    file=>{if(file.includes('/battle_'))decoded.push(file)},
    file=>{if(file.includes('/bgm/'))fetched.push(file.split('/').pop());return file.includes('/elite_')?wait:null})
  await at(0)
  assert.deepEqual(fetched,[])
  on=true
  await at(100)
  assert.deepEqual(fetched,['meadow_grassland_air_full.mp3'])
  elite=true
  await at(200);await at(500)
  assert.equal(fetched.length,2)
  assert.match(fetched[1],/^elite_/)
  assert.equal(decoded.length,0)
  elite=false
  fight=true
  await at(600);await at(900)
  assert.match(active().buffer.file,/battle_fangs/)
  release()
  await at(1000)
  assert.match(active().buffer.file,/battle_fangs/)
  fight=false
  await at(1100);await at(3100)
  fight=true
  await at(3200);await at(3500)
  assert.match(active().buffer.file,/battle_steel/)
  assert.equal(new Set(decoded).size,2)
  assert.equal(decoded.length,2)
  assert.equal(fetched.length,4)
})

test('西門、梅朵原經河口到波默園、萊特岬和水門的實際進出界線', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  const part = (a,b) => html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)))
  const P = {}, window = {}
  const { regionAt, musicZone, laiteSpot } = runInNewContext([
    part('const L=(a,b,t)', 'function inPoly('),
    html.split('\n').find(line => line.startsWith('function inPoly(')),
    part('const CLIFF=[', '// 草地底色'),
    part('const RIV=[', 'const REED='),
    part('const dryRivers=', 'function waterAt('),
    part('let laiteIn=false;', 'let RCA=null'),
    '({regionAt,musicZone,laiteSpot})',
  ].join('\n'), { P, window })
  const at = (x,y) => {
    P.X = x
    P.Y = y
    window.__rcZone = regionAt(x,y).n
    return laiteSpot() || musicZone()
  }
  assert.equal(at(489.9,245), '梅朵原')
  assert.equal(at(490,245), '艾柏城')
  assert.equal(at(550,85), '梅朵原')
  assert.equal(at(561,85), '河口')
  assert.equal(at(631,85), '艾柏河')
  assert.equal(at(650,100), '艾柏河')
  assert.equal(at(660.206,107.615), '波默園')
  assert.equal(at(613,352), '薩洛坡')
  assert.equal(at(612,352), 'laite')
  assert.equal(at(624,352), 'laite')
  assert.equal(at(625,352), '薩洛坡')
  assert.notEqual(at(730,592), 'gate')
  assert.equal(at(729,592), 'gate')
  assert.equal(at(650,633), 'gate')
  assert.notEqual(at(650,634), 'gate')
})
