// 12-16 凌晨 Claude：音樂與音效（製作人：「所有場景只有一個 BGM 一直重複也不好聽，各項東西也沒有專屬音效，
// 比如打到怪身上就沒有打擊音效；萬獸原野那邊都有做過」）。
// 直接沿用萬獸原野的音效庫 assets/audio（audio-index.json：Kenney CC0、0 A.D. CC BY-SA 3.0 等，出處見該檔 credits）。
// - 音效：sfx(kind) 先問這裡，對得到的事件播真的錄音（揮劍、打擊、受傷、翻滾、格擋、擊殺、升級、任務），沒有才退回原本的合成音。
// - 音樂：依所在區域換曲（城內 town、野外 meadow、坡地與林谷 salo），交戰時換戰鬥曲（城內不換），曲與曲之間淡入淡出。
//   標題與載入畫面播 bgm/title_theme_full.mp3（index.html 的 #bgmA），進入遊戲後才換成區域音樂。
// - 開關：沿用右下 ♪（rcMus）與設定裡的音效開關（sfxOn）。

import { cues } from './cues.mjs'

const BASE = new URL('../../../assets/audio/', import.meta.url).href
// 12-17 製作人用 ElevenLabs 做、Claude 挑選後製的新音效放在 map/sfx/（推送範圍只限 map/）。cues 裡 file 用 '~/sfx/xx.mp3' 表示相對 map/
const MAP = new URL('../../', import.meta.url).href
const url = (file) => (file.startsWith('~/') ? MAP + (globalThis.rcVersioned?.(file.slice(2)) ?? file.slice(2)) : BASE + file)

