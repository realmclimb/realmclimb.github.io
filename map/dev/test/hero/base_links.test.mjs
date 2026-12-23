import { smoothRest } from '../../animation/hero_stride.mjs'
import { balanceArms } from '../../animation/hero_arms.mjs'
import { femaleMeshyParser } from '../../animation/hero_retarget.mjs'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { cablePhase, baseAction } from '../../animation/hero_action.mjs'
import { graspm, graspf } from '../../animation/hero_getup_keys.mjs'
import { waterLinks, swordLinks } from '../../animation/hero_links.mjs'

test('斜繩的抓點按沿繩有效距離排列，變速與上下繩不改間距', () => {
  const r = { sx: 2, sy: -3, ex: 3, ey: 31, sh: 15, eh: 75 }
  const path = (60 * Math.hypot(1, 34, 61)) / 61
  for (const up of [true, false]) {
    for (const dur of [10.6, 15.6, 23]) {
      const phase = (t) => cablePhase({ ...r, up, dur, t })
      assert.ok(Math.abs(phase(dur) * 1.94 - (up ? path : -path)) < 1e-8)
      assert.ok(Math.abs(Math.abs(phase(1 + (0.97 * dur) / path) - phase(1)) - 0.5) < 1e-8)
    }
  }
  assert.equal(cablePhase({ ...r, dur: 0, t: 1 }), 0)
})

for (const [sex, keys] of Object.entries({ m: graspm, f: graspf })) {
  test(sex + ' 新攀繩鍵包含放手回收與下一週期，所有相鄰旋轉連續', () => {
    assert.equal(keys.length, 80)
    for (const [i, row] of keys.entries()) {
      const next = keys[(i + 1) % keys.length]
      for (let j = 3; j < row.length; j += 4) {
        const a = new T.Quaternion().fromArray(row, j).normalize()
        const b = new T.Quaternion().fromArray(next, j).normalize()
        assert.ok(a.angleTo(b) < 0.35, [i, j, a.angleTo(b)].join(' '))
      }
    }
  })
}

test('游泳切入、上岸、被打斷均可還原未混合姿勢', () => {
  const hips = new T.Bone()
  hips.name = 'mixamorigHips'
  const w = waterLinks(T, { skeleton: { bones: [hips] } })
  hips.position.y = 1
  w.play(1 / 60, false, 'Idle')
  hips.position.y = 0.5
  hips.rotation.x = 0.9
  w.play(1 / 60, true, 'Swim_Forward')
  assert.ok(hips.position.y > 0.5 && hips.position.y < 1)
  assert.ok(hips.rotation.x > 0 && hips.rotation.x < 0.9)
  w.restore()
  assert.equal(hips.position.y, 0.5)
  for (let i = 0; i < 40; i++) {
    hips.position.y = 1
    w.play(1 / 60, false, 'Idle')
    if (!i) assert.ok(hips.position.y < 1)
    if (i > 30) assert.equal(hips.position.y, 1)
    w.restore()
    assert.equal(hips.position.y, 1)
  }
  w.reset()
  w.play(1 / 60, true, 'Swim_Idle')
  assert.equal(hips.position.y, 1)
})

test('單手劍只調整顯示，命中格重用原軌，停頓不追格，試用武器略過', () => {
  const root = new T.Group()
  new T.Group().add(root)
  const [arm, fore, hand] = ['Arm', 'ForeArm', 'Hand'].map((n) => {
    const bone = new T.Bone()
    bone.name = 'mixamorigRight' + n
    return bone
  })
  root.add(arm)
  arm.add(fore)
  fore.add(hand)
  const sword = new T.Group()
  hand.add(sword)
  const links = swordLinks(T, root)
  for (const [code, hit, clip] of [
    [0, 0.22, 'MH_A1'],
    [1, 0.2, 'MH_A2'],
    [2, 0.3, 'MH_A3'],
    [8, 0.24, 'MH_HV'],
    [12, 0.32, 'MH_JUMP'],
    [14, 0.24, 'MH_THRUST'],
  ]) {
    const atk = { code, t: 0.08, hit }
    const c = { sword, atk }
    arm.quaternion.identity()
    links.play(1 / 60, { ...c, weaponFX: {} }, clip, false)
    assert.equal(arm.rotation.y, 0)
    links.play(1 / 60, c, clip, false)
    if (!code) assert.ok(arm.rotation.y < -0.4)
    arm.quaternion.identity()
    hand.rotation.x = 1.2
    Object.assign(atk, { t: hit, done: true })
    links.play(1 / 60, c, clip, false)
    assert.equal(arm.rotation.y, 0)
    assert.ok(Math.abs(hand.rotation.x - 1.2) < 1e-8)
    hand.rotation.x = 0
    links.play(1 / 60, c, clip, true)
    assert.ok(Math.abs(hand.rotation.x - 1.2) < 1e-8)
    assert.equal(atk.t, hit)
    links.reset()
  }
})

