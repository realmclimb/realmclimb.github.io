import {twWhirl,whirlCue} from './fx_tw_whirl.mjs'
import {iceSpear} from './fx_st_ice.mjs'
import {twBack} from './fx_tw_back.mjs'
import { gsSky } from './fx_gs_sky.mjs'
import { chainBolt } from './fx_st_chain.mjs'
import { meteor } from './fx_st_meteor.mjs'
import { lavaRock } from './fx_st_meteor.mjs'
import { frostBloom } from './fx_st_bloom.mjs'
import { thunder } from './fx_st_thunder.mjs'
import { nova } from './fx_st_nova.mjs'
// 同一位施法者只用一個透明批次。每格覆寫有效頂點，不建立粒子物件或燈。
const spells = { twWhirl, iceSpear, twBack, gsSky, chainBolt, meteor, frostBloom, thunder, nova,}
export function withStaff(base,T,scene,opt){
  const tier=opt.tier,tau=Math.PI*2,pool=[]
  let used=0
  // 暫存向量只活一格。要留到下格的座標必須另存。
  function V(x=0,y=0,z=0){
    const v=pool[used] || (pool[used]=new T.Vector3())
    used++
    return v.set(x,y,z)
  }
  const fx=Object.create(base), effects=[], palette=new Map(), capacity=24576
  const eye=V(), side=V(), dir=V(), light={at:V(),col:new T.Color(),far:4,k:0}
  const permanent=used
  let mesh,pos,rgba,count=0,prime=0
  function init(needRock=true){
    if(needRock && !brush.rock){
      brush.rock=lavaRock(T,tier)
      scene.add(brush.rock)
    }
    if(mesh)return
    const geo=new T.BufferGeometry()
    pos=new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage)
    rgba=new T.BufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage)
    geo.setAttribute('position',pos);geo.setAttribute('color',rgba)
    mesh=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,transparent:true,side:T.DoubleSide,depthWrite:false,toneMapped:false}))
    mesh.material.forceSinglePass=true
    mesh.name='staff-fx';mesh.renderOrder=19;mesh.frustumCulled=false
    scene.add(mesh)
  }
  function vertex(p,c,a){
    if(count===capacity)return // 新招優先，極多目標時只裁掉最舊的尾霧
    if(!palette.has(c))palette.set(c,new T.Color(c))
    const k=palette.get(c)
    pos.setXYZ(count,p.x,p.y,p.z);rgba.setXYZW(count++,k.r,k.g,k.b,Math.min(1,Math.max(0,a)))
  }
  function band(a,b,c,d,col,k,end=col,e=k){
    vertex(a,col,k);vertex(b,col,k);vertex(c,end,e)
    vertex(c,end,e);vertex(d,end,e);vertex(a,col,k)
  }
  function streak(a,b,w,col,k,tip=0,end=col,e=0){
    dir.subVectors(b,a);side.crossVectors(dir,eye).normalize()
    band(V().copy(a).addScaledVector(side,w),V().copy(a).addScaledVector(side,-w),
         V().copy(b).addScaledVector(side,-tip),V().copy(b).addScaledVector(side,tip),col,k,end,e)
  }
  const polar=(p,r,a,y=0)=>V(p.x+r*Math.sin(a),p.y+y,p.z+r*Math.cos(a))
  function ring(p,r,w,col,k,y=0){
    const n=32+8*tier
    for(let i=0;i<n;i++){
      const a=tau*i/n,b=tau*(i+1)/n
      band(polar(p,r,a,y),polar(p,r,b,y),polar(p,r-w,b,y),polar(p,r-w,a,y),col,k,col,0)
    }
  }
  function flash(p,w,col,k){
    for(let i=0;i<4;i++){
      const a=tau*i/4
      const v=V(Math.cos(a),Math.sin(a),0).applyQuaternion(opt.camera?.()?.quaternion||identity)
      const q=V().copy(p).addScaledVector(v,w)
      streak(p,q,w*.32,col,k*.64);streak(p,q,w*.075,0xffffff,k)
    }
  }
  const identity=new T.Quaternion()
  const brush={frostSeen:new Set(),camera:opt.camera,eye,tier,V,tau,vertex,band,streak,polar,ring,flash,light,ground:opt.height,sound:opt.sound,shake:opt.shake}
  function clear(){effects.length=prime=light.k=0;if(mesh)mesh.visible=false;if(brush.rock)brush.rock.visible=false}
  Object.defineProperties(fx,{live:{get:()=>!!(effects.length||prime||mesh?.visible||base.live)},lamp:{get:()=>light.k?light:base.lamp}})
  return Object.assign(fx,{
    supports:id=>Object.hasOwn(spells,id)||base.supports(id),
    primeBack(){if(!mesh && !base.gone){init(false);prime=2}},
    primeStaff(){if(!base.gone){init();prime=2}},
    cue(name,c,d,p,yaw){
      if(!Object.hasOwn(spells,c.id))return base.cue(name,c,d,p,yaw)
      if(base.gone)return false
      if(name==='start'){
        init(c.S?.wp!=='tw')
        effects.push({c,origin:p.clone(),p:p.clone(),yaw,age:-1,tip:p.clone(),paint:spells[c.id]})
      }
      const s=effects.find(x=>x.c===c)
      if(!s)return false
      if(s.paint===twWhirl){
        if(whirlCue(s,name,d,p,yaw))opt.sound?.('gust',.57,1.05+d*.085)
        return true
      }
      if(name==='blink'){
        const x=d.x-600,z=550-d.y
        s.exit=V(x,opt.height?.(x,z)??p.y,z).clone()
        s.blink=c.t
      }
      if(name==='mark'){
        const x=d.x-600,z=550-d.y
        s.target=V(x,opt.height?.(x,z)??p.y,z).clone()
      }
      if(name==='chain'&&!s.path&&d.length){
        s.delay=Math.max(0,s.age)
        s.path=d.map(m=>{
          const x=m.X-600,z=550-m.Y
          return V(x,(opt.height?.(x,z)??p.y)+.94,z).clone()
        })
      }
      if(name==='shot')s.q=d
      if(c.id==='gsSky' && name==='mark'){
        const x=d.x-600,z=550-d.y
        s.target=V(x,opt.height?.(x,z)??p.y,z).clone()
      }
      if(name==='swing'){
        s.age=Math.max(0,c.t-c.time.at);s.first=true;s.p.copy(p);s.yaw=yaw
        opt.sound?.('gust',.8,1.2)
      }
      return true
    },
    backHit(c,m){
      const s=effects.find(q=>q.c===c)
      if(s && !s.rear)s.rear=V(m.X-600,s.p.y+.98,550-m.Y).clone()
    },
    staffContact(id,m,remoteAt){
      // 連放時舊的地面霜還在。新命中只掛給本次施法，其他目標仍走自己的期限。
      if(id!=='iceSpear'&&id!=='frostBloom')return
      const s=effects.findLast(e=>e.c.id===id&&!e.struck&&e.age>=0)
      if(!s)return
      for(let i=effects.length-1;i>=0;i--){
        const e=effects[i]
        if(e.c.id!==id)continue
        if(e.struck?.m===m)effects.splice(i,1)
        if(e.feet){
          const j=e.feet.findIndex(q=>q.m===m)
          if(j>=0)e.feet.splice(j,1)
        }
      }
      const x=m.X-600,z=550-m.Y
      const q={at:s.age,remoteAt,m,gen:m.net?.gen,p:V(x,opt.height?.(x,z)??s.p.y,z).clone()}
      if(id==='iceSpear')s.struck=q
      else (s.feet??=[]).push(q)
    },
    update(dt,blades,p,yaw){
      base.update(dt,blades,p,yaw)
      if(!mesh)return
      brush.frostSeen.clear()
      used=permanent;count=light.k=0
      eye.set(0,0,1).applyQuaternion(opt.camera?.()?.quaternion||identity)
      if(brush.rock)brush.rock.visible=false
      if(prime){if(brush.rock){brush.rock.visible=true;brush.rock.scale.setScalar(0)}prime--;vertex(eye,0,0);vertex(eye,0,0);vertex(eye,0,0)}
      for(let i=effects.length-1;i>=0;i--){
        const s=effects[i]
        if(s.age<0||s.first){
          if(blades?.[0]?.tip && blades[0].tip.distanceToSquared(p)<12)s.tip.copy(blades[0].tip)
          else s.tip.copy(p).y+=1.5
          s.yaw=yaw;s.p.copy(p)
        }else s.age+=dt
        if(s.paint===twWhirl)s.blades=blades
        const begin=count
        if(!s.paint(brush,s,dt))effects.splice(i,1)
        // 只動本次旋刃寫入的頂點。法杖、殘留的地面特效保留原透明度。
        if(s.paint===twWhirl){
          const cam=opt.camera?.()?.position
          if(cam){
            const near=1-T.MathUtils.smoothstep(cam.distanceTo(s.floor),3.9,6)
            if(near>0)for(let j=begin;j<count;j++){
              const z=(cam.x-pos.getX(j))*eye.x+(cam.y-pos.getY(j))*eye.y+(cam.z-pos.getZ(j))*eye.z
              rgba.setW(j,rgba.getW(j)*(1-near*(1-T.MathUtils.smoothstep(z,2.72,4.62))))
            }
          }
        }
        s.first=false
      }
      mesh.visible=count>0
      mesh.geometry.setDrawRange(0,count)
      if(count)for(const a of [pos,rgba]){
        if(a.addUpdateRange){a.clearUpdateRanges();a.addUpdateRange(0,count*a.itemSize)}
        else a.updateRange.count=count*a.itemSize
        a.needsUpdate=true
      }
    },
    interrupt(){for(let i=effects.length-1;i>=0;i--)if(effects[i].age<0&&effects[i].tail==null)effects.splice(i,1)
      if(!effects.length)clear()
      base.interrupt()
    },
    reset(){clear();base.reset()},
    dispose(){clear();if(mesh){scene.remove(mesh);if(brush.rock){scene.remove(brush.rock);brush.rock.material.dispose();brush.rock.geometry.dispose()}mesh.geometry.dispose();mesh.material.dispose();mesh=null}base.dispose()}
  })
}
