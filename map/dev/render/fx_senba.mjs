import {wristLimit} from '../animation/weapon_gs.mjs'
import {paper} from './letter_mesh.mjs'
const clamp=v=>Math.max(0,Math.min(1,v))
const ease=v=>clamp(v)**2*(3-2*clamp(v))

// 從當前身形已重定向的動作取樣。收信、翻開、放手分三拍，右手稍後離開。
// 腳和骨盆固定在原施法起點，不把原招的提踵帶進來。
export function openLetter(T,acts,mix){
  if(acts.SENBA_OPEN||!acts.Spellcast_Raise||!mix)return
  const limit=wristLimit(T,19)
  const source=acts.Spellcast_Raise.getClip()
  const times=Float32Array.from({length:31},(_,i)=>i/60)
  const tracks=source.tracks.map(t=>{
    const out=t.clone(),v=t.createInterpolant(),values=[],q=new T.Quaternion(),add=new T.Quaternion()
    const left=t.name.includes('Left'),sign=left?1:-1
    for(let i=0;i<=30;i++){
      const a=(i-(left?0:1))/15
      const lift=.414*ease(a/1.05)*(1-ease((a-1.05)/.9))
      const u=/Arm|Hand|Shoulder|Spine|Head|Neck/.test(t.name)?lift:0
      const value=v.evaluate(source.duration*u)
      if(value.length!==4){values.push(...value);continue}
      q.fromArray(v.evaluate(0)).slerp(new T.Quaternion().fromArray(v.evaluate(source.duration*.46)),u/.46)
      const hold=Math.sin(Math.PI*clamp(i/16))
      if(/(Left|Right)Arm\.quaternion$/.test(t.name))
        q.multiply(add.setFromAxisAngle(new T.Vector3(0,0,1),sign*.24*hold))
      if(/Spine2\.quaternion$/.test(t.name))
        q.multiply(add.setFromEuler(new T.Euler(.12*hold,-.16*hold+.15*Math.sin(Math.PI*clamp((i-10)/20)),0)))
      if(/Hand\.quaternion$/.test(t.name))limit(q,sign)
      values.push(...q.toArray())
    }
    out.times=times;out.values=new Float32Array(values);return out
  })
  acts.SENBA_OPEN=mix.clipAction(new T.AnimationClip('SENBA_OPEN',.5,tracks))
}

