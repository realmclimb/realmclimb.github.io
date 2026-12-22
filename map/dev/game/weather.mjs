// 12-18 天氣系統（Claude 負責的部分）：排程、天氣參數、天空／光線／霧的混色、主線 09 暴雨疊加層、閃電事件。
// 製作人規則：天氣只改變畫面和聲音（晴、陰、河霧、雨、雷雨），不影響戰鬥，野獸感知完全不讀天氣。
// 唯一的玩法影響是主線 09 暴雨時的風推（在 index.html，條件見那邊的說明）。
// 畫面上的雨絲、遮雨、漣漪、地面濕潤、閃電電弧、植被受風由 Astra 的 weatherFX 讀 RC_WEATHER 畫出來。
//
// 共用狀態（與 Astra T186 約定）：同一個物件實例，每幀只改欄位，座標一律用地圖 X、Y。
//   kind cloud rain wet fog wind{x,y,strength,gust} flash lightning{id,x,y,h,time} seed time storyStorm

export const KINDS = ['clear', 'cloudy', 'mist', 'rain', 'storm']

// 每種天氣的目標值。storm 只給主線 09 疊加層用，一般排程不會出現。
export const TARGET = {
  clear: { cloud: 0.12, rain: 0, fog: 0, wind: 0.18 },
  cloudy: { cloud: 0.72, rain: 0, fog: 0.12, wind: 0.32 },
  mist: { cloud: 0.5, rain: 0, fog: 0.75, wind: 0.08 },
  rain: { cloud: 0.86, rain: 0.45, fog: 0.3, wind: 0.42 },
  storm: { cloud: 1, rain: 1, fog: 0.45, wind: 1 },
}

// 決定性亂數：同一個種子在每台電腦算出一樣的結果
export function rng(seed) {
  let s = seed >>> 0 || 1
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x297a2d39) >>> 0
    s ^= s >>> 13
    s = Math.imul(s, 0x5bd1e995) >>> 0
    return ((s ^ (s >>> 16)) >>> 0) / 4294967296
  }
}

const HOUR = 3600e3
// 比例：晴 70%、陰 10%、河霧 10%、小雨 10%（陰＋河霧＝製作人定的 20%）
const WEIGHTS = [
  ['clear', 0.7],
  ['cloudy', 0.1],
  ['mist', 0.1],
  ['rain', 0.1],
]
function pick(r) {
  let u = r()
  for (const [k, w] of WEIGHTS) if ((u -= w) < 0) return k
  return 'clear'
}

// UTC 每 60 分鐘一個區塊，固定種子切成四段（每段 10～20 分鐘、合計 60 分鐘）。
// 只看「現在」和「前一個區塊」，登入、重整、背景分頁回來都直接算得出來，不需要伺服器。
export function block(index, salt = 0x7e11) {
  const r = rng(index * 2654435761 + salt)
  // 四段長度：先各 10 分鐘，剩下 20 分鐘依亂數分配，再把超過 20 分鐘的部分挪給別段
  const w = [r(), r(), r(), r()],
    sum = w[0] + w[1] + w[2] + w[3]
  const len = w.map((v) => 10 + (20 * v) / sum)
  for (let pass = 0; pass < 4; pass++)
    for (let i = 0; i < 4; i++)
      if (len[i] > 20) {
        const extra = len[i] - 20
        len[i] = 20
        const j = len.indexOf(Math.min(...len))
        len[j] += extra
      }
  const segs = []
  let t = index * HOUR
  for (let i = 0; i < 4; i++) {
    const kind = pick(r)
    segs.push({ kind, start: t, end: t + len[i] * 60e3, seed: Math.floor(r() * 1e9) })
    t += len[i] * 60e3
  }
  segs[3].end = (index + 1) * HOUR // 浮點誤差歸到最後一段
  return segs
}

export function segmentAt(ms, salt) {
  const i = Math.floor(ms / HOUR)
  const segs = block(i, salt)
  for (let k = 0; k < 4; k++) if (ms < segs[k].end) return { seg: segs[k], prev: k ? segs[k - 1] : block(i - 1, salt)[3] }
  return { seg: segs[3], prev: segs[2] }
}

