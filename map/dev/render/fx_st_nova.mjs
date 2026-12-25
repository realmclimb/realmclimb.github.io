// 半球由內向外彈開。前緣白亮，後方透明，碎石各自沿拋物線滑落。
export function nova({tier,tau,band,polar,ring,flash,streak,light,shake,sound},s){
  const {p,c,age:t,tip}=s, violet=0x8543eb, pale=0xe0caff
  if(t<0){flash(tip,.1+.36*c.t/c.time.at,violet,.88);return true}
  if(t>.62)return false
  if(s.first){shake?.(.11,0,1);sound?.('impact',.7,1.4)}
  const u=Math.min(1,t/.32),r=c.S.shape.r*(1-(1-u)**2),k=Math.min(1,(.55-t)*4)
  light.at.copy(p).y+=1;light.k=Math.max(0,k)*3;light.col.set(pale)
  if(k>0){
    ring(p,r,.32*r,violet,k,.09);ring(p,r,.06*r,0xfffaff,k,.11)
    const n=28+tier*12
    for(let i=0;i<n;i++){
      const a=tau*i/n,b=tau*(i+1)/n
      const point=(j,h)=>polar(p,r*Math.cos(h),j,.1+r*Math.sin(h)*.83)
      for(const h of [0,.42,.94]){
        const end=h===0?.42:h===.42?.94:Math.PI/2
        band(point(a,h),point(b,h),point(b,end),point(a,end),h? violet:pale,k*(h?.13:.57),violet,.09*k)
      }
      if(i%3===0){
        const h=.42+.8*Math.sin(i*37)**2
        band(point(a,0),point(b,0),point(a+.03,h),point(a,h),0xffffff,.91*k,violet,0)
      }
    }
    if(tier>=3)for(let j=1;j<tier;j++)ring(p,r*(1-.08*j),.13,pale,k*.82,.12+j*.09)
    flash(polar(p,0,0,.78),1.8*k,pale,k)
  }
  for(let i=0;i<10+10*tier;i++){
    const a=i*2.4,v=t/(.42+.2*Math.sin(i*54)**2)
    if(v>1)continue
    const q=polar(p,r*(.62+.38*Math.cos(i)**2),a,.07+v*(1-v)*(1.4+4*Math.sin(i)**2))
    streak(q,polar(q,-.24,a,-.08),.045,pale,.78*(1-v))
    streak(q,polar(q,.08,a,.09),.055,0x462e55,1-v,.026,0xe4c3a5,1-v)
  }
  return true
}
