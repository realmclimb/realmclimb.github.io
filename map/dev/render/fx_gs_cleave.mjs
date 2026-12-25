// 地裂的兩岸共用折點，末端沿裂口縮窄。石片在弧刃經過時離地。
function rubble({V,polar,band,vertex,tier,ground},s,t,front,moon){
  const {yaw,p}=s,N=30+6*tier,side=yaw+Math.PI/2
  const shade=moon>.5?[0x473c39,0x785949,0x977665]:[0x75584b,0xb99379,0xffdfae]
  const dry=Math.max(0,Math.min(1,(1.32-t)/.48))
  // 延用裂天劍的暗縫、內壁和窄綠芯。母縫兩端收尖，支縫從母縫內延伸。
  const noise=i=>Math.sin(i*13.7+3)*Math.sin(i*7.1+.4)
  function banks(m,b,w,a,i){
    const offset=x=>polar(m,x*w,b)
    return {l:offset(1+.52*noise(i+3)),h:offset(-.9-.61*noise(i+6)),m,
      g:offset(.23+.15*noise(i+1)),a}
  }
  function join(q,r){
    if(!q||!(q.a||r.a)||Math.abs(q.m.y-r.m.y)>.38)return
    band(q.l,q.h,r.h,r.l,0x030201,q.a,0x030201,r.a)
    band(q.l,q.m,r.m,r.l,0x241004,.33*q.a,0x140902,.08*r.a)
    band(q.m,q.g,r.g,r.m,0x75ffd5,.94*q.a,0x12bc96,.9*r.a)
  }
  let prev
  for(let i=0;i<=N;i++){
    const u=2*i/N-1,k=Math.sqrt(1-u*u),x=u*3.85
    const d=3.04-.8*u*u+.116*Math.sin(i*17)+.067*Math.cos(i*9)
    const m=polar(p,d,yaw);m.x+=Math.sin(side)*x;m.z+=Math.cos(side)*x
    m.y=(ground?.(m.x,m.z)??p.y)+.047
    const a=dry*k*Math.max(0,Math.min(1,(front-Math.hypot(x,d))/.6))
    const w=(.285+.079*noise(i))*a*(1-.45*Math.abs(u))
    const row=banks(m,yaw,w,Math.sqrt(a),i)
    join(prev,row)
    prev=row
    if(a&&i%6===3){
      let q=banks(m,(i%12===3?side:side-Math.PI),w*.45,a,i)
      for(let j=1;j<=4;j++){
        const b=yaw+(i%12===3?0:Math.PI)+.5*noise(i+j)
        const v=polar(q.m,k*(.255+.087*noise(i-j)),b)
        v.y=(ground?.(v.x,v.z)??p.y)+.047
        const r=banks(v,b+Math.PI/2,w*.62*(1-j/4)**1.35,a*(1-(j/4)**5),i+j)
        join(q,r);q=r
      }
    }
    if(!a||i%2&&!tier)continue
    const f=Math.min(1,Math.max(0,(t-.075-.04*u*u)/(.38+.13*Math.cos(i))))
    const b=Math.sin(Math.PI*f)
    const size=(.103+.046*Math.sin(i*4.16))*k*a
    const mid=polar(m,(i%2?-1:1)*(.14+.56*f)*k,yaw,b*(.42+.25*Math.sin(i*7)))
    mid.y+=(ground?.(mid.x,mid.z)??p.y)-m.y+.04
    const angle=3.7*i+f*4
    const top=polar(mid,size*.52,angle,size*(1.42+b)),base=polar(mid,size*.5,angle+3,-size*.6)
    let v=polar(mid,size,angle)
    for(let j=1;j<=4;j++){
      const z=polar(mid,size*(j%2?1.18:1),angle+j*Math.PI/2)
      const color=shade[j===1?2:1]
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
  rubble(B,s,t,Math.max(4.36,r),moon)
  if(fade){
    // 以落刀的劍尖決定側偏，整道筆鋒由頭頂捲至落地點。
    const side=yaw+Math.PI/2, dx=Math.sin(side),dz=Math.cos(side)
    const offset=Math.max(-.38,Math.min(.38,(s.tip.x-p.x)*dx+(s.tip.z-p.z)*dz))
    const spot=polar(p,2.65,yaw,.068)
    const spread=(a,k)=>polar(spot,k,a,0)
    for(let j=0;j<32;j++){
      const a=j*Math.PI/16,b=a+Math.PI/16
      band(spot,spot,spread(a,5),spread(b,5),0x100b18,.93*fade,0x100b18,0)
      band(spot,spot,spread(a,2),spread(b,2),jade,.53*fade,sea,0)
    }
    let prev
    for(let i=0;i<=n;i++){
      const f=i/n,a=f*2.06-.49,k=Math.sin(Math.PI*f)**.66
      const d=1.42+1.74*Math.sin(a)+.46*u
      const y=.09+3.02*Math.cos(a)
      const x=offset-.26+.54*f
      const w=(.82+.046*Math.sin(i*1.65)+.037*Math.cos(i*.68))*k
      const cut=z=>{
        const h=polar(p,d+z*w*Math.sin(a),yaw,y+.66*z*w*Math.cos(a))
        h.x+=x*dx;h.z+=x*dz
        return h
      }
      const row=[-1,-.74,-.39,-.17,.18,.42,.58].map(cut)
      if(prev){
        for(let j=0;j<6;j++){
          const col=j===3?ice:j===2||j===4?jade:sea
          band(prev[j],row[j],row[j+1],prev[j+1],col,fade*(j?.97:.23),col,fade*(j===5?.51:1))
        }
        const dry=Math.sin(f*53)+Math.cos(f*98)
        if(dry<1.3)streak(prev[1],row[1],.023*k,ice,.84*fade,.018*k,ice,.66*fade)
        if(dry>-.9){
          const at=polar(cut(-.59),.18+.22*k,yaw+Math.PI,(1-f)*.27-.12)
          streak(prev[1],at,.021*k,jade,.85*fade,0,sea,0)
        }
      }
      prev=row
    }
    light.at.copy(spot);light.k=fade*(.84-.35*moon);light.col.set(jade)
  }
  for(const q of s.seams||[]){
    const v=Math.max(0,t-q.t),k=Math.max(0,1-v/.26)
    if(!k)continue
    const center=V().copy(q.p);center.y+=1.15
    for(const j of [-2,-1,0,1,2]){
      const a=polar(center,j*(.44+v),yaw+Math.PI/2,-1.09+.23*Math.abs(j))
      streak(center,a,.122*k,jade,k);streak(center,a,.046*k,ice,k)
    }
    flash(center,.28*k,jade,.38*k)
  }
  return true
}
