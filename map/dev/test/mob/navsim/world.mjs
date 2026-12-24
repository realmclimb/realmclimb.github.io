// 無畫面追擊模擬：從 index.html 抽出地形、碰撞、尋路、戰鬥的正式程式，配上從真地圖頁倒出的碰撞資料（dump.js／dump.py），在 Node 逐格跑。
// 不用瀏覽器；同一組種子每次結果相同，也能拿任何舊版 index.html 來比。
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { brushBlocked } from '../../../animation/mob_surface.mjs'
import { marshMoves, sweepHits } from '../../../game/marsh_motion.mjs'
import { createPack } from '../../../animation/pack_v2.mjs'

const TYPES = { Float32Array, Uint8Array, Int8Array, Uint16Array, Int16Array, Float64Array, Uint32Array, Int32Array }
export function loadMap(file) {
  const { r, objs } = JSON.parse(gunzipSync(readFileSync(file)))
  const out = objs.map((o) => (o === null ? null : o.$t ? 0 : o.$m ? new Map() : Array.isArray(o) ? [] : {}))
  objs.forEach((o, i) => {
    if (o?.$t) {
      const b = Buffer.from(o.b, 'base64')
      out[i] = new TYPES[o.$t](b.buffer.slice(b.byteOffset, b.byteOffset + b.length))
    }
  })
  const un = (v) => (v && typeof v === 'object' ? ('$n' in v ? Number(v.$n) : '$' in v ? out[v.$] : null) : v)
  objs.forEach((o, i) => {
    if (!o || o.$t) return
    if (o.$m) for (const [k, v] of o.$m) out[i].set(k, un(v))
    else if (Array.isArray(o)) for (const v of o) out[i].push(un(v))
    else for (const k in o) out[i][k] = un(o[k])
  })
  return un(r)
}

export function compile(html) {
  const cut = (a, b, from = 0) => {
    const i = html.indexOf(a, from), j = html.indexOf(b, i + a.length)
    if (i < 0 || j < 0) throw Error('找不到段落 ' + a)
    return html.slice(i, j)
  }
  const src = [
    cut('const SS=(a,b,x)', '\nfunction polyEdgeD('), cut('const RIV=[', '\nconst STELE='),
    cut('function edgeFbm(', '\nfunction H('), cut('const tf=s=>', '// ===================== 網格'),
    cut('const R=2.5,NX=481', '// ===================== 程式貼圖'), cut('const WALK=[];const PLAZA', '// ===================== 物件'),
    'const WALKERS=[],rockGrid=new Map(),CVG=new Map(),CVS=16,TCN=50,TCS=32,MOBS=[],capyHerds=new Map();', cut('function treeHit(', '\nfunction placeTrees('),
    cut('const AI={cd', '\n'), cut('const WHIFF=', '// ---------- 小工具'), cut('const ang=a=>', '\n'),
    cut('MOBCB.marsh=Object', '// 0.17 新數值：沼背獸'),
    cut('let PACK=null,PACK_T', 'function mobHits('), cut('const SEGP=', 'function cbUpdate('), cut('function roamTarget(', 'function fade('),
    'return{addCol,COLS,CVG,rockGrid,WALK,PLAZA,WALKERS,G,SL,MOBS,walkNear,MOBCB,CAPS,gridH,slopeAt,waterAt,walkTop,blocked,mobFree,laneFree:typeof laneFree==="undefined"?null:laneFree,mobLand:typeof mobLand==="undefined"?null:mobLand,mcolAt,treeHit,mobClipN,mobSupport,mobReach,bushHit:typeof bushHit==="undefined"?null:bushHit,canHit:typeof canHit==="undefined"?null:canHit,chooseMove,mobUnstick,chaseClear,contactClear,capGap,mobHalf,heroGapAt,bodyGap,mobBlockHero,mobStagger,stepMobs,navTick,mobSep,packPick,wildCover,mobSweep,navQueue,LEASH:typeof LEASH==="undefined"?null:LEASH,townGap:typeof townGap==="undefined"?null:townGap,pack(dt){PACK_T-=dt;packPick()},reset(){PACK=null;PACK_T=0;PACK_NEXT=null;navQueue.length=0}}',
  ].join('\n')
  const head = `let atkSeq=0;const {P,CB,THREE,WOLFMOD,motion,performance,window,D,hits}=ENV,none=()=>{};
   const E=ENV.E||((x,y,z)=>({x,y,z})),dust=none,sfx=none,rca=none,mobCry=none,dmgNum=none,mobVoice=none,mobWind=none,sharedStrike=none,skillFX=null,SV2=null,GUARD={arc:1},OLD_FX=true,scene={add:none},fade=none,
    placeTelStub=0,growKill=none,growShare=none,wolfDrive=ENV.wolfDrive||none,_hp={set:none,copy:none},dmgLayer=null,GRAZEOFF=0,telMat=none,warningMesh=none,makeTel=none,chasingHero=()=>false,chasingTarget=()=>false,feedback=none,
    mobHits=(m,M)=>hits(m,M);\n`
  const make = (env) => new Function('ENV', head + src)(env)
  make.marshCover = /m\.marsh\)\{[^}]*m\.cover=/.test(html)   // 舊版沒有替沼背獸查岩石
  return make
}

