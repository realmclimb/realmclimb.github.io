// 12-21 支線抉擇留在地圖上（side_map.mjs）：只看自己角色的旗標、只擋自己、讀檔與換角正確。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import T from 'three'
import { SEAL, SPRING, FIELD, sealLayout, choiceView, makeBlocker, mountChoiceProps } from './side_map.mjs'
import { createSideQuests, VERSION } from './side_quests.mjs'

const data = JSON.parse(readFileSync(new URL('./side_quests.json', import.meta.url)))
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
const src = readFileSync(new URL('./side_map.mjs', import.meta.url), 'utf8')
const E = (X, Y, h = 0) => new T.Vector3(X - 600, h, 550 - Y)
const tgt = (id) => data.targets[id]

// 地圖散石的替身：三款 InstancedMesh（跟 buildRocks 一樣有高低模）
function rocks() {
  const mat = new T.MeshLambertMaterial()
  return [0, 1, 2].map((k) => {
    const low = new T.IcosahedronGeometry(1, 1),
      high = new T.IcosahedronGeometry(1, 3)
    return { im: new T.InstancedMesh(low, mat, 1), low, high }
  })
}
function world(flags, at = [SEAL.x - 4, SEAL.y - 3]) {
  const scene = new T.Scene()
  const R = rocks()
  const me = { at, flags }
  const props = mountChoiceProps({ THREE: T, scene, E, ground: () => 1, rocks: () => R, where: () => me.at, flags: () => me.flags })
  return { scene, R, me, props, group: () => scene.children.find((o) => o.name === 'side:s01_seal') }
}
function disk(init = {}) {
  const m = new Map(Object.entries(init))
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }
}

test('石堆在泉眼到菜田那段泥溝上，不壓到泉眼與菜田的調查點', () => {
  assert.deepEqual(SPRING, [330, 100])
  assert.deepEqual(FIELD, [352, 112])
  const spring = tgt('s01_spring'),
    field = tgt('s01_field')
  assert.deepEqual([spring.x, spring.y], SPRING)
  assert.deepEqual([field.x, field.y], FIELD)
  const L = sealLayout()
  assert.equal(L.length, 9)
  const ux = Math.cos(SEAL.dir),
    uy = Math.sin(SEAL.dir)
  for (const s of L) {
    const a = (s.x - SPRING[0]) * ux + (s.y - SPRING[1]) * uy,
      b = -(s.x - SPRING[0]) * uy + (s.y - SPRING[1]) * ux
    assert.ok(a > 5 && a < 7.5, '順著溝在泉眼下游 5～7.5 m：' + a)
    assert.ok(Math.abs(b) < 2.2, '橫過溝不超過 2.2 m：' + b)
    assert.ok(Math.hypot(s.x - SPRING[0], s.y - SPRING[1]) > 4.5, '不壓到泉眼調查點')
    assert.ok(Math.hypot(s.x - FIELD[0], s.y - FIELD[1]) > 15, '離菜田遠')
    assert.ok(s.size >= 0.25 && s.size <= 0.7)
  }
})

test('石堆和地圖散石同一套遠近：近距離用細模，走遠或低畫質用簡模，幾何與材質一起換', () => {
  const w = world({ s01_ditch: 'seal' })
  let reach = 62
  for (const r of w.R) Object.assign(r, { near: new T.InstancedMesh(new T.IcosahedronGeometry(1, 4), new T.MeshLambertMaterial(), 1), close: () => reach })
  const uses = (k) => { w.props.sync(); return w.group().children.every((m) => m.geometry === m.userData.src[k].geometry && m.material === m.userData.src[k].material) }
  assert.ok(uses('near'))
  reach = 0 // 低畫質
  assert.ok(uses('im'))
  reach = 38
  assert.ok(uses('near'))
  w.me.at = [SEAL.x + 60, SEAL.y]
  assert.ok(uses('im'))
})

test('只有選 seal 才堆石頭；keep、沒做、第二條支線都不擺', () => {
  assert.equal(choiceView({ s01_ditch: 'seal' }).seal, true)
  assert.equal(choiceView({ s01_ditch: 'keep' }).seal, false)
  assert.equal(choiceView({}).seal, false)
  assert.equal(choiceView(null).seal, false)
  assert.equal(choiceView({ s02_flag: 'yield' }).flag, 'yield')
  for (const flags of [{ s01_ditch: 'keep' }, {}, { s02_flag: 'hold' }, { s02_flag: 'yield' }]) {
    const w = world(flags)
    w.props.sync()
    assert.equal(w.group(), undefined, JSON.stringify(flags))
    assert.equal(w.scene.children.length, 0, '巡守旗沒有模型前什麼都不擺')
    assert.deepEqual(w.props.state(), { seal: false, stones: 0 })
  }
})