export function createAudio({ ctx, sfxOn, musicOn, combat, zone, elite = () => false, pursued = () => false, spot = () => null, night = () => false, bossTrack = () => null, calm = () => false, pos = () => null, riverDist = () => Infinity, weather = () => null, shelter = () => 0 }) {
  let idx = null
  const bufs = {}
  const last = {}
  const turn = {}
  let ready = false
  let musicGain = null
  let pending = null
  let voices = 0
  let bus = null, synth = null, world = null, worldLp = null
  let hidden = !!globalThis.document?.hidden
  const effectsOn = () => !hidden && sfxOn?.()
  // 正在解碼、延遲起音和已出聲的事件共用同一套取消規則。
  function track(key, src, gn, start) {
    const list = live[key] ??= new Set()
    const h = { src, gn, start }
    list.add(h)
    voices++
    src.onended = () => {
      list.delete(h)
      voices--
      src.disconnect?.()
      gn.disconnect?.()
    }
  }
  // 同一物種的受傷、倒下、驚逃共用一個聲道。保留腳步節奏，換地面也不疊尾音。
  function channel(key) {
    if (key.startsWith('voice/')) return 'voice/' + key.slice(key.lastIndexOf('/') + 1)
    if (key.startsWith('step/')) return 'step'
    if (key === 'bagOpen' || key === 'bagClose') return 'bag'
    if (key.startsWith('quest/')) return 'quest'
    if (key === 'loot' || key === 'levelup') return key
    return null
  }
  // 合併後才限幅，保留輕擊的動態，群戰多層同時出聲也留一點餘裕。
  // 12-19 完美閃避「時間慢一拍」：其他聲音（配樂、環境音、音效）先經過 world（音量＋低通）再進限幅器，
  // focus() 時短暫壓小、變悶；完美閃避的心跳聲標 dry，直接進限幅器，不受影響
  function output(a) {
    if (world) return world
    world = a.createGain()
    if (a.createBiquadFilter) {
      worldLp = a.createBiquadFilter()
      worldLp.type = 'lowpass'
      worldLp.frequency.value = 20000
      world.connect(worldLp).connect(limiter(a))
    } else world.connect(limiter(a))
    return world
  }
  function limiter(a) {
    if (bus) return bus
    bus = a.createWaveShaper()
    const curve = new Float32Array(2049)
    for (let i = 0; i < curve.length; i++) {
      const x = i / 1024 - 1, v = Math.abs(x)
      curve[i] = v <= .65 ? x : Math.sign(x) * (.65 + .3 * Math.tanh((v - .65) / .3))
    }
    bus.curve = curve
    if (!hidden) bus.connect(a.destination)
    return bus
  }
  let cur = null // { name, file, src, gain }
  let want = null
  let lastSwitch = 0

  async function buf(file, loopAt) {
    if (bufs[file]) return bufs[file]
    bufs[file] = (async () => {
      const r = await fetch(url(file))
      if (!r.ok) throw new Error(file + ' ' + r.status)
      const b = await ctx().decodeAudioData(await r.arrayBuffer())
      // 原野曲已做交叉淡化，但 MP3 解碼後首尾仍有振幅落差。只在快取前把接點兩側各 2 ms 平滑收至零。
      if (loopAt) {
        const end = Math.min(b.length, Math.round(loopAt * b.sampleRate))
        const n = Math.min(end >> 1, Math.round(.002 * b.sampleRate))
        for (let ch = 0; ch < b.numberOfChannels; ch++) {
          const pcm = b.getChannelData(ch)
          for (let i = 0; i < n; i++) {
            const gain = .5 - .5 * Math.cos(Math.PI * i / n)
            pcm[i] *= gain
            pcm[end - 1 - i] *= gain
          }
        }
      }
      return b
    })().catch(err => { delete bufs[file]; throw err })
    return bufs[file]
  }

  async function init() {
    try {
      const r = await fetch(BASE + 'audio-index.json')
      idx = await r.json()
      // 先載核心音效（揮劍、打擊、介面），其餘用到再載
      await Promise.all(Object.values(idx.sprites).filter((s) => s.core).map((s) => buf(s.file)))
      ready = true
    } catch (e) {
      console.warn('音效庫載入失敗，改用合成音', e)
    }
    return ready
  }

  function pickSeg(g) {
    const segs = g.segs
    return segs[(Math.random() * segs.length) | 0]
  }

  // 同一次觸發的所有片段共用音訊時鐘，冷快取也等全組就緒才排程。
  // 播放中的片段（依事件）：stop(ev) 用，例如傳送讀條被打斷時把「出發」那聲收掉
  const live = {}, requests = {}
  function playCue(key, cue, vol, rate) {
    const now = performance.now() / 1000
    if (now - last[key] < cue.gap) return true
    const a = ctx()
    if (!a) return false
    last[key] = now
    // pick：同一事件幾個版本依權重隨機挑一個（連續觸發聽起來不會每下都一樣）
    // cycle：依序輪流（製作人指定「輪流播放」的事件），不隨機
    let nextTurn
    if (cue.pick) {
      let o
      if (cue.cycle) o = cue.pick[(nextTurn = ((turn[key] ?? -1) + 1) % cue.pick.length)]
      else {
        let r = Math.random() * cue.pick.reduce((n, o) => n + (o.w ?? 1), 0)
        o = cue.pick.find(o => (r -= o.w ?? 1) < 0) || cue.pick[0]
      }
      cue = { ...cue, ...o, pick: null }
    }
    const parts = [cue, ...(cue.layers || [])]
    const files = parts.map(part => part.file || idx.sprites[idx.sounds[part.g]?.sp]?.file)
    if (files.some(file => !file)) return false
    // 解碼可能晚於取消，且同一時刻可以重試，不能用播放時間辨識請求。
    const group = channel(key)
    const request = requests[group || key] = {}
    Promise.all(files.map(file => buf(file)))
      .then(buffers => {
        if (!effectsOn() || voices + parts.length > 12 || requests[group || key] !== request) return
        if (group) silence(group, .015)
        const start = a.currentTime
        parts.forEach((part, i) => {
          const g = part.file ? null : idx.sounds[part.g]
          const [off, dur, gain] = g ? g.segs[part.n ?? 0] :
            [part.offset ?? 0, part.duration ?? buffers[i].duration, 1]
          const t = start + (part.delay || 0)
          const src = a.createBufferSource(), gn = a.createGain()
          src.buffer = buffers[i]
          // rj／vj：音高、音量隨機抖動（腳步每步略有不同）
          const jit = (n) => 1 + (Math.random() * 2 - 1) * (n || 0)
          src.playbackRate.value = rate * (part.rate ?? 1) * jit(part.rj)
          const level = (idx.volumes?.master ?? .8) * (idx.volumes?.sfx ?? .9) *
            (g?.vol ?? 1) * gain * vol * (part.vol ?? 1) * jit(part.vj)
          gn.gain.value = level
          if (part.fade) {
            const end = t + dur / src.playbackRate.value
            gn.gain.setValueAtTime(0, t)
            gn.gain.linearRampToValueAtTime(level, t + part.fade)
            gn.gain.setValueAtTime(level, end - part.fade)
            gn.gain.linearRampToValueAtTime(0, end)
          }
          src.connect(gn).connect(part.dry ? (output(a), limiter(a)) : output(a))
          src.start(t, off, dur)
          track(group || key, src, gn, t)
        })
        // 冷快取取消或聲道滿時，沒有實際播放就不跳過版本。
        if (nextTurn != null) turn[key] = nextTurn
      })
      .catch(e => console.warn('音效播放失敗', key, e))
    return true
  }

  function playGroup(name, vol = 1, rate = 1) {
    const g = idx.sounds[name]
    if (!g) return false
    const now = performance.now() / 1000
    // 12-17 Astra T121 P2：腳步改成依落腳觸發後，60 Hz 跑步左右腳相隔約 117 ms，短於素材表（assets/，不在 map/ 推送範圍）的 120 ms 間隔而被吞掉；腳步群組在這裡放寬到 80 ms
    const gap = name.startsWith('step-') ? Math.min(g.gap || 0.03, 0.08) : g.gap || 0.03
    if (last[name] && now - last[name] < gap) return true
    last[name] = now
    const sp = idx.sprites[g.sp]
    if (!sp) return false
    const a = ctx()
    if (!a) return false
    const request = requests[name] = {}
    buf(sp.file)
      .then((b) => {
        if (voices >= 12 || !effectsOn() || requests[name] !== request) return
        const [off, dur, gseg] = pickSeg(g)
        const s = a.createBufferSource()
        s.buffer = b
        s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * (g.rj || 0))
        const gn = a.createGain()
        const V = idx.volumes || {}
        gn.gain.value =
          (V.master ?? 0.8) * (V.sfx ?? 0.9) * (g.vol || 1) * (gseg || 1) * vol * (1 + (Math.random() * 2 - 1) * (g.vj || 0))
        s.connect(gn).connect(output(a))
        // 12-16 製作人：橋上、城內走路沒有腳步聲。Chrome 解碼後的時間軸和音效表一致（石板第一步實測 19.504 s／表上 19.504 s），
        // 原本再加 cal 0.05 s 會跳過短音效的起音：石板 0.064 s、木板 0.08 s、按鈕 0.043 s 整段只剩尾巴的靜音。
        // 照表播放，不加 cal：加長尾端會播到下一段（Astra T114：608 段中 352 段會超過下一段起點）。
        if (name === 'r9-ouch-m') silence(name, .015)
        s.start(0, off, dur)
        track(name, s, gn, a.currentTime)
      })
      .catch(() => {})
    return true
  }

  function resolve(ev) {
    // 事件名稱可帶子類，例如 growl/wolf/roar 找不到就退回 growl/wolf、growl
    let k = ev
    while (k) {
      if (idx.events[k] !== undefined) return idx.events[k]
      const i = k.lastIndexOf('/')
      k = i > 0 ? k.slice(0, i) : ''
    }
    return idx.sounds[ev] ? ev : null
  }

  // 停掉某個事件正在播（或排好要播）的聲音，fade 秒內淡出
  function stop(ev, fade = 0.08) {
    const key = channel(ev) || ev
    delete requests[key]
    delete last[ev]
    silence(key, fade)
  }
  function silence(ev, fade) {
    const L = live[ev]
    if (!L?.size) return
    const a = ctx()
    if (!a) return
    for (const h of L) {
      const { src, gn, start } = h
      try {
        const t = a.currentTime
        if (h.until <= t + fade) continue
        h.until = t + fade
        if (start > t) { src.stop(t); continue }
        fadeGain(gn, 0, t, fade)
        src.stop(t + fade)
      } catch (e) {}
    }
  }

  function play(ev, vol = 1, rate = 1) {
    if (!ready || !effectsOn()) return false
    enabled = true
    if (Object.hasOwn(cues, ev)) return playCue(ev, cues[ev], vol, rate)
    const e = resolve(ev)
    if (!e) return false
    if (typeof e === 'string') return playGroup(e, vol, rate)
    const ok = playGroup(e.g, vol * (e.vol || 1), rate * (e.rate || 1))
    for (const l of e.layers || []) playGroup(l.g, vol * (l.vol || 1), rate * (l.rate || 1))
    return ok
  }

  // ---------- 音樂 ----------
  // 12-17 製作人用 Suno 生成的配樂（map/bgm/）。與 Astra 討論後採「依區域分」：梅朵原＝Grassland Air（製作人最喜歡），
  // 薩洛坡（含萊特岬一帶）＝Open Grassland。同區不輪播：換曲只發生在跨區，跨區確認 1.3 秒，脫戰等 2 秒，不會來回切。
  // 12-17 17:15 製作人：整首播放，不再只取中段循環。檔案是原曲全長，只統一響度（約 −19 LUFS）、開頭 30 ms 淡入、
  // 結尾 0.6 s 收尾，曲末留 1.5 秒靜音再從頭播；換區或進出戰鬥時新曲從頭開始。
  const MAP_TRACKS = {
    meadow: { file: '~/bgm/meadow_grassland_air_full.mp3', gain: 1, title: 'Sunlit Breeze' },
    salo: { file: '~/bgm/salo_open_grassland_full.mp3', gain: 1, title: 'Where the Hills Roll On' },
    // 12-18 12:25 第二幕東岸區域曲 Misty Farmland（製作人 Suno 第二版：多利安調式、凱爾特豎琴＋魯特琴、雙簧管與木笛主旋律，
    // 後半弦樂起來、大提琴對位，溫暖但隱約不安；187 秒）。波默園、克雷渡兩區改用這首，梅朵原照舊
    east: { file: '~/bgm/act2_east_misty_farmland_full.mp3', gain: 1, title: 'Mist Over the Furrows' },
    // 12-18 12:47 第二幕艾柏水門地點曲 The Ancient Gate（製作人 Suno 第四版：多利安調式、大提琴與單簧管主旋律、豎琴、遠鐘，莊重神秘；163 秒）。
    // 走近城北攔河水門時 spot() 回傳 'gate'，優先於區域曲，戰鬥曲仍優先（同萊特岬）。
    gate: { file: '~/bgm/act2_water_gate_ancient_full.mp3', gain: 1, title: 'Echoes Beneath the Old Gate' },
    // 艾柏城（白天）＝Ember Harbor Market：比兩首原野曲明亮，響度對齊後再壓 1 dB 免得城裡聽起來比較吵
    town: { file: '~/bgm/town_ember_harbor_full.mp3', gain: 0.89, title: 'Lanterns and Market Voices' },
    // 12-23 22:02 艾柏城（夜晚）：製作人 Suno，181 秒。遊戲時間入夜到黎明前，人在城裡時換成這首
    town_night: { file: '~/bgm/town_night_full.mp3', gain: 0.89, title: 'Harbor Lamps After Dark' },
    // 12-23 22:12 瑞德灣・霍姆洲（蘆葦濕地與河中小島，第三幕主場）：製作人 Suno，204 秒
    reed: { file: '~/bgm/act3_reed_bay_full.mp3', gain: 1, title: 'Where the Reeds Remember' },
    // 12-23 22:21 迷斯林（終年起霧的深杉林）：製作人 Suno
    mislin: { file: '~/bgm/mislin_misty_firs_full.mp3', gain: 1, title: 'Footfalls in the Fir Mist' },
    // 12-23 22:33 葛雷高地・惠斯崖（大風高地與瀑布斷崖）：製作人 Suno
    highland: { file: '~/bgm/highland_cliffs_full.mp3', gain: 1, title: 'Above the Roaring Cliffs' },
    // 戰鬥曲（一般野獸）＝Fangs in the Grass
    battle: { file: '~/bgm/battle_fangs_in_the_grass_full.mp3', gain: 1, title: 'Fangs in the Tall Grass' },
    // 12-17 21:00 第二首一般戰鬥曲 Steel and Wildblood（製作人 Suno，68 秒，第一秒就進入戰鬥節奏、起伏平穩、最後一記重擊收尾）
    battle2: { file: '~/bgm/battle_steel_and_wildblood_full.mp3', gain: 1, title: 'Steel and Wild Blood' },
    // 菁英戰（夜鉤猞）＝Night Hook
    elite: { file: '~/bgm/elite_night_hook_full.mp3', gain: 1, title: 'Eyes in the Dark' },
    // 12-17 18:23 製作人選 C「壯麗」（Suno，法國號＋弦樂慢慢堆高，155 秒）。熄燈之塔在地圖外走不到，
    // 依製作人決定放在萊特岬一帶（主線 04 點燈、看得到對岸亮燈的地方）：spot() 回傳 'laite' 時優先於區域曲，戰鬥曲仍優先。
    laite: { file: '~/bgm/laite_majestic_full.mp3', gain: 1, title: 'The Light Across the Water' },
    // 12-17 19:00 第一幕完成結尾曲 Chapter One End（製作人 Suno，鋼琴＋豎琴開頭、弦樂法國號堆高再收回鋼琴，168 秒）。
    // 任務事件 act1Complete 時 story('ending') 播一次（不循環），播完或進戰鬥就回到原本的曲子（不重播）。
    ending: { file: '~/bgm/ending_chapter_one_full.mp3', gain: 1, title: 'The First Light Kindled', once: true },
    // 12-18 17:01 第二幕調查與潛入曲（製作人 Suno，197 秒，−19 LUFS）。給主線 06 潛入燈房、08 比對紀錄用；
    // 第二幕任務還沒做，先登記不預抓，任務步驟做好後由劇情觸發
    sneak: { file: '~/bgm/act2_sneak_lamp_tower_full.mp3', gain: 1, title: 'Footsteps in the Lamp House' },
    // 12-18 17:11 第二幕暴雨首領戰曲（製作人 Suno 第二版，118 秒，−19 LUFS）：主線 09 沼背獸戰用，任務做好後接觸發
    storm_boss: { file: '~/bgm/act2_storm_boss_full.mp3', gain: 1, title: 'Fury of the Drowning Storm' },
    // 12-19 11:58 第二幕結尾曲（製作人 Suno，218 秒，−19 LUFS）：鋼琴開頭、弦樂與法國號堆高，最後停在長和弦。
    // 主線 09 結束時播一次（同第一幕結尾曲，不循環、進戰鬥就取消）；第二幕任務還沒做，先登記不預抓
    act2_ending: { file: '~/bgm/act2_ending_full.mp3', gain: 1, title: 'When the Waters Settle', once: true },
    // 12-23 23:55 第一層最終首領「回霧」的戰鬥曲（製作人 Suno，167 秒，−19 LUFS）。首領戰做好後由 bossTrack() 觸發，先登記不預抓
    mist_boss: { file: '~/bgm/layer1_mist_boss_full.mp3', gain: 1, title: 'What the Mist Returns' },
  }
  // 12-17 23:10 製作人：「蠻多 BGM 的播放時機抓錯」。原本用關鍵字比對區名：
  //   「艾柏河」「艾柏環道」含「艾柏」→ 在河上、橋上、城外環道都播成城內曲；
  // 城、東岸、林地、高地各有專曲，其餘依所在區域選曲。
  // 艾柏河（河面、橋）回傳 null＝沿用目前的區域曲，過橋不會切歌。
  const ZONE_MUSIC = {
    艾柏城: 'town',
    薩洛坡: 'salo', '葛雷高地・惠斯崖': 'highland', 邊界山: 'salo', 法倫谷: 'salo', 界門谷: 'salo', 迷斯林: 'mislin',
    梅朵原: 'meadow', 波默園: 'east', 克雷渡: 'east', '瑞德灣・霍姆洲': 'reed',
    諾德水道: 'meadow', 貝洛池: 'meadow', 河口: 'meadow', 艾柏環道: 'meadow',
    艾柏河: null,
  }
  function zoneTrack(name) {
    if (!name) return 'meadow'
    return Object.hasOwn(ZONE_MUSIC, name) ? ZONE_MUSIC[name] : 'meadow'
  }
  let lastRegion = 'meadow'

  // ---------- 配樂載入 ----------
  // 壓縮檔依實際 byteLength 淘汰。下載中只共用工作，不占已完成的快取名額。
  const bytes = new Map(), downloads = new Map()
  const BYTE_LIMIT = 28_000_000
  let byteCount = 0
  function evict(file) {
    const b = bytes.get(file)
    if (b) { byteCount -= b.byteLength; bytes.delete(file) }
  }
  const mbufs = new Map()
  const MBUF_KEEP = 4
  const failures = new Map()
  const backoff = [5000, 15000, 60000]
  function cooling(file) {
    return performance.now() < (failures.get(file)?.until ?? 0)
  }
  function failed(file) {
    const step = failures.get(file)?.next ?? 0
    failures.set(file, { until: performance.now() + backoff[step], next: Math.min(step + 1, backoff.length - 1) })
    evict(file)
  }
  function fetchBytes(file) {
    const cached = bytes.get(file)
    if (cached) {
      bytes.delete(file)
      bytes.set(file, cached)
      return Promise.resolve(cached)
    }
    if (downloads.has(file)) return downloads.get(file)
    if (cooling(file)) return Promise.reject(new Error('BGM retry pending'))
    const p = fetch(url(file), failures.has(file) ? { cache: 'reload' } : undefined).then(r => {
      if (!r.ok) throw new Error(file + ' ' + r.status)
      return r.arrayBuffer()
    }).then(data => {
      if (data.byteLength <= BYTE_LIMIT) {
        while (byteCount + data.byteLength > BYTE_LIMIT) evict(bytes.keys().next().value)
        bytes.set(file, data)
        byteCount += data.byteLength
      }
      return data
    }).catch(err => { failed(file); throw err }).finally(() => downloads.delete(file))
    downloads.set(file, p)
    return p
  }
  // 解碼中的工作另外去重。慢請求不佔用已解碼名額，失敗也不會刪掉後來的快取。
  const decoding = new Map()
  function remember(file, buffer) {
    mbufs.delete(file)
    mbufs.set(file, buffer)
    if (mbufs.size > MBUF_KEEP) {
      for (const key of mbufs.keys()) {
        if (key === cur?.file) continue
        mbufs.delete(key)
        break
      }
    }
    return buffer
  }
  function mbuf(file, loopAt) {
    if (mbufs.has(file)) return Promise.resolve(remember(file, mbufs.get(file)))
    if (decoding.has(file)) return decoding.get(file)
    // 解碼會移交 ArrayBuffer 的所有權，保留壓縮原檔供下次使用。
    const p = fetchBytes(file).then(async ab => {
      // 下載錯誤由 fetchBytes 計一次；只有解碼失敗才在這裡清掉壞檔。
      try { return await ctx().decodeAudioData(ab.slice(0)) }
      catch (err) { failed(file); throw err }
    }).then(b => {
      failures.delete(file)
      if (loopAt) smoothLoop(b, loopAt)
      return remember(file, b)
    }).finally(() => decoding.delete(file))
    decoding.set(file, p)
    return p
  }
  function smoothLoop(b, loopAt) {
    const end = Math.min(b.length, Math.round(loopAt * b.sampleRate))
    const n = Math.min(end >> 1, Math.round(.002 * b.sampleRate))
    for (let ch = 0; ch < b.numberOfChannels; ch++) {
      const pcm = b.getChannelData(ch)
      for (let i = 0; i < n; i++) {
        const gain = .5 - .5 * Math.cos(Math.PI * i / n)
        pcm[i] *= gain
        pcm[end - 1 - i] *= gain
      }
    }
  }
  // 按實際地區而非共用曲名選鄰區。換區時取消舊佇列，已發出的單首下載仍可共用。
  const neighbors = {
    艾柏城: ['meadow', 'salo'], 梅朵原: ['town', 'salo', 'mislin'],
    薩洛坡: ['meadow', 'town', 'mislin'], 迷斯林: ['meadow', 'salo', 'highland'],
    法倫谷: ['mislin', 'meadow', 'highland'], 界門谷: ['highland', 'meadow'],
    '葛雷高地・惠斯崖': ['mislin', 'salo', 'meadow'], 諾德水道: ['reed', 'highland', 'salo'],
    '瑞德灣・霍姆洲': ['east', 'meadow'], 貝洛池: ['reed', 'salo', 'highland'],
    波默園: ['meadow'], 克雷渡: ['reed', 'meadow'], 河口: ['meadow', 'east'],
  }
  let queue = [], warming = false, warmZone = '', candidateZone = '', candidateAt = 0
  async function prefetchMusic(name, first) {
    if (name === '艾柏河' || warmZone === name + first) return
    warmZone = name + first
    const adjacent = (neighbors[name] || []).map(id => id === 'town' && night() ? 'town_night' : id)
    queue = [...new Set([first, 'battle', 'battle2', 'elite', ...adjacent])]
    if (warming) return
    warming = true
    try {
      while (queue.length && musicOn() && !hidden) {
        const k = queue.shift(), f = MAP_TRACKS[k]?.file
        if (!f || cooling(f) || mbufs.has(f)) continue
        try {
          await fetchBytes(f)
          if (isBattle(k)) mbuf(f, MAP_TRACKS[k].loopAt).catch(() => {})
        } catch {}
      }
    } finally {
      if (queue.length) warmZone = ''
      warming = false
    }
  }

  // 12-21 22:12／22:19 製作人：曲名一律用英文，依各場景的氛圍命名（不是地名、不用中文）。
  // 12-21 21:50 製作人：播 BGM 時在右下 ♪ 左側秀出曲名。曲子真的開播才通知（rc:bgm，detail.title；停播時是空字串）
  let playingTitle = ''
  function nowPlaying(title) {
    if (title === playingTitle) return
    playingTitle = title
    try { dispatchEvent(new CustomEvent('rc:bgm', { detail: { title } })) } catch {}
  }
  const zoneHold = 1.3
  // cancelAndHoldAtTime 在上一段排程早已結束時，不一定會在「現在」插入控制點。
  // 少了這個起點，下一段淡出就從上次淡入結束時起算，曲子播得越久，切換瞬間掉得越多。
  function musicRamp(param, target, at, duration, incoming, cross) {
    const from = incoming ? 0 : param.value
    if (incoming) param.value = 0
    else if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(at)
    else param.cancelScheduledValues(at)
    param.setValueAtTime(from, at)
    // 區域曲用等功率交叉淡化。分段排進音訊時鐘，折返、開戰時可在中途接手。
    if (cross) for (let i = 1; i < 24; i++) {
      const t = i / 24
      const angle = t * Math.PI / 2
      const v = Math.hypot(from * Math.cos(angle), target * Math.sin(angle))
      param.linearRampToValueAtTime(v, at + duration * t)
    }
    param.linearRampToValueAtTime(target, at + duration)
  }
  const battleMusic = id => isBattle(id) || id === 'elite' || id === 'storm_boss' || id === 'mist_boss'
  const fallback = {
    town_night: ['town'], reed: ['east'], highland: ['salo'], mislin: ['salo'],
    storm_boss: ['elite', 'battle', 'battle2'], mist_boss: ['elite', 'battle', 'battle2'], elite: ['battle', 'battle2'],
    battle: ['battle2'], battle2: ['battle'],
  }
  // 一般交叉淡化只保留一個淡出來源。先排音量、到靜音才 stop，折返才能沿用同一個播放位置。
  let musicOut = null
  // 關音樂、劇情和戰鬥切換的短尾已排 stop，仍要計入區域曲上限。
  const tails = new Set()
  function finishTitle(seconds) {
    const done = handoff
    handoff = null
    if (done) done(seconds)
  }
  function retire(c, at, seconds) {
    if (!c) return
    if (seconds > 0) musicRamp(c.gain.gain, 0, at, seconds, false, false)
    c.until = at + seconds
    c.src.stop(c.until)
    if (seconds > 0) tails.add(c)
    else tails.delete(c)
  }
  function expire(at) {
    for (const c of tails) if (at >= c.until) tails.delete(c)
    // 淡出尾端才踩回原區時，跨區確認期間保留原播放位置。
    if (musicOut && at >= musicOut.until && musicOut.name !== want) {
      retire(musicOut, at, 0)
      musicOut = null
    }
  }
  function chooseTrack(id) {
    if (!cooling(MAP_TRACKS[id]?.file)) return id
    for (const alt of fallback[id] || []) if (!cooling(MAP_TRACKS[alt].file)) return alt
    // 沒有指定退路時，保留仍可用的環境音樂。首播或離戰不可卡在標題或戰鬥曲。
    if (cur && !battleMusic(cur.name) && !cur.finished) return cur.name
    const region = lastRegion === 'town' && night() ? 'town_night' : lastRegion
    for (const alt of [region, 'meadow']) if (!cooling(MAP_TRACKS[alt].file)) return alt
    return null
  }
  async function switchTo(requested) {
    if (!idx?.music) return
    const a = ctx()
    if (!a) return
    const M = idx.music
    const track = chooseTrack(requested)
    if (!track) { finishTitle(.6); return }
    const T = MAP_TRACKS[track] || M.tracks[track]
    if (!T || cur?.name === track) return
    const V = idx.volumes || {}
    const target = (V.master ?? 0.8) * (V.music ?? 0.5) * (T.gain || 1) * 0.8
    if (!musicGain) {
      musicGain = a.createGain()
      musicGain.connect(output(a))
    }
    if (pending?.track === track) return
    const request = pending = { track }
    let b
    try {
      b = musicOut?.name === track ? musicOut.src.buffer : await mbuf(T.file, T.loopAt)
    } catch {
      if (pending === request) {
        pending = null
        if (musicOn() && want === requested && !hidden && cooling(T.file)) return switchTo(requested)
      }
      return
    }
    if (pending !== request) return
    pending = null
    if (!musicOn() || want !== requested || hidden) return
    const at = a.currentTime
    expire(at)
    const old = cur
    const cross = !!old && !battleMusic(track) && !battleMusic(old.name) && !T.once && !old.finished
    const fade = battleMusic(track) ? .6 : battleMusic(old?.name) ? 1.5 : cross ? 2.4 : M.switchFade || 2.2
    const resume = cross && musicOut?.name === track
    if (musicOut && !resume) {
      // 第三區先用短尾收掉最舊的一首，下一次輪詢才起音。戰鬥則立即接管全部。
      if (cross) {
        if (musicOut.until > at + .08) {
          musicRamp(musicOut.gain.gain, 0, at, .08, false, false)
          musicOut.until = at + .08
        }
        return
      }
      retire(musicOut, at, Math.max(0, Math.min(fade, musicOut.until - at)))
      musicOut = null
    }
    if (battleMusic(track)) {
      for (const c of tails) if (c.until > at + fade) retire(c, at, fade)
    } else if (!resume && !T.once) {
      let active = old && old.src.loop && !battleMusic(old.name) ? 1 : 0
      for (const c of tails) if (c.src.loop && !battleMusic(c.name)) active++
      if (active >= 2) return
    }
    if (resume) {
      cur = musicOut
      musicOut = null
      musicRamp(cur.gain.gain, target, at, fade, false, true)
    } else {
      const s = a.createBufferSource(), g = a.createGain()
      const mine = { name: track, file: T.file, src: s, gain: g }
      s.buffer = remember(T.file, b)
      s.loop = !T.once
      s.onended = () => {
        tails.delete(mine)
        s.disconnect()
        g.disconnect()
        if (T.once && cur === mine) {
          if (story === track) story = null
          cur = null
          nowPlaying('')
          tick()
        }
      }
      s.loopStart = 0
      s.loopEnd = T.loopAt || b.duration
      musicRamp(g.gain, target, at, fade, true, cross)
      s.connect(g).connect(musicGain)
      s.start(at)
      cur = mine
    }
    if (cross) {
      musicRamp(old.gain.gain, 0, at, fade, false, true)
      old.until = at + fade
      musicOut = old
    } else retire(old, at, fade)
    lastPlay = { name: track, t: performance.now() }
    nowPlaying(T.title || '')
    // 短暫交戰可能在進曲等待或解碼時結束，實際開播才算一首。
    if (isBattle(track)) nextBattle = track === 'battle' ? 'battle2' : 'battle'
    finishTitle(fade)
  }

  function stopMusic() {
    story = null
    pending = null
    queue.length = 0
    warmZone = ''
    nowPlaying('')
    if (!cur && !musicOut) return
    const at = ctx()?.currentTime ?? 0
    retire(cur, at, .6)
    retire(musicOut, at, .6)
    cur = musicOut = null
  }

  // 每 100 毫秒檢查區域、交戰、開關，避免 0.3 秒的進曲緩衝被半秒輪詢拖長
  let started = false, handoff = null, story = null, lastPlay = null
  // 實際起音才輪替一般戰鬥曲。
  let nextBattle = 'battle'
  const isBattle = (n) => n === 'battle' || n === 'battle2'
  // ---------- 環境音 ----------
  // 12-17 21:00 製作人最後一批（ElevenLabs，各 20 秒）：城內播市集人聲（四段全用），城外播原野風（#1、#3、#4）。
  // 每段播完前 2.5 秒交叉淡化接下一段，隨機挑且不連續同一段：#4 的起風、市集裡較突出的人聲就不會每 20 秒同一點重複。
  // 後製：響度對齊音效庫原本的環境床（−26.4 LUFS）、高通 50～70 Hz（#4 低頻占 67%，免得蓋過配樂低音）。
  // 跟著音效開關（sfxOn），音量＝總音量 × ambient（0.6）× AMB_LEVEL（交戰再 × AMB_DUCK）。
  const AMB = {
    // 原野風加入 #1（Astra T166 建議）：只有兩段時「不連續同一段」等於 #3、#4 嚴格輪流，#4 的起風固定每 35 秒出現一次；三段隨機就沒有固定週期
    wind: [1, 3, 4].map(i => `~/sfx/amb_wind_${i}.mp3`),
    market: [1, 2, 3, 4].map(i => `~/sfx/amb_market_${i}.mp3`),
  }
  // 12-17 製作人問：遇到 BGM 怎麼處理？→ 同時播放，環境音墊在配樂底下。
  // 配樂實際響度約 −29 LUFS（檔案 −18.9 × 總音量 0.8 × 音樂 0.5 × 0.8），環境音 AMB_LEVEL 0.6 ≈ −37 LUFS，低約 8 dB：
  // 聽得到風和人聲當空間感，但不搶旋律；配樂曲間 1.5 秒空白、劇情停頓時由環境音補上，不會整個安靜。
  // 交戰時環境音再壓一半（約 −6 dB，1.5 秒滑過去），讓戰鬥曲和打擊聲在前面；脫戰後慢慢回來。
  const AMB_LEVEL = .6, AMB_XF = 2.5, AMB_DUCK = .5
  let amb = null, joining = null, fading = null, ambWant, ambSince = 0
  function ambLevel() {
    const V = idx.volumes || {}
    return (V.master ?? .8) * (V.ambient ?? .6) * AMB_LEVEL
  }
  function fadeGain(g, to, t, d) {
    if (g.gain.cancelAndHoldAtTime) g.gain.cancelAndHoldAtTime(t)
    else {
      const v = g.gain.value
      g.gain.cancelScheduledValues(t)
      g.gain.setValueAtTime(v, t)
    }
    g.gain.linearRampToValueAtTime(to, t + d)
  }
  function ambStop(fade) {
    const a = ctx()
    if (a && amb) {
      // 換區淡化的 2.5 秒內關音效，也要收掉上一區及其預排段落。
      function stopGroup(group, duration) {
        fadeGain(group.gain, 0, a.currentTime, duration)
        for (const s of group.sources) s.stop(a.currentTime + duration)
      }
      if (fading) stopGroup(fading, .08)
      stopGroup(amb, fade)
      fading = amb
    }
    amb = null
  }
  // 背景分頁計時器可能一分鐘才醒一次。用音訊時鐘預排超過一分鐘，
  // 同一條佇列只准一個解碼工作；分頁凍結太久時從現在淡入，不追播。
  async function ambNext(me, a) {
    if (me.loading || me.next > a.currentTime + 75 || me.retry > a.currentTime) return
    me.loading = true
    try {
      while ((amb === me || joining === me) && me.next <= a.currentTime + 75) {
        const choices = AMB[me.name].filter(f => f !== me.lastFile)
        const file = choices[Math.floor(Math.random() * choices.length)]
        const b = await buf(file)
        if (amb !== me && joining !== me) return
        if (joining === me && ambTarget() !== me.name) { me.gain.disconnect(); joining = null; return }
        if (b.duration <= 2 * AMB_XF) throw new Error(file)
        const t = Math.max(me.next, a.currentTime + .02)
        const s = a.createBufferSource(), g = a.createGain()
        s.buffer = b
        g.gain.setValueAtTime(0, t)
        g.gain.linearRampToValueAtTime(1, t + AMB_XF)
        g.gain.setValueAtTime(1, t + b.duration - AMB_XF)
        g.gain.linearRampToValueAtTime(0, t + b.duration)
        s.connect(g).connect(me.gain)
        s.onended = () => {
          s.disconnect()
          g.disconnect()
          me.sources.delete(s)
          if (!me.sources.size && me !== amb) me.gain.disconnect()
          if (!me.sources.size && fading === me) fading = null
        }
        s.start(t)
        // 先排好新區第一段，才淡出舊區。冷快取或重試期間仍有舊區墊底。
        if (joining === me) {
          ambStop(AMB_XF)
          amb = me
          joining = null
        }
        me.sources.add(s)
        me.lastFile = file
        me.next = t + b.duration - AMB_XF
      }
    } catch (err) {
      me.retry = a.currentTime + 3
      console.warn('環境音載入失敗，稍後重試', err)
    } finally { me.loading = false }
  }
  function ambTarget() {
    return started && effectsOn() ? (zoneTrack(zone()) === 'town' ? 'market' : 'wind') : null
  }
  function ambTick() {
    const want = ambTarget(), now = performance.now() / 1000
    if (want !== ambWant) {
      ambWant = want
      ambSince = now
      joining?.gain.disconnect()
      joining = null
    }
    if (!want) {
      if (amb) ambStop(.08)
      return
    }
    const a = ctx()
    if (!a) return
    const level = ambLevel() * (combat?.() ? AMB_DUCK : 1)
    if (amb) {
      // 新區還在解碼時，照常接續舊區並處理交戰音量。
      ambNext(amb, a)
      if (amb.level !== level) {
        amb.level = level
        fadeGain(amb.gain, level, a.currentTime, 1.5)
      }
      if (amb.name === want || now - ambSince < 2) return
    }
    if (!joining) {
      const gain = a.createGain()
      gain.connect(output(a))
      joining = { name: want, gain, next: 0, retry: 0, sources: new Set(), lastFile: null }
    }
    joining.gain.gain.value = joining.level = level
    ambNext(joining, a)
  }

  // 雨聲檔（ElevenLabs 做好後填入，例：['~/sfx/amb_rain_light_1.mp3']）
  // 12-18 14:36 小雨：製作人 ElevenLabs 第一版（原檔 −49 LUFS，響度拉到環境床 −26.4、高通 60 Hz）；只有一段，跟自己交叉淡化接續
  const RAIN = { light: ['~/sfx/amb_rain_light_1.mp3'], heavy: ['~/sfx/amb_rain_heavy_1.mp3', '~/sfx/amb_rain_heavy_2.mp3'] } // 大雨：製作人 ElevenLabs 第三版四段中挑最穩定的第 4、第 1 段（−26 LUFS）
  // ---------- 定點環境音（12-18）----------
  // 有位置的循環聲：走進半徑內才淡入，越近越大聲（距離比例的 1.6 次方，邊緣很淡、靠近才明顯）；離開半徑淡出後停掉、不佔解碼。
  // 鐵匠鋪打鐵（製作人 ElevenLabs #1，艾柏城布洛克的鋪子）、界門光縫的嗡鳴（#3，製作人偏好；界門谷北端光縫正下方）。
  // 音量跟環境音同一組設定（總音量 × ambient × AMB_LEVEL），交戰一樣壓低。座標是地圖座標（P.X、P.Y）。
  const SPOTS = [
    { name: 'smith', file: '~/sfx/amb_smith.mp3', x: 605.4, y: 285.7, r: 34, vol: 1.1 },
    { name: 'rift', file: '~/sfx/amb_rift.mp3', x: 925, y: 1092, r: 250, vol: 1.4 },
    // 12-18 艾柏河流水（製作人第二版提示詞四段；Claude 頻譜分析挑 #3、#4：低頻最多、汩汩起伏最明顯、高頻嘶聲最少，不像雨聲）。
    // 沒有固定位置：距離改用「離最近的水面多遠」（combat.js riverDist，每 0.4 秒在主角周圍取樣），站在河邊最清楚，離開 32 m 淡出。兩段隨機接、不連續同一段
    { name: 'river', files: [1, 2].map(i => `~/sfx/amb_river_${i}.mp3`), dist: () => riverDist(), r: 32, vol: 1.25 },
    // 12-18 天氣：雨聲（小雨、大雨兩層，依 RC_WEATHER.rain 交叉淡化）。沒有位置，k() 直接給 0～1；
    // 站到屋簷、橋下（Astra 的遮雨查詢）時雨聲轉悶、小一點，0.4 秒滑過去，屋外的雨仍聽得到。
    // 檔案等製作人用 ElevenLabs 做好再填進 RAIN；空的就不播（不會一直重試載入）。
    ...['light', 'heavy'].map(kind => ({ name: 'rain_' + kind, files: RAIN[kind], vol: kind === 'heavy' ? 1.5 : 1.1, muffle: () => shelter(),
      k: () => { const r = weather()?.rain || 0; return kind === 'light' ? Math.min(1, r / .3) * (1 - Math.max(0, (r - .5) / .5)) : Math.max(0, (r - .35) / .65) } })),
    // 12-18 17:15 暴風呼嘯（製作人 ElevenLabs，挑起伏最小的第 1、4 段，−27 LUFS）：只在風力 0.6 以上（主線 09 暴雨）才淡入；屋簷下也轉悶
    { name: 'storm_wind', files: ['~/sfx/amb_storm_wind_1.mp3', '~/sfx/amb_storm_wind_2.mp3'], vol: 1.3, muffle: () => shelter() * .7,
      k: () => Math.max(0, ((weather()?.wind?.strength || 0) - .6) / .4) },
  ]
  const SPOT_XF = 1.5
  async function spotNext(sp, a) {
    const { gain, sources } = sp
    if (sp.loading || sp.next > a.currentTime + 20 || sp.retry > a.currentTime) return
    sp.loading = true
    try {
      while (sp.gain === gain && !sp.leave && sp.next <= a.currentTime + 20) {
        // 只有一段時就接自己（濾掉上一段會變成空清單）
        const list = sp.files ? (sp.files.length > 1 ? sp.files.filter(f => f !== sp.last) : sp.files) : [sp.file]
        const file = list[Math.floor(Math.random() * list.length)]
        const b = await buf(file)
        if (sp.gain !== gain || sp.leave) return
        if (b.duration <= 2 * SPOT_XF) throw new Error(file)
        sp.last = file
        const t = Math.max(sp.next, a.currentTime + .02)
        const s = a.createBufferSource(), g = a.createGain()
        s.buffer = b
        g.gain.setValueAtTime(0, t)
        g.gain.linearRampToValueAtTime(1, t + SPOT_XF)
        g.gain.setValueAtTime(1, t + b.duration - SPOT_XF)
        g.gain.linearRampToValueAtTime(0, t + b.duration)
        s.connect(g).connect(gain)
        s.onended = () => {
          s.disconnect()
          g.disconnect()
          sources.delete(s)
          if (!sources.size && sp.gain !== gain) gain.disconnect()
        }
        s.start(t)
        sp.sources.add(s)
        sp.next = t + b.duration - SPOT_XF
      }
    } catch (err) {
      if (sp.gain === gain) sp.retry = a.currentTime + 3
      console.warn('定點環境音載入失敗，稍後重試', sp.name, err)
    } finally { if (sp.gain === gain) sp.loading = false }
  }
  function spotStop(sp, a, d) {
    if (!sp.gain) return
    const { gain, sources } = sp
    fadeGain(gain, 0, a.currentTime, d)
    for (const s of sources) s.stop(a.currentTime + d)
    if (!sources.size) gain.disconnect()
    const lp = sp.lp
    sp.lp = null
    if (lp) setTimeout(() => lp.disconnect(), d * 1000 + 60)
    sp.sources = null
    sp.leave = sp.loading = false
    sp.gain = null
  }
  function spotTick() {
    const a = ctx()
    if (!a) return
    const p = started && effectsOn() ? pos() : null
    const base = ambLevel() * (combat?.() ? AMB_DUCK : 1)
    for (const sp of SPOTS) {
      let k
      if (sp.k) k = p && sp.files.length ? sp.k() : 0
      else {
        const d = !p ? Infinity : sp.dist ? sp.dist() : Math.hypot((p.X ?? p[0]) - sp.x, (p.Y ?? p[1]) - sp.y)
        k = d < sp.r ? Math.pow(1 - d / sp.r, 1.6) : 0
      }
      if (!k) {
        // 邊界折返沿用淡出中的同一組，避免雙播。靜音不等下一輪計時器。
        if (!sp.gain) continue
        if (!p) spotStop(sp, a, .08)
        else if (!sp.leave) {
          sp.leave = a.currentTime + 1.2
          fadeGain(sp.gain, 0, a.currentTime, 1.2)
        } else if (a.currentTime >= sp.leave) spotStop(sp, a, 0)
        continue
      }
      if (!sp.gain) {
        sp.gain = a.createGain()
        sp.gain.gain.value = 0
        if (sp.muffle) {
          // 屋簷下：低通把雨聲變悶（屋外 16 kHz → 屋內 1.2 kHz）
          sp.lp = a.createBiquadFilter()
          sp.lp.type = 'lowpass'
          sp.lp.frequency.value = 16000
          sp.gain.connect(sp.lp).connect(output(a))
        } else sp.gain.connect(output(a))
        sp.sources = new Set()
        sp.level = sp.next = sp.retry = 0
      }
      let level = base * sp.vol * k
      if (sp.lp) {
        const m = Math.min(1, Math.max(0, sp.muffle() || 0))
        sp.lp.frequency.setTargetAtTime(16000 * Math.pow(1200 / 16000, m), a.currentTime, .15)
        level *= 1 - .45 * m
      }
      if (sp.leave || sp.level !== level) {
        if (sp.leave) fadeGain(sp.gain, sp.gain.gain.value, a.currentTime, 0)
        sp.gain.gain.setTargetAtTime(level, a.currentTime, .25)
        sp.level = level
        sp.leave = false
      }
      spotNext(sp, a)
    }
  }

  let enabled = false
  function syncEffects() {
    const on = !!effectsOn()
    if (!on && !enabled && !synth) return
    if (!on && enabled) {
      for (const key in requests) delete requests[key]
      for (const key in last) delete last[key]
      for (const key in live) silence(key, .08)
    }
    if (!on && synth) {
      synth.disconnect()
      synth = null
    }
    enabled = on
    if (started && idx) {
      ambTick()
      spotTick()
    }
  }
  globalThis.document?.addEventListener?.('visibilitychange', () => {
    hidden = document.hidden
    // 保留配樂的播放位置與劇情狀態，背景分頁切斷總輸出。
    if (bus) {
      bus.disconnect()
      if (!hidden) bus.connect(ctx().destination)
    }
    syncEffects()
  })
  function tick() {
    syncEffects()
    if (!started || !idx || hidden) return
    if (!musicOn()) {
      stopMusic()
      return
    }
    const M = idx.music
    // 小範圍地點曲（萊特岬）優先於大區域曲；換曲仍走同一套 zoneHold，不會在邊界來回切
    if (musicOut || tails.size) expire(ctx().currentTime)
    const name = zone(), zr = zoneTrack(name)
    if (zr) lastRegion = zr
    const region = zr ?? lastRegion
    // 城內交任時可能還有交戰計時，禁戰曲依實際區域判斷。
    const local = region === 'town' && night() ? 'town_night' : region
    const z = story || spot() || local
    // 鄰區預抓也需要跨區確認，否則在邊界來回會反覆下載兩邊的鄰區。
    const candidate = name + local
    const now = performance.now() / 1000
    if (candidateZone !== candidate) {
      candidateZone = candidate
      candidateAt = now
    }
    if (zr && warmZone !== candidate && (!warmZone || now - candidateAt + 1e-9 >= zoneHold))
      prefetchMusic(name, local)
    // 登場對峙結束後，夜鉤猞追來就算交戰，不必等玩家出招或受傷。
    const allowed = !(M.noCombatIn || []).includes(region)
    const boss = allowed && elite()
    // 12-21 第二幕：任務首領（主線 09 沼背獸）交戰時改播指定首領曲（storm_boss），延續與脫戰規則同菁英曲
    const bossName = (boss && bossTrack()) || 'elite'
    const keepElite = cur?.name === 'elite' || cur?.name === 'storm_boss' || cur?.name === 'mist_boss'
    // 只用追擊延續菁英戰，避免改變一般戰鬥曲的進場條件。
    const fight = allowed && (boss || combat() || (keepElite && pursued()))
    // 同場關開音樂時 cur 已清掉，仍沿用原本的戰曲。
    const current = cur?.name ?? want
    const battle = isBattle(current) ? current : nextBattle
    if (fight && story) {
      // 即使未滿進曲等待就脫戰，也不可讓已取消的結尾曲繼續占住播放器。
      if (cur?.name === story) cur.finished = true
      story = null
    }
    const t = fight ? (boss ? bossName : keepElite ? cur.name : battle) : z
    const fromFight = battleMusic(cur?.name)
    if (t !== want) {
      // 取消舊的交接資格，折返同一區也要重新等跨區時間。解碼工作仍可共用。
      pending = null
      // 脫戰緩衝從停止交戰算，期間過橋、跨區只改目的曲。
      if (!fromFight || fight || isBattle(want) || want === 'elite' || want === 'storm_boss' || want === 'mist_boss') lastSwitch = now
      want = t
      // 跨線就開始解碼，穩定進區才切。折返取消播放資格，快取與解碼中的工作可共用。
      if (cur && !fight && !fromFight && !story && MAP_TRACKS[t] && t !== cur.name && !cooling(MAP_TRACKS[t].file))
        mbuf(MAP_TRACKS[t].file, MAP_TRACKS[t].loopAt).catch(() => {})
    }
    // 區域切換先等一下（zoneHold），避免在邊界來回切；進入戰鬥較快（combatIn）
    // 12-17 23:10 製作人：反應要快。
    //   第一首（剛進遊戲、什麼都沒在播）不等；
    //   開戰 0.3 秒（交戰判定已改成「真的打起來」，不會被揮空劍誤觸，所以可以很快）；
    //   脫戰 2 秒（原 7 秒→3 秒→12-18 實測後再縮成 2 秒，加上交戰計時 2.5 秒，拔劍狀態離開戰鬥約 4.5 秒回區域曲）；已收劍（calm）就不等，直接淡回區域曲；
    //   跨區確認 1.3 秒，河面與橋沿用上岸前的區域曲。
    const hold = !cur || !fight && (story || cur?.finished) ? 0
      : fight ? .3
      : fromFight ? (calm() ? 0 : 2)
      : zoneHold
    if ((!cur || cur.name !== want) && now - lastSwitch + 1e-9 >= hold) switchTo(want)
  }
  setInterval(tick, 100)

  return {
    init, syncEffects,
    nowPlaying: () => playingTitle,
    // 完美閃避：0.04 秒內把其他聲音壓到 6 成、高頻收到 900 Hz，停 hold 秒，再 0.45 秒回復
    focus(hold = .25) {
      const a = ctx()
      if (!a || !world || !worldLp) return
      const t = a.currentTime, f = worldLp.frequency, g = world.gain, back = t + .04 + hold
      f.cancelScheduledValues(t); g.cancelScheduledValues(t)
      f.setValueAtTime(Math.max(900, f.value), t); f.exponentialRampToValueAtTime(900, t + .04)
      f.setValueAtTime(900, back); f.exponentialRampToValueAtTime(20000, back + .45)
      g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(.6, t + .04)
      g.setValueAtTime(.6, back); g.linearRampToValueAtTime(1, back + .45)
    },
    effectsOutput(a) {
      if (!synth) {
        synth = a.createGain()
        synth.connect(output(a))
      }
      return synth
    },
    // 測試用：定點環境音目前狀態
    spots: () => SPOTS.map(sp => ({ name: sp.name, on: !!sp.gain, gain: sp.gain ? +sp.gain.gain.value.toFixed(4) : 0, sources: sp.sources?.size || 0 })),
    // 動作試驗進場後才預解碼。直接沿用播放快取，不抽版本、不播放、不碰事件間隔。
    async prepareMotion() {
      for (const key of ['swordDraw', 'swing', 'beastHit', 'heroHit', 'heroRoll', 'heroBlock',
        'swing/strong', 'beastLeap', 'wolfBite', 'boarCharge', 'swordSheathe']) {
        if (!ready || !effectsOn() || !ctx()) return
        const cue = cues[key]
        if (!cue) continue
        await Promise.all((cue.pick || [cue]).map(part => part.file && buf(part.file).catch(() => {})))
      }
    },
    // 過場前預解碼單檔音效，不佔聲道、不觸發冷卻。失敗時由播放端重試。
    prepare(...events) {
      if (!ready || !effectsOn() || !ctx()) return
      for (const ev of events) {
        const file = cues[ev]?.file
        if (file) buf(file).catch(() => {})
      }
    },
    play,
    stop,
    // 劇情曲：story('ending') 播一次；途中進入戰鬥就改播戰鬥曲、劇情曲取消（脫戰回區域曲，不重播）
    story(name) { if (MAP_TRACKS[name]) story = name },
    get ready() {
      return ready
    },
    startMusic(onFirstTrack) {
      handoff = onFirstTrack
      started = true
      want = null
      tick()
    },
    // 載入畫面期間先抓第一首要播的區域曲（進遊戲就有音樂，不必等下載）
    preloadMusic(zoneName) { const id = zoneTrack(zoneName) || 'meadow'; fetchBytes(MAP_TRACKS[id === 'town' && night() ? 'town_night' : id].file).catch(() => {}) },
    // 測試用，分別回報壓縮檔位元組及保留的解碼曲數。
    get musicBytes() { return byteCount },
    get musicCached() { return mbufs.size },
    stopMusic,
    // 測試用：目前的環境音（'wind'／'market'／null）
    get ambience() { return amb?.name ?? null },
    // 測試用：目前與想要的曲目，以及最近一次真正開始播放的曲目和時間（performance.now 毫秒）
    get music() { return { cur: cur?.name ?? null, want, last: lastPlay } },
  }
}
