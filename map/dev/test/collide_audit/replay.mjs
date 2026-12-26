// 47d96111 的局部重現。以原始目標向量加偏角，避免角度四捨五入改變滑動方向。
import { w, P, geometry, reset, depth, dt } from './physics.mjs'
import { settle } from '../../tools/collide/reach.mjs'

// 起點、原始腳高、目標、[動作、偏轉格數]。一格偏轉 0.06 弧度。
const cases = [
  ['攀繩上木架二', 456, 916.5, 74.81522338867188, 455.04, 918.18, [['跳走', 5], ['跑跳', -1]]],
  ['攀繩上木架一', 456, 916.5, 74.81522338867188, 454.91, 914.8, [['跳走', -7], ['跑跳', 6]]],
  ['攀繩下木架', 455, 883, 14.943659973144515, 454.08, 884.61, [['走', 4]]],
  ['DK2', 838.5, 849.5, 4.06874308586119, 839.66, 848.41, [['走', 3], ['跳走', 13], ['跑跳', -2]]],
  ['藥草屋門柱', 518, 205, 6.348679828643799, 517.5, 206.58, [['跑跳', 8]]],
  ['民居一', 517, 190, 6.22216272354126, 517.09, 188.15, [['跳走', -13], ['跑跳', -9]]],
  ['民居二', 554.5, 310, 6.253699588775635, 554.36, 308.53, [['跳走', -6], ['跑跳', -14]]],
  ['民居三', 528.5, 265, 6.277102661132813, 527.51, 267.02, [['跑', 10], ['跑跳', 10]]],
  ['A14 門前', 601.5, 287, 6.227163276672363, 601.48, 289.18, [['跳走', -1], ['跑跳', 0]]],
  ['惠斯崖', 327, 899, 72.81320190429688, 327, 898, [['走', 0], ['翻滾', 0]]],
]
function jump() {
  P.vy = 6.2
  P.onG = false
}
function advance(angle, distance, roll = false) {
  const dx = Math.cos(angle) * distance, dy = Math.sin(angle) * distance
  if (roll) w.tryMoveSwept(P.X + dx, P.Y + dy)
  else w.walkSlide(dx, dy, dt)
  w.gravity(dt)
}
const travel = i => w.rollTravel(Math.min(1, i * dt / .56))
const filter = process.argv[2] || ''
const selected = cases.filter(([name]) => name.includes(filter))
if (!selected.length) throw Error('找不到指定地點')
for (const [name, x, y, h, a, b, moves] of selected) {
  const near = await geometry([x - 6, y - 6, x + 6, y + 6])
  if (!near.items.length) throw Error(name + ' 未載入模型')
  for (const [mode, k] of moves) {
    const angle = name === '惠斯崖' ? 270 * Math.PI / 180 : Math.atan2(b - y, a - x) + k * .06
    function run(measure) {
      reset(x, y, h)
      settle(w, h)
      if (mode.includes('跳')) jump()
      let peak = { cm: 0 }
      for (let i = 0; i < 44; i++) {
        const roll = mode === '翻滾'
        const distance = roll ? (travel(i + 1) - travel(i)) * 4.34 : dt * (mode.includes('跑') ? 9.936 : 5.04)
        advance(angle, distance, roll)
        if (measure) {
          const cm = depth(near)
          if (cm > peak.cm) peak = { cm, frame: i + 1, x: P.X, y: P.Y, feet: P.y, model: near.items[near.hit]?.key }
        }
      }
      for (let i = 0; i < 35; i++) w.gravity(dt)
      return peak
    }
    const peak = run(true), rest = [P.X, P.Y, P.y]
    // 每個方向都從同一段輸入重播，不能累積上次逃脫的位移。
    function escape(withJump) {
      let best = 0
      for (let j = 0; j < 24; j++) {
        run(false)
        if (withJump && P.onG) jump()
        for (let i = 0; i < 90; i++) advance(j * Math.PI / 12, .084)
        best = Math.max(best, Math.hypot(P.X - rest[0], P.Y - rest[1]))
      }
      return best
    }
    console.log(JSON.stringify({ name, mode, start: [x, y, h], degrees: angle * 180 / Math.PI,
      peak, over: peak.cm > 8, rest, walkExitM: escape(false), jumpExitM: escape(true) }))
  }
}
