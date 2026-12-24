// 12-23 沼背獸登場的鏡頭從主角身後移到河面，中間隔著坡頂。直線移動會從地底穿過，畫面變成一片灰。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
const src = html.match(/function camArc\([\s\S]*?return a\}/)?.[0]
const vec = (x, y, z) => ({ x, y, z, lerp(b, e) { for (const k of 'xyz') this[k] += (b[k] - this[k]) * e; return this } })
const camArc = new Function('return ' + src)()
// 玩家在高地（地面 10 m），坡頂 14 m，河面 5 m
const hill = X => (X < 705 ? 5 : X < 709 ? 5 + (X - 705) * 2.25 : X < 712 ? 14 : X < 716 ? 14 - (X - 712) : 10)
const path = ground => Array.from({ length: 41 }, (_, i) => {
  const e = i / 40, p = camArc(vec(120, 12.4, 0), vec(100, 7, 6), e, ground)
  return { e, y: p.y, clear: p.y - ground(p.x + 600, 550 - p.z) }
})
test('鏡頭越過坡頂時離地至少半公尺，頭尾仍落在原本的機位', () => {
  const p = path(hill)
  assert.ok(Math.min(...p.slice(1, -1).map(q => q.clear)) > .5, JSON.stringify(p.map(q => +q.clear.toFixed(2))))
  assert.equal(p[0].y, 12.4)
  assert.ok(Math.abs(p.at(-1).y - 7) < 1e-9)
})
test('中間沒有坡時走原本的直線', () => {
  for (const q of path(() => 0)) assert.ok(Math.abs(q.y - (12.4 - 5.4 * q.e)) < 1e-9)
})
test('有固定機位的轉場都走弧線，並且不低於地面', () => {
  assert.match(html, /if\(F\)camArc\(camera\.position,TALKC\.P,e,CINE\.shot==='fall'\?a2CameraFloor:gridH\);else camera\.position\.lerp\(TALKC\.P,e\)/)
  const floor = new Function('gridH','a2Shaft',html.match(/function a2CameraFloor\([\s\S]*?\n}/)[0]+';return a2CameraFloor')
  for(const [height,pen,expected] of [[9,1,9],[2,1,5],[9,0,5]]){
    assert.equal(floor(()=>5,()=>({top:height,pen}))(0,0),expected)
  }
  assert.match(html, /if\(CINE\.shot\|\|F\)camera\.position\.y=Math\.max\(camera\.position\.y,gridH/)
})