const SS = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// 過渡 90 秒，四段互相重疊（Astra T186 建議）：
//   0～30 秒 風先起、遠方雲變厚 → 20～55 秒 天變暗、霧變多 → 45～80 秒 雨開始 → 60～90 秒 地面濕、雨量穩定
// 變晴時倒過來：雨先停、再散霧、雲最後退；地面另外慢慢乾（wet 由 state 自己積分）
export const BLEND = 90e3
// mixInto 寫進既有物件（每幀用，不建新物件）；mix 是方便測試的版本
export function mixInto(out, from, to, elapsed) {
  const a = TARGET[from],
    b = TARGET[to]
  const s = elapsed / 1000
  let kw, kc, kf, kr
  if (b.cloud + b.rain >= a.cloud + a.rain) {
    kw = SS(0, 30, s)
    kc = SS(10, 55, s)
    kf = SS(20, 55, s)
    kr = SS(45, 80, s)
  } else {
    kr = SS(0, 35, s)
    kf = SS(20, 60, s)
    kc = SS(30, 90, s)
    kw = SS(40, 90, s)
  }
  out.cloud = a.cloud + (b.cloud - a.cloud) * kc
  out.rain = a.rain + (b.rain - a.rain) * kr
  out.fog = a.fog + (b.fog - a.fog) * kf
  out.wind = a.wind + (b.wind - a.wind) * kw
  return out
}
export const mix = (from, to, elapsed) => mixInto({}, from, to, elapsed)

// 排程在 ms（UTC 毫秒）的天氣參數（不含劇情疊加、不含濕潤積分）
export function scheduled(ms, salt) {
  const { seg, prev } = segmentAt(ms, salt)
  const v = mix(prev.kind, seg.kind, ms - seg.start)
  v.kind = seg.kind
  v.seed = seg.seed
  return v
}

// 狀態物件：每幀 tick(dt, now) 更新同一個實例
export function createWeather({ now = () => Date.now(), salt } = {}) {
  const W = {
    kind: 'clear',
    cloud: 0,
    rain: 0,
    wet: 0,
    fog: 0,
    wind: { x: 0.8, y: 0.6, strength: 0, gust: 0 },
    flash: 0,
    lightning: { id: 0, x: 0, y: 0, h: 0, time: 0 },
    seed: 0,
    time: 0,
    storyStorm: false,
  }
  let story = 0, // 主線 09 暴雨疊加層 0～1（平滑進出）
    storyOn = false,
    force = null, // 開發用：固定天氣
    nextBolt = 0,
    flashT = -1,
    first = true
  const listeners = new Set()
  const fx = rng(0x51a7)
  const base = { cloud: 0, rain: 0, fog: 0, wind: 0, kind: 'clear', seed: 0 }
  let cur = null // 目前所在的排程段（跨段才重算，每幀不建陣列）

  function tick(dt, player) {
    dt = Math.min(Math.max(dt, 0), 0.25)
    const ms = now()
    W.time += dt
    if (force) {
      Object.assign(base, TARGET[force])
      base.kind = force
      base.seed = 1
    } else {
      if (!cur || ms >= cur.seg.end || ms < cur.seg.start) cur = segmentAt(ms, salt)
      mixInto(base, cur.prev.kind, cur.seg.kind, ms - cur.seg.start)
      base.kind = cur.seg.kind
      base.seed = cur.seg.seed
    }
    // 劇情暴雨：進入 8 秒、離開 25 秒，平滑疊上去
    story = Math.min(1, Math.max(0, story + (storyOn ? dt / 8 : -dt / 25)))
    const S = TARGET.storm
    for (const key of ['cloud', 'rain', 'fog']) W[key] = base[key] + (S[key] - base[key]) * story
    W.wind.strength = base.wind + (S.wind - base.wind) * story
    W.kind = story > 0.5 ? 'storm' : base.kind
    W.seed = base.seed
    W.storyStorm = story > 0
    // 濕潤：下雨時約 60 秒濕透；雨停後 4 分鐘慢慢乾（陰天乾得比較慢）
    const dry = 1 / (240 * (1 + W.cloud))
    W.wet = first ? W.rain > 0.05 ? 1 : 0 : Math.min(1, Math.max(0, W.wet + (W.rain > 0.05 ? (dt / 60) * (0.4 + W.rain) : -dt * dry)))
    first = false
    // 風向緩慢旋轉、陣風
    const a = 0.65 + Math.sin(W.time * 0.013 + W.seed) * 0.5
    W.wind.x = Math.cos(a)
    W.wind.y = Math.sin(a)
    W.wind.gust = W.wind.strength * (0.5 + 0.5 * Math.sin(W.time * 0.9) * Math.sin(W.time * 0.37 + 1.3)) ** 2
    // 閃電：只有暴雨（雨量 0.7 以上），平均 9～22 秒一次，落在主角 120～600 m 外
    if (W.rain > 0.7 && player) {
      if (nextBolt <= 0) nextBolt = W.time + 4 + fx() * 10
      if (W.time >= nextBolt) {
        const ang = fx() * Math.PI * 2,
          d = 120 + fx() * 480
        const L = W.lightning
        L.id++
        L.x = player.X + Math.cos(ang) * d
        L.y = player.Y + Math.sin(ang) * d
        L.h = 0
        L.time = W.time
        flashT = 0
        nextBolt = W.time + 9 + fx() * 13
        for (const f of listeners) f(L, d)
      }
    } else nextBolt = 0
    // 照明閃光：亮一下、衰退、弱回閃
    if (flashT >= 0) {
      flashT += dt
      const t = flashT
      W.flash = t < 0.08 ? t / 0.08 : t < 0.35 ? 1 - (t - 0.08) / 0.27 * 0.85 : t < 0.42 ? 0.15 + (t - 0.35) * 6 : Math.max(0, 0.57 - (t - 0.42) * 1.6)
      if (t > 0.8) {
        flashT = -1
        W.flash = 0
      }
    }
    return W
  }

  return {
    W,
    tick,
    story(on) {
      storyOn = !!on
    },
    force(kind) {
      force = KINDS.includes(kind) ? kind : null
      if (kind === 'storm') storyOn = false
    },
    get forced() {
      return force
    },
    onBolt(f) {
      listeners.add(f)
      return () => listeners.delete(f)
    },
  }
}

