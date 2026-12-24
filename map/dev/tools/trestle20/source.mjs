// node source.mjs Rigging.json plans.json <pier index> > input.json
import {trestle,Shape,scene3} from '../../render/bridge_base.mjs'
import {readFileSync} from 'node:fs'
const read=n=>JSON.parse(readFileSync(process.argv[n]))
const rig=read(2),id=+process.argv[4],p=read(3).flat()[id]
const [x,y]=p.at,[u,v]=p.u
const leg=(a,b)=>p.legs[+(u*(b-y)-v*(a-x)>0)]
const s=new Shape()
trestle(s,new Shape(),{...p,ground:(...q)=>leg(...q).g,wet:(...q)=>leg(...q).wetAt,fine:true})
const origin=scene3(x,y,p.under-4.367827306985846)
for(let k=0;k<s.pos.length;k+=3){
 const dx=s.pos[k]-origin[0],dz=s.pos[k+2]-origin[2]
 s.pos[k]=dx*u-dz*v
 s.pos[k+1]-=origin[1]
 s.pos[k+2]=dx*v+dz*u
}
const parts=[]
let start=0
function add(name,n){parts.push([name,start,n]);start+=n}
// Connected strips end at each log cap or waterline UV split.
function strip(){
 let end=start
 for(let i=0;i<s.idx.length;i+=3){
  const a=s.idx[i]
  if(a<start)continue
  if(a>end)break
  end=Math.max(end,a,s.idx[i+1],s.idx[i+2])
 }
 return end-start+1
}
for(let i=0;i<2;i++){
 const base=start
 start+=strip()
 if(s.uv[start*2+1]>.5)start+=strip()
 parts.push(['pile',base,start-base])
 add('collar',30)
}
add('cap',208)
for(let i=0;i<4;i++){add('plate',48);add('bolt',22);add('bolt',22)}
if(p.room>1.1)for(let i=0;i<2;i++)add('brace',64)
function tie(){
 add('tie',144)
 for(let i=0;i<2;i++){add('plate',48);add('bolt',22)}
}
if(p.room>1.9)tie()
for(let j=0;j<p.tiers;j++){
 tie()
 for(let i=0;i<2;i++)add('diagonal',strip())
 for(let i=0;i<7;i++)add('binding',119)
}
if(start!==s.n)throw Error([id,start,s.n,JSON.stringify(parts)])
console.log(JSON.stringify({...s,id,p,parts,lay:rig.lay0,hitch:rig.hitch0}))
