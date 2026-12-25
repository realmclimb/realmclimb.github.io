import {sheet020} from './fx_plane020.mjs'
// 流影步的特效：滑過去的路上留下人形殘影、兩道跟著刀尖的低流光、收勢時沿路兩側各一道長刀光。由 fx_skill020.mjs 建立與推進。
// 殘影是主角當下的姿勢：網格共用原本那一份，只把骨頭矩陣抄一份凍住，不在 CPU 上算頂點。
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
export const FLOW = { hot: 0xfff1f4, body: 0xff4a92, deep: 0x5c1266, ghosts: [2, 3, 4, 5, 6], reach: 4 } // 交叉斬是正紅，這招偏桃紅帶紫，同一家族
const TRACE = 72, SUB = 3, BLADE_LIFE = [0.26, 0.30, 0.36, 0.44, 0.54]

const GHOST_V = `
#include <common>
#include <skinning_pars_vertex>
uniform vec3 dir;uniform float smear,seed;varying vec3 n,w,e;
void main(){
  #include <skinbase_vertex>
  vec3 transformed=position,objectNormal=normal;
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec4 q=modelMatrix*vec4(transformed,1.);n=normalize(mat3(modelMatrix)*objectNormal);
  q.xyz-=dir*max(0.,-dot(n,dir))*smear;
  w=q.xyz;e=cameraPosition-q.xyz;gl_Position=projectionMatrix*viewMatrix*q;
}`
const ghostF = (noise) => noise + `
uniform vec3 hot,body,deep,dir,me;uniform float age,power,day,apart,secondary,neckY;varying vec3 n,w,e;
void main(){
  float far=max(.001,length(e)), rim=1.-abs(dot(normalize(n),e/far));
  float line=smoothstep(.22,.60,abs(dot(e/far,dir)));
  // 斜視時隔一個樣本留空，正側仍保留六道。整體減淡，不用噪聲打洞。
  float head=smoothstep(neckY-.04,neckY+.16,w.y);
  float edge=smoothstep(.23,.78,rim);
  float cloth=.5+.5*dot(normalize(n),normalize(vec3(.55,.8,-.28)));
  float a=power*apart*(1.-smoothstep(.32,.97,age))*smoothstep(.85,1.95,far);
  a*=mix(1.,1.-line,secondary)*mix(.76+.19*edge,.31+.23*edge,head);
  // 畫面上正好疊在本人身上的那一塊讓開（量視線離本人多遠），從背後看主角永遠是清楚的
  vec3 look=-e/far,to=me+vec3(0.,.72,0.)-cameraPosition,gap=cross(look,to);gap=cross(gap,look);if(length(to)>far)a*=mix(.32,1.,smoothstep(.22,.53,length(gap*vec3(1.,.52,1.)))); // 靠近鏡頭、還貼著本人的都淡掉
  if(a<.012)discard;
  vec3 c=mix(deep,body,.26+.50*cloth);
  #ifdef BLADE
    edge=max(edge,.84);
    a=min(1.,a*1.5);
  #endif
  c=mix(c,hot,mix(.88,.46,head)*edge);
  gl_FragColor=vec4(c*a,a);
}`
// 刀尖走過的流光：寬度方向永遠轉向鏡頭，從背後看也不會只剩一條線
const WAKE_V = `
attribute vec3 run;varying vec2 v;uniform float wide;
void main(){v=uv;vec3 eye=normalize(cameraPosition-position),side=cross(run,eye);side/=max(.15,length(side));
  float lens=pow(max(0.,1.-uv.y),.55)*smoothstep(-.06,.26,uv.y);gl_Position=projectionMatrix*viewMatrix*vec4(position+side*(uv.x-.5)*wide*(.22+.78*lens),1.);}`
