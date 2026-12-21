// 12-21 弓箭動作接入準備（c/hero_bow.json）：轉檔正確、射向轉正、循環與招式接縫、剪段不丟靜止骨。
// 骨架用創角底模（cc/base_m.json、base_f.json）的節點自己組，女身走遊戲同一支 hero_retarget.mjs。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import T from 'three'
import { bowClips, cutClip, moveSteps, MESHY_HIP } from '../animation/hero_bow.mjs'
import { femaleMeshyParser } from '../animation/hero_retarget.mjs'
import { clipFrames, readGlb } from '../assets_src/hero_bow/glb.mjs'
import { refFrames, sourceOf } from '../assets_src/hero_bow/ref.mjs'

const MAP = new URL('../../', import.meta.url)
const json = (p) => JSON.parse(readFileSync(new URL(p, MAP), 'utf8'))
const BOW = json('c/hero_bow.json'), CUTS = json('dev/assets_src/hero_bow/bow_cuts.json'), REF = json('dev/assets_src/hero_bow/ref_samples.json')
const BASE = { m: json('cc/base_m.json'), f: json('cc/base_f.json') }
const DEG = 180 / Math.PI
const MAIN = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm',
  'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot'].map((n) => 'mixamorig' + n)

function rig(doc) {
  const by = {}, root = new T.Object3D()
  const make = (i, parent) => {
    const n = doc.nodes[i], b = new T.Bone()
    b.name = n.name.replaceAll(':', '')
    if (n.translation) b.position.fromArray(n.translation)
    if (n.rotation) b.quaternion.fromArray(n.rotation)
    if (n.scale) b.scale.fromArray(n.scale)
    parent.add(b)
    by[b.name] = b
    for (const c of n.children || []) make(c, b)
  }
  for (const i of doc.scenes[doc.scene || 0].nodes) make(i, root)
  return { root, by }
}
// 男女各一副骨架與片段（跟 ?bowlab、遊戲劍術動作同一套載入法）
const BODY = {}
for (const sex of ['m', 'f']) {
  const r = rig(BASE[sex])
  const clips = bowClips(T, BOW, sex === 'm'
    ? { sex, hipY: r.by.mixamorigHips.position.y }
    : { sex, female: femaleMeshyParser(T, BASE.m, BASE.f), liftF: CUTS.liftF })
  BODY[sex] = { ...r, clips, mixer: new T.AnimationMixer(r.root) }
}
// 指定片段第 f 格的世界座標（角色在原點、面向 +Z）
function poseAt(body, clip, f) {
  body.mixer.stopAllAction()
  const a = body.mixer.clipAction(clip)
  a.play()
  a.time = Math.min(f / 30, clip.duration)
  body.mixer.update(0)
  body.root.updateMatrixWorld(true)
  const P = (n) => body.by[n].getWorldPosition(new T.Vector3())
  const mid = (a, b) => P(a).add(P(b)).multiplyScalar(0.5)
  const nock = mid('mixamorigRightHandIndex2', 'mixamorigRightHandMiddle2')
  const rest = mid('mixamorigLeftHandIndex1', 'mixamorigLeftHandThumb2')
  const grip = mid('mixamorigLeftHand', 'mixamorigLeftHandMiddle1')
  const yaw = (v) => Math.atan2(v.x, v.z) * DEG
  return {
    joints: MAIN.map(P), pull: grip.distanceTo(nock), anchor: nock.distanceTo(P('headfront')),
    yawRest: yaw(rest.clone().sub(nock)), yawGrip: yaw(grip.clone().sub(nock)),
  }
}
const frames = (clip) => Math.round(clip.duration * 30)
const jointGap = (a, b) => Math.max(...a.joints.map((p, i) => p.distanceTo(b.joints[i])))
// 相對髖部（扣掉髖部水平位置）：各段首尾水平歸零的基準不同，比姿勢時用這個
const poseGap = (a, b) => Math.max(...a.joints.map((p, i) => p.clone().sub(a.joints[0]).setY(p.y).distanceTo(b.joints[i].clone().sub(b.joints[0]).setY(b.joints[i].y))))
// 兩個旋轉的夾角（先正規化：烘焙值只留 4 位小數，長度差到 1e-4，不正規化會把 0.01° 算成 1°）
const angle = (a, b) => {
  const na = Math.hypot(...a), nb = Math.hypot(...b)
  return 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) / na / nb)) * DEG
}

// 烘焙值：第 f 格（靜止軌只有一格）
function baked(seg, name, f) {
  const t = BOW[seg].tracks.find((x) => x.name === name)
  if (!t) return null
  const n = name.endsWith('quaternion') ? 4 : 3, k = t.times.length === 1 ? 0 : f
  return t.values.slice(k * n, k * n + n)
}
function maleFactor() {
  return BASE.m.nodes.find((n) => n.name.replaceAll(':', '') === 'mixamorigHips').translation[1] / MESHY_HIP
}

