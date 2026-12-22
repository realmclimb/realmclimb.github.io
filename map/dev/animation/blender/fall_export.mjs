// 倒地用的骨架、蒙皮、站姿與躺姿匯出給 Blender（fall.py）：node fall_export.mjs deer|ibex 輸出.json
import { readFileSync, writeFileSync } from 'node:fs'
import { stage, THREE as T } from '../../test/mob/stage.mjs'
const [, , sp, out] = process.argv, S = await stage(), m = await S.spawn(sp), skin = m.g.getObjectByProperty('isSkinnedMesh', true), { bones, boneInverses } = skin.skeleton
m.g.position.set(0, 0, 0); m.g.rotation.set(0, 0, 0)
const file = sp === 'deer' ? 'deer_meshy' : 'ibex', lie = JSON.parse(readFileSync(new URL(`../../../c/${file}.json`, import.meta.url)))[sp === 'deer' ? 'D_cattle_dead' : 'I_cattle_dead']
const rest = bones.map((b) => [b, b.position.clone(), b.quaternion.clone()])
const pose = (clip) => { for (const [b, p, q] of rest) (b.position.copy(p), b.quaternion.copy(q)); const x = new T.AnimationMixer(m.g.children[0]); x.clipAction(clip).play(); x.setTime(0); m.g.updateMatrixWorld(true); const r = bones.map((b) => ({ q: b.quaternion.toArray(), p: b.position.toArray() })); x.stopAllAction(); return r }
const stand = pose(m.acts[m.cb.idle].getClip()), down = pose(T.AnimationClip.parse({ ...lie, tracks: lie.tracks.filter((t) => !t.name.endsWith('.scale')) }))
const g = skin.geometry.attributes, p = new T.Vector3(), pos = []
for (let i = 0; i < g.position.count; i++) pos.push(...p.fromBufferAttribute(g.position, i).applyMatrix4(skin.bindMatrix).toArray())
const root = bones.find((b) => b.name === 'root'); root.parent.updateWorldMatrix(true, false)
writeFileSync(out, JSON.stringify({ sp, base: root.parent.matrixWorld.toArray(), bones: bones.map((b, i) => ({ n: b.name, up: bones.indexOf(b.parent), inv: boneInverses[i].toArray() })), stand, down, pos, ix: [...g.skinIndex.array], w: [...g.skinWeight.array], keep: { deer: 'deer_combat', ibex: 'ibex_combat' }[sp] }))