const wakeF = (noise) => noise + `
uniform vec3 hot,body,deep;uniform float seed,power;varying vec2 v;
void main(){
  float x=(v.x-.5)*2.,d=abs(x),t=v.y,silk=.6*noise(vec2(x*12.+seed,t*3.))+.4*noise(vec2(x*31.,t*8.+seed));
  #ifdef FINE
  silk=clamp(silk*(.40+1.15*noise(vec2(x*90.+seed*3.,t*15.))),0.,1.);
  #endif
  float core=exp(-pow(d*mix(7.,15.,t),2.)),sheet=(1.-smoothstep(.15+.8*silk*(1.-.5*t),.40+.75*silk*(1.-.5*t),d))*(.25+.85*silk),live=pow(max(0.,1.-t),1.2);
  vec3 c=mix(mix(deep,body,smoothstep(.05,.65,sheet+.3*core)),hot,clamp(core*1.15*(1.-.6*t),0.,1.));float a=power*live*clamp(core*1.1+sheet*.75,0.,1.);
  gl_FragColor=vec4(c*a*(1.+.35*core),a*.90);
}`
// 路兩側貼著草面的風幕（超高以上）：上下都沒有邊線，一縷縷往後流
const VEIL_V = 'varying vec2 v;attribute float along;varying float s;void main(){v=uv;s=along;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}'
const veilF = (noise) => noise + `
uniform vec3 hot,body,deep;uniform float seed,power;varying vec2 v;varying float s;
void main(){
  float h=v.x,t=v.y,lean=s-h*.55,gust=.6*noise(vec2(h*7.+seed,lean*1.4+t*2.))+.4*noise(vec2(h*23.,lean*3.6+seed+t*3.)),hair=noise(vec2(h*64.+seed,lean*2.));
  float a=power*pow(max(0.,1.-t),1.3)*smoothstep(0.,.10,t)*smoothstep(.36,.80,gust*(.65+.6*hair)+.10*(1.-h))*smoothstep(0.,.16,h)*(1.-smoothstep(.50,1.,h+.3*(gust-.5)));
  vec3 c=mix(mix(deep,body,gust),hot,.45*hair*(1.-t));gl_FragColor=vec4(c*a,a*.85);
}`

// 收勢的長刀光：一筆刷過去的顏料。頭在主角這端最寬，尾巴拖細、分岔成幾縷，再由尾往頭收掉；不是一根等寬的光管
const CUT_V = `
uniform vec3 mid,up,fwd;uniform float radius,tall,wide,from,to;varying vec2 v;varying float turn;
void main(){v=uv;float a=mix(from,to,uv.x),lens=pow(uv.x,.85)*pow(max(0.,1.-pow(uv.x,5.)),.6)*1.35;
  vec3 c=mid+up*(sin(a)*tall)+fwd*(cos(a)*radius),run=normalize(up*(cos(a)*tall)-fwd*(sin(a)*radius)),eye=normalize(cameraPosition-c),side=cross(run,eye);float l=length(side);side/=max(.12,l);turn=smoothstep(.01,.10,l);
  c+=side*(uv.y-.5)*wide*(.05+.95*lens)*mix(.3,1.,turn);vec4 p=viewMatrix*vec4(c,1.);gl_Position=projectionMatrix*p;vec4 near=projectionMatrix*vec4(p.xy,min(p.z+.5,-.3),1.);gl_Position.z=near.z/near.w*gl_Position.w;}`
