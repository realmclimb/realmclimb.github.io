// 在 node 裡真的跑特效模組，把指定時刻每個網格的資料倒出來給 draw.py。用法：SK=工作目錄 node dump.mjs GS_CRAG 0.47,0.5 輸出.json
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const T = createRequire(import.meta.url)('three')
const { createSkill020 } = await import('../../render/fx_skill020.mjs')
const [name, ts, out] = process.argv.slice(2), times = ts.split(',').map(Number), J = JSON.parse(readFileSync(`${process.env.SK}/${name}.json`))
const scene = new T.Scene(), night = process.env.NIGHT, lit = { dir: new T.Vector3(-9, 15, 7), sun: new T.Color(night ? 0x9db4ff : 0xfff0d6).multiplyScalar((night ? .18 : .9) * .62), ambient: new T.Color(night ? 0x6f86c0 : 0xdfeeff).lerp(new T.Color(0x5a4a34), .35).multiplyScalar((night ? .22 : .6) * .8) }
const stone = () => ({ geometry: new T.BoxGeometry(1, 1, 1), material: new T.MeshBasicMaterial() })
// 流影步會往前走，也要抄主角的樣子留殘影：每格把離線用的角色網格換成那一格的形狀
const root = new T.Group(), gone = (t) => { const u = Math.min(1, t / .28); return name === 'TW_FLOW' ? 4 * u * u * (3 - 2 * u) : 0 }, shapes = {}
if (name === 'TW_FLOW') { const V = new Int16Array(readFileSync(`${process.env.SK}/${name}.bin`).buffer.slice(0)), I = new Uint32Array(new Uint8Array(readFileSync(`${process.env.SK}/${name}.idx`)).buffer), n = V.length / 3 / J.frames, m = new T.Mesh(new T.BufferGeometry(), new T.MeshStandardMaterial()); root.add(m); root.shape = (f) => { f = Math.min(f, J.frames - 1); if (!shapes[f]) { const g = (shapes[f] = new T.BufferGeometry()); g.setAttribute('position', new T.BufferAttribute(Float32Array.from(V.subarray(3 * n * f, 3 * n * (f + 1)), (x) => x / 8000), 3)); g.setIndex(new T.BufferAttribute(I, 1)); g.computeVertexNormals() } m.geometry = shapes[f]; root.position.z = gone(f / 60); root.updateMatrixWorld(true) }; root.shape(0) }
const fx = createSkill020(T, scene, { rocks: () => Promise.resolve([stone(), stone(), stone()]), light: () => lit, tier: +(process.env.TIER ?? 1), body: () => root })
const S = { GS_CRAG: { id: 'gsCrag', at: [.52], cast: .95 }, TW_CROSS: { id: 'twCross', at: [.18, .32], cast: .5 }, GS_SWEEP: { id: 'gsSweep', at: [.36], cast: .75 }, TW_FLOW: { id: 'twFlow', at: [.28], cast: .42 } }[name], c = { id: S.id, t: 0, over: false, time: { k: 1 } }, O = new T.Vector3()
fx.cue('start', c, null, O, 0); await new Promise(r => setTimeout(r, 10)); const res = []
let hit = 0, ti = 0; const B = [0, 1].map(() => ({ root: new T.Vector3(), tip: new T.Vector3() })), b64 = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64'), val = v => v?.isColor ? [v.r, v.g, v.b] : v?.isVector3 ? v.toArray() : v
for (let f = 0; f <= Math.ceil(times.at(-1) * 60); f++) {
  c.t = f / 60; O.z = gone(c.t); root.shape?.(f); if (hit < S.at.length && c.t >= S.at[hit] - 1e-6) fx.cue('swing', c, hit++, O, 0); if (!c.over && c.t >= S.cast) { c.over = true; fx.cue('end', c, null, O, 0) }
  const b = J.blades[Math.min(f, J.frames - 1)]; B.forEach((q, i) => { if (b[6 * i] !== undefined) { q.root.fromArray(b, 6 * i); q.tip.fromArray(b, 6 * i + 3); q.root.z += O.z; q.tip.z += O.z } }); fx.update(1 / 60, B, O, 0)
  while (ti < times.length && f >= Math.round(times[ti] * 60)) {
    const L = []; scene.updateMatrixWorld(); if (fx.live) fx.group.traverse(o => {
      if (!o.isMesh || !o.visible) return
      if (o.isInstancedMesh) return void L.push({ rock: fx.group.children.filter(x => x.isInstancedMesh).indexOf(o), n: o.count, m: b64(o.instanceMatrix.array.slice(0, 16 * o.count)) })
      const g = o.geometry, M = o.material, at = {}; for (const [k, a] of Object.entries(g.attributes)) at[k] = { s: a.itemSize, inst: !!a.isInstancedBufferAttribute, d: b64(a.array) }
      L.push({ order: o.renderOrder, vs: M.vertexShader, fs: M.fragmentShader, def: M.defines || {}, u: Object.fromEntries(Object.entries(M.uniforms).map(([k, v]) => [k, val(v.value)])), at, idx: b64(Uint32Array.from(g.index.array)), count: Math.min(g.drawRange.count, g.index.count), inst: g.isInstancedBufferGeometry ? g.instanceCount : 0, off: !!M.polygonOffset, dw: M.depthWrite, cull: M.side === T.FrontSide, mw: o.matrixWorld.toArray() })
    })
    res.push({ t: times[ti], f, z: O.z, L, spin: fx.scars.filter(q => q.spin).map(q => [q.from.x, q.from.z, q.to.x, q.to.z, q.k]) }); ti++
  }
}
writeFileSync(out, JSON.stringify(res))
