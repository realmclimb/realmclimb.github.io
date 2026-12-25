// 衝擊沿球殼往外傳。弧片兩端同時收細、褪色，避開球頂的共點。
export function nova(B,s){
  const {tier,tau,band,polar,ring,flash,light,shake,sound}=B
  const {p,c,age:t,tip}=s, violet=0x7545d6, pale=0xd4c2ff
  if(t<0){flash(tip,.08+.19*c.t/c.time.at,violet,.7);return true}
  if(t>.67)return false
  if(s.first){shake?.(.11,0,1);sound?.('impact',.7,1.4)}
  const u=Math.min(1,t/.32),r=c.S.shape.r*(1-(1-u)**2),k=Math.max(0,Math.min(1,(.55-t)*4))
  light.at.copy(p).y+=1;light.k=k*3;light.col.set(pale)
  if(k>0){
    ring(p,r,.26*r,violet,k,.09)
    ring(p,r,.046*r,0xfffaff,k,.11)
    const n=36+tier*10,point=(a,h)=>polar(p,r*Math.cos(h),a,.1+r*Math.sin(h)*.84)
    // 球殼輪廓接近視線切線時柔化。逐頂點計算，保留掠過的衝擊波紋。
    const camera=B.camera?.()?.position
    function shell(a,h,col,alpha){
      const q=point(a,h)
      const view=camera?B.V().subVectors(camera,q).normalize():B.eye
      const cos=Math.cos(h)
      const f=Math.min(1,Math.abs(cos*(view.x*Math.sin(a)+view.z*Math.cos(a))+view.y*Math.sin(h)/.84)/.49)
      B.vertex(q,col,alpha*f*f*(3-2*f))
    }
    for(let i=0;i<n;i++){
      const a=tau*i/n,b=tau*(i+1)/n
      for(const h of [0,.14,.42,.94,1.28]){
        const end=h===0?.14:h===.14?.42:h===.42?.94:h===.94?1.28:1.56
        const fade=h=>h===0?.58:h===.14?.28:h===.42?.10:h===.94?.055:h===1.28?.024:0
        const lo=k*fade(h),hi=k*fade(end),col=h===0?pale:violet
        shell(a,h,col,lo);shell(b,h,col,lo);shell(b,end,violet,hi)
        shell(b,end,violet,hi);shell(a,end,violet,hi);shell(a,h,col,lo)
      }
    }
    // 每一道波有自己的相速、弧長、斜度和羽化過渡。
    for(let j=0;j<7+tier*3;j++){
      const seed=j*2.39996,v=(t*(1.1+.37*Math.sin(j))+.618*j+.11)%1
      const angle=seed+v*.4,length=1.15+.94*Math.sin(j*7)**2
      const height=(1-v)**1.5*1.36+.045,alpha=k*Math.sin(Math.PI*v)**.55
      const slices=12+tier*4
      function sample(x){
        const a=angle+length*x,h=height*(1+.13*Math.sin(a*3+seed))+.028*Math.cos(6*a+v*7)
        const w=Math.sin(Math.PI*x)**.75*(.043+.137*(.5+.5*Math.sin(a*4+seed)))
        return [point(a,h),point(a,h+w*.20),point(a,h+w)]
      }
      let prev=sample(0)
      for(let i=1;i<=slices;i++){
        const next=sample(i/slices)
        band(prev[1],next[1],next[2],prev[2],0xb297ff,alpha*.65,0x6734cc,0)
        band(prev[0],next[0],next[1],prev[1],0xffffff,alpha*.94,pale,alpha*.48)
        prev=next
      }
    }
    if(tier>=3)for(let j=1;j<tier;j++)ring(p,r*(1-.08*j),.085,pale,k*.6,.065+j*.046)
  }
  chips(B,p,r,t,.66,9+tier*6)
  return true
}

// 翹起的石片，有受光頂面、暗色斷面，沿途落回地面。
export function chips({polar,vertex,band,streak},p,r,t,life,count){
  for(let i=0;i<count;i++){
    const a=i*2.39996,v=t/(life*(.64+.36*Math.sin(i*54)**2))
    if(v>=1)continue
    const q=polar(p,r*(.63+.37*Math.cos(i*5)**2),a,.065+v*(1-v)*(1.2+3.2*Math.sin(i)**2))
    const w=(.038+.092*Math.cos(i*7)**4)*Math.min(1,(1-v)*5),k=Math.min(1,4*(1-v))
    const h=w*Math.sin(v*9+i),f=a+v*2
    const l=polar(q,w,f,h),b=polar(q,w*.69,f+1.85),e=polar(q,-w*.97,f,-h),d=polar(q,w*.52,f-1.41)
    band(l,b,e,d,0xb99978,k,0x735244,k)
    const o=polar(q,0,0,-w*.65)
    for(const [x,y] of [[l,b],[b,e],[e,d],[d,l]]){
      vertex(x,0x624439,k);vertex(y,0x442c34,k);vertex(o,0x2e2028,k)
    }
    streak(l,b,.008,0xf0c59d,k,.004,0xe4bb96,k)
  }
}
