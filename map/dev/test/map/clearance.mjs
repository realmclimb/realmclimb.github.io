// 對出生表全部領地加密到 25 cm。用正式獸身朝向測試，另外分辨單一樹根邊緣與多物件夾縫。
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {loadMap} from '../mob/navsim/world.mjs'
import {loadWorld} from './world.mjs'
import * as contact from '../../animation/mob_surface.mjs'

const map=fileURLToPath(new URL('../../../',import.meta.url))
// --measured 讀取 navsim 的骨架量測。前後不等長，16 條軸的正反都要測。
const measured=process.argv.includes('--measured')
const base=process.argv.slice(2).find(a=>a!=='--measured')
const caps=measured?loadMap(fileURLToPath(new URL('../mob/navsim/sites.json.gz',import.meta.url))).caps:{}
if(base)assert.match(base,/^[0-9a-f]{7,40}$/)
const html=base?execFileSync('git',['show',base+':map/index.html'],{cwd:map,encoding:'utf8',maxBuffer:1e7}):undefined
process.on('unhandledRejection',()=>{}) // 與普查相同的離線場景
const w=await loadWorld({map,html})
w.prepare(contact)
// 在副本中只保留一個碰撞物，重試正式 mobFree。單件就擋滿所有方向才算邊緣。
const axes=[0,4,8,12,2,6,10,14,1,3,5,7,9,11,13,15]
const directions=measured?axes.concat(axes.map(k=>k+16)):axes
const fullMask=2**directions.length-1
const fences=new Set(w.FOOT.filter(o=>/^P25[ab]$/.test(o.asset)).map(o=>[o.X,o.Y].join()))
// 只認實際相接的一段牧場石欄。兩道不相接的欄杆仍須報錯。
const ranch=[[371.32,303.47],[372.13,302.92],[373.74,301.82],[375.35,300.72],
             [376.16,300.17],[375.61,299.36],[374.51,297.75],[373.96,296.95]]
