import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import T from 'three'

const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const source=html.slice(html.indexOf('function cliffCable('),html.indexOf('function useRope('))
const lo=15.406630401611356,hi=75.01841430664062
const rp={a:[454,884],b:[455,918]}
const E=(x,y,h)=>new T.Vector3(x-600,h,550-y)
const L=(a,b,t)=>a+(b-a)*t
const SS=(a,b,v)=>T.MathUtils.smoothstep(v,a,b)
// 兩端真實高程。另以坡頂和坡腳之間每公尺的實測高程獨立核對路徑。
const heights=[lo,15.91,16.22,16.52,16.78,17.01,17.24,18.03,18.82,20.58,23.31,26.05,29.48,32.91,35.37,36.86,38.34,38.92,39.5,39.88,40.05,40.22,40.77,41.32,42.95,45.64,48.33,58.34,68.37,73.65,74.18,74.71,74.81,74.91,hi]
function floor(x,y){
  const s=Math.min(34,Math.max(0,y-884)),i=Math.min(33,Math.floor(s))
  return L(heights[i],heights[i+1],s-i)
}
const cable=Function('THREE','E','L','SS','gridH',source+';return cliffCable')(T,E,L,SS,floor)(rp)

test('惠斯崖實際繩路保留原樁，繞過崖唇',()=>{
  assert.ok(cable.line.getPoint(0).distanceTo(E(...rp.a,lo))<1e-8)
  assert.ok(cable.line.getPoint(1).distanceTo(E(...rp.b,hi+1))<1e-8)
  for(let j=0;j<=2000;j++){
    const q=cable.line.getPoint(j/2000)
    assert.ok(q.y>=floor(q.x+600,550-q.z)-.005)
  }
})
for(const up of [true,false])test('60 Hz 端點、時長、連續位移和崖唇淨空 '+(up?'上':'下'),()=>{
  for(const offset of [0,2.5]){
    const [x,y]=up?rp.a:rp.b
    const r={up,fromX:x+offset,fromY:y,distance:offset,dur:(hi-lo)/(up?4:6)+.6}
    const p={X:r.fromX,Y:y,y:floor(x,y)}
    let frame=0
    do{
      const prev=E(p.X,p.Y,p.y)
      r.t=++frame/60
      cable.move(p,r,Math.min(1,r.t/r.dur))
      assert.ok(prev.distanceTo(E(p.X,p.Y,p.y))<.14)
      assert.ok(p.y>=floor(p.X,p.Y)-.005)
    }while(r.t<r.dur)
    assert.equal(frame,up?931:633)
    assert.ok(E(p.X,p.Y,p.y).distanceTo(up?E(...rp.b,hi):E(...rp.a,lo))<1e-8)
  }
})
