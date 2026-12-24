import * as B from '../../render/bridge_base.mjs'
const check=(x,m)=>{if(!x)throw Error(m)}
for(const step of [.16,.6]){
 const S=new B.Shape(),top=s=>3+.15*s,n=Math.max(2,Math.round(7/step))
 B.rampway(S,()=>0,{at:[600,550],dir:[1,0],len:7,half:2,top,ground:()=>0,step})
 for(let i=0;i<=n;i++)for(const side of [-1,1]){
  const x=7*i/n
  let count=0
  for(let j=0;j<S.pos.length;j+=3)
   if(Math.abs(S.pos[j]-x)<1e-6&&Math.abs(S.pos[j+2]-side*2.02)<1e-6&&Math.abs(S.pos[j+1]-top(x)-.012)<1e-6)count++
  check(count===2,'open ramp seam')
 }
}
const item=()=>({dispose(){},color:{setHex(){}}})
const T={TextureLoader:class{async loadAsync(){return item()}},LOD:class{
 position={set(){}}
 levels=[]
 addLevel(object,distance){this.levels.push({object,distance})}
},Group:class{}}
const plan={at:[552,852,5],reach:26,ends:[],piers:[],ramps:[]}
const options={material:item,quality:()=>'low'}
const saved=globalThis.fetch
globalThis.fetch=async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(256*130)})
try{
 const attached=new Set(),scene={add(o){attached.add(o);o.parent=this},remove(o){attached.delete(o)}}
 let failed=false
 try{await B.createBridgeBases(T,scene,[plan,{...plan,piers:null}],options)}catch{failed=true}
 check(failed&&!attached.size,'partial model')
 const list=await B.createBridgeBases(T,scene,[plan],options)
 const far=list[0].levels[1]
 check(far.distance===50,'low')
 for(const [tier,range] of Object.entries({mid:40,high:65,ultra:95,extreme:130})){
  const old=far.distance;B.setBridgeQuality(list,tier)
  check(far.distance>old&&far.distance===plan.reach+range,'quality switch')
 }
}finally{globalThis.fetch=saved}
