// 沿正式碰撞與可走面檢查通道。距離均為公尺；不用可見模型的外框代替通行判定。
import fs from 'node:fs'
import * as contact from '../../animation/mob_surface.mjs'
export async function inspect(w,out,map){
 w.prepare(contact)
 const path=[],quests=[],homes=[],targets={}
 for(const act of [1,2]){
  const j=JSON.parse(fs.readFileSync(map+'/dev/game/quests_act'+act+'.json'))
  Object.assign(targets,j.targets)
 }
 const open=(x,y)=>!w.blocked(x,y,w.walkTop(x,y,99),true)
 for(const [key,r] of Object.entries(w.ROUTES)){
  for(let i=1;i<r.P.length;i++){
   const [x,y]=r.P[i-1],[a,b]=r.P[i],l=Math.hypot(a-x,b-y),c=(a-x)/l,s=(b-y)/l
   for(let u=0;u<l;u+=.5){
    const X=x+c*u,Y=y+s*u
    let free=0,wide=0
    for(let z=-r.w/2;z<=r.w/2;z+=.25){
     free=open(X-z*s,Y+z*c)?free+.25:0
     wide=Math.max(wide,free)
    }
    path.push([key,X,Y,wide,open(X,Y)])
   }
  }
 }
 for(const [id,t] of Object.entries(targets)){
  if(!Number.isFinite(t.x+t.y))continue
  const r=t.radius||2.5
  let count=0,through=0
  for(let i=0;i<32;i++){
   const ray=d=>open(t.x+Math.cos(i*Math.PI/16)*d,t.y+Math.sin(i*Math.PI/16)*d)
   if(ray(r*.8)){count++;if([1,1.25,1.5].every(f=>ray(r*f)))through++}
  }
  quests.push([id,t.name,t.x,t.y,r,count,through])
 }
 for(const [sp,X,Y,n,r] of w.SPAWN){
  if(!w.SPEC[sp])throw Error(sp)
  const m={sp,spec:w.SPEC[sp],X,Y,cover:true}
  const flags=[]
  for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++){
   if(i*i+j*j>r*r)continue
   const x=X+i,y=Y+j,h=w.walkTop(x,y,99)
   let mask=0
   if(!w.blocked(x,y,h,true)){
    mask=16
    for(let k=0;k<4;k++)if(w.mobFree(x,y,m,k*Math.PI/4,h))mask|=1<<k
   }
   flags.push([i,j,mask])
  }
  homes.push({sp,X,Y,r,width:2*w.mobWidth(m),flags})
 }
 fs.writeFileSync(out+'.json',JSON.stringify({path,quests,homes}))
 console.log('橫切線、目標、領地',path.length,quests.length,homes.length)
 const buf=new Float32Array(65536),f=fs.openSync(out+'.grass','w')
 let i=0,total=0
 function write(x,y,h,s){
  buf[i++]=x;buf[i++]=y;buf[i++]=h;buf[i++]=s;total++
  if(i===buf.length){fs.writeSync(f,buf);i=0}
 }
 w.scanGrass(write)
 console.log('一般草叢',total)
 const a=[0,0]
 for(let x=.5;x<1200;x++)for(let y=.5;y<1100;y++){
  w.turfAt(x,y,a);if(a[0]>.45)write(x,y,w.gridH(x,y),-a[1])
 }
 fs.writeSync(f,buf.subarray(0,i));fs.closeSync(f)
 console.log('含長草適生格',total)
}