// 預烘的紙面同批畫，只有翼根和封口轉動。所有位置為場景公尺。
export function letterFlock(T,scene,C){
  const g=new T.BufferGeometry(),material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false})
  const N=3*(paper.paper.length+paper.seal.length+paper.lid.length+C.cranes*(paper.bird.length+2*paper.wing.length))
  const attr=()=>new T.BufferAttribute(new Float32Array(3*N),3).setUsage(T.DynamicDrawUsage)
  const pos=attr(),col=attr()
  g.setAttribute('position',pos);g.setAttribute('color',col)
  const mesh=new T.Mesh(g,material)
  mesh.name='senba-letter';mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh)
  const colors=[0xffe5ae,0xf5ad48,0xb96624,0x782814,0xbb3322,0x7d2010].map(k=>new T.Color(k))
  const v=new T.Vector3(),origin=v.clone(),point=v.clone(),rot=new T.Euler(),m=new T.Matrix4()
  let count=0
  function stamp(part,p,scale,yaw,pitch,roll,side=0,wing=0){
    m.makeRotationFromEuler(rot.set(pitch,yaw,roll,'YXZ'))
    const a=Math.sin(wing),b=Math.cos(wing)
    for(const f of paper[part]){
      const c=colors[f[9]]
      for(let j=0;j<9;j+=3){
        const x=f[j],y=f[j+1]
        if(side)v.set(side*(.08+(x-.08)*b-(y-.1)*a),.1+(x-.08)*a+(y-.1)*b,f[j+2])
        else v.set(x,y,f[j+2])
        v.applyMatrix4(m).multiplyScalar(scale).add(p)
        pos.setXYZ(count,v.x,v.y,v.z);col.setXYZ(count++,c.r,c.g,c.b)
      }
    }
  }
  function orbit(i,t,p,out){
    const a=t*1.7+i*Math.PI*2/C.cranes
    return out.set(p.x+Math.sin(a)*1.31,p.y+1.34+.22*Math.sin(t*3+i*1.51),p.z+Math.cos(a)*1.31)
  }
  function launch(k,p){
    orbit(k.i,k.t,p,point)
    k.sx=point.x;k.sy=point.y;k.sz=point.z
  }
  function frame(p,yaw,s,pre){
    count=0
    const t=s?.t??pre
    if(t==null||s&&!s.active){mesh.visible=false;return}
    const sin=Math.sin(yaw),cos=Math.cos(yaw)
    if(t<.52){
      origin.set(p.x+sin*.68,p.y+.96+ease((t+.25)/.27)*.39,p.z+cos*.68)
      const facing=yaw+Math.PI+.59-.34*ease((t+.23)/.46),dx=Math.sin(facing),dz=Math.cos(facing)
      const size=.58*ease((t+.25)/.12)*(1-ease((t-.28)/.24))
      stamp('paper',origin,size,facing,-.18,0)
      const open=ease((t+.12)/.24)*2.96
      point.copy(origin);point.y+=size*.295;point.x-=size*.054*dx;point.z-=size*.054*dz
      stamp('lid',point,size,facing,-.18-open,0)
      point.copy(origin);point.y+=size*.02;point.x+=size*.067*dx;point.z+=size*.067*dz
      stamp('seal',point,size*(1-ease((t+.15)/.08)),facing,-.18,0)
    }
    if(s)for(let i=0;i<C.cranes;i++){
      const k=s.cranes[i]
      if(k?.done||!k&&t>=C.dur)continue
      const h=ease((t-i*.012)/.36)
      if(!h)continue
      let a=t*1.7+i*Math.PI*2/C.cranes+Math.PI/2,tilt=-.1,scale=.277
      if(k){
        const u=clamp((t-k.t)/C.fly),end=k.m.g.position,y=end.y+(k.m.cb.h||.6)
        point.set(k.sx,k.sy,k.sz).lerp(end,u);point.y+=u*(y-end.y)+Math.sin(u*Math.PI)*.81
        a=Math.atan2(end.x-k.sx,end.z-k.sz)
        tilt=-Math.atan2(y-k.sy+2.54*Math.cos(u*Math.PI),Math.hypot(end.x-k.sx,end.z-k.sz))
      }else{
        orbit(i,t,p,point)
        if(h<1){point.lerp(origin,1-h);point.y+=.46*Math.sin(h*Math.PI)}
        scale*=h*(1-ease((t-C.dur+.2)/.2))
      }
      const roll=.16*Math.sin(t*4+i),wing=.32+.51*Math.sin(t*(k?22:13)+i*1.72)
      stamp('bird',point,scale,a,tilt,roll)
      for(const side of [-1,1])stamp('wing',point,scale,a,tilt,roll,side,wing)
    }
    g.setDrawRange(0,count);mesh.visible=!!count
    if(count)pos.needsUpdate=col.needsUpdate=true
  }
  return {frame,launch,dispose(){scene.remove(mesh);g.dispose();material.dispose()}}
}

// 遠端只重播已發生的放飛。沒有目標資料時飛向送出的位置，絕不自行選怪或結算。
export function peerLetters(T,scene,C,peers){
  const live=new Map()
  function read(id,seq,k,value){
    const actor=peers()?.get(id)
    if(!actor?.g||!Number.isSafeInteger(seq)||seq<1)return
    const s=live.get(id)
    if(k===0){
      if(s||value!==0)return
      live.set(id,{actor,seq,active:true,t:0,cranes:[],fx:letterFlock(T,scene,C)})
      return
    }
    if(!s||seq!==s.seq||!Number.isInteger(k)||k<1||k>C.cranes||s.cranes[k-1]||s.t>=C.dur)return
    if(!Array.isArray(value)||value.length!==3||!value.every(Number.isSafeInteger))return
    const end=new T.Vector3().fromArray(value).multiplyScalar(.01)
    if(end.distanceTo(actor.g.position)>C.range+6)return
    const crane={i:k-1,t:s.t,m:{g:{position:end},cb:{h:.6}}}
    s.fx.launch(crane,actor.g.position);s.cranes[k-1]=crane
  }
  function step(dt){
    for(const [id,s] of live){
      s.t+=dt
      if(s.t>=C.dur+C.fly||peers()?.get(id)!==s.actor||!s.actor.g?.visible||s.actor.anim?.n==='Death_A'){
        s.fx.dispose();live.delete(id);continue
      }
      for(const k of s.cranes)if(k&&s.t>=k.t+C.fly)k.done=true
      s.fx.frame(s.actor.g.position,s.actor.f,s)
    }
  }
  return {read,step}
}
