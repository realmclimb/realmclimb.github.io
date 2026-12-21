// 12-21 晝夜系統預覽版：關閉時不改光線（沒帶 ?daynight=1 什麼都不載入、不加燈、不包 WebSocket；正式站參數閘門會清掉參數），
// 打開後每幀套用→還原不會累積，劇情鎖定（權重 0）時完全是原本的光線，天空著色器保留 look.mjs 的錨點。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import T from 'three'
import { createDayNight, patchSky, patchHalo, patchClouds, MAX_LIGHTS } from '../../render/daynight.mjs'

const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
const mp = readFileSync(new URL('../../../mp/mp.js', import.meta.url), 'utf8')
const combat = readFileSync(new URL('../../combat/combat.js', import.meta.url), 'utf8')
const lookSrc = readFileSync(new URL('../../render/look.mjs', import.meta.url), 'utf8')

test('開關只認網址 ?daynight=1；沒開時不載入模組、不加點光源、不登記燈頭、不讀 Date 標頭', () => {
  const flag = html.match(/const DAYNIGHT=new URLSearchParams\(location\.search\)\.get\('daynight'\)==='1'/)
  assert.ok(flag, '開關只看 daynight=1')
  assert.equal(html.match(/import\('\.\/dev\/render\/daynight\.mjs'\)/g).length, 1)
  assert.ok(html.includes("if(DAYNIGHT)Promise.all([import('./dev/game/gametime.mjs'),import('./dev/render/daynight.mjs')])"), '模組只在開啟時載入')
  assert.ok(html.includes('if(DAYNIGHT)for(let i=0;i<3;i++){const l=new THREE.PointLight('), '點光源只在開啟時建立')
  assert.ok(html.includes('if(DAYNIGHT)got.A35.traverse('), '燈頭只在開啟時登記')
  assert.ok(html.includes("if(DAYNIGHT)RC_DATE=[r.headers.get('date'),Date.now()]") && combat.includes("if(DAYNIGHT)RC_DATE="), 'Date 標頭只在開啟時記')
  // 每幀的掛鉤：沒開時 DAYN／DAYNT 一直是 null，可選鏈直接跳過
  assert.ok(html.includes('let CLOUDB=null,WX=null,WXL=null,DAYN=null,DAYNT=null;'))
  assert.ok(html.includes('function frame(dt,t){DAYN?.restore();motion?.wildlife.restore();WXL?.restore();DAYNT?.(dt);'))
  assert.ok(html.includes('windPush(dt)}DAYN?.apply(dt);'))
  for (const m of html.matchAll(/\bDAYNT?\b(?![?A-Z_])/g)) {
    const ctx = html.slice(m.index - 40, m.index + 40)
    assert.ok(/DAYNT?=(null|R\.|dt=>)|DAYNT?\?|DAYN\.(tick|weight)|DAYNT\(0\)/.test(ctx), '只在開啟後才使用：' + ctx)
  }
  // 多人連線：沒開就不包 WebSocket（傳 undefined＝照舊用原生 WebSocket）
  assert.ok(mp.includes("if (/[?&]daynight=1(&|$)/.test(location.search)) try { const G = await import('../dev/game/gametime.mjs');"))
  assert.ok(mp.includes('    WebSocket: WS,'))
  assert.ok(/let WS;\n/.test(mp))
})

test('正式站：參數閘門把 daynight、gt 一起清掉（正式站自然是關閉）', () => {
  const gate = html.match(/<script id="rcParamGate">([\s\S]*?)<\/script>/)[1]
  const run = (host, search) => {
    let url = null
    new Function('location', 'history', gate)({ hostname: host, search, pathname: '/', hash: '' }, { state: null, replaceState: (_s, _t, u) => (url = u) })
    return url
  }
  assert.equal(run('realmclimb.pages.dev', '?daynight=1&gt=0'), '/')
  assert.equal(run('localhost', '?daynight=1&gt=0'), null, '本機照常可用')
})

test('不受影響的場景：第二幕（主線 05～09 進行中）、創角、首次進場、隱藏任務夜色演出、hold() 都鎖回原本光線', () => {
  const src = html.match(/const lock=\(\)=>\{[^\n]*?\}\};/)[0]
  const ACT2 = html.match(/ACT2=new Set\((\[[^\]]*\])\)/)[1]
  const make = ({ cc = false, trip = false, hold = [], free = false, dusk = false, quest = null, view = true } = {}) =>
    new Function('CCMODE', 'firstTrip', 'HOLD', 'free', 'document', 'window', `const ACT2=new Set(${ACT2});${src};return lock()`)(
      cc, trip, new Set(hold), free,
      { getElementById: (id) => (id === 'rcHidDusk' ? { classList: { contains: (c) => c === 'on' && dusk } } : null) },
      { __quest: view ? { view: () => ({ quest }) } : undefined },
    )
  for (const q of ['05', '06', '07', '08', '09']) assert.equal(make({ quest: q }), true, '第二幕 ' + q)
  for (const q of ['01', '02', '03', '04', null]) assert.equal(make({ quest: q }), false, '第一幕／沒有主線 ' + q)
  assert.equal(make({ view: false }), false, '任務模組還沒載入')
  assert.equal(make({ cc: true }), true, '創角')
  assert.equal(make({ trip: true }), true, '首次進場')
  assert.equal(make({ dusk: true }), true, '隱藏任務夜色演出')
  assert.equal(make({ hold: ['開場'] }), true, '之後的固定時段劇情用 hold()')
  // ?dnhold=0（只給預覽看效果）：第二幕也照樣有晝夜，但 hold() 仍然有效
  assert.equal(make({ quest: '07', free: true }), false)
  assert.equal(make({ hold: ['開場'], free: true }), true)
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
  assert.ok(r.lights.some((l) => l.intensity > 0), '最近的燈放點光源')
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

test('點光源上限：場景裡的燈再多，也只亮清單裡的幾盞（不新增、不投影）', () => {
  const r = rig()
  const many = Array.from({ length: 40 }, (_, i) => [i * 2, 3, 0, 1.85])
  const dn = createDayNight(T, { renderer: r.renderer, scene: r.scene, camera: r.camera, sun: r.sun, hemi: r.hemi, fog: r.fog, horizon: r.horizon, sky: r.sky, sunDir: r.sunDir, water: r.water, lights: r.lights, emitters: many })
  dn.tick(0, 1, false)
  dn.apply(1)
  assert.equal(r.scene.children.filter((o) => o.isPointLight).length, 0, '模組不自己加燈')
  assert.equal(r.lights.filter((l) => l.intensity > 0).length, 2)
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
