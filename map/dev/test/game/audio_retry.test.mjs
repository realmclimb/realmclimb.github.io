import { spot } from '../../game/act2.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createAudio } from '../../game/audio.mjs'

// 假時鐘固定每 100ms 輪詢；區分實際起音、想播曲目和顯示曲名。
async function setup(t, { file, fault, zone = '艾柏城', night = false, size = 4_000_000 }) {
  const state = { fault, zone, night, on: true, now: 0, requests: [], handed: 0 }
  const hits = [], sources = []
  let tick
  const stub = (key, value) => {
    const before = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => before ? Object.defineProperty(globalThis, key, before) : Reflect.deleteProperty(globalThis, key))
  }
  const doc = new EventTarget()
  stub('document',doc)
  state.visible = visible => { doc.hidden = !visible; doc.dispatchEvent(new Event('visibilitychange')) }
  stub('performance', { now: () => state.now })
  stub('setInterval', fn => { tick = fn })
  stub('fetch', async url => {
    if (url.endsWith('audio-index.json')) return { json: async () => ({ sprites: {}, music: { tracks: {}, noCombatIn: ['town'] } }) }
    state.requests.push(url)
    const target = url.includes(file)
    if (target) hits.push(state.now)
    if (target && state.fault === '404') return { ok: false, status: 404 }
    if (target && state.fault === 'offline') throw new Error('offline')
    const bad = target && state.fault === 'bad'
    return { ok: true, arrayBuffer: async () => ({ byteLength:size, slice: () => ({ url, bad }) }) }
  })
  const node = () => ({
    connect: next => next, disconnect() {},
    gain: { value: 0, cancelScheduledValues() {}, setValueAtTime(x) { this.value = x }, linearRampToValueAtTime(x,t) { this.value = x; this.until=t } },
  })
  const ctx = {
    get currentTime() { return state.now / 1000 },
    createGain: node, createWaveShaper: node,
    async decodeAudioData(data) {
      if (data.bad) throw new Error('invalid mp3')
      return { duration: 100, url: data.url }
    },
    createBufferSource: () => ({
      ...node(),
      connect(g) { this.output = g; return g },
      start(at,offset) { this.at=at; this.offset=offset; sources.push(this) },
      stop(at = ctx.currentTime) { this.stopped = true; this.until = at },
    }),
  }
  const audio = createAudio({
    ctx: () => ctx, musicOn: () => state.on, sfxOn: () => false, combat: () => state.combat, elite: () => state.boss, bossTrack: () => state.track,
    spot: () => state.spot, calm: () => state.dead, zone: () => state.zone, night: () => state.night,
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
  audio.startMusic(() => state.handed++)
  await flush()
  return { audio, state, hits, sources, advance }
}

test('404 用 5、15、60 秒退避，區域曲不可無聲', async t => {
  const { audio, hits, advance } = await setup(t, { zone: '葛雷高地・惠斯崖', file: 'highland_cliffs', fault: '404' })
  await advance(81000)
  assert.deepEqual(hits, [0, 5000, 20000, 80000])
  assert.equal(audio.music.cur, 'salo')
  assert.equal(audio.music.want, 'highland')
  assert.equal(audio.nowPlaying(), 'Where the Hills Roll On')
})

test('解碼壞檔清掉壓縮快取，只在退避後重抓', async t => {
  const { audio, hits, advance, state, sources } = await setup(t, { zone: '瑞德灣・霍姆洲', file: 'act3_reed', fault: 'bad' })
  await advance(4900)
  assert.deepEqual(hits, [0])
  state.fault = null
  await advance(200)
  assert.deepEqual(hits, [0, 5000])
  assert.equal(audio.music.cur, 'reed')
  assert.match(sources.at(-1).buffer.url, /act3_reed/)
  assert.equal(audio.nowPlaying(), 'Where the Reeds Remember')
})

test('離線關開音樂，先用薩洛坡，恢復後自動接回迷斯林', async t => {
  const { audio, hits, state, advance } = await setup(t, { file: 'mislin', fault: 'offline' })
  state.on = false
  await advance(800)
  state.zone = '迷斯林'
  state.on = true
  await advance(500)
  assert.equal(audio.music.cur, 'salo')
  assert.equal(audio.nowPlaying(), 'Where the Hills Roll On')
  state.fault = null
  await advance(4600)
  assert.equal(audio.music.cur, 'mislin')
  assert.equal(audio.nowPlaying(), 'Footfalls in the Fir Mist')
  assert.deepEqual(hits, [900, 5900])
})

test('入夜抓不到夜曲，白天曲不斷，成功才換曲名', async t => {
  const { audio, hits, state, sources, advance } = await setup(t, { file: 'town_night', fault: '404' })
  state.night = true
  await advance(4900)
  assert.equal(sources.length, 1)
  assert.ok(!sources[0].stopped)
  assert.equal(audio.nowPlaying(), 'Lanterns and Market Voices')
  assert.deepEqual(hits, [1400])
  state.fault = null
  await advance(1600)
  assert.equal(audio.nowPlaying(), 'Harbor Lamps After Dark')
  assert.match(sources.at(-1).buffer.url, /town_night/)
  assert.ok(!sources[0].stopped)
  await advance(2500)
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
  await advance(4600)
  assert.equal(audio.music.cur, 'town_night')
})

test('快取也沒有時不可顯示失敗的曲名，重試成功才接手', async t => {
  const { state, audio, sources, advance } = await setup(t, { zone: '梅朵原', file: '_full.mp3', fault: 'offline' })
  await advance(4900)
  assert.equal(audio.nowPlaying(), '')
  assert.equal(sources.length, 0)
  assert.equal(state.handed, 0)
  state.fault = null
  await advance(200)
  assert.equal(state.handed, 1)
  assert.equal(audio.music.cur, 'meadow')
  assert.equal(audio.nowPlaying(), 'Sunlit Breeze')
})

test('墊播中離開原區，重試到期不能搶回舊曲', async t => {
  const { state, audio, advance, hits } = await setup(t, { zone: '迷斯林', file: 'mislin', fault: '404' })
  await advance(500)
  assert.equal(audio.music.cur, 'salo')
  state.zone = '葛雷高地・惠斯崖'
  state.fault = null
  await advance(2200)
  assert.equal(audio.music.cur, 'highland')
  assert.equal(audio.nowPlaying(), 'Above the Roaring Cliffs')
  assert.deepEqual(hits, [0])
})

test('M03 短暫折返不換曲，滿 1.3 秒才切，淡化中回頭沿用原音源', async t => {
  const { state, audio, sources, advance } = await setup(t, {zone:'迷斯林'})
  for (let i=0;i<8;i++) {
    state.zone = i%2 ? '迷斯林' : '薩洛坡'
    await advance(600)
  }
  assert.equal(sources.length,1)
  state.zone='薩洛坡'
  await advance(1300)
  assert.equal(audio.music.cur,'mislin')
  await advance(100)
  assert.equal(audio.music.cur,'salo')
  state.zone='迷斯林'
  await advance(1400)
  assert.equal(audio.music.cur,'mislin')
  assert.equal(sources.length,2)
  assert.ok(!sources[0].stopped)
  assert.ok(sources[0].output.gain.value>0)
})

test('M03 第三區抵達時不得同時播放三首，關音樂必須全停',async t=>{
  const {state,audio,sources,advance}=await setup(t,{zone:'迷斯林'})
  for(const zone of ['薩洛坡','梅朵原','瑞德灣・霍姆洲','波默園']){
    state.zone=zone
    for(let i=0;i<17;i++){
      await advance(100)
      assert.ok(sources.filter(s=>(s.until??Infinity)>state.now/1000).length<=2)
    }
  }
  await advance(2500);assert.equal(audio.music.cur,'east')
  state.on=false
  await advance(800)
  assert.ok(sources.every(s=>s.until<=state.now/1000))
})

test('M05a 戰鬥切入接管所有淡出中的區域曲，任務首領優先',async t=>{
  const {state,audio,sources,advance}=await setup(t,{zone:'迷斯林'})
  state.zone='薩洛坡'
  await advance(1400)
  state.combat=true
  await advance(400)
  assert.equal(audio.music.cur,'battle')
  assert.ok(sources.slice(0,2).every(s=>Math.abs(s.output.gain.until-state.now/1000-2.4)<.01))
  state.boss=true
  state.track='storm_boss'
  await advance(400)
  assert.equal(audio.music.cur,'storm_boss')
})

test('M06 入場曲失敗以鄰區接手，標題交接只執行一次',async t=>{
  const {state,audio,advance}=await setup(t,{zone:'瑞德灣・霍姆洲',file:'act3_reed',fault:'404'})
  await advance(200)
  assert.equal(audio.music.cur,'east')
  assert.equal(state.handed,1)
  state.fault=null
  await advance(5000)
  assert.equal(audio.music.cur,'reed')
  assert.equal(state.handed,1)
})

test('M06 首領缺檔時先用菁英曲，冷卻到期回原曲',async t=>{
  const {state,audio,advance}=await setup(t,{zone:'迷斯林',file:'storm_boss',fault:'bad'})
  state.boss=true
  state.track='storm_boss'
  await advance(600)
  assert.equal(audio.music.cur,'elite')
  assert.equal(audio.music.want,'storm_boss')
  state.fault=null
  await advance(5000)
  assert.equal(audio.music.cur,'storm_boss')
})

test('M07 城內不預抓遠地與結局，跨區後壓縮快取不得超過 28 MB',async t=>{
  const {state,audio,advance}=await setup(t,{size:6_000_000})
  const urls=state.requests.join(' ')
  assert.doesNotMatch(urls,/mislin|highland|act3_reed|ending|laite|water_gate/)
  assert.equal(state.requests.length,1)
  assert.doesNotMatch(urls,/battle_|elite_night/)
  assert.match(urls,/town_ember/)
  for(const zone of ['迷斯林','葛雷高地・惠斯崖','瑞德灣・霍姆洲','梅朵原']){
    state.zone=zone
    await advance(2000)
    assert.ok(audio.musicBytes>0 && audio.musicBytes<=28_000_000)
  }
})

test('M03 淡出最後半秒才回頭，確認跨區時保留靜音的原音源',async t=>{
  const {state,audio,sources,advance}=await setup(t,{zone:'迷斯林'})
  state.zone='薩洛坡'
  await advance(3400)
  state.zone='迷斯林'
  await advance(1400)
  assert.equal(audio.music.cur,'mislin')
  assert.equal(sources.length,2)
  assert.ok(!sources[0].stopped)
})

test('M03 淡化期間快速關開不可多出第三首區域曲',async t=>{
  const {state,sources,advance}=await setup(t,{zone:'迷斯林'})
  state.zone='薩洛坡'
  await advance(1400)
  state.on=false
  await advance(100)
  state.on=true
  await advance(100)
  assert.ok(sources.filter(s=>(s.until??Infinity)>state.now/1000).length<=2)
})

test('M06 兩首戰鬥曲皆失敗，冷卻期內不遞迴重試',async t=>{
  const {state,audio,advance,hits}=await setup(t,{zone:'迷斯林',file:'battle_',fault:'404'})
  state.combat=true
  await advance(1000)
  assert.equal(audio.music.cur,'mislin')
  assert.equal(hits.length,2)
  state.fault=null
  await advance(4500)
  assert.equal(audio.music.cur,'battle')
})

test('M07 跨界反覆走動不下載未確定的區域曲', async t=>{
  const {state,advance}=await setup(t,{zone:'薩洛坡',size:5_000_000})
  const start=state.requests.length
  for(let i=0;i<12;i++){
    state.zone=i%2?'薩洛坡':'迷斯林'
    await advance(600)
  }
  const requests=state.requests.slice(start)
  assert.ok(!requests.some(url=>url.includes('highland')))
  assert.equal(requests.length,0)
})

test('全部區域雙向切換，清掉原曲解碼快取仍從淡出結束秒數接續', async t => {
  const zones = { 艾柏城:'town', 梅朵原:'meadow', 薩洛坡:'salo', 迷斯林:'mislin', '葛雷高地・惠斯崖':'highland', '瑞德灣・霍姆洲':'reed', 克雷渡:'east' }
  const {state,audio,sources,advance}=await setup(t,{})
  const offsets=new Map()
  await advance(3000)
  for(const first of Object.keys(zones)) for(const second of Object.keys(zones)) {
    for(const name of [first,second]){
      const id=zones[name],old=sources.at(-1),from=audio.music.cur
      if(from===id)continue
      state.zone=name
      await advance(4000)
      const src=sources.at(-1)
      assert.equal(audio.music.cur,id)
      assert.ok(Math.abs(src.offset-(offsets.get(id)??0))<.001,id)
      assert.ok(Math.abs(old.output.gain.until-src.at-2.4)<.001)
      assert.ok(Math.abs(src.output.gain.until-src.at-2.4)<.001)
      offsets.set(from,(old.offset+src.at+2.4-old.at)%100)
    }
  }
})

test('分頁、靜音皆暫停進度，戰鬥及結尾曲也保留位置',async t=>{
  const {state,audio,sources,advance}=await setup(t,{zone:'克雷渡'})
  for (const id of ['east','battle','act2_ending']){
    state.combat=id==='battle'
    if(id==='act2_ending')audio.story(id)
    await advance(5200)
    for (const pause of [v=>state.visible(!v),v=>{state.on=!v;audio.syncMusic()}]){
      assert.equal(audio.music.cur,id)
      const old=sources.at(-1),expected=old.offset+state.now/1000-old.at
      pause(true)
      await advance(13000)
      assert.equal(audio.music.cur,null)
      pause(false)
      await advance(400)
      assert.equal(audio.music.cur,id)
      assert.ok(Math.abs(sources.at(-1).offset-expected)<.001)
    }
  }
})

test('任務 06、08、09 兩選項，沼背獸、死亡、重生與夜鉤猞；回霧不得下載',async t=>{
  const {state,audio,advance,sources}=await setup(t,{zone:'克雷渡'})
  for(const v of [{quest:'06',step:2},{quest:'08',step:1}]){
    state.spot=spot(v,...(v.quest==='06'?[628,594]:[700,465]))
    await advance(4000)
    assert.equal(audio.music.cur,'sneak')
  }
  state.spot=null
  await advance(4100)
  const count=sources.length
  for(const a2Priority of ['bort','lamp'])for(const step of [3,4,5]){
    state.spot=spot({quest:'09',step,flags:{a2Priority}},696,652)
    await advance(5000)
    assert.equal(sources.length,count)
  }
  state.track='storm_boss';state.boss=true
  await advance(3000)
  assert.equal(audio.music.cur,'storm_boss')
  state.dead=true;state.boss=false
  await advance(100)
  assert.equal(audio.music.cur,'east')
  state.dead=false;state.zone='梅朵原'
  await advance(4200)
  assert.equal(audio.music.cur,'meadow')
  state.boss=true;state.track=null
  await advance(3100)
  assert.equal(audio.music.cur,'elite')
  state.track='mist_boss';audio.story('mist_boss')
  await advance(3500)
  assert.equal(audio.music.cur,'elite')
  assert.doesNotMatch(state.requests.join(' '),/mist_boss/)
})

test('兩幕尾曲各一次，在自然結束前交叉淡回區域',async t=>{
  const {audio,sources,advance}=await setup(t,{zone:'梅朵原'})
  for(const name of ['ending','act2_ending']){
    audio.story(name)
    await advance(100)
    assert.equal(audio.music.cur,name)
    const end=sources.at(-1)
    await advance(98000)
    assert.equal(audio.music.cur,'meadow')
    assert.ok(Math.abs(sources.at(-1).at-end.at-97.5)<.11)
    end.onended()
    await advance(3000)
    assert.equal(audio.music.cur,'meadow')
  }
})
