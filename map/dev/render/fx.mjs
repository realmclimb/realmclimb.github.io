import { createMagic } from './fx_magic.mjs'
import { atlas } from './fx_atlas.mjs'

// 座標均為場景世界公尺，+Z 為零度。每個施法者一個播放器，釋放時連同圖集移除。
const clamp = (x) => Math.max(0, Math.min(1, x)),
  TAU = 2 * Math.PI
const vertex = `
attribute vec4 tint;
uniform float finishTier;
varying vec4 colorFX;
#ifndef SPRITE
attribute float bladeU;
varying float rim;
#else
attribute vec3 velocity;
#endif
#ifdef SPRITE
attribute vec4 pose;
attribute vec3 centerFX;
attribute vec4 terrain; // 中心離地高度、兩軸坡度、柔邊寬度（負值為貼地反光）
varying vec2 cellUV;
varying float tile;
varying float clearance;
#endif
void main(){
 colorFX=tint;
 #ifdef SPRITE
 float s=sin(pose.z),c=cos(pose.z);
 vec4 p=viewMatrix*vec4(centerFX,1.);
 // 按實際飛散方向排列亮刺，不讀上一幀的畫面。
 if(finishTier>.5&&pose.w<.5){
   vec2 vel=(mat3(viewMatrix)*velocity).xy;
   float speed=length(vel);
   if(speed>.15){s=-vel.x/speed;c=vel.y/speed;}
   p.xy+=mat2(c,s,-s,c)*(position.xy*pose.xy)*mix(1.,1.52,smoothstep(2.,9.,speed));
 }else p.xy+=mat2(c,s,-s,c)*(position.xy*pose.xy);
 clearance=1.;
 if(finishTier>.5 && terrain.w!=0.){
   if(terrain.w<0.){
     vec2 d=position.xy*pose.xy;
     p=viewMatrix*vec4(centerFX+vec3(d.x,dot(d,terrain.yz),d.y),1.);
   }else{
     // 將面向鏡頭的偏移轉回世界座標，依斜面法線算每個像素的離地距離。
     vec3 offset=vec3(p.xy-(viewMatrix*vec4(centerFX,1.)).xy,0.)*mat3(viewMatrix);
     clearance=(terrain.x+offset.y-dot(offset.xz,terrain.yz))/terrain.w;
   }
 }
 gl_Position=projectionMatrix*p;
 tile=pose.w;
 cellUV=(vec2(mod(tile,4.),floor(tile*.25))+.012+.976*uv)*.25;
 #else
 rim=bladeU;
 gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
 #endif
}`
const fragment = `
uniform float finishTier;
#ifndef SPRITE
varying float rim;
#endif
varying vec4 colorFX;
#ifdef SPRITE
uniform sampler2D sheet;
varying vec2 cellUV;
varying float tile;
varying float clearance;
#endif
void main(){
 vec4 col=colorFX;
 #ifdef SPRITE
 vec4 v=texture2D(sheet,cellUV);
 col.a*=v.a;
 col.rgb*=v.r;
 if(tile>3.5) col.rgb=mix(col.rgb,vec3(1.,.83,.25),smoothstep(.54,.98,v.r));
 #endif
 if(finishTier>.5){
  #ifdef SPRITE
  col.a*=smoothstep(0.,1.,clearance);
  if(tile<1.5){
    float hot=smoothstep(.49,.93,v.r);
    col.rgb=mix(col.rgb,vec3(1.,.97,.87),hot*.79);
    col.a*=1.+.35*hot;
  }
  #else
  float edge=smoothstep(.72,.97,rim);
  col.rgb=mix(col.rgb,vec3(1.,.96,.80),edge*.78);
  col.a*=.78+1.58*edge;
  if(finishTier>1.5)col.a+=col.a*.8*exp(-pow(abs(rim-.54)*12.,2.));
  #endif
 }
 gl_FragColor=col;
}`
const CAP = 256,
  HISTORY = 36
// 正式戰鬥專用設定。沿用技能表的主色，展示用的工作台預設不受影響。
export function combatPresets(defs, skills) {
  const blade = { color: 0xffda94, accent: 0xfff8df, life: 0.115, width: 0.64,
    glow: 0.38, lead: 0.1, tail: 0.085, sparks: 12, spread: 4, embers: 0 }
  const melee = { ...blade, glow: 0.98, width: 0.84, sparks: 21, spread: 5.2 }
  return { ...defs, light: blade,
    heavy: { ...blade, glow: 0.62, life: 0.16, lead: 0.14, tail: 0.11, width: 0.8 },
    dash: { ...melee, color: skills.dash.col, lead: 0.3, life: 0.22, accent: 0xceffca },
    pierce: { ...melee, color: skills.pierce.col, accent: 0xffe4ae },
    kick: { ...melee, color: skills.kick.col, accent: 0xffe4a1 },
    flurry: { ...melee, color: skills.flurry.col, accent: 0xffb592, tail: 0.5, life: 0.085, sparks: 12 },
  }
}

