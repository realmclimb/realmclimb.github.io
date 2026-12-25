import {serverClock} from '../game/gametime.mjs'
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

// 金箔、墨痕與尾光共用一批。用一般透明混色，避免夜裡多道光帶疊白。
function gild(T,parent){
  const g=new T.BufferGeometry(), N=4608
  const attr=n=>new T.BufferAttribute(new Float32Array(N*n),n).setUsage(T.DynamicDrawUsage)
  const pos=attr(3),col=attr(4)
  g.setAttribute('position',pos);g.setAttribute('color',col)
  const mat=new T.MeshBasicMaterial({transparent:true,vertexColors:true,side:T.DoubleSide,toneMapped:false,depthWrite:false})
  const mesh=new T.Mesh(g,mat)
  parent.add(mesh);mesh.frustumCulled=false;mesh.renderOrder=18
  let n=0
  const gold=new T.Color(0xff9a08),shine=new T.Color(0xffed87),ink=new T.Color(0xb34403)
  function put(p,c,k){
    pos.setXYZ(n,p.x,p.y,p.z);col.setXYZW(n++,c.r,c.g,c.b,k)
  }
  const pool=Array.from({length:96},()=>new T.Vector3())
  let j=0
  const off=(p,x,y,z)=>pool[j++%pool.length].set(p.x+x,p.y+y,p.z+z)
  function strip(p,q,h,w,c,k,e){
    const a=off(p,0,h,0),b=off(q,0,w,0)
    put(p,c,k);put(q,c,e);put(a,c,k)
    put(a,c,k);put(q,c,e);put(b,c,e)
  }
  function shower(p,t,big,open=false){
    const u=t/(open ? .8:big ? .58:.39)
    if(u<0||u>=1)return
    const fade=1-ease((u-.46)/.54),size=open?1.33:big?1.92:.88
    if(big||open){
      const r=size*(1-(1-u)**3),at=a=>off(p,r*Math.cos(a),.18*Math.sin(3*a+u*5),r*Math.sin(a))
      for(let i=0;i<48;i++){
        const b=i*Math.PI/24+u,h=i=>.086*Math.sin((i%12)*Math.PI/12)
        strip(at(b),at(b+Math.PI/24),h(i),h(i+1),gold,fade*.87,fade*.87)
        strip(at(b),at(b+Math.PI/24),-.019,-.019,shine,fade*.96,fade*.96)
      }
    }
    for(let i=0;i<(open?32:big?42:16);i++){
      const a=i*2.4+u*(open?1.72:.66),r=size*(1-(1-u)**3)*(.74+.24*Math.sin(i*12))
      const x=Math.sin(a),z=Math.cos(a)
      const y=size*(u*(1.2+.86*Math.cos(i*4))-1.54*u*u)
      const v=off(p,x*r,y,z*r)
      if(i%2===0){
        const l=size*(.106+.061*Math.sin(i*8))
        const dx=l*Math.sin(a+u*7),dz=l*Math.cos(a+u*7)
        const b=off(v,dx,l*.46,dz),c=off(v,-dz*.53,-l,dx*.53)
        put(v,ink,fade);put(b,shine,fade);put(c,gold,fade)
        put(c,gold,fade);put(b,shine,fade);put(off(c,dx,l*.62,dz),shine,fade)
      }else{
        // 三筆斷墨，不使用字形。開信時收成水滴。
        const l=.125*size
        let q=v
        for(let b=0;b<3;b++){
          const d=open ? .26:.76*Math.cos(i+2*b)
          const next=off(q,l*(z*d+x*.2),l*(open?1:.48+.4*Math.sin(i*b)),l*(z*.2-x*d))
          strip(q,next,l*(b===1?.56:.26),b===2?0:l*.55,b===1?shine:gold,fade,fade)
          q=next
        }
      }
    }
  }
  function trail(path,k){
    for(let i=1;i<path.length;i++){
      const a=(i-1)/(path.length-1),b=i/(path.length-1)
      strip(path[i-1],path[i],.105*a,.105*b,gold,a*a*k,b*b*k)
      strip(path[i-1],path[i],-.032*a,-.032*b,shine,a*k,b*k)
    }
  }
  function finish(){
    mesh.visible=n>0;g.setDrawRange(0,n)
    if(n)for(const a of [pos,col]){a.updateRange.count=n*a.itemSize;a.needsUpdate=true}
    n=0
  }
  function edge(l,r){
    strip(l,r,.017,.009,shine,.98,1)
    strip(l,r,-.013,-.006,gold,.94,.8)
  }
  return {edge,shower,trail,finish,dispose(){g.dispose();mat.dispose()}}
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
  const foil=gild(T,mesh),path=Array.from({length:15},()=>new T.Vector3())
  const edge=new T.Color(0xff9702)
  const colors=[0xffdf78,0xf59312,0xa63c05,0x631e08,0xbb3322,0x7d2010].map(k=>new T.Color(k))
  const v=new T.Vector3(),origin=v.clone(),point=v.clone(),rot=new T.Euler(),m=new T.Matrix4()
  let count=0
  function stamp(part,p,scale,yaw,pitch,roll,side=0,wing=0){
    m.makeRotationFromEuler(rot.set(pitch,yaw,roll,'YXZ'))
    const a=Math.sin(wing),b=Math.cos(wing)
    const start=count
    for(const f of paper[part]){
      const c=colors[f[9]]
      for(let j=0;j<9;j+=3){
        const x=f[j],y=f[j+1]
        if(side)v.set(side*(.08+(x-.08)*b-(y-.1)*a),.1+(x-.08)*a+(y-.1)*b,f[j+2])
        else v.set(x,y,f[j+2])
        v.applyMatrix4(m).multiplyScalar(scale).add(p)
        pos.setXYZ(count,v.x,v.y,v.z);const dye=side&&x>.72?edge:c
        col.setXYZ(count++,dye.r,dye.g,dye.b)
      }
    }
    if(side){
      const tip=pointEdge.fromBufferAttribute(pos,start+1)
      foil.edge(rootEdge.fromBufferAttribute(pos,start),tip)
      foil.edge(rootEdge.fromBufferAttribute(pos,start+3),tip)
    }
  }
  const pointEdge=v.clone(),rootEdge=v.clone()
  function orbit(i,t,p,out){
    const a=t*1.7+i*Math.PI*2/C.cranes
    return out.set(p.x+Math.sin(a)*1.31,p.y+(i%2?2.21:1.02)+.19*Math.sin(t*3+i*1.51),p.z+Math.cos(a)*1.31)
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
      const size=.75*ease((t+.25)/.12)*(1-ease((t-.28)/.24))
      stamp('paper',origin,size,facing,-.18,0)
      const open=ease((t+.12)/.24)*2.96
      point.copy(origin);point.y+=size*.295;point.x-=size*.054*dx;point.z-=size*.054*dz
      stamp('lid',point,size,facing,-.18-open,0)
      point.copy(origin);point.y+=size*.02;point.x+=size*.067*dx;point.z+=size*.067*dz
      stamp('seal',point,size*(1-ease((t+.15)/.08)),facing,-.18,0)
    }
    if(s&&t<.8){
      point.set(p.x+sin*.68,p.y+1.35,p.z+cos*.68)
      foil.shower(point,t,false,true)
    }
    if(s)for(let i=0;i<C.cranes;i++){
      const k=s.cranes[i]?.t<=t+1e-9?s.cranes[i]:null
      if(k&&!k.done&&(k.m.cb.st==='dead'||k.gen!==k.m.net?.gen))continue
      if(k?.done){
        if(k.landed)foil.shower(k.landed,t-k.t-C.fly,k.burst)
        continue
      }
      if(!k&&t>=C.dur)continue
      const h=ease((t-i*.012)/.36)
      if(!h)continue
      let a=t*1.7+i*Math.PI*2/C.cranes+Math.PI/2,tilt=-.1,scale=.486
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
      // 以軌跡回推尾光，長度不依螢幕格率。離手後沿同一拋物弧。
      const u=k?clamp((t-k.t)/C.fly):0
      for(let j=0;j<path.length;j++){
        const back=1-j/(path.length-1)
        const q=path[j]
        if(k){
          const r=Math.max(0,u-.86*back)
          q.set(k.sx,k.sy,k.sz).lerp(k.m.g.position,r)
          q.y+=r*(k.m.cb.h||.6)+Math.sin(r*Math.PI)*.81
        }else{
          orbit(i,t-.48*back,p,q)
          if(h<1)q.lerp(origin,1-h).y+=.46*Math.sin(h*Math.PI)
        }
      }
      foil.trail(path,h)
      const roll=.16*Math.sin(t*4+i),wing=.32+.51*Math.sin(t*(k?22:13)+i*1.72)
      stamp('bird',point,scale,a,tilt,roll)
      for(const side of [-1,1])stamp('wing',point,scale,a,tilt,roll,side,wing)
    }
    foil.finish();g.setDrawRange(0,count);mesh.visible=!!count||mesh.children[0].visible
    if(count)pos.needsUpdate=col.needsUpdate=true
  }
  return {frame,launch,dispose(){scene.remove(mesh);foil.dispose();g.dispose();material.dispose()}}
}