// 用兩套實際 glTF 骨架驗世界座標，避免只驗相位或局部動畫。
for (const sex of ['m', 'f']) {
  test(sex + ' 惠斯崖上下繩，整段扣指期間相鄰掌心不漂移', () => {
    const path = new URL('../../../cc/base_' + sex + '.json', import.meta.url)
    const { nodes, skins } = JSON.parse(readFileSync(path))
    const hero = new T.Group(),
      root = new T.Group()
    hero.add(root)
    const joints = skins[0].joints
    const index = new Map()
    const bones = joints.map((i) => {
      const row = nodes[i],
        b = new T.Bone()
      b.name = row.name.replaceAll(':', '')
      if (row.translation) b.position.fromArray(row.translation)
      if (row.rotation) b.quaternion.fromArray(row.rotation)
      if (row.scale) b.scale.fromArray(row.scale)
      index.set(i, b)
      return b
    })
    for (const [i, b] of index) {
      for (const j of nodes[i].children || []) if (index.has(j)) b.add(index.get(j))
    }
    for (const b of bones) if (!b.parent) root.add(b)
    hero.updateMatrixWorld(true)
    // 遊戲會先統一兩側臂長。原始 glTF 的左右前臂長短不同，不能直接套烘焙鍵。
    const skin = new T.Object3D()
    skin.name = 'Mesh_0'
    skin.skeleton = new T.Skeleton(bones)
    root.add(skin)
    const read = (p) => JSON.parse(readFileSync(new URL('../../../' + p, import.meta.url)))
    const raw = read('c/hero_meshy.json').MH_IDLE0
    const parser = femaleMeshyParser(T, read('cc/base_m.json'), read('cc/base_f.json'))
    const clip = sex === 'f' ? parser(raw) : T.AnimationClip.parse(raw)
    if (sex === 'm') {
      const values = clip.tracks.find((t) => t.name.endsWith('Hips.position')).values
      for (let i = 0; i < values.length; i++) values[i] *= bones[0].position.y / 0.4316
    }
    smoothRest(T, clip, sex)
    balanceArms(T, root, clip, sex)
    const mixer = new T.AnimationMixer(root)
    mixer.clipAction(clip).play()
    mixer.update(38 / 60)
    const action = baseAction(T, root, skin)
    assert.equal(action.female, sex === 'f')
    const hands = ['Left', 'Right'].map((s) => root.getObjectByName('mixamorig' + s + 'Hand'))
    for (const up of [true, false]) {
      action.reset()
      const h = 75.01841430664062 - 15.406630401611356,
        dur = h / (up ? 4 : 6) + 0.6
      const c = { up, dur, sx: 0, sy: 0, ex: up ? 1 : -1, ey: up ? 34 : -34, sh: up ? 0 : h, eh: up ? h : 0 }
      const p = { climb: c, head: Math.atan2(1, 34) }
      const prev = []
      let count = 0,
        peak = 0
      for (let i = 1; i <= dur * 60; i++) {
        c.t = i / 60
        const u = up ? c.t / dur : 1 - c.t / dur
        action.restore()
        mixer.update(1 / 60)
        action.sample(1 / 60, p, {}, 'Idle', true)
        hero.rotation.y = Math.PI - p.head
        hero.position.set(u, h * u, -34 * u)
        hero.updateMatrixWorld(true)
        action.grip(hero, p)
        hero.updateMatrixWorld(true)
        for (const [j, b] of hands.entries()) {
          const f = cablePhase(c) - 0.25 - j * 0.5
          const closed = Math.abs(f - Math.round(f)) <= 0.076 && c.t > 0.55 && dur - c.t > 0.55
          const loc = closed ? b.localToWorld(new T.Vector3(0, 0.098, 0)) : null
          if (loc && prev[j]) {
            count++
            peak = Math.max(peak, loc.distanceTo(prev[j]))
          }
          prev[j] = loc
        }
      }
      assert.ok(count > 100)
      assert.ok(peak < 0.0005, [sex, up, peak].join(' '))
    }
  })
}
