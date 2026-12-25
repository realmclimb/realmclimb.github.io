// 裂甲的碎片跟出手者。破甲記號由觀看端共用，換招或遠端收刀後仍跟著同一代野獸。
const scenes=new WeakMap()
export function marksOf(scene){
  if(!scenes.has(scene))scenes.set(scene,new Map())
  return scenes.get(scene)
}
export function markArmor(marks,m,dur,late=0){
  if(!m?.g || late>=dur)return
  const gen=m.net?.gen, old=marks.get(m)
  if(!old || old.gen!==gen || old.left<dur-late)marks.set(m,{gen,left:dur-late})
}
const rose=0xff378c,edge=0xffce65,shade=0x481636
export function armorMarks(B,marks,dt){
  const {V,eye,vertex,streak}=B
  const side=V(eye.z,0,-eye.x).normalize(),up=V().crossVectors(eye,side)
  for(const [m,q] of marks){
    q.left-=dt
    if(q.left<=0||!m.g||m.net?.gen!==q.gen||m.cb?.st==='dead'){marks.delete(m);continue}
    if(!m.g.visible)continue
    const top=V().copy(m.g.position);top.y+=Math.max(1.72,m.cb?.h||0)
    const a=Math.min(.98,q.left*4),v=(x,y)=>V().copy(top).addScaledVector(side,.155*x).addScaledVector(up,.155*y)
    // 分開的兩片盾徽，中央留閃電形缺口。
    for(const h of [-1,1]){
      const p=[v(h*.21,.89),v(h,.66),v(h*.83,-.35),v(h*.19,-1),v(h*.34,-.08)]
      for(let i=1;i<4;i++){vertex(p[0],shade,a);vertex(p[i],shade,a);vertex(p[i+1],0x962b58,a)}
      for(let i=0;i<5;i++)streak(p[i],p[(i+1)%5],.012,i<3?rose:edge,a,.012,edge,a)
    }
  }
}
export function twSunder(B,s){
  const {V,tier,streak,flash,vertex,polar,light}=B
  const {c,p,yaw:f,age:t}=s
  if(t<0){
    const a=Math.min(1,c.t/c.time.at)**3
    for(const b of s.blades||[])if(b.root)streak(b.tip,b.root,.05,rose,a)
    return true
  }
  if(t>.53)return false
  const u=Math.min(1,t/.18),open=1-(1-u)**3,a=(1-Math.min(1,t/.32)**2)**2
  const point=(x,y,d)=>polar(polar(p,d,f,y),x,f+Math.PI/2)
  // 刀尖先刺在一起，再向外撕成兩道向上彎的鉤，空揮沒有碎甲或金光。
  for(const h of [-1,1]){
    const tip=s.tips?.[h===1?0:1],base=point(.055*h,1,1.27)
    if(tip&&tip.distanceToSquared(p)<5&&tip.y>p.y+.25)base.lerp(tip,.56)
    const n=10+tier*4
    for(let layer=0;layer<3;layer++){
      const ink=[shade,rose,0xfff0de][layer],w=[.145,.095,.023][layer]
      let prev=base,r=0
      for(let i=1;i<=n;i++){
        const x=i/n,b=x*(.28+.72*open),v=polar(base,h*b*1.36,f+Math.PI/2,b*(.96*b-.52))
        v.addScaledVector(V(Math.sin(f),0,Math.cos(f)),-b*b*.64)
        const width=w*Math.sin(x*Math.PI)**.8
        streak(prev,v,r,ink,a,width,ink,a);prev=v;r=width
      }
    }
  }
  for(const hit of s.breaks||[]){
    const q=hit.at,age=t-hit.t,b=Math.max(0,1-age/.39)
    if(!b)continue
    flash(q,b*.45,edge,b)
    const local=(x,y,z)=>polar(polar(q,x,f+Math.PI/2,y),z,f)
    for(let j=0;j<6+tier*3;j++){
      const h=j%2?1:-1,phi=2.4*j,v=.86+.5*Math.sin(4*j)
      const x=h*(.05+v*(.22+age*3.6)),y=Math.sin(phi)*(.26+age*2.55)+age*(1.32-6*age),z=Math.cos(phi)*(.26+age*2)
      const r=(j<6 ? .164 : .082+.041*Math.sin(j))*Math.sqrt(b)
      const l=local(x,y,z),m=local(x-h*r,y+r*1.7,z+r),o=local(x+h*2*r,y+Math.cos(phi+age*14)*r,z-r),d=local(x,y-r,z)
      vertex(l,shade,b);vertex(m,0xffad40,b);vertex(o,0x924732,b)
      vertex(l,shade,b);vertex(o,shade,b);vertex(d,0x472640,b)
      streak(m,o,.024,0xffda88,b,.004,rose,b)
      if(j<6){
        streak(l,m,.021,0xff632a,b,.012,edge,b)
        const elbow=local(x*.52,y*.67,z*.6)
        streak(q,elbow,.067,0xff6121,a,.015,edge,a)
        streak(elbow,l,.015,edge,a)
      }
    }
    if(tier>2){light.at.copy(q);light.col.setHex(0xff492a);light.k=1.8*b;light.far=3}
  }
  return true
}
