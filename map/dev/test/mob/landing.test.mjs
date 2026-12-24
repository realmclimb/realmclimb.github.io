// 高處落下時，碰撞體和腳下支撐必須一致。採用正式的高度查詢與網格取樣。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const src=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const section=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)))
const solve=(shape,feet,x=0,y=0)=>{
 const floor=runInNewContext(section('function mcolAt(', '// noMob：')+
  section('function heroFloor(', '// 一次只試一個小步')+';({heroFloor,landingFloor})',{
   treeHit:()=>false,P:{y:feet},walkTop:()=>0,gridH:()=>0,CELL:8,PR:.35,STEP:.6,COLS:{get:()=>[shape]}
  })
 return floor.landingFloor(x,y,feet,floor.heroFloor(x,y,feet+.05))
}
test('屋簷邊緣：從上面踩到側邊探點有支撐，超過跨階高度不能爬上去',()=>{
 const mesh={mesh:true,X:0,Y:0,cr:1,sr:0,k:1,sx:.4,sy:4,sz:.4,ky:1,base:0,g:{nx:1,nz:1,K:1,d:[180,255]}}
 assert.equal(solve(mesh,4.2,.28),4)
 assert.equal(solve(mesh,3.9,.28),4)
 assert.equal(solve(mesh,3.3,.28),0)
 assert.equal(solve({...mesh,sy:1},.8,.28),0)
 assert.equal(solve(mesh,4.2,.62),0)   // 探點離身體中心 40 公分，屋簷邊緣在 20 公分處：再外面就沒有支撐
})
test('柱頂與橋欄可接住落腳，但不能平地爬上，樹不提供踏點',()=>{
 for(const shape of [{circle:true,r:.4},{hl:.3,hw:.3,c:1,s:0,bot:1.5}]){
  const c={...shape,x:0,y:0,top:2}
  assert.equal(solve(c,2.4,.5),2)
  assert.equal(solve(c,2,.5),2)
  assert.equal(solve(c,1.9,.5),0)
  assert.equal(solve(c,3,.8),0)
  assert.equal(solve({...c,tree:true},3,.5),0)
 }
})
test('原有實心矮階仍可上，從旁邊不能踏上高牆',()=>{
 const box={x:0,y:0,hl:1,hw:1,c:1,s:0,top:.4}
 assert.equal(solve(box,0),.4)
 assert.equal(solve({...box,top:3},0),0)
})

test('從樹幹旁滑落，在變寬的樹根上停下，離開根部後可以繼續下降',()=>{
 const hit=(c,x,y,h,lo=.05,hi=1.8)=>x<1&&h+lo<.64&&h+hi>=0
 const land=runInNewContext(section('function treeLanding(', 'function landingFloor(')+';treeLanding',{treeHit:hit})
 const foot=land({},.8,0,0,6)
 assert.ok(foot>=.59&&foot<.592)
 assert.equal(hit({},.8,0,foot),false)
 assert.equal(land({},1.1,0,0,foot),0)
})