// 把天氣混進天空、光線、霧。每幀在光色模組（look.mjs）更新之後呼叫 apply，下一幀開始前呼叫 restore，
// 不會和 look 每幀寫的值累乘。sky 是天空球的 ShaderMaterial（uniforms.wc 陰天、uniforms.wf 閃光）。
export function createWeatherLook(T, { renderer, sun, hemi, fog, horizon, sky, clouds, water }) {
  const gray = new T.Color(0x8d969c),
    fogGray = new T.Color(0x9aa3a8)
  // 上一幀改之前的值（預先配置，每幀不建新物件）
  const saved = { on: false, sun: 0, hemi: 0, density: 0, exp: 0, sunC: new T.Color(), hemiC: new T.Color(), fogC: new T.Color(), hz: new T.Color() }
  return {
    restore() {
      if (!saved.on) return
      sun.intensity = saved.sun
      sun.color.copy(saved.sunC)
      hemi.intensity = saved.hemi
      hemi.color.copy(saved.hemiC)
      fog.density = saved.density
      fog.color.copy(saved.fogC)
      horizon.copy(saved.hz)
      renderer.toneMappingExposure = saved.exp
      saved.on = false
    },
    // dark：0 白天、1 深夜。夜裡和黃昏本來就暗，陰雨只再壓一點點，路和野獸仍看得見。
    apply(W, dark = 0) {
      if (saved.on) this.restore()
      saved.on = true
      saved.sun = sun.intensity
      saved.hemi = hemi.intensity
      saved.density = fog.density
      saved.exp = renderer.toneMappingExposure
      saved.sunC.copy(sun.color)
      saved.hemiC.copy(hemi.color)
      saved.fogC.copy(fog.color)
      saved.hz.copy(horizon)
      const c = Math.max(0, W.cloud - 0.12) / 0.88 // 晴天的少量雲不改光線
      const cut = c * (1 - 0.8 * dark)
      sun.intensity *= 1 - 0.78 * cut
      sun.color.lerp(gray, 0.55 * c)
      hemi.intensity = hemi.intensity * (1 - 0.22 * cut + 0.45 * c * dark) + 0.9 * W.flash
      hemi.color.lerp(gray, 0.4 * c)
      fog.density *= 1 + 1.6 * W.fog + 0.9 * W.rain
      fog.color.lerp(fogGray, 0.7 * c + 0.3 * W.fog * (1 - c))
      horizon.lerp(fogGray, 0.7 * c + 0.3 * W.fog * (1 - c))
      renderer.toneMappingExposure *= 1 - 0.16 * cut + 0.14 * c * dark
      if (clouds) clouds.value = c
      if (water) water.value = c
      if (sky) {
        sky.uniforms.wc.value = 0.85 * c + 0.15 * W.rain // 下雨時天空整片蓋滿、再暗一點
        sky.uniforms.wf.value = W.flash
      }
    },
  }
}