const cutF = (noise) => noise + `
uniform vec3 hot,body,deep;uniform float age,sweep,fade,seed;varying vec2 v;varying float turn;
void main(){
  float s=v.x,x=(v.y-.5)*2.,wave=.22*(noise(vec2(s*5.+seed,2.))-.5)*(1.-s),y=x+wave,d=abs(y);
  // 三、四縷顏料：每縷位置、粗細、起點都不同，越往尾越散開
  float strands=0.,edge=0.;for(int i=0;i<5;i++){float k=float(i),o=(hash(vec2(k,seed))-.5)*1.25*(1.05-.55*s),b=hash(vec2(k,seed+4.)),w=mix(.05,.20,b)*(.35+.65*s),on=smoothstep(.02+.42*b,.16+.42*b,s);
    float q=exp(-pow((y-o)/w,2.))*on;strands=max(strands,q*(.55+.45*b));edge+=q*.35;}
  float silk=.55*noise(vec2(y*15.+seed,s*9.-age*7.))+.45*noise(vec2(y*38.,s*21.-age*11.+seed));
  #ifdef FINE
  silk=clamp(silk*(.42+1.12*noise(vec2(y*120.+seed*3.,s*44.-age*20.))),0.,1.);
  #endif
  float swell=.45+.95*noise(vec2(s*11.+seed,7.)),core=exp(-pow((d+.10*(noise(vec2(s*26.,y*6.+seed))-.5))*mix(8.5,15.,fade)/((.30+.70*s)*swell),2.))*smoothstep(.12,.55,s)*(.45+.75*silk),wash=(1.-smoothstep(.30,.95,d+.35*(silk-.5)))*(.12+.55*silk)*smoothstep(0.,.35,s);
  float head=1.-smoothstep(sweep-.06,sweep+.005,s),tail=smoothstep(fade*1.18-.22,fade*1.18,s+.30*(silk-.5)); // 由尾往頭收
  float m=clamp(core*.95+strands*(.40+.75*silk)+wash,0.,1.);vec3 c=mix(deep,body,clamp(.25+.95*m+.3*(silk-.5),0.,1.));c=mix(c,hot,clamp(core*1.05*(1.-.5*fade),0.,1.));
  float a=m*head*tail*turn*(1.-smoothstep(.72,1.,fade));gl_FragColor=vec4(c*a*(1.+.30*core),a*.90);
}`

/* ctx：fx_skill020.mjs 裡的工具（paint 材質、add 網格、spark、puff、later 晚點做、height）｜body() 主角的根節點，拿來抄殘影；沒有就只有刀光
   set(名稱, 值) 換掉共用的 lamp／haze／blast｜day 1 白天 0 夜裡 */
