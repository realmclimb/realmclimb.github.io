// 惠斯崖瀑布。水的路線照地形算出來：從崖口衝出、落到半腰的石台，再分段翻進貝洛池。
// 三層水幕（底層貼崖、中層主水、外層散絲）＋落點水霧、飛沫與池面白沫。水絲貼圖做法在 dev/tools/waterfall
export const FALL = { lip: [555, 905], foot: [565, 885], top: 69, half: 9.5 }
const len = Math.hypot(FALL.foot[0] - FALL.lip[0], FALL.foot[1] - FALL.lip[1])
export const DIR = [(FALL.foot[0] - FALL.lip[0]) / len, (FALL.foot[1] - FALL.lip[1]) / len]
export const at = (s, o) => [FALL.lip[0] + DIR[0] * s - DIR[1] * o, FALL.lip[1] + DIR[1] * s + DIR[0] * o]

// 一條水流：衝出崖口後自由落下，碰到岩石就順著石面走，落到當地的水面為止。回傳 [沿程 s, 高度, 經過時間]
// surface(x,y)＝當地水面高度；半腰以上不看水面（崖口上方的河面也會查到水）
export function trace(ground, surface, o, speed, lift) {
  let s = -9, h = Math.max(FALL.top + 0.05, ground(...at(s, o)) + 0.1), v = speed, w = 0, t = 0
  const out = [[s, h, 0]], dt = 0.03
  for (let i = 0; i < 900; i++) {
    w -= 9.8 * dt
    s += v * dt
    t += dt
    h += w * dt
    const g = ground(...at(s, o)), top = s < 0 && g > FALL.top - 2.2 ? FALL.top + 0.05 : g + lift
    if (h <= top) {
      // 落在石面上：留住往前的速度，往下的速度換成順坡的速度
      const slope = (ground(...at(s + 0.4, o)) - g) / 0.4
      h = top
      v = Math.min(9, Math.max(s < 0 ? speed : 3.2, v * 0.93 + Math.max(0, -slope) * 1.6 * dt * 9))
      // 前面突然變陡時不會瞬間加速：往下的速度最多維持原本的，之後靠重力慢慢加
      w = Math.max(w, Math.min(0, slope * v))
    }
    const water = s > 12 && h < 12 ? surface(...at(s, o)) : -1e9
    if (h <= water + 0.02) { out.push([s, water, t]); break }
    out.push([s, h, t])
    if (s > 40) break
  }
  return out
}
// 半腰的石台本來是一條平線，水落上去像被橫切一刀。台面加高低不一的石塊、台口前後參差，水才會一股一股翻下去
export function ledge(ground) {
  return (x, y) => {
    const h = ground(x, y), s = (x - FALL.lip[0]) * DIR[0] + (y - FALL.lip[1]) * DIR[1], o = (y - FALL.lip[1]) * DIR[0] - (x - FALL.lip[0]) * DIR[1]
    if (s < 6 || s > 24) return h
    const calm = Math.min(1, Math.max(0, (9 - Math.abs(o)) / 2.5)) // 兩側收回原本的石面，水不會被墊到岸坡上
    const wave = Math.sin(o * 0.83 + 1.3) * 0.5 + Math.sin(o * 1.9 + 0.4) * 0.32 + Math.sin(o * 3.7) * 0.18
    const [bx, by] = at(s - 1.1 - wave * 1.1, o), far = ground(bx, by), base = far > h && far > 14 && far < 20 ? far : h
    return base > 14 && base < 20 ? base + calm * Math.max(0, 0.75 + wave * 1.5) * (1 - Math.min(1, Math.max(0, base - 18.5) / 1.5)) : base
  }
}
const lerp = (a, b, t) => a + (b - a) * t
// 每條水流依長度平均取 rows 個點，左右再抹平一次，水幕才不會有一條條的摺角
export function sheet(ground, surface, { half, cols, rows, speed, lift, seed }) {
  const lines = []
  for (let i = 0; i <= cols; i++) {
    const o = lerp(-half, half, i / cols)
    const jitter = Math.sin(o * 1.7 + seed) * 0.5 + Math.sin(o * 3.9 + seed * 2.3) * 0.3
    const raw = trace(ground, surface, o, speed * (1 + jitter * 0.12), lift), acc = [0]
    for (let k = 1; k < raw.length; k++) acc.push(acc[k - 1] + Math.hypot(raw[k][0] - raw[k - 1][0], raw[k][1] - raw[k - 1][1]))
    const line = []
    for (let j = 0, k = 1; j <= rows; j++) {
      const want = (acc[acc.length - 1] * j) / rows
      while (k < acc.length - 1 && acc[k] < want) k++
      const f = (want - acc[k - 1]) / Math.max(1e-6, acc[k] - acc[k - 1])
      line.push([0, 1, 2].map((c) => lerp(raw[k - 1][c], raw[k][c], Math.min(1, Math.max(0, f)))))
    }
    lines.push(line)
  }
  const pos = [], uv = [], data = [], index = []
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const o = lerp(-half, half, i / cols)
    let s = 0, h = 0, t = 0, sum = 0
    for (let d = -2; d <= 2; d++) {
      const p = lines[Math.min(cols, Math.max(0, i + d))][j], k = [1, 0.7, 0.3][Math.abs(d)]
      s += p[0] * k; h += p[1] * k; t += p[2] * k; sum += k
    }
    s /= sum; h /= sum; t /= sum
    const [X, Y] = at(s, o)
    h = Math.max(h, s < 0 && ground(X, Y) > FALL.top - 2.2 ? FALL.top + 0.05 : ground(X, Y) + lift * 0.6, s > 12 && h < 12 ? surface(X, Y) : -1e9)
    pos.push(X - 600, h, 550 - Y)
    uv.push(o, t)
    // 離左右邊多遠（公尺）、從頂到底的比例
    data.push(half - Math.abs(o), j / rows)
    if (i < cols && j < rows) { const a = j * (cols + 1) + i, b = a + cols + 1; index.push(a, b, a + 1, a + 1, b, b + 1) }
  }
  return { pos, uv, data, index, lines }
}
// 水花的位置：水流由陡急轉平的地方（石台、池面）
export function impacts(lines) {
  const hits = []
  for (const line of lines) for (let j = 3; j < line.length - 2; j++) {
    const [s, h] = line[j], up = line[j - 3], dn = line[j + 2]
    const before = (up[1] - h) / Math.max(0.05, s - up[0]), after = (h - dn[1]) / Math.max(0.05, dn[0] - s)
    if (before > 2.2 && after < 0.9) { hits.push([s, h, line]); j += 6 }
  }
  return hits
}

