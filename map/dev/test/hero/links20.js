// 由 links20.py 在本地頁面呼叫。記錄交接前後的原始影格，所有距離用毫米。
(k)=>{
const d=__dbg,C=d.CB,P=d.P,T=THREE,V=()=>new T.Vector3(),root=d.heroRoot,b=n=>root.getObjectByName('mixamorig'+n)
const actions={sw:['cleave','dash','flurry','pierce','kick','quake','judge','reap','wall','heal','blade','fire','warcry','blink','missile'],tw:['twCross','twFlurry','twBack','twFlow'],gs:['gsGuard','gsSweep','gsCrag','gsSever','gsWave','gsSky','gsLunge'],bo:['bowQuick','bowTriple','bowCharge','bowHop','bowBind','bowEagle','bowPierce','bowRain'],st:['iceSpear','thunder','frostBloom','chainBolt','meteor','nova']}
const bones=['Hips','Spine','Spine1','Spine2',...['Right','Left'].flatMap(t=>['Shoulder','Arm','ForeArm','Hand','UpLeg','Leg','Foot'].map(n=>t+n))].map(b)
const gear= k==='sw'?[C.sword]:({sh:['sword','shield'],gs:['sword'],tw:['right','left'],bo:['bow'],st:['staff']}[k].map(n=>root.getObjectByName('trial-'+n)))
if(!gear[0] || (window.__inv && __inv.arms && __inv.arms.kind() !== k))throw Error('missing '+k)
// 只查兵器中心線進入實際蒙皮的情況。排除手、前臂、衣帶，不把近距離當穿身。
const body=root.getObjectByName('Mesh_0'),gs=body.geometry,atts=gs.attributes
const tri=[],skinIds=[],tmpid=new Set(),meshPoints=[],tags=[],ray=new T.Ray(),tar=V()
for(let i=0;i<atts.position.count;i++){
 const n=body.skeleton.bones[atts.skinIndex.getX(i)].name.slice(9)
 tags[i]=/^(Hips|Spine.*|Neck|Head|(?:Right|Left)(UpLeg|Leg|Foot|ToeBase))$/.test(n)?n:''
}
for(let i=0;i<(gs.index?gs.index.count:atts.position.count);i+=3){
 const a=gs.index?gs.index.getX(i):i,c=gs.index?gs.index.getX(i+1):i+1,e=gs.index?gs.index.getX(i+2):i+2
 if(!tags[a]||!tags[c]||!tags[e])continue
 tri.push(a,c,e);tmpid.add(a);tmpid.add(c);tmpid.add(e)
}
for(const i of tmpid){skinIds.push(i);meshPoints[i]=V()}
let cacheAt=-1
function rayBody(origin,dir,lo,hi){
 if(cacheAt!==num){
  cacheAt=num
  for(const i of skinIds)body.boneTransform(i,meshPoints[i]).applyMatrix4(body.matrixWorld)
 }
 const hits=[]
 ray.set(tar.copy(origin).addScaledVector(dir,lo-.5),dir)
 for(let i=0;i<tri.length;i+=3){
  const v=ray.intersectTriangle(meshPoints[tri[i]],meshPoints[tri[i+1]],meshPoints[tri[i+2]],false,tar)
  if(v)hits.push([v.distanceTo(ray.origin)+lo-.5,tags[tri[i]]])
 }
 hits.sort((a,b)=>a[0]-b[0])
 let span=0,name=''
 for(let i=1;i<hits.length;i+=2){
  const s=Math.min(hits[i][0],hi)-Math.max(hits[i-1][0],lo)
  if(s>span){span=s;name=hits[i-1][1]+'-'+hits[i][1]}
 }
 return [Math.round(span*1000),name]
}

const rec=[],pivots=[],states=[],tmp=new T.Quaternion(),base=new T.Quaternion(),prev=[],qty=[],vec=V(),round=x=>Math.round(x*1000)/1000
const world=o=>V().setFromMatrixPosition(o.matrixWorld)
let test='',step=0,prevGear=[],num=0,still=0,stillAt=-1
const armBones=bones.filter(o=>/Arm$|Hand$|Shoulder$/.test(o.name))
const swRest=k==='sw'?b('RightHand').worldToLocal(world(C.sword)):null;const anchor=(i)=>{if(swRest)return swRest.clone().applyMatrix4(b('RightHand').matrixWorld);const left=k==='bo'||i===1;return V().set(left?.046:-.046,.084,-.017).applyMatrix4(b(left?'LeftHand':'RightHand').matrixWorld)}
const spots=['Hips','Spine2','Head','RightUpLeg','RightLeg','RightFoot','LeftUpLeg','LeftLeg','LeftFoot'].map(b)
const caps=[[0,1,.122],[2,2,.109],[3,4,.079],[4,5,.053],[6,7,.079],[7,8,.053]]
function sample(){
 d.hero.updateMatrixWorld(true)
 let deg=0,bone='',slip=0,tip=0,pen=0,part='',second=0,arm=0
 const vs=spots.map(world)
 for(let i=0;i<bones.length;i++){
  const o=bones[i],a=prev[i]?o.quaternion.angleTo(prev[i])*180/Math.PI:0
  if(a>deg){deg=a;bone=o.name.slice(9)}
  if(armBones.includes(o))arm=Math.max(arm,a)
  ;(prev[i]??=new T.Quaternion()).copy(o.quaternion)
 }
 // 雙臂連續幾格沒動。片段本身停著（時間沒走）不算
 const clock=d.heroCur?.time??0
 still=arm<.02&&clock!==stillAt?still+1:0;stillAt=clock
 let grips=[],crossing=[0,'']
 for(const [i,g] of gear.entries()){
  if(!g||!g.visible)continue
  const origin=world(g),q=g.getWorldQuaternion(tmp),z=V().set(0,k==='bo'||k==='sw'?1:0,k==='bo'||k==='sw'?0:1).applyQuaternion(q)
  const palm=anchor(i).sub(origin)
  grips.push([palm.clone().applyQuaternion(q.clone().invert()).toArray().map(round),round(origin.distanceTo(world(b('RightHand'))))])
  if(!(k==='sh'&&i))slip=Math.max(slip,palm.addScaledVector(z,-palm.dot(z)).length())
  if(k==='gs'){const a=anchor(1).sub(origin);second=a.addScaledVector(z,-a.dot(z)).length()}
  const rel=base.copy(d.hero.quaternion).invert().multiply(q)
  if(prevGear[i])tip=Math.max(tip,rel.angleTo(prevGear[i])*180/Math.PI)
  ;(prevGear[i]??=new T.Quaternion()).copy(rel)
  if(k==='sh'&&i)continue
  const [lo,hi,r]={sh:[.1,.73,.019],sw:[.1,.73,.019],gs:[-.31,1.38,.024],bo:[-.56,.56,.02],st:[-.56,.8,.022],tw:[-.07,.57,.021]}[k]
  let close=false;for(const [a,c,rad] of caps){
    const v=vs[a],w=vs[c],line=new T.Line3(v,w)
    for(let x=lo;x<=hi;x+=.035){
      const u=origin.clone().addScaledVector(z,x)
      if(k==='bo')u.addScaledVector(vec.set(0,0,1).applyQuaternion(q),-.195*Math.pow(Math.abs(x)/.57,2))
      const depth=rad+r-u.distanceTo(a===c?v:line.closestPointToPoint(u,true,vec))
      if(depth>-.062)close=true;if(depth>pen){pen=depth;part=g.name+'/'+spots[a].name.slice(9)+'/'+round(x)}
    }
  }
  if(close){
   let contact=[0,'']
   if(k==='bo'){
    for(const side of [-1,1]){
     let p=origin.clone()
     for(const [y,w] of [[.21,-.01],[.33,-.056],[.435,-.135],[.545,-.194]]){
      const n=V().set(0,y*side,w).applyMatrix4(g.matrixWorld),v=n.clone().sub(p),l=v.length()
      const c=rayBody(p,v.normalize(),0,l)
      if(c[0]>contact[0])contact=c
      p=n
     }
    }
   } else contact=rayBody(origin,z,lo,hi)
   if(contact[0]>crossing[0])crossing=contact
  }
 }
 if(!pivots.length||num===1||num===20)pivots.push(grips)
 rec.push([test,step++,round(deg),bone,round(tip),Math.round(slip*1000),Math.round(second*1000),Math.round(pen*1000),part,C.atk?.code??C.cast?.id??C.dodge?.kind??(C.guard?'guard':C.charge?'charge':'-'),round(C.blade.p),...crossing,still])
 num++
}
function f(n=1){while(n--){d.frame(1,1/60);sample()}}
function wait(cond,max=120){while(!cond()&&max-->0)f();return !!cond()}
const press=d.cbPress
function begin(t){
 d.teleport(558,250);P.head=d.cam.yaw=0;C.engagedT=50;C.st=500;C.mp=500;C.comboT=C.lightN=C.combo=0
 d.frame(10,1/60);test=t;step=-1;sample()
}
function done(){wait(()=>!C.cast&&!C.atk&&!C.dodge&&!C.charge,230);f(15)}
begin('combo')
for(let i=0;i<3;i++){press('atk');wait(()=>C.atk?.code===i,44);wait(()=>!C.atk||C.atk?.done,45)}
done()
for(const [name,n] of [['heavy',4],['charge',55]]){
 begin(name);press('heavy');f(n);press('heavyUp');done()
}
begin('guard');press('block');f(18);press('unblock');f(16)
begin('cancel');press('atk');f(12);d.keys.KeyW=true;press('dodge');f(2);d.keys.KeyW=false;done()
for(const id of actions[k]||[]){
 for(const move of ['atk','roll','heavy','hold','guard']){
  begin(move+'>'+id)
  if(move==='roll'){d.keys.KeyW=true;press('dodge');f(13);d.keys.KeyW=false}
  else if(move==='guard'){press('block');f(10);press('unblock')}
  else if(move==='heavy'||move==='hold'){press('heavy');f(move==='hold'?36:4);if(move==='heavy'){press('heavyUp');f(8)}}
  else{press('atk');f(12)}
  C.gcd=0;C.skCd={};C.mp=999
  if(C.gcdOf)for(const key in C.gcdOf)C.gcdOf[key]=0
  if(!(k==='sw'?d.skillTry(id):window.__cast20.cast(id))){states.push([id,move,'failed']);done();continue}
  states.push([id,move,C.cast?.id])
  f(3);wait(()=>!C.cast,190)
  test=id+'>'+move;step=0
  if(move==='roll'){d.keys.KeyW=true;press('dodge');f(2);d.keys.KeyW=false}
  else if(move==='guard'){press('block');f(10);press('unblock')}
  else if(move==='heavy'||move==='hold'){press('heavy');f(move==='hold'?36:4);press('heavyUp')}
  else press('atk')
  done()
 }
}
return {pivots,states,rec}
}
