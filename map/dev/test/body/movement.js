()=>{
 qa.setTide("mid",true)
 const {BRSEG,walkTop,gridH,blocked,slopeAt,waterAt,step,P,cam,keys,CB,MOBS,cbMobBody,ang,colBox,reset}=qa
 const bridges=BRSEG.map(([x,y,b,c,w,a,h])=>{
  const len=Math.hypot(b-x,c-y),u=(b-x)/len,v=(c-y)/len
  let worst=0,at,ground=0
  for(const k of [-.3,0,.3])for(const s of [1,-1]){
   let last,g0
   for(let i=-40;i<=len*5+40;i++){
    const r=s>0?i/5:len-i/5,X=x+r*u-k*w*v,Y=y+r*v+k*w*u,g=gridH(X,Y),H=walkTop(X,Y,last??g)
    if(Math.abs(H-last)>worst){worst=Math.abs(H-last);at=[r,k,s,g,H,last]}
    if(Math.abs(g-g0)>ground)ground=Math.abs(g-g0)
    last=H;g0=g
   }
  }
  return [x,y,b,c,a,h,worst,ground,...at].map(n=>+Number(n).toFixed(3))
 })
 // 凍結環境與行人，三區各以固定間距取樣八個方向。每 0.6 秒看淨位移。
 const starts=[],rechecks=[],spots=[],scan={},round=n=>+n.toFixed(3)
 window.probe=true;keys.forward=true
 function place(X,Y){Object.assign(P,{X,Y,y:walkTop(X,Y,gridH(X,Y)),vy:0,onG:true,swim:false,head:0});reset()}
 function ray(region,X,Y){
  place(X,Y)
  if(blocked(X,Y,P.y)||waterAt(X,Y)>P.y||slopeAt(X,Y)>.7)return
  starts.push([region,X,Y])
  const t=scan[region]??={n:0,jam:0,clip:0}
  for(let i=0;i<8;i++){
   t.n++;place(X,Y);cam.yaw=i*Math.PI/4
   let x=X,y=Y,j=false,c=false,peak=0,stationary=false
   for(let f=1;f<=36;f++){
    step(1/30)
    if(blocked(P.X,P.Y,P.y,true))c=true
    peak=Math.max(peak,Math.hypot(P.X-x,P.Y-y))
    if(f%18===0){
     if(Math.hypot(P.X-x,P.Y-y)<.08)j=true
     if(peak<.08)stationary=true
     peak=0;x=P.X;y=P.Y
    }
   }
   // 往牆角走再退出，可能剛好回到取樣起點。保留原始告警，再持續同方向走 0.6 秒複驗。
   if(j&&!stationary){
    rechecks.push([region,X,Y,i,round(x),round(y)])
    for(let f=0;f<18;f++){
     step(1/30)
     if(blocked(P.X,P.Y,P.y,true))c=true
    }
    j=Math.hypot(P.X-x,P.Y-y)<.08
   }
   if(j)t.jam++
   if(c)t.clip++
   if(j||c)spots.push([region,X,Y,i,round(x),round(y),+j,+c])
  }
 }
 for(let x=480;x<640;x+=8)for(let y=175;y<320;y+=8)ray('城內',x,y)
 const path=[[584,226],[516,218],[470,243],[420,250],[260,330],[300,262],[585,362]]
 for(let i=1;i<path.length;i++){
  const [x,y]=path[i-1],[a,b]=path[i],n=Math.ceil(Math.hypot(x-a,y-b)/6)
  for(let k=0;k<n;k++)for(const dy of [-6,0,6])ray('主線',Math.round(x+(a-x)*k/n),Math.round(y+(b-y)*k/n)+dy)
 }
 for(let x=215;x<650;x+=17)for(let y=210;y<405;y+=13)if(x<480||y>320)ray('野外',x,y)
 // 從高處向外走落，接著反向走。平地探測會略過這些建築和樹根上方的起點。
 const drops=[]
 for(const [x,y,i] of [[504,231,0],[504,231,3],[584,215,5],[600,183,1],[535,288,4],[546.45655,952.80739,5]]){
  place(x,y);P.y=walkTop(x,y,999);cam.yaw=i*Math.PI/4
  let clips=0,back=0
  for(let f=0;f<180;f++){
   step(1/30)
   if(blocked(P.X,P.Y,P.y,true))clips++
  }
  const a=P.X,b=P.Y
  cam.yaw+=Math.PI
  for(let f=0;f<90;f++){
   step(1/30)
   back=Math.max(back,Math.hypot(P.X-a,P.Y-b))
  }
  drops.push([x,y,i,clips,round(back)])
 }
 // 舊郵筒橋另用實際前進鍵走過雙向，從橋端外 5 公尺出發。
 const crossing=[]
 for(const [x,y,b,c] of BRSEG)if(x>438&&x<439&&y>252&&y<253){
  const len=Math.hypot(b-x,c-y),u=(b-x)/len,v=(c-y)/len
  for(const s of [1,-1]){
   place((s>0?x:b)-s*u*5,(s>0?y:c)-s*v*5)
   cam.yaw=Math.atan2(s*u,s*v)
   let frames=0,wet=false
   while(frames<300&&s*((P.X-(s>0?b:x))*u+(P.Y-(s>0?c:y))*v)<5){
    step(1/30);frames++;wet||=P.swim
   }
   crossing.push({s,frames,wet})
  }
 }
 keys.forward=false;window.probe=false
 // 空地八向，先連走 0.4 秒，再刻意背對要翻滾的方向測起手。
 const directions=[]
 for(let i=0;i<8;i++){
  const a=i*Math.PI/4,dir=a+.43
  cam.yaw=.43
  keys.forward=Math.cos(a)>.1;keys.back=Math.cos(a)<-.1
  keys.right=Math.sin(a)>.1;keys.left=Math.sin(a)<-.1
  place(470,243);P.head=cam.yaw
  for(let j=0;j<12;j++)step(1/30)
  const body=round(ang(P.head-cam.yaw)*180/Math.PI),clip=d.heroCur,speed=round(Math.hypot(P.X-470,P.Y-243)/.4)
  place(470,243);P.head=dir+Math.PI;CB.st=100
  d.cbPress('dodge')
  const yaw=round(ang(P.head-dir))
  for(let j=0;j<17;j++)step(1/30)
  directions.push({i,body,clip,speed,yaw,dist:round(Math.hypot(P.X-470,P.Y-243)),error:round(ang(Math.atan2(P.X-470,P.Y-243)-dir))})
 }
 keys.forward=keys.back=keys.left=keys.right=false
 // 在原本上坡的路面放一級比前緣高 45 公分的實心階，接著放高牆。
 const floor=gridH(470,242.05),top=floor+.45
 colBox(470,243,0,1,.6,top)
 colBox(470,245,0,2,.3,floor+3)
 place(470,241);cam.yaw=0;keys.forward=true
 let crossed=false
 for(let i=0;i<18;i++){step(1/30);if(P.Y>242.05&&P.y>=top-1e-5)crossed=true}
 const stair={crossed,stop:round(P.Y)}
 keys.forward=false
 // 髖骨局部上向量的橫向分量，衡量翻滾軸偏斜。
 const track=d.heroActs.MH_ROLL.getClip().tracks.find(t=>t.name==='mixamorigHips.quaternion')
 let tilt=0
 for(let i=0;i<track.values.length;i+=4){
  const [x,y,z,w]=track.values.slice(i,i+4)
  tilt=Math.max(tilt,Math.abs(2*(x*y-w*z)))
 }
 let m
 const angles={},chase=[]
 function use(sp){
  m=MOBS.find(o=>o.sp===sp)
  for(const o of MOBS)o.hide=o!==m
  m.net=null;m.g.visible=true
 }
 function setup(x,y,r,head,move){
  place(x,y+r)
  Object.assign(m,{X:x,Y:y,y:gridH(x,y),head,v1:0,bfOk:false})
  Object.assign(m.cb,{via:0,side:0,route:null,lockT:0,aimKey:null,agg:true,st:'chase',cd:0,t:0,force:[move]})
 }
 for(const [sp,move,r] of [['wolf','wolf_bite',4],['boar','boar_charge',5],['boar','boar_kick',2.9],['lynx','tiger_lunge',4]]){
  use(sp);angles[move]=[]
  for(let i=0;i<16;i++){
   setup(250,385,r,i*Math.PI/8,move)
   let wind=null,strike=null
   for(let j=0;j<90;j++){
    cbMobBody(m,1/30)
    const diff=round(Math.abs(ang(m.head+(m.cb.moves[move].dir||0)-Math.atan2(P.X-m.X,P.Y-m.Y)))*180/Math.PI)
    if(m.cb.st==='wind'&&wind===null)wind=diff
    if(m.cb.st==='strike'){strike=diff;break}
   }
   angles[move].push([wind,strike])
  }
 }
 use("wolf")
 colBox(250,390,0,1.6,.55,999)
 for(let i=-4;i<=4;i++){
  setup(250+i*.3,385,10,0,'wolf_bite')
  m.cb.force=[];m.cb.cd=20
  let j=0
  for(;j<300&&Math.hypot(P.X-m.X,P.Y-m.Y)>2.6;j++){
   cbMobBody(m,1/30)
   // 正式遊戲由 cbUpdate 接續處理尋路。舊版對照尚未有這個佇列。
   qa.navTick?.()
  }
  chase.push([i,j,round(m.X),round(m.Y)])
 }
 return {drops,bridges,crossing,scan,starts,rechecks,angles,chase,spots,directions,stair,tilt}
}
