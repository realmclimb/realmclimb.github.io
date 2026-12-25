import {frostDuration} from '../game/staff_slow.mjs'
const counts=[1,5,7,9],radius=[0,.93,1.61,2.38],height=[2.46,1.95,1.37,.76],width=[.24,.31,.41,.48],empty=[]
function tri(B,x,y,z,c,d,e){
  B.vertex(x,c,.91);B.vertex(y,d,.92);B.vertex(z,e,.89)
}
import {crystal,frost} from './fx_st_ice.mjs'

// 霜脈自中心沿地表分枝，內圈先起，外圈向兩側打開，最後向外碎裂。
export function frostBloom(B,s){
  const {tier,tau,polar,streak,flash,ring,light,sound,shake}=B
  const {age:t,c,target:p}=s
  if(t<0){flash(s.tip,.14+c.t*.38,0x70d6ff,.8);return true}
  if(!p)return t<.7
  if(!s.lit){s.lit=true;shake?.(.095,0,1);sound?.('impact',.55,1.89)}
  if(t>=c.S.slow.dur)return false
  for(const q of s.feet||empty){
    if(q.m.net?.gen!==q.gen||q.m.cb?.st==='dead'||q.m.g?.visible===false)continue
    const dur=frostDuration(q.m,'frostBloom')
    if(t<dur)frost(B,q.m.g?.position||q.p,t,dur,q.m)
  }
  if(t>1.4)return !!s.feet?.length
  const k=Math.min(1,(1.4-t)*1.8),r=c.S.shape.r
  const reach=r*Math.min(1,t*6)
  light.at.copy(p).y+=.55;light.k=3*k;light.col.set(0x52beff)
  ring(p,reach,.42,0x1866cb,k*.39,.06)
  for(let i=0;i<6;i++){
    const a=i*tau/6
    const base=polar(p,reach*.19,a,.084),end=polar(p,reach*.98,a,.084)
    streak(base,end,.046,0x3289ea,.69*k,.014,0xd4ffff,k*.65)
    for(let j=0;j<2+Math.floor(tier/2);j++){
      const m=polar(p,reach*(.39+.145*j),a,.084)
      for(let d=-1;d<=1;d+=2){
        const b=polar(m,reach*(.25-.048*j),a+.88*d)
        streak(m,b,.028,0x3eadf6,k*.86,.006,0xd7ffff,.24*k)
        if(tier>2)streak(b,polar(b,.34,a),.014,0x99edff,k*.66)
      }
    }
  }
  // 花瓣由中央稜線往左右折，靠地面濃藍，只有薄邊透亮；內層先開先碎。
  for(let j=0;j<4;j++){
    if(j===2&&tier<2)continue
    const n=counts[j],u=Math.min(1,Math.max(0,(t-.039*j)*5.7))
    if(!u||t>.57+.05*j)continue
    const opening=1-(1-u)**2
    for(let i=0;i<n;i++){
      const a=i*tau/n+j*2.32
      const r=radius[j]*opening*(.91+.1*Math.cos(i*3.4))
      const h=u*(height[j]+.16*Math.cos(i*4))
      const w=width[j]*u
      const stem=polar(p,.08*j,a,.01),top=polar(p,r,a,h)
      const waist=polar(p,r*.53,a,h*.44)
      const l=polar(waist,w,a-1.57),b=polar(waist,w,a+1.57)
      const ridge=polar(waist,w*.47,a,w*.22)
      tri(B,stem,l,ridge,0x061958,0x258ed2,0x0b408d)
      tri(B,stem,ridge,b,0x122768,0x276dbc,0x53aad8)
      tri(B,l,top,ridge,0x2f72bb,0x9cedff,0x13429e)
      tri(B,b,ridge,top,0x5dbbef,0x1c67b9,0xb9ffff)
      streak(l,top,.023*u,0x82e6ff,.96,.005,0xe0ffff,1)
      streak(b,top,.019*u,0x72baff,.84,.006,0xbaffff,.91)
      if(tier>=2)streak(ridge,top,.014*u,0xcafcff,.94)
      if(tier>=3){
        streak(stem,l,.013*u,0x2fbeff,.86)
        streak(l,ridge,.013*u,0xa8faff,.69)
        if((i+j)%3===0)flash(top,.117*u,0x77eaff,.7)
      }
    }
  }
  if(t>.56)for(let i=0;i<13+12*tier;i++){
    const h=t-.56,a=2.4*i
    const q=polar(p,.38+Math.sin(i)**2+2.8*h,a,.9+Math.cos(i*9)*.75+h*(2.6-6*h))
    if(q.y>p.y)crystal(B,q,polar(q,k*.21,a+.8,k*.27*Math.sin(i*5+t*13)),k*.055,3)
  }
  return true
}