export function createFX(T, scene, definitions, { low = false, height = null, paving = null } = {}) {
  const finishTier = {value:0}
  const group = new T.Group(),
    sheet = atlas(T)
  scene.add(group)
  const attr = (g, key, n, count, inst) => {
    const A = inst ? T.InstancedBufferAttribute : T.BufferAttribute
    const a = new A(new Float32Array(count * n), n).setUsage(T.DynamicDrawUsage)
    g.setAttribute(key, a)
    return a
  }
  function mesh(g, inst, opaque) {
    const m = new T.Mesh(
      g,
      new T.ShaderMaterial({
        defines: inst ? { SPRITE: 1 } : {},
        uniforms: { finishTier, sheet: { value: sheet } },
        transparent: true,
        side: T.DoubleSide,
        depthWrite: false,
        blending: opaque ? T.NormalBlending : T.AdditiveBlending,
        vertexShader: vertex,
        fragmentShader: fragment,
      }),
    )
    m.frustumCulled = false
    m.visible = false
    m.renderOrder = opaque ? 4 : inst ? 7 : 6
    group.add(m)
    return m
  }
  function batch(opaque) {
    const slots = opaque ? CAP : CAP * 2 // 爆心可附一片地面反光，不占用粒子池
    const g = new T.InstancedBufferGeometry(),
      quad = new T.PlaneGeometry(1, 1)
    g.index = quad.index
    g.setAttribute('position', quad.attributes.position)
    g.setAttribute('uv', quad.attributes.uv)
    return {
      m: mesh(g, true, opaque),
      n: 0,
      p: attr(g, 'centerFX', 3, slots, true),
      q: attr(g, 'pose', 4, slots, true),
      c: attr(g, 'tint', 4, slots, true),
      terrain: attr(g, 'terrain', 4, slots, true),
      v: attr(g, 'velocity', 3, slots, true),
    }
  }
  // 光效加色、煙石一般透明。刀光與地表圖形共用第三個批次。
  const light = batch(false),
    solid = batch(true)
  const capacity = 8192
  const geo = new T.BufferGeometry(),
    xyz = attr(geo, 'position', 3, capacity, false),
    rgba = attr(geo, 'tint', 4, capacity, false),
    surface = mesh(geo, false, false)
  // 每段刀光為兩個三角形，從刀根到刀尖 0→1。靜態屬性只上傳一次。
  const profile=new Float32Array(capacity)
  for(let i=0;i<capacity;i++)profile[i]=i%6>=1&&i%6<=3?1:0
  geo.setAttribute('bladeU',new T.BufferAttribute(profile,1))
  const color = new T.Color(),
    accent = new T.Color(),
    origin = new T.Vector3(),
    tip = origin.clone(),
    base = origin.clone()
  const path = Array.from({ length: HISTORY }, () => ({ a: origin.clone(), b: origin.clone(), time: 0 }))
  const particles = Array.from({ length: CAP }, () => ({
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    l: 0,
    t: 0,
    s: 0,
    r: 0,
    g: 0,
    b: 0,
    k: 0,
    angle: 0,
    glow: 1,
  }))
  let live = false,
    carry = 0,
    move = '',
    def = null,
    time = 0,
    at = 0,
    cast = 0,
    tier = 1,
    seed = 1,
    paused = false,
    cancelled = false,
    charge = 0,
    impact = -1,
    angle = 0,
    head = 0,
    count = 0,
    next = 0,
    n = 0,
    lastClip = -1,
    missed = false
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  function magicVertex(x,y,z,c,a) {
    if (n >= capacity) return
    xyz.setXYZ(n,x,y,z)
    rgba.setXYZW(n++,c.r,c.g,c.b,clamp(a))
  }
  function floorAt(x,z) {
    return ground(x,z)+(finishTier.value && paving ? paving(x,z) : 0)
  }
  const magic = createMagic(T,emit,rand,magicVertex,height,floorAt)
  magic.quality(low)
  function reset() {
    magic.reset()
    for (let i = 0; i < CAP; i++) particles[i].l = 0
    next = 0
    live = false
    clearBlade()
    light.m.visible = solid.m.visible = false
  }
  function clearBlade() {
    def = null
    carry = head = count = time = charge = 0
    lastClip = impact = -1
    paused = cancelled = missed = false
    surface.visible = false
  }
  function start(id, duration, hitTime, rank = 1, sex = 'm', randomSeed = 29) {
    if (!Object.hasOwn(definitions, id) || !(duration >= hitTime && hitTime > 0))
      throw Error('未知特效或時間錯誤')
    clearBlade()
    move = id
    if (id === 'flurry') cutTimes.fill(-1)
    def = definitions[id]
    seed = randomSeed >>> 0
    cast = duration
    at = hitTime
    tier = Math.max(1, Math.min(3, rank))
    color.set(def.color)
    accent.set(def.accent)
  }
  // 固定環形池。滿載時覆寫最早粒子，命中點直接抄世界座標，不保留目標物件。
  function emit(k, x, y, z, speed, life, size, col, bearing, up, glow = def?.glow ?? 1, soft = false) {
    live = true
    const p = particles[next]
    next = (next + 1) % CAP
    p.soft = soft
    p.glow = glow
    p.x = x
    p.y = y
    p.z = z
    p.vx = Math.sin(bearing) * speed
    p.vz = Math.cos(bearing) * speed
    p.vy = up
    p.angle = rand() * TAU
    p.t = 0
    p.l = life
    p.k = k
    p.s = size
    p.r = col.r
    p.g = col.g
    p.b = col.b
  }
  function amount(v) {
    return Math.min(CAP, Math.max(0, Math.round(v * (low ? 0.46 : 1) * (0.8 + 0.1 * tier))))
  }
  function hit(target, point, grade = 2, blocked = false) {
    if (!def || cancelled || missed) return
    const k = blocked ? 0.45 : 0.6 + 0.2 * grade
    emit(1, point.x, point.y, point.z, 0, 0.14, 1.25 * k, accent, 0, 0, undefined, move === 'quake' || move === 'judge')
    for (let i = 0; i < amount(def.sparks * k); i++) {
      const s = def.spread * (0.26 + rand() * 0.74)
      emit(
        0,
        point.x,
        point.y,
        point.z,
        s,
        0.15 + rand() * 0.32,
        0.09 + rand() * 0.26,
        i % 3 ? color : accent,
        TAU * rand(),
        s * (rand() - 0.18),
      )
    }
  }
  // 防禦、受擊、倒地可在沒有出招時發生，也可能和其他人的尾效重疊。
  const ice = new T.Color(0x84caff), white = new T.Color(0xfff9ea),
    gold = new T.Color(0xffc14e), red = new T.Color(0xff3426), dirt = new T.Color(0xc9ac88)
  function puff(p, radius, total) {
    const num = low ? Math.ceil(total * 0.5) : total
    for (let i = 0; i < num; i++) {
      const a = TAU * (i + rand() * 0.48) / num
      emit(3, p.x + Math.sin(a) * radius, p.y + 0.09, p.z + Math.cos(a) * radius,
        0.65 + rand() * 1.45, 0.34 + rand() * 0.33, 0.49 + rand() * 0.48, dirt, a, 0.2 + rand() * 0.52)
    }
  }
  function feedback(kind, p, grade = 1, feet = null) {
    if (kind === 'fall') {
      puff(p, 0.56, 28)
      return
    }
    const parry = kind === 'parry', hurt = kind === 'hurt', cold = kind === 'block' || grade === 0
    const tint = hurt ? red : cold ? ice : gold
    const total = parry ? 36 : hurt ? 13 : cold ? 15 : 6 + grade * grade * 3
    const size = parry ? 1.95 : hurt ? 0.92 : cold ? 0.64 : 0.3 + 0.28 * grade
    emit(1, p.x, p.y, p.z, 0, parry ? 0.19 : 0.105, size, hurt || cold ? tint : white, 0, 0, 1.12)
    if (parry) emit(1, p.x, p.y, p.z, 0, 0.28, 2.7, gold, 0, 0, 0.57)
    const num = low ? Math.ceil(total * 0.5) : total
    for (let i = 0; i < num; i++) {
      const speed = (0.36 + rand() * 0.64) * (hurt ? 3.2 : parry ? 8 : cold ? 5 : 2.4 + 1.7 * grade)
      emit(0, p.x, p.y, p.z, speed, 0.14 + rand() * 0.21, 0.11 + rand() * size * 0.21,
        !hurt && i % 4 === 0 ? white : tint, rand() * TAU, speed * (rand() - 0.21), 1.05)
    }
    if (hurt) puff(feet, 0.19, 12)
  }

  // 以出手方向為局部 +Z 軸。穿刺沿直線收尖，踢擊是向前推開的垂直氣環。
  function local(out, x, y, z) {
    const s = Math.sin(angle), c = Math.cos(angle)
    out.set(origin.x + x*c + z*s, origin.y + y, origin.z + z*c - x*s)
  }
  function thrust(age) {
    const u = age / 0.3
    if (u >= 1) return
    const steps = low ? 18 : 36, kick = move === 'kick'
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i <= steps; i++) {
        const f = i / steps, a = TAU * (kick ? f : 1.6*f + j*0.5 + u)
        const r = kick ? (0.32 + u*0.88) * (1-j*0.24) : (1-f)*(0.29+u*0.18)
        const z = kick ? 1.18 + u*1.72 - j*0.26 : 0.52 + f*5.68
        const x = r*Math.cos(a), y = r*Math.sin(a)
        local(cc, x*0.48, 1+y*0.48, z-0.18)
        local(dd, x, 1+y, z)
        if (i) edge(aa, bb, cc, dd, (1-u)*(j ? 0.68 : 1), j ? accent : color)
        aa.copy(cc)
        bb.copy(dd)
      }
    }
  }
  // 每段只在 stepCast 判定完成後起筆。被打斷時只留已揮出的弧光。
  const cutTimes = new Float64Array(4)
  function cuts(hits) {
    const steps = low ? 16 : 30
    for (let j = 0; j < hits && j < cutTimes.length; j++) {
      if (cutTimes[j] < 0) cutTimes[j] = time
      const u = (time - cutTimes[j]) / (j === 3 ? 0.28 : 0.17)
      if (u < 0 || u >= 1) continue
      for (let i = 0; i <= steps; i++) {
        const f = i / steps, a = (f-0.5)*2.3, h = Math.sin(f*Math.PI)
        const d = (j === 3 ? 3.6 : 2.72) * (0.91 + 0.09*u)
        const y = 1 + Math.sin(a)*(j%2 ? -0.68 : 0.52)
        local(dd, d*Math.sin(a), y, d*Math.cos(a))
        cc.copy(dd).lerp(origin, h*0.27)
        if (i) edge(aa, bb, cc, dd, (1-u)*h, j === 3 ? accent : color)
        aa.copy(cc)
        bb.copy(dd)
      }
    }
  }
  function ground(x, z) {
    return height ? height(x, z) : origin.y
  }
  function stomp() {
    for (let i = 0; i < amount(def.dust + def.rocks); i++) {
      const a = rand() * TAU,
        d = 0.23 + rand() * def.radius * 0.42,
        x = origin.x + d * Math.sin(a),
        z = origin.z + d * Math.cos(a)
      if (i < amount(def.rocks))
        emit(
          2,
          x,
          ground(x, z) + 0.08,
          z,
          rand() * 3 + 0.3,
          0.44 + rand() * 0.48,
          0.08 + rand() * 0.22,
          accent,
          a,
          rand() * 4 + 2,
        )
      else
        emit(
          3,
          x,
          ground(x, z) + 0.12,
          z,
          rand() * 2 + 0.7,
          0.53 + rand() * 0.41,
          0.65 + rand() * 0.82,
          accent,
          a,
          0.2 + rand() * 0.6,
          undefined, move === 'quake' || move === 'judge',
        )
    }
  }
  function point(x, y, z, c, a) {
    xyz.setXYZ(n, x, y, z)
    rgba.setXYZW(n++, c.r, c.g, c.b, clamp(a * def.glow))
  }
  function edge(a, b, c, d, opacity, hot) {
    point(a.x, a.y, a.z, color, 0)
    point(b.x, b.y, b.z, hot, opacity)
    point(d.x, d.y, d.z, hot, opacity)
    point(d.x, d.y, d.z, hot, opacity)
    point(c.x, c.y, c.z, color, 0)
    point(a.x, a.y, a.z, color, 0)
  }
  // a、b 為上段內外端點，c、d 為本段內外端點。
  const aa = origin.clone(),
    bb = origin.clone(),
    cc = origin.clone(),
    dd = origin.clone()
  function polar(p, d, a, y) {
    p.set(origin.x + Math.sin(a) * d, 0, origin.z + Math.cos(a) * d)
    p.y = (move==='quake'||move==='judge' ? floorAt : ground)(p.x, p.z) + y
  }
  function quake(age) {
    const u = clamp(age / def.life),
      segments = low ? 44 : 80
    if (u < 1)
      for (let j = 0; j < 2; j++) {
        const d = def.radius * (1 - (1 - u) ** 3) * (1 - j * 0.14),
          w = def.width * (j ? 0.36 : 1)
        for (let i = 0; i <= segments; i++) {
          const a = (i * TAU) / segments
          polar(cc, d, a, 0.034)
          polar(dd, d + w, a, 0.047)
          if (i) edge(aa, bb, cc, dd, (1 - u) * (j ? 0.46 : 0.95), j ? color : accent)
          aa.copy(cc)
          bb.copy(dd)
        }
      }
    if (age > 1.2) return
    const rays = Math.min(18, Math.round(def.rays * (low ? 0.63 : 1)))
    for (let j = 0; j < rays; j++) {
      const a = angle + (TAU * j) / rays + Math.sin(j * 37) * 0.13
      for (let i = 0; i <= 12; i++) {
        const x = i / 12,
          d = 0.18 + x * def.radius * (0.74 + 0.16 * Math.sin(j * 5)) * clamp(age / 0.16),
          f = a + (0.24 * Math.sin(73 * j + 23 * i)) / (1 + 0.45 * d)
        polar(cc, d, f, 0.022)
        dd.copy(cc)
        dd.x += Math.cos(f) * 0.09 * (1 - x)
        dd.z -= Math.sin(f) * 0.09 * (1 - x)
        dd.y = floorAt(dd.x, dd.z) + 0.022
        if (i) edge(aa, bb, cc, dd, (1 - age / 1.2) * (1 - x * 0.6), age < 0.16 ? accent : color)
        aa.copy(cc)
        bb.copy(dd)
      }
    }
  }
  function ribbon() {
    for (let j = 1; j < count; j++) {
      const a = path[(head - j + HISTORY) % HISTORY],
        b = path[(head - j - 1 + HISTORY) % HISTORY]
      const f = 1 - (time - a.time) / def.life
      if (f <= 0) break
      edge(a.a, a.b, b.a, b.b, f * f, def.embers || move === 'dash' || move === 'flurry' ? color : accent)
      if (move === 'dash') {
        aa.copy(a.a).lerp(a.b, 0.14)
        cc.copy(b.a).lerp(b.b, 0.14)
        edge(aa, a.a, cc, b.a, f, accent)
      }
      aa.copy(a.b).lerp(a.a, 0.13)
      cc.copy(b.b).lerp(b.a, 0.13)
      edge(aa, a.b, cc, b.b, f, accent)
    }
  }
  // 同一批曲面畫出貼地射程，判定後固定在出招方向。
  function lane(age) {
    if (age >= 0.52) return
    for (let i = 0; i <= 32; i++) {
      const d = i * 0.25
      polar(cc, d, angle, 0.035)
      dd.copy(cc)
      dd.x += Math.cos(angle) * 0.16
      dd.z -= Math.sin(angle) * 0.16
      dd.y = ground(dd.x, dd.z) + 0.035
      if (i) edge(aa, bb, cc, dd, 0.38 * (1 - age / 0.52), color)
      aa.copy(cc)
      bb.copy(dd)
    }
  }
  // 劍身實際掃過的曲面之外，再用薄刃標出判定扇形，兩端收尖。
  function harvest(age) {
    const u = age / 0.36
    if (u >= 1) return
    const steps = low ? 36 : 72
    for (let i = 0; i <= steps; i++) {
      const f = i / steps, a = angle + (f - 0.5) * 0.75 * TAU
      const h = Math.sin(f * Math.PI), w = h * def.width * (1 - u)
      const x = Math.sin(a), z = Math.cos(a)
      dd.set(origin.x + x * def.arc, origin.y + 1 - 0.24 * Math.sin(a-angle), origin.z + z * def.arc)
      cc.set(dd.x - x * w * 1.6, dd.y - w * 0.28, dd.z - z * w * 1.6)
      if (i) {
        edge(aa, bb, cc, dd, (0.22 + h * 0.58) * (1-u), color)
        aa.lerp(bb, 0.9)
        base.copy(cc).lerp(dd, 0.9)
        edge(aa, bb, base, dd, 1-u, accent)
      }
      aa.copy(cc)
      bb.copy(dd)
    }
  }
  // 兩片交叉的金劍，尖端、劍脊、翼狀護手與柄首共用曲面池。
  function judgment(age) {
    if (age < -0.21 || age >= 0.72) return
    const y = origin.y + 8 * (Math.min(0, age) / 0.21) ** 2
    const fade = clamp((0.72 - age) / 0.4)
    for (let j = 0; j < 4; j++) {
      const a = angle + 0.36 + j * TAU / 4
      const x = Math.cos(a), z = Math.sin(a)
      for (let i = 0; i < blade.length; i += 2) {
        const w = blade[i+1]
        cc.set(origin.x, y + blade[i], origin.z)
        dd.set(origin.x + w*x, cc.y, origin.z + w*z)
        if (i) {
          edge(aa, bb, cc, dd, fade, color)
          tip.copy(bb).lerp(aa, 0.82)
          base.copy(dd).lerp(cc, 0.82)
          edge(tip, aa, base, cc, fade * 0.7, accent)
        }
        aa.copy(cc)
        bb.copy(dd)
      }
      if (age < 0 || age >= 0.46) continue
      const w = 0.86 * (1 - age / 0.46)
      aa.set(origin.x + w*x, y, origin.z + w*z)
      bb.copy(origin)
      cc.copy(aa)
      dd.copy(bb)
      cc.y = dd.y = y + 8
      if (finishTier.value) {
        // 光柱最下段從當地坡面淡入，保留上方原亮度。
        aa.y=floorAt(aa.x,aa.z)+.045
        bb.y=floorAt(bb.x,bb.z)+.045
        point(aa.x,aa.y,aa.z,color,0)
        point(bb.x,bb.y,bb.z,color,0)
        point(bb.x,bb.y+.28,bb.z,color,.32*w)
        point(bb.x,bb.y+.28,bb.z,color,.32*w)
        point(aa.x,aa.y+.28,aa.z,color,0)
        point(aa.x,aa.y,aa.z,color,0)
        aa.y+=.28
        bb.y+=.28
      }
      edge(aa, bb, cc, dd, 0.32 * w, color)
    }
  }
  const blade = [-0.25,0, 0.65,0.19, 2.75,0.23, 3.05,0.34, 3.2,0.2,
    3.32,0.94, 3.57,1.04, 3.49,0.13, 4.13,0.09, 4.28,0.2, 4.55,0]
  function crescent(age) {
    const u = clamp(age / 0.29)
    if (u >= 1) return
    const steps = low ? 18 : 34
    for (let i = 0; i <= steps; i++) {
      const f = i / steps,
        a = (f - 0.5) * 2.65,
        d = def.arc * (0.83 + 0.36 * u)
      const x = Math.sin(a) * 0.45,
        z = Math.cos(a),
        y = 1.1 - Math.sin(a) * 0.96
      dd.set(
        origin.x + d * (x * Math.cos(angle) + z * Math.sin(angle)),
        origin.y + y,
        origin.z + d * (z * Math.cos(angle) - x * Math.sin(angle)),
      )
      cc.copy(dd).lerp(origin, 0.26 * Math.sin(Math.PI * f) * def.width)
      if (i) edge(aa, bb, cc, dd, Math.sin(Math.PI * f) * (1 - u), def.embers ? color : accent)
      aa.copy(cc)
      bb.copy(dd)
    }
  }
  // 圖集格 0～3 分別是火星、閃光、碎石、塵土。4 起是火舌序列。
  function updateParticles(dt) {
    light.n = solid.n = 0
    for (let i = 0; i < CAP; i++) {
      const p = particles[i]
      if (!p.l) continue
      p.t += dt
      if (p.t >= p.l) {
        p.l = 0
        continue
      }
      const u = p.t / p.l,
        k = p.k
      if (k === 2 || k === 0) p.vy -= dt * (k === 2 ? 15 : 8)
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt
      if (k === 2 && p.y < ground(p.x, p.z)) {
        p.l = 0
        continue
      }
      const b = k === 2 || k === 3 ? solid : light,
        j = b.n++,
        // 爆心與火舌略擴張，補回原本被地面截去的亮度。
        spread = finishTier.value && p.soft ? (p.soft === 'burst' ? 1.1 : k === 4 ? 1.06 : 1) : 1,
        s = p.s * spread * (k === 3 ? 0.35 + u : k === 1 ? 1 + u : 1 - u * 0.54)
      // 將塵與火舌的亮部略往上移，避免柔邊吃掉貼地部分的份量。
      const lift = finishTier.value && p.soft && (k === 3 || k === 4) ? Math.min(.11,s*.14) : 0
      if (finishTier.value) {
        b.v.setXYZ(j,p.vx,p.vy,p.vz)
        b.terrain.setXYZW(j,0,0,0,0)
        if (p.soft) {
          const x=p.x, z=p.z, h=floorAt(x,z), gap=p.y+lift-h
          if (gap < s*1.2) {
            const r=Math.min(.8,s*.45)
            const dx=(ground(x+r,z)-ground(x-r,z))/(2*r)
            const dz=(ground(x,z+r)-ground(x,z-r))/(2*r)
            b.terrain.setXYZW(j,gap-.005,dx,dz,Math.min(.36,s*.25))
            if (p.soft === 'burst') {
              const i=b.n++
              b.p.setXYZ(i,x,h+.045,z)
              b.q.setXYZW(i,s,s,0,1)
              b.c.setXYZW(i,p.r,p.g,p.b,.72*(1-u))
              b.terrain.setXYZW(i,0,dx,dz,-1)
            }
          }
        }
      }
      b.p.setXYZ(j, p.x, p.y+lift, p.z)
      b.q.setXYZW(
        j,
        k === 0 ? s * 0.15 : s,
        k === 4 ? s * 1.55 : s,
        k === 4 ? 0.24 * Math.sin(p.angle) : p.angle + u * (k === 2 ? 7 : 0.3),
        k === 4 ? 4 + Math.floor(u * 12) : k,
      )
      b.c.setXYZW(j, p.r, p.g, p.b, clamp((1 - u) * (k === 3 ? 0.78 : k === 2 ? 2 : p.glow)))
    }
    live = !!(light.n || solid.n)
    flush(light)
    flush(solid)
  }
  function flush(b) {
    b.m.visible = b.n > 0
    if (b.n) {
      if(finishTier.value)b.v.needsUpdate=b.terrain.needsUpdate=true
      b.m.geometry.instanceCount = b.n
      b.p.needsUpdate = b.q.needsUpdate = b.c.needsUpdate = true
    }
  }
  // elapsed 判斷出招窗，clipTime 只識別新姿勢。收招以後仍按 dt 推進殘影。
  function update(dt, elapsed, clipTime, root, yaw, sword, hits = 0) {
    finishTier.value=scene.userData?.fxTier||0
    if (paused || dt <= 0) return
    n = 0
    if (def) updateBlade(dt, elapsed, clipTime, root, yaw, sword, hits)
    const bladeDone = !n && (cancelled || elapsed >= cast)
    magic.update(dt,root)
    flushSurface()
    updateParticles(dt)
    if (bladeDone) def = null
  }
  function updateBlade(dt, elapsed, clipTime, root, yaw, sword, hits) {
    time += dt
    if (!cancelled && impact < 0 && elapsed >= at) {
      impact = time
      origin.copy(root)
      angle = yaw
      if (def.radius) stomp()
      if (move === 'kick') puff(root, 0.24, 9)
    }
    if (
      !cancelled &&
      !def.radius && move !== 'kick' &&
      sword &&
      elapsed >= at - def.lead &&
      elapsed <= Math.min(cast, at + def.tail) &&
      clipTime !== lastClip
    ) {
      lastClip = clipTime
      const data = sword.userData
      tip.set(0, data.tipY, 0).applyMatrix4(sword.matrixWorld)
      base.set(0, data.baseY, 0).applyMatrix4(sword.matrixWorld)
      const a = path[head]
      a.time = time
      a.b.copy(tip)
      if (move === 'reap') {
        const dx = tip.x - root.x, dz = tip.z - root.z
        const k = Math.min(2.1, def.arc / Math.max(0.01, Math.hypot(dx, dz)))
        a.b.set(root.x + k * dx, tip.y, root.z + k * dz)
      }
      a.a.copy(tip).lerp(base, def.width)
      if (move === 'dash') {
        // 依實際推進留下兩側收束的綠色氣流，撞牆即停止延伸。
        const dx = Math.cos(yaw), dz = -Math.sin(yaw)
        a.a.set(root.x - dx*0.55, root.y+0.43, root.z - dz*0.55)
        a.b.set(root.x + dx*0.55, root.y+1.16, root.z + dz*0.55)
      }
      head = (head + 1) % HISTORY
      count = Math.min(count + 1, HISTORY)
      carry += amount(def.embers) * Math.min(dt, 0.1) * 60
      for (; carry >= 1; carry--) {
        aa.copy(tip).lerp(base, 0.6 * rand())
        emit(
          4,
          aa.x,
          aa.y,
          aa.z,
          0.55 * rand(),
          0.18 + 0.26 * rand(),
          (0.18 + 0.27 * rand()) * (1 + 0.3 * charge),
          color,
          TAU * rand(),
          0.7 + rand(),
        )
        emit(0, aa.x, aa.y, aa.z, 1.5 * rand(), 0.34, 0.085, accent, TAU * rand(), rand() * 2)
      }
    }
    if (def.radius) {
      if (move === 'judge') {
        if (impact >= 0) judgment(time - impact)
        else if (!cancelled) {
          origin.copy(root)
          angle = yaw
          judgment(elapsed - at)
        }
      }
      if (impact >= 0) quake(time - impact)
    } else {
      ribbon()
      if (impact >= 0) {
        if (move === 'cleave') lane(time - impact)
        if (move === 'reap') harvest(time - impact)
        else if (move === 'pierce' || move === 'kick') thrust(time - impact)
        else if (move === 'flurry') cuts(hits)
        else if (def.arc) crescent(time - impact)
      }
    }
  }
  function flushSurface() {
    surface.visible = n > 0
    if (n) {
      geo.setDrawRange(0, n)
      xyz.updateRange.count = n * 3
      rgba.updateRange.count = n * 4
      xyz.needsUpdate = rgba.needsUpdate = true
    }

  }
  function dispose() {
    scene.remove(group)
    for (const m of group.children) {
      m.geometry.dispose()
      m.material.dispose()
    }
    sheet.dispose()
  }
  return {
    group,
    magic,
    get active() { return !!def || live || magic.active || surface.visible },
    supports(id) { return Object.hasOwn(definitions, id) },
    feedback,
    start,
    hit,
    update,
    reset,
    dispose,
    miss() {
      missed = true
    },
    cancel() {
      cancelled = true
    },
    stop(v) {
      paused = v
    },
    charge(v) {
      charge = clamp(v)
    },
    quality(v) {
      low = v
      magic.quality(v)
    },
  }
}

