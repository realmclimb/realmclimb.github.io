// NODE_PATH 指向 three r128 的 node_modules。使用正式模型、貼皮與未改的兩個片段。
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {THREE as T,probe} from '../mob/stage.mjs'
import {crocMotion,bites} from '../../game/croc_motion.mjs'
const file=p=>new URL('../../../'+p,import.meta.url)
const read=p=>JSON.parse(readFileSync(file(p)))
const decoder=createRequire(import.meta.url)(file('cc/meshopt_decoder.js').pathname)
await decoder.ready
const j=read('g/croc.json')
j.buffers[0].uri='data:application/octet-stream;base64,'+readFileSync(file('g/croc.bin')).toString('base64')
for(const k of ['images','materials','textures'])delete j[k]
delete j.meshes[0].primitives[0].material
const {scene}=await new Promise((ok,no)=>new T.GLTFLoader().setMeshoptDecoder(decoder).parse(JSON.stringify(j),'',ok,no))
const clips=Object.fromEntries(Object.entries(read('c/croc.json')).map(([id,c])=>[id,T.AnimationClip.parse(c)]))
function run(old,mode){
 const g=new T.Group(),model=T.SkeletonUtils.clone(scene),box=new T.Box3().setFromObject(model)
 g.scale.setScalar(3.4/(box.max.z-box.min.z));model.position.y=-box.min.y;g.add(model)
 const rig=!old&&crocMotion(T,g,clips),mix=new T.AnimationMixer(model)
 const base=mix.clipAction(clips[mode==='idle'?'croc_idle':'croc_walk'])
 if(old)base.play()
 const {names,vertex,bones,bone,skin}=probe({g})
 const feet=['frontL','frontR','rearL','rearR'].map(s=>{
   const re=new RegExp('^'+s.slice(0,-1)+'(Foot|Toe|Horselink).*'+s.at(-1)+'$')
   return names.flatMap((n,i)=>re.test(n)?[i]:[])
 })
 const joints=bones.filter(b=>/^(front|rear)(Upr|Lwr|Horselink)/.test(b.name))
 const trunk=[bone('hips'),bone('chest')]
 const lows=[],ticks=[0,0,0,0],down=[]
 let slip=0,air=0,tap=0,turn=0,deep=0,jolt=0,prev,q,last,prior,steps=0
 const floor=(x,z)=>mode==='slope'?.10*z:0
 const dt=1/60
 for(let i=0;i<=240;i++){
   const t=i*dt
   const speed=({walk:.4315,trot:1.16,slope:.6,water:.64,turn:0,quick:0})[mode]||0
   const w=mode==='turn'?.65:mode==='quick'?1.55:0
   const water=mode==='water'?.8*Math.sin(Math.PI*t/4)**2:mode==='croc_lunge'?.85:0
   const action=mode in bites||['light','heavy','dead'].includes(mode)?mode:''
   g.rotation.y=w*t
   g.position.z=speed*t
   g.position.y=floor(0,g.position.z)
   if(old){base.timeScale=speed?speed/.4315:1;mix.update(dt);g.updateMatrixWorld(true)}
   else rig.update(dt,floor,water,action,t)
   const f=feet.map(pad=>pad.map(n=>{const p=vertex(n);p.y-=floor(p.x,p.z);return p}))
   const low=f.map(p=>Math.min(...p.map(v=>v.y)))
   const h=trunk.map(b=>b.matrixWorld.elements[13])
   const active=water<.30
   if(i>1&&active){
     jolt=Math.max(jolt,...h.map((v,k)=>Math.abs(v-2*last[k]+prior[k])))
     if(Math.min(...low)>.012)air++
     deep=Math.min(deep,...low)
     joints.forEach((b,k)=>{const a=b.quaternion.angleTo(q[k])*180/Math.PI;if(a>32&&a>turn)console.log(mode,i,b.name,a);turn=Math.max(turn,a)})
     f.forEach((pad,k)=>{
       const on=low[k]<.012
       if(down[k]!==on){if(i>6&&ticks[k]<4)tap++;ticks[k]=0;if(on)steps++}
       down[k]=on;ticks[k]++
       let n=0,sum=0
       pad.forEach((v,a)=>{const u=prev[k][a];if(v.y<.012&&u.y<.012){sum+=Math.hypot(u.x-v.x,u.z-v.z);n++}})
       if(n>3)slip=Math.max(slip,sum/n)
     })
   }
   prev=f;q=joints.map(b=>b.quaternion.clone());prior=last;last=h
 }
 return [slip*1000,air,tap,turn,deep*1000,jolt*1000,steps].map(x=>+x.toFixed(2))
}
console.log('60 Hz｜滑移毫米、無支撐格、急點地、轉角度、最低毫米、胸髖二階差毫米、落腳數')
for(const mode of ['idle','walk','trot','turn','quick','slope','water','light','heavy','croc_snap','croc_lunge','dead']){
 const old=['idle','walk','turn','slope'].includes(mode)?run(true,mode):null
 const result=run(false,mode)
 console.log(mode,old?.join(' ')||'', '→',result.join(' '))
 if(result[0]>10||result[1]||result[2]||result[3]>35||result[5]>20)process.exitCode=1
}
