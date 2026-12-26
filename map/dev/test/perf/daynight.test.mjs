// 12-21 晝夜系統：0.17 起正式預設開啟（沒參數＝開啟）；預覽站、本機的 ?daynight=0 關閉時不改光線（什麼都不載入、不加燈、不包 WebSocket）；正式站參數閘門清掉參數＝一律開啟，
// 打開後每幀套用→還原不會累積，劇情鎖定（權重 0）時完全是原本的光線，天空著色器保留 look.mjs 的錨點。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import T from 'three'
import { lookAt } from '../../game/gametime.mjs'
import { createDayNight, patchSky, patchHalo, patchClouds, MAX_LIGHTS, CLOCK_ICONS, CLOCK_CSS } from '../../render/daynight.mjs'

const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
const mp = readFileSync(new URL('../../../mp/mp.js', import.meta.url), 'utf8')
const combat = readFileSync(new URL('../../combat/combat.js', import.meta.url), 'utf8')
const lookSrc = readFileSync(new URL('../../render/look.mjs', import.meta.url), 'utf8')

test('0.17 預設開啟：沒參數＝開啟晝夜，只有 ?daynight=0 關閉；關閉時不載入模組、不加點光源、不登記燈頭、不讀 Date 標頭', () => {
  const flag = html.match(/const DAYNIGHT=(new URLSearchParams\(location\.search\)\.get\('daynight'\)!=='0'),/)
  assert.ok(flag, '開關：沒參數＝開啟')
  const on = (search) => new Function('location', 'return ' + flag[1])({ search })
  for (const q of ['', '?daynight=1', '?gt=3', '?daynight=', '?daynight=true']) assert.equal(on(q), true, q)
  assert.equal(on('?daynight=0'), false)
  assert.equal(html.match(/import\('\.\/dev\/render\/daynight\.mjs'\)/g).length, 1)
  assert.ok(html.includes("if(DAYNIGHT)Promise.all([import('./dev/game/gametime.mjs'),import('./dev/render/daynight.mjs'),import('./dev/game/sky_clock.mjs')])"), '模組（含遊戲時鐘）只在開啟時載入')
  assert.ok(html.includes('if(DAYNIGHT)for(let i=0;i<2;i++){const l=new THREE.PointLight('), '點光源只在開啟時建立')
  assert.ok(html.includes('if(DAYNIGHT)got.A35.traverse('), '燈頭只在開啟時登記')
  assert.ok(html.includes("if(DAYNIGHT)RC_DATE=[r.headers.get('date'),Date.now()]") && combat.includes("if(DAYNIGHT)RC_DATE="), 'Date 標頭只在開啟時記')
  // 每幀的掛鉤：沒開時 DAYN／DAYNT 一直是 null，可選鏈直接跳過
  assert.ok(html.includes('let CLOUDB=null,WX=null,WXL=null,DAYN=null,DAYNT=null;'))
  assert.ok(html.includes('function frame(dt,t){DAYN?.restore();motion?.wildlife.restore();WXL?.restore();DAYNT?.(dt);'))
  assert.ok(html.includes('windPush(dt)}DAYN?.apply(dt,'))
  for (const m of html.matchAll(/\bDAYNT?\b(?![?A-Z_])/g)) {
    const ctx = html.slice(m.index - 40, m.index + 40)
    assert.ok(/DAYNT?=(null|R\.|dt=>)|DAYNT?\?|DAYN\.(tick|weight|spot)|DAYNT\(0\)|get clock\(\)\{return DAYN\}/.test(ctx), '只在開啟後才使用：' + ctx)
  }
  // 多人連線：沒開就不包 WebSocket（傳 undefined＝照舊用原生 WebSocket）
  assert.ok(mp.includes("if (!/[?&]daynight=0(&|$)/.test(location.search)) try { const G = await import('../dev/game/gametime.mjs');"))
  assert.ok(mp.includes('    WebSocket: WS,'))
  assert.ok(/let WS;\n/.test(mp))
})