function joint(hits){
  if(hits.length<2||hits.some(c=>c[0]!=='rail'))return false
  const ids=hits.map(([,x,y])=>ranch.findIndex(([a,b])=>a===x&&b===y))
  const lo=Math.min(...ids),hi=Math.max(...ids)
  if(lo<0||hi-lo>3)return false
  for(let i=lo;i<hi;i++){
    const [a,b]=ranch[i],[c,d]=ranch[i+1]
    for(let j=0;j<=40;j++){
      const x=a+(c-a)*j/40,y=b+(d-b)*j/40
      if(!w.blocked(x,y,w.gridH(x,y),true))return false
    }
  }
  return true
}
function cause(x,y,m){
  const ok=k=>w.mobFree(x,y,m,k*Math.PI/16,w.walkTop(x,y,99))
  const rows=[],objects=new Set()
  for(const [grid,size] of [[w.COLS,8],[w.rockGrid,16]]){
    const i=Math.floor(x/size),j=Math.floor(y/size)
    for(let a=i-1;a<=i+1;a++)for(let b=j-1;b<=j+1;b++){
      const key=a*1000+b,row=grid.get(key)
      if(!row)continue
      rows.push([grid,key,row])
      for(const c of row)objects.add(c)
    }
  }
  const walkers=w.WALKERS.slice()
  for(const c of walkers)if(Math.hypot(c.X-x,c.Y-y)<5)objects.add(c)
  const isolate=c=>{
    w.WALKERS.length=0
    if(walkers.includes(c))w.WALKERS.push(c)
    for(const [g,k,row] of rows)g.set(k,row.includes(c)?[c]:[])}
  const hits=[]
  try{
    isolate(null)
    assert.ok(directions.some(ok),'無碰撞物仍卡住 '+[x,y])
    for(const c of objects){
      isolate(c)
      const mask=directions.reduce((bits,k)=>ok(k)?bits:bits+2**k,0)
      if(mask)hits.push([c.tree?'tree':c.radius!==undefined?'rock':walkers.includes(c)?'walker':fences.has([c.x,c.y].join())?'rail':'fixed',c.x??c.X,c.y??c.Y,mask])
    }
    return hits
  }finally{w.WALKERS.length=0;w.WALKERS.push(...walkers);for(const [g,k,row] of rows)g.set(k,row)}
}
// 上一輪三區原有的樹根環檢查也照跑。
const trunks=[...new Set([...w.COLS.values()].flat())].filter(c=>c.tree)
const ring=Array.from({length:16},(_,i)=>[.2*Math.sin(i*Math.PI/8),.2*Math.cos(i*Math.PI/8)])
const former={
  'boar,385,215':[[395,221.5],[395.25,221.75],[395.5,221.75],[395.5,222],
    [396.25,220.25],[396.25,220.5],[396.5,220.25],[396.5,220.5]],
  'porc,150,720':[[143.5,719.75]],
  'boar,360,285':[[371.5,302.25],[371.75,302.25],[373,301],[373.25,300.75],[373.25,301],
    [373.25,301.25],[373.5,301],[374.25,299],[374.25,299.25],[374.5,299],[374.5,299.25]],
  'deer,420,455':[[444.25,468.75]]
}
if(measured){
  former['wolf,200,650']=[[203,659.5]]
  former['boar,360,285'].push([371.25,302.25],[371.5,302],[374,299],[374.25,298.75])
  former['deer,420,455'].push([446.5,470.75])
  for(const key of ['wolf','boar','deer'])assert.ok(caps[key]?.W>0&&caps[key]?.F>0)
}
let zones=0,legacy=0,rechecked=0
for(const [sp,X,Y,,r] of w.SPAWN){
  zones++
  const m={sp,spec:w.SPEC[sp],X,Y,cover:true}
  const cap=caps[sp]
  if(cap)m.cb={capW:cap.W,capF:cap.F-cap.W,capB:cap.B}
  // 原地轉身，不能把從巢心到測點的城牆禁入規則算成夾縫。
  const fits=(x,y,h,k)=>{
    m.X=x;m.Y=y
    return w.mobFree(x,y,m,k*Math.PI/16,h)
  }
  const id=[sp,X,Y].join()
  const prior=['wolf,200,650','deer,360,460','porc,480,650'].includes(id)
  if(prior)legacy++
  if(!base)for(const [x,y] of former[id]||[]){
    const h=w.walkTop(x,y,99)
    assert.ok(!w.blocked(x,y,h,true)&&directions.some(k=>fits(x,y,h,k)),[id,x,y].join())
    rechecked++
  }
  let free=0,miss4=0,miss16=0
  const counts={},coarse=[],examples=[]
  for(let i=-4*r;i<=4*r;i++)for(let j=-4*r;j<=4*r;j++){
    if(i*i+j*j>16*r*r)continue
    const x=X+i/4,y=Y+j/4,h=w.walkTop(x,y,99)
    if(w.blocked(x,y,h,true))continue
    free++
    const ok=k=>fits(x,y,h,k)||(measured&&fits(x,y,h,k+16))
    if([0,4,8,12].some(ok))continue
    miss4++
    const whole=i%4===0&&j%4===0
    let type='angle'
    if(!axes.slice(4).some(ok)){
      miss16++
      if(prior&&!base&&!measured)assert.equal(trunks.filter(c=>Math.hypot(c.x-x,c.y-y)<c.r+w.PR+.2&&
        ring.some(([a,b])=>w.treeHit(c,x+a,y+b,h))).length,1,[id,x,y].join())
      const hits=cause(x,y,m)
      const single=hits.find(t=>t[3]===fullMask)
      type=single?.[0]||(joint(hits)?'joint':'gap')
      if(type!=='tree')examples.push([x,y,type,hits])
    }
    counts[type]=(counts[type]||0)+1
    if(whole)coarse.push([x,y,type])
  }
  if(!base)assert.equal(counts.gap||0,0,id+JSON.stringify(examples.filter(p=>p[2]==='gap')))
  console.log(JSON.stringify({sp,X,Y,r,free,miss4,miss16,counts,coarse,examples}))
}
assert.equal(zones,35)
assert.equal(legacy,3)
if(!base)assert.equal(rechecked,measured?35:29)
process.exit(0)
