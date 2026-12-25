// 刃口和透明後緣共用角座標，收尖處不留直邊。傷痕只來自本機命中或遠端命中包。
export function gsSever({V,polar,band,tier,flash,light,streak},s){
  const {age:t,p,yaw,c}=s
  if(t<0)return true
  if(t>.56)return false
  const {range,arc}=c.S.shape, n=32+12*tier
  const u=Math.min(1,t/.16),fade=Math.max(0,1-t/.38)**1.45
  const r=range-(range-1.55)*(1-u)**2
  const sea=0x0a967f,jade=0x49ffbc,ice=0xeaffee
  if(fade){
    const edge=(radius,h,width,alpha,a0,a1,col)=>{
      let b
      for(let i=0;i<=n;i++){
        const f=i/n,a=yaw+arc*(a0+f*(a1-a0)),k=Math.sin(f*Math.PI)**.7
        const y=h+.04*Math.sin(4*a+t*9),w=width*k*(1+.12*Math.cos(13*a-t*28))
        const q=[polar(p,radius,a,y),polar(p,radius-w,a,y-w*.18),polar(p,radius-.018*k,a,y+.042*k),polar(p,radius-.016*k,a,y-.04*k)]
        if(i){
          band(b[0],q[0],q[1],b[1],col,k*alpha,sea,0)
          band(b[2],q[2],q[3],b[3],ice,k*alpha)
        }
        b=q
      }
    }
    edge(r,.83,1.23,fade,-1,1,jade)
    if(tier>=2)edge(r-.32,.76,.37,.5*fade,-.92,.68,jade)
    if(tier>=3)edge(r-.61,.93,.49,.46*fade,-.56,.94,ice)
    for(let i=0;i<4*tier;i++){
      const a=yaw+arc*Math.sin(i*2.4)*.9,y=.8+.16*Math.sin(i*9)+t*(i%3-1)
      streak(polar(p,r-.15,a,y),polar(p,r-.6-i%4*.21,a-.07,y),.026,jade,fade)
    }
    light.at.copy(polar(p,1,yaw,.8));light.k=fade*1.6;light.col.set(jade)
  }
  for(const q of s.seams||[]){
    const v=Math.max(0,t-q.t),k=Math.max(0,1-v/.36),w=.3+Math.min(.45,v*4)
    if(!k)continue
    const center=V().copy(q.p);center.y+=.87
    for(const sign of [-1,1]){
      const a=polar(center,w*sign,yaw+Math.PI/2,sign*.06)
      streak(center,a,.106,jade,k);streak(center,a,.032,ice,k)
    }
    flash(center,.35*k,jade,k)
  }
  return true
}
