// Source dimensions and row stops captured from the original client. Ground
// only decides when to stop a face. Replay its last row without a terrain copy.
import {Shape,relief,abutment,rampway} from '../../render/bridge_base.mjs'
import {readFileSync} from 'node:fs'
const bump=relief(readFileSync(new URL('../../render/bridge_stone.bin',import.meta.url)),256,130)
export function panels([at,dir,len,half,y0,y1,run,h,end,sizes,faces]){
 const [u,v]=dir, width=Math.round(half*2/.16)+1, side=Math.round((len+.6)/.16)+1
 const ramp=Math.round(run/.16)+1, path=Math.round((half-.35)*2/1.2)+1
 const stops=[...sizes.slice(0,4),...sizes.slice(-3,-1)]
 const columns=[width,side,side,width,ramp,ramp]
 let j=0,k=0
 function ground(){
  const below=++k>stops[j]-columns[j]
  if(k===stops[j]){k=0;j++}
  return below?1e6:-1e6
 }
 const S=new Shape()
 abutment(S,bump,{at,dir,len,half,ground,step:.16,top:s=>y0+(y1-y0)*Math.max(0,s)/len})
 rampway(S,bump,{at,dir:[-u,-v],len:run,half:half-.35,ground,step:.16,top:s=>h+(end-h)*s/run})
 if(j!==6||S.idx.length!==faces*3)throw Error('grid at '+at)
 let offset=0
 const parts=sizes.map((size,i)=>{
  const n=i<4?columns[i]:i===sizes.length-1?path:i>=sizes.length-3?ramp:width
  if(size%n)throw Error('panel '+i)
  return Array.from({length:size/n},()=>Array.from({length:n},()=>{
   const x=S.pos[offset++]+600-at[0],z=S.pos[offset++]-h,y=550-S.pos[offset++]-at[1]
   return [x*u+y*v,y*u-x*v,z]
  }))
 })
 return [...parts.slice(0,4),[parts[3][0].slice().reverse(),...parts.slice(4,-3).flat()],...parts.slice(-3)]
}