// 每次呼叫 navTick 固定給 120 步，不受跑測試的電腦快慢影響
export function clock(steps = 120) {
  let t = 0
  return { now: () => (t += 2 / (steps - 0.1)) }
}
// real：配真正的骨架（rig.mjs）時，換成舞台的玩家、動作模組與 three
export function build(factory, map, { town = true, steps, real } = {}) {
  const P = real?.P || { X: 0, Y: 0, y: 0, head: 0 }, CB = real?.CB || { mode: true, hp: 1e9, dead: false, shake: 0, stats: {}, iframe: 0 }, pack = real?.motion.pack || createPack(), log = []
  class V { constructor() { this.x = this.y = this.z = 0 } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this } copy(o) { return this.set(o.x, o.y, o.z) } setScalar() { return this } multiplyScalar() { return this } }
  const G = factory({
    P, CB, THREE: { Vector3: V, Matrix4: V, Quaternion: V, Color: V }, WOLFMOD: { R: { brushBlocked } }, motion: { pack }, performance: clock(steps), window: {}, D: {},
    hits: (m, M) => log.push([m, M]), ...real,
  })
  G.G.set(map.G); G.SL.set(map.SL)
  // 碰撞體照這一版網頁自己的登記方式重新放進格子
  for (const c of (map.solid ||= new Set([...map.COLS.values()].flat()))) G.addCol(c)
  for (const k of ['CVG', 'rockGrid']) for (const [a, b] of map[k]) G[k].set(a, b)
  for (const k of ['WALK', 'PLAZA', 'WALKERS']) G[k].push(...map[k])
  if (!town && G.LEASH) G.LEASH.town.length = 0
  const mats = () => ({ visible: false, userData: {}, material: { uniforms: { uF: {}, uA: {} } }, position: new V(), rotation: {} })
  function spawn(sp, X, Y, head) {
    const C = G.MOBCB[sp], S = map.MOBS.find((m) => m.sp === sp), cap = map.caps[sp], body = real?.body(sp)
    const m = {
      sp, X, Y, hx: X, hy: Y, y: G.gridH(X, Y), rad: 18, head, v: S.v, r: S.r, st: 'idle', t: 2, spec: { len: S.len, clips: [] }, o: true, acts: {}, uT: 1, px: X, py: Y, va: 0, v1: 0,
      rig: S.rig ? { on: true, actions: {} } : null, cover: S.cover || (sp === 'marsh' && factory.marshCover), mix: { update() {} }, g: { visible: true, position: new V(), rotation: {} }, bfOk: false, ...body,
    }
    m.cb = { ...C, st: 'chase', agg: true, t: 0, hp: 1e9, max: 1e9, cd: 0.5, mcd: {}, immune: 0, vx: 0, vy: 0, rcP: 0, rcV: 0, tel: {}, mats: [], em0: [], snap: {}, capW: cap.W, capF: cap.F - cap.W, capB: cap.B, capT: 1e9, route: null, jam: 0, aimKey: null, rim: new V(), rimSide: new V() }
    // 沼背獸上場時換成自己的招式（甩尾、後蹬都要人在背後），命中也走自己的判定
    if (sp === 'marsh') {
      m.cb.moves = marshMoves(C.moves)
      m.wade = 0.95
      m.marsh = { combat: { resolveSweep(m, t, hit) { const c = m.cb, M = c.moves.boar_spin; if (c.mv !== 'boar_spin' || c.st !== 'strike' || c.hitDone || c.t < M.at) return; c.hitDone = true; if (sweepHits(m, t)) hit(m, M); else c.miss = true } }, advance() {} }
    }
    G.CAPS[sp] = { ...cap }
    for (const k in C.moves) m.cb.tel[k] = mats()
    G.MOBS.push(m)
    return m
  }
  // (X,Y) 高 z0～z1 之間有沒有實體（不加角色半徑）。回傳那個物件
  const BR = brushBlocked
  function solidAt(X, Y, z0, z1) {
    for (const c of G.COLS.get(Math.floor(X / 8) * 1000 + Math.floor(Y / 8)) || []) {
      if (c.mesh) {
        const o = G.mcolAt(c, X, Y)
        if (o === null) continue
        const f = (c.sy * c.ky) / 255, d = c.g.d
        for (let q = 0; q < c.g.K; q++) { const lo = d[o + q * 2], hi = d[o + q * 2 + 1]; if (hi > lo && c.base + hi * f > z1 && c.base + lo * f < z1) return c; if (hi > lo && c.base + lo * f > z0 && c.base + lo * f < z1) return c }
      } else if (c.tree) { const pm = c.pm; c.pm = 0; const hit = Math.hypot(X - c.x, Y - c.y) < c.r + 0.35 && G.treeHit(c, X, Y, z0, 0, z1 - z0); c.pm = pm; if (hit) return c }
      else if (z0 < c.top - 0.05 && !(c.bot !== undefined && z1 < c.bot)) {
        if (c.circle ? Math.hypot(X - c.x, Y - c.y) < c.r : Math.abs((X - c.x) * c.c + (Y - c.y) * c.s) < c.hl && Math.abs(-(X - c.x) * c.s + (Y - c.y) * c.c) < c.hw) return c
      }
    }
    if (BR(G.rockGrid, 16, X, Y, 0, 0, 0, 0)) { const l = G.rockGrid.get(Math.floor(X / 16) * 1000 + Math.floor(Y / 16)) || []; const e = l.find((r) => Math.hypot(r.x - X, r.y - Y) < r.radius); if (e && z0 < G.gridH(e.x, e.y) + e.radius * 0.8) return { ...e, rock: 1 } }
    return null
  }
  // 這一點埋進實體多深（公尺，最多量到 0.6）
  function sunk(X, Y, z0, z1) {
    const c = solidAt(X, Y, z0, z1)
    if (!c) return null
    for (let r = 0.025; r <= 0.6; r += 0.025) for (let k = 0; k < 16; k++) if (!solidAt(X + r * Math.sin(k * 0.3927), Y + r * Math.cos(k * 0.3927), z0, z1)) return { c, deep: r }
    return { c, deep: 0.6 }
  }
  return { ...G, P, CB, log, spawn, solidAt, sunk, motionPack: pack, step(dt) { pack.prepare(dt, G.MOBS, P, false); G.stepMobs(dt); G.navTick(); G.mobSep(); G.pack(dt) } }
}
// 兩顆種子互不干擾的小亂數
export const rng = (s) => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