// 跟原檔逐格比對：髖以外的骨旋轉要相同；髖旋轉＝繞 Y 轉 yaw 後的原值；髖位置＝轉 yaw、抬 lift、首尾水平歸零
function compareToSource(source, label) {
  const k = maleFactor()
  let worstQ = 0, worstHip = 0, count = 0
  for (const [name, s] of Object.entries(CUTS.segments)) {
    const yq = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), s.yaw / DEG)
    const rot = (h) => new T.Vector3(h[0], h[1], h[2]).applyAxisAngle(new T.Vector3(0, 1, 0), s.yaw / DEG)
    const h0 = rot(source(s.clip, s.f0).hips), h1 = rot(source(s.clip, s.f1).hips)
    for (const f of refFrames(CUTS)[s.clip].filter((f) => f >= s.f0 && f <= s.f1)) {
      const src = source(s.clip, f), local = f - s.f0, u = local / (s.f1 - s.f0)
      for (const [bone, q] of Object.entries(src.q)) {
        const b = baked(name, bone + '.quaternion', local)
        assert.ok(b, `${name} 少了 ${bone} 的旋轉軌`)
        const want = bone === 'mixamorigHips' ? yq.clone().multiply(new T.Quaternion(...q)).toArray() : q
        worstQ = Math.max(worstQ, angle(b, want))
        count++
      }
      const h = rot(src.hips), b = baked(name, 'mixamorigHips.position', local)
      const want = [h.x - (h0.x + (h1.x - h0.x) * u), h.y + s.lift / k, h.z - (h0.z + (h1.z - h0.z) * u)]
      worstHip = Math.max(worstHip, ...b.map((v, i) => Math.abs(v - want[i])))
    }
  }
  assert.ok(count > 3500, `${label}：比對的骨格數太少（${count}）`)
  assert.ok(worstQ < 0.05, `${label}：骨骼旋轉最大誤差 ${worstQ.toFixed(4)}°（上限 0.05°）`)
  assert.ok(worstHip < 2e-4, `${label}：髖部位置最大誤差 ${worstHip}（Meshy 尺度，上限 0.0002）`)
  return { worstQ, worstHip, count }
}

test('轉檔：c/hero_bow.json 與原始 GLB 的參考樣本逐骨相符', (t) => {
  const r = compareToSource((clip, f) => {
    const row = REF.clips[clip][f]
    const q = {}
    REF.bones.forEach((b, i) => { q[b] = row.slice(3 + 4 * i, 7 + 4 * i) })
    return { hips: row.slice(0, 3), q }
  }, '參考樣本')
  t.diagnostic(`參考樣本 ${r.count} 骨格：旋轉最大誤差 ${r.worstQ.toFixed(4)}°，髖位置最大誤差 ${(r.worstHip * 1.7 * 1000).toFixed(3)} mm`)
})

// 原檔不在 repo 裡（12 MB）。有原檔時（HERO_BOW_GLB＝以冒號分隔的路徑，或預設的上傳位置）直接讀原檔比對。
const GLBS = (process.env.HERO_BOW_GLB || '/mnt/user-data/uploads/ce99d5fe-Meshy_AI_Blank_Slate_Figure_20261209_animate_4.glb:/mnt/user-data/uploads/fa284722-Meshy_AI_Blank_Slate_Figure_20261209_animate_6.glb')
  .split(':').filter((p) => existsSync(p))
test('轉檔：有原始 GLB 時直接讀原檔比對', { skip: GLBS.length < Object.keys(CUTS.sources).length && '沒有原始 GLB' }, (t) => {
  const files = {}
  for (const p of GLBS) {
    const src = Object.keys(CUTS.sources).find((f) => p.endsWith(f))
    if (src) files[src] = readGlb(p)
  }
  const cache = {}
  const r = compareToSource((clip, f) => {
    const key = clip + '@' + f
    return (cache[key] ||= clipFrames(files[sourceOf(CUTS, clip)], clip, [f])[f])
  }, '原始 GLB')
  t.diagnostic(`原始 GLB ${r.count} 骨格：旋轉最大誤差 ${r.worstQ.toFixed(4)}°，髖位置最大誤差 ${(r.worstHip * 1.7 * 1000).toFixed(3)} mm`)
})

test('射向轉正：拉滿時箭朝角色正前方（男女都量）', (t) => {
  // 評估用「搭箭點→握把」量（男身轉正後 0°，±2°）；箭實際貼在箭台上，「搭箭點→箭台」另外量，男女都要在 ±7° 內
  // （兩種量法差 4–6°：箭台在握把左上方。轉向值照評估，交接裡有寫）
  const check = { MB_HOLD: null, MB_AIM_F: null, MB_AIM_B: null, MB_DRAW_Q: [12, 12], MB_LOOSE: [0, 4] }
  for (const sex of ['m', 'f']) {
    for (const [name, range] of Object.entries(check)) {
      const clip = BODY[sex].clips[name], [a, b] = range || [0, frames(clip)]
      let n = 0, lo = [99, 99], hi = [-99, -99]
      for (let f = a; f <= b; f++) {
        const p = poseAt(BODY[sex], clip, f)
        if (!(p.pull > 0.35 && p.anchor < 0.25)) continue
        n++
        lo = [Math.min(lo[0], p.yawRest), Math.min(lo[1], p.yawGrip)]; hi = [Math.max(hi[0], p.yawRest), Math.max(hi[1], p.yawGrip)]
        assert.ok(Math.abs(p.yawRest) <= 7, `${sex} ${name} f${f} 搭箭點→箭台 ${p.yawRest.toFixed(1)}°`)
        if (sex === 'm') assert.ok(Math.abs(p.yawGrip) <= 2, `男 ${name} f${f} 搭箭點→握把 ${p.yawGrip.toFixed(1)}°`)
      }
      assert.ok(n >= Math.min(3, b - a + 1), `${sex} ${name} 拉滿格太少（${n}）`)
      t.diagnostic(`${sex} ${name} 拉滿 ${n} 格：搭箭點→箭台 ${lo[0].toFixed(1)}～${hi[0].toFixed(1)}°，搭箭點→握把 ${lo[1].toFixed(1)}～${hi[1].toFixed(1)}°`)
    }
  }
})