test('seal：用地圖散石的幾何與材質堆 9 顆，畫質切換跟著換高低模', () => {
  const w = world({ s01_ditch: 'seal' })
  w.props.sync()
  const g = w.group()
  assert.ok(g && g.visible)
  assert.equal(g.children.length, 9)
  for (const m of g.children) {
    assert.ok(w.R.some((r) => r.im.geometry === m.geometry && r.im.material === m.material), '沿用地圖散石，不另拼形狀')
    assert.equal(m.castShadow, true)
  }
  for (const r of w.R) r.im.geometry = r.high
  w.props.sync()
  for (const m of g.children) assert.ok(w.R.some((r) => r.high === m.geometry))
  // 遠了就不畫
  w.me.at = [SEAL.x + 400, SEAL.y]
  w.props.sync()
  assert.equal(g.visible, false)
  assert.equal(w.props.blocks(SEAL.x, SEAL.y, 1), false, '看不到就不擋')
})

test('地圖散石還沒建好時先略過，建好後下一次檢查補上', () => {
  const scene = new T.Scene()
  let R = []
  const props = mountChoiceProps({ THREE: T, scene, E, ground: () => 1, rocks: () => R, where: () => [SEAL.x, SEAL.y - 8], flags: () => ({ s01_ditch: 'seal' }) })
  props.sync()
  assert.equal(scene.children.length, 0)
  R = rocks()
  props.sync()
  assert.equal(scene.children.length, 1)
})

test('只擋自己：從外面走不進石頭；剛封好時站在石頭裡只准往外走；站得比石頭高不擋', () => {
  const cols = [{ x: 10, y: 10, r: 0.7, top: 1.5 }]
  let at = [12, 10]
  const blocks = makeBlocker(cols, () => at)
  assert.equal(blocks(10.9, 10, 1), true, '往裡走')
  assert.equal(blocks(12.2, 10, 1), false, '外面走動')
  at = [10.3, 10]
  assert.equal(blocks(10.5, 10, 1), false, '在石頭裡往外走')
  assert.equal(blocks(10.1, 10, 1), true, '在石頭裡再往中心走')
  at = [12, 10]
  assert.equal(blocks(10.9, 10, 1.3), false, '腳已經在石頭頂附近')
  // 掛上的石堆：最大那顆擋路，keep 的角色同一個位置不擋
  const A = world({ s01_ditch: 'seal' }, [SEAL.x - 3, SEAL.y])
  const B = world({ s01_ditch: 'keep' }, [SEAL.x - 3, SEAL.y])
  A.props.sync()
  B.props.sync()
  const big = sealLayout().reduce((a, b) => (b.size > a.size ? b : a))
  A.me.at = B.me.at = [big.x - 1.5 * Math.cos(SEAL.dir), big.y - 1.5 * Math.sin(SEAL.dir)]
  assert.equal(A.props.blocks(big.x, big.y, 1), true)
  assert.equal(B.props.blocks(big.x, big.y, 1), false)
})

test('兩個玩家各看各的：A 的存檔選 seal、B 選 keep，同一個位置只有 A 有石頭', () => {
  const store = disk()
  const save = (cid, ditch) =>
    store.setItem('rc_side_' + cid, JSON.stringify({ version: VERSION, quests: { s01: { state: 'done', step: 0, count: 0 } }, flags: { s01_ditch: ditch } }))
  save('A', 'seal')
  save('B', 'keep')
  const mount = (cid) => {
    const side = createSideQuests(data, { key: 'rc_side_' + cid, storage: store })
    const scene = new T.Scene()
    const props = mountChoiceProps({ THREE: T, scene, E, ground: () => 1, rocks: rocks, where: () => [SEAL.x, SEAL.y - 5], flags: () => side.flags() })
    props.sync()
    return { scene, props, side }
  }
  const a = mount('A'),
    b = mount('B'),
    c = mount('C') // 沒做這條支線的角色
  assert.deepEqual(a.props.state(), { seal: true, stones: 9 })
  assert.deepEqual(b.props.state(), { seal: false, stones: 0 })
  assert.deepEqual(c.props.state(), { seal: false, stones: 0 })
  // 換角：同一個畫面先卸掉 A，再掛 C → 石頭跟著拿掉
  a.props.destroy()
  assert.equal(a.scene.children.length, 0)
  // 讀檔：A 重新開頁，石頭照樣在
  assert.deepEqual(mount('A').props.state(), { seal: true, stones: 9 })
})

test('接線：自己的 tryMove 才查 __sideCol、side_game 卸載時拿掉；不碰共用碰撞與連線', () => {
  const move = html.slice(html.indexOf('function tryMove('), html.indexOf('function tryMove(') + 2400)
  assert.match(move, /window\.__sideCol\?\.\(nx,ny,foot\)/)
  assert.match(html, /mobs:\(\)=>MOBS,rocks:\(\)=>rockLevels,/)
  assert.equal(html.match(/__sideCol/g).length, 2, '只有 tryMove 一處呼叫（另一處是註解）')
  const game = readFileSync(new URL('./side_game.mjs', import.meta.url), 'utf8')
  assert.match(game, /props\.destroy\(\)/)
  assert.match(game, /if \(globalThis\.__sideCol === propsBlock\) delete globalThis\.__sideCol/)
  assert.doesNotMatch(src, /colCircle|addCol|COLS|RCMP|__mp|send\(/)
})
