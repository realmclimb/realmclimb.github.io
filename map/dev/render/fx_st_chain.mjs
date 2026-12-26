import {crest} from './staff_height.mjs'
import { bolt } from './fx_st_thunder.mjs'

// 每跳取同一筆命中紀錄。順序在出手時固定，飄移只影響弧光，不改命中。
export function chainBolt(B,s){
  const {age:t,tip,c}=s,{V,tier,light,flash,polar,streak}=B
  const purple=0x5204d9,gold=0xffb928
  if(t<0){
    const u=c.t/c.time.at
    for(let j=0;j<2+tier;j++){
      const a=j*2.4+u*5
      const p=polar(tip,(.38-.25*u)*Math.cos(a),a,.25*Math.sin(a))
      bolt(B,p,tip,.019,u,a,purple,0xf3caff,6)
    }
    flash(tip,.08+.21*u,purple,u)
    return true
  }
  if(!s.path)return t<.72
  const age=t-s.delay
  if(age>.32+.05*(s.path.length-1))return false
  let a=tip
  for(let i=0;i<s.path.length;i++){
    const x=age-i*.05
    if(x<0)break
    const b=s.path[i],w=.098*(1-i*.16),k=Math.max(0,1-(x/.32)**1.45)
    if(k>0){
      const seed=13*i+5*x,mid=V().lerpVectors(a,b,.47)
      mid.y+=Math.max(.48+.19*Math.sin(seed),crest(a,b,B.ground,.47))
      // 主幹與偏離主幹後再合流的金色細電
      const n=9+tier*3
      const elbow=V().lerpVectors(a,b,.60)
      const bend=(i%2?-.28:.28)+.09*Math.sin(seed)
      const ridge=crest(a,b,B.ground,.60)
      elbow.y+=ridge>0?Math.max(bend,ridge):bend
      // 先鋪深紫外緣，折點處由兩條向內的亮芯交接。
      for(let side=0;side<2;side++){
        const end=side?b:a
        const q=V().lerpVectors(end,elbow,.53)
        q.y+=.08*Math.cos(seed+3)
        streak(end,q,w*.18,0x250099,.38*k,w*1.55,purple,k*.72)
        streak(q,elbow,w*1.55,purple,.72*k,w*.27,0x250099,.48*k)
      }
      bolt(B,a,elbow,w,k,seed,purple,0x914aff,n)
      bolt(B,b,elbow,w*.89,k,seed+7,purple,0x925aff,n)
      bolt(B,elbow,b,w*.64,k,seed+7,purple,0xb78cff,n)
      bolt(B,a,mid,w*.49,k,seed,gold,0xffefa0,n)
      bolt(B,b,mid,w*.43,k,seed+2,gold,0xffff87,n)
      flash(b,(.32+.24*Math.exp(-18*x))*k,gold,k)
      for(let j=0;j<3+tier*2;j++){
        const theta=2.4*j+i
        const end=polar(b,.12+1.25*x,theta,(.15+.9*x)*Math.sin(j*9)-x*x*3)
        if(j<tier)bolt(B,b,end,.018,k,seed+j,purple,0xffedff,7)
        streak(end,V().lerpVectors(end,b,.55),.018,j%2?0xffdd53:0xe9c3ff,k)
      }
      light.at.copy(b);light.col.set(0xad65ff);light.k=3*k
    }
    a=b
  }
  return true
}
