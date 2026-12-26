// 不開瀏覽器，直接在 Node 跑 index.html 的正式擺放程式，取得每一件東西的真實位置和模型頂點。
// 畫面、聲音、登入一律用空殼代替；地形、橋、棧道、樹、地被、道具、建築全部走原本的函式，不另外抄公式。
// 用法：const w=await loadWorld({map:'…/map',models:'…/m'})
import { readFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInThisContext } from 'node:vm'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'
import { liteCanvas } from './canvas_lite.mjs'

const require = createRequire(import.meta.url)
// 什麼都接得住的空殼：取屬性、呼叫、new 都回傳自己
const shell = () => {
  const store = Object.create(null)
  const p = new Proxy(function () {}, {
    get(t, k) {
      if (k in store) return store[k]
      if (k === Symbol.toPrimitive) return () => 0
      if (k === Symbol.iterator) return function* () {}
      if (k === 'then' || k === 'nodeType') return undefined
      if (k === 'length') return 0
      return p
    },
    set(t, k, v) { store[k] = v; return true },
    has: () => true, apply: () => p, construct: () => p, deleteProperty: () => true,
  })
  return p
}

export async function loadWorld({ map, models = path.join(map, 'm'), quiet = true, gateProbe = null } = {}) {
  const html = readFileSync(path.join(map, 'index.html'), 'utf8').replace(/\r\n/g, '\n')
  const from = html.indexOf('function startRealm(trial,motion,rcRules){'), boot = html.indexOf('\n(async()=>{\n const overlay=')
  if (from < 0 || boot < from) throw Error('index.html 的啟動段落已變更，world.mjs 要跟著改')
  let code = html.slice(from, boot)
  const swap = (a, b) => {
    if (code.split(a).length !== 2) throw Error('接點已變更 ' + a)
    code = code.replace(a, () => b)
  }
  swap('async function parseLevel(file,input){', 'async function parseLevel(file,input){return __w.model(file,input);')
  for (const at of ['FOOT.push({X:o.X+a', 'FOOT.push({X:o.X,'])
    swap(at, at.replace('{X', '{asset:tpl.userData.asset,tpl,fixed:o.y!==undefined,X'))
  swap('function instM(tpl,list){', 'function instM(tpl,list){__w.batches.push({tpl,list});')
  swap('function toPhong(root,n){', 'function toPhong(root,n){root.userData.asset=n;')
  swap('function addCol(c){', 'function addCol(c){c.src=__w.line();')   // 記下是哪一行登記的，量測報告才指得出位置
  code = code.replace(/(?<![\w.])import\(/g, '__w.module(')
  // 岩壁的擺放條件寫在啟動段落裡，整段搬過來，只把「建模型」換成「交出擺放表」
  const c0 = html.indexOf('const a=RIV[0].P[2]', boot), c1 = html.indexOf("}).catch(e=>console.warn('惠斯崖載入失敗'", c0)
  if (c0 < 0 || c1 < c0) throw Error('岩壁的接點已變更，world.mjs 要跟著改')
  const cliffs = html.slice(c0, c1).replace("import('./dev/render/cliff.mjs').then(", 'return (').replace(/window\.__dbg/g, 'out') + '})(m)'
  code += `
async function cliffPlans(lib){
 const out={},m={preview:()=>null,
  build:async(T,s,c,world)=>({...lib.wallPlan(world),field:await lib.contour(world)}),
  buildValley:async(T,s,c,world)=>({slots:lib.valleyPlan(world)})}
 await(async()=>{${cliffs}})()
 return out}
;return (async()=>{
 buildTextures();buildTerrain();terrainStore=null
 if(typeof readSolid==='function'&&__w.solid)readSolid(__w.solid)
 try{buildWater()}catch(e){__w.note('水面',e)}
 buildObjects()
 await Promise.allSettled([wallModels(),towerModels()])
 for(const n of [...ACT_MODELS,...TOWN_MODELS])planModel(n).catch(()=>{})
 await act1Models();await placeModels()
 buildTown();buildPlants();for(const f of LATE)f()
 placeTrees();initTreeMeshes();buildRocks();placeCover();buildReeds()
 await Promise.all([bridgeModels(),dockModels(),pileModels(),loadCover(),loadS1Trees(),
  ...Object.keys(TREE_T).filter(t=>!S1T[t]).map(t=>loadGLB('g/'+TREE_T[t].f+'.json').then(gl=>{let geo=null;gl.scene.traverse(o=>{if(o.isMesh&&!geo)geo=o.geometry});setTreeGLB(t,geo)}))])
 await a17Models()
 if(typeof waterGateClues==="function")await waterGateClues()
 if(typeof gateModels==='function'){
   if(__w.gateProbe)await __w.gateProbe({scene,A17PH,gateModels,THREE})
   await gateModels()
 }
 if(typeof canalModels==='function')await Promise.all([canalModels(),boardModels()])
 if(typeof rockModels==='function')await rockModels()
 // 遊戲裡遠近模型都到齊才收掉簡單版；離線不串流，模型已放上的就當作到齊
 for(const p of PLACE)if(p.g&&FOOT.some(f=>f.asset===p.k))p.g.visible=false
 return {THREE,scene,camera,G,NX,NY,R,E,WALK,PLAZA,COLS,TREES,COVER,FOOT,PLACE,PILES,DKSEG,BRSEG,PLSEG,CWSEG,PH,LAMPS,WALLM,TOWERM,BRM,TREE_T,S1T,s1M,cvM,treeFar,treeNear,Q,rockLevels,scenerySets,
  gridH,soleGround,walkTop,waterAt,blocked,treeBlocked,solidAt,mdl,near,ROUTES,
  get tide(){return tide},onBridgeEntry,MCOFF,MCPORCH,PIN,PINC,PINR,pin:colPin,pinHit,P,PR,CELL,ROPES,WALK,landingFloor,slopeAt,setTide,cliffPlans,BRPLAN,bridgeOld,bridgeBars,treeHit,mcolBlocks,mcolAt,WALKERS,ROUTES_NPC:NPC_ROUTES,CLIFF:{cliffY},
  A17PH,gateGuide:typeof gateGuide==="function"?gateGuide:null,gateView:()=>{if(typeof gateEndLOD==="function")gateEndLOD()},
   gateTurn(R,m,h){const old=WOLFMOD;try{WOLFMOD={R};return navTurnClear(m,m.X,m.Y,m.head,h,m.y,0,0,true)}finally{WOLFMOD=old}},tryMove,walkSlide,jam,heroFloor,tryMoveSwept,heroFall,heroFree,heroSealed,solidHit,FREE:HFREE,teleport,heroLand:typeof heroLand==='undefined'?null:heroLand,ROPES,remotePath:typeof remotePath==='undefined'?undefined:remotePath,heroStands:typeof heroStands==='undefined'?null:heroStands,heroReset:typeof heroReset==='undefined'?null:heroReset,heroJumpOk:typeof heroJumpOk==='undefined'?null:heroJumpOk,JV0,deckCeiling,CLEAR,heroWater,openRock,rockMask,rockAir,inRock,GATE_RAIL:typeof GATE_RAIL==='undefined'?null:GATE_RAIL,tideTo(t){tide=t},   // 主角真的移動函式與潮位：實走檢查用
  updTrees(){lastTreeUpd=null;updTrees()},updCover(){lastCover=null;updCover()},
  get LEN(){return {walk:WALK.length}}}
})()}`
  const read = url => {
    const f = String(url).split('?')[0].replace(/^\.\//, '')
    return f.startsWith('m/') ? path.join(models, f.slice(2)) : path.join(map, f)
  }
  const T = require('three/build/three.js')
  const meshopt = runInThisContext(readFileSync(path.join(map, 'cc/meshopt_decoder.js'), 'utf8') + ';MeshoptDecoder')
  await meshopt.ready
  const SIZE = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }
  const NUM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
  // 只解位置、法線和索引；量化座標還原成公尺，材質用空殼
  const first = html.slice(0, html.indexOf('function mcolAt(')).split('\n').length   // 登記碰撞的小函式都在這行以前
  const w = {
    solid: existsSync(path.join(map, 'dev/game/solid.bin')) ? new Uint8Array(gunzipSync(readFileSync(path.join(map, 'dev/game/solid.bin')))).buffer : null,
    gateProbe, batches: [], notes: [], line: () => { const a = (Error().stack.match(/index\.html:\d+/g) || []).map(q => +q.slice(11)); return a.find(q => q > first) || a[1] || 0 }, note(k, e) { w.notes.push(k + ' ' + e.message) },
    module: url => /act2\.mjs/.test(url) ? import(pathToFileURL(path.join(map, 'dev/game/act2.mjs')).href) : Promise.reject(Error('離線量測不載入 ' + url)),
    model(file, input) {
      const j = typeof input === 'string' ? JSON.parse(input) : input, views = []
      const bin = j.buffers.map(b => !b.uri ? null : b.uri.startsWith('data:') ? Buffer.from(b.uri.split(',')[1], 'base64') : readFileSync(read(path.posix.join(path.posix.dirname(file), b.uri))))
      const view = i => views[i] ??= (() => {
        const v = j.bufferViews[i], z = v.extensions?.EXT_meshopt_compression
        if (!z) return bin[v.buffer].subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength)
        const out = new Uint8Array(z.count * z.byteStride)
        meshopt.decodeGltfBuffer(out, z.count, z.byteStride, bin[z.buffer].subarray(z.byteOffset || 0, (z.byteOffset || 0) + z.byteLength), z.mode, z.filter)
        return out
      })()
      const attr = i => {
        const a = j.accessors[i], n = NUM[a.type], A = SIZE[a.componentType], v = j.bufferViews[a.bufferView], raw = view(a.bufferView)
        const step = v.byteStride || v.extensions?.EXT_meshopt_compression?.byteStride || n * A.BYTES_PER_ELEMENT
        const out = new Float32Array(a.count * n), D = new DataView(raw.buffer, raw.byteOffset + (a.byteOffset || 0)), b = A.BYTES_PER_ELEMENT
        const get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType]
        const k = a.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[a.componentType] : 1
        for (let p = 0; p < a.count; p++) for (let q = 0; q < n; q++) out[p * n + q] = Math.max(a.normalized ? -1 : -Infinity, D[get](p * step + q * b, true) / k)
        return a.type === 'SCALAR' ? Uint32Array.from(out) : new T.BufferAttribute(out, n)
      }
      const mats = (j.materials || [{}]).map(m => { const o = new T.MeshPhongMaterial(); o.name = m.name || ''; return o })
      const make = i => {
        const n = j.nodes[i], o = new T.Group()
        if (n.matrix) new T.Matrix4().fromArray(n.matrix).decompose(o.position, o.quaternion, o.scale)
        else { if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation); if (n.scale) o.scale.fromArray(n.scale) }
        if (n.mesh !== undefined) for (const q of j.meshes[n.mesh].primitives) {
          const g = new T.BufferGeometry()
          g.setAttribute('position', attr(q.attributes.POSITION))
          if (q.attributes.TEXCOORD_0 !== undefined) g.setAttribute('uv', attr(q.attributes.TEXCOORD_0))
          g.setIndex(q.indices === undefined ? null : new T.BufferAttribute(attr(q.indices), 1))
          g.computeVertexNormals()
          o.add(new T.Mesh(g, mats[q.material || 0]))
        }
        for (const c of n.children || []) o.add(make(c))
        return o
      }
      const scene = new T.Group()
      for (const i of j.scenes[j.scene ?? 0].nodes) scene.add(make(i))
      return Promise.resolve({ scene })
    },
  }
  const G = globalThis, el = shell(), log = console.log, warn = console.warn
  T.WebGLRenderer = function () { return shell() }
  T.TextureLoader.prototype.load = function (u, ok) { const t = new T.Texture(); t.image = { width: 4, height: 4 }; if (ok) queueMicrotask(() => ok(t)); return t }
  T.GLTFLoader = function () { return shell() }
  const bag = new Map(), storage = { getItem: k => bag.get(k) ?? null, setItem: (k, v) => bag.set(k, String(v)), removeItem: k => bag.delete(k), key: () => null, get length() { return bag.size } }
  const put = (k, v) => Object.defineProperty(G, k, { value: v, configurable: true, writable: true })
  const doc = shell()
  doc.hidden = false
  doc.createElement = k => k === 'canvas' ? liteCanvas(shell()) : shell()
  const locate = new URL('http://localhost/map/index.html?go&q=low&nocards&mp=0&wx=clear&gt=11')
  put('window', G); put('self', G); put('document', doc); put('location', locate); put('localStorage', storage); put('sessionStorage', storage)
  put('navigator', { hardwareConcurrency: 4, userAgent: 'node', maxTouchPoints: 0, storage: el }); put('history', el); put('screen', { width: 1280, height: 720 })
  put('innerWidth', 1280); put('innerHeight', 720); put('devicePixelRatio', 1)
  put('Image', function () { return shell() }); put('Audio', function () { return shell() }); put('AudioContext', undefined)
  put('requestAnimationFrame', () => 0); put('cancelAnimationFrame', () => 0); put('matchMedia', () => ({ matches: false, addEventListener() {}, addListener() {} }))
  put('addEventListener', () => {}); put('removeEventListener', () => {}); put('dispatchEvent', () => true)
  put('MutationObserver', function () { return shell() }); put('ResizeObserver', function () { return shell() }); put('IntersectionObserver', function () { return shell() })
  put('getComputedStyle', () => shell()); put('caches', undefined); put('indexedDB', undefined)
  put('nativeBench', false); put('frameModule', null); put('THREE', T); put('__w', w); put('RC_DEV', false); put('rcVersioned', u => u)
  put('fetch', async url => {
    const f = read(url)
    if (!existsSync(f)) return { ok: false, status: 404, json: async () => { throw Error('404 ' + url) }, text: async () => '', headers: new Map() }
    const b = readFileSync(f)
    return { ok: true, status: 200, headers: new Map(), text: async () => b.toString('utf8'), json: async () => JSON.parse(b.toString('utf8')), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }
  })
  // 頁面自己的計時器會讓程式不結束，量測期間一律不掛住行程
  const st = setTimeout, si = setInterval
  put('setTimeout', (f, ms, ...a) => { const t = st(f, Math.min(ms || 0, 50), ...a); return t })
  put('setInterval', () => 0)
  if (quiet) { console.log = (...a) => w.notes.push(a.join(' ')); console.warn = console.log }
  try {
    const rules = await import(pathToFileURL(path.join(map, 'dev/game/stats_v2_table.mjs')).href)
    const start = runInThisContext('(' + code + ')', { filename: 'index.html', lineOffset: html.slice(0, from).split('\n').length - 1 })
    const world = await start(null, null, rules)
    return Object.assign(world, { batches: w.batches, notes: w.notes })
  } finally {
    console.log = log; console.warn = warn; put('setTimeout', st); put('setInterval', si)
  }
}
