// 12-22 樹冠葉片。原本的樹冠是一整顆包起來的外殼，近看像捏出來的黏土。
// 這裡在外殼表面灑上數千片真的葉子，顏色直接取自那一點的樹冠貼圖，所以整體色調不變，
// 只是輪廓變蓬鬆、有葉子的明暗，風吹會抖。只畫鏡頭附近的樹，遠處自然縮回原本的外殼。
export const LEAVES = {
  high: { count: 2600, reach: 26, trees: 10, size: 1.22 },
  ultra: { count: 5200, reach: 40, trees: 18, size: 1.05 },
  extreme: { count: 9000, reach: 60, trees: 34, size: .92 },
}
// 各樹種葉片：長、寬（公尺）、離開表面的角度、下垂
export const SHAPE = {
  oak: [.27, .115, .62, .16], birch: [.23, .098, .55, .24], fir: [.34, .040, .42, .46], pine: [.34, .040, .42, .46],
}
// 依三角形面積灑點。固定亂數，重整後每棵樹長得一樣；任何前綴都平均分布。
export function scatter(...a) { const job = scatterSteps(...a); for (;;) { const r = job.next(); if (r.done) return r.value } }
// 同一份灑點，可以中途停下：late() 回報這一格的時間用完了沒。
export function* scatterSteps(geometry, count, seed = 1, bottom = .12, late = () => false) {
  const p = geometry.attributes.position.array, n = geometry.attributes.normal.array, t = geometry.attributes.uv.array
  const ix = geometry.index?.array, tris = (ix ? ix.length : p.length / 3) / 3
  let s = seed >>> 0
  const rnd = () => ((s = Math.imul(s ^ s >>> 15, s | 1), s ^= s + Math.imul(s ^ s >>> 7, s | 61)) ^ s >>> 14, s = s + 0x6D2B79F5 | 0, ((Math.imul(s ^ s >>> 15, 1 | s) ^ s >>> 14) >>> 0) / 4294967296)
  const sums = new Float64Array(tris)
  let total = 0
  for (let i = 0; i < tris; i++) {
    const a = (ix ? ix[i * 3] : i * 3) * 3, b = (ix ? ix[i * 3 + 1] : i * 3 + 1) * 3, c = (ix ? ix[i * 3 + 2] : i * 3 + 2) * 3
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]
    // 地面附近的樹幹、樹根不灑
    const low = (p[a + 1] + p[b + 1] + p[c + 1]) / 3
    if (low > bottom) total += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
    sums[i] = total
    if ((i & 127) === 127 && late()) yield
  }
  const at = new Float32Array(count * 3), up = new Float32Array(count * 3), uv = new Float32Array(count * 2)
  for (let k = 0; k < count; k++) {
    const want = rnd() * total
    let lo = 0, hi = tris - 1
    while (lo < hi) { const m = lo + hi >> 1; if (sums[m] > want) hi = m; else lo = m + 1 }
    let u = rnd(), v = rnd()
    if (u + v > 1) { u = 1 - u; v = 1 - v }
    const w = 1 - u - v, a = ix ? ix[lo * 3] : lo * 3, b = ix ? ix[lo * 3 + 1] : lo * 3 + 1, c = ix ? ix[lo * 3 + 2] : lo * 3 + 2
    let l = 0
    for (let j = 0; j < 3; j++) {
      at[k * 3 + j] = p[a * 3 + j] * w + p[b * 3 + j] * u + p[c * 3 + j] * v
      up[k * 3 + j] = n[a * 3 + j] * w + n[b * 3 + j] * u + n[c * 3 + j] * v
      l += up[k * 3 + j] ** 2
    }
    l = Math.sqrt(l) || 1
    for (let j = 0; j < 3; j++) up[k * 3 + j] /= l
    for (let j = 0; j < 2; j++) uv[k * 2 + j] = t[a * 2 + j] * w + t[b * 2 + j] * u + t[c * 2 + j] * v
    if ((k & 63) === 63 && late()) yield
  }
  return { at, up, uv }
}
export function foliage(T, geometry, count) {
  const { at, up, uv } = scatter(geometry, count), corners = [[0, 0], [-1, .42], [1, .42], [0, 1]]
  const pos = new Float32Array(count * 12), nor = new Float32Array(count * 12), tex = new Float32Array(count * 8), leaf = new Float32Array(count * 16)
  const index = new Uint32Array(count * 6)
  for (let k = 0; k < count; k++) {
    const r = (k * .6180339887 + .37) % 1
    for (let c = 0; c < 4; c++) {
      const i = k * 4 + c
      for (let j = 0; j < 3; j++) { pos[i * 3 + j] = at[k * 3 + j]; nor[i * 3 + j] = up[k * 3 + j] }
      tex[i * 2] = uv[k * 2]; tex[i * 2 + 1] = uv[k * 2 + 1]
      leaf[i * 4] = corners[c][0]; leaf[i * 4 + 1] = corners[c][1]; leaf[i * 4 + 2] = r; leaf[i * 4 + 3] = (k + .5) / count
    }
    index.set([k * 4, k * 4 + 2, k * 4 + 1, k * 4 + 1, k * 4 + 2, k * 4 + 3], k * 6)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.BufferAttribute(nor, 3))
  g.setAttribute('leafUV', new T.BufferAttribute(tex, 2))
  g.setAttribute('leaf', new T.BufferAttribute(leaf, 4))
  g.setIndex(new T.BufferAttribute(index, 1))
  return g
}
const head = `
attribute vec2 leafUV;
attribute vec4 leaf;
uniform sampler2D leafMap;
uniform vec4 leafShape;
uniform vec2 leafSet;
uniform float uT;
uniform vec3 leafEye;
varying float vUnder;varying float vBlade;
varying vec2 vLeaf;
vec3 leafPos,leafUp,leafTint;
void leafGrow(){
 float size=length(instanceMatrix[1].xyz);
 vec3 root=instanceMatrix[3].xyz;
 vec3 eye=leafEye;   // 陰影那一趟的鏡頭是太陽，距離一律對玩家鏡頭算
 vec3 world=(instanceMatrix*vec4(position,1.)).xyz;
 float d=distance(world,eye);
 vec3 c=textureLod(leafMap,leafUV,1.5).rgb;
 c*=c;
 // 樹枝、樹幹露出的地方不長葉。
 float green=smoothstep(-.012,.02,c.g-c.r*.94);
 // 遠一點葉片變少、變大；到範圍邊緣縮回外殼。貼到鏡頭的整片收起，不擋畫面。
 float keep=1./(1.+pow(max(d-7.,0.)/17.,1.4));
 float grow=green*smoothstep(0.,.12,keep-leaf.w)*(1.-smoothstep(leafSet.x*.72,leafSet.x,d))*smoothstep(.7,2.2,d);
 float a=leaf.z*6.2831853+leaf.w*91.7;
 vec3 n=normalize(normal),t=normalize(cross(n,abs(n.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.)));
 vec3 b=cross(n,t),along=t*cos(a)+b*sin(a);
 float flutter=sin(uT*(2.3+leaf.z*2.1)+leaf.w*63.+root.x)*.5+sin(uT*.9+dot(world.xz,vec2(.31,.23)));
 along=normalize(along+n*(leafShape.z+.55*leaf.z)-vec3(0.,leafShape.w+.05*flutter,0.));
 vec3 side=normalize(cross(n,along))*(1.+.1*flutter);
 float s=1.08*leafSet.y*(.72+.62*fract(leaf.z*7.7))*min(2.,1./sqrt(max(keep,.2)))*grow/size;
 leafPos=position+n*(.006+.014*fract(leaf.z*13.3))
   +along*leaf.y*leafShape.x*s+side*leaf.x*leafShape.y*s-n*abs(leaf.x)*.28*leafShape.y*s;
 // 樹冠整體的圓弧受光，加一點每片葉子自己的角度。
 vec3 dome=normalize(vec3(position.x,(position.y-.58)*.9,position.z)+1e-4);
 leafUp=normalize(n*.55+dome*.75+along*.34+vec3(0.,.28,0.));
 leafTint=c*(.80+.50*leaf.y)*(.88+.38*fract(leaf.z*31.7));
 leafTint=mix(vec3(dot(leafTint,vec3(.2126,.7152,.0722))),leafTint,.84)+vec3(.007,.012,.005);
 leafTint*=mix(vec3(1.),vec3(1.12,1.04,.72),step(.86,fract(leaf.z*17.1)));
 leafTint*=mix(.90,1.12,smoothstep(.25,.85,position.y));
 vBlade=leaf.y;
 vUnder=1.-smoothstep(-.75,.35,leafUp.y);
 vLeaf=leaf.xy;
}
`
// 貼近看：菱形片修成圓肩尖尾的葉子，中脈、側脈、兩半一明一暗。葉片在畫面上小於十幾格時整段淡掉，遠處不閃。
const close = `
{
 float x97=abs(vLeaf.x),y97=vLeaf.y,near97=1.-smoothstep(.03,.10,fwidth(vLeaf.y));
 if(near97>.01){
  float kite97=min(y97/.42,(1.-y97)/.58);
  float rim97=kite97-.30*exp(-pow((y97-.42)/.19,2.))+.018*sin(y97*58.);
  if(x97>mix(kite97+.05,rim97,near97))discard;
  float rib97=1.-smoothstep(.015,.055,x97),vein97=smoothstep(.80,1.,sin((y97-x97*.62)*36.))*(1.-smoothstep(.1,.75,x97));
  diffuseColor.rgb*=1.+near97*(.34*rib97+.16*vein97+(vLeaf.x>0.?.11:-.11)-.20*smoothstep(.55,1.,x97/max(rim97,.05)));
 }
}`
export function createLeaves(T, { scene, wind }) {
  const kinds = {}, group = new T.Group(), set = { value: new T.Vector2(60, 1) }, eye = { value: new T.Vector3() }
  group.name = '樹葉'
  scene.add(group)
  let tier = null, conf = null
  function material(kind, map) {
    const m = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
    m.name = 'leaf ' + kind
    const u = { leafMap: { value: map }, leafShape: { value: new T.Vector4(...SHAPE[kind]) }, leafSet: set, uT: wind, leafEye: eye }
    m.userData.leaf = u
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, u)
      sh.vertexShader = head + sh.vertexShader
        .replace('void main() {', 'void main() {\n leafGrow();')
        .replace('#include <color_vertex>', `#include <color_vertex>
 vColor.xyz=leafTint;
#ifdef USE_INSTANCING_COLOR
 vColor.xyz*=instanceColor.xyz;
#endif`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=leafUp;')
        .replace('#include <begin_vertex>', 'vec3 transformed=leafPos;')
      sh.fragmentShader = 'varying float vUnder;varying float vBlade;\nvarying vec2 vLeaf;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>' + close)
        .split(': vLightBack').join(': vLightFront').split(': vIndirectBack').join(': vIndirectFront')
    }
    return m
  }
  // 極限：葉片也進陰影圖，樹下是一片片葉影，不是一整塊圓影。
  function shade(m) {
    const d = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide })
    d.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, m.userData.leaf)
      sh.vertexShader = head + sh.vertexShader.replace('void main() {', 'void main() {\n leafGrow();').replace('#include <begin_vertex>', 'vec3 transformed=leafPos;')
    }
    return d
  }
  function drop(k) {
    for (const m of k.meshes) { group.remove(m); m.geometry.dispose(); m.dispose() }
    k.material.dispose(); k.depth?.dispose()
  }
  function quality(name) {
    if (tier === name) return
    tier = name; conf = LEAVES[name] || null
    for (const k in kinds) { drop(kinds[k]); delete kinds[k] }
    group.visible = !!conf
    if (conf) set.value.set(conf.reach, conf.size)
  }
  // 樹的模型晚到、換成更細的外殼時重灑。一格只做一種樹，不集中卡一下。
  function bind(kind, geometry, map) {
    const old = kinds[kind]
    if (!conf || !geometry || !map?.image) return false
    if (old?.geometry === geometry) { old.material.userData.leaf.leafMap.value = map; return false }
    if (old) drop(old)
    const mat = material(kind, map), meshes = [], depth = tier === 'extreme' ? shade(mat) : null
    for (const part of [1, .34]) {
      const n = Math.ceil(conf.count * part), g = foliage(T, geometry, n)
      if (part < 1) { const a = g.attributes.leaf.array; for (let i = 3; i < a.length; i += 4) a[i] *= part }
      const cap = conf.trees, im = new T.InstancedMesh(g, mat, cap)
      im.instanceColor = new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3)
      im.count = 0; im.visible = false; im.frustumCulled = false; im.receiveShadow = true; im.name = '樹葉 ' + kind
      if (depth) { im.castShadow = true; im.customDepthMaterial = depth }
      group.add(im); meshes.push(im)
    }
    kinds[kind] = { geometry, material: mat, meshes, depth }
    return true
  }
  const picks = []
  function begin() { picks.length = 0 }
  // d＝到鏡頭的距離（到樹冠外緣），matrix 與樹本體同一個。
  function add(kind, matrix, d, color) {
    if (conf && d < conf.reach && kinds[kind]) picks.push({ kind, d, m: matrix.elements.slice(), r: color.r, g: color.g, b: color.b })
  }
  function end() {
    picks.sort((a, b) => a.d - b.d)
    for (const k in kinds) for (const m of kinds[k].meshes) m.count = 0
    for (let i = 0; i < picks.length && i < (conf?.trees || 0); i++) {
      const e = picks[i], pair = kinds[e.kind].meshes
      // 34 m 外保留率已低於 0.34，兩級畫出來的葉片完全相同；只看距離，不因排名互換而跳動。
      const im = e.d < 34 ? pair[0] : pair[1]
      if (im.count >= im.instanceMatrix.count) continue
      im.instanceMatrix.array.set(e.m, im.count * 16)
      im.instanceColor.setXYZ(im.count++, e.r, e.g, e.b)
    }
    for (const k in kinds) for (const m of kinds[k].meshes) {
      m.visible = m.count > 0
      if (m.visible) m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true
    }
  }
  // 自動保護：先拿掉葉片投影，樹冠主陰影還在。
  function cast(on) { for (const k in kinds) if (kinds[k].depth) for (const m of kinds[k].meshes) m.castShadow = on }
  return { quality, cast, bind, begin, add, end, group, kinds, eye, get tier() { return tier } }
}
