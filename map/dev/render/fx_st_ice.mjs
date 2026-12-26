import {bodyPoint} from './staff_height.mjs'
import {frostDuration} from '../game/staff_slow.mjs'
// 冰晶共用六面切面。軸向是實際彈道，只有後方霧帶向兩側散開。
export function crystal({V,tau,vertex,streak},a,b,w,n=6){
  const axis=V().subVectors(b,a).normalize()
  const side=V().crossVectors(axis,Math.abs(axis.y)>.9?V(1):V(0,1)).normalize()
  const up=V().crossVectors(axis,side),mid=V().lerpVectors(a,b,.35)
  const rim=i=>V().copy(mid).addScaledVector(side,w*Math.cos(i*tau/n)).addScaledVector(up,w*Math.sin(i*tau/n))
  for(let i=0;i<n;i++){
    const l=rim(i),r=rim(i+1),col=[0x1469ce,0xb8faff,0x438ffe][i%3]
    for(const end of [a,b]){
      vertex(l,col,.96);vertex(r,i%2?0x87daff:0x2452b2,.92)
      vertex(end,end===b?0xffffff:0x1a78c4,end===b?1:.6)
    }
    streak(l,b,w*.05,0xedffff,.96,.009,0xffffff,.84)
  }
}
export function frost(B,p,t,life,target){
  // 冰槍與霜華同時有效時只畫一次。先結束的那招不會清掉另一招的剩餘時間。
  if(target && B.frostSeen){
    if(B.frostSeen.has(target))return
    B.frostSeen.add(target)
  }
  const {ring,polar,streak,tier}=B,k=Math.min(1,(life-t)*3)
  if(k<=0)return
  ring(p,.65,.57,0x42acff,.52*k,.05)
  for(let i=0;i<6+tier*3;i++){
    const u=(t*1.7+i*.618)%1,a=i*2.4+t
    const v=polar(p,.45,a,.06+u*.38)
    streak(v,polar(v,.16,a+1,.28),.14,0xb4eeff,k*.54*(1-u))
    if(t<.48){
      const q=polar(p,t*2,a,.76+t*(3-8*t))
      streak(q,polar(q,.15,a,.18),.047,0xf4ffff,1-t*2)
    }
  }
}
export function iceSpear(B,s){
  const {V,tier,streak,flash,light,polar}=B,{c,age:t,tip,p,yaw,q}=s,G=c.S.shape
  let contact=null
  if(s.struck){
    const a=s.struck.remoteAt==null?t-s.struck.at:c.t-s.struck.remoteAt
    const {m,gen,p:feet}=s.struck
    if(m.net?.gen!==gen||m.cb?.st==='dead'||m.g?.visible===false)return false
    if(m.g)feet.copy(m.g.position)
    const dur=frostDuration(m,'iceSpear')
    if(a>=dur)return false
    frost(B,s.struck.p,a,dur,m)
    if(s.struck.drawn||s.struck.remoteAt!=null)return true
    s.struck.drawn=true
    contact=bodyPoint(V(),m,B.ground,p.y)
  }
  const d=q?q.d:t*G.speed
  if(q?.over&&!contact)return false
  // 遠端命中包可能晚於槍尖到達射程。保留接點，不繼續畫飛行。
  if(!contact&&d>=G.range)return !q && t<G.range/G.speed+.5
  const k=t<0?Math.max(.06,c.t/c.time.at):1
  const f=q?Math.PI-q.dir:yaw
  const b=contact??(t<0?V().copy(tip):polar(p,d,f))
  // 起點取離手時的杖尖，水平進度沿用規則。無目標時保持離地高度。
  let slope=0
  if(t>=0){
    const ground=B.ground
    const lift=s.lift??=Math.max(.45,tip.y-(ground?.(tip.x,tip.z)??p.y))
    const m=c.target,sn=Math.sin(f),cs=Math.cos(f)
    let end=null,reach=0
    if(m?.cb?.hp>0 && m.cb.st!=='dead'){
      const x=m.X-600-p.x,z=550-m.Y-p.z,side=x*cs-z*sn,r=G.w+(m.cb.body??.6)
      reach=x*sn+z*cs-Math.sqrt(Math.max(0,r*r-side*side))
      if(Math.abs(side)<=r && reach>0 && reach<=G.range)end=bodyPoint(V(),m,ground,p.y)
    }
    const level=(x,z,r)=>{
      const floor=ground?.(x,z)??p.y
      const y=end?tip.y+(end.y-tip.y)*Math.min(1,Math.max(0,r/reach)):floor+lift
      return Math.max(y,floor+.42)
    }
    if(!contact){
      b.lerp(tip,Math.max(0,1-d/1.55))
      b.y=level(b.x,b.z,d)
      for(const a of [-.8,-.4,.4,.8]){
        if(d+a<=0||d+a>G.range)continue
        const y=ground?.(b.x+sn*a,b.z+cs*a)
        if(Number.isFinite(y))b.y=Math.max(b.y,y+.45-.55*Math.abs(a))
      }
    }
    slope=(b.y-level(b.x-sn,b.z-cs,d-1))
  }
  const along=(l,x,y)=>{
    const v=polar(polar(b,-k*l,f),k*x,f+Math.PI/2,k*y-l*slope)
    if(t>=0&&l>0&&B.ground)v.y=Math.max(v.y,B.ground(v.x,v.z)+.27+y)
    return v
  }
  // 霧從晶肩往後展開，保留施法者到杖尖的淨空。靠鏡頭看也沒有分立的霧片。
  const length=Math.min(1.68,d-2.25)
  if(t>=0 && length>0){
    const axis=V(Math.sin(f),0,Math.cos(f))
    const cross=V().crossVectors(B.eye,axis).normalize()
    const n=14+tier*4,opacity=Math.min(1,length/.42)
    let prev
    for(let i=0;i<=n;i++){
      const u=i/n,phase=c.t*6+u*4.7
      const v=along(1.08+length*u,.035*Math.sin(phase),.06*Math.cos(phase)+.08*u)
      const w=(.345+.032*Math.sin(phase))*(1-u)**.58
      const a=.88*opacity*(1-Math.exp(-17*u))*(1-u**1.6)**1.25
      const at=k=>V().copy(v).addScaledVector(cross,w*k)
      const row=[at(-1.34),at(-.5),v,at(.5),at(1.34)]
      if(prev)for(let j=0;j<4;j++){
        const A=prev.row[j],C=prev.row[j+1],E=row[j+1],F=row[j]
        const shade=(x,j,m)=>B.vertex(x,j===2?0xcdfaff:0x56bfff,m*(j===2?1:j===0||j===4?0:.57))
        shade(A,j,prev.a);shade(C,j+1,prev.a);shade(E,j+1,a)
        shade(E,j+1,a);shade(F,j,a);shade(A,j,prev.a)
      }
      prev={a,row}
    }
  }
  // 八稜有肩、長尖與不等長的斷口。剔除背面，避免背稜疊亮迎光切面。
  const rim=(i,r,l)=>along(l,r*Math.sin(i*B.tau/8+.16),r*Math.cos(i*B.tau/8+.16))
  for(let i=0;i<8;i++){
    const a=(i+.5)*B.tau/8+.16
    const normal=V().subVectors(rim(i+.5,1,0),b)
    if(normal.dot(B.eye)<0)continue
    const l=rim(i,.196,1.01),r=rim(i+1,.196,1.01)
    const h=rim(i,.139,.57),j=rim(i+1,.139,.57)
    const tail=rim(i+.52,.173,1.29+.18*Math.sin(i*4.1))
    const col=[0xacfaff,0x248ee8,0x083689,0x1664cc,0x074192,0x1484ef,0x76eeff,0xefffff][i]
    const shine=Math.cos(a)>0?0xeaffff:0x41bcfa
    B.vertex(h,col,.97);B.vertex(j,col,.95);B.vertex(b,0xeaffff,1)
    B.band(h,j,r,l,col,.97,i%2?0x237cff:0x043692,.91)
    B.vertex(l,col,.97);B.vertex(r,shine,.87);B.vertex(tail,0x8deaff,.43)
    streak(l,h,.006*k,shine,.93,.01*k,shine,.94)
    streak(h,b,.01*k,shine,.94,.002*k,0xffffff,.99)
    streak(r,tail,.011*k,0xe8ffff,.92)
    streak(l,j,.005*k,0xd4ffff,.65)
    if(tier>=2){
      const shard=rim(i,.27,1.23+.17*Math.sin(i*3.6))
      B.vertex(shard,0xb5faff,.8);B.vertex(tail,0x2489ff,.34);B.vertex(l,col,.9)
    }
  }
  flash(b,.135*k,0x68cdff,.98)
  light.at.copy(b);light.col.set(0x59cbff);light.k=k*2.5
  return true
}
