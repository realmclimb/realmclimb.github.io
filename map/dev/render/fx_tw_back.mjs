// 背襲。兩個縮成一點的暗影圈和一根絲線，刺出時才放開雙刃。
// s.age 自傷害格起算。接到背擊收據才點金，不從野獸當前的姿勢倒推。
export function twBack(B,s){
  const {V,polar,streak,flash,band,light,tier,tau}=B
  const {c,p,yaw:f,age:t}=s,k=c.time.k
  const ink=0x40143e,rose=0xff398d,blush=0xffacd5
  const at=(r,u,h)=>polar(polar(p,r,f,h),u,f+Math.PI/2)
  function shadow(o,r,a,phase){
    const n=16+tier*5
    for(let j=0;j<n;j++){
      const u=phase+tau*j/n,w=u+tau/n
      const q=polar(o,r,u,.025),b=polar(o,r,w,.025)
      band(q,b,polar(o,.08,w,.035),polar(o,.08,u,.035),ink,.58*a,ink,0)
      if(j%3!==1)streak(q,polar(o,.38*r,w,.2+.52*(j%5)/4),.051,ink,a)
      band(q,b,polar(o,.89*r,w,.04),polar(o,.89*r,u,.04),rose,a,rose,0)
    }
  }
  if(t<0 && !s.exit)shadow(s.origin,.76-.53*Math.min(1,c.t/(.12*k)),.87,c.t*6)
  if(s.exit){
    const u=(c.t-s.blink)/(.23*k)
    if(u<1){
      const a=(1-u)**1.35
      shadow(s.origin,.33+.48*u,a,u*2)
      shadow(s.exit,.83-.65*u,a,-u*3)
      const q=V().copy(s.origin).lerp(s.exit,.53);q.y+=.56
      for(const end of [s.origin,s.exit]){
        const b=V().copy(end);b.y+=.68
        streak(q,b,.036,rose,.62*a,.018,rose,a)
        streak(q,b,.009,blush,a,.003,blush,a)
      }
    }
  }
  const u=t<0?(c.t-c.time.at)/k:t
  if(u<-.093)return true
  if(u>=.34)return false
  const a=Math.min(1,(u+.093)/.093)*Math.max(0,1-u/.255)**1.45
  const n=10+tier*4
  for(let j=0;j<2;j++){
    const side=j?1:-1,tip=s.knives?.[j]
    const end=tip && tip.distanceToSquared(p)<6 && tip.y>p.y+.2 ? tip : at(1.26,.17*side,1+.14*side)
    const point=x=>{
      const b=V().copy(at(-.32+.21*side,.52*side,.37+.12*side)).lerp(end,x)
      return b.addScaledVector(V(Math.sin(f),0,Math.cos(f)),x*(.92*Math.max(0,u)+.62*Math.min(1,a)))
        .addScaledVector(V(Math.cos(f)*side,0,-Math.sin(f)*side),.6*x*(1-x))
        .addScaledVector(V(0,1,0),-.53*x*(1-x)+(.86-.24*side)*Math.max(x-.72,0))
    }
    const widths=[.14,.076,.019],colors=[ink,rose,0xffedf7]
    for(let layer=0;layer<3;layer++){
      let b=point(0),w=0
      for(let i=1;i<=n;i++){
        const x=i/n,d=point(x),v=widths[layer]*Math.sin(Math.PI*x)**.84
        streak(b,d,w,colors[layer],a*(layer ? .98 : .43),v,colors[layer],a*(layer ? .98 : .43))
        w=v;b=d
      }
    }
    if(tier>=2)flash(end,.15,a>.5?blush:rose,a)
    if(tier>=3)for(let i=0;i<5;i++){
      const b=point(.18+.15*i)
      streak(b,polar(b,.18+u*.6,f+side*.67,.12+.21*i/5),.016,blush,a)
    }
  }
  if(t>=0 && s.rear){
    // 金光落在靠施術者的獸背表面，不藏在軀幹中心。
    const q=V().copy(s.rear).lerp(at(0,0,1.06),.42),z=(1-u/.34)**1.7
    flash(q,.82+.7*u,0xffae35,z)
    for(let i=0;i<8+tier*5;i++){
      const phi=i*2.39996,h=Math.sin(i*7.1)*.87,r=.36+.51*(i%5)/4
      const ray=v=>polar(q,v*r,phi,h*v)
      streak(ray(u*3),ray(.72+u*4),.029,i%3?0xffc448:0xfff8c4,z)
    }
    if(tier>=3){light.at.copy(q);light.col.setHex(0xff8658);light.k=1.35*z;light.far=3.4}
  }
  return true
}
