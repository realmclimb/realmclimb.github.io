import {tripleInk} from './fx_bow_triple.mjs'
import {bindInk} from './fx_bow_bind.mjs'
import {rainInk} from './fx_bow_rain.mjs'
import { eagleInk } from './fx_bow_eagle.mjs'
// 弓技專用演出。每位角色一個實例，shot 保留規則的飛箭參照，只有 hit 會點亮命中。
// 位置是世界座標 [x, 高度, z]。掛點在骨架更新後取樣，所有光筆共用一批動態頂點。
import { NEW, startCast, stepCast, stepShot, release } from '../game/skill_rules.mjs'
const styles = {
  bowHop: { color: [0.023, 0.87, 0.285], width: 0.094, length: 3.25, hop: true },
  bowEagle: { color: [1, 0.48, 0.02], length: 3.9, width: 0.114, eagle: true },
  bowRain: { color: [1, 0.62, 0.054], rain: true },
  bowBind: { color: [0.39, 0.016, 0.9], width: 0.131, length: 3.6, bind: true },
  bowCharge: { color: [1, 0.284, 0.008], length: 3.85, width: 0.138, charge: true },
  bowPierce: {
    color: [0.061, 0.39, 1],
    length: 4.9,
    width: 0.079,
    focus: true,
    metal: true,
    impact: [1, 0.172, 0.006],
  },
  bowTriple: { color: [0.01, 0.79, 1], length: 4.1, width: 0.084, fan: true, fade: 0.255 },
  bowQuick: { color: [0.23, 0.6, 1], length: 2.07, width: 0.097, quick: true },
}
export const bowIds = Object.keys(styles)
const sat = (x) => Math.max(0, Math.min(1, x)),
  pi = Math.PI
const plus = ([x, y, z], a, b, c) => [x + a, y + b, z + c]
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t)
const point = (p) => Array.isArray(p) && p.length === 3 && p.every((x) => Number.isFinite(x) && Math.abs(x) < 1e5)
// 日光下保留琥珀外緣，夜間在同一筆內分出白芯、色暈與低亮度散射。
// 光暈與地面光斑同批送出，不新增場景燈或即時陰影。
function brush(T, scene) {
  const g = new T.BufferGeometry(),
    size = 2048,
    buf = new Float32Array(size * 4 * 12),
    idx = []
  const data = new T.InterleavedBuffer(buf, 12).setUsage(T.DynamicDrawUsage)
  for (const [attr, n, j] of [
    ['position', 3, 0],
    ['other', 3, 3],
    ['ink', 4, 6],
    ['edge', 2, 10],
  ])
    g.setAttribute(attr, new T.InterleavedBufferAttribute(data, n, j))
  for (let j = 0; j < size * 4; j += 4) idx.push(j, j + 1, j + 2, j + 2, j + 1, j + 3)
  g.setIndex(idx)
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    premultipliedAlpha: true,
    vertexShader: `
 attribute vec3 other; attribute vec4 ink;attribute vec2 edge;
 varying vec4 tone;varying vec2 coord; varying float mode;varying float radius;
 void main(){
 vec4 p=modelViewMatrix*vec4(position,1.);
 tone=ink;mode=0.;radius=1.;
 if(edge.y>4.5){
 mode=3.;coord=vec2(edge.x,edge.y-5.);
 }else if(abs(edge.y)>1.5){
 mode=abs(edge.y)>2.5?2.:1.;
 coord=vec2(edge.x,sign(edge.y));
 if(mode>1.5)p=modelViewMatrix*vec4(position+vec3(coord.x,0.,coord.y)*other.x,1.);
 else p.xy+=coord*other.x;
 }else{
 vec2 d=(modelViewMatrix*vec4(other,1.)).xy-p.xy;
 p.xy+=vec2(-d.y,d.x)/max(.00001,length(d))*edge.x*2.8;
 radius=abs(edge.x);coord=vec2(0.,edge.y*radius);
 }
 gl_Position=projectionMatrix*p;}`,
    fragmentShader: `varying vec4 tone;varying vec2 coord; varying float mode;varying float radius;
 void main(){
 if(mode>2.5){
 float h=coord.y,v=coord.x;
 float fringe=pow(v,5.)+.7*pow(1.-h,5.)+.72*pow(h,7.);
 float strands=.5+.5*sin(v*19.+h*6.);
 float f=(.48+.13*strands+.37*fringe)*tone.a;
 vec3 color=mix(vec3(.99,.29,.013),vec3(1.,.89,.38),clamp(.21+fringe*.69,0.,1.));
 gl_FragColor=vec4(color*f*1.14,min(.84,f*.84));return;
 }
 float r=length(coord)/max(.000001,radius),power=tone.a;
 if(r>=1.)discard;
 float core=exp(-20.*r);
 float rim=exp(-13.*r*r);
 float mist=pow(1.-r,2.);
 float a=power*(.75*rim+.33*mist);
 vec3 col=power*(tone.rgb*(.82*rim+.13*mist)+vec3(1.,.97,.9)*core*1.3);
 if(mode>.5){
 float light=mist*exp(-2.2*r);
 a=dot(tone.rgb,tone.rgb)<.001?power*(1.-smoothstep(.18,.93,r)):.08*light*power;
 col=tone.rgb*power*light+(mode<1.5?vec3(1.,.93,.76)*power*core:vec3(0.));
 }
 if(tone.r<0.){
 // 泥塵和插地箭桿不自發光。
 a=power*(mode>.5?mist:1.-smoothstep(.28,.75,r));
 col=abs(tone.rgb)*a;
 }
 gl_FragColor=vec4(col,clamp(a,0.,.92));}`,
  })
  const mesh = new T.Mesh(g, mat)
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.name = 'BO_FX'
  mesh.renderOrder = 7
  scene.add(mesh)
  let i = 0
  function glow(p, r, col, alpha, ground = false) {
    if (i >= buf.length || alpha <= 0) return
    for (let j = 0; j < 4; j++) {
      buf.set(p, i)
      buf[i + 3] = r
      buf.set(col, i + 6)
      buf[i + 9] = alpha
      buf[i + 10] = j % 2 ? 1 : -1
      buf[i + 11] = (j < 2 ? -1 : 1) * (ground ? 3 : 2)
      i += 12
    }
  }
  function line(a, b, w, col, alpha = 1, end = w) {
    if (i >= buf.length || alpha <= 0) return
    for (let j = 0; j < 4; j++) {
      const s = j % 2 ? 1 : -1
      buf.set(j < 2 ? a : b, i)
      buf.set(j < 2 ? b : a, i + 3)
      buf.set(col, i + 6)
      buf[i + 9] = alpha
      buf[i + 10] = (j < 2 ? w : -end) * s
      buf[i + 11] = s
      i += 12
    }
  }
  function feather(a, b, c, d, t0, t1, span, alpha) {
    if (i >= buf.length) return
    let j = 0
    for (const p of [a, b, c, d]) {
      buf.set(p, i)
      buf[i + 9] = alpha * (0.47 + 0.53 * span)
      buf[i + 10] = j % 2
      buf[i + 11] = 5 + (j < 2 ? t0 : t1)
      j++
      i += 12
    }
  }
  return {
    line,
    glow,
    feather,
    mesh,
    flush() {
      mesh.visible = i > 0
      g.setDrawRange(0, i / 8)
      if (i) {
        data.updateRange.offset = 0
        data.updateRange.count = i
        data.needsUpdate = true
      }
      i = 0
    },
    dispose() {
      scene.remove(mesh)
      mat.dispose()
      g.dispose()
    },
  }
}

