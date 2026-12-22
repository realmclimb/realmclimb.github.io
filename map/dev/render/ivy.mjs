// 12-22 爬牆藤蔓。城牆、民居、鐘樓從牆腳往上爬出一片片長春藤，石造小鎮有年歲、有生氣。只有超高、極限才有。
// 灑點來自建築本身的模型表面；木樑、門窗、鐵件靠貼圖顏色避開，只長在石頭與灰泥上。
import { scatterSteps } from './leaves.mjs'
export const IVY = { ultra: { share: .42, reach: 60, size: 1.15 }, extreme: { share: 1, reach: 110, size: 1 } }
// 種一棟要幾十毫秒：切成小段，每格最多做這麼久，走路時不會頓一下。
export const SLICE = 1.5
export const hash2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }
export function noise2(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g)
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
// 這一點長不長：同一片牆一叢一叢地爬，根部密、頂端散成幾條。回傳 0 不長，其餘是疏密。
export function climbs(x, y, z, up, height, wall) {
  if (Math.abs(up) > .6 || height < .02) return 0
  // 城牆很長，叢與叢之間拉寬、每一叢攤開成一大片；民居牆面小，用細一點的條。
  const patch = wall ? noise2(x * .085 + 3.1, z * .085 + 9.4) * .72 + noise2(x * .3, z * .3 + 40) * .28
    : noise2(x * .17 + 3.1, z * .17 + 9.4) * .66 + noise2(x * .45, z * .45 + 40) * .34
  const top = (patch - (wall ? .47 : .57)) * (wall ? 40 : 52)
  if (top <= 0) return 0
  const strand = wall ? noise2((x + z) * .62 + y * .2, (x - z) * .62 + y * .28) * .7 + noise2((x + z) * 2.1, (x - z) * 2.1 + y * .5) * .3
    : noise2((x + z) * 1.9 + y * .22, (x - z) * 1.9 + y * .31)
  const reach = Math.min(wall ? 7.5 : 6.2, top) * (.55 + .75 * strand)
  if (height > reach) return 0
  return Math.min(1, .55 + 1.1 * (1 - height / reach))
}
const head = `
attribute vec4 spot;
attribute vec3 face;
attribute vec2 spotUV;
uniform sampler2D ivyMap;
uniform vec2 ivySet;
uniform vec3 ivyEye;
uniform float uT;
varying float vBlade;
vec3 ivyPos,ivyUp,ivyTint;
void ivyGrow(){
 float r=spot.w,d=distance(spot.xyz,ivyEye);
 vec3 c=textureLod(ivyMap,spotUV,2.).rgb;
 float hi=max(max(c.r,c.g),c.b),lo=min(min(c.r,c.g),c.b);
 // 木頭、銅件顏色飽和，不長；暗色的門窗玻璃也避開。
 float bare=(1.-smoothstep(.60,.72,(hi-lo)/max(hi,.02)))*smoothstep(.16,.28,hi);
 float keep=1./(1.+pow(max(d-9.,0.)/26.,1.3));
 float grow=bare*smoothstep(0.,.10,keep-fract(r*17.31)*.98)*(1.-smoothstep(ivySet.x*.8,ivySet.x,d))*smoothstep(.5,1.3,d);
 vec3 n=normalize(face),down=normalize(vec3(0.,-1.,0.)+n*n.y+1e-4),side=normalize(cross(n,down));
 float a=(fract(r*7.77)-.5)*2.3+.12*sin(uT*(1.1+r)+spot.x*1.7+spot.y);
 vec3 along=down*cos(a)+side*sin(a);
 along=normalize(along+n*(.30+.35*fract(r*5.1)));
 vec3 over=normalize(cross(n,along));
 float s=(.105+.095*fract(r*3.7))*ivySet.y*min(2.4,1./sqrt(max(keep,.18)))*grow;
 vec2 p=position.xy;
 ivyPos=spot.xyz+n*(.012+.035*fract(r*11.9))+along*p.y*s*1.12+over*p.x*s-n*abs(p.x)*s*.28;
 ivyUp=normalize(n*.8+along*.35+vec3(0.,.55,0.));
 float young=fract(r*23.1);
 vec3 leaf=mix(vec3(.085,.215,.040),vec3(.255,.440,.075),young*young);
 leaf=mix(leaf,vec3(.42,.17,.05),step(.965,fract(r*41.7))*.7);
 // 葉脈淺、葉緣深，靠牆的底層收暗，看得出層層疊疊。
 ivyTint=leaf*(.80+.40*position.z)*(.66+.55*fract(r*11.9));
 vBlade=p.y*.6;
}
`
export function createIvy(T, { scene, wind, ground }) {
  const group = new T.Group(), set = { value: new T.Vector2(80, 1) }, eye = { value: new T.Vector3() }
  group.name = '藤蔓'
  scene.add(group)
  // 三裂葉：中心一點、外圈八點
  const rim = [[0, 0], [-.62, .12], [-.98, .52], [-.50, .62], [0, 1.12], [.50, .62], [.98, .52], [.62, .12]]
  const shape = new Float32Array(27), index = []
  shape.set([0, .46, 1])
  rim.forEach(([x, y], i) => { shape.set([x, y, 0], i * 3 + 3); index.push(0, i + 1, (i + 1) % 8 + 1) })
  const base = new T.BufferAttribute(shape, 3), order = new T.BufferAttribute(new Uint16Array(index), 1)
  const pools = new Map(), done = new Set(), queue = [], patches = []
  let tier = null, conf = null, job = null, stop = 0
  const late = () => performance.now() > stop
  function material(map) {
    const m = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), u = { ivyMap: { value: map }, ivySet: set, ivyEye: eye, uT: wind }
    m.name = 'ivy'
    m.userData.ivy = u
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, u)
      sh.vertexShader = head + sh.vertexShader
        .replace('void main() {', 'void main() {\n ivyGrow();')
        .replace('#include <color_vertex>', '#include <color_vertex>\n vColor.xyz=ivyTint;')
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=ivyUp;')
        .replace('#include <begin_vertex>', 'vec3 transformed=ivyPos;')
      sh.fragmentShader = 'varying float vBlade;\n' + sh.fragmentShader
        .split(': vLightBack').join(': vLightFront').split(': vIndirectBack').join(': vIndirectFront')
    }
    return m
  }
  // 模型座標可能是整數量化：先還原成一般座標再灑點。同一款建築共用一份灑點。
  function* pool(geometry, count) {
    let p = pools.get(geometry)
    if (p) return p
    const real = function* (a) {
      const k = !a.normalized ? 1 : a.array instanceof Int16Array ? 1 / 32767 : a.array instanceof Uint16Array ? 1 / 65535 : a.array instanceof Int8Array ? 1 / 127 : a.array instanceof Uint8Array ? 1 / 255 : 1
      if (k === 1 && !a.isInterleavedBufferAttribute && a.array instanceof Float32Array) return { array: a.array }
      const size = a.itemSize === 2 ? 2 : 3, out = new Float32Array(a.count * size)
      for (let i = 0; i < a.count; i++) {
        out[i * size] = a.getX(i) * k; out[i * size + 1] = a.getY(i) * k; if (size === 3) out[i * size + 2] = a.getZ(i) * k
        if ((i & 511) === 511 && late()) yield
      }
      return { array: out }
    }
    const A = geometry.attributes
    const position = yield* real(A.position), normal = yield* real(A.normal), uv = yield* real(A.uv)
    p = yield* scatterSteps({ attributes: { position, normal, uv }, index: geometry.index }, count, 7, -Infinity, late)
    pools.set(geometry, p)
    return p
  }
  const v = new T.Vector3(), n = new T.Vector3(), normal = new T.Matrix3()
  // 門口與臺階：離地不到一公尺半、踩得到的平面整格算門廊，門廊和旁邊一格都不長，門面與踏階保持乾淨。
  const PORCH = .7, cell = (x, z) => Math.round(x / PORCH) * 4096 + Math.round(z / PORCH)
  function* steps(p, matrix) {
    const tread = new Map(), out = new Set()
    let most = 0
    for (let i = 0; i < p.at.length / 3; i++) {
      if ((i & 255) === 255 && late()) yield
      n.fromArray(p.up, i * 3).applyMatrix3(normal).normalize()
      if (n.y < .85) continue
      v.fromArray(p.at, i * 3).applyMatrix4(matrix)
      const h = v.y - ground(v.x + 600, 550 - v.z)
      if (h < .08 || h > 1.5) continue
      const c = cell(v.x, v.z), t = (tread.get(c) || 0) + 1
      tread.set(c, t); most = Math.max(most, t)
    }
    for (const [c, t] of tread) if (t > most * .45) for (const a of [-4096, 0, 4096]) for (const b of [-1, 0, 1]) out.add(c + a + b)
    return out
  }
  function* plant({ key, geometry, map, matrices, wall, count }) {
    const p = yield* pool(geometry, count), spots = [], faces = [], uvs = []
    const box = new T.Box3()
    for (const matrix of matrices) {
    normal.getNormalMatrix(matrix)
    const porch = wall ? null : yield* steps(p, matrix)
    for (let i = 0; i < p.at.length / 3; i++) {
      if ((i & 255) === 255 && late()) yield
      v.fromArray(p.at, i * 3).applyMatrix4(matrix)
      n.fromArray(p.up, i * 3).applyMatrix3(normal).normalize()
      const r = hash2(v.x * 3.7 + v.y, v.z * 5.1 - v.y), k = climbs(v.x, v.y, v.z, n.y, v.y - ground(v.x + 600, 550 - v.z), wall)
      if (!k || porch?.has(cell(v.x, v.z)) || hash2(v.z * 9.3 + v.y * 2.1, v.x * 7.9) > k * conf.share) continue
      spots.push(v.x, v.y, v.z, r); faces.push(n.x, n.y, n.z); uvs.push(p.uv[i * 2], p.uv[i * 2 + 1])
      box.expandByPoint(v)
    }
    }
    if (!spots.length) return
    if (late()) yield
    const g = new T.InstancedBufferGeometry()
    g.setAttribute('position', base); g.setIndex(order)
    g.setAttribute('spot', new T.InstancedBufferAttribute(new Float32Array(spots), 4))
    g.setAttribute('face', new T.InstancedBufferAttribute(new Float32Array(faces), 3))
    g.setAttribute('spotUV', new T.InstancedBufferAttribute(new Float32Array(uvs), 2))
    g.instanceCount = spots.length / 4
    g.boundingSphere = box.getBoundingSphere(new T.Sphere())
    g.boundingSphere.radius += .4
    const m = new T.Mesh(g, material(map))
    m.name = '藤蔓 ' + key; m.receiveShadow = true
    group.add(m); patches.push(m)
  }
  function clear() {
    for (const m of patches) { group.remove(m); m.geometry.dispose(); m.material.dispose() }
    patches.length = queue.length = 0
    job = null
    done.clear()
  }
  function quality(name) {
    if (name === tier) return
    tier = name; conf = IVY[name] || null
    clear()
    group.visible = !!conf
    if (conf) set.value.set(conf.reach, conf.size)
  }
  return {
    quality, group, patches, clear,
    // 建築模型載好就登記，近的先種，種不完下一格接著做。
    want(e) { if (conf && !done.has(e.key) && e.geometry && e.map?.image) { done.add(e.key); queue.push(e) } },
    has: key => done.has(key),
    update(camera) {
      if (!conf) return
      eye.value.copy(camera.position)
      if (!job && queue.length) {
        let near = 0, best = Infinity
        queue.forEach((e, i) => { const d = v.setFromMatrixPosition(e.matrices[0]).distanceToSquared(camera.position); if (d < best) { best = d; near = i } })
        job = plant(queue.splice(near, 1)[0])
      }
      if (job) { stop = performance.now() + SLICE; if (job.next().done) job = null }
      for (const m of patches) m.visible = m.geometry.boundingSphere.center.distanceTo(camera.position) - m.geometry.boundingSphere.radius < conf.reach
    },
    get tier() { return tier }, get pending() { return queue.length + (job ? 1 : 0) },
  }
}
