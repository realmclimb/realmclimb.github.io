// 鐵壁迎擊。僅顯示規則層已確認的格擋，不從攻擊距離猜測成功。
export function guardPulse(s,n){
  if(!Number.isInteger(n)||n<=0||n>255||n<=(s.blocks||0)||s.age>=0)return
  s.blocks=n
  s.pulse=0
}
export function gsGuard({V,polar,streak,flash,tier,light,band,shake,sound},s,dt){
  const {p,c,yaw,age:t}=s
  if(t>.44)return false
  const a=c.S.guard.arc,load=Math.min(1,(s.blocks||0)/4)
  const center=polar(p,1.06,yaw,1.07),gold=0xf48a18,hot=0xfff5c0
  const n=26+tier*10
  const pulse=Math.max(0,1-(s.pulse??1)/.26)
  if(s.pulse===0){shake?.(.18,Math.sin(yaw),Math.cos(yaw));sound?.('guardPulse',1,1)}
  if(pulse){
    for(let i=0;i<10+tier*6;i++){
      const u=i*2.4,r=(1-pulse)*(.66+.65*Math.sin(i*27)**2)
      const spark=k=>polar(center,k*r*Math.cos(u),yaw+Math.PI/2,k*r*Math.sin(u)-.25*(1-pulse)**2)
      streak(spark(1),spark(.45),.039,0xff9a20,pulse,0,hot,0)
    }
    // 擊點向外展開雙層衝擊環，外環用焦色壓住日照。
    let last
    for(let i=0;i<=n;i++){
      const u=i*2*Math.PI/n
      const point=r=>polar(center,r*Math.cos(u),yaw+Math.PI/2,r*Math.sin(u))
      const r=.2+.93*(1-pulse),q=[point(r),point(r-.032),point(r-.11)]
      if(last){
        band(last[0],q[0],q[1],last[1],0xb9490b,pulse)
        band(last[1],q[1],q[2],last[2],hot,pulse,gold,0)
      }
      last=q
    }
    flash(center,.9*pulse,gold,pulse)
    s.pulse+=dt
  }
  if(t<0){
    const k=Math.min(1,c.t/.12)*Math.min(1,Math.max(0,(c.time.at-c.t)/(c.time.at-c.S.guard.win)))
    const width=.56+.42*k
    let prev
    for(let i=0;i<=n;i++){
      const u=2*i/n-1,h=Math.sqrt(1-u*u)*width
      const row=y=>polar(p,1.03,yaw+a*u,1.06+y*h)
      const q=[row(1),row(.92),row(0),row(-.92),row(-1)]
      if(i){
        band(prev[0],q[0],q[1],prev[1],hot,k*.9,gold,0)
        band(prev[0],q[0],q[2],prev[2],gold,k*(.38+.48*pulse),gold,.024)
        band(prev[4],q[4],q[2],prev[2],gold,k*.28,gold,0)
        band(prev[4],q[4],q[3],prev[3],hot,.7*k,gold,0)
      }
      prev=q
    }
    if(s.root&&s.tip){
      streak(s.root,s.tip,.047+.14*load,gold,k*(.36+load),.03,hot,k)
      streak(s.root,s.tip,.013+.026*load,hot,k,.01,hot,k)
    }
  }else{
    const k=Math.max(0,1-t/.44)**2,r=c.S.shape.range-(c.S.shape.range-1.3)*(Math.max(0,1-t/.16)**2)
    let prev
    for(let i=0;i<=n;i++){
      const u=2*i/n-1,h=(1-u*u),a=yaw+u*c.S.shape.arc
      const edge=(w,y)=>polar(p,r-w*h,a,.99+.2*u+y*h)
      const q=[edge(0,.04),edge(0,-.04),edge(1+load,-.09),edge(.39,.14)]
      if(i){
        band(prev[0],q[0],q[1],prev[1],hot,k)
        band(prev[1],q[1],q[2],prev[2],gold,k,0xb23809,0)
        if(tier>1)band(prev[3],q[3],q[2],prev[2],hot,k*.6,gold,0)
      }
      prev=q
    }
  }
  light.at.copy(center);light.col.set(gold)
  light.k=(.26+load+3*pulse)*(t<0?1:Math.max(0,1-t/.42))
  return true
}