test('正式站：參數閘門把 daynight、gt、dnhold 一起清掉＝參數無效，一律開啟晝夜；預覽站、本機照常可用', () => {
  const gate = html.match(/<script id="rcParamGate">([\s\S]*?)<\/script>/)[1]
  const run = (host, search) => {
    let url = null
    new Function('location', 'history', gate)({ hostname: host, search, pathname: '/', hash: '' }, { state: null, replaceState: (_s, _t, u) => (url = u) })
    return url
  }
  const all = '?daynight=1&gt=0&dnhold=0'
  assert.equal(run('realmclimb.pages.dev', '?daynight=1&gt=0'), '/')
  for (const host of ['realmclimb.pages.dev', 'realmclimb.github.io']) assert.equal(run(host, all), '/', host + ' 三個預覽參數都清掉')
  // 清掉之後，頁面讀到的網址就沒有 daynight=1（開關、?gt、?dnhold 都讀同一個 location.search）
  assert.equal(new URLSearchParams(run('realmclimb.pages.dev', all).split('?')[1] || '').get('daynight'), null)
  // 正式站想用 ?daynight=0 關掉也無效：清掉之後讀到的是空網址＝開啟
  const flag = html.match(/const DAYNIGHT=(new URLSearchParams\(location\.search\)\.get\('daynight'\)!=='0'),/)[1]
  const after = run('realmclimb.pages.dev', '?daynight=0&gt=0')
  assert.equal(after, '/')
  assert.equal(new Function('location', 'return ' + flag)({ search: '' }), true)
  assert.equal(run('preview.realmclimb.pages.dev', all), null, '預覽站照常可用')
  assert.equal(run('localhost', '?daynight=1&gt=0'), null, '本機照常可用')
  assert.equal(run('127.0.0.1', all), null, '本機照常可用')
})

