window.navDump=async()=>{
 await a2BossLoad()
 const caps={}
 const all=MOBS.slice()
 for(const sp of['wolf','boar','lynx','ibex','deer','marsh']){
  const m=all.find(o=>o.sp===sp),c=m.cb;MOBS.length=0;MOBS.push(m);PACK=null;PACK_T=0
  P.X=300;P.Y=262;P.y=gridH(300,262);CB.dead=false;CB.mode=true
  Object.assign(m,{X:290,Y:262,y:gridH(290,262),hx:290,hy:262,hide:false,net:null,o:true});m.g.visible=true
  Object.assign(c,{st:'chase',agg:true,t:0,cd:.5,capT:0,introT:0})
  for(let i=0;i<420;i++){CB.hp=1e9;CB.iframe=9;stepMobs(1/30);navTick();P.X=300+6*Math.sin(i/40);P.Y=262+6*Math.cos(i/40);if(i%40===0)await new Promise(r=>setTimeout(r))}
  caps[sp]={...CAPS[sp]}
 }
 MOBS.length=0;MOBS.push(...all)
 // 每個碰撞體是什麼東西：模型名稱、或登記它的那一行程式
 const cgName=new Map();for(const n in CGREG){const g=await CGREG[n];if(g)cgName.set(g,n)}
 for(const l of COLS.values())for(const c of l){if(c.g)c.name=cgName.get(c.g)||'?';delete c.g0}
 const objs=[],ids=new Map(),b64=a=>{const u=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)}
 const pk=v=>{
  if(typeof v==='number')return Number.isFinite(v)?v:{$n:String(v)}
  if(v===null||typeof v!=='object')return typeof v==='function'?undefined:v
  if(ids.has(v))return{$:ids.get(v)}
  const id=objs.length;ids.set(v,id);objs.push(null)
  if(ArrayBuffer.isView(v))objs[id]={$t:v.constructor.name,b:b64(v)}
  else if(Array.isArray(v))objs[id]=v.map(pk)
  else if(v instanceof Map)objs[id]={$m:[...v].map(([k,x])=>[k,pk(x)])}
  else if(v.isObject3D||v.isMaterial||v.isBufferGeometry||v.isTexture)objs[id]=null
  else{const o={};for(const k in v)if(!/^\$/.test(k)&&typeof v[k]!=='function')o[k]=pk(v[k]);objs[id]=o}
  return{$:id}
 }
 const root={G,SL,COLS,WALK,PLAZA,CVG:new Map([...CVG].map(([k,l])=>[k,l.map(e=>({x:e.x,y:e.y,s:e.s,t:e.t,radius:e.radius}))])),rockGrid,
  WALKERS:WALKERS.map(w=>({X:w.X,Y:w.Y,y:w.y})),caps,
  MOBS:all.map(m=>({sp:m.sp,extraId:m.extraId,len:m.spec.len,v:m.v,r:m.r,rad:m.rad,hx:m.hx,hy:m.hy,rig:!!m.rig,cover:!!m.cover,o:m.o}))}
 const r=pk(root)
 return JSON.stringify({r,objs})
}