export function createFlow({ T, group, paint, add, tier, noise, spark, puff, later, height, rand, body, set, day }) {
  const low = tier === 0, rich = tier >= 3, top = tier >= 4, V = () => new T.Vector3(), C = (h) => new T.Color(h), fine = tier >= 2 ? { FINE: 1 } : {}
  const tone = () => ({ hot: { value: C(FLOW.hot) }, body: { value: C(FLOW.body) }, deep: { value: C(FLOW.deep) } }), ROSE = C(FLOW.body), PALE = C(0xffc2d8), PLUM = C(0xb04ad0)
  const dir = V().set(0, 0, 1), from = V(), here = V(), p = V(), side = V()
  let run = null, shown = 0

  // ---------- 人形殘影 ----------
  const N = FLOW.ghosts[tier], slots = Array.from({ length: N }, (_, i) => ({ t: 9, life: 1, n: 0, meshes: [], bones: new Map(), u: { ...tone(), dir: { value: dir }, me: { value: here }, day, neckY: {value:0}, secondary: { value: N >= 4 && (N-1-i)%2 ? 1 : 0 }, smear: { value: 0 }, age: { value: 1 }, seed: { value: 3.7 * i + 1 }, power: { value: 1 }, apart: { value: 0 } }, x: 0, z: 0 }))
  const ghostShader=ghostF(noise)
  function materialize(g){
    if(g.skin)return
    for (const [k, skinning] of [['skin', true], ['hard', false]]) g[k] = paint(GHOST_V, ghostShader, g.u, { skinning, side: T.FrontSide, depthWrite: true, defines: { ...fine } })
    g.blade = paint(GHOST_V,ghostShader,g.u,{depthWrite:true,defines:{BLADE:1}})
  }
  const weapons = new WeakSet(), neck = V()
  let sources = [], owner = null, neckBone = null
  // 看得見的本體：身體、頭髮、衣物、兩把刀。半透明的光效、睫毛一類的小片不算
  function collect() {
    const root = body?.(); sources = []; owner = root || null
    neckBone = root?.getObjectByName('mixamorigNeck')
    root?.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || !o.geometry?.attributes.normal) return
      const m=Array.isArray(o.material)?o.material[0]:o.material
      if (!m || m.blending===T.AdditiveBlending || (m.transparent && m.opacity<.9)) return
      let blade=false
      for(let a=o;a;a=a.parent){
        if(!a.visible)return
        if(/^trial-(left|right)$/.test(a.name)) blade=true
        if(a===root)break
      }
      if (blade && !o.isSkinnedMesh) weapons.add(o)
      else if(m.isShaderMaterial || (o.geometry.index?.count || o.geometry.attributes.position.count)<300)return
      sources.push(o)
    })
    sources.sort((a,b)=>Number(weapons.has(b))-Number(weapons.has(a)) || (b.geometry.index?.count||0)-(a.geometry.index?.count||0))
    sources.length=Math.min(sources.length,12)
  }
  function freeze(src, store) { // 同一副骨架只抄一次（身體與衣物共用）
    let k = store.get(src.skeleton); if (k) return k
    k = new T.Skeleton(src.skeleton.bones, src.skeleton.boneInverses); k.update = () => {}; store.set(src.skeleton, k); return k
  }
  function snap(i, extra) { // extra：這一格已經多走了幾公尺，往回挪，殘影的間距才整齊
    const g = slots[i]; if (!sources.length) return
    materialize(g)
    g.u.neckY.value = neckBone ? neckBone.getWorldPosition(neck).y : here.y + 1.18
    const done = new Set()
    sources.forEach((o, j) => {
      const skin = !!o.isSkinnedMesh; let m = g.meshes[j]
      if (!m || !!m.isSkinnedMesh !== skin) { if (m) group.remove(m); m = g.meshes[j] = skin ? new T.SkinnedMesh(o.geometry, g.skin) : new T.Mesh(o.geometry, g.hard); m.frustumCulled = m.castShadow = m.receiveShadow = m.matrixAutoUpdate = false; m.renderOrder = 4; group.add(m) }
      m.material = skin ? g.skin : weapons.has(o) ? g.blade : g.hard
      m.geometry = o.geometry; o.updateWorldMatrix(true, false); m.matrix.copy(o.matrixWorld); m.matrix.elements[12] -= dir.x * extra; m.matrix.elements[14] -= dir.z * extra; m.matrixWorldNeedsUpdate = true
      if (skin) {
        const k = freeze(o, g.bones); if (!done.has(k)) { done.add(k); o.skeleton.update(); k.boneMatrices.set(o.skeleton.boneMatrices.subarray(0, k.boneMatrices.length)); if (k.boneTexture) k.boneTexture.needsUpdate = true }
        m.skeleton = k; m.bindMode = o.bindMode; m.bindMatrix.copy(o.bindMatrix); m.bindMatrixInverse.copy(o.bindMatrixInverse)
      }
      m.visible = true
    })
    for (let j = sources.length; j < g.meshes.length; j++) g.meshes[j].visible = false
    g.n = sources.length; g.x = here.x - dir.x * extra; g.z = here.z - dir.z * extra; g.t = 0; g.life = (0.39 + 0.15 * (i / N)) * (rich ? 1.25 : 1); g.u.power.value = 0.68 + 0.32 * ((i + 1) / N)
  }
  function stepGhosts(dt) {
    const cut = run?.cut ?? -1
    for (const g of slots) { if (g.t > g.life) continue; g.t += dt * (cut >= 0 ? 5 : 1); const on = g.t < g.life, f = clamp(g.t / g.life); for (let j = 0; j < g.n; j++) g.meshes[j].visible = on; g.u.age.value = f; g.u.apart.value = smooth(0.50, 1.0, Math.hypot(here.x - g.x, here.z - g.z)); g.u.smear.value = 0.014 * f }
  }

  // ---------- 刀尖流光與風幕：一串取樣點，越舊越淡 ----------
  const strip = (vs, fs, u, extra, order) => {
    const g = new T.BufferGeometry(), attr = (n) => new T.BufferAttribute(new Float32Array(TRACE * SUB * 2 * n), n).setUsage(T.DynamicDrawUsage), at = { position: attr(3), uv: attr(2), [extra[0]]: attr(extra[1]) }, idx = []
    for (let i = 0; i < TRACE * SUB - 1; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3)
    for (const k in at) g.setAttribute(k, at[k]); g.setIndex(idx); return { u, at, rows: [], m: add(g, paint(vs, fs, u, { defines: { ...fine } }), order) }
  }
  const wakes = [0, 1].map((k) => strip(WAKE_V, wakeF(noise), { ...tone(), seed: { value: 2 + 6.1 * k }, power: { value: 1 }, wide: { value: [0.20, 0.24, 0.28, 0.34, 0.40][tier] } }, ['run', 3], 3))
  const veils = rich ? [-1, 1].map((k) => strip(VEIL_V, veilF(noise), { ...tone(), seed: { value: 5 + 3.3 * k }, power: { value: 1 } }, ['along', 1], 3)) : []
  const LIFE = BLADE_LIFE[tier], VEIL = top ? 0.72 : 0.52
  // 高更新率時不必每格都記：至少隔 1/90 秒，一條最多 TRACE 點也夠留完整段路
  function record(q, x, y, z, s, dt, life) {
    for (const r of q.rows) r.t += dt
    while (q.rows.length && q.rows.at(-1).t > life) q.rows.pop()
    if (x === null) return
    const L = q.rows[0], M = q.rows[1]; if (M && M.t < 1 / 90) { L.x = x; L.y = y; L.z = z; L.s = s; L.t = 0; L.g = undefined } else { q.rows.unshift({ x, y, z, s, t: 0 }); if (q.rows.length > TRACE) q.rows.pop() }
  }
  const cr = (a, b, c, d, f) => 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f)
  function draw(q, life, put) { // 取樣點之間補成弧線，低更新率也不會折
    const R = q.rows, n = R.length, all = (n - 1) * SUB; q.m.visible = n > 2; if (n < 3) return
    const L = (q.line ??= []); while (L.length <= all) L.push({ x: 0, y: 0, z: 0, s: 0, t: 0, g: 0 })
    for (let j = 0; j <= all; j++) { const i = Math.min(n - 2, Math.floor(j / SUB)), f = j / SUB - i, B = R[i], D = R[i + 1], A = R[i - 1] || B, E = R[i + 2] || D, o = L[j]; for (const k of ['x', 'y', 'z']) o[k] = cr(A[k], B[k], D[k], E[k], f); o.s = B.s + (D.s - B.s) * f; o.t = Math.max((B.t + (D.t - B.t) * f) / life, (j / all) ** 3); if (B.g !== undefined && D.g !== undefined) o.g = B.g + (D.g - B.g) * f }
    for (let j = 0; j <= all; j++) put(j, L[j], L[j].t, L[Math.max(0, j - 1)], L[Math.min(all, j + 1)])
    for (const k in q.at) q.at[k].needsUpdate = true; q.m.geometry.setDrawRange(0, all * 6)
  }
  function stepTrails(dt, blades, on, far) {
    wakes.forEach((q, i) => {
      const b = on && blades[i]?.tip; record(q, b ? b.x : null, b?.y, b?.z, 0, dt, LIFE); q.u.power.value = run?.cut >= 0 ? 1 - run.cut / 0.12 : .47
      draw(q, LIFE, (j, r, t, a, c) => { const { position, uv, run: d } = q.at; for (let e = 0; e < 2; e++) { position.setXYZ(2 * j + e, r.x, r.y, r.z); uv.setXY(2 * j + e, e, t); d.setXYZ(2 * j + e, a.x - c.x, a.y - c.y, a.z - c.z) } normal(d, j) })
    })
    veils.forEach((q, i) => {
      const k = i ? 1 : -1, w = 0.66 + 0.10 * Math.sin(far * 2.1 + i); record(q, on && far > 0.1 ? here.x + side.x * k * w : null, here.y, here.z + side.z * k * w, far, dt, VEIL); q.u.power.value = (top ? .27 : .23) * (run?.cut >= 0 ? 1 - run.cut / 0.12 : .47)
      for (const r of q.rows) r.g ??= height(r.x, r.z)
      draw(q, VEIL, (j, r, t) => { const { position, uv, along } = q.at, g = r.g, o = k * t * 0.35, tall = (top ? 1.15 : 0.9) * (0.55 + 0.45 * Math.min(1, t * 3)); for (let e = 0; e < 2; e++) { position.setXYZ(2 * j + e, r.x + side.x * o, g + 0.12 + e * tall, r.z + side.z * o); uv.setXY(2 * j + e, e, t); along.setX(2 * j + e, r.s) } })
    })
  }
  const normal = (d, j) => { p.fromBufferAttribute(d, 2 * j); const l = p.length() || 1; for (let e = 0; e < 2; e++) d.setXYZ(2 * j + e, p.x / l, p.y / l, p.z / l) }

  // ---------- 收勢：沿路兩側各一道長刀光 ----------
  const sheet = sheet020(T,1, 1, low ? 28 : rich ? 110 : 64, 6), cuts = [0, 1].map((k) => { const u = { ...tone(), mid: { value: V() }, up: { value: V() }, fwd: { value: V() }, radius: { value: 2 }, tall: { value: 0.4 }, wide: { value: 0.4 }, from: { value: 3.02 }, to: { value: 0.20 }, age: { value: 0 }, sweep: { value: 0 }, fade: { value: 0 }, seed: { value: 9 + 7 * k } }; return { u, t: 9, m: add(sheet, paint(CUT_V, cutF(noise), u, { defines: { ...fine } }), 7) } })
  function swing(at, head) {
    aim(head, run && at); here.copy(at); if (!run) run = { t: 0.28, cut: -1, far: 0, kick: true, land: true, dust: 0, bits: 0 }
    const L = Math.max(1.2, Math.min(FLOW.reach, Math.hypot(at.x - from.x, at.z - from.z)))
    cuts.forEach((q, i) => {
      const k = i ? 1 : -1; q.t = -0.012 * i; q.u.fwd.value.copy(dir); q.u.up.value.copy(side).multiplyScalar(k); q.u.up.value.y = 0.10; q.len = L / 2 + 0.75
      q.u.mid.value.copy(at).addScaledVector(dir, -L / 2 + 0.55).addScaledVector(side, k * 0.42); q.u.mid.value.y += 0.62
    })
    const mid = V().copy(at).addScaledVector(dir, -L * 0.35); mid.y += 0.7
    set('lamp', { t: 0, at: mid, col: C(0xff6aa4), k: 2.6, far: 7, life: 0.36 })
    set('blast', { t: 0, from: V().copy(from), to: V().copy(at), reach: 1.9, life: 0.5, k: 0.9 })
    set('haze', { t: 0, a: V().copy(from).setY(from.y + 0.6), b: V().copy(at).addScaledVector(dir, -0.9).setY(at.y + 0.6), k: 0.12, wide: 0.45, life: 0.34, up: 0, keep: V().copy(at).setY(at.y + 0.9), keepR: 1.15 })
    for (let j = 0, n = [10, 22, 30, 46, 80][tier]; j < n; j++) { // 刀光上甩出來的細光，順著路往前飛
      const k = j % 2 ? 1 : -1, s = rand() * (L + 0.6), v = 3.5 + 5.5 * rand(), o = 0.8 + 1.8 * rand(); p.copy(at).addScaledVector(dir, 0.6 - s).addScaledVector(side, k * (0.62 + 0.25 * rand())); p.y += 0.45 + 0.4 * rand()
      spark(p, dir.x * v + side.x * k * o, 0.2 + 1.5 * rand(), dir.z * v + side.z * k * o, 0.018 + 0.022 * rand(), 0.18 + 0.30 * rand(), j % 4 ? ROSE : PALE, 2, 4.5)
    }
    if (top) for (let j = 0; j < 72; j++) { const s = rand() * L, w = (rand() - 0.5) * 1.7, x = at.x - dir.x * s + side.x * w, z = at.z - dir.z * s + side.z * w; later(0.02 + 0.35 * rand(), () => spark(p.set(x, height(x, z) + 0.4 + 0.5 * rand(), z), (rand() - 0.5) * 0.5 + dir.x * 0.5, 0.35 + 0.6 * rand(), (rand() - 0.5) * 0.5 + dir.z * 0.5, 0.030 + 0.034 * rand(), 0.7 + 0.9 * rand(), j % 3 ? ROSE : PLUM, -0.3, 0.9)) }
  }
  function stepCuts(dt) {
    for (const q of cuts) {
      q.t += dt; const t = q.t, on = t > 0 && t < 0.34 && !(run?.cut >= 0); q.m.visible = on; if (!on) continue
      const u = q.u; u.age.value = t; u.sweep.value = 1.06 * smooth(0, 0.058, t + 0.012) + 1e-4; u.fade.value = clamp((t - 0.05) / 0.29) ** 0.8; u.radius.value = q.len + 0.25 * (1 - Math.exp(-t * 9)); u.tall.value = 0.40 + 0.34 * (1 - Math.exp(-t * 8)); u.wide.value = (low ? 0.60 : 0.78) * (1 - 0.35 * u.fade.value)
    }
  }

  // 方向以實際走過的路為準：起步那一格角色可能還在轉身。side：角色的左邊
  function aim(head, at) { const x = at ? at.x - from.x : 0, z = at ? at.z - from.z : 0, l = Math.hypot(x, z); if (l > 0.05) dir.set(x / l, 0, z / l); else if (!at || !run?.far) dir.set(Math.sin(head), 0, Math.cos(head)); side.set(dir.z, 0, -dir.x) }
  function start(at, head) {
    clear(); aim(head); from.copy(at); here.copy(at); shown = 0; collect(); run = { t: 0, cut: -1, far: 0, kick: false, land: false, dust: 0, bits: 0 }
    set('lamp', { t: 0, at: here, col: C(0xff5c9c), k: 1.3, far: 5.5, life: 0.55 }); set('haze', null); set('blast', { t: 0, from, to: here, reach: 1.5, life: 0.6, k: 0.8 })
  }
  function dust(x, z, vx, vz, size, a) { puff(x, height(x, z) + 0.22, z, vx, 0.25 + 0.5 * rand(), vz, size * (0.8 + 0.4 * rand()), 0.30 + 0.30 * rand(), a * (0.3 + 0.7 * day.value)) } // 夜裡的塵會被月光照成一顆亮球，淡掉
  // at、head：主角現在的位置與面向；t：這一招的第幾秒（攻速 1）；alive：還在出招
  function update(dt, blades, at, head, t, alive) {
    if (run) {
      if (run.cut >= 0) run.cut += dt
      const go = alive && run.cut < 0
      if (go) {
        aim(head, at); const x0 = here.x, z0 = here.z; here.copy(at); const far = Math.hypot(at.x - from.x, at.z - from.z), d = Math.max(0, far - run.far); run.t = t
        if (far > FLOW.reach + 2.5) return clear() // 被瞬移：不拉一條橫跨地圖的光
        if (!run.kick && t > 0.03) { run.kick = true; for (let i = 0; i < [4, 8, 10, 14, 20][tier]; i++) { const w = (rand() - 0.5) * 5.2, v = 1.0 + 4.2 * rand(); dust(from.x - dir.x * 0.1, from.z - dir.z * 0.1, -dir.x * v + side.x * w, -dir.z * v + side.z * w, 0.12 + 0.07 * rand(), 0.24) } }
        // 殘影照走過的距離留，不照時間：撞牆停住就不會在原地疊一堆
        const due = 0.12 + (shown * (FLOW.reach - 1.0)) / Math.max(1, N - 1); if (shown < N && t < 0.30 && far >= due) snap(shown++, Math.min(far - due, 0.6))
        for (run.dust += d * [1.2, 2.4, 3, 4.5, 6][tier]; run.dust >= 1; run.dust--) { const f = rand(), k = rand() < 0.5 ? -1 : 1, v = 1.2 + 1.5 * rand(); dust(x0 + (at.x - x0) * f + side.x * k * 0.22, z0 + (at.z - z0) * f + side.z * k * 0.22, side.x * k * v + dir.x * 1.2, side.z * k * v + dir.z * 1.2, 0.13 + 0.08 * rand(), 0.40) }
        for (run.bits += d * [2, 5, 7, 11, 18][tier]; run.bits >= 1; run.bits--) { const b = blades[rand() < 0.5 ? 0 : 1]; if (!b) break; p.copy(b.tip); p.y += (rand() - 0.5) * 0.1; const v = 1.2 + 2.4 * rand(); spark(p, dir.x * v + (rand() - 0.5) * 0.9, (rand() - 0.2) * 0.9, dir.z * v + (rand() - 0.5) * 0.9, 0.013 + 0.016 * rand(), 0.22 + (top ? 0.45 : 0.22) * rand(), rand() < 0.3 ? PALE : ROSE, 0.8, 3) }
        if (!run.land && t > 0.232 && far > 0.6) { run.land = true; for (let i = 0; i < [3, 7, 9, 13, 18][tier]; i++) { const w = (rand() - 0.5) * 2.8, v = 2 + 2.6 * rand(); dust(at.x + dir.x * 0.45, at.z + dir.z * 0.45, dir.x * v + side.x * w, dir.z * v + side.z * w, 0.15 + 0.09 * rand(), 0.5) } }
        // 收刀時塵土慣性向前扇開，不增加停幀或延長位移。
        if (!run.brake && t >= .315 && far > .6) {
          run.brake = true
          for (let i=0; i<4+tier*2; i++) {
            const w=(i%2 ? 1 : -1)*(.5+rand()*1.4), v=1.6+rand()*1.8
            dust(at.x+.14*side.x*w,at.z+.14*side.z*w,dir.x*v+side.x*w,dir.z*v+side.z*w,.16,.68)
          }
        }
        run.far = far
      }
      stepTrails(dt, blades, go && t > 0.03 && t < 0.40, run.far)
      if (run.cut > 0.14) clear()
    } else stepTrails(dt, [], false, 0)
    stepGhosts(dt); stepCuts(dt)
  }
  function clear() { run = null; shown = 0; for (const g of slots) { g.t = 9; g.life = 1; for (const m of g.meshes) m.visible = false } for (const q of [...wakes, ...veils]) { q.rows.length = 0; q.m.visible = false } for (const q of cuts) { q.t = 9; q.m.visible = false } }
  return {
    start, swing, update, clear,
    // 還有東西在畫：給外面決定什麼時候收起整組
    get live() { return slots.some((g) => g.t <= g.life) || wakes.some((q) => q.rows.length) || veils.some((q) => q.rows.length) || cuts.some((q) => q.t < 0.34) },
    get count() { return slots.filter((g) => g.t <= g.life).length },
    interrupt() { if (run) run.cut = 0; else clear() },
    // 暖機：先把蒙皮與一般兩種著色器各畫一次
    warm() { collect(); if (sources.length) { snap(0, 0); slots[0].t = 9; slots[0].u.age.value = 1 } },
    dispose() { clear(); for (const g of slots) { for (const m of g.meshes) group.remove(m); for (const k of g.bones.values()) k.dispose?.(); g.meshes.length = 0; g.bones.clear() } sources = []; owner = null },
    get owner() { return owner },
  }
}