// 橢圓環逐節套入，上下節的短軸互成直角。用實體環遮擋遠側邊緣。
function chainMesh(T, scene, level) {
  const ring = new T.TorusGeometry(1, 0.21, 4 + level, 12 + level * 3)
  const attr = ring.attributes.position
  for (let j = 0; j < attr.count; j++) {
    const x = attr.getX(j),
      y = attr.getY(j)
    attr.setX(j, x + (0.86 * x) / Math.hypot(x, y))
  }
  ring.computeVertexNormals()
  const mat = new T.ShaderMaterial({
    vertexShader: `
 varying vec3 n;varying vec3 eye;
 void main(){
 vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
 n=normalize(normalMatrix*mat3(instanceMatrix)*normal);eye=-p.xyz;
 gl_Position=projectionMatrix*p;}`,
    fragmentShader: `varying vec3 n;varying vec3 eye;
 void main(){
 vec3 N=normalize(n);
 float rim=pow(1.-abs(dot(N,normalize(eye))),1.4);
 float edge=pow(max(dot(N,normalize(vec3(-.4,.81,.45))),0.),4.);
 gl_FragColor=vec4(vec3(.16,.025,.32)+vec3(.7,.16,.99)*rim+vec3(.69,.39,1.)*edge,1.);
 }`,
  })
  const mesh = new T.InstancedMesh(ring, mat, 96)
  mesh.frustumCulled = false
  mesh.count = 0
  mesh.name = 'BO_BIND_LINKS'
  const axis = new T.Vector3(),
    up = new T.Vector3(),
    side = new T.Vector3(),
    matrix = new T.Matrix4()
  scene.add(mesh)
  return {
    mesh,
    add(p, b, odd, scale) {
      if (mesh.count === 96) return
      axis.set(b[0] - p[0], b[1] - p[1], b[2] - p[2]).normalize()
      side.set(0, 1, 0).cross(axis).normalize()
      up.crossVectors(side, axis)
      if (odd) {
        up.copy(side)
        side.crossVectors(axis, up)
      }
      matrix
        .makeBasis(axis, up, side)
        .multiplyScalar(scale)
        .setPosition(...p)
      matrix.elements[15] = 1
      mesh.setMatrixAt(mesh.count++, matrix)
      mesh.instanceMatrix.needsUpdate = true
    },
    dispose() {
      scene.remove(mesh)
      mesh.dispose?.()
      ring.dispose()
      mat.dispose()
    },
  }
}

