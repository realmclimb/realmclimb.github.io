// 對指定領地加密到 25 cm。用正式獸身朝向測試，另外分辨單一樹根邊緣與多物件夾縫。
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {loadWorld} from './world.mjs'
import * as contact from '../../animation/mob_surface.mjs'

const map=fileURLToPath(new URL('../../../',import.meta.url))
const base=process.argv[2]
if(base)assert.match(base,/^[0-9a-f]{7,40}$/)
const html=base?execFileSync('git',['show',base+':map/index.html'],{cwd:map,encoding:'utf8',maxBuffer:1e7}):undefined
process.on('unhandledRejection',()=>{}) // 與普查相同的離線場景
const w=await loadWorld({map,html})
w.prepare(contact)
const trunks=[...new Set([...w.COLS.values()].flat())].filter(c=>c.tree)
const ring=Array.from({length:16},(_,i)=>[.2*Math.sin(i*Math.PI/8),.2*Math.cos(i*Math.PI/8)])
let zones=0
for(const [sp,X,Y,,r] of w.SPAWN){
  if(!['wolf,200,650','deer,360,460','porc,480,650'].includes([sp,X,Y].join(',')))continue
  zones++
  const m={sp,spec:w.SPEC[sp],X,Y,cover:true}
  const local=trunks.filter(c=>Math.hypot(c.x-X,c.y-Y)<r+c.r+w.PR+.2)
  let free=0,miss4=0,miss16=0,single=0,multiple=0,open=0
  const examples=[]
  for(let i=-4*r;i<=4*r;i++)for(let j=-4*r;j<=4*r;j++){
    if(i*i+j*j>16*r*r)continue
    const x=X+i/4,y=Y+j/4,h=w.walkTop(x,y,99)
    if(w.blocked(x,y,h,true))continue
    free++
    const ok=k=>w.mobFree(x,y,m,k*Math.PI/16,h)
    if([0,4,8,12].some(ok))continue
    miss4++
    if([2,6,10,14,1,3,5,7,9,11,13,15].some(ok))continue
    miss16++
    const near=local.filter(c=>ring.some(([a,b])=>w.treeHit(c,x+a,y+b,h)))
    if(near.length===1)single++
    else if(near.length>1)multiple++
    else open++
    if(near.length!==1&&examples.length<6)examples.push([x,y,near.length])
  }
  console.log({sp,free,miss4,miss16,single,multiple,open,examples})
  if(!base)assert.equal(multiple+open,0,sp+' 仍有夾縫或空地站不下')
}
assert.equal(zones,3)
process.exit(0)
