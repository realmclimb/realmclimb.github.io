// 晝夜系統預設開啟，預覽站可用 ?daynight=0 關閉。
// 時間與各時刻的參數在 dev/game/gametime.mjs；這裡只把參數疊到現有光線上，作法跟天氣（weather.mjs 的 createWeatherLook）一樣：
//   每幀在光色模組（look）與天氣之後 apply，下一幀開始先 restore，不會和其他模組每幀寫的值累乘。
// 天空、燈頭材質、燈火光暈的著色器只在這裡加 uniform（錨點字串保留給 look.mjs），所以沒開晝夜時完全不動。
// 夜晚以「看得清楚」優先：月光、天光、曝光都有下限（NIGHT），燈火用既有燈頭模型自己的貼圖發光＋原本的光暈，點光源最多 MAX_LIGHTS 盞、不投影。
import { lookAt, NIGHT } from '../game/gametime.mjs'

export const MAX_LIGHTS = 2

// 在地形上取樣光斑高度，衰減由像素著色器平滑計算。所有燈共用一份幾何，只在新增燈時重建。
// X/Z 是 three 座標。高度另取地表，避免把光畫到牆頂或路人身上。
function groundPools(T, emitters, ground) {
  const pos = [], radial = [], indices = []
  const n = 6
  for (const [cx, , cz, size] of emitters) {
    const fire = size > 2.5
    const radius = fire ? 7.5 : 6.5
    const strength = fire ? 0.32 : 0.36
    const first = pos.length / 3
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const u = 2 * i / n - 1, v = 2 * j / n - 1
      const x = cx + radius * u, z = cz + radius * v
      const y = ground(x, z)
      pos.push(x, y + 0.095, z)
      radial.push(u, v, strength)
      if (i < n && j < n) {
        const k = first + j * (n + 1) + i, b = k + n + 1
        indices.push(k, b, k+1, k+1, b, b+1)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('radial', new T.Float32BufferAttribute(radial, 3))
  g.setIndex(indices)
  return g
}


// 天空球和雲帶共用一條平滑的地平線色帶。方向取連續的東側天光方位，
// 不跟著投影主光切換，不讀陰影圖或近景深度。陰雨時收掉暖光。
const duskLight = `
uniform vec4 dnDusk;
vec3 afterglow(vec3 c,vec3 ray,float clearSky){
 if(dnDusk.w<=0.)return c;
 float facing=max(0.,dot(ray,dnDusk.xyz));
 float f2=facing*facing;
 float belt=1.-smoothstep(.28,.92,max(0.,ray.y));
 float glow=dnDusk.w*clearSky*belt*(.30+.52*f2*f2*f2);
 return mix(c,vec3(1.,.805,.505),glow);
}
`

// 天空球：夜空漸層、月亮、星星、晨昏地平線暖光。太陽光暈改讀「真正的太陽方向」dnSun（主光在晨昏會抬高、在夜晚換成月光）。
export function patchSky(T, material) {
  let s = material.fragmentShader
  const parts = [
    ['uniform float wc,wf;', 'uniform float wc,wf;uniform vec4 dnS;uniform vec3 dnSun,dnG,dnT;' + duskLight],
    ['float s=max(dot(vP,sd),0.);', 'float s=max(dot(vP,dnSun),0.);'],
    [
      'gl_FragColor=vec4(c,1.);',
      `{float hh=max(vP.y,0.);
vec3 nz=mix(mix(vec3(.052,.072,.13),vec3(.008,.014,.04),pow(hh,.42)),vec3(.05,.058,.075),min(wc,1.));
vec2 a=normalize(vP.xz+1e-5),b=normalize(dnSun.xz+1e-5);
float g=pow(1.-hh,4.)*(.35+.65*pow(max(dot(a,b),0.),3.));
c=mix(c,c*dnT+dnG*g,dnS.y*(1.-.5*dnS.x));
c=mix(c,nz,dnS.x)+vec3(.55,.6,.75)*wf*(.4+.6*h)*dnS.x;
float clear=1.-min(wc,1.),ms=max(dot(normalize(vP),sd),0.);
c=afterglow(c,normalize(vP),clear);
c+=vec3(.78,.85,1.)*(smoothstep(.99955,.99975,ms)*1.4+pow(ms,60.)*.035)*dnS.w*clear;
vec3 q=floor(vP*360.);float r=fract(sin(dot(q,vec3(12.9898,78.233,37.719)))*43758.5453);
c+=vec3(.8,.86,1.)*step(.9972,r)*(r-.9972)*330.*dnS.z*smoothstep(.05,.3,vP.y)*clear;}
gl_FragColor=vec4(c,1.);`,
    ],
  ]
  for (const [a, b] of parts) {
    if (s.split(a).length !== 2) return false
    s = s.replace(a, b)
  }
  material.fragmentShader = s
  material.uniforms.dnDusk = { value: new T.Vector4(0, 0, 0, 0) }
  material.uniforms.dnS = { value: new T.Vector4() }
  material.uniforms.dnSun = { value: null }
  material.uniforms.dnG = { value: new T.Vector3(0.62, 0.27, 0.11) } // 地平線光暈（黃昏橘紅、黎明粉紫）
  material.uniforms.dnT = { value: new T.Vector3(1, 1, 1) } // 晨昏時整片天空的色偏
  material.needsUpdate = true
  return true
}

// 燈火光暈（look 的 landscape.mjs 建立）：夜晚加亮、看得更遠
export function patchHalo(material) {
  let s = material.vertexShader
  const a = 'power=(source.w>2.? .19:.095)*(1.-smoothstep(22.,80.,-v.z));'
  if (!s.includes(a)) return false
  material.vertexShader = s
    .replace('varying float power;', 'varying float power;uniform float dnL;')
    .replace(a, 'power=(source.w>2.? .19:.095)*(1.+2.4*dnL)*(1.-smoothstep(22.+50.*dnL,80.+260.*dnL,-v.z));')
  material.uniforms.dnL = { value: 0 }
  material.needsUpdate = true
  return true
}

// 雲帶（cloud_banks.mjs）不經過色調映射，曝光管不到：晨昏染暖、夜晚壓暗偏藍
export function patchClouds(T, material) {
  const s = material.fragmentShader
  const a = 'color*=1.-.36*rain;'
  if (s.split(a).length !== 2) return false
  material.fragmentShader = s
    .replace('uniform float live,', duskLight + 'uniform vec3 dnC;\nuniform float live,')
    .replace(a, a + 'color=afterglow(color*dnC,d,1.-overcast);')
  material.uniforms.dnDusk = { value: new T.Vector4(0, 0, 0, 0) }
  material.uniforms.dnC = { value: new T.Vector3(1, 1, 1) }
  material.needsUpdate = true
  return true
}

// 小地圖旁的時段圖示（index.html 只在開晝夜時插進 #mmT 後面）：單色線條、24 格、線寬 1.6，照能力值圖示的畫法
const art = (d) => `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path fill='none' stroke='black' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.6' d='${d}'/></svg>")`
export const CLOCK_ICONS = {
  day: ['#f9ce77', 'M12 8a4 4 0 1 0 .01 0M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8'],
  dusk: ['#ff9978', 'M2 19h20M6 19a6 6 0 0 1 12 0M12 3v6M9 6.5l3 3 3-3M4 13.5l1.5 1M20 13.5l-1.5 1'],
  night: ['#92bffb', 'M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10ZM18 3v3M16.5 4.5h3'],
  dawn: ['#d1acf8', 'M2 19h20M6 19a6 6 0 0 1 12 0M12 9V3M9 5.5l3-3 3 3M4 13.5l1.5 1M20 13.5l-1.5 1'],
}
export const CLOCK_CSS =
  '#rcGT{display:inline-flex;align-items:center;gap:4px;margin:0 6px;font:600 12px/1 "Noto Sans TC",sans-serif;font-variant-numeric:tabular-nums;letter-spacing:.5px;white-space:nowrap;color:inherit}' +
  '#rcGT i{flex:none;width:15px;height:15px;background:var(--gt-c);-webkit-mask:var(--gt-a) center/contain no-repeat;mask:var(--gt-a) center/contain no-repeat}' +
  Object.entries(CLOCK_ICONS).map(([p, [c, d]]) => `#rcGT[data-p=${p}]{--gt-c:${c};--gt-a:${art(d)}}`).join('')

export function createDayNight(T, { renderer, scene, camera, sun, hemi, fog, horizon, sky, sunDir, waterSun, water, lamps = [], lights = [], emitters = [], ground = () => 0 }) {
  const L = {}
  // 跟 index.html 原本的 SUNDIR 同一種算法（逐位相同），鎖定時可以完全還原
  const noon = new T.Vector3(-0.45, 0.75, 0.35).normalize()
  const dir = new T.Vector3(),
    real = new T.Vector3()
  const lampColor = new T.Color(...NIGHT.lamp)
  const fogTarget = new T.Color()
  const skyOk = sky ? patchSky(T, sky) : false
  const dusk = new T.Vector4()
  const skySun = new T.Vector3().copy(noon)
  if (skyOk) sky.uniforms.dnSun.value = skySun
  // 燈頭：用模型自己的底色貼圖當發光貼圖（亮的玻璃發光、深色鐵框幾乎不亮），白天發光色＝黑，畫面跟原本一樣。
  // 燈頭模型比這個模組晚載入，清單變長時才處理新加的
  let lampSeen = 0
  function prepLamps() {
    for (; lampSeen < lamps.length; lampSeen++) {
      const m = lamps[lampSeen]
      if (!m.emissive) continue
      if (!m.emissiveMap && m.map) {
        m.emissiveMap = m.map
        m.needsUpdate = true
      }
      m.emissive.setRGB(0, 0, 0)
    }
  }
  let halo = null,
    cloud = null,
    haloLook = 0
  const saved = {
    on: false, sun: 0, hemi: 0, exp: 0, water: 0, density: 0, haloVis: false,
    sunC: new T.Color(), hemiC: new T.Color(), groundC: new T.Color(), fogC: new T.Color(), hz: new T.Color(),
  }
  let k = 1, // 晝夜效果的權重（0＝原本的光線：劇情鎖定時慢慢退回）
    first = true
  const lerp = (v) => 1 + (v - 1) * k
  const spotAt = new T.Vector3()
  let spotOn = false
  for (const l of lights) {
    l.intensity = 0
    l.castShadow = false
  }

  // 主光方向：每變化約 0.35° 才更新一次（靜態灌木影子快取 shadow206 只在陰影鏡頭變動時重畫，避免每幀重畫）
  function setDir() {
    dir.set(L.dir[0], L.dir[1], L.dir[2]).lerp(noon, 1 - k).normalize()
    if (k === 0) dir.copy(noon)
    if (k === 0 ? !sunDir.equals(noon) : dir.dot(sunDir) < 0.99998) {
      sunDir.copy(dir)
      waterSun?.copy(dir)
    }
    real.set(L.sunDir[0], L.sunDir[1], L.sunDir[2]).lerp(noon, 1 - k).normalize()
    skySun.copy(real)
  }

  // 夜幕決定全部燈的亮度，不依玩家位置輪換。廣場營火固定補光給人物，另一盞給第二幕提示。
  let pool = null, poolCount = 0
  function placeLights(power) {
    if (poolCount !== emitters.length) {
      poolCount = emitters.length
      const g = groundPools(T, emitters, ground)
      if (pool) {
        pool.geometry.dispose()
        pool.geometry = g
      } else {
        const material = new T.ShaderMaterial({
          transparent: true, depthWrite: false, blending: T.AdditiveBlending,
          uniforms: { lit: { value: 0 }, density: { value: 0 } },
          vertexShader: `
            attribute vec3 radial;
            uniform float density;
            varying vec3 glow;
            void main(){
              vec4 p = modelViewMatrix * vec4(position, 1.);
              float h = p.z * density;
              glow = vec3(radial.xy, radial.z * exp(-h*h));
              gl_Position = projectionMatrix * p;
            }`,
          fragmentShader: `
            uniform float lit;
            varying vec3 glow;
            void main(){
              float a = max(0., 1. - dot(glow.xy, glow.xy));
              gl_FragColor = vec4(1., .53, .23, lit * glow.z * a*a*a);
            }`,
        })
        pool = new T.Mesh(g, material)
        pool.name = '街燈與營火地光'
        scene.add(pool)
      }
    }
    if (pool) {
      pool.visible = power > 0 && poolCount > 0
      pool.material.uniforms.lit.value = power
      pool.material.uniforms.density.value = fog.density
    }
    const camp = lights[1]
    if (camp?.userData.camp) camp.intensity = power * 1.75
    const l = lights[0]
    if (!l) return
    l.intensity = spotOn && camera.position.distanceToSquared(spotAt) < 3600 ? power * 1.6 : 0
    l.position.copy(spotAt)
    l.distance = 10
    l.color.setRGB(1, 0.86, 0.66)
    // 沒有劇情提示時，這盞借給自己手上的附魔武器：夜裡照亮身體和地面，白天只留一點暖光或冷光
    const blade = scene.userData.bladeLight
    if (!l.intensity && blade?.power > 0) {
      l.intensity = blade.power * (0.45 + 1.75 * power)
      l.position.copy(blade.at)
      l.distance = 6.5
      l.color.copy(blade.color)
    }
  }

  return {
    L,
    get weight() {
      return k
    },
    // 第二幕夜裡目前要互動的地點（three 座標 [x, y, z]，null＝沒有）：點光源優先分一盞給它
    spot(p) {
      spotOn = !!p
      if (p) spotAt.set(p[0], p[1], p[2])
    },
    // 每幀最先呼叫：算這一刻的參數、決定主光方向（要在主角與陰影鏡頭更新之前）。fast＝過場鎖定，0.8 秒淡回原光線
    tick(hour, dt, locked, fast = false) {
      lookAt(hour, L)
      const want = locked ? 0 : 1
      k += Math.max(-dt / (fast ? 0.8 : 3), Math.min(dt / 3, want - k))
      if (first) {
        k = want
        first = false
      }
      setDir()
    },
    restore() {
      if (!saved.on) return
      sun.intensity = saved.sun
      sun.color.copy(saved.sunC)
      hemi.intensity = saved.hemi
      hemi.color.copy(saved.hemiC)
      hemi.groundColor.copy(saved.groundC)
      fog.color.copy(saved.fogC)
      fog.density = saved.density
      horizon.copy(saved.hz)
      renderer.toneMappingExposure = saved.exp
      if (water) water.value = saved.water
      if (halo) halo.visible = saved.haloVis
      saved.on = false
    },
    // 在 look 與天氣之後呼叫
    apply(dt = 0, lift = 0) {
      if (saved.on) this.restore()
      // 光暈由 look 晚一點建立：找到才加 uniform（每 2 秒找一次）
      if ((!halo || !cloud) && (haloLook -= dt) <= 0) {
        haloLook = 2
        const h = !halo && scene.getObjectByName('燈火光暈')
        if (h && patchHalo(h.material)) halo = h
        const c = !cloud && scene.getObjectByName('雲帶')?.children[0]
        if (c?.material && patchClouds(T, c.material)) cloud = c
      }
      saved.on = true
      saved.sun = sun.intensity
      saved.hemi = hemi.intensity
      saved.exp = renderer.toneMappingExposure
      saved.water = water ? water.value : 0
      saved.density = fog.density
      saved.haloVis = halo ? halo.visible : false
      saved.sunC.copy(sun.color)
      saved.hemiC.copy(hemi.color)
      saved.groundC.copy(hemi.groundColor)
      saved.fogC.copy(fog.color)
      saved.hz.copy(horizon)
      const n = L.night * k,
        w = L.warm * k
      sun.intensity *= lerp(L.sun)
      sun.color.r *= lerp(L.sunColor[0])
      sun.color.g *= lerp(L.sunColor[1])
      sun.color.b *= lerp(L.sunColor[2])
      hemi.intensity *= lerp(L.hemi) * (1 + lift * n) // lift：沒有光線反彈的檔位，夜裡多給一點天光，腳下的路才看得見
      hemi.color.r *= lerp(L.hemiColor[0])
      hemi.color.g *= lerp(L.hemiColor[1])
      hemi.color.b *= lerp(L.hemiColor[2])
      hemi.groundColor.multiplyScalar(1 - 0.4 * n)
      fogTarget.setRGB(L.fogColor[0], L.fogColor[1], L.fogColor[2])
      fog.color.lerp(fogTarget, L.fogMix * k)
      horizon.lerp(fogTarget, L.fogMix * k)
      fog.density *= lerp(L.fogDensity) // 黎明晨霧
      renderer.toneMappingExposure *= lerp(L.exposure)
      if (water) water.value = Math.max(water.value, 0.7 * n)
      dusk.set(L.moonDir[0], L.moonDir[1], L.moonDir[2], L.afterglow * k)
      if (skyOk) {
        sky.uniforms.dnDusk.value.copy(dusk)
        sky.uniforms.dnS.value.set(n, w, L.stars * k, L.useMoon ? n : 0)
        sky.uniforms.dnG.value.set(L.skyGlow[0], L.skyGlow[1], L.skyGlow[2])
        sky.uniforms.dnT.value.set(L.skyTint[0], L.skyTint[1], L.skyTint[2])
      }
      if (cloud) {
        cloud.material.uniforms.dnDusk.value.copy(dusk)
        cloud.material.uniforms.dnC.value.set(
          lerp(L.cloudTint[0]) * (1 - 0.86 * n),
          lerp(L.cloudTint[1]) * (1 - 0.83 * n),
          lerp(L.cloudTint[2]) * (1 - 0.74 * n),
        )
      }
      const lit = L.lamps * k
      if (lamps.length !== lampSeen) prepLamps()
      for (const m of lamps) if (m.emissive) m.emissive.copy(lampColor).multiplyScalar(1.35 * lit)
      if (halo) {
        halo.material.uniforms.dnL.value = lit
        if (lit > 0.01) halo.visible = true
      }
      placeLights(lit)
    },
  }
}
