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
    const a=t-s.struck.at
    const {m,gen,p:feet}=s.struck
    if(m.net?.gen!==gen||m.cb?.st==='dead'||m.g?.visible===false)return false
    if(m.g)feet.copy(m.g.position)
    if(a>=c.S.slow.dur)return false
    frost(B,s.struck.p,a,c.S.slow.dur)
    return true
  }
  const d=q?q.d:t*G.speed
  if(q?.over||d>=G.range)return false
  const k=t<0?Math.max(.06,c.t/c.time.at):1
  const f=q?Math.PI-q.dir:yaw
  const b=t<0?V().copy(tip):polar(p,d,f,1.14)
  const along=(l,x,y)=>polar(polar(b,-k*l,f),k*x,f+Math.PI/2,k*y)
  // 霧羽從晶體內向後散開，兩端均漸消。獨立的雪屑不共用尾截面。
  const mist=6+tier*4
  for(let i=0;i<mist;i++){
    const a=i*2.39996,v=((Math.min(c.t,c.time.at)+Math.max(0,t))*2.2+i*.618)%1
    const w=.06+.2*v*v,x=w*Math.cos(a),y=w*Math.sin(a)
    const m=along(.94+.94*v,x,y)
    const fog=along(1.32+1.25*v,x*1.42,y*1.6+.04)
    streak(fog,m,k*.064,0x78cfff,.135*(1-v),0,0x78cfff,0)
    streak(fog,along(1.85+1.4*v+.3*Math.sin(a),x*2.2,y*2.5+.11),k*.064,0x78cfff,.135*(1-v),0,0x329cf7,0)
    const snow=along(.98+1.58*v,x*1.7,y*1.7)
    streak(snow,along(1.04+1.61*v,x*1.73,y*1.75),k*.014,0xefffff,1-v)
  }
  // 內層折射線折返到晶核。外殼前長後碎，六稜各自有深淺與斷點。
  const n=5+tier,w=.149
  for(let i=0;i<n;i++){
    const a=B.tau*i/n
    const x=Math.sin(a),y=Math.cos(a)
    const core=along(.72,.084*x,.084*y)
    streak(core,b,k*.012,0xb7edff,.8)
    streak(core,along(1.3+.25*y,-.056*x,-.056*y),k*.012,0xf3ffff,.83)
    const point=j=>along(.9+.08*Math.sin(3*j),w*Math.sin(B.tau*j/n),w*Math.cos(B.tau*j/n))
    const l=point(i),r=point(i+1)
    const tail=along(1.13+.6*(.5+.5*Math.sin(i*4.1)),x*w*.68,y*w*.68)
    const col=[0x1450b5,0x33b2ef,0x7ed8ff,0x2872d0][i%4]
    B.vertex(l,col,.72);B.vertex(r,0x56cfff,.36);B.vertex(b,0xd6ffff,.88)
    B.vertex(l,col,.68);B.vertex(r,0x2ba6fc,.39);B.vertex(tail,0x8fdaff,.08)
    streak(l,b,.007*k,0xb6f8ff,.64,.002*k,0xffffff,.97)
    streak(r,tail,.011*k,0xe8ffff,.88)
    if(tier>=2){
      const shard=along(1.13+.28*y,w*x*1.46,w*y*1.46)
      B.vertex(shard,0xc6f6ff,.85);B.vertex(tail,0x9beaff,.18);B.vertex(l,col,.67)
    }
  }
  flash(b,.135*k,0x68cdff,.98)
  light.at.copy(b);light.col.set(0x59cbff);light.k=k*2.5
  return true
}
