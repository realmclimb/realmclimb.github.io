// 倒地用的骨架、蒙皮、站姿與躺姿匯出給 Blender（fall.py）：node fall_export.mjs deer|ibex|wolf|boar 輸出.json
// 狼、野豬的躺姿取原本倒地片段的最後一格（c/*_combat.json 重烘後最後一格仍是同一個躺姿，可以重複跑）
import { readFileSync, writeFileSync } from 'node:fs'
import { stage, THREE as T } from '../../test/mob/stage.mjs'
const [, , sp, out, from] = process.argv, // from＝站姿改用近景播放器的哪一段（reel.py 用 B_stand）
  S = await stage(), m = await S.spawn(sp), skin = m.g.getObjectByProperty('isSkinnedMesh', true), { bones, boneInverses } = skin.skeleton
m.g.position.set(0, 0, 0); m.g.rotation.set(0, 0, 0)
const [file, key, at] = { deer: ['deer_meshy', 'D_cattle_dead', 0], ibex: ['ibex', 'I_cattle_dead', 0], wolf: ['wolf_combat', 'wolf_deathL', 9], boar: ['boar_combat', 'boar_deathL', 9] }[sp], lie = JSON.parse(readFileSync(new URL(`../../../c/${file}.json`, import.meta.url)))[key]
const rest = bones.map((b) => [b, b.position.clone(), b.quaternion.clone()])
const pose = (clip, t = 0) => { for (const [b, p, q] of rest) (b.position.copy(p), b.quaternion.copy(q)); const x = new T.AnimationMixer(m.g.children[0]); x.clipAction(clip).play(); x.setTime(Math.min(t, clip.duration - 1e-4)); m.g.updateMatrixWorld(true); const r = bones.map((b) => ({ q: b.quaternion.toArray(), p: b.position.toArray() })); x.stopAllAction(); return r }
const stand = pose(from ? m.rig.actions[from].getClip() : m.acts[m.cb.idle].getClip()), down = pose(T.AnimationClip.parse({ ...lie, tracks: lie.tracks.filter((t) => !t.name.endsWith('.scale')) }), at)
const g = skin.geometry.attributes, p = new T.Vector3(), pos = []
for (let i = 0; i < g.position.count; i++) pos.push(...p.fromBufferAttribute(g.position, i).applyMatrix4(skin.bindMatrix).toArray())
const root = bones.find((b) => b.name === 'root'); root.parent.updateWorldMatrix(true, false)
writeFileSync(out, JSON.stringify({ sp, base: root.parent.matrixWorld.toArray(), bones: bones.map((b, i) => ({ n: b.name, up: bones.indexOf(b.parent), inv: boneInverses[i].toArray() })), stand, down, pos, ix: [...g.skinIndex.array], w: [...g.skinWeight.array], keep: sp + '_combat' }))
