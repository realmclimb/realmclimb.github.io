// 由 links20.py 呼叫：鐵壁迎擊收招後接每一種雙手劍動作，各種更新率與攻速。
// 每列：更新率、攻速、接的動作、雙臂最長停格（換算 60 格）、命中時劍尖和直接出招差幾毫米、反砍與後招命中時左掌離柄幾毫米、左右臂單格最大轉角
({hzs,speeds})=>{
const d=__dbg,C=d.CB,P=d.P,T=THREE,D=window.__D,root=d.heroRoot,press=d.cbPress
const bone=n=>root.getObjectByName('mixamorig'+n),sword=root.getObjectByName('trial-sword')
const arms=['Left','Right'].flatMap(t=>['Shoulder','Arm','ForeArm','Hand'].map(n=>bone(t+n)))
const prev=arms.map(()=>new T.Quaternion()),v=new T.Vector3(),m=new T.Matrix4(),out=[],usual=D.atkSpeed
let hz,log
function f(n=1){
 while(n--){
  d.frame(1,1/hz);d.hero.updateMatrixWorld(true)
  let turn=0
  arms.forEach((o,j)=>{turn=Math.max(turn,o.quaternion.angleTo(prev[j])*180/Math.PI);prev[j].copy(o.quaternion)})
  v.set(0,0,1.3).applyMatrix4(m.copy(d.hero.matrixWorld).invert().multiply(sword.matrixWorld));const tip=v.toArray()
  v.set(.046,.084,-.017).applyMatrix4(bone('LeftHand').matrixWorld).applyMatrix4(m.copy(sword.matrixWorld).invert())
  const act=C.atk||C.cast
  log.push({turn,tip,palm:1000*Math.hypot(v.x,v.y),t:act?.t??0,hit:C.atk?.hit??C.cast?.S?.at??0})
 }
}
function wait(done,s=4){for(let n=s*hz;n>0&&!done();n--)f()}
function ready(){C.gcd=0;C.skCd={};for(const k in C.gcdOf||{})C.gcdOf[k]=0}
function begin(){
 d.teleport(558,250);P.head=d.cam.yaw=0;C.engagedT=50;C.st=C.mp=500;C.comboT=C.lightN=C.combo=0
 ready();log=[];f(Math.round(hz/2));log=[]
}
function cast(id){ready();if(!__cast20.cast(id))throw Error('cast '+id)}
function act(move){
 if(move==='roll'){d.keys.KeyW=true;press('dodge');f(2);d.keys.KeyW=false}
 else if(move==='guard'){press('block');f(Math.round(.3*hz));press('unblock')}
 else if(move==='heavy'||move==='hold'){press('heavy');f(Math.round((move==='hold'?.6:.067)*hz));press('heavyUp')}
 else if(move==='atk')press('atk')
 else cast(move)
 wait(()=>!C.cast&&!C.atk&&!C.dodge&&!C.charge);f(Math.round(hz/4))
}
const strike=L=>L.find(r=>r.hit>0&&r.t>=r.hit),mm=x=>Math.round(1000*x)
const stall=L=>{let run=0,most=0;for(const r of L){run=r.turn<.02?run+1:0;most=Math.max(most,run)}return Math.round(most/hz*600)/10}
try{
 for(hz of hzs)for(const speed of speeds)for(const move of ['atk','roll','heavy','hold','guard','gsSweep','gsCrag','gsSever','gsWave','gsSky','gsLunge']){
  D.atkSpeed=speed
  begin();act(move);const plain=strike(log)
  begin();cast('gsGuard');f(2);wait(()=>!C.cast)
  const own=strike(log),cut=log.length
  act(move);const hit=strike(log.slice(cut))
  const gap=plain&&hit?mm(Math.hypot(...hit.tip.map((x,i)=>x-plain.tip[i]))):0
  out.push([hz,speed,move,stall(log),gap,Math.round(own.palm),Math.round(hit?.palm??0),Math.round(Math.max(...log.map(r=>r.turn)))])
 }
}finally{D.atkSpeed=usual}
return out
}
