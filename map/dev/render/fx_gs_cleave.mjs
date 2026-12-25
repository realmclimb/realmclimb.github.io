// 地裂的兩岸共用折點，末端沿裂口縮窄。石片在弧刃經過時離地。
function rubble({V,polar,band,vertex,tier,ground},s,t,front,moon){
  const {yaw,p}=s,N=30+6*tier,side=yaw+Math.PI/2
  const shade=moon>.5?[0x473c39,0x785949,0x977665]:[0x59372b,0x986a50,0xd4ac7e]
  const dry=Math.max(0,Math.min(1,(1.32-t)/.48))
  let prev
  for(let i=0;i<=N;i++){
    const u=2*i/N-1,k=Math.sqrt(1-u*u),x=u*3.85
    const d=3.04-.8*u*u+.116*Math.sin(i*17)+.067*Math.cos(i*9)
    const m=polar(p,d,yaw);m.x+=Math.sin(side)*x;m.z+=Math.cos(side)*x
    m.y=(ground?.(m.x,m.z)??p.y)+.035
    const a=dry*k*Math.max(0,Math.min(1,(front-Math.hypot(x,d))/.6))
    const w=a*(.058+.03*Math.sin(13*i))
    const row=[polar(m,w,yaw),polar(m,-w,yaw),polar(m,-w-.036*k,yaw,.012),m]
    if(prev&&a>0&&Math.abs(prev[0].y-m.y)<.38){
      band(prev[0],row[0],row[1],prev[1],0x261c20,a)
      band(prev[1],row[1],row[2],prev[2],0xffd9a1,a*.84,shade[1],0)
      if(i%4===1){
        const end=polar(m,.18+.14*k,yaw+Math.sin(i)*1.1)
        vertex(m,0x281c19,a);vertex(prev[0],0x281c19,a);vertex(end,0x281c19,0)
      }
    }
    prev=row
    if(!a||i%2&&!tier)continue
    const f=Math.min(1,Math.max(0,(t-.075-.04*u*u)/(.38+.13*Math.cos(i))))
    const b=Math.sin(Math.PI*f)
    const size=(.062+.043*Math.sin(i*4.16))*k*a
    const mid=polar(m,(i%2?-1:1)*(.14+.56*f)*k,yaw,b*(.42+.25*Math.sin(i*7)))
    mid.y+=(ground?.(mid.x,mid.z)??p.y)-m.y+.04
    const angle=3.7*i+f*4
    const top=polar(mid,size*.52,angle,size*(1.42+b)),base=polar(mid,size*.5,angle+3,-size*.6)
    let v=polar(mid,size,angle)
    for(let j=1;j<=4;j++){
      const z=polar(mid,size*(j%2?1.18:1),angle+j*Math.PI/2)
      const color=shade[(i+j)%3]
      vertex(top,color,a);vertex(v,color,a);vertex(z,color,a)
      vertex(v,shade[0],a);vertex(z,shade[0],a);vertex(base,shade[0],a)
      v=z
    }
  }
}
export function gsSever(B,s){
  const {V,polar,band,tier,flash,light,streak,shake,sound}=B
  const {age:t,p,yaw,c}=s
  if(t<0)return true
  if(t>1.32)return false
  const {range,arc}=c.S.shape,n=36+12*tier,moon=s.moon??=B.night?.()||0
  if(s.first)sound?.('impact',.66,.89)
  if(s.seams?.length&&s.contact==null){
    s.contact=t
    shake?.(.22,Math.sin(yaw),Math.cos(yaw))
  }
  // 只讓光刃在命中時頓三格，戰鬥時鐘不變。
  const age=t-(s.contact==null?0:Math.min(.05,t-s.contact))
  const u=Math.min(1,age/.22),fade=Math.max(0,1-(Math.max(0,age-.14)/.34))**1.25
  const r=range-(range-2.52)*(1-u)**2
  const sea=0x02514e,jade=moon>.5?0x15d091:0x22ffae,ice=moon>.5?0xa9ffde:0xfaffed
  rubble(B,s,t,r,moon)
  if(fade){
    let prev
    for(let i=0;i<=n;i++){
      const f=i/n,a=yaw+arc*(2*f-1),k=Math.sin(Math.PI*f)**.73
      const y=.88+.13*Math.sin(a-yaw)+.035*Math.sin(8*f+age*14)
      const cut=(offset,h)=>polar(p,r-offset*k,a,y+h*k)
      const q=[cut(0,0),cut(.17,.093),cut(.58,.24),cut(1.61,-.03),cut(.44,-.22),cut(1.1,-.31),cut(.08,-.069),cut(1.82,.29),cut(.52,.28)]
      if(prev){
        const strip=(l,j,color,alpha,end=color,beta=alpha)=>band(prev[l],q[l],q[j],prev[j],color,alpha*fade,end,beta*fade)
        strip(2,3,sea,.94,jade,0)
        strip(4,5,sea,.85,sea,0)
        strip(1,2,jade,.99,sea,.96)
        strip(6,4,0x00c690,1,sea,.93)
        strip(0,1,ice,1)
        strip(0,6,ice,1)
        strip(2,8,ice,.9)
        if(tier>=2)strip(8,7,jade,.38,jade,0)
      }
      prev=q
    }
    // 前方獨立弧壓，接近範圍末端時併入刃口。
    for(let i=0;i<12+6*tier;i++){
      const f=(i+.5)/(12+6*tier),a=yaw+arc*(2*f-1),k=Math.sin(f*Math.PI)
      const y=.88+.56*Math.sin(i*4.8)*k
      const x=polar(p,Math.min(range,r+.62*k*(1-u)),a,y)
      streak(x,polar(p,r-1.6*k,a-.05*k,y*.87),.04*k,ice,fade*.84,0,jade,0)
    }
    light.at.copy(polar(p,1,yaw,.8));light.k=fade*(1.8-1.05*moon);light.col.set(jade)
  }
  for(const q of s.seams||[]){
    const v=Math.max(0,t-q.t),k=Math.max(0,1-v/.36),w=.3+Math.min(.45,v*4)
    if(!k)continue
    const center=V().copy(q.p);center.y+=.87
    for(const sign of [-1,1]){
      const a=polar(center,w*sign,yaw+Math.PI/2,sign*.06)
      streak(center,a,.106,jade,k);streak(center,a,.032,ice,k)
    }
    flash(center,.56*k,jade,k)
  }
  return true
}
