// 流影步的特效：滑過去的路上留下人形殘影、兩道跟著刀尖的低流光、收勢時沿路兩側各一道長刀光。由 fx_skill020.mjs 建立與推進。
// 殘影是主角當下的姿勢：網格共用原本那一份，只把骨頭矩陣抄一份凍住，不在 CPU 上算頂點。
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
export const FLOW = { hot: 0xfff1f4, body: 0xff4a92, deep: 0x5c1266, ghosts: [2, 3, 4, 6, 8], reach: 4 } // 交叉斬是正紅，這招偏桃紅帶紫，同一家族
const TRACE = 72, BLADE_LIFE = [0.26, 0.30, 0.36, 0.44, 0.54]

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
  // 背對前進方向的那一面往後拉長，一縷一縷長短不同
  float back=max(0.,-dot(n,dir)),row=.5+.5*sin(q.y*41.+seed*7.)*sin(q.y*17.+seed);q.xyz-=dir*back*back*smear*(.25+.95*row);
  w=q.xyz;e=cameraPosition-q.xyz;gl_Position=projectionMatrix*viewMatrix*q;
}`
const ghostF = (noise) => noise + `
uniform vec3 hot,body,deep,dir;uniform float age,seed,power,day;varying vec3 n,w,e;
void main(){
  float s=dot(w,dir),far=length(e),rim=pow(1.-abs(dot(normalize(n),e/far)),1.5),silk=.62*noise(vec2(w.y*21.+seed,s*2.3+age*3.))+.38*noise(vec2(w.y*52.,s*5.+seed));
  #ifdef FINE
  silk=clamp(silk*(.45+1.05*noise(vec2(w.y*150.+seed*5.,s*11.+age*8.))),0.,1.);
  #endif
  float eat=fbm(vec2(w.y*5.+seed,s*3.+age)),gone=smoothstep(age*1.25-.30,age*1.25,eat*.62+.38*rim);
  float a=power*gone*(1.-smoothstep(.55,1.,age))*clamp(.10+.16*silk+rim*(.50+.62*silk),0.,1.)*smoothstep(1.1,3.,far); // 靠近鏡頭的淡掉，不擋住畫面
  if(a<.012)discard;
  vec3 c=mix(deep,body,clamp(rim*.85+.55*silk-.25*age+.12*(1.-day),0.,1.));c=mix(c,hot,clamp(pow(rim,3.)*(1.-age)*.95,0.,1.));
  gl_FragColor=vec4(c*a*(1.+.25*rim),a*mix(.72,.90,day));
}`
// 刀尖走過的流光：寬度方向永遠轉向鏡頭，從背後看也不會只剩一條線
const WAKE_V = `
attribute vec3 run;varying vec2 v;uniform float wide;
void main(){v=uv;vec3 eye=normalize(cameraPosition-position),side=cross(run,eye);side/=max(.15,length(side));
  float lens=pow(max(0.,1.-uv.y),.55)*smoothstep(0.,.05,uv.y);gl_Position=projectionMatrix*viewMatrix*vec4(position+side*(uv.x-.5)*wide*(.12+.88*lens),1.);}`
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

/* ctx：fx_skill020.mjs 裡的工具（paint 材質、add 網格、spark、puff、later 晚點做、height）｜body() 主角的根節點，拿來抄殘影；沒有就只有刀光
   set(名稱, 值) 換掉共用的 lamp／haze／blast｜day 1 白天 0 夜裡 */
export function createFlow({ T, group, paint, add, tier, noise, slash, spark, puff, later, height, rand, body, set, day }) {
  const low = tier === 0, rich = tier >= 3, top = tier >= 4, V = () => new T.Vector3(), C = (h) => new T.Color(h), fine = tier >= 2 ? { FINE: 1 } : {}
  const tone = () => ({ hot: { value: C(FLOW.hot) }, body: { value: C(FLOW.body) }, deep: { value: C(FLOW.deep) } }), ROSE = C(FLOW.body), PALE = C(0xffc2d8), PLUM = C(0xb04ad0)
  const dir = V().set(0, 0, 1), from = V(), here = V(), p = V(), side = V()
  let run = null, shown = 0

  // ---------- 人形殘影 ----------
  const N = FLOW.ghosts[tier], slots = Array.from({ length: N }, (_, i) => ({ t: 9, life: 1, n: 0, meshes: [], bones: new Map(), u: { ...tone(), dir: { value: dir }, day, smear: { value: 0 }, age: { value: 1 }, seed: { value: 3.7 * i + 1 }, power: { value: 1 } } }))
  for (const g of slots) for (const [k, skinning] of [['skin', true], ['hard', false]]) g[k] = paint(GHOST_V, ghostF(noise), g.u, { skinning, side: T.FrontSide, depthWrite: true, defines: { ...fine } })
  let sources = [], owner = null
  // 看得見的本體：身體、頭髮、衣物、兩把刀。半透明的光效、睫毛一類的小片不算
  function collect() {
    const root = body?.(); sources = []; owner = root || null
    root?.traverse((o) => { const m = Array.isArray(o.material) ? o.material[0] : o.material; if (!o.isMesh || o.isInstancedMesh || !m || m.isShaderMaterial || m.blending === T.AdditiveBlending || (m.transparent && m.opacity < 0.9) || !o.geometry?.attributes.normal || (o.geometry.index?.count || o.geometry.attributes.position.count) < 300) return; for (let a = o; a; a = a.parent) { if (!a.visible) return; if (a === root) break } sources.push(o) })
    sources.sort((a, b) => (b.geometry.index?.count || 0) - (a.geometry.index?.count || 0)); sources.length = Math.min(sources.length, 10)
  }
  function freeze(src, store) { // 同一副骨架只抄一次（身體與衣物共用）
    let k = store.get(src.skeleton); if (k) return k
    k = new T.Skeleton(src.skeleton.bones, src.skeleton.boneInverses); k.update = () => {}; store.set(src.skeleton, k); return k
  }
  function snap(i) {
    const g = slots[i]; if (!sources.length) return
    const done = new Set()
    sources.forEach((o, j) => {
      const skin = !!o.isSkinnedMesh; let m = g.meshes[j]
      if (!m || !!m.isSkinnedMesh !== skin) { if (m) group.remove(m); m = g.meshes[j] = skin ? new T.SkinnedMesh(o.geometry, g.skin) : new T.Mesh(o.geometry, g.hard); m.frustumCulled = m.castShadow = m.receiveShadow = m.matrixAutoUpdate = false; m.renderOrder = 3; group.add(m) }
      m.geometry = o.geometry; o.updateWorldMatrix(true, false); m.matrix.copy(o.matrixWorld); m.matrixWorldNeedsUpdate = true
      if (skin) {
        const k = freeze(o, g.bones); if (!done.has(k)) { done.add(k); o.skeleton.update(); k.boneMatrices.set(o.skeleton.boneMatrices.subarray(0, k.boneMatrices.length)); if (k.boneTexture) k.boneTexture.needsUpdate = true }
        m.skeleton = k; m.bindMode = o.bindMode; m.bindMatrix.copy(o.bindMatrix); m.bindMatrixInverse.copy(o.bindMatrixInverse)
      }
      m.visible = true
    })
    for (let j = sources.length; j < g.meshes.length; j++) g.meshes[j].visible = false
    g.n = sources.length; g.t = 0; g.life = (0.30 + 0.24 * (i / N)) * (rich ? 1.25 : 1); g.u.power.value = 0.55 + 0.45 * ((i + 1) / N)
  }
  function stepGhosts(dt) {
    const cut = run?.cut ?? -1
    for (const g of slots) { if (g.t > g.life) continue; g.t += dt * (cut >= 0 ? 5 : 1); const on = g.t < g.life, f = clamp(g.t / g.life); for (let j = 0; j < g.n; j++) g.meshes[j].visible = on; g.u.age.value = f; g.u.smear.value = (rich ? 0.62 : low ? 0.16 : 0.36) * (0.35 + 0.65 * Math.sqrt(f)) }
  }

  // ---------- 刀尖流光與風幕：一串取樣點，越舊越淡 ----------
  const strip = (vs, fs, u, extra, order) => {
    const g = new T.BufferGeometry(), attr = (n) => new T.BufferAttribute(new Float32Array(TRACE * 2 * n), n).setUsage(T.DynamicDrawUsage), at = { position: attr(3), uv: attr(2), [extra[0]]: attr(extra[1]) }, idx = []
    for (let i = 0; i < TRACE - 1; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3)
    for (const k in at) g.setAttribute(k, at[k]); g.setIndex(idx); return { u, at, rows: [], m: add(g, paint(vs, fs, u, { defines: { ...fine } }), order) }
  }
  const wakes = [0, 1].map((k) => strip(WAKE_V, wakeF(noise), { ...tone(), seed: { value: 2 + 6.1 * k }, power: { value: 1 }, wide: { value: [0.20, 0.24, 0.28, 0.34, 0.40][tier] } }, ['run', 3], 6))
  const veils = rich ? [-1, 1].map((k) => strip(VEIL_V, veilF(noise), { ...tone(), seed: { value: 5 + 3.3 * k }, power: { value: top ? 1 : 0.75 } }, ['along', 1], 5)) : []
  const LIFE = BLADE_LIFE[tier], VEIL = top ? 0.72 : 0.52
  // 高更新率時不必每格都記：至少隔 1/90 秒，一條最多 TRACE 點也夠留完整段路
  function record(q, x, y, z, s, dt, life) {
    for (const r of q.rows) r.t += dt
    while (q.rows.length && q.rows.at(-1).t > life) q.rows.pop()
    if (x === null) return
    const L = q.rows[0], M = q.rows[1]; if (M && M.t < 1 / 90) { L.x = x; L.y = y; L.z = z; L.s = s; L.t = 0; L.g = undefined } else { q.rows.unshift({ x, y, z, s, t: 0 }); if (q.rows.length > TRACE) q.rows.pop() }
  }
  function draw(q, life, put) {
    const R = q.rows, n = R.length; q.m.visible = n > 2; if (n < 3) return
    for (let i = 0; i < n; i++) { const t = Math.max(R[i].t / life, (i / (n - 1)) ** 3); put(i, R[i], t, R[Math.max(0, i - 1)], R[Math.min(n - 1, i + 1)]) }
    for (const k in q.at) q.at[k].needsUpdate = true; q.m.geometry.setDrawRange(0, (n - 1) * 6)
  }
  function stepTrails(dt, blades, on, far) {
    wakes.forEach((q, i) => {
      const b = on && blades[i]?.tip; record(q, b ? b.x : null, b?.y, b?.z, 0, dt, LIFE); q.u.power.value = run?.cut >= 0 ? 1 - run.cut / 0.12 : 1
      draw(q, LIFE, (j, r, t, a, c) => { const { position, uv, run: d } = q.at; for (let e = 0; e < 2; e++) { position.setXYZ(2 * j + e, r.x, r.y, r.z); uv.setXY(2 * j + e, e, t); d.setXYZ(2 * j + e, a.x - c.x, a.y - c.y, a.z - c.z) } normal(d, j) })
    })
    veils.forEach((q, i) => {
      const k = i ? 1 : -1, w = 0.66 + 0.10 * Math.sin(far * 2.1 + i); record(q, on && far > 0.1 ? here.x + side.x * k * w : null, here.y, here.z + side.z * k * w, far, dt, VEIL); q.u.power.value = (top ? 1 : 0.75) * (run?.cut >= 0 ? 1 - run.cut / 0.12 : 1)
      draw(q, VEIL, (j, r, t) => { const { position, uv, along } = q.at, g = (r.g ??= height(r.x, r.z)), o = k * t * 0.35, tall = (top ? 1.15 : 0.9) * (0.55 + 0.45 * Math.min(1, t * 3)); for (let e = 0; e < 2; e++) { position.setXYZ(2 * j + e, r.x + side.x * o, g + 0.12 + e * tall, r.z + side.z * o); uv.setXY(2 * j + e, e, t); along.setX(2 * j + e, r.s) } })
    })
  }
  const normal = (d, j) => { p.fromBufferAttribute(d, 2 * j); const l = p.length() || 1; for (let e = 0; e < 2; e++) d.setXYZ(2 * j + e, p.x / l, p.y / l, p.z / l) }

  // ---------- 收勢：沿路兩側各一道長刀光 ----------
  const sheet = new T.PlaneGeometry(1, 1, low ? 28 : rich ? 110 : 64, 6), cuts = [0, 1].map((k) => { const u = { ...tone(), mid: { value: V() }, up: { value: V() }, fwd: { value: V() }, radius: { value: 2 }, tall: { value: 0.4 }, wide: { value: 0.4 }, from: { value: 3.05 }, to: { value: -0.35 }, age: { value: 0 }, sweep: { value: 0 }, fade: { value: 0 }, seed: { value: 9 + 7 * k } }; return { u, t: 9, m: add(sheet, paint(slash.V, slash.F, u, { defines: { ...fine } }), 7) } })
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
    if (top) for (let j = 0; j < 34; j++) { const s = rand() * L, w = (rand() - 0.5) * 1.7, x = at.x - dir.x * s + side.x * w, z = at.z - dir.z * s + side.z * w; later(0.04 + 0.45 * rand(), () => spark(p.set(x, height(x, z) + 0.4 + 0.5 * rand(), z), (rand() - 0.5) * 0.5 + dir.x * 0.5, 0.35 + 0.6 * rand(), (rand() - 0.5) * 0.5 + dir.z * 0.5, 0.016 + 0.020 * rand(), 0.7 + 0.8 * rand(), j % 3 ? ROSE : PLUM, -0.3, 0.9)) }
  }
  function stepCuts(dt) {
    for (const q of cuts) {
      q.t += dt; const t = q.t, on = t > 0 && t < 0.34 && !(run?.cut >= 0); q.m.visible = on; if (!on) continue
      const u = q.u; u.age.value = t; u.sweep.value = 1.06 * smooth(0, 0.058, t + 0.012) + 1e-4; u.fade.value = smooth(0.07, 0.34, t); u.radius.value = q.len + 0.25 * (1 - Math.exp(-t * 9)); u.tall.value = 0.36 + 0.30 * (1 - Math.exp(-t * 8)); u.wide.value = (low ? 0.42 : 0.52) * (1 - 0.45 * u.fade.value)
    }
  }

  // 方向以實際走過的路為準：起步那一格角色可能還在轉身。side：角色的左邊
  function aim(head, at) { const x = at ? at.x - from.x : 0, z = at ? at.z - from.z : 0, l = Math.hypot(x, z); if (l > 0.05) dir.set(x / l, 0, z / l); else if (!at || !run?.far) dir.set(Math.sin(head), 0, Math.cos(head)); side.set(dir.z, 0, -dir.x) }
  function start(at, head) {
    clear(); aim(head); from.copy(at); here.copy(at); shown = 0; collect(); run = { t: 0, cut: -1, far: 0, kick: false, land: false, dust: 0, bits: 0 }
    set('lamp', { t: 0, at: here, col: C(0xff5c9c), k: 1.3, far: 5.5, life: 0.55 }); set('haze', null); set('blast', { t: 0, from, to: here, reach: 1.5, life: 0.6, k: 0.8 })
  }
  function dust(x, z, vx, vz, size, a) { puff(x, height(x, z) + 0.22, z, vx, 0.25 + 0.5 * rand(), vz, size * (0.8 + 0.4 * rand()), 0.30 + 0.30 * rand(), a) }
  // at、head：主角現在的位置與面向；t：這一招的第幾秒（攻速 1）；alive：還在出招
  function update(dt, blades, at, head, t, alive) {
    if (run) {
      if (run.cut >= 0) run.cut += dt
      const go = alive && run.cut < 0
      if (go) {
        aim(head, at); const x0 = here.x, z0 = here.z; here.copy(at); const far = Math.hypot(at.x - from.x, at.z - from.z), d = Math.max(0, far - run.far); run.t = t
        if (far > FLOW.reach + 2.5) return clear() // 被瞬移：不拉一條橫跨地圖的光
        if (!run.kick && t > 0.03) { run.kick = true; for (let i = 0; i < [4, 8, 10, 14, 20][tier]; i++) { const w = (rand() - 0.5) * 2.4, v = 1.5 + 2.6 * rand(); dust(from.x - dir.x * 0.1, from.z - dir.z * 0.1, -dir.x * v + side.x * w, -dir.z * v + side.z * w, 0.16 + 0.10 * rand(), 0.5) } }
        // 殘影照走過的距離留，不照時間：撞牆停住就不會在原地疊一堆
        if (shown < N && t < 0.30 && far >= 0.10 + (shown * (FLOW.reach - 0.75)) / N) snap(shown++)
        for (run.dust += d * [1.2, 2.4, 3, 4.5, 6][tier]; run.dust >= 1; run.dust--) { const f = rand(), k = rand() < 0.5 ? -1 : 1, v = 1.2 + 1.5 * rand(); dust(x0 + (at.x - x0) * f + side.x * k * 0.22, z0 + (at.z - z0) * f + side.z * k * 0.22, side.x * k * v + dir.x * 1.2, side.z * k * v + dir.z * 1.2, 0.13 + 0.08 * rand(), 0.40) }
        for (run.bits += d * [2, 5, 7, 11, 18][tier]; run.bits >= 1; run.bits--) { const b = blades[rand() < 0.5 ? 0 : 1]; if (!b) break; p.copy(b.tip); p.y += (rand() - 0.5) * 0.1; const v = 1.2 + 2.4 * rand(); spark(p, dir.x * v + (rand() - 0.5) * 0.9, (rand() - 0.2) * 0.9, dir.z * v + (rand() - 0.5) * 0.9, 0.013 + 0.016 * rand(), 0.22 + (top ? 0.45 : 0.22) * rand(), rand() < 0.3 ? PALE : ROSE, 0.8, 3) }
        if (!run.land && t > 0.232 && far > 0.6) { run.land = true; for (let i = 0; i < [3, 7, 9, 13, 18][tier]; i++) { const w = (rand() - 0.5) * 2.8, v = 2 + 2.6 * rand(); dust(at.x + dir.x * 0.45, at.z + dir.z * 0.45, dir.x * v + side.x * w, dir.z * v + side.z * w, 0.15 + 0.09 * rand(), 0.5) } }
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
    warm() { collect(); if (sources.length) { snap(0); slots[0].t = 9; slots[0].u.age.value = 1 } },
    dispose() { clear(); for (const g of slots) { for (const m of g.meshes) group.remove(m); for (const k of g.bones.values()) k.dispose?.(); g.meshes.length = 0; g.bones.clear() } sources = []; owner = null },
    get owner() { return owner },
  }
}