test('不受影響的場景：創角、首次進場、隱藏任務夜色、hold() 鎖回原光線；第二幕只有暴雨和 2 秒以上的過場才鎖', () => {
  const src = html.match(/const lock=\(\)=>\{[^\n]*?\};/)[0]
  const make = ({ cc = false, trip = false, hold = [], free = false, dusk = false, a2 = false, storm = false, cine = null, light = null } = {}) =>
    new Function('ccLight', 'CCMODE', 'firstTrip', 'HOLD', 'free', 'document', 'window', 'A2', 'CINE', `${src};return lock()`)(
      light, cc, trip, new Set(hold), free,
      { getElementById: (id) => (id === 'rcHidDusk' ? { classList: { contains: (c) => c === 'on' && dusk } } : null) },
      { RC_WEATHER: { storyStorm: storm } },
      a2, cine ? { t: cine[0], dur: cine[1] } : { t: 0, dur: 0 },
    )
  assert.equal(make({ a2: true }), 0, '第二幕平常照晝夜走')
  assert.equal(make({ a2: true, storm: true }), 1, '主線 09 個人暴雨')
  assert.equal(make({ storm: true }), 1, '暴雨疊加層不管在哪一幕都鎖')
  assert.equal(make({ a2: true, cine: [0.3, 2.4] }), 2, '第二幕 2 秒以上的過場（快速淡回）')
  assert.equal(make({ a2: true, cine: [2.5, 2.4] }), 0, '過場結束')
  assert.equal(make({ a2: true, cine: [0.2, 1.2] }), 0, '信號板那種 1.2 秒的鏡頭轉向不算過場')
  assert.equal(make({ a2: false, cine: [0.3, 4.2] }), 0, '第一幕的鏡頭轉場照晝夜')
  assert.equal(make(), 0)
  assert.equal(make({ cc: true }), 1, '創角')
  assert.equal(make({ cc: true, light: { hour: 22 } }), 0, '創角時玩家自己切黃昏、夜晚')
  assert.equal(make({ cc: true, light: { hour: 22, out: true } }), 2, '進遊戲的轉場快速淡回')
  assert.equal(make({ trip: true }), 1, '首次進場')
  assert.equal(make({ dusk: true }), 1, '隱藏任務夜色演出')
  assert.equal(make({ hold: ['開場'] }), 1, '之後的固定時段劇情用 hold()')
  // ?dnhold=0（只給預覽看效果）：暴雨、過場也照樣有晝夜，但 hold() 仍然有效
  assert.equal(make({ a2: true, storm: true, free: true }), 0)
  assert.equal(make({ hold: ['開場'], free: true }), 1)
  // 第二幕判斷：任務在 05～09
  assert.deepEqual(JSON.parse(html.match(/ACT2=new Set\((\[[^\]]*\])\)/)[1].replace(/'/g, '"')), ['05', '06', '07', '08', '09'])
})

// 假的場景：只放晝夜會碰到的東西
function rig() {
  const renderer = { toneMappingExposure: 0.93 }
  const scene = new T.Scene()
  const sun = new T.DirectionalLight(0xfff0d6, 0.9)
  const hemi = new T.HemisphereLight(0xdfeeff, 0x5a4a34, 0.6)
  const fog = new T.FogExp2(0xcfe0ea, 0.005)
  const horizon = new T.Color(0xcfe0ea)
  const sunDir = new T.Vector3(-0.45, 0.75, 0.35).normalize()
  const sky = new T.ShaderMaterial({
    uniforms: { sd: { value: sunDir }, wc: { value: 0 }, wf: { value: 0 } },
    fragmentShader: html.match(/fragmentShader:'(varying vec3 vP;uniform vec3 sd;uniform float wc,wf;[^']*)'/)[1],
  })
  const camera = new T.PerspectiveCamera()
  const water = { value: 0.1 }
  const lamp = new T.MeshStandardMaterial({ map: new T.Texture() })
  const lights = [new T.PointLight(), new T.PointLight()]
  const snap = () => JSON.stringify([renderer.toneMappingExposure, sun.intensity, sun.color, hemi.intensity, hemi.color, hemi.groundColor, fog.color, fog.density, horizon, water.value, sunDir])
  return { renderer, scene, sun, hemi, fog, horizon, sunDir, sky, camera, water, lamp, lights, snap }
}
const make = (r) =>
  createDayNight(T, { renderer: r.renderer, scene: r.scene, camera: r.camera, sun: r.sun, hemi: r.hemi, fog: r.fog, horizon: r.horizon, sky: r.sky, sunDir: r.sunDir, waterSun: new T.Vector3(), water: r.water, lamps: [r.lamp], lights: r.lights, emitters: [[0, 3, 0, 1.85]] })

test('劇情鎖定（權重 0）：夜晚時刻也完全是原本的光線、太陽方向不動', () => {
  const r = rig()
  const before = r.snap()
  const dn = make(r)
  dn.tick(0, 1 / 30, true) // 午夜，但鎖定
  dn.apply(1 / 30)
  assert.equal(dn.weight, 0)
  assert.equal(r.snap(), before)
  assert.equal(r.sky.uniforms.dnS.value.x, 0)
  assert.ok(r.lamp.emissive.equals(new T.Color(0, 0, 0)), '燈頭不發光')
  for (const l of r.lights) assert.equal(l.intensity, 0)
})

test('正午：跟原本的光線一樣（晝夜打開、白天中段看起來就是現在的樣子）', () => {
  const r = rig()
  const before = r.snap()
  const dn = make(r)
  dn.tick(12, 1 / 30, false)
  dn.apply(1 / 30)
  assert.equal(dn.weight, 1)
  const a = JSON.parse(r.snap()),
    b = JSON.parse(before)
  // 太陽方向允許浮點誤差，其餘逐位相同
  assert.deepEqual(a.slice(0, 10), b.slice(0, 10))
  for (const k of ['x', 'y', 'z']) assert.ok(Math.abs(a[10][k] - b[10][k]) < 1e-9)
})

test('夜晚：每幀套用、還原不會累積（跑 300 幀後還原＝原值），而且真的變暗、偏藍、燈亮', () => {
  const r = rig()
  const before = r.snap()
  const dn = make(r)
  for (let i = 0; i < 300; i++) {
    dn.restore()
    dn.tick(0, 1 / 30, false)
    dn.apply(1 / 30)
  }
  assert.ok(r.renderer.toneMappingExposure < 0.93 * 0.7)
  assert.ok(r.sun.intensity < 0.9 * 0.5 && r.sun.intensity > 0.9 * 0.3, '月光有下限')
  assert.ok(r.sun.color.b > r.sun.color.r, '月光偏藍')
  assert.ok(r.lamp.emissive.r > 0.5, '燈頭發光')
  assert.equal(r.lamp.emissiveMap, r.lamp.map, '燈頭用模型自己的貼圖發光（不另做發光圖）')
  assert.ok(r.scene.getObjectByName('街燈與營火地光').visible)
  assert.ok(r.water.value >= 0.6)
  assert.ok(r.sunDir.y > 0.3, '主光換成月光，仍在天上')
  dn.restore()
  const after = JSON.parse(r.snap()),
    orig = JSON.parse(before)
  assert.deepEqual(after.slice(0, 10), orig.slice(0, 10), '還原後顏色、強度、霧、曝光都回到原值')
})

test('夜晚中途被劇情鎖定：3 秒後太陽方向逐位回到原本的方向、顏色回到原值', () => {
  const r = rig()
  const before = r.snap()
  const dn = make(r)
  for (let i = 0; i < 30; i++) {
    dn.restore()
    dn.tick(22, 1 / 30, false)
    dn.apply(1 / 30)
  }
  assert.ok(r.sunDir.y < 0.79, '夜晚換成月光方向')
  for (let i = 0; i < 120; i++) {
    dn.restore()
    dn.tick(22, 1 / 30, true)
    dn.apply(1 / 30)
  }
  assert.equal(dn.weight, 0)
  assert.equal(r.snap(), before)
})

test('解除鎖定時 3 秒內慢慢淡入（不會一格跳到夜晚）', () => {
  const r = rig()
  const dn = make(r)
  dn.tick(0, 1 / 30, true)
  dn.apply(1 / 30)
  const w = []
  for (let i = 0; i < 120; i++) {
    dn.restore()
    dn.tick(0, 1 / 30, false)
    dn.apply(1 / 30)
    w.push(dn.weight)
  }
  assert.ok(w[0] > 0 && w[0] < 0.02)
  assert.ok(Math.abs(w[89] - 1) < 1e-9 && w[85] < 1)
})

test('夜間所有街燈同時亮，移動不換燈，營火晚載入也合為一批', () => {
  const r = rig()
  const many = Array.from({ length: 40 }, (_, i) => [i * 2, 3, 0, 1.85])
  const dn = createDayNight(T, { renderer: r.renderer, scene: r.scene, camera: r.camera, sun: r.sun, hemi: r.hemi, fog: r.fog, horizon: r.horizon, sky: r.sky, sunDir: r.sunDir, water: r.water, lights: r.lights, emitters: many })
  dn.tick(0, 1, false)
  dn.apply(1)
  assert.equal(r.scene.children.filter((o) => o.isPointLight).length, 0, '模組不自己加燈')
  assert.ok(r.lights.every((l) => !l.intensity))
  const pool = r.scene.getObjectByName('街燈與營火地光')
  const g = pool.geometry, u = pool.material.uniforms
  const lit = u.lit.value
  assert.ok(pool.visible && lit > 0 && !pool.castShadow && !pool.material.depthWrite)
  const camp = r.lights[1]
  camp.position.set(1,2,3)
  camp.userData.camp = true
  const xs = new Set()
  const {position, radial} = g.attributes
  for(let i=0;i<position.count;i++) if(!radial.getX(i) && !radial.getY(i) && radial.getZ(i)>0) xs.add(position.getX(i))
  assert.ok(many.every(([x]) => xs.has(x)))
  assert.ok(g.index.count <= 3 * 72 * many.length)
  for (const x of [4, 26, 120, 800, -20]) {
    r.camera.position.x = x
    dn.apply(1)
    assert.equal(u.lit.value, lit)
    assert.equal(pool.geometry, g)
    assert.ok(camp.intensity > 0)
    assert.deepEqual(camp.position.toArray(), [1,2,3])
  }
  many.push([0,1,4,3.1])
  dn.apply(1)
  assert.equal(r.scene.children.filter(o => o.name === pool.name).length, 1)
  assert.equal(pool.geometry.attributes.position.count * 40, g.attributes.position.count * 41)
  dn.tick(12, 1, false)
  dn.apply(1)
  assert.equal(pool.visible, false)
  for (const l of r.lights) assert.equal(l.castShadow, false)
  assert.ok(MAX_LIGHTS <= 3)
  assert.equal((html.match(/new THREE\.PointLight\(/g) || []).length, 1, 'index.html 只有晝夜那一處建點光源')
})

test('著色器補丁保留 look.mjs 的錨點字串；對不上就不改（回傳 false）', () => {
  const r = rig()
  assert.equal(patchSky(T, r.sky), true)
  const fs = r.sky.fragmentShader
  for (const anchor of ["'c+=vec3(1.,.9,.7)'", "'if(vP.y<0.)c=vec3(.81,.88,.92);'"]) {
    assert.ok(lookSrc.includes(anchor), 'look.mjs 仍用這個錨點 ' + anchor)
    assert.ok(fs.includes(anchor.slice(1, -1)), '補丁後還在 ' + anchor)
  }
  assert.equal(fs.split('gl_FragColor=vec4(c,1.);').length, 2)
  assert.equal(patchSky(T, new T.ShaderMaterial({ fragmentShader: 'void main(){}', uniforms: {} })), false)
  assert.equal(patchHalo(new T.ShaderMaterial({ vertexShader: 'void main(){}', uniforms: {} })), false)
  assert.equal(patchClouds(T, new T.ShaderMaterial({ fragmentShader: 'void main(){}', uniforms: {} })), false)
  // 光暈、雲帶的錨點也還在原檔裡
  const land = readFileSync(new URL('../../render/landscape.mjs', import.meta.url), 'utf8')
  const clouds = readFileSync(new URL('../../render/cloud_banks.mjs', import.meta.url), 'utf8')
  assert.ok(land.includes('power=(source.w>2.? .19:.095)*(1.-smoothstep(22.,80.,-v.z));'))
  assert.ok(clouds.includes('color*=1.-.36*rain;') && clouds.includes('uniform float live,'))
})

test('第二幕過場鎖定淡得快（0.8 秒內回到原光線），結束後照樣 3 秒淡回晝夜', () => {
  const r = rig()
  const dn = make(r)
  dn.tick(0, 1 / 30, false)
  dn.apply(1 / 30)
  let n = 0
  while (dn.weight > 0 && n < 100) {
    dn.restore()
    dn.tick(0, 1 / 30, true, true)
    dn.apply(1 / 30)
    n++
  }
  assert.ok(n <= 25, '過場：' + n + ' 幀才回到原光線')
  for (let i = 0; i < 30; i++) {
    dn.restore()
    dn.tick(0, 1 / 30, false)
    dn.apply(1 / 30)
  }
  assert.ok(dn.weight > 0.3 && dn.weight < 0.4, '結束後慢慢淡回：' + dn.weight)
})

test('第二幕夜裡要互動的地點：60 m 內有專用提示燈，不借用街燈', () => {
  const r = rig()
  const emit = [[2, 3, 0, 1.85], [4, 3, 0, 1.85], [6, 3, 0, 1.85]]
  const lights = [new T.PointLight(), new T.PointLight(), new T.PointLight()]
  const dn2 = createDayNight(T, { renderer: r.renderer, scene: r.scene, camera: r.camera, sun: r.sun, hemi: r.hemi, fog: r.fog, horizon: r.horizon, sky: r.sky, sunDir: r.sunDir, water: r.water, lights, emitters: emit })
  dn2.spot([10, 2, -5])
  dn2.tick(0, 1, false)
  dn2.apply(1)
  assert.deepEqual(lights[0].position.toArray(), [10, 2, -5])
  assert.ok(lights[0].intensity > 0 && lights[0].distance < 15 && lights[0].color.b > 0.6)
  assert.ok(lights.slice(1).every(l => !l.intensity))
  // 太遠（> 60 m）就不分
  dn2.spot([500, 2, 0])
  dn2.apply(1)
  assert.ok(lights.every(l => !l.intensity))
  // 白天：點光源全關
  dn2.spot([10, 2, -5])
  dn2.tick(12, 1, false)
  dn2.apply(1)
  for (const l of lights) assert.equal(l.intensity, 0)
})

test('遊戲時鐘（12-21 製作人：改放右上、風格照血魔球）：只在開晝夜時建立，小地圖標題列不再放時刻', () => {
  const at = html.indexOf('SC.createSkyClock(document.body,()=>V)')
  // 12-22：時鐘跟著玩家看到的天色（V，主線 04 固定黃昏時不同於共用時刻 S）
  assert.ok(at > html.indexOf("if(DAYNIGHT)Promise.all([import('./dev/game/gametime.mjs')"))
  assert.ok(at < html.indexOf("}).catch(e=>console.warn('晝夜未載入'"))
  assert.ok(!html.includes("GTC.el.id='rcGT'") && !html.includes("getElementById('mmT')?.after("), '小地圖標題列不再插時刻')
  assert.ok(Object.keys(CLOCK_ICONS).length === 4 && CLOCK_CSS.length > 0)
})

test('黎明晨霧：霧變濃，每幀套用、還原不累積（300 幀後還原＝原值）', () => {
  const r = rig()
  const before = r.snap()
  const dn = make(r)
  for (let i = 0; i < 300; i++) {
    dn.restore()
    dn.tick(6.2, 1 / 30, false)
    dn.apply(1 / 30)
  }
  assert.ok(r.fog.density > 0.005 * 1.8, '晨霧 ' + r.fog.density)
  dn.restore()
  // 太陽方向是持續狀態（不每幀還原），其餘逐位回到原值
  assert.deepEqual(JSON.parse(r.snap()).slice(0, 10), JSON.parse(before).slice(0, 10))
})

test('黃昏餘暉跨越主光換手，雲帶和天空同時退場，入夜或劇情鎖定時歸零', () => {
  const r = rig()
  const bank = new T.Group()
  bank.name = '雲帶'
  const fs = readFileSync(new URL('../../render/cloud_banks.mjs', import.meta.url), 'utf8')
  const cloud = new T.ShaderMaterial({ fragmentShader: fs.slice(fs.indexOf('uniform float live,'), fs.indexOf('gl_FragColor=vec4(color,field.y);') + 40) })
  bank.add(new T.Mesh(new T.PlaneGeometry(), cloud))
  r.scene.add(bank)
  const dn = make(r)
  const sample = (hour, locked = false) => {
    dn.tick(hour, 3, locked)
    dn.apply(3)
    const sky = r.sky.uniforms.dnDusk.value
    assert.ok(sky.equals(cloud.uniforms.dnDusk.value))
    return sky.clone()
  }
  for (const h of [0, 5, 12, 17, 19.5, 23]) assert.equal(sample(h).w, 0)
  assert.ok(sample(17.5).w > 0)
  let prev = sample(18)
  assert.equal(dn.L.useMoon, false)
  for (let i = 1; i <= 30; i++) {
    const cur = sample(18 + i / 60)
    assert.ok(cur.clone().sub(prev).length() < .04)
    prev = cur
  }
  assert.equal(dn.L.useMoon, true)
  assert.equal(prev.w, 1)
  assert.equal(sample(19.05).w, 1)
  assert.ok(sample(19 + 20 / 60).w > .5)
  assert.equal(sample(18.5, true).w, 0)
})

test('22:00 月面跨過天空球三角形內部時仍能達到亮度門檻', () => {
  const sky = rig().sky
  assert.equal(patchSky(T, sky), true)
  // 對準月心的視線。三角面內插的單位向量等於射線打中單位球網格的交點。
  const dir = new T.Vector3().fromArray(lookAt(22).dir)
  const dome = new T.Mesh(new T.SphereGeometry(1, 32, 16), new T.MeshBasicMaterial({side:T.BackSide}))
  const [{point}] = new T.Raycaster(new T.Vector3(), dir).intersectObject(dome)
  assert.ok(point.dot(dir) < 0.99955, '先重現舊月心暗到完全透明')
  assert.match(sky.fragmentShader, /ms=max\(dot\(normalize\(vP\),sd\)/)
  assert.ok(point.normalize().dot(dir) > 0.99975)
})
