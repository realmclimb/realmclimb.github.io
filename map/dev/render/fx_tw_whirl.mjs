// 四次揮刀只認 swing。起落從同一份 air 讀取，遠端只收到 start / swing / end 也能播放。
export function whirlCue(s,name,i,p,yaw){
  if(name==='start'){
    s.turns=[]
    s.floor=p.clone()
    s.facing=yaw
  }
  if(name==='swing' && Number.isInteger(i) && i>=0 && i<s.c.S.n && !s.turns[i]){
    s.turns[i]={i,at:s.c.time.at+s.c.time.gap*i}
    return true
  }
  if(name==='down')s.floor.copy(p)
  if(name==='end')s.tail=0
  return false
}
export function twWhirl(B,s,dt){
  const {V,tau,polar,band,streak,tier,vertex,light}=B
  const {S,time}=s.c,k=time.k,o=s.floor
  const [up,down]=S.air,t=(Math.min(s.c.t,time.cast)+(s.tail||0))/k
  if(s.tail!=null)s.tail+=dt
  if(t>=down+.44)return false
  const n=32+12*tier,violet=0x6313c3,gold=0xff9413
  // 蹬地的渦流從腳邊向外旋開。兩束氣流抬升，不畫實心圓盤。
  const lift=(t-up)/.43
  if(lift>=0&&lift<1)for(const h of [0,Math.PI]){
    let prev
    for(let j=0;j<=n;j++){
      const x=j/n,r=.2+lift*1.31+.78*x,f=h+tau*(lift+x*.6)
      const p=polar(o,r,f,.055+lift*x*.92)
      const w=.09*Math.sin(x*Math.PI)
      if(prev)streak(prev.p,p,prev.w,violet,.58*(1-lift),w,0xff9bed,.55*(1-lift))
      prev={p,w}
    }
  }
  for(const turn of s.turns){
    if(!turn)continue
    const {i}=turn,u=(t-turn.at/k)/.31
    if(u<0||u>=1)continue
    if(turn.angle==null){
      // 第一格由實際刀尖定相，缺少武器節點才退回角色朝向。
      const tip=s.blades?.[0]?.tip
      turn.y=tip&&tip.distanceToSquared(o)<9?tip.y-o.y:.68+i*.284
      turn.angle=tip && tip.distanceToSquared(o)<9 && Math.hypot(tip.x-o.x,tip.z-o.z)>.48 ?
        Math.atan2(tip.x-o.x,tip.z-o.z) : s.facing+i*Math.PI
    }
    const phase=turn.angle+tau*(.68*u-.5),alpha=1-u**1.42
    const y=turn.y+1.27*u
    let prev
    for(let j=0;j<=n;j++){
      const x=j/n,a=phase+tau*x,w=Math.sin(Math.PI*x)**.7
      const r=S.shape.r*(.59+.41*x)-.3*u
      const at=(dr,h)=>polar(o,r+dr*w,a,y+1.08*(x-.5)+.24*Math.cos(a+.3)+h*w)
      const row=[at(-.89,-.39),at(-.31,-.16),at(-.122,-.063),at(-.039,-.02),at(0,0)]
      if(prev){
        const [a,b,c,d,e]=prev,[f,g,h,l,m]=row
        band(b,g,f,a,violet,.85*alpha,0xff5fca,0)
        band(c,h,g,b,0xaf2dff,.92*alpha,violet,.91*alpha)
        band(d,l,h,c,0xfff5cd,alpha,gold,alpha)
        band(e,m,l,d,gold,alpha,0xfffbd9,alpha)
        if(tier>=3&&x>.14&&x<.93)streak(prev[5],at(-.46,-.14),.012,0xffb3fa,alpha*w,.011,gold,alpha*w)
      }
      prev=row
      if(tier>=3)row.push(at(-.46,-.14))
    }
    if(tier>=2)for(let j=0;j<tier*5;j++){
      const a=j*2.39996+phase,r=1.43+(j*.83%1)*1.24
      streak(polar(o,r,a,y),polar(o,r+.052,a+.12,y+.12),.018,j%2?gold:0xffb1ff,alpha)
    }
    if(tier>=3){light.at.copy(o);light.at.y+=y;light.col.setHex(0xbd50ff);light.k=alpha*1.9;light.far=4}
  }
  const q=(t-down)/.44
  if(q>=0 && q<1){
    if(!s.landed){s.landed=true;B.shake?.(.045,0,1);B.sound?.('impact',.42,1.4)}
    // 羽化的塵團，外緣透明。
    for(let i=0;i<8+4*tier;i++){
      const f=i*2.39996,r=.17+q*(1.05+i*.73%1)
      const p=polar(o,r,f,.06+q*.26),w=(.18+.2*q)*(.7+i*.43%1)
      const rim=a=>polar(p,Math.cos(a)*w,f+Math.PI/2,Math.sin(a)*w*.67)
      for(let j=0;j<9;j++){
        vertex(p,0xe3b27e,.59*(1-q));vertex(rim(j*tau/9),0xbb8567,0);vertex(rim((j+1)*tau/9),0xbb8567,0)
      }
    }
  }
  return true
}
