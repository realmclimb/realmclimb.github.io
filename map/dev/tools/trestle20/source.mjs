// Run from map/. First argument is the approved astra/ropes20 7b263418 Rigging.json.
import {trestle,Shape} from '../../render/bridge_base.mjs'
import {readFileSync} from 'node:fs'
const p={at:[635.125,262],u:[1,0],n:[0,1],under:4.367827306985846,half:3.6,seed:260.44,
 ground:(x,y)=>y<262?-2.348421494792536:-2.239781239860923,wet:()=>.8,fine:true}
const s=new Shape()
trestle(s,new Shape(),p)
s.pos=s.pos.map((q,i)=>q-[35.125,0,288][i%3])
const parts=[]
let start=0
function add(name,n){parts.push([name,start,n]);start+=n}
for(let i=0;i<2;i++){add('pile',i?240:255);add('collar',30)}
add('cap',208)
for(let i=0;i<4;i++){add('plate',48);add('bolt',22);add('bolt',22)}
for(let i=0;i<2;i++)add('brace',64)
add('tie',144)
for(let i=0;i<2;i++){add('plate',48);add('bolt',22)}
if(start!==s.n)throw Error([start,s.n])
console.log(JSON.stringify({...s,parts,lay:JSON.parse(readFileSync(process.argv[2])).lay0}))
