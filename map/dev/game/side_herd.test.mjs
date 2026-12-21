// 12-21 支線 02 羊群演出（side_herd.mjs）：時間軸、隊形、帶頭在旗子原位停下張望、淡出拆除、只在自己畫面
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { HERD, herdPoint, herdState, herdLength, mountHerd } from './side_herd.mjs'

const reach = HERD.lead / HERD.speed

test('羊群演出：排成一列走進風口，帶頭在旗子原位停下張望（警戒），後面跟著停，再帶隊離開、淡出', () => {
  const n = 6
  // 開演：全部在走、從透明淡入、間距固定
  const s0 = Array.from({ length: n }, (_, i) => herdState(0.5, i, n))
  assert.ok(s0.every((s) => s.role === 'walk' && s.alpha > 0 && s.alpha < 1))
  for (let i = 1; i < n; i++) assert.ok(Math.abs(s0[i - 1].s - s0[i].s - HERD.gap) < 1e-9)
  // 帶頭走到旗子原位：停下張望，後面的待機
  const t = reach + 1
  const lead = herdState(t, 0, n)
  assert.equal(lead.role, 'alert')
  const p = herdPoint(lead.s)
  assert.ok(Math.hypot(p.x - HERD.flag[0], p.y - HERD.flag[1]) < 1e-6)
  for (let i = 1; i < n; i++) assert.equal(herdState(t, i, n).role, 'idle')
  // 張望完繼續走
  assert.equal(herdState(reach + HERD.look + 0.2, 0, n).role, 'walk')
  assert.ok(herdState(reach + HERD.look + 0.2, 0, n).s > lead.s)
  // 走出出口前淡出，最後一隻走完整場結束
  const len = herdLength(n)
  assert.ok(Array.from({ length: n }, (_, i) => herdState(len + 0.01, i, n)).every((s) => s.done))
  assert.ok(!herdState(len - 0.5, n - 1, n).done)
  const fading = herdState(len - (HERD.fadeOut * 0.5) / HERD.speed, n - 1, n)
  assert.ok(fading.alpha > 0 && fading.alpha < 1)
  // 路線經過旗子原位，朝向沿路線
  const a = herdPoint(0),
    b = herdPoint(1e9)
  assert.deepEqual([a.x, a.y], HERD.from)
  assert.deepEqual([b.x, b.y], HERD.to)
})

function fakeThree(scene) {
  const action = () => ({ time: 0, timeScale: 1, play() { return this }, reset() { return this }, fadeIn() { return this }, fadeOut() { return this }, getClip: () => ({ duration: 0.8 }) })
  const obj = () => {
    const mesh = { isMesh: true, material: { clone: () => ({ dispose() {} }) } }
    return { name: '', visible: true, children: [{}], position: { copy() {} }, rotation: { set() {} }, traverse: (f) => f(mesh) }
  }
  return {
    SkeletonUtils: { clone: () => obj() },
    AnimationMixer: class {
      clipAction() {
        return action()
      }
      update() {}
      stopAllAction() {}
    },
  }
}

test('羊群只在自己畫面：複製地圖岩羊的模型，不加進野獸名單（打不到、不同步），演完整組拆掉；沒有岩羊就不演', () => {
  const objs = []
  const scene = { add: (o) => objs.push(o), remove: (o) => objs.splice(objs.indexOf(o), 1) }
  const mobs = []
  const THREE = fakeThree(scene)
  const ctx = { THREE, scene, E: (x, y, h) => ({ x, y, h }), ground: () => 10, mobs: () => mobs }
  const herd = mountHerd(ctx)
  assert.equal(herd.play(), false)
  const clip = { getClip: () => ({ duration: 1 }) }
  mobs.push({ sp: 'ibex', g: {}, cb: { walk: 'w', idle: 'i', alert: 'a' }, acts: { w: clip, i: clip, a: clip } })
  for (const [r, n] of [[0, 5], [0.99, 7]]) {
    assert.equal(herd.play(() => r), true)
    assert.equal(objs.length, n)
    assert.ok(objs.every((o) => o.name === 'side:s02_herd'))
    assert.equal(mobs.length, 1)
  }
  // 錄影用 hold：每幀自動推進略過
  herd.hold(true)
  herd.update(5)
  assert.equal(herd.state().t, 0)
  herd.update(1, true)
  assert.equal(herd.state().t, 1)
  herd.hold(false)
  for (let t = 0; t < herdLength(7) + 2; t += 0.1) herd.update(0.1)
  assert.equal(herd.state(), null)
  assert.equal(objs.length, 0)
})

test('支線 02 走到風口高處（herdSeen）就開演，鏡頭從風口側面看旗子原位；台詞已改成岩羊、羊群', () => {
  const src = readFileSync(new URL('./side_game.mjs', import.meta.url), 'utf8')
  assert.match(src, /e\.id === 'herdSeen'[\s\S]{0,400}herd\.play\(\)[\s\S]{0,200}ctx\.cine\(fx, fy, g \+ 0\.8, on \? HERD\.camFor/)
  assert.match(src, /herd\.update\(/)
  assert.match(src, /herd\.destroy\(\)/)
  const q = JSON.parse(readFileSync(new URL('./side_quests.json', import.meta.url), 'utf8')).quests.s02
  const text = JSON.stringify(q)
  assert.equal(q.herd, '岩羊')
  assert.ok(!text.includes('鹿'), '支線 02 還有鹿')
  assert.ok(text.includes('一群岩羊排成一列') && text.includes('跟羊搶路') && text.includes('羊群每年都從這裡過'))
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  assert.match(html, /function cine\(X,Y,z,dur,from\)/)
})
