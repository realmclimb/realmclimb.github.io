// 裂天劍。判定前追蹤目標，落地後只讀規則傳來的定點。
const white=0xf5ffea,mint=0x75ffd5,jade=0x12bc96,gold=0xffe79c
const sat=x=>Math.min(1,Math.max(0,x))
export function gsSky(B,s){
  const {V,eye,vertex,band,streak,flash,ring,tier,ground,polar,tau,light}=B
  const {c,yaw}=s,G=c.S.shape,m=c.target
  const t=s.age<0?c.t-c.time.at:s.age
  if(t>=.92)return false
  const wind=sat(1+t/c.time.at),fade=sat(1-t/.92)
  let p=s.target
  if(!p){
    p=polar(s.p,G.dist,yaw)
    if(m?.cb?.hp>0 && m.cb.st!=='dead' && Math.hypot(m.X-600-s.p.x,550-m.Y-s.p.z)<=G.dist+(m.cb.body??.6))
      p.set(m.X-600,p.y,550-m.Y)
    p.y=ground?.(p.x,p.z)??p.y
    if(s.age>=0)s.target=p.clone()
  }
  if(t<0){
    flash(s.tip,.12+.31*wind,mint,wind)
    ring(p,G.r,.13,mint,.48*wind,.045)
    ring(p,2.2-1.98*wind,.18,white,wind,.06)
    for(let i=0;i<6+tier*3;i++){
      const a=i*2.4+wind*2,r=(i*.43+wind)%1
      streak(polar(p,r,a,r*2),polar(p,r+.12,a-.24,r*2+.36),.019,mint,wind)
    }
  }
  const shine=sat((t+.23)*13)*sat((.42-t)*5)
  if(shine){
    const h=5.8*sat(-t/.22)**.72-.16
    const a=yaw+.73,x=Math.cos(a),z=-Math.sin(a)
    const point=(u,y,v=0)=>V(p.x+x*u-z*v,p.y+h+y,p.z+z*u+x*v)
    // 菱形截面，背面不疊加透光。刃口與脊線分色。
    function facet(l,r,y,L,R,Y,col,end){
      const u=r[0]-l[0],v=r[1]-l[1]
      if((x*eye.x+z*eye.z)*v+(z*eye.x-x*eye.z)*u<0)return
      band(point(l[0],y,l[1]),point(r[0],y,r[1]),point(R[0],Y,R[1]),point(L[0],Y,L[1]),col,shine,end,shine*.89)
    }
    function part(y,w,d,Y,W,D,col,end){
      const lo=[[w,0],[0,d],[-w,0],[0,-d]],hi=[[W,0],[0,D],[-W,0],[0,-D]]
      for(let i=0;i<4;i++)facet(lo[i],lo[(i+1)%4],y,hi[i],hi[(i+1)%4],Y,i%2?col:end,i%2?end:0x30edac)
    }
    part(0,0,0,.93,.37,.19,white,jade)
    part(.93,.37,.19,2.98,.45,.24,0x08ab84,0x03384b)
    for(const k of [-1,1]){
      const edge=point(k*.37,.93),top=point(k*.45,2.98)
      streak(edge,point(0,0),.045,white,shine,0,white,shine)
      streak(edge,top,.044,white,shine,.062,mint,shine)
      streak(edge,point(k*.52,4.5),.13,mint,.25*shine)
      const r=point(0,2.97,k*.25)
      if(k*(-z*eye.x+x*eye.z)>0){
        streak(r,point(0,.54,k*.11),.04,white,shine,.006,mint,shine)
        streak(point(0,2.84,k*.25),point(0,2.54,k*.25),0,gold,shine,.105,gold,shine)
        streak(point(0,2.54,k*.25),point(0,2.12,k*.24),.105,gold,shine,0,mint,shine)
      }
      const wing=point(1.16*k,3.49),bend=point(.72*k,3.16)
      streak(point(0,3.04),bend,.21,jade,shine,.12,mint,shine)
      streak(bend,wing,.12,mint,shine,0,white,shine)
      streak(point(0,2.93),wing,.045,gold,shine)
      streak(point(0,3.1),point(0,6.6),.34,mint,.18*shine)
    }
    part(3,.105,.1,4.09,.08,.08,0x0a5b52,gold)
    part(3.91,0,0,4.17,.18,.17,gold,mint)
    part(4.17,.18,.17,4.49,0,0,white,jade)
    flash(point(0,3),.43,white,shine)
    if(tier>=2)for(let i=0;i<tier*4;i++){
      const a=i*2.4,y=(i*.91-9*t+4)%3
      streak(point(.74*Math.sin(a),y,.53*Math.cos(a)),point(.78*Math.sin(a),y+1.6,.57*Math.cos(a)),.013,mint,.8*shine)
    }
  }
  if(t<0)return true
  if(s.first){B.shake?.(.18,Math.sin(yaw),Math.cos(yaw));B.sound?.('impact',1,.76)}
  light.at.copy(p).y+=1;light.k=1.4*fade**3;light.col.setHex(mint);light.far=6
  const q=sat(t/.38),r=G.r*(1-(1-q)**3)
  flash(polar(p,0,0,.34),2.2,white,sat(1-t/.22))
  ring(p,r,Math.min(r,.43),mint,1-q,.08)
  ring(p,r,Math.min(r,.084),white,1-q,.09)
  if(tier>=2)ring(p,r*.81,.16,mint,.72*(1-q),.12)
  // 每折取樣地面，不讓破口浮在坡上。
  function rock(r,a){
    const u=polar(p,r,a)
    u.y=(ground?.(u.x,u.z)??p.y)+.047
    return u
  }
  // 同一折點的前後段共用兩岸，不留筆帽。分支從母縫內長出，末段閉合。
  function fissure(u,a,len,w,seed,n){
    let left,right,core,glow
    const noise=k=>Math.sin(13.7*k+seed)*Math.sin(7.1*k+seed*.41)
    for(let j=0;j<=n;j++){
      const v=j/n,b=a+.37*noise(j)
      if(j){
        u=polar(u,len/n*(1+.31*noise(j+2)),b)
        u.y=(ground?.(u.x,u.z)??p.y)+.047
      }
      const size=w*(1-v)**1.35
      const l=polar(u,size*(1+.52*noise(j+3)),b+1.57)
      const h=polar(u,size*(.9+.61*noise(j+6)),b-1.57)
      const g=polar(u,size*(.178+.102*noise(j+1)),b+1.57)
      if(j){
        const k=Math.sqrt(fade)*(1-(v-1/n)**5),e=Math.sqrt(fade)*(1-v**5)
        band(left,right,h,l,0x170f0d,k,0x170f0d,e)
        band(left,core,u,l,0x542b22,.38*k,0x281b20,.08*e)
        band(core,glow,g,u,mint,k*.94,jade,e*.9)
      }
      if(n>5 && (j===3 || j===6))
        fissure(u,a+(j===3?1:-1)*(.54+.23*noise(j)),len*(.18+.11*noise(j+2)),size*.52,seed+7*j,4)
      left=l;right=h;core=u;glow=g
    }
  }
  for(let i=0;i<6+tier;i++){
    const a=tau*(i+.19*Math.sin(i*4))/(6+tier)
    fissure(rock(0,a),a,r*(.84+.15*Math.sin(14*i)),.125+.037*Math.cos(i*7),i*71.2+3,10)
  }
  // 朝鏡頭的放射漸層，所有外圈頂點透明，不用矩形霧片。
  const across=V().crossVectors(eye,V(0,1,0)).normalize(),up=V().crossVectors(across,eye)
  function dust(u,w,k,a){
    const rim=b=>V().copy(u).addScaledVector(across,w*Math.cos(b)).addScaledVector(up,w*.62*Math.sin(b))
    let last=rim(a)
    for(let j=1;j<=9;j++){
      const v=rim(a+tau*j/9)
      vertex(u,0xd7b280,k);vertex(last,0xffeac5,0);vertex(v,0xffeac5,0)
      last=v
    }
  }
  for(let i=0;i<20+tier*16;i++){
    const a=i*2.4,b=sat(t/(.39+.23*Math.sin(13*i))),l=(3.35+.93*Math.cos(9*i))*b
    if(b===1)continue
    const u=polar(p,l,a,.14+3.4*b*(1-b)*(.62+.43*Math.cos(5*i)))
    const w=.21+.18*b
    dust(u,w*1.63,.52*(1-b),a)
    if(i%3===0)streak(u,polar(u,-.11,a,-.08),.024,0x765448,1-b,.005,gold,0)
  }
  return true
}