test('循環片段首尾接得上（男女）', (t) => {
  for (const sex of ['m', 'f']) {
    for (const [name, s] of Object.entries(CUTS.segments)) {
      if (!s.loop) continue
      const clip = BODY[sex].clips[name]
      const gap = jointGap(poseAt(BODY[sex], clip, 0), poseAt(BODY[sex], clip, frames(clip)))
      t.diagnostic(`${sex} ${name} 首尾 ${(gap * 100).toFixed(2)} cm`)
      assert.ok(gap < 0.005, `${sex} ${name} 首尾關節最大差 ${(gap * 100).toFixed(2)} cm（上限 0.5 cm）`)
    }
  }
})

test('招式組合每一步接下一步不跳（男女）', (t) => {
  // 同一組原片（Shot_1→2→3）首尾相接 ≤1 cm；從停住段中途切出去（穿甲、箭雨）≤2.5 cm（停住段本身晃 2.3 cm）
  for (const sex of ['m', 'f']) {
    for (const mv of CUTS.moves) {
      const steps = moveSteps(T, BODY[sex].clips, CUTS, mv)
      const pairs = steps.slice(1).map((s, i) => [steps[i], s])
      // 連發：收弓（Shot_3 末格）接回 Shot_1 第 0 格是原片設計好的。快射從 Shot_1 f18 進場那一下是已知的大跳（待修，不在這裡驗）
      if (steps.length > 1 && steps[0].srcF0 === 0 && steps.at(-1).srcF0 + steps.at(-1).frames === CUTS.segments[steps.at(-1).seg].f1) pairs.push([steps.at(-1), steps[0]])
      assert.ok(steps.length === 1 || pairs.length >= steps.length - 1)
      for (const [a, b] of pairs) {
        const gap = jointGap(poseAt(BODY[sex], a.clip, a.frames), poseAt(BODY[sex], b.clip, 0))
        const limit = a.seg === 'MB_HOLD' && a.f1 < 112 ? 0.025 : 0.01
        t.diagnostic(`${sex} ${mv.id} ${a.seg}→${b.seg} ${(gap * 100).toFixed(2)} cm`)
        assert.ok(gap < limit, `${sex} ${mv.id}：${a.seg}[${a.f0}-${a.f1}] → ${b.seg}[${b.f0}] 最大差 ${(gap * 100).toFixed(2)} cm（上限 ${limit * 100} cm）`)
      }
    }
  }
})

test('剪段：從中間剪出的片段跟烘焙出的同一區間相同，靜止骨沒被丟掉', () => {
  const draw = BODY.m.clips.MB_DRAW, q = BODY.m.clips.MB_DRAW_Q
  const cut = cutClip(T, draw, 18, 30)
  assert.equal(cut.tracks.length, draw.tracks.length, '剪段後軌道數變少（靜止骨被丟掉，骨頭會停在上一個動作）')
  for (let f = 0; f <= 12; f++) {
    // MB_DRAW 的髖部水平是以 f0、f30 歸零，MB_DRAW_Q 以 f18、f30 歸零，所以比相對髖部的姿勢
    const gap = poseGap(poseAt(BODY.m, cut, f), poseAt(BODY.m, q, f))
    assert.ok(gap < 0.001, `MB_DRAW[18-30] 第 ${f} 格與 MB_DRAW_Q 差 ${(gap * 100).toFixed(3)} cm`)
  }
  assert.throws(() => cutClip(T, draw, 20, 40), /超出範圍/)
})

test('招式表：每一步的片段、格數、放箭格都對得上', () => {
  for (const mv of CUTS.moves) {
    assert.ok(mv.todo?.length, `${mv.id} 沒寫待修項目`)
    for (const s of moveSteps(T, BODY.m.clips, CUTS, mv)) {
      const seg = CUTS.segments[s.seg]
      assert.ok(s.f1 <= seg.f1 - seg.f0, `${mv.id} ${s.seg} 超出片段`)
      assert.ok(Math.abs(s.clip.duration - s.frames / 30) < 1e-3)
    }
    if (mv.release) {
      const st = moveSteps(T, BODY.m.clips, CUTS, mv)[mv.release.step]
      assert.equal(st.release, mv.release.frame, `${mv.id} 放箭格`)
    }
  }
})
