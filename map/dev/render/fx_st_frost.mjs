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
