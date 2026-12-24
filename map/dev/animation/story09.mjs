// 第七盞。局部 +z 順岸坡朝河，+x 沿柱身朝斷口；高度仍用世界公尺。
import { Puppet, ease, walkPath, supportPose } from './rescue_motion.mjs'
const sides = [['Left', -1], ['Right', 1]]
const mix = (a,b,k) => a+(b-a)*k
export function rescue09(T, pin, ground, bort, root) {
 const V=(...p)=>new T.Vector3(...p)
 const yaw=Math.atan2(pin.down[0],-pin.down[1]), quat=new T.Quaternion().setFromAxisAngle(V(0,1,0),yaw)
 const origin=V(pin.x-600,0,550-pin.y).add(V(-1.85,0,0).applyQuaternion(quat))
 const matrix=new T.Matrix4().makeRotationFromQuaternion(quat).setPosition(origin), stage={matrix,quat}
 const world=p=>p.clone().applyMatrix4(matrix)
 const map=p=>{const v=world(p);return [v.x+600,550-v.z,v.y]}
 const G=(x,z)=>ground(...map(V(x,0,z)))
 const b=new Puppet(T,bort), h=new Puppet(T,root,root.scale.x)
 const path=walkPath(T,[[.18,1.42],[698.7,653],[701,657],[703.5,662],[707.5,667.5]].map(([x,z],i)=>{
  if(!i)return [x,z]
  const p=V(x-600,0,550-z).sub(origin).applyQuaternion(quat.clone().invert())
  return [p.x,p.z]
 }),1.68)
 function trapped(t){
  const pull=ease(1.15,2.85,t),rise=ease(2.9,4.12,t),sit=ease(.96,2,t)
  const z=.5483+.87*pull
  b.begin(0,G(0,z)+.306+.26*rise,z,Math.PI)
  const pitch=[-2.16,-1.74,-1.29,-1.05,-.64,-.36].map((a,i)=>mix(a+sit*.14,[.08,.16,.19,.24,.28,.29][i],rise))
  b.spine(pitch,-.44*(1-rise),0,-.61*(1-rise))
  for(const [s,k] of sides){
   const x=k*.15
   b.turn(s+'UpLeg',k>0?-2.99:-1.953,0,k*.06).turn(s+'Leg',k>0?-2.019:-1.869).turn(s+'Foot',k>0?-.47:-.666)
   if(rise){
    const a=b.pos(s+'Foot').clone(),fz=1.24+k*.05
    a.lerp(V(x,G(x,fz)+b.height(s+'Foot'),fz),rise)
    b.ankle(s,a,mix(-.666,-.36,rise),Math.PI,V(k*.45,1,-rise))
   }
   const w=b.pos(s+'Arm').clone().add(V(.19*k,-.04,-.13))
   b.hand(s,w,V(k*.2,.35,-1).normalize(),V(-k,0,0),V(k,-.25,.3))
  }
 }
 // 只讓這一鏡的浪頭漫上坡，材質、泡沫沿用正式河面，不碰潮位或可站高度。
 let wave,elapsed=0
 function surge(open,dt,waterMesh){
  if(!open){if(wave)wave.visible=false;elapsed=0;return}
  if(!wave){
   const pos=[],ix=[],bank=[],flow=[]
   for(let j=0;j<=20;j++)for(let i=0;i<=20;i++){
    const x=(i-10)*.5,z=j*.4-1,p=world(V(x,0,z)),k=pos.length/3
    pos.push(p.x,-1.4*ease(2,5,Math.hypot(x,z-2.8)),p.z)
    bank.push(4,4,Math.max(0,1.6-G(x,z)));flow.push(-.8,.6)
    if(i*j)ix.push(k-22,k-1,k,k,k-21,k-22)
   }
   wave=waterMesh(pos,ix,bank,flow)
  }
  wave.visible=true;elapsed+=dt
  wave.position.y=1.14+.44*ease(0,3.6,elapsed)+.042*Math.sin(3.7*elapsed)
 }
 function view(eye,at){return {eye:map(V(...eye)),at:map(V(...at))}}
 function fall(t){
  const u=ease(.55,1.95,t),v=ease(2.05,3.28,t)
  return view([-1.36-.54*u,2.72+.39*u-.69*v,2.21+.71*u-.94*v],
   [.22+1.1*u-1.32*v,2.88+1.17*u-1.8*v,.42+.27*v])
 }
 const choice=view([1.54,3.32,1.13],[0,2.07,1.36])
 function restore(){b.restore();h.restore()}
 function dispose(){restore();if(wave){wave.removeFromParent?.();if(wave.parent)wave.parent.remove(wave);wave.geometry.dispose()}}
 return {b,h,stage,G,map,world,path,trapped,choice,fall,surge,restore,dispose}
}
