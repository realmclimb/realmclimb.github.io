// 跑正式 walkTop、heroFloor 和 tryMove，保留橋下通道與正常跨階。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const part=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)))
const east={x:691,y:592,c:-1,s:0,hl:9,hw:2.2,ta:10.627,tb:12.0714,th:.5}
function world(w,ground,x,y,h=ground){
 const P={X:x,Y:y,y:h,onG:true,vy:0,swim:false}
 const code=part('function walkNear(','// ===================== 物件')+
   part('function heroFloor(','// 格網、樹幹、膠囊共用接觸取樣')+
   ';({P,tryMove,heroFloor,ceiling:typeof deckCeiling==="function"?deckCeiling:null})'
 return runInNewContext(code,{
   P,WALK:[w],PLAZA:[],CELL:8,COLS:new Map(),gridH:()=>ground,L:(a,b,t)=>a+(b-a)*t,
   PR:.35,STEP:.6,BODY:1.55,MAXRISE:1,SW_D:1.078,waterAt:()=>-1,
   window:{},blocked:()=>false,treeBlocked:()=>false,mobBlockHero:()=>false
 })
}
test('燈房東坡側面不能走進板身，兩端仍可沿坡連走',()=>{
 const side=world(east,9.63,692,589.76)
 assert.equal(side.tryMove(692,589.86),false)
 const {P,tryMove,heroFloor}=world(east,10.577,700.1,592)
 for(const dir of [-1,1])for(let i=0;i<181;i++){
   assert.ok(tryMove(P.X+dir*.1,592))
   P.y=heroFloor(P.X,P.Y,P.y+.05)
   if(i===180)assert.ok(Math.abs(P.y-(dir===-1?east.tb:10.577))<.002)
 }
})
test('斜向棧道含板厚，橋下淨高足夠才可穿過，跳起不能穿板',()=>{
 const c=Math.SQRT1_2
 const deck={...east,x:40,y:40,c,s:c,ta:12,tb:12}
 for(const [feet,ok] of [[10,false],[9.8,true],[11.5,true]]){
   const w=world(deck,feet,40-2.23*c,40+2.23*c)
   assert.equal(w.tryMove(40-2.15*c,40+2.15*c),ok)
   if(feet===9.8)assert.equal(w.ceiling(40,40,feet),11.5)
 }
})
test('游泳貼岸可上原本可登的碼頭，頭頂有低板時不可鑽入',()=>{
 for(const [h,allowed] of [[1,true],[1.7,false]]){
  const w=world({...east,ta:h,tb:h},-2,692,589.76,0)
  w.P.swim=true
  assert.equal(w.tryMove(692,589.86),allowed)
 }
})
