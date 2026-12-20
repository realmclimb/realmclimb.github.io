// 由 bodycol.py 載入執行，說明見該檔
// 身體碰撞量測：依情境擺主角與生物，固定亂數，跑 N 格（1/30 秒），逐格統計重疊／穿牆／擊退入牆／撲擊落點
(arg)=>{const d=__dbg,P=d.P,CB=d.CB,HR=.36,TOL=.10;
 let s=arg.seed||7;const rnd=()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
 const render=d.renderer.render;d.renderer.render=()=>{};
 const CLp=(v,a,b)=>v<a?a:v>b?b:v;
 function seg(p1x,p1y,q1x,q1y,p2x,p2y,q2x,q2y){const d1x=q1x-p1x,d1y=q1y-p1y,d2x=q2x-p2x,d2y=q2y-p2y,rx=p1x-p2x,ry=p1y-p2y,a=d1x*d1x+d1y*d1y,e=d2x*d2x+d2y*d2y,f=d2x*rx+d2y*ry;let S=0,T=0;
  if(a<1e-9){if(e>1e-9)T=CLp(f/e,0,1)}else{const c=d1x*rx+d1y*ry;if(e<1e-9)S=CLp(-c/a,0,1);else{const b=d1x*d2x+d1y*d2y,den=a*e-b*b;S=den>1e-9?CLp((b*f-c*e)/den,0,1):0;T=(b*S+f)/e;if(T<0){T=0;S=CLp(-c/a,0,1)}else if(T>1){T=1;S=CLp((b-c)/a,0,1)}}}
  return Math.hypot(p1x+d1x*S-p2x-d2x*T,p1y+d1y*S-p2y-d2y*T)}
 const cap=m=>{const c=m.cb;return c&&c.capW?[c.capW,c.capF,c.capB]:[m.r*.6,0,0]};
 const ends=m=>{const [w,F,B]=cap(m),fx=Math.sin(m.head),fy=Math.cos(m.head);return [m.X-fx*B,m.Y-fy*B,m.X+fx*F,m.Y+fy*F,w]};
 const heroGap=m=>{const e=ends(m);return seg(e[0],e[1],e[2],e[3],P.X,P.Y,P.X,P.Y)-e[4]-HR};
 const mmGap=(a,b)=>{const e=ends(a),f=ends(b);return seg(e[0],e[1],e[2],e[3],f[0],f[1],f[2],f[3])-e[4]-f[4]};
 const PTS=[0,.5,-.5,1,-1];
 const clipN=m=>{const half=Math.max(0,(m.spec.len||1)*.4-.35),fx=Math.sin(m.head),fy=Math.cos(m.head),sy=d.walkTop(m.X,m.Y,m.y+.05);let n=0;for(const k of PTS)if(d.blocked(m.X+fx*half*k,m.Y+fy*half*k,sy,true))n++;return n};
 // ---- 回歸：側身貼著狼擊殺後要走得出去（T48 審查 P1）----
 if(arg.scn==='corpse'){d.teleport(250,385);d.frame(3,1/30);d.cbSpawnWolves(1,'wolf');const m=d.MOBS.find(q=>q.sp==='wolf'&&q.cb&&q.cb.agg);d.frame(10,1/30);
  const probe=()=>{let n=0;const x=P.X,y=P.Y;for(let k=0;k<16;k++){const a=k*Math.PI/8;if(d.tryMove(x+Math.sin(a)*.15,y+Math.cos(a)*.15))n++;P.X=x;P.Y=y}return n};
  const put=()=>{m.X=249;m.Y=385;m.head=0;m.hx=249;m.hy=385;P.X=250;P.Y=385};put();const alive=probe();d.teleport(249.3,385.2);const tpGap=+heroGap(m).toFixed(2);put();   /* Codex #104：傳送落點在活狼身體裡要被挪出來 */
  m.cb.st='dead';m.cb.hp=0;m.cb.t=0;m.cb.vx=m.cb.vy=0;m.cb.noRespawn=1;put();const dead=probe();d.frame(60,1/30);put();const dead2=probe();
  let w=0;for(let i=0;i<40;i++){const x=P.X;d.tryMove(P.X+.15,P.Y);w+=P.X-x}
  d.renderer.render=render;return {scn:'corpse',alive,tpGap,dead,dead2,walk:+w.toFixed(2),ok:tpGap>-.05&&dead>0&&dead2>0&&w>1}   /* 走出狼的圓（r+PR≈1.2 m）就算；再往外是地形與樹 */}
 // ---- 情境 ----
 for(const m of d.MOBS){if(m.sp==='lynx')m.hide=true}
 const sc=arg.scn;let H,mobs=[];
 const free=(x,y)=>!d.blocked(x,y,d.walkTop(x,y,999),true);
 if(sc==='field'||sc==='lynx'){H=[250,385]}
 else if(sc==='wallM'||sc==='wallH'){const X0=490,Y0=286;const side=free(X0-4,Y0)?-1:1;H=sc==='wallM'?[X0+side*(1.3+4.2),Y0]:[X0+side*(1.3+.75),Y0];arg._side=side}
 else if(sc==='dock'){H=[638,220]}
 d.teleport(H[0],H[1]);d.frame(3,1/30);
 const sp=arg.sp||{wolf:3,boar:2};for(const k in sp)if(k!=='lynx')d.cbSpawnWolves(sp[k],k);
 if(sp.lynx)window.__demo.lynx(true,P.X+6,P.Y+4);
 for(const m of d.MOBS)if(m.cb&&m.cb.agg&&!m.hide)mobs.push(m);
 // 牆邊／碼頭：把生物直接擺到指定位置（貼牆、甲板上）
 if(sc==='wallM'){const side=arg._side;mobs.forEach((m,i)=>{m.X=490+side*(1.3+1.6);m.Y=286+(i-(mobs.length-1)/2)*2.6;m.head=Math.atan2(P.X-m.X,P.Y-m.Y);m.hx=m.X;m.hy=m.Y})}
 // 舊點 (634,226) 貼接道外緣，第一格就有身體取樣點在障礙內，深水上也無法自行退出。
 // 由甲板中線起步，保留碼頭的碰撞與落水檢查。
 if(sc==='dock'){const L=[[638,213],[637,226],[641,231],[636,209],[640,236]];mobs.forEach((m,i)=>{const q=L[i%L.length];m.X=q[0];m.Y=q[1];m.head=Math.atan2(P.X-m.X,P.Y-m.Y);m.hx=m.X;m.hy=m.Y;m.y=d.walkTop(m.X,m.Y,999)})}
 Math.random=rnd;
 const R={scn:sc,n:mobs.length,sp:mobs.map(m=>m.sp),frames:0,hmF:0,hmMax:0,hmEv:0,mmF:0,mmMax:0,mmEv:0,clipF:0,clipEv:0,kbF:0,kbClip:0,heroWall:0,heroKbF:0,heroKbWall:0,under:0,landN:0,landHero:0,landClip:0,passThru:0,airHM:0,hurt:0,hpLost:0,heroBlockedMove:0,};
 const prevHM=new Map(),prevMM=new Map(),prevClip=new Map(),prevAl=new Map(),prevSt=new Map();
 const hp0=CB.hp;const N=arg.frames||300;const times=[];
 for(let f=0;f<N;f++){
  // 主角行為：每 18 格輕攻擊一次；其餘時間有 1/2 的格子朝最近的生物走（走進身體）；wallH 背靠牆不動
  if(sc!=='wallH'){if(f%18===0&&!CB.atk&&!CB.dodge)d.cbPress('atk');
   else if(f%36>18&&!CB.atk){let b=null,bd=1e9;for(const m of mobs){if(m.cb.st==='dead')continue;const q=Math.hypot(m.X-P.X,m.Y-P.Y);if(q<bd){bd=q;b=m}}if(b&&bd>.05){const x0=P.X,y0=P.Y;d.tryMove(P.X+(b.X-P.X)/bd*.15,P.Y+(b.Y-P.Y)/bd*.15);if(P.X===x0&&P.Y===y0)R.heroBlockedMove++}}}
  const t0=performance.now();d.frame(1,1/30);times.push(performance.now()-t0);R.frames++;
  if(CB.hp<=1)CB.hp=200;   // 不讓主角死掉中斷測試（只影響血量，不影響碰撞）
  // ---- 統計 ----
  const live=mobs.filter(m=>m.cb.st!=='dead'&&m.cb.agg&&!m.hide);
  for(const m of live){const c=m.cb,air=c.lift>.3;
   if(air&&heroGap(m)<-TOL&&!CB.dodge)R.airHM++;if(!air){const g=heroGap(m);const o=g<-TOL;if(o){R.hmF++;R.hmMax=Math.max(R.hmMax,-g)}if(o&&!prevHM.get(m))R.hmEv++;prevHM.set(m,o)}
   const cn=clipN(m);if(cn>0)R.clipF++;if(cn>0&&!prevClip.get(m))R.clipEv++;prevClip.set(m,cn>0);
   if(Math.hypot(c.vx||0,c.vy||0)>.2){R.kbF++;if(cn>0)R.kbClip++}
   if(m.y<d.gridH(m.X,m.Y)-.3&&d.waterAt(m.X,m.Y)<m.y)R.under++;
   // 撲擊／衝撞：結束那一格看落點
   const st=c.st,ps=prevSt.get(m);const M=c.moves[c.mv];
   if(ps==='strike'&&st!=='strike'&&M&&(M.shape==='leap'||(M.dash||0)>=3)){R.landN++;if(heroGap(m)<-TOL)R.landHero++;if(cn>0)R.landClip++}
   if(st==='strike'&&M&&(M.shape==='line'||M.shape==='leap')){const fx=Math.sin(m.head),fy=Math.cos(m.head),dx=P.X-m.X,dy=P.Y-m.Y,al=dx*fx+dy*fy,sd=Math.abs(dx*fy-dy*fx);const pa=prevAl.get(m);if(pa!==undefined&&pa>0&&al<-(cap(m)[2])&&sd<cap(m)[0]+HR&&!air)R.passThru++;prevAl.set(m,al)}else prevAl.delete(m);
   prevSt.set(m,st)}
  for(let i=0;i<live.length;i++)for(let j=i+1;j<live.length;j++){const a=live[i],b=live[j];if(a.cb.lift>.3||b.cb.lift>.3)continue;const g=mmGap(a,b),o=g<-TOL;if(o){R.mmF++;R.mmMax=Math.max(R.mmMax,-g)}const key=mobs.indexOf(a)*9+mobs.indexOf(b);if(o&&!prevMM.get(key))R.mmEv++;prevMM.set(key,o)}
  const hw=d.blocked(P.X,P.Y,P.y,true);if(hw)R.heroWall++;if(Math.abs(CB.kx)+Math.abs(CB.ky)>.5){R.heroKbF++;if(hw)R.heroKbWall++}
  if(!P.swim&&P.y<d.gridH(P.X,P.Y)-.3)R.under++;
  if(arg.shotAt&&arg.shotAt.includes(f)){render.call(d.renderer,d.scene,d.camera);R.shots=R.shots||[];R.shots.push([f,d.renderer.domElement.toDataURL('image/jpeg',.9),live.map(m=>+heroGap(m).toFixed(2))])}
 }
 R.hpLost=Math.round(hp0-CB.hp);R.hurt=CB.stats?CB.stats.hits||0:0;
 const a=times.slice().sort((x,y)=>x-y);R.p50=+a[a.length>>1].toFixed(2);R.p95=+a[Math.ceil(a.length*.95)-1].toFixed(2);
 for(const k of['hmMax','mmMax'])R[k]=+R[k].toFixed(2);
 R.capW=Object.fromEntries(mobs.map(m=>[m.sp,cap(m).map(v=>+v.toFixed(2))]));
 d.renderer.render=render;return R}