// 共用一批三角形。亮刺、碎屑和暗紅血點用一般透明混合，亮地面也能讀出輪廓。
// 獨立種子，改變畫質或粒子數不會消耗戰鬥亂數。
export function createContact(T,scene,low) {
  const size=low?96:192, pool=Array.from({length:size},()=>({p:new T.Vector3(),flow:new T.Vector3(),age:1,life:0}))
  const geo=new T.BufferGeometry(), xyz=new T.BufferAttribute(new Float32Array(size*9),3)
  const rgba=new T.BufferAttribute(new Float32Array(size*12),4)
  geo.setAttribute('position',xyz.setUsage(T.DynamicDrawUsage))
  geo.setAttribute('tint',rgba.setUsage(T.DynamicDrawUsage))
  const mesh=new T.Mesh(geo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:'attribute vec4 tint; varying vec4 v; void main(){ v=tint; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader:'varying vec4 v; void main(){gl_FragColor=v;}'
  }))
  mesh.frustumCulled=false
  mesh.visible=false
  scene.add(mesh)
  let cursor=0,seed=81,active=false
  function rand(){seed=Math.imul(seed,1664525)+1013904223>>>0;return seed/4294967296}
  let player=null,pending=null,disposed=false
  const desired=new Map()
  // 角色物件本身作鍵，兩人同時切換或載入期間有人離線，彼此不覆蓋。
  function setEnchant(id,next){
    if(arguments.length===1){next=id;id=null}
    if(disposed || (next!==null && next!=='fire' && next!=='ice'))return false
    if(player)return player.set(id,next)
    if(next)desired.set(id,next)
    else desired.delete(id)
    if(!next || pending)return true
    pending=import('./enchant.mjs').then(mod=>{
      if(!disposed && desired.size){
        player=mod.playerChannel(T,scene,contact)
        for(const [key,value] of desired)player.set(key,value)
        desired.clear()
      }
    }).catch(e=>console.warn('附魔特效載入失敗',e)).finally(()=>{pending=null})
    return true
  }
  function removeEnchant(id){
    desired.delete(id)
    player?.remove(id)
  }
  function emit(p,power,metal,finisher,camera) {
    active=true
    const n=Math.ceil((low?9:15)*power)+4,angle=rand()*Math.PI
    for(let i=0;i<n;i++){
      const s=pool[cursor++%size],star=i<(finisher?8:4),blood=!metal&&!star&&i%3===0
      // 由接觸點沿視線往外移，避免火花被鼻口、鬃毛和護手遮掉。保留深度測試。
      s.p.copy(p).lerp(camera.position,Math.min(.24,.56/Math.max(.1,p.distanceTo(camera.position))))
      s.age=0
      s.drift=false
      s.life=star?.09:blood?.27:.13+rand()*.09
      const a=star?angle+i*Math.PI/(finisher?4:2):rand()*6.283
      s.x=Math.cos(a);s.y=Math.sin(a)
      s.speed=star?0:(2+rand()*4)*power
      s.len=power*(star?(i%2?.29:.6):blood?.095:.12+rand()*.24)
      s.width=power*(star?.065:blood?.036:.024)
      s.gravity=blood?10:star?0:3
      s.r=blood?.72:metal?.48:1
      s.g=blood?.045:metal?.88:star?.97:.69
      s.b=blood?.055:metal?1:star?.68:.18
    }
  }
  // 附魔借用接觸粒子池的空位。最多借三分之一，普通命中可隨時覆蓋。
  // 另用一個亂數序列，避免附魔影響原本的接觸效果。
  let emberSeed=174, scan=0
  function roll(){emberSeed=Math.imul(emberSeed,1664525)+1013904223>>>0;return emberSeed/4294967296}
  function element(p,ice,phase,n,tangent){
    const idle=phase==='idle', slash=phase==='slash', end=phase==='end', hit=phase==='hit'
    const limit=Math.floor(size/3)
    for(let i=0;i<limit && n;i++){
      const s=pool[scan++%limit]
      if(s.age<s.life)continue
      const a=idle ? Math.PI*(ice?1.5:.5)+roll()-.5 : roll()*6.283
      active=true
      n--
      s.p.copy(p)
      s.age=0
      s.life=(hit?.43:slash?.26:.48)*(.7+.6*roll())
      s.x=Math.cos(a);s.y=Math.sin(a)
      s.speed=(hit?5:slash?1.7:idle?.46:1.2)*(.35+roll())
      s.gravity=ice ? (idle?.65:end?3:5) : hit?2:-.72
      s.len=(ice?.12:.07)*(.45+roll())*(hit?1.8:idle?.52:1)
      s.width=s.len*(ice?.29:.105)
      s.r=ice?.29+.54*roll():1
      s.g=ice?.84+.16*roll():.32+.56*roll()
      s.b=ice?1:.064
      s.drift=slash && !!tangent
      if(s.drift){
        // 取樣時鎖定世界方向，鏡頭轉動不會把飛出的冰片帶走。
        s.flow.copy(tangent).multiplyScalar(1.8+roll()*2.3)
        s.flow.x+=roll()*1.5-.75
        s.flow.y+=roll()*2
        s.flow.z+=roll()*1.5-.75
        s.len=(ice?.075:.11)*(.35+1.25*roll())
        s.width=s.len*(ice?.13:.075)
        s.life=.23+.19*roll()
      }
      if(phase==='drip'){
        s.x=0;s.y=-1;s.speed=.28;s.gravity=4
        s.width=.012;s.len=.06;s.life=.31
        s.r=.74;s.g=.93
      }
    }
  }
  const right=new T.Vector3(),up=new T.Vector3(),base=new T.Vector3(),tip=new T.Vector3()
  function step(dt,camera){
    if(!active)return
    right.set(1,0,0).applyQuaternion(camera.quaternion)
    up.set(0,1,0).applyQuaternion(camera.quaternion)
    let k=0
    for(let j=0;j<size;j++){
      const s=pool[j],t=s.age
      if(t>=s.life)continue
      s.age+=dt
      const f=1-t/s.life,w=f*s.width,x=s.x,y=s.y
      if(s.drift){
        base.copy(s.p).addScaledVector(s.flow,t)
        base.y-=s.gravity*t*t
      }else base.copy(s.p).addScaledVector(right,x*t*s.speed).addScaledVector(up,y*t*s.speed-s.gravity*t*t)
      tip.copy(base).addScaledVector(right,f*x*s.len).addScaledVector(up,f*y*s.len)
      xyz.setXYZ(k,tip.x,tip.y,tip.z)
      base.addScaledVector(right,-y*w).addScaledVector(up,x*w)
      xyz.setXYZ(k+1,base.x,base.y,base.z)
      base.addScaledVector(right,2*y*w).addScaledVector(up,-2*x*w)
      xyz.setXYZ(k+2,base.x,base.y,base.z)
      rgba.setXYZW(k,s.r,s.g,s.b,f*.35)
      for(let i=1;i<=2;i++)rgba.setXYZW(k+i,s.r,s.g,s.b,f)
      k+=3
    }
    mesh.visible=active=k>0
    geo.setDrawRange(0,k)
    xyz.needsUpdate=rgba.needsUpdate=true
  }
  function dispose(){
    disposed=true
    desired.clear()
    player?.dispose()
    scene.remove(mesh)
    geo.dispose()
    mesh.material.dispose()
  }
  const contact={
    emit,element,step,setEnchant,removeEnchant,dispose,
    stepEnchant(dt,camera,cb,floor,isLow,creating){
      if(player?.active)player.step(dt,camera,cb,floor,isLow,creating)
    },
    enchantHit(id,m,p,heavy){player?.hit(id,m,p,heavy)},
  }
  return contact
}
