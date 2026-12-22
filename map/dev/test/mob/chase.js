// 僅注入本機測試頁，固定地面與碰撞物。沿用正式模型、植被格、移動、轉身、出招和身體修正。
window.runChase=async label=>{
 const all=MOBS.slice(),times=[],longs=[],rows=[]
 const observer=new PerformanceObserver(list=>longs.push(...list.getEntries()))
 observer.observe({entryTypes:['longtask']})
 const canvas=document.createElement('canvas')
 canvas.id='traces';canvas.width=1080;canvas.height=700
 canvas.style='position:fixed;top:0;left:0;z-index:2147483647'
 document.body.append(canvas)
 const g=canvas.getContext('2d')
 g.fillStyle='#10212c';g.fillRect(0,0,1080,700)
 g.fillStyle='white';g.font='bold 22px "Noto Sans CJK TC",sans-serif'
 g.fillText('T116   /   '+(label==='before'?'修改前':'修改後')+'      •   30 Hz      ● 起點      ◆ 玩家      — 追擊至首次出招',24,36)
 const scenes=[
  ['密集樹幹','wolf',[[0,-.65,.45],[0,.65,.45],[0,2,.52],[0,-2,.52]]],
  ['灌木叢','wolf',[],[-3,-1.5,0,1.5,3]],
  ['L 形牆角','boar',[[0,0,.3,3],[-2,3,2,.3]]],
  ['U 形牆','wolf',[[0,0,.3,3],[-3,3,3,.3],[-3,-3,3,.3]]],
  ['大片灌木','lynx',[],[-4,-2.5,-1,0,1,2.5,4]],
  ['交錯牆','boar',[[-2,-2,.25,4],[2,2,.25,4]]]
 ]
 // 舊多人測試的真實座標。主控在遠方，遠端隊友才是目標，起點已埋進植被。
 let remote
 if(label==='after'){
  const m=all.filter(o=>o.sp==='boar').at(-1),focus={X:250,Y:385,remote:true}
  MOBS.length=0;MOBS.push(m)
  P.X=470;P.Y=243
  // 重播位置也要設定同一場景的巢心，否則首格越過追擊半徑就會回巢。
  Object.assign(m,{hide:false,hx:250,hy:375,X:250,Y:375,y:gridH(250,375),head:0,v1:0,bfOk:false,
   net:{follow:false,focus,target:()=>focus,attack:0,solo:()=>false}})
  Object.assign(m.cb,{st:'chase',agg:true,t:0,cd:.5})
  if(!WOLFMOD.R.brushBlocked(CVG,CVS,m.X,m.Y,0,1,mobHalf(m),mobWidth(m))||mobClipN(m.X,m.Y,m,m.head))throw Error('原野灌木應可站立')
  let i=0
  for(;i<240&&m.cb.st==='chase';i++){
   await scheduler.yield()
   stepMobs(1/30);navTick()
  }
  if(m.cb.st!=='wind'||mobClipN(m.X,m.Y,m,m.head))throw Error('主控未脫離灌木並開始出招')
  remote=+(i/30).toFixed(3)
  m.cb.route=null
  await scheduler.yield()
 }
 async function measure(m,offset=0,budget=0){
  const path=[[m.X-offset,m.Y-offset]]
  let attack=0,stall=0
  for(let i=1;i<=240;i++){
   await scheduler.yield()
   const start=performance.now()
   stepMobs(1/30)
   if(budget){
    // T149：固定每幀搜尋步數，重播第一段剛走就誤觸繞位。只在同步的 navTick 內替換時鐘。
    const steps=m.cb.route?.flank?budget:120
    let t=0
    performance.now=()=>t+=2/(steps-.1)
    try{navTick()}finally{delete performance.now}
   }else if(typeof navTick==='function')navTick()
   times.push(performance.now()-start)
   if(m.cb.st==='wind'){attack=i/30;break}
   const x=m.X-offset,y=m.Y-offset
   for(let j=i-1;j>=0&&Math.hypot(x-path[j][0],y-path[j][1])<.2;j--)
    stall=Math.max(stall,(i-j)/30)
   path.push([x,y])
  }
  return {path,attack:+attack.toFixed(3),stall:+stall.toFixed(3)}
 }
 // T122：先用萊特岬實景。第三個起點還原停手瞬間的朝向與膠囊。
 await scheduler.yield()
 const begin=performance.now(),cape=[]
 if(typeof navTick==='function'){
  // T122 錄製時的兩叢灌木（5b27ff36）。新版植被分布已改，僅在重播頁還原。
  for(const [x,y,s] of [[598.3923987894034,347.3373312043687,1.208118110177162],
                         [595.6995941909029,350.0795665036792,1.151972922776813]]){
   const key=Math.floor(x/CVS)*1000+Math.floor(y/CVS)
   if(!CVG.has(key))CVG.set(key,[])
   CVG.get(key).push({t:'sb',x,y,s,h:gridH(x,y)})
  }
  P.X=597.3;P.Y=347.9;P.y=gridH(P.X,P.Y)
  if(!wildCover(P.X,P.Y,0,0,0,PR))throw Error('萊特岬灌木位置已變更')
  for(const sp of ['lynx','wolf','boar']){
   const m=all.find(o=>o.sp===sp),c=m.cb
   const cases=[[604.68,351.2],[590,344]]
   if(sp==='lynx')cases.push([597.976051119169,349.8775590902768,-2.34])
   // T129：玩家被擊退至灌木邊緣後停手。原地可用爪尖碰到玩家，不能撲。
   if(sp==='lynx')cases.push([598.2868382775745,349.1433173220485,-1.8355048460549719,true])
   if(label==='after'&&sp!=='wolf')cases.push([604.68,351.2,undefined,false,sp==='lynx'?40:120])
   for(const [x,y,h,edge,budget] of cases){
    P.X=edge?595.7155107861399:597.3;P.Y=edge?349.16464045301285:347.9;P.y=gridH(P.X,P.Y)
    MOBS.length=0;MOBS.push(m)
    PACK=null;PACK_T=0
    Object.assign(m,{hx:x,hy:y,X:x,Y:y,y:gridH(x,y),head:h??Math.atan2(P.X-x,P.Y-y),v1:0,hide:false,bfOk:false,net:null,uT:1})
    Object.assign(c,{st:'chase',jam:0,agg:true,t:0,cd:0,mcd:{},aimKey:null,route:null,capT:0})
    if(sp==='lynx'){
     CAPS.lynx={W:.6,F:2.51932,B:1.19}
     Object.assign(c,{capW:.6,capF:1.91932,capB:1.19,capT:10})
    }
    if(edge){
     c.capF=1.8118610575026364;c.capB=1.2000874463592708
     CAPS.lynx={W:c.capW,F:c.capF+c.capW,B:c.capB}
     if(chaseClear(m,x,y,P.X,P.Y)||!contactClear(m,P.X,P.Y+4,P.X,P.Y,4))
      throw Error('萊特岬玩家在灌木內應可近身爪擊，不能直撲')
    }else if(h!==undefined){
     // 舊路點 (596.476,348.378) 方向的第一小步，確實會更深地撞入玩家。
     if(mobSweep(m,x-.05,y-.05)!==0||!c.capBlk)throw Error('原路點未觸發玩家碰撞')
     c.capBlk=false
    }
    const {attack,stall}=await measure(m,0,budget)
    if(attack&&label==='after'){
     if(['line','leap'].includes(c.moves[c.mv].shape))throw Error('隔灌木突進 '+c.mv)
     if(!contactClear(m,m.X,m.Y,P.X,P.Y,Math.hypot(m.X-P.X,m.Y-P.Y)))throw Error('短招通道不通')
     if(mobClipN(m.X,m.Y,m,m.head))throw Error('出招時身體卡入障礙物 '+sp)
    }
    if(attack)hideTel(m)
    cape.push({sp,x,budget,attack,stall,move:attack?c.mv:null})
    c.route=null
   }
  }
 }
 // T149 #297 回巢。新版猞猁的後端在舊起點已碰到觀測台，沿東移一格，保留原路點和朝向。
 if(label==='after'){
  const src=all.find(o=>o.sp==='lynx'),X=587.2592770724038+.25,Y=350.8569729240849
  const m={...src,hx:585,hy:362,X,Y,y:gridH(X,Y),head:3.3792769793870883,net:null,
   cb:{...src.cb,st:'roam',agg:false,returning:true,capW:.6,capF:1.91932,capB:1.19}}
  MOBS.length=0;MOBS.push(m)
  if(!mobClipN(X-.25,Y,m,m.head)||mobClipN(X,Y,m,m.head))throw Error('#297 觀測台邊界已改變')
  const r=m.cb.route={tx:585,ty:362,wx:587.2613019817256,wy:353.86533120892767,
   orbit:true,escape:true,flank:true,i:0,points:[]}
  for(const _ of navFlank(m,r))await scheduler.yield()
  // 先測靜止起步的完整加速步長，再從同一位置驗證原速第一步至少 5 cm。
  const start={...m,v1:0,cb:{...m.cb,route:{...r}}}
  MOBS[0]=start  // 防止把同一隻猞猁的另一份快照算成同伴。
  navMove(start,1/30,1.72)
  if(Math.hypot(start.X-X,start.Y-Y)<(.6+11/30)/30-1e-6||mobClipN(start.X,start.Y,start,start.head))
   throw Error('#297 回巢加速第一步受阻')
  MOBS[0]=m
  r.v=1.72
  navMove(m,1/30,1.72)
  if(Math.hypot(m.X-X,m.Y-Y)<.05||mobClipN(m.X,m.Y,m,m.head))throw Error('#297 回巢第一步受阻')
 }
 // T121 四區 23 個實景端點中，六點落在 wildCover。另保留製作組回報的兩位小數座標。
 const meadow=[]
 const wolf=all.find(o=>o.sp==='wolf')
 for(const [x,y,dy=0] of [
  [261.92,220.65],
  [256.56953716583996,259.9900316446973],
  [535.4304227826327,414.5827683688061],
  [261.9221819035547,220.6536547833701],
  [263.1160387220402,220.76280132879634],
  [262.30823021978523,222.42530393038192],
  // 量到鼻尖後，原起點朝東已伸進杉樹。目標不動，從同一棵樹的側邊起步。
  [204.8503953343492,646.5820930253631,1.75]
 ]){
  MOBS.length=0;MOBS.push(wolf)
  PACK=null;PACK_T=0
  P.X=x;P.Y=y;P.y=gridH(x,y)
  Object.assign(wolf,{hx:x-13,hy:y+dy,X:x-13,Y:y+dy,y:gridH(x-13,y+dy),head:Math.PI/2,v1:0,hide:false,bfOk:false,net:null,uT:1})
  const c=wolf.cb
  Object.assign(c,{st:'chase',jam:0,agg:true,t:0,cd:.5,mcd:{},aimKey:null,route:null,capT:0})
  if(mobClipN(wolf.X,wolf.Y,wolf,wolf.head)||blocked(x,y,P.y,true)||!wildCover(x,y,0,0,0,PR))
   throw Error('T121 植被或碰撞改變 '+[x,y])
  const {attack,stall}=await measure(wolf)
  if(attack&&label==='after'){
   if(c.mv!=='wolf_snap'||chaseClear(wolf,wolf.X,wolf.Y,x,y))throw Error('隔灌木撲擊 '+[x,y,c.mv])
   if(mobClipN(wolf.X,wolf.Y,wolf,wolf.head))throw Error('灰狼出招時穿模 '+[x,y])
  }
  meadow.push({x,y,attack,stall,move:attack?c.mv:null})
  if(attack)hideTel(wolf)
  c.route=null
 }
 const base=600
 gridH=walkTop=slopeAt=()=>0;waterAt=()=>-10
 CB.dead=false;P.X=base+6;P.Y=base;P.y=0
 rockGrid.clear()
 let seed=116
 Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
 // 樹幹、灌木換物種重測，前六景仍輸出原圖。
 for(const sp of ['boar','lynx'])for(const [name,,walls,brush] of scenes.slice(0,2))
  scenes.push([name+' '+sp,sp,walls,brush])
 for(const [name,sp,walls,brush=[]] of scenes){
  seed=116
  const m=all.find(o=>o.sp===sp),c=m.cb
  MOBS.length=0;MOBS.push(m)
  PACK=null;PACK_T=0
  Object.assign(m,{hx:base-7,hy:base,X:base-7,Y:base,y:0,head:Math.PI/2,v1:0,hide:false,bfOk:false,net:null,uT:1})
  Object.assign(c,{st:'chase',jam:0,agg:true,t:0,cd:.5,mcd:{},aimKey:null,route:null,via:0,side:0,capT:0})
  CVG.clear()
  for(const y of brush){
   const e={x:base,y:base+y,t:'sb',s:1},key=Math.floor(e.x/CVS)*1000+Math.floor(e.y/CVS)
   if(!CVG.has(key))CVG.set(key,[])
   CVG.get(key).push(e)
  }
  blocked=(x,y)=>walls.some(([a,b,r,h])=>h?
   Math.abs(x-base-a)<r+PR&&Math.abs(y-base-b)<h+PR:
   Math.hypot(x-base-a,y-base-b)<r+PR)
  const index=rows.length,{path,attack,stall}=await measure(m,base)
  rows.push({name,attack,stall})
  if(index>=6)continue
  g.save();g.translate(180+360*(index%3),208+320*Math.floor(index/3))
  g.fillStyle='#1c3341';g.fillRect(-170,-148,340,304)
  g.fillStyle='white';g.font='bold 17px "Noto Sans CJK TC",sans-serif';g.fillText(name+'  /  '+m.cb.name,-152,-119)
  g.font='15px "Noto Sans CJK TC",sans-serif';g.fillText((attack?attack.toFixed(2)+' s':'8 秒逾時')+'     最長停滯 '+stall.toFixed(2)+' s',-152,136)
  g.scale(16,16)
  function disk(x,y,r){g.beginPath();g.arc(x,y,r,0,7);g.fill()}
  g.fillStyle='#a5866d'
  for(const [x,y,r,h] of walls)if(h)g.fillRect(x-r,y-h,r*2,h*2);else disk(x,y,r)
  g.fillStyle='#529569';for(const y of brush)disk(0,y,.82)
  g.strokeStyle='#63dbff';g.lineWidth=.14;g.beginPath();g.moveTo(-7,0)
  for(const [x,y] of path)g.lineTo(x,y)
  g.stroke();g.fillStyle='white';disk(-7,0,.27)
  g.fillStyle='#ffcd70';g.translate(6,0);g.rotate(Math.PI/4);g.fillRect(-.3,-.3,.6,.6);g.restore()
 }
 // T168：整段都被交疊的灌木、蕨叢和石楠覆蓋，玩家不動。實際走到命中，不只驗起手。
 if(label==='after'){
  blocked=()=>false
  CVG.clear()
  for(let i=-7;i<=7;i++){
   const e={x:base+i,y:base,t:['sb','ht','fe'][(i+7)%3],s:1.2}
   const key=Math.floor(e.x/CVS)*1000+Math.floor(e.y/CVS)
   if(!CVG.has(key))CVG.set(key,[])
   CVG.get(key).push(e)
  }
  for(const sp of ['wolf','boar','lynx']){
   const m=all.find(o=>o.sp===sp),c=m.cb
   MOBS.length=0;MOBS.push(m)
   hideTel(m);PACK=null;PACK_T=0;navQueue.length=0
   Object.assign(P,{X:base+6,Y:base,y:0})
   Object.assign(CB,{dead:false,hp:D.maxHp,hurt:null})
   Object.assign(m,{hx:base-7,hy:base,X:base-7,Y:base,y:0,head:Math.PI/2,v1:0,va:0,hide:false,bfOk:false,net:null,uT:1})
   Object.assign(c,{st:'chase',agg:true,t:0,cd:.5,mcd:{},aimKey:null,route:null,hitDone:false,guard:false,searchT:0,lockT:0,jam:0})
   const {attack,stall}=await measure(m,base)
   if(!attack||stall>.8||c.guard||['line','leap'].includes(c.moves[c.mv].shape))throw Error(sp+' 密集植被未近身出招 '+[attack,stall,c.mv])
   for(let i=0;i<60&&!c.hitDone;i++){stepMobs(1/30);navTick()}
   if(!c.hitDone||c.miss||mobClipN(m.X,m.Y,m,m.head))throw Error(sp+' 密集植被未命中')
   rows.push({name:'密集植被內 '+sp,attack,stall})
  }
 }
 // 12-18 生物生命 ×2 後，血量一律用最大生命的比例（原本寫死 80＝滿血、43／44＝低血量角頂門檻 55% 兩側）。
 // 野鹿不列入主動追擊排名。在無障礙平面分別測距離、背後反擊與低血量角頂。
 const deer=all.find(o=>o.sp==='deer')
 if(label==='after'&&(!deer?.cb||!deer.acts.D_horse_Sprint||!deer.acts.deer_charge))throw Error('野鹿或動作未載入')
 if(deer?.cb){
  CVG.clear();blocked=()=>false
  MOBS.length=0;MOBS.push(deer)
  const c=deer.cb
  const reset=(distance,h,hp)=>{
   hideTel(deer);navQueue.length=0
   Object.assign(deer,{X:base,Y:base,hx:base,hy:base,y:0,head:h,v1:0,va:0,hide:false,bfOk:false,net:null,uT:1,st:'idle',t:2})
   Object.assign(c,{st:'roam',hp,t:0,agg:false,cd:0,mcd:{},rammed:false,route:null,guard:false,returning:false,capT:0,vx:0,vy:0})
   Object.assign(P,{X:base,Y:base+distance,y:0})
   Object.assign(CB,{dead:false,mode:false,hp:D.maxHp,hurt:null})
   window.RC_SAFE=window.RC_MODAL=false
  }
  const step=()=>{stepMobs(1/60);navTick()}
  // 同一群的三隻鹿，近處跟著跑，出生圈另一端超過 45 m 的仍能遊走。
  reset(6,Math.PI,c.max)
  const herd=all.filter(o=>o.sp==='deer'&&o!==deer).slice(0,2)
  herd.forEach((o,i)=>{
   // 已在休息的鹿要同步 restFor，否則 beginPause 會重抽停留時間，嗅聞可長達 2.6 秒。
   Object.assign(o,{X:base+(i?46:14),Y:base,hx:base,hy:base,y:0,net:null,hide:false,uT:1,
    st:'idle',t:2,restFor:2,graze:false})
   Object.assign(o.cb,{st:'roam',agg:false,returning:false})
  })
  MOBS.push(...herd);step()
  if(!herd[0].cb.agg||herd[1].cb.agg||herd[1].t>=2||Math.abs(herd[1].t-(2-1/60))>1e-6)
   throw Error('同群受驚範圍或遊走異常 '+[herd[0].cb.agg,herd[1].cb.agg,herd[1].t])
  MOBS.length=1
  reset(11,Math.PI,c.max);step()
  if(c.agg)throw Error('野鹿感知過遠')
  P.Y=base+6
  for(let i=0;i<60;i++)step()
  if(c.st!=='chase'||deer.Y>=base-3||Math.abs(deer.v1-9.4)>.01)throw Error('野鹿未逃離')
  reset(2,Math.PI,c.max);step();step()
  if(c.mv!=='deer_kick'||c.st!=='wind'||c.wind!==.36)throw Error('未向後蹬')
  for(let i=0;i<34;i++)step()
  if(c.st!=='recover'||c.rec!==.45||!c.hitDone||c.miss)throw Error('後蹬未命中')
  if(label==='after'){
   reset(2,Math.PI,c.max*43/80)
   CVG.set(Math.floor(P.X/CVS)*1000+Math.floor(P.Y/CVS),[{x:P.X,y:P.Y,t:'sb',s:1.5}])
   for(let i=0;i<36;i++)step()
   if(c.mv!=='deer_kick'||!c.hitDone||c.miss||c.rammed)throw Error('草叢內後蹬失敗')
   CVG.clear()
  }
  reset(6,0,c.max*44/80);step();step()
  if(c.st==='wind')throw Error('剛好 55% 不應角頂')
  reset(6,0,c.max*43/80);step();step()
  if(c.mv!=='deer_charge'||c.st!=='wind'||c.wind!==.55||!c.rammed)throw Error('低於 55% 未角頂')
  for(let i=0;i<36&&c.st==='wind';i++)step()
  if(c.st!=='strike')throw Error('角頂未進入衝刺')
  P.X+=4
  for(let i=0;i<26&&c.st==='strike';i++)step()
  if(c.st!=='recover'||c.rec!==.6||Math.abs(deer.Y-base-7)>.001)throw Error('角頂未衝足 7 m')
  Object.assign(c,{st:'chase',cd:0,t:0})
  P.X=base;P.Y=deer.Y+5;step()
  if(c.st==='wind')throw Error('同一隻鹿重複角頂')
 }
 const end=performance.now()
 await new Promise(resolve=>setTimeout(resolve,150))
 observer.disconnect()
 times.sort((a,b)=>a-b)
 return {rows,cape,meadow,remote,frames:times.length,p95:times[Math.floor(times.length*.95)],max:times.at(-1),
  long:longs.filter(e=>e.startTime<end&&e.startTime+e.duration>begin).length}
}