export function createBowFX(T, scene, { tier = 1, height = () => 0, night } = {}) {
  const pen = brush(T, scene),
    { line, glow, mesh } = pen
  const level = Math.min(4, Math.max(0, tier | 0))
  let triple = null, shade = null
  let storm = null
  let gold = null
  let chains = null,
    launch = null,
    rain = null
  let id,
    style,
    S,
    serial = 0,
    active = false,
    disposed = false,
    shots = [],
    effects = [],
    count = 0,
    age = 0
  // 同一支光筆分批繪製，已放出的區域保留自己的時鐘、錨點和命中序號。
  const areas = []
  const snapshot = () => ({serial, style, S, age, effects, rain, shots, count, launch})
  function load(state) {
    ;({serial, style, S, age, effects, rain, shots, count, launch} = state)
  }
  function clear() {
    triple?.begin()
    shade?.begin()
    storm?.begin()
    gold?.begin()
    if (chains) chains.mesh.count = 0
    launch = null
    rain = null
    active = false
    shots = []
    effects = []
    count = 0
    age = 0
    pen.flush()
  }
  function start(name, key, base) {
    if (disposed || !Object.hasOwn(styles, name) || !Number.isSafeInteger(key) || key <= serial) return false
    if (active && (rain || (style.bind && (effects.length || shots.length)))) {
      areas.push(snapshot())
      if (areas.length > 4) areas.shift()
    }
    if (!areas.length) clear()
    else {
      launch = rain = null
      shots = []
      effects = []
      count = age = 0
    }
    serial = key
    id = name
    S = NEW[id]
    style = styles[id]
    if (style.fan && level >= 3 && typeof document !== "undefined") triple ??= tripleInk(T,scene,height,level,night)
    if (style.rain && level >= 3 && typeof document !== "undefined") storm ??= rainInk(T,scene,height,level,night)
    if (style.eagle && level >= 3 && typeof document !== "undefined") gold ??= eagleInk(T,scene,height)
    if (style.bind && level >= 3 && typeof document !== 'undefined') shade ??= bindInk(T,scene,height,level)
    else if (style.bind) chains ??= chainMesh(T, scene, level)
    if (style.hop && point(base)) launch = base.slice()
    active = true
    return true
  }
  function shot(key, q, pose, target) {
    if (
      !active ||
      key !== serial ||
      q?.id !== id ||
      q.hit?.i !== count ||
      count >= S.n ||
      !point(pose?.tip) ||
      !Number.isFinite(q.dir)
    )
      return
    const power = S.hold ? sat(((q.hit.x ?? S.x) - S.min) / (S.x - S.min)) : 1
    shots.push({ q, pose, target, power, trail: [], i: count++, age: 0 })
  }
  function hit(key, p, extra = {}) {
    const owner = key === serial ? (active && {effects, S, shots}) : areas.find(a => a.serial === key)
    if (!owner || !point(p) || owner.effects.length >= 16) return
    if (owner.S===NEW.bowTriple && triple) {
      const i=extra.shot??owner.effects.length
      const q=owner.shots.find(a=>a.i===i)?.q
      owner.effects.push({p,t:0,i,dir:q?.dir??extra.dir??0})
      return
    }
    const root = owner.S.root
    owner.effects.push({ p, t: 0, extra, dir:root && shade ? owner.shots[0]?.q.dir : undefined, life: root ? (extra.elite ? root.elite : root.dur) : 0.28 })
  }
  // 以箭尖為局部原點。翼骨沿前後方向折回，兩層飛羽各沿三次曲線起伏。
  function eagle(p, dir, u, beat, alpha) {
    const x = Math.cos(dir),
      z = Math.sin(dir),
      gold = style.color,
      hot = [1, 0.86, 0.34],
      amber = [1, 0.19, 0.008]
    const at = (a, h, b) => {
      const scale = Math.max(1, Math.hypot(a, h) / 1.035)
      a /= scale
      h /= scale
      return plus(p, (a * x + b * z) * u, h * u, (b * x - a * z) * u)
    }
    const ray = (a, b, w, c = gold, f = 1, end = 0.001) => line(a, b, w * u, c, alpha * f, end * u)
    const spine = at(0, 0.075, -0.42),
      tail = at(0, -0.09, -0.91)
    ray(tail, spine, 0.091, amber, 1, 0.2)
    ray(spine, p, 0.119, hot, 1, 0.001)
    glow(spine, 0.51, gold, 0.83 * alpha)
    ray(at(0, 0.095, -0.19), p, 0.105, hot, 1, 0.001)
    for (let i = -2; i <= 2; i++)
      ray(tail, at(i * 0.096, -0.14 - 0.044 * Math.abs(i), -1.51 + 0.084 * Math.abs(i)), 0.062, gold)
    for (const s of [-1, 1]) {
      const root = at(s * 0.1, 0.055, -0.36),
        elbow = at(s * 0.43, 0.3 + beat * 0.09, -0.19)
      const wrist = at(s * 0.74, 0.48 + beat * 0.2, -0.33)
      ray(root, elbow, 0.135, gold, 1, 0.089)
      ray(elbow, wrist, 0.104, hot, 1, 0.063)
      let previous = null
      const n = 5 + level
      for (let j = 0; j < n; j++) {
        const t = j / (n - 1),
          q = t < 0.55 ? mix(root, elbow, t / 0.55) : mix(elbow, wrist, (t - 0.55) / 0.45)
        const outer = t * t
        const tip = at(
          s * (0.27 + 0.72 * t),
          -0.16 + 0.64 * outer + beat * 0.34 * t,
          -1.13 + 0.38 * outer - 0.18 * Math.sin(pi * t),
        )
        const middle = plus(mix(q, tip, 0.5), 0.065 * x * s * u, 0.125 * u, -0.065 * z * s * u)
        const curve = (t) => mix(mix(q, middle, t), mix(middle, tip, t), t)
        if (previous) {
          // 兩條相鄰弧線間的羽面沿實際翼骨彎曲。亮度往翼端、羽緣遞增，末端留下細分叉。
          const a = (k) => (k < 0.81 ? previous(k) : mix(previous(k), curve(k), (0.59 * (k - 0.81)) / 0.19))
          for (let k = 0; k < 8; k++) {
            const b = k / 8,
              c = (k + 1) / 8
            pen.feather(a(b), curve(b), a(c), curve(c), b, c, t, alpha)
          }
        }
        previous = curve
        for (let k = 0; k < 5; k++)
          ray(
            curve(k / 5),
            curve((k + 1) / 5),
            0.012 + 0.019 * t,
            k < 2 ? amber : gold,
            0.4 + 0.43 * t,
            0.013 + 0.015 * t,
          )
        ray(curve(0.74), tip, 0.055, gold, 0.79)
        glow(tip, 0.077, gold, 0.7 * alpha)
      }
      for (let i = 0; i < 2 + level; i++) {
        const t = i / (2 + level)
        ray(
          at(s * (0.88 - 0.37 * t), 0.35 - 0.34 * t + beat * 0.29, -0.78),
          at(s * (0.99 - 0.25 * t), 0.35 - 0.43 * t + beat * 0.29, -1.32 - 0.44 * t),
          0.028,
          gold,
          0.6,
        )
      }
    }
  }
  function wind(o) {
    const u = age / 0.57,
      fade = sat((1 - u) * 1.7)
    glow(o, 1.38, style.color, fade * 0.8, true)
    for (let j = 0; j < 3; j++) {
      const at = (t) => {
        const a = j * 2.094 + t * 2.86 - u * 7,
          r = (0.32 + 0.83 * u) * (1 - 0.24 * t)
        return plus(o, r * Math.cos(a), 0.08 + u * (0.41 + 0.62 * t), r * Math.sin(a))
      }
      for (let i = 0; i < 14; i++)
        line(
          at(i / 14),
          at((i + 1) / 14),
          0.006 + 0.081 * Math.sin((i * pi) / 14),
          style.color,
          fade,
          0.008 + 0.081 * Math.sin(((i + 1) * pi) / 14),
        )
    }
    for (let i = 0; i < 5 + level * 3; i++) {
      const a = i * 2.4 - u * 4,
        r = (0.37 + 0.94 * u) * (1 - 0.12 * (i % 3)),
        b = 0.13 * Math.cos(i + 19 * u)
      const p = plus(o, Math.cos(a) * r, 0.11 + u * (1 - u) * (2 + (i % 4)), Math.sin(a) * r)
      glow(p, 0.146, [0.24, 0.91, 0.1], 0.75 * fade)
      line(p, plus(p, b, 0.094, -0.094), 0.075, i % 2 ? [0.52, 0.98, 0.067] : [0.016, 0.43, 0.1], fade, 0.001)
      line(p, plus(p, -b, -0.06, 0.05), 0.071, style.color, fade, 0.001)
    }
  }
  function mark(key, z, pose) {
    if (!active || serial !== key || rain || !style.rain || !point(pose?.tip) || !point([z?.x, 0, z?.y])) return
    const ring = Array.from({ length: 32 }, (_, i) => {
      const a = (i * pi) / 16,
        x = z.x + S.shape.r * Math.sin(a),
        y = z.y + S.shape.r * Math.cos(a)
      return [x, height(x, y) + 0.075, y]
    })
    rain = { z, pose, ring, start: age, arrows: new Map() }
  }
  function shower() {
    const { z, pose, ring, start, arrows } = rain,
      t = Number.isFinite(z.t) && z.i < S.n ? S.delay + z.t : age - start,
      col = style.color
    const end = S.delay + (S.n - 1) * S.gap
    if (t > end + 1.32) {
      rain = null
      return
    }
    if (storm) return storm.shower(rain,S,t,end)
    // 同一束箭沿仰射軸張開，有前後差與獨立尾光。
    if (t < 0.27)
      for (let j = -2; j <= 2; j++) {
        const a = j * 2.4,
          speed = 32 + 6 * Math.sin(a),
          v = [j * 0.19, 0.908 + 0.06 * Math.sin(a), 0.41 + 0.19 * Math.cos(a)]
        const p = plus(pose.tip, v[0] * t * speed, v[1] * t * speed, v[2] * t * speed)
        line(pose.tip, plus(p, -v[0] * 0.22, -v[1] * 0.22, -v[2] * 0.22), 0.003, col, 1 - t / 0.27, 0.06)
        arrow(p, v, col, 0.053, 1 - t / 0.27)
      }
    const fade = sat((end + 0.19 - t) / 0.19)
    // 32 個正式高度採樣跨段共用，雙環、羽紋、星芒都在判定圈內。
    const at = (k, r = 1) => {
      const a = (k + 64) % 32,
        i = Math.floor(a),
        p = ring[i],
        b = ring[(i + 1) % 32]
      return [
        z.x + S.shape.r * r * Math.sin((k * pi) / 16),
        p[1] + (b[1] - p[1]) * (a - i),
        z.y + S.shape.r * r * Math.cos((k * pi) / 16),
      ]
    }
    if (fade)
      for (let j = 0; j < 32; j++) {
        for (let h = 0; h < 3; h++) {
          const k = j + h / 3
          line(at(k), at(k + 1 / 3), 0.085, col, fade * 0.92)
          if (j % 4 !== 3) line(at(k, 0.913), at(k + 1 / 3, 0.913), 0.026, col, fade * 0.82)
          const inner = (n) => at(n, 0.72 + 0.095 * Math.cos((n * pi) / 4))
          line(inner(k), inner(k + 1 / 3), 0.036, col, 0.81 * fade)
        }
        if (j % 4 === 0) {
          const a = at(j, 0.97),
            b = at(j, 0.59)
          for (const s of [-1, 1]) {
            const mid = at(j + s * 0.54, 0.814)
            line(a, mid, 0.006, col, fade, 0.06)
            line(mid, b, 0.06, col, fade, 0.002)
          }
          glow(a, 0.62, col, fade, true)
        } else if (j % 2) line(at(j, 0.944), at(j, 0.97), 0.028, col, fade)
      }
    for (let wave = 0; wave < S.n; wave++) {
      const time = t - S.delay - wave * S.gap
      if (time < -0.32 || time > 1.36) continue
      for (let i = 0; i < 4 + level; i++) {
        const n = wave * 9 + i,
          d = time - (i ? Math.sin(n * 2.14) * 0.056 : 0)
        if (!arrows.has(n)) {
          const r = i ? 1.2 + 2.37 * ((n * 0.618) % 1) : 0.43,
            a = n * 2.4
          const x = z.x + r * Math.sin(a),
            y = z.y + r * Math.cos(a)
          arrows.set(n, [x, height(x, y) + 0.022, y])
        }
        const foot = arrows.get(n),
          h = Math.max(0, -d * (29 + 4 * Math.sin(n))),
          s = 0.21 * Math.sin(n * 2.4),
          l = 0.12 + 0.14 * Math.cos(n * 1.7)
        const p = plus(foot, h * s, h, -h * l),
          fade = sat((1.24 - d) / 0.24)
        if (d < 0) {
          const tip = (k) => plus(p, k * s, k, -k * l)
          line(tip(2.2), tip(0.17), 0.001, col, 0.95, 0.071)
          for (let j = 1; j <= 3; j++) line(tip(j * 0.58), tip(j * 0.58 - 0.36), 0.001, col, 0.46 / j, 0.059)
        } else if (d < 0.37) {
          const u = d / 0.37
          glow(foot, 0.84, col, 1.1 * (1 - u), true)
          for (let j = 0; j < 5 + level; j++) {
            const a = j * 2.4 + n,
              r = Math.sqrt(u) * (0.2 + 0.13 * (j % 3)),
              q = plus(foot, r * Math.sin(a), u * (0.2 + (j % 3) * 0.14), r * Math.cos(a))
            glow(q, 0.19 + 0.34 * u, [-0.55, 0.39, 0.21], 0.81 * (1 - u))
            line(q, plus(q, 0, 0.07, 0), 0.021, col, 1 - u, 0.001)
          }
        }
        if (d < 0) arrow(p, [-s, -0.986, l], col, 0.063, fade)
        else {
          const tail = plus(p, s * 0.55, 0.55, -l * 0.55)
          line(p, tail, 0.007, [-0.34, 0.17, 0.095], fade)
          for (const sign of [-1, 1])
            line(
              plus(tail, 0.022 * sign, 0, -0.021 * sign),
              mix(tail, p, 0.19),
              0.012,
              [-0.81, 0.59, 0.25],
              fade,
              0.003,
            )
        }
      }
    }
  }
  function bind(e) {
    const p = e.extra.anchor?.() ?? e.p
    if (!point(p) || e.extra.ended?.()) return false
    const [x, , z] = p,
      o = [x, height(x, z) + 0.046, z],
      u = sat(e.t / 0.41),
      fade = sat((e.life - e.t) / 0.24)
    glow(o, 1.42, [0, 0, 0], 0.95 * fade, true)
    glow(o, 1.12, style.color, 0.58 * fade, true)
    for (let j = 0; j < 2; j++) {
      const link = (t) => {
        const a = t * 5.28 + j * pi + 0.16 * Math.sin(age * 4),
          r = 0.89 - 0.59 * t
        return plus(o, r * Math.cos(a), 0.072 + 0.76 * t * t + 0.08 * Math.sin(pi * t), r * Math.sin(a))
      }
      let dist = 0,
        index = 0
      for (let i = 0; i < 90; i++) {
        const a = link(i / 90),
          b = link((i + 1) / 90)
        const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
        dist += d
        if (dist < 0.166) continue
        dist -= 0.166
        const f = sat((u - i / 90) * 12) * fade
        if (f > 0) {
          const pos = mix(a, b, 1 - dist / d)
          chains.add(pos, b, index % 2, 0.061 * f)
          glow(pos, 0.186, style.color, 0.42 * f)
        }
        index++
      }
      if (u < 1) glow(link(u), 0.26, style.color, fade)
    }
    return true
  }
  function focus(p, u, col) {
    for (let j = 0; j < 7 + level * 3; j++) {
      const t = (j * 0.618 + age * 2.7) % 1,
        r = (1 - t) * 0.58,
        a = j * 2.4 + age
      const at = (k) => plus(p, k * r * Math.sin(a), k * r * Math.cos(a), -r * k)
      line(at(1.45), at(0.65), 0.001, col, 1.4 * u * Math.sin(pi * t), 0.049)
    }
    for (let j = 0; j < 3; j++) {
      const r = (j === 1 ? 0.18 : 0.1) * u,
        axis = j === 0 ? [r, 0, 0] : j === 1 ? [0, r, 0] : [0, 0, r]
      for (const s of [-1, 1]) line(p, plus(p, ...axis.map((v) => s * v)), 0.095 * u, col, 1.6, 0.001)
    }
  }
  function pull(p, u, col) {
    const full = age - S.hold.full,
      flash = full < 0 ? 0 : Math.exp(-full * 17)
    const power = u * (0.83 + 0.17 * Math.cos(age * 26))
    glow(p, 0.53 + 0.25 * power + flash * 0.46, col, 0.95 * u + 1.9 * flash)
    glow(p, 0.23, col, 1.8 * power)
    for (let j = 0; j < 12 + level * 6; j++) {
      const t = (j * 0.618 + age * (1.22 + 0.13 * (j % 3))) % 1,
        r = (1 - t) * (0.92 + 0.24 * (j % 3)),
        a = j * 2.4 + age * 1.4
      const at = (k) => plus(p, k * r * Math.sin(a), k * r * Math.cos(a), 0.68 * k * r * Math.sin(2.7 * a))
      const q = at(1),
        f = u * Math.sin(pi * t)
      line(at(1.41), q, 0.001, col, f * 2.14, 0.035)
      glow(q, 0.082 + 0.05 * t, col, 3.3 * f)
    }
    for (let j = 0; j < 3; j++) {
      const a = j * 2.094 + age * 5
      const at = (t) => {
        const r = 0.61 * (1 - t) + 0.06,
          b = a + 2.4 * t
        return plus(p, r * Math.sin(b), r * Math.cos(b), -0.61 * (1 - t))
      }
      for (let k = 0; k < 13; k++) line(at(k / 13), at((k + 1) / 13), 0.003 + (0.018 * k) / 13, col, power * 1.18)
    }
    if (full >= 0)
      for (const s of [-1, 1])
        for (let j = 0; j < 3; j++) {
          const d = s * (0.13 + flash * 0.64) * (j === 1 ? 1.3 : 0.78)
          line(p, plus(p, j === 0 ? d : 0, j === 1 ? d : 0, j === 2 ? d : 0), 0.034, col, 1 + flash, 0.001)
        }
  }
  function impact(e, col) {
    const t = e.t,
      fade = sat(1 - t / 0.36),
      r = (style.quick || style.fan ? 0.86 : 1.49) * Math.sqrt(t / 0.36)
    const p = e.p
    glow(p, 1.48 * fade, col, (style.fan ? 0.83 : 2.2) * fade)
    glow(p, 0.45 * fade, col, 3 * fade)
    glow([p[0], height(p[0], p[2]) + 0.048, p[2]], 1.95 * fade, col, 1.45 * fade, true)
    const n = 24 + level * 4
    for (let j = 0; j < n; j++) {
      const ring = (a) =>
        plus(
          p,
          r * Math.sin((a * 2 * pi) / n),
          r * 0.84 * Math.cos((a * 2 * pi) / n),
          r * 0.43 * Math.cos((a * 2 * pi) / n),
        )
      line(ring(j), ring(j + 1), 0.054 * fade, col, 0.92 * fade)
    }
    for (let i = 0; i < 12 + level * 6; i++) {
      const a = i * 2.4,
        b = i * 1.76,
        d = r * (0.34 + 0.94 * ((i * 0.718) % 1))
      const at = (u) => plus(p, u * d * Math.cos(a), u * d * Math.sin(a) - 3 * t * t, u * d * Math.sin(b))
      line(at(0.7 + t * 0.7), at(1), 0.002, col, fade * 1.45, 0.024)
      glow(at(1), 0.081, col, 1.45 * fade)
    }
  }

  function burst(p, t, col) {
    const u = t / 0.28
    if (u >= 1) return
    for (let j = 0; j < 7 + level * 3; j++) {
      const a = j * 2.4,
        r = (0.22 + 0.09 * (j % 5)) * Math.sqrt(u),
        b = j * 1.76
      const at = (k) => plus(p, r * k * Math.cos(a), r * k * Math.sin(a) - 0.14 * u * u, r * k * Math.sin(b))
      line(at(u * 0.79), at(1), 0.058 * (1 - u), col, 1.6 * (1 - u), 0.001)
    }
  }
  // 連續梭形箭尖。從箭尾收進軸線，最亮處在尖端後方，不畫橫向翼片。
  function arrow(p, v, col, w, fade) {
    const at = (d) => plus(p, -v[0] * d, -v[1] * d, -v[2] * d)
    const shaft = at(0.58),
      neck = at(0.17)
    line(shaft, neck, 0.001, col, fade, w * 0.54)
    line(neck, p, w * 0.54, col, fade, 0.0001)
    line(shaft, p, 0.016, [1, 0.91, 0.72], fade, 0.0001)
    glow(neck, 0.126, col, 0.6 * fade)
  }
  // 只讀規則的水平進度。用當格目標和命中半徑求入射高度，未鎖定時保留弓尖離地高。
  function elevation(a,p) {
    const {q,target:m}=a, start=a.origin??a.pose.tip
    const floor=height(p[0],p[2])
    const lift=a.lift??=Math.max(.45,start[1]-height(start[0],start[2]))
    let y=floor+lift
    if(m?.cb?.hp>0 && !q.seen?.has(m)){
      const x=m.X-q.x,z=m.Y-q.y,s=Math.sin(q.dir),c=Math.cos(q.dir)
      const r=(m.cb.body??.6)+S.shape.w, side=x*c-z*s, forward=x*s+z*c
      if(forward>=0 && Math.abs(side)<=r){
        const reach=q.d+forward-Math.sqrt(Math.max(0,r*r-side*side))
        const body=(m.g?.position.y??m.y??height(m.X,m.Y))+(m.cb.h||.6)
        y=start[1]+(body-start[1])*sat(q.d/Math.max(.01,reach))
      }
    }
    // 山脊在射線上時提早抬箭，越過後再落回原軌跡。
    for(const d of [-.8,-.4,.4,.8]){
      if(q.d+d<=0 || q.d+d>S.shape.range)continue
      y=Math.max(y,height(p[0]+d*Math.sin(q.dir),p[2]+d*Math.cos(q.dir))+.45-Math.abs(d)*.55)
    }
    return Math.max(y,floor+.4)
  }
  function flight(a, dt) {
    const { q, pose, trail } = a
    const { width, length } = style,
      col = style.fan
        ? [
            [0.005, 0.43, 0.97],
            [0.12, 1, 1],
            [0.005, 0.93, 0.74],
          ][a.i]
        : style.color
    const w = width * (style.charge ? 0.48 + 0.52 * a.power : 1)
    a.age += trail.length ? dt : Math.min(dt, q.d / S.shape.speed)
    // 收據比畫面晚到時，裁掉已畫過頭的尾跡。
    if (q.over && trail.length && trail.at(-1).d > q.d) {
      while (trail.length && trail.at(-1).d >= q.d) trail.pop()
      a.done = 0
    }
    if (!a.done) {
      if (![q.x, q.y, q.d].every(Number.isFinite) || q.d < 0 || q.d > S.shape.range + 0.001) return false
      const p = mix(pose.tip, [q.x, pose.tip[1], q.y], sat(q.d / 1.35))
      p[1]=elevation(a,p)
      if (style.fan && !triple && !q.over) {
        const spread = (a.i - 1) * 0.24 * Math.sin(pi * sat(q.d / 3.44))
        p[0] += spread * Math.cos(q.dir)
        p[2] -= spread * Math.sin(q.dir)
        p[1] -= spread * 0.88
      }
      // 收據可能早於鬆弦後第一次骨架更新，按箭序對應，不能另跑飛行計時器。
      const contact=effects.find(e=>e.t===0 && (e.i??e.extra?.shot??0)===a.i)
      if(contact){
        p[1]=contact.p[1]
        if(q.over){
          a.impact=contact.p
          p[0]=contact.p[0];p[2]=contact.p[2]
        }
      }else p[1]=Math.max(p[1],height(p[0],p[2])+.3)
      if (!trail.length) trail.push({ p: pose.tip, d: 0 })
      if (contact || q.d > trail.at(-1).d) trail.push({ p, d: q.d })
      while (trail.length > 2 && trail[1].d < q.d - length) trail.shift()
      if (q.over) a.done = age || 1e-9
    }
    // 僅延長殘筆，不延長飛箭。末箭離弦後才讓前兩筆變淡。
    const hold=style.fan && triple ? (2-a.i)*S.gap+.065 : 0
    const fade = a.done ? 1 - Math.max(0,age-a.done-hold) / (style.fade || 0.105) : 1
    if (fade <= 0 || a.age > S.shape.range / S.shape.speed + 0.4) return false
    if (style.fan && triple) { triple.fly(a,trail.at(-1),fade); return true }
    if (style.bind && shade) { shade.fly(a,trail.at(-1),fade,effects.length>0); return true }
    if (style.eagle && gold) { gold.fly(a,trail.at(-1),fade,effects.at(-1)); return true }
    const front = trail.at(-1),
      prev = trail.at(-2),
      tangent = prev && front.p.map((x, i) => x - prev.p[i])
    const v =
      tangent && Math.hypot(...tangent) > 0.001
        ? tangent.map((x) => x / Math.hypot(...tangent))
        : [Math.sin(q.dir), 0, Math.cos(q.dir)]
    for (let j = 1; j < trail.length; j++) {
      const A = trail[j - 1],
        B = trail[j],
        r = sat(1 - (front.d - A.d) / length),
        s = sat(1 - (front.d - B.d) / length)
      const from = r ? A.p : mix(A.p, B.p, sat((front.d - length - A.d) / (B.d - A.d)))
      const widthAt = (u) => w * u * sat(((1 - u) * length) / 0.39)
      line(from, B.p, widthAt(r), col, (style.charge ? 0.59 + 1.1 * a.power : 1.4) * fade, widthAt(s))
      for (let k = 0; k < level; k++) {
        const dy = (k % 2 ? 1 : -1) * (0.045 + 0.036 * (k >> 1))
        line(
          plus(from, 0, dy * (1 - r), 0),
          plus(B.p, 0, dy * (1 - s), 0),
          0.003,
          col,
          0.6 * fade,
          0.012 * sat(((1 - s) * length) / 0.28),
        )
      }
    }
    // 螺旋與副筆也沿已飛過的高度走，避免尾巴在山脊兩側直接拉直線。
    function trailAxis(u){
      const p=mix(trail[0].p,front.p,u)
      const d=trail[0].d+(front.d-trail[0].d)*u
      for(let j=1;j<trail.length;j++){
        const l=trail[j-1],r=trail[j]
        if(r.d<d || r.d===l.d)continue
        p[1]=l.p[1]+(r.p[1]-l.p[1])*(d-l.d)/(r.d-l.d)
        break
      }
      return p
    }
    // 低、中畫質的細藍箭容易和快射混淆。沿用破甲火花的銅色，保留藍尾與既有筆數。
    const heavyTip = level <= 1 && style.metal
    if (style.metal) {
      glow(front.p, 0.38, heavyTip ? style.impact : col, fade * 1.6)
    }
    if (style.hop) {
      glow(front.p, 0.38, col, fade)
      for (let j = 0; j < 2 + level; j++) {
        const at = (u) => {
          const a = j * 2.4 + u * 5 + age * 4,
            r = (1 - u) * 0.24
          return plus(trailAxis(u), Math.cos(a) * r, Math.sin(a) * r, 0)
        }
        for (let k = 0; k < 11; k++)
          line(
            at(k / 11),
            at((k + 1) / 11),
            0.006 + k * 0.001,
            j % 2 ? col : [0.55, 1, 0.12],
            fade * 0.9,
            k === 10 ? 0.001 : 0.007 + k * 0.001,
          )
      }
    }
    if (style.fan) glow(front.p, 0.41, col, fade * 0.85)
    if (style.quick) {
      glow(front.p, 0.35, col, fade * 0.92)
      const tip = front.p,
        tail = trail[0].p
      for (let k = 0; k < level + 2; k++) {
        const h = (k % 2 ? 1 : -1) * (0.1 + k * 0.015)
        const m = plus(trailAxis(0.28 + 0.11 * k), 0, h, 0)
        line(mix(tail, m, 0.66), m, 0.001, col, 0.76 * fade, 0.012)
        line(m, tip, 0.012, col, 0.7 * fade, 0.001)
      }
    }
    if (style.charge) {
      glow(front.p, 0.54, col, fade * 1.35)
      for (let j = 0; j < level + 1; j++) {
        const at = (u) => {
          const d = Math.sin(pi * u) * (0.058 + 0.033 * j),
            a = u * 6.28 + j * 2.4 + age * 11
          return plus(trailAxis(u), d * Math.cos(a), d * Math.sin(a), 0)
        }
        for (let k = 0; k < 18; k++)
          line(at(k / 18), at((k + 1) / 18), 0.022, col, fade * 0.76, k === 17 ? 0.001 : 0.022)
      }
    }
    if (style.eagle) eagle(front.p, q.dir, 0.7 + 0.3 * sat(front.d / 1.6), Math.sin(a.age * 25 + 0.45), fade)
    if (!a.done) arrow(front.p, v, heavyTip ? style.impact : col, heavyTip ? w * 1.7 : w, fade)
    if (a.age < 0.12 && point(pose.string) && pose.ends?.length === 2 && pose.ends.every(point)) {
      const u = a.age / 0.12
      if (style.quick) glow(pose.string, 0.33, col, 1 - u)
      for (const end of pose.ends)
        line(end, mix(pose.string, pose.tip, 0.55 * Math.sin(pi * u)), 0.013, col, 1 - u, 0.037)
    }
    return true
  }
  function update(dt, pose, key = serial) {
    if (key !== serial) return
    if ((!active && !areas.length) || !Number.isFinite(dt) || dt < 0) return
    if (chains) chains.mesh.count = 0
    triple?.begin()
    shade?.begin()
    storm?.begin()
    gold?.begin()
    if (areas.length) {
      const current = snapshot()
      for (let i = areas.length - 1; i >= 0; i--) {
        load(areas[i])
        draw(dt,pose)
        if ((rain || effects.length || shots.length) && age < 10) areas[i] = snapshot()
        else areas.splice(i,1)
      }
      load(current)
    }
    if (active) draw(dt,pose)
    triple?.finish()
    shade?.finish()
    storm?.finish()
    gold?.finish()
    pen.flush()
  }
  function draw(dt,pose) {
    age += dt
    if (style.hop && age < 0.59) {
      if (!launch && point(pose?.base)) launch = pose.base.slice()
      if (launch) wind(launch)
    }
    if (style.fan && triple && !count && !effects.length) triple.draw(pose,age,S.at)
    if (style.bind && shade && !count && !effects.length && age<S.at) shade.draw(pose,age,S.at)
    if (rain) shower()
    else if (style.rain && storm && age < S.at) storm.draw(pose,sat(age/S.at),age)
    if (style.eagle && !count && point(pose?.tip) && age < 2.5) {
      const u = sat(age / S.at)
      const p = pose.tip,
        d = pose.string
      if (gold) gold.draw(pose,u,age)
      else focus(p, u, style.color)
      if (!gold && point(d) && u > 0.23)
        eagle(plus(p, 0, 0.16, 0.32), Math.atan2(p[0] - d[0], p[2] - d[2]), 0.62 * u, 0.84, u * 0.82)
    }
    if (style.charge && !count && point(pose?.tip) && age <= 3.2) {
      const u = sat(age / S.hold.full)
      pull(pose.tip, u, style.color)
    }
    if (style.focus && !count && point(pose?.tip) && age < 3.5) {
      focus(pose.tip, sat(age / S.at), style.color)
      glow(pose.tip, 0.57, style.color, 1.2 * sat(age / S.at))
    }
    if(style.fan && triple && shots.length)triple.wind(shots)
    shots = shots.filter((a) => flight(a, dt))
    effects = effects.filter((e) => {
      e.t += dt
      if (style.fan && triple) return triple.impact(e)
      if (style.bind && shade) return shade.impact(e)
      if (style.rain && storm) return storm.impact(e)
      if (style.eagle && gold) return gold.impact(e,e === effects[0])
      if (style.charge || style.eagle || style.quick || style.fan) {
        impact(e, style.color)
        return e.t < 0.36
      }
      if (style.bind) {
        if (e.t < 0.36) impact(e, style.color)
        return e.t < e.life && bind(e)
      }
      if (style.metal || style.rain || style.hop) impact(e, style.impact || style.color)
      else burst(e.p, e.t, style.color)
      if (style.hop && e.t < 0.28)
        for (let j = 0; j < 7; j++) {
          const a = j * 2.4,
            r = Math.sqrt(e.t)
          line(
            plus(e.p, r * Math.cos(a), r * Math.sin(a), -r),
            plus(e.p, 1.29 * r * Math.cos(a), 1.29 * r * Math.sin(a), -r * 0.7),
            0.073,
            style.color,
            1 - e.t / 0.28,
            0.001,
          )
        }
      if (style.metal && e.t < 0.26) {
        for (let j = 0; j < 6 + level * 2; j++) {
          const a = j * 2.4,
            y = 1.35 + (j % 3) * 0.44 - 4 * e.t
          const at = (t) => plus(e.p, Math.cos(a) * t, y * t, -(0.2 + Math.sin(a * 0.9)) * 0.75 * t)
          line(at(e.t * 2), at(e.t * 3.1), 0.044, style.impact, 1.4 - e.t * 4, 0.005)
        }
      }
      return e.t < e.life
    })
  }
  return {
    start,
    mark,
    shot,
    hit,
    update,
    mesh,
    // 筆刷批次不一定用 mesh，依仍在播放的箭、落點和區域判斷。
    get lingering(){return !!(areas.length || rain || shots.length || effects.length)},
    trim(key,n){if(key===serial)shots=shots.filter(a=>a.i<n)},
    interrupt(key) {
      if (key === undefined) areas.length = 0
      else if (key !== serial) {
        const i = areas.findIndex(a => a.serial === key)
        if (i >= 0) areas.splice(i,1)
        return
      }
      clear()
    },
    dispose() {
      areas.length = 0
      clear()
      triple?.dispose()
      shade?.dispose()
      storm?.dispose()
      gold?.dispose()
      chains?.dispose()
      pen.dispose()
      disposed = true
    },
  }
}
// 遠端只吃已驗過的演出事件，不碰戰鬥、傷害。用對方插值時間、射向與正式速度重播，火花只認收據。
export function remoteBow(fx, { id, serial, k, pose, origin, held = 0, wall, spot }) {
  if (
    !(k >= 0.25 && k <= 2) ||
    !point(origin) ||
    !Number.isFinite(held) ||
    held < 0 ||
    held > 3 ||
    !fx.start(id, serial, pose()?.base)
  )
    return
  const me = { X: origin[0], Y: origin[1], head: origin[2] }
  const c = startCast(id, { me, d: { atkSpeed: 1 / k }, cast: serial }),
    W = {
      me,
      shots: [],
      zones: [],
      enemies: () => [],
      wall,
      move() {},
      cue(name, src, q) {
        if (name === 'mark') fx.mark(serial, point(spot) ? { x: spot[0], y: spot[2] } : { x: q.x, y: q.y }, pose())
        if (name === 'shot') {
          q.first = Math.max(0, src.t - src.time.at - q.hit.i * src.time.gap)
          const at = pose()
          // 後躍可能被牆截住。從鬆弦時的位置量飛行和命中距離。
          if (id === 'bowHop' && point(at?.base)) {
            me.X = q.x = at.base[0]
            me.Y = q.y = at.base[2]
          }
          fx.shot(serial, q, at)
        }
      },
    }
  let releaseAt = c.S.hold ? Math.max(held,c.S.hold.min) : 0
  const pending = []
  function reconcile() {
    for (const row of pending) {
      if (row.done) continue
      const q = W.shots[row.i]
      if (!q) continue
      if (row.stop) {
        const d = Math.min(c.S.shape.range,Math.hypot(row.p[0]-me.X,row.p[2]-me.Y))
        if (q.d < d && !q.over) continue
        if (q.d >= d) {
          q.d = d
          q.x = row.p[0]
          q.y = row.p[2]
          q.over = true
        }
      }
      row.done = true
      fx.hit(serial,row.p,{...row.extra,shot:row.i,dir:q.dir})
    }
  }
  let elapsed = 0,
    closed = false,
    last = -1
  return {
    get fired(){return c.hits},
    limit(n){
      if(c.S.shape.t!=='shot'||!Number.isInteger(n)||n<1||n>=c.S.n)return
      c.S={...c.S,n}
      fx.trim?.(serial,n)
    },
    releaseAt(seconds) {
      if(c.S.hold&&!c.loose&&Number.isFinite(seconds))releaseAt=Math.min(3,Math.max(seconds,c.S.hold.min))
    },
    markAt(p){if(point(p))spot=p},
    update(t) {
      if (closed || !Number.isFinite(t) || t < elapsed || t > 10) return
      const dt = t - elapsed
      elapsed = t
      // 第一次更新可能跨過整段蓄力，只有鬆弦後的時間屬於出箭。
      if (c.S.hold && !c.loose && t >= releaseAt) {
        c.held = releaseAt
        release(c)
      }
      const play = Math.max(0, t - Math.max(t-dt,releaseAt))
      if (play > 0) stepCast(c, play, W)
      for (const q of W.shots) {
        stepShot(q, q.first ?? dt, W)
        q.first = null
      }
      reconcile()
      fx.update(dt, pose(), serial)
    },
    receipt(index, p, extra) {
      if (
        closed ||
        !Number.isInteger(index) ||
        index <= last ||
        index >= 16 ||
        !point(p) ||
        Math.hypot(p[0] - me.X, p[2] - me.Y) > (c.S.shape.range || c.S.shape.dist) + 7
      )
        return
      if (c.S.shape.t !== 'shot') {
        last = index
        fx.hit(serial, p, { elite: extra?.elite === true })
        return
      }
      const i = extra?.shot ?? (c.S.n > 1 ? index : 0)
      if (!Number.isInteger(i) || i < 0 || i >= (c.S.n || 1)) return
      const pierce = c.S.hold && releaseAt < c.S.hold.full ? 0 : c.S.shape.pierce
      const used = pending.filter(row => row.i === i).length
      if (used > pierce) return
      last = index
      pending.push({i,p:p.slice(),stop:used===pierce,extra:{elite:extra?.elite===true,...(c.S.root?{target:extra?.target}:{})}})
      reconcile()
    },
    interrupt() {
      closed = true
      fx.interrupt(serial)
    },
  }
}