// 遠端只重播已發生的放飛。沒有目標資料時飛向送出的位置，絕不自行選怪或結算。
export function letterStart(){return Math.round(serverClock.now())}
export function flightPacket(k,localId){
  const p=k.m.g.position
  return [Math.round(p.x*100),Math.round((p.y+(k.m.cb.h||.6)-.6)*100),Math.round(p.z*100),
    k.m.net?.id??-1,k.gen??Math.max(0,localId??0),Math.round(k.t*1000),Math.round(k.sx*100),Math.round(k.sy*100),Math.round(k.sz*100)]
}
export function peerLetters(T,scene,C,peers,now=letterStart){
  const live=new Map(),seen=new WeakMap()
  function read(id,seq,k,value,mobs){
    const actor=peers()?.get(id)
    if(!actor?.g||!Number.isSafeInteger(seq)||seq<1)return
    const s=live.get(id)
    if(k===0){
      if(!Number.isSafeInteger(value)||value<0||seq<=(seen.get(actor)||0))return
      const t=value?Math.max(0,(now()-value)/1000):0
      if(t>=C.dur||value>now()+2000)return
      seen.set(actor,seq)
      s?.fx.dispose()
      live.set(id,{actor,seq,active:true,t,cranes:[],fx:letterFlock(T,scene,C)})
      return
    }
    if(!s||s.actor!==actor||seq!==s.seq)return
    if(k===-1&&value===0){s.fx.dispose();live.delete(id);return}
    if(Number.isInteger(k)&&k>C.cranes&&k<=2*C.cranes){
      const q=s.cranes[k-C.cranes-1]
      if(!q||q.done||q.m.net)return
      if(value===0){q.done=true;return}
      if(Array.isArray(value)&&value.length===3&&value.every(Number.isSafeInteger)){
        const to=new T.Vector3().fromArray(value).multiplyScalar(.01)
        if(to.distanceTo(actor.g.position)<=C.range+7)q.m.g.position.copy(to)
      }
      return
    }
    if(!Number.isInteger(k)||k<1||k>C.cranes||s.cranes[k-1])return
    if(!Array.isArray(value)||![3,9].includes(value.length)||!value.every(Number.isSafeInteger))return
    const end=new T.Vector3().fromArray(value).multiplyScalar(.01)
    if(end.distanceTo(actor.g.position)>C.range+7)return
    const [,,,index=-1,gen=0,ms]=value
    const t=ms==null?s.t:ms/1000
    if(index< -1||index>199||gen<0||t<0||t>=C.dur||t>s.t+1.5)return
    const shared=index>=0?mobs?.[index]:null
    const m=shared||{g:{position:end},cb:{h:.6}}
    const crane={i:k-1,t,m,gen:shared?gen:undefined,key:index+'/'+gen}
    if(value.length===9){
      const at=new T.Vector3().fromArray(value,6).multiplyScalar(.01)
      if(at.distanceTo(actor.g.position)>10)return
      crane.sx=at.x;crane.sy=at.y;crane.sz=at.z
    }else s.fx.launch(crane,actor.g.position)
    if(index>=0&&(!shared?.g||shared.net?.gen!==gen))crane.done=true
    s.cranes[k-1]=crane
  }
  function step(dt){
    for(const [id,s] of live){
      s.t+=dt
      if(s.t>=C.dur+C.fly||peers()?.get(id)!==s.actor||!s.actor.g?.visible||s.actor.anim?.n==='Death_A'){
        s.fx.dispose();live.delete(id);continue
      }
      for(const k of s.cranes){
        if(!k||k.done)continue
        if(k.m.cb.st==='dead'||k.m.net?.gen!==k.gen){k.done=true;continue}
        if(s.t+1e-9<k.t+C.fly)continue
        k.done=true
        k.landed=k.m.g.position.clone();k.landed.y+=k.m.cb.h||.6
        k.burst=s.cranes.filter(q=>q?.landed&&q.key===k.key).length%C.burstEvery===0
      }
      s.fx.frame(s.actor.g.position,s.actor.f,s)
    }
  }
  return {read,step}
}
