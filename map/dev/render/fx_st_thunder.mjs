const forks=[4,9,2,7,12,5],scales=[2.95,1.5,.82,.32],opacityScale=[.12,.44,.97,1]
// 以主電流、分叉共用的折線畫三層光。彎折處相鄰兩節共享截面。
export function bolt(B,a,b,w,k,seed,glow=0xffad16,core=0xfff698,n=10,fork=false){
  const {V,band,tier,eye,polar}=B
  const checkpoint=B.save?.()
  // 分支也呼叫 bolt，不能覆蓋主幹的點。
  const path=fork?(B.trunk??=[]):(B.branch??=[])
  path[0]=a
  for(let i=1;i<n;i++){
    const t=i/n,v=Math.sin(t*Math.PI)**.52*w
    const q=V().lerpVectors(a,b,t)
    q.x+=v*(1.6*Math.sin(seed+i*.92)+Math.sin(i*4.33+seed))
    q.z+=v*(1.8*Math.cos(i*1.08-seed)+Math.cos(i*5.5+seed))
    q.y+=v*.62*Math.cos(i*5.35+seed)
    path[i]=q
  }
  path[n]=b
  if(fork){
    for(let j=0;j<2+tier;j++){
      const i=forks[j],root=path[i],angle=2.4*j
      const end=polar(root,.72+.58*Math.sin(i)**2,angle,-.31*i)
      bolt(B,root,end,.037,k*.95,seed+j,0x66c4ff,0xc5f9ff,9)
    }
  }
  for(let layer=0;layer<4;layer++){
    const scale=scales[layer],alpha=opacityScale[layer],col=layer===3?0xffffff:glow
    const to=layer===3?0xfbffff:layer===2?core:glow
    let left,right,opacity
    for(let i=0;i<=n;i++){
      const axis=V().subVectors(path[Math.min(i+1,n)],path[Math.max(0,i-1)])
      const offset=V().crossVectors(axis,eye).normalize()
      const u=i/n,r=w*scale*(.8+.23*Math.sin(i*4+seed))*(fork?(1+.72*Math.exp(-i)):1-u*.98)
      const nextL=V().copy(path[i]).addScaledVector(offset,r),nextR=V().copy(path[i]).addScaledVector(offset,-r)
      const fade=alpha*k*(fork?1:1-u*u)
      if(i)band(left,right,nextR,nextL,col,opacity,to,fade)
      left=nextL;right=nextR;opacity=fade
    }
  }
  path.length=0
  B.rewind?.(checkpoint)
}
export function thunder(B,s){
  const {tier,V,polar,flash,light,ring,streak,shake,sound}=B
  const {c,tip,age:t,target:p}=s, gold=0xffbf21
  if(t<0){
    const u=c.t/c.time.at
    for(let i=0;i<=tier;i++){
      const a=polar(tip,.19+.2*u,3*i+c.t*7,.13*Math.sin(i+c.t*10))
      bolt(B,tip,a,.015,.85,i+c.t*9,gold,0x9beeff,5)
    }
    flash(tip,.16+.26*u,gold,.9)
    return true
  }
  if(!p)return t<.65
  if(!s.lit){s.lit=true;shake?.(.14,0,-1);sound?.('impact',.94,1.32)}
  if(t>.89)return false
  const k=Math.min(1,(.89-t)*2),r=c.S.shape.r
  const pulse=Math.max(0,1-t/.27)+.67*Math.exp(-(((t-.19)*24)**2))
  light.at.copy(p).y+=.72;light.k=pulse*3.2;light.col.set(0xffd34a)
  ring(p,r,r*.33,0xf29212,k*.34,.08)
  ring(p,r*.95,.04,0xffe596,k*.56,.085)
  const jitter=Math.sin(t*36)
  if(pulse>.02){
    const peak=V().copy(p);peak.y+=8;peak.x+=.52;peak.z-=.73
    bolt(B,p,peak,.153,pulse,1.6+jitter*.45,gold,0xffed7a,22,true)
    flash(polar(p,0,0,.26),.62*pulse,gold,pulse)
  }
  for(let i=0;i<5+tier*3;i++){
    const a=i*2.4,u=(i*.618+t*2.3)%1
    const q=polar(p,r*(.4+.5*u),a,.1+.12*Math.sin(u*3))
    bolt(B,q,polar(q,.6,a+1.6,.06),.034,k*(1-u),i+jitter,0xffaf17,0xfdfdcb,6)
    if(t<.33)streak(q,polar(q,.25+.58*u,a,.24+.89*Math.sin(i*7)**2),.016,0xffdf84,k)
  }
  return true
}
