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
export function frost(B,p,t,life){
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
  if(s.struck){
    const a=s.struck.remoteAt==null?t-s.struck.at:c.t-s.struck.remoteAt
    const {m,gen,p:feet}=s.struck
    if(m.net?.gen!==gen||m.cb?.st==='dead'||m.g?.visible===false)return false
    if(m.g)feet.copy(m.g.position)
    if(a>=c.S.slow.dur)return false
    frost(B,s.struck.p,a,c.S.slow.dur)
    return true
  }
  const d=q?q.d:t*G.speed
  if(q?.over)return false
  // 遠端命中包可能晚於槍尖到達射程。保留接點，不繼續畫飛行。
  if(d>=G.range)return !q && t<G.range/G.speed+.5
  const k=t<0?Math.max(.06,c.t/c.time.at):1
  const f=q?Math.PI-q.dir:yaw
  const b=t<0?V().copy(tip):polar(p,d,f,1.14)
  const along=(l,x,y)=>polar(polar(b,-k*l,f),k*x,f+Math.PI/2,k*y)
  // 霧團朝鏡頭，粒子沿飛行軸滯留，越遠越散。
  const right=V().crossVectors(B.eye,V(0,1)).normalize(),up=V().crossVectors(right,B.eye)
  const N=9+tier*3
  for(let i=0;i<N;i++){
    const a=i*2.39996,u=((c.t*2.6+i*.618)%1),x=Math.sin(a)*u,y=Math.cos(a)*u
    const m=along(1.12+1.85*u,.38*x,.35*y+.12*u*u)
    const radius=k*(.15+.32*u),alpha=.6*Math.sin(Math.PI*u)**.6*(1-u*.57)
    const edge=j=>V().copy(m).addScaledVector(right,radius*Math.cos(j*B.tau/10)).addScaledVector(up,radius*.73*Math.sin(j*B.tau/10))
    for(let j=0;j<10;j++){
      B.vertex(m,i%3?0xa5edff:0x50a6ff,alpha)
      B.vertex(edge(j),0x399efa,0);B.vertex(edge(j+1),0x399efa,0)
    }
    streak(along(1.24+1.64*u,.58*x,.64*y),along(1.38+1.7*u,.60*x,.68*y),k*.021,0xffffff,1-u*u)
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
