import {Shape,abutment,relief} from '../../render/bridge_base.mjs'
import {readFileSync} from 'node:fs'
const bytes=readFileSync(new URL('../../render/bridge_stone.bin',import.meta.url))
const bump=relief(new Uint8Array(bytes),256,130)
// 橋台背牆兩處實際截面。地面只影響末排停止位置。
for(const [at,dir,len,half,h,rise] of [
 [[911.6136692651293,950.8148201316878],[-.9981525800951074,.06075711357100633],7.5,3.35,7.937529552596139,.051673767515492],
 [[446.5138218632751,855.1247414726324],[.25096215878372546,.967996898165801],11.033430656934279,2.85,15.061970802919708,0]
])for(const step of [.16,.6]){
 const s=new Shape(),indices=[]
 abutment(s,bump,{at,dir,len,half,top:q=>h+rise*Math.max(0,q)/len,ground:()=>h-5,step})
 for(let i=0;i<s.n;i++){
  const x=s.pos[i*3]+600-at[0],y=550-s.pos[i*3+2]-at[1]
  if(Math.abs(s.pos[i*3+1]-h)<1e-8&&x*dir[0]+y*dir[1]<-.44)indices.push(i)
 }
 const cols=Math.round(2*half/step)
 // 相鄰側牆頂點也可能落在搜尋帶內，背牆最後建立。
 const row=indices.slice(-cols-1)
 if(row.length!==cols+1)throw Error('missing rim')
 const counts=new Map()
 for(let i=0;i<s.idx.length;i+=3)for(let j=0;j<3;j++){
  const a=s.idx[i+j],b=s.idx[i+(j+1)%3],k=a*s.n+b
  counts.set(k,(counts.get(k)||0)+1)
 }
 for(let i=1;i<=cols;i++){
  const a=row[i-1],b=row[i]
  if(counts.get(a*s.n+b)!==1||counts.get(b*s.n+a)!==1)throw Error('open rear edge '+at+' '+step+' '+i)
 }
}