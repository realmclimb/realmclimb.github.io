// 12-22 空氣裡的生氣。白天草原飄著花粉與棉絮，蝴蝶繞著花飛；入夜改成一閃一閃的螢火蟲。下雨都躲起來。
// 位置全在顯示卡上依時間算，CPU 每格只給時間與鏡頭位置。只有超高、極限才有。
import { field } from './meadow.mjs'
export const AIR = { ultra: { motes: 260, butterflies: 0 }, extreme: { motes: 900, butterflies: 26 } }
const BOX = 44
export const ROAM = 2.6
// 整個活動範圍都要是草地：中心、內圈六點、外圈十二點，窄石板路和小水溝也躲不過。
export function meadowSpot(green, X, Y) {
  if (!green(X, Y)) return false
  for (let q = 0; q < 18; q++) { const r = q < 6 ? ROAM * .5 : ROAM + .1, a = q * (q < 6 ? 1.0472 : .5236); if (!green(X + Math.cos(a) * r, Y + Math.sin(a) * r)) return false }
  return true
}
export function createAirlife(T, { scene, wind, ground, meadow }) {
  const group = new T.Group(), u = {
    ...meadow, uT: wind, calm: { value: 1 }, eye: { value: new T.Vector3() }, night: { value: 0 }, dry: { value: 1 }, scale: { value: 900 }, light: { value: new T.Color(1, 1, 1) },
  }
  group.name = '空氣生氣'
  scene.add(group)
  const motes = new T.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, fog: false,
    vertexShader: 'attribute vec3 seed;uniform float night,dry,scale,calm;uniform vec3 eye;varying vec2 v;\n' + field + `
     void main(){
      float s=seed.z;
      vec3 p=position*vec3(${BOX}.0,1.,${BOX}.0);
      p.xz+=vec2(.42,.19)*uT*mix(.6+s,.12,night)+vec2(sin(uT*.31+s*40.),cos(uT*.27+s*70.))*1.4;
      p.xz=eye.xz+mod(p.xz-eye.xz,${BOX}.0)-${BOX / 2}.0;
      // 每一顆都用自己腳下的地面高度；石板、水面、屋內沒有草，就不出現。
      vec4 m=textureLod(turfM,(p.xz+vec2(600.,550.))/160.,0.);
      float land=turfFloor(p.xz);
      float high=mix(.3+position.y*2.4,.30+position.y*1.5,night)+.30*sin(uT*(.5+s)+s*31.);
      p.y=land+high;
      vec4 e=viewMatrix*vec4(p,1.);
      float d=-e.z;
      // 螢火蟲：慢慢亮起、停一下、暗掉，各有各的節奏
      float blink=smoothstep(.15,.75,sin(uT*(.7+1.1*s)+s*90.));
      float fade=smoothstep(1.4,3.5,d)*(1.-smoothstep(${(BOX * .3).toFixed(1)},${(BOX * .5).toFixed(1)},length(p.xz-eye.xz)));
      fade*=smoothstep(.18,.55,m.r)*turfClear(p.xz)*calm;
      v=vec2(fade*dry*mix(.30+.35*s,.95*blink,night),night);
      gl_Position=projectionMatrix*e;
      gl_PointSize=clamp(mix(.030+.030*s,.20,night)*scale/max(d,.5),1.2,34.);
     }`,
    fragmentShader: `varying vec2 v;uniform vec3 light;
     void main(){vec2 c=gl_PointCoord*2.-1.;float r=dot(c,c);if(r>1.)discard;
      float core=exp(-r*mix(3.2,15.,v.y))*mix(1.,1.25,v.y),glow=(exp(-r*3.2)-.04)*.42*v.y;
      gl_FragColor=vec4(mix(light*vec3(1.,.93,.74),vec3(.74,1.,.30),v.y)*(core+glow)*v.x,1.);}`,
  })
  const wings = new T.ShaderMaterial({
    uniforms: u, side: T.DoubleSide,
    vertexShader: `attribute vec4 home;uniform float uT,night,dry;uniform vec3 eye;varying vec3 tint;varying vec2 at;
     void main(){
      float s=home.w,t=uT*(.55+.3*s)+s*50.;
      vec2 o=vec2(sin(t)*2.1+sin(t*2.3)*.6,cos(t*.83)*2.1+cos(t*1.9)*.6);
      // 不論怎麼飛都不超出檢查過的草地範圍
      o/=sqrt(1.+dot(o,o)/${(ROAM * ROAM).toFixed(2)});
      vec3 c=home.xyz+vec3(o.x,.55+.35*sin(t*1.7)+.16*sin(t*5.1),o.y);
      vec2 dir=normalize(vec2(cos(t)*2.1+cos(t*2.3)*1.38,-sin(t*.83)*1.74-sin(t*1.9)*1.14)+1e-3);
      float flap=sin(uT*(15.+6.*s)+s*20.)*1.05+.25;
      float side=sign(position.x);
      vec3 l=vec3(position.x*cos(flap),abs(position.x)*sin(flap),position.z)*.115*(1.-night)*step(.5,dry);
      vec3 p=c+vec3(dir.y,0.,-dir.x)*l.x+vec3(0.,1.,0.)*l.y+vec3(dir.x,0.,dir.y)*l.z;
      tint=s<.4?vec3(.98,.86,.32):s<.7?vec3(.95,.95,.98):vec3(.45,.66,1.);
      at=position.xz;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
     }`,
    fragmentShader: `varying vec3 tint;varying vec2 at;uniform vec3 light;
     void main(){float e=smoothstep(.62,.98,length(at*vec2(1.,.92)));gl_FragColor=vec4(mix(tint,vec3(.09,.07,.07),e)*light,1.);}`,
  })
  let tier = null, set = null, flock = null, lastX = 1e9, lastZ = 1e9
  function clear() { for (const m of group.children.slice()) { group.remove(m); m.geometry.dispose() } flock = null }
  function quality(name) {
    if (name === tier) return
    tier = name; set = AIR[name] || null
    clear(); lastX = lastZ = 1e9
    group.visible = !!set
    if (!set) return
    const rnd = i => { const x = Math.sin(i * 91.7 + 13.1) * 43758.5453; return x - Math.floor(x) }
    const n = set.motes, a = new Float32Array(n * 3), b = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { a.set([rnd(i), rnd(i + .37), rnd(i + .71)], i * 3); b.set([0, 0, rnd(i + .11)], i * 3) }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(a, 3)); g.setAttribute('seed', new T.BufferAttribute(b, 3))
    const dots = new T.Points(g, motes)
    dots.frustumCulled = false; dots.renderOrder = 12
    group.add(dots)
    if (!set.butterflies) return
    const w = new T.InstancedBufferGeometry()
    // 一邊兩片翅膀，前大後小
    const shape = [0, 0, -.1, 1, 0, .75, .92, 0, -.05, 0, 0, -.1, .92, 0, -.05, .62, 0, -.8, 0, 0, -.1, -1, 0, .75, -.92, 0, -.05, 0, 0, -.1, -.92, 0, -.05, -.62, 0, -.8]
    w.setAttribute('position', new T.BufferAttribute(new Float32Array(shape), 3))
    flock = new T.InstancedBufferAttribute(new Float32Array(set.butterflies * 4), 4)
    w.setAttribute('home', flock); w.instanceCount = set.butterflies
    const m = new T.Mesh(w, wings)
    m.frustumCulled = false
    group.add(m)
  }
  // green(X,Y)：那一點有沒有草
  function update(camera, sun, rain, height, green, night, fighting, dt = 1 / 60) {
    if (!set) return
    u.eye.value.copy(camera.position)
    u.scale.value = height * camera.projectionMatrix.elements[5] * .5
    u.night.value = night
    u.calm.value += ((fighting ? .3 : 1) - u.calm.value) * Math.min(1, dt * 2)
    u.dry.value = Math.max(0, 1 - rain * 3)
    u.light.value.copy(sun.color).multiplyScalar(Math.min(1.1, .35 + sun.intensity * .7))
    // 蝴蝶跟著玩家搬家：離太遠的挪到附近有草的地方，在畫面外才搬
    if (flock && Math.hypot(camera.position.x - lastX, camera.position.z - lastZ) > 5) {
      lastX = camera.position.x; lastZ = camera.position.z
      let dirty = false
      for (let i = 0; i < flock.count; i++) {
        const k = i * 4, dx = flock.array[k] - camera.position.x, dz = flock.array[k + 2] - camera.position.z
        if (flock.array[k + 3] && dx * dx + dz * dz < 900) continue
        const a = Math.random() * 6.283, r = 9 + Math.random() * 19, x = camera.position.x + Math.cos(a) * r, z = camera.position.z + Math.sin(a) * r
        // 活動範圍內都要是草地，才不會穿牆、飛進屋裡或水上
        if (!meadowSpot(green, x + 600, 550 - z)) { flock.array[k + 3] = 0; flock.array[k + 1] = -999; dirty = true; continue }
        flock.array.set([x, ground(x + 600, 550 - z), z, .02 + Math.random() * .97], k); dirty = true
      }
      if (dirty) flock.needsUpdate = true
    }
  }
  return { quality, update, group, u }
}
