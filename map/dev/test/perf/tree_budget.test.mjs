import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const code=html.slice(html.indexOf('const treeRanks='),html.indexOf('function updTrees()'))
const presets=html.slice(html.indexOf('const QUAL='),html.indexOf("if(trim188==='plants')"))
const QUAL=Function('renderer',presets+';return QUAL')({capabilities:{maxTextureSize:4096}})
const run=Function('QUAL','Q','TREES','trim188',`
 const S1T={fir:'FR'}
 ${code}
 budgetTrees(0,0,3)
 return [closeTree,nearTree,coverScale]
`).bind(null,QUAL)
const forest=Array.from({length:320},(_,i)=>({x:Math.sqrt(i+1)*4,y:0,h:0,s:12,t:'fir'}))
const outer=d=>d+Math.min(7,d*.115)
for(const tier of ['high','ultra','extreme']){
 const Q=QUAL[tier]
 test(tier+' 淡出也占名額，先畫近樹，遍歷順序無關',()=>{
  const result=run(Q,forest)
  assert.deepEqual(run(Q,[...forest].reverse()),result)
  const [a,b,k]=result
  // 超高、極限的樹冠另有獨立葉片（leaves.mjs），最細外殼只留給貼近的幾棵
  assert.ok(a>(Q.plus?5:10) && a*1.115<b*.885 && k>=.55 && k<1)
  for(const [i,r] of [a,b].entries()){
   const next=forest[Q.treeSlots[i]].x
   assert.ok(outer(r)<next && outer(r)>next-2e-6)
  }
 })
 test(tier+' 疏林不犧牲距離，非分級樹及高空俯瞰不搶名額',()=>{
  for(const trees of [forest.slice(0,4),forest.map(e=>({...e,t:'dead'})),forest.map(e=>({...e,h:-300}))])
   assert.deepEqual(run(Q,trees),[Q.close,Q.near,1])
  assert.deepEqual(run(Q,forest,'plants'),[Q.close,Q.near,1])
 })
}
test('低、中沿用原有樹距',()=>{
 for(const q of [QUAL.low,QUAL.mid])assert.deepEqual(run(q,forest),[q.close,q.near,1])
})
test('迷斯林五檔每平方米候選草叢遞增，密林高模名額與地被距離分層',()=>{
 const tiers=[QUAL.low,QUAL.mid,QUAL.high,QUAL.ultra,QUAL.extreme]
 const density=q=>(q.undergrowth??.25)/(q.spacing??(q.hq?.49:.62))**2
 for(let i=1;i<tiers.length;i++){
  const [a,b]=tiers.slice(i-1,i+1)
  assert.ok(density(a)<density(b))
  if(a.treeSlots)assert.ok(a.treeSlots[1]<b.treeSlots[1] && (b.plus&&!a.plus || a.treeSlots[0]<b.treeSlots[0]))
  const ka=run(a,forest)[2],kb=run(b,forest)[2]
  assert.ok(a.cv.every((r,j)=>r*ka<b.cv[j]*kb))
 }
})