const COMMON = `uniform float uT,riverNight,uWc;uniform sampler2D tFall;uniform float uFar;`
const LIGHT = `
 vec3 lit(float white,float shade){
  vec3 deep=vec3(.10,.30,.34),body=vec3(.46,.68,.72),foam=vec3(.93,.97,.98);
  vec3 c=mix(mix(deep,body,smoothstep(0.,.45,white)),foam,smoothstep(.38,.95,white))*shade;
  return c*mix(vec3(1.),vec3(.19,.27,.39),riverNight)*(1.-.30*uWc);
 }`

export async function createWaterfall(T, scene, { ground: raw, waterAt, uniforms }) {
  // 地形是一格格的三角形，取附近最高處，岩角才不會戳破水幕
  const near = (x, y) => Math.max(raw(x, y), raw(x + 1.1, y), raw(x - 1.1, y), raw(x, y + 1.1), raw(x, y - 1.1))
  const ground = ledge(near)
  const tex = await new T.TextureLoader().loadAsync(new URL('./waterfall.webp', import.meta.url).href)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.anisotropy = 8
  tex.flipY = false
  const group = new T.Group(), shared = { ...uniforms, tFall: { value: tex }, uFar: { value: 1 } }
  group.name = 'waterfall'
  const materials = []
  const make = (extra, vertexShader, fragmentShader, opt = {}) => {
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: true, side: T.DoubleSide, uniforms: Object.assign(T.UniformsUtils.clone(T.UniformsLib.fog), shared, extra), vertexShader, fragmentShader, ...opt })
    materials.push(m)
    return m
  }
  const VS = `attribute vec2 edge;varying vec2 vUv,vE;varying vec3 vN,vP;
#include <fog_pars_vertex>
void main(){vUv=uv;vE=edge;vN=normal;vP=position;vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`
  // 花紋座標用「水走到這裡花了幾秒」：落得越快，水絲自然拉得越長，也不會看到貼圖等速往下捲
  const FS = `${COMMON}uniform vec3 uSun;uniform vec4 uLay;varying vec2 vUv,vE;varying vec3 vN,vP;
#include <fog_pars_fragment>
${LIGHT}
void main(){
 float a=vUv.y-uT;
 vec2 q=vec2(vUv.x/uLay.x+uLay.y,a*uLay.z+uLay.y*3.);
 float sway=(texture2D(tFall,vec2(vUv.x*.031,a*.19+uLay.y)).b-.5);
 vec4 n1=texture2D(tFall,q+vec2(sway*.10,0.)),n2=texture2D(tFall,q*vec2(2.3,1.63)+vec2(.37+sway*.12,.21));
 float clump=texture2D(tFall,vec2(vUv.x*.043+uLay.y,a*.33)).b;
 float silk=n1.r*.62+n2.r*.46;
 float speed=smoothstep(.02,.16,vE.y);                       // 崖口上還是一整片平水
 float low=smoothstep(.45,1.,vE.y);
 float d=silk*(.55+.75*clump)+.22*n1.g*(.4+low);
 // 兩側不是一刀切齊：越往下散得越開，邊緣咬成一絲一絲
 float rag=(texture2D(tFall,vec2(vUv.x*.09+uLay.y,a*.27)).r-.35)*3.4*speed;
 float side=smoothstep(0.,1.5+1.3*vE.y,vE.x+rag-.35);
 float thick=mix(.86,uLay.w,speed);
 float alpha=side*mix(.72+.28*silk,smoothstep(1.-thick-.16,1.-thick+.34,d+.18),speed);
 alpha*=smoothstep(0.,.05,vE.y)*smoothstep(0.,1.8,vE.x);           // 每層左右邊緣都收淡，不留一刀切的直邊
 if(uLay.w<.4)alpha*=smoothstep(.3,3.2,vE.x)*.85;               // 最外層散絲兩側收淡，不要像撕破的紙邊
 vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;
 vec3 bump=normalize(N+.55*vec3(n1.r-n2.r,0.,n2.r-.4));
 float shade=.72+.34*max(0.,dot(bump,normalize(uSun)))*(1.-.6*uWc)-.13*(1.-clump);
 float white=mix(.16+.5*silk,.04+1.08*d*(.62+.6*clump),speed)+.14*low;
 gl_FragColor=vec4(lit(white,shade),alpha*.97);
#include <fog_fragment>
}`
  const LAYERS = [
    { half: 8.0, cols: 36, rows: 96, speed: 2.6, lift: 0.35, seed: 1, lay: [9, 0.13, 0.42, 0.93], order: 1.5 },
    { half: 7.0, cols: 32, rows: 96, speed: 3.7, lift: 0.8, seed: 4, lay: [6.2, 0.57, 0.37, 0.56], order: 1.6 },
    { half: 8.6, cols: 36, rows: 84, speed: 4.5, lift: 1.25, seed: 8, lay: [11, 0.81, 0.33, 0.33], order: 1.7 },
  ]
  let core
  for (const L of LAYERS) {
    const r = sheet(ground, waterAt, L), g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(r.pos, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(r.uv, 2))
    g.setAttribute('edge', new T.Float32BufferAttribute(r.data, 2))
    g.setIndex(r.index)
    g.computeVertexNormals()
    const m = new T.Mesh(g, make({ uLay: { value: new T.Vector4(...L.lay) } }, VS, FS))
    m.renderOrder = L.order
    group.add(m)
    core ??= { ...r, L, g }
  }
  // 後製靠深度描邊：水幕中間要寫進深度，後面的岩石稜線才不會透出來
  let mask
  {
    const ix = [], { cols, rows } = core.L
    for (let j = 6; j < rows - 2; j++) for (let i = 7; i < cols - 7; i++) { const a = j * (cols + 1) + i, b = a + cols + 1; ix.push(a, b, a + 1, a + 1, b, b + 1) }
    const g = new T.BufferGeometry()
    g.setAttribute('position', core.g.attributes.position)
    g.setIndex(ix)
    const material = new T.MeshBasicMaterial({ colorWrite: false, transparent: true, side: T.DoubleSide }), m = (mask = new T.Mesh(g, material))
    materials.push(material)
    m.renderOrder = 1.8
    group.add(m)
  }
  // 水霧：一團團從落點往上翻、變大、散掉。全部在顯示卡上算，CPU 每幀不用動
  const hits = impacts(core.lines), rnd = ((n) => () => (n = (n * 16807) % 2147483647) / 2147483647)(91)
  const puffs = [], add = (s, o, h, size, rise, life, dense) => { const [X, Y] = at(s, o); puffs.push([X - 600, h, 550 - Y, size, rise, life, dense, rnd()]) }
  hits.forEach(([s, h], i) => {
    const o = (rnd() * 2 - 1) * FALL.half * 0.85, high = h > 12
    for (let k = 0; k < (high ? 5 : 2); k++) add(s + rnd() * 3 - 0.8, o + rnd() * 3 - 1.5, h + 0.2, (high ? 3.2 : 2.6) + rnd() * 2.4, (high ? 3.4 : 2.2) + rnd() * 2.4, 2.2 + rnd() * 2, 0.34 + rnd() * 0.22)
  })
  // 池面水霧從每條水流真正落水的地方冒出來
  const ends = core.lines.map((l, i) => [l[l.length - 1][0], ((i / core.L.cols) * 2 - 1) * core.L.half]), base = ends.reduce((a, e) => a + e[0], 0) / ends.length
  for (let i = 0; i < 34; i++) { const [s, o] = ends[Math.floor(rnd() * ends.length)], q = s - 0.6 + rnd() * 4, v = o + rnd() * 3 - 1.5; add(q, v, waterAt(...at(q, v)) + 0.25, 3 + rnd() * 3.5, 1.4 + rnd() * 2.4, 2.6 + rnd() * 2.6, 0.22 + rnd() * 0.2) }
  // 低檔取隔一顆的前半，使高處與落水處都有霧。切檔只變更繪製數。
  const ordered = puffs.filter((_, i) => i % 2 === 0).concat(puffs.filter((_, i) => i % 2))
  const outer = group.children[2], fogFade = { value: 1 }, foamFade = { value: 1 }
  const fade = (d, end, width) => {
    const t = Math.max(0, Math.min(1, (end - d) / width))
    return t * t * (3 - 2 * t)
  }
  const quad = new T.InstancedBufferGeometry()
  quad.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  quad.setIndex([0, 1, 2, 0, 2, 3])
  quad.setAttribute('spot', new T.InstancedBufferAttribute(new Float32Array(ordered.flatMap((p) => p.slice(0, 4))), 4))
  quad.setAttribute('move', new T.InstancedBufferAttribute(new Float32Array(ordered.flatMap((p) => p.slice(4))), 4))
  quad.instanceCount = puffs.length
  const mist = new T.Mesh(quad, make({ uFallFade: fogFade }, `attribute vec4 spot,move;uniform float uT;varying vec2 vUv;varying float vA;
#include <fog_pars_vertex>
void main(){float t=fract(uT/move.y+move.w),n=floor(uT/move.y+move.w),r=fract(sin(n*12.9+move.w*78.2)*437.5);
 vec3 c=spot.xyz+vec3((r-.5)*2.4+t*1.1,move.x*t*(1.4-.5*t),(fract(r*7.1)-.5)*2.4);float size=spot.w*(.45+.85*t),an=(r-.5)*1.8+t*.5;
 vec2 p=mat2(cos(an),sin(an),-sin(an),cos(an))*position.xy*size;vUv=(position.xy*.49+.5+vec2(floor(r*2.),floor(fract(r*5.3)*4.)))*vec2(.5,.25);
 vA=move.z*smoothstep(0.,.14,t)*pow(1.-t,1.4);vec4 mvPosition=viewMatrix*vec4(c,1.);vA*=smoothstep(2.,15.,-mvPosition.z);mvPosition.xy+=p;gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`.replace('attribute vec4 spot', 'attribute vec4 spot'), `${COMMON}uniform float uFallFade;varying vec2 vUv;varying float vA;
#include <fog_pars_fragment>
${LIGHT}
void main(){float d=texture2D(tFall,vUv).a;gl_FragColor=vec4(lit(.72+.28*d,.97),d*vA*uFallFade);
#include <fog_fragment>
}`))
  mist.frustumCulled = false
  mist.renderOrder = 3.2
  group.add(mist)
  // 水面白沫：落水處往外推的一圈圈碎沫。這段河面有坡度，每個點都貼著當地水面
  const foam = new T.PlaneGeometry(36, 30, 24, 20)
  foam.rotateX(-Math.PI / 2)
  const pan = new T.Mesh(foam, make({ uFallFade: foamFade }, `varying vec2 vUv;varying vec3 vW;
#include <fog_pars_vertex>
void main(){vUv=position.xz;vW=(modelMatrix*vec4(position,1.)).xyz;vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`, `${COMMON}uniform float uFallFade;uniform sampler2D tH;uniform vec4 uHT;uniform float uOK;varying vec2 vUv;varying vec3 vW;
#include <fog_pars_fragment>
${LIGHT}
void main(){
 float dep=1.;if(uOK>.5){vec2 D=vec2(vW.x+600.,550.-vW.z);dep=vW.y-texture2D(tH,vec2((D.x/uHT.x+.5)/uHT.y,(D.y/uHT.x+.5)/uHT.z)).r;}
 if(dep<.03)discard;
 vec2 p=vec2(vUv.x,vUv.y+9.);float r=length(p*vec2(.62,1.)),an=atan(p.x,p.y+3.);
 float w=texture2D(tFall,p*.045+vec2(0.,-uT*.05)).b-.5;
 vec2 q=vec2(an*1.6+w*.12,(r+w*2.2)*.10-uT*.16);
 float d=texture2D(tFall,q).g*.75+texture2D(tFall,q*vec2(2.,1.7)+.31).r*.55,near=1.-smoothstep(1.,17.,r+w*5.);
 float a=smoothstep(1.02-near*.95,1.42-near*.75,d+near*.42)*smoothstep(0.,.35,near);
 a*=1.-smoothstep(13.,17.5,abs(vUv.x));a*=smoothstep(-15.,-13.,vUv.y)*smoothstep(.03,.16,dep);
 float close=smoothstep(3.,22.,length(cameraPosition-vW));
 gl_FragColor=vec4(lit(.50+.36*d,mix(.80,.96,close)),a*mix(.62,.86,close)*uFallFade);
#include <fog_fragment>
}`))
  const [fx, fy] = at(base + 7, 0), turn = Math.atan2(DIR[0], -DIR[1])
  pan.position.set(fx - 600, 0, 550 - fy)
  pan.rotation.y = turn
  const spread = foam.attributes.position
  function settle() {
    // 白沫只鋪在池面：瀑布那一段的水面是陡的，跟著貼上去會變成一片片白斑黏在兩旁岩壁
    const pool = waterAt(pan.position.x + 2 * Math.sin(turn) + 600, 550 - (pan.position.z + 2 * Math.cos(turn)))
    for (let i = 0; i < spread.count; i++) {
      const x = spread.getX(i), z = spread.getZ(i), X = pan.position.x + x * Math.cos(turn) + z * Math.sin(turn), Z = pan.position.z - x * Math.sin(turn) + z * Math.cos(turn)
      const h = waterAt(X + 600, 550 - Z)
      spread.setY(i, h > -100 ? Math.min(h, pool > -100 ? pool + 0.7 : h) + 0.035 : (pool > -100 ? pool : 0) + 0.035) // 查不到水的角落也停在池面，不往下垂
    }
    spread.needsUpdate = true
  }
  settle()
  foam.computeBoundingSphere()
  pan.renderOrder = 2.4
  group.add(pan)
  scene.add(group)
  // 倒影裡只留兩層主水幕；水霧、白沫、散絲、遮罩不重畫
  const extra = [mist, pan, mask, group.children[2]]
  ;(scene.userData.noMirror ??= []).push(...extra)
  return {
    group, hits, base, puffs: puffs.length,
    settle, // 換潮時白沫重新貼水面（水流落點在不跟潮位的河段，不必重算）
    update(camera, low = false) {
      const d = Math.hypot(camera.position.x - pan.position.x, camera.position.z - pan.position.z)
      outer.visible = !low
      quad.instanceCount = low ? Math.ceil(puffs.length / 2) : puffs.length
      foamFade.value = fade(d, 260, 40)
      fogFade.value = fade(d, 420, 60)
      pan.visible = foamFade.value > 0
      mist.visible = fogFade.value > 0
    },
    dispose() { scene.remove(group); scene.userData.noMirror = scene.userData.noMirror.filter((o) => !extra.includes(o)); group.traverse((o) => o.geometry?.dispose()); materials.forEach((m) => m.dispose()); tex.dispose() },
  }
}
