import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
function part(a,b) {
  const i = html.indexOf(a), j = html.indexOf(b,i)
  assert.ok(i>=0 && j>i,a)
  return html.slice(i,j)
}
function world() {
  return runInNewContext([
    part('const WALK=[];const PLAZA','function walkNear('),
    part('const plantWalls=', 'const TREE_T='),
    part('const S1T=',',s1M=')+';',
    part('const TCN=', 'const treeGeo='),
    'let seed;function rnd(){return (seed=seed*16807%2147483647)/2147483647}',
    '({WALK,COLS,TREES,treeSites,wallBox,indexPlantSurfaces,plantOnDeck,plantTree,placeTrees,meadowBlocked})'
  ].join('\n'), {atob,inFootG:()=>false,gridH:()=>5,okSpot:()=>5,regionIdx:()=>5})
}
const deck={x:620.2,y:592,c:-1,s:0,hl:1.8,hw:2.8}
test('燈房延伸段與諾德斜牆：樹幹跨邊也移除，不留空氣牆',()=>{
  const w=world()
  w.WALK.push(deck,{x:716.15543,y:820.42376,c:-.967146,s:-.254221,hl:4.31846,hw:2})
  w.indexPlantSurfaces()
  assert.equal(w.plantOnDeck(717.72285,817.96176,0),false)
  w.plantTree({t:'oak',x:620.77709,y:592.00363,h:11.56,s:9.915,r:2.5057})
  w.plantTree({t:'birch',x:717.72285,y:817.96176,h:5.801,s:10.066,r:2.88765})
  assert.equal(w.TREES.length,0)
  assert.equal(w.COLS.size,0)
  assert.equal(w.treeSites.length,2)
})
test('斜向石牆、跨格草葉、牆角外的空地、撤除的佔位甲板',()=>{
  const w=world()
  w.WALK.push(deck)
  w.wallBox(8,8,Math.PI/4,8,1,20)
  w.indexPlantSurfaces()
  assert.equal(w.plantOnDeck(13,13,.3),true)
  assert.equal(w.plantOnDeck(13,3,.3),false)
  assert.equal(w.meadowBlocked(620,591,.2),true)
  assert.equal(w.plantOnDeck(622.6,595.4,.7),false)
  w.WALK.pop()
  w.indexPlantSurfaces()
  assert.equal(w.meadowBlocked(620,591,.2),false)
})
test('整批造林跳過第一棵，保留名額、亂數與其餘樹的完整參數',()=>{
  const grow=surface=>{
    const w=world()
    if(surface)w.WALK.push(surface)
    w.indexPlantSurfaces()
    w.placeTrees()
    return JSON.parse(JSON.stringify(w.TREES))
  }
  const original=grow(),{x,y}=original[0]
  const remaining=grow({x,y,hl:.1,hw:.1,c:1,s:0})
  assert.ok(remaining.length<original.length && remaining.length>1600)
  const coords=new Set(remaining.map(t=>[t.x,t.y].join(',')))
  assert.ok(!coords.has([x,y].join(',')))
  assert.deepEqual(remaining,original.filter(t=>coords.has([t.x,t.y].join(','))))
})
test('近景草的城內和野外分支都避開延伸段，遠景草沿用板面遮罩',()=>{
  const w=world()
  w.WALK.push(deck)
  w.indexPlantSurfaces()
  const loop=part('const hx=hash(i,j),hy=hash(j*1.7,i*.3)','o3.position.set(x-600,h-.03')
  for(const ri of [0,5]){
    const accepted=runInNewContext(`
      const hits=[],j=592,st=1,grassX=620,grassY=592,RAD=50
      for(const i of [620,622,623]){${loop};hits.push(i)}
      hits.join(',')
    `,{...w,hash:()=>0,RG:[ri],gk:()=>0,AW:[0,0,0,0],G:[0],Q:{},TOWNS:true,
        blocked:()=>false,townQ:(x,y,k)=>k===1?255:0,inFootG:()=>false,gridH:()=>5,waterAt:()=>0})
    assert.equal(accepted,'623')
  }
  assert.match(html,/inFootG:meadowBlocked/)
})
