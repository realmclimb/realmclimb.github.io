// 每條射線只記第一次超標，保留起點和實際碰撞位置，輸出至 stdout。
import { w, P, geometry, reset, depth, dt, read } from './physics.mjs'
const starts = JSON.parse(read('starts.json'))
if (starts.length !== 10344) throw Error('起點清單不完整')
const near = await geometry([260, 818, 825, 977], key => key === '惠斯崖')
if (!near.items.length) throw Error('未載入惠斯崖')
const retry = process.argv.includes('--failed')
const key = (x, y, h, degrees) => [x, y, h, degrees].join(',')
const previous = new Set()
if (retry) {
  const rows = read('failed-47d96111.csv').trim().split(/\r?\n/).slice(1)
  for (const row of rows) previous.add(key(...row.split(',').map(Number)))
  if (previous.size !== 922) throw Error('基準超標資料不完整')
}
let count = 0, affected = 0, total = 0
console.log('start_x,start_y,start_h,degrees,frame,hit_x,hit_y,feet_h,depth_cm')
const [part, parts] = (process.argv[process.argv.indexOf('--part') + 1] || '').split('/').map(Number)   // --part 3/16：只跑第 3 份（從 0 起），給 accept.mjs 分工
for (const [index, [x, y, h]] of starts.entries()) {
  if (parts && index % parts !== part) continue
  let failed = false
  for (let degrees = 10; degrees < 360; degrees += 20) {
    if (retry && !previous.has(key(x, y, h, degrees))) continue
    const angle = degrees * Math.PI / 180
    const dx = Math.cos(angle) * .084, dy = Math.sin(angle) * .084
    reset(x, y, h)
    total++
    for (let frame = 1; frame <= 32; frame++) {
      w.walkSlide(dx, dy, dt)
      w.gravity(dt)
      const cm = depth(near)
      if (cm > 8) {
        console.log([x, y, h, degrees, frame, P.X, P.Y, P.y, cm].join(','))
        count++
        failed = true
        break
      }
    }
  }
  if (failed) affected++
}
if (retry && !parts && total !== previous.size) throw Error('基準方向與起點不符')
console.error({ 起點: retry ? new Set([...previous].map(k => k.slice(0, k.lastIndexOf(',')))).size : starts.length, 方向總數: total, 超標起點: affected, 超標方向: count })
