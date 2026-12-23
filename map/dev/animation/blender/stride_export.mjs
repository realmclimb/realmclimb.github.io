// 走跑循環匯出給 Blender（stride.py）：node stride_export.mjs 物種 輸出.json
// 片段先照遊戲載入流程整理（野鹿修地高、平滑曲線），再逐格寫出每條腿的關節世界座標與朝向、蹄底高度。
import { writeFileSync } from 'node:fs'
import { stage, THREE as T } from '../../test/mob/stage.mjs'
const [, , sp, out] = process.argv
const names = { deer: ['D_fawn_walk02', 'deer_trot', 'D_horse_Sprint'], ibex: ['I_fawn_walk02', 'I_horse_Canter', 'I_horse_Sprint'] }[sp]
const S = await stage(), m = await S.spawn(sp), skin = m.g.getObjectByProperty('isSkinnedMesh', true), { bones, boneInverses } = skin.skeleton
m.g.position.set(0, 0, 0); m.g.rotation.set(0, 0, 0)
const { position: P, skinIndex: I, skinWeight: W } = skin.geometry.attributes
const legs = ['frontHorselinkL', 'frontHorselinkR', 'rearHorselinkL', 'rearHorselinkR'].map((n) => {
  const end = bones.find((b) => b.name === n), own = new Set(); end.traverse((o) => own.add(bones.indexOf(o)))
  const ids = []
  for (let i = 0; i < P.count; i++) { let k = 4 * i; for (let j = k + 1; j < 4 * i + 4; j++) if (W.array[j] > W.array[k]) k = j; if (own.has(I.array[k])) ids.push(i) }
  return { n, hip: end.parent.parent, knee: end.parent, end, toe: end.children[0]?.children[0] || end.children[0], ids }
})
const p = new T.Vector3(), q = new T.Vector3(), v = new T.Vector3()
const vertex = (i) => { p.fromBufferAttribute(P, i).applyMatrix4(skin.bindMatrix); v.setScalar(0); let s = 0; for (let j = 4 * i; j < 4 * i + 4; j++) { const w = W.array[j]; if (!w) continue; q.copy(p).applyMatrix4(boneInverses[I.array[j]]).applyMatrix4(bones[I.array[j]].matrixWorld); v.addScaledVector(q, w); s += w } return v.divideScalar(s) }
const mix = new T.AnimationMixer(m.g.children[0]), data = {}
for (const n of names) {
  const clip = m.acts[n].getClip(), a = mix.clipAction(clip); mix.stopAllAction(); a.reset().play()
  const N = Math.round(clip.duration * 60), rows = []
  for (let f = 0; f <= N; f++) {
    a.time = Math.min((clip.duration * f) / N, clip.duration - 1e-5); mix.update(0); m.g.updateMatrixWorld(true)
    rows.push(legs.map((l) => { const at = (b) => b.getWorldPosition(new T.Vector3()).toArray(), rot = (b) => b.getWorldQuaternion(new T.Quaternion()).toArray(); let low = 1e9, z = 0, c = 0; const pts = l.ids.map((i) => vertex(i).clone()); for (const u of pts) low = Math.min(low, u.y); for (const u of pts) if (u.y < low + 0.02) (z += u.z), c++; return { hip: at(l.hip), knee: at(l.knee), end: at(l.end), up: rot(l.hip.parent), qh: rot(l.hip), qk: rot(l.knee), qe: rot(l.end), toe: at(l.toe), low, z: z / c } }))
  }
  data[n] = { duration: clip.duration, rows }
}
const rootBone = bones.find((b) => b.name === 'root')
writeFileSync(out, JSON.stringify({ sp, scale: rootBone.parent.getWorldScale(new T.Vector3()).y, legs: legs.map((l) => ({ hip: l.hip.name, knee: l.knee.name, end: l.end.name })), data }))
