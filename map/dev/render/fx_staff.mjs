import {bodyPoint} from './staff_height.mjs'
import {layers,spells} from '../game/skill_layers020.mjs'
import {frostDuration} from '../game/staff_slow.mjs'
// 同一位施法者只用一個透明批次。每格覆寫有效頂點，不建立粒子物件或燈。
export function withStaff(base,T,scene,opt){
  const tier=opt.tier,tau=Math.PI*2,pool=[]
  let used=0
  // 超高、極致的裂天劍有自己的模型與筆刷；模型未到或低畫質走原本畫法
  // 新版筆刷跟著武器的程式一起到，拿到那種武器才建立，低畫質與沒有網頁文件時一律走原本畫法
  const fine=tier>=3&&typeof document!=='undefined'
  let ward=null
  function prepareWard(){
    if(!fine||ward||base.gone||!layers.wardKit)return
    ward=layers.createWard(T,scene,opt)
    if(ward)return
    layers.wardKit(T,tier)?.then(kit=>{
      if(kit&&!ward&&!base.gone)ward=layers.createWard(T,scene,opt)
    })
  }
  let sky=null,fall=null,bloom=null,links=null
  function build(id){
    if(!fine||base.gone)return
    if(id==='gsSky'&&!sky&&layers.createSky){sky=layers.createSky(T,scene,opt);if(typeof window!=='undefined')setTimeout(()=>{if(!base.gone)sky.load()},9000)}
    else if(id==='meteor'&&!fall&&layers.createMeteor)fall=layers.createMeteor(T,scene,opt)
    else if(id==='frostBloom'&&!bloom&&layers.createBloom)bloom=layers.createBloom(T,scene,opt)
    else if(id==='chainBolt'&&!links&&layers.createChain)links=layers.createChain(T,scene,opt)
  }
  function meteorPaint(B,s,dt){
    const {c,target:p}=s,S=c.S; s.ink=true
    const t=(s.age<0?c.t-c.time.at:s.age)-S.delay,wind=Math.min(1,Math.max(0,(s.age<0?c.t:c.time.at)/c.time.at))
    let q=p; if(!q){const m=c.target;q=B.polar(s.p,Math.min(S.shape.dist,8),s.yaw);if(m?.cb?.hp>0&&m.cb.st!=='dead')q.set(m.X-600,s.p.y,550-m.Y);q.y=B.ground?.(q.x,q.z)??q.y;if(s.age>=.8)return false}
    if(t>=0&&!s.impact){s.impact=true;B.shake?.(.31,.3,1);B.sound?.('impact',1,.74)}
    light.at.copy(q).y+=1;light.col.setHex(0xff7a26);light.far=8;light.k=t<0?2.2*Math.max(0,1+t/S.delay):5*Math.max(0,1-t/1.6)**2
    return fall.paint(s,q,t,wind,s.age<0?0:Math.min(1,s.age/S.delay),S.shape.r,dt,globalThis.__gameTime?.night?0:1)
  }
  function bloomPaint(B,s,dt){
    const {c,target:p}=s,S=c.S;s.ink=true
    const t=s.age<0?c.t-c.time.at:s.age
    let q=p;if(!q){const m=c.target;q=B.polar(s.p,Math.min(S.shape.dist,8),s.yaw);if(m?.cb?.hp>0&&m.cb.st!=='dead')q.set(m.X-600,s.p.y,550-m.Y);q.y=B.ground?.(q.x,q.z)??q.y;if(s.age>=.7){if(!s.over){s.over=true;bloom.hide(s)}return false}}
    if(t>=0&&!s.lit){s.lit=true;B.shake?.(.095,0,1);B.sound?.('impact',.55,1.89)}
    // 被凍慢的怪，腳上的冰照原本的期限留著
    let held=false
    for(const f of s.feet||[]){if(f.m.net?.gen!==f.gen||f.m.cb?.st==='dead'||f.m.g?.visible===false)continue;const dur=frostDuration(f.m,'frostBloom');if(t<dur){held=true;layers.frost(B,f.m.g?.position||f.p,t,dur,f.m)}}
    if(t<1.4){light.at.copy(q).y+=.8;light.k=t<0?1.2*Math.max(0,1+t/c.time.at):3.4*Math.max(0,1-t/1.4);light.col.setHex(0x62bcff);light.far=7}
    const on=!s.over&&bloom.paint(s,q,t,Math.min(1,Math.max(0,1+t/c.time.at)),S.shape.r,dt,globalThis.__gameTime?.night?0:1)
    if(!on)s.over=true
    return on||held&&t<S.slow.dur
  }
  function chainPaint(B,s,dt){
    const {c}=s;s.ink=true
    if(s.age>=0&&!s.path){if(s.age>=.72){links.hide(s);return false}return links.paint(s,s.p,s.tip,null,-.001,1,dt,globalThis.__gameTime?.night?0:1)}
    const t=s.age<0?c.t-c.time.at:s.age-s.delay
    if(t>=0){const i=Math.min(s.path.length-1,Math.floor(t/.05));light.at.copy(s.path[i]);light.col.setHex(0xa45cff);light.k=3.6*Math.max(0,1-t/.8);light.far=8}
    else{light.at.copy(s.tip);light.col.setHex(0xa45cff);light.k=1.4*Math.max(0,1+t/c.time.at);light.far=5}
    return links.paint(s,s.p,s.tip,s.path,t,Math.min(1,Math.max(0,1+t/c.time.at)),dt,globalThis.__gameTime?.night?0:1)
  }
  function skyPaint(B,s,dt){
    s.ink??=sky.ready()   // 起手就決定用哪一版，中途不換
    if(!s.ink){sky.load();return spells.gsSky(B,s)}
    const {c}=s,G=c.S.shape,t=s.age<0?c.t-c.time.at:s.age,m=c.target
    let p=s.target
    if(!p){
      p=B.polar(s.p,G.dist,s.yaw)
      if(m?.cb?.hp>0&&m.cb.st!=='dead'&&Math.hypot(m.X-600-s.p.x,550-m.Y-s.p.z)<=G.dist+(m.cb.body??.6))p.set(m.X-600,p.y,550-m.Y)
      p.y=B.ground?.(p.x,p.z)??p.y
      if(s.age>=0)s.target=p.clone()
    }
    if(s.first){B.shake?.(.18,Math.sin(s.yaw),Math.cos(s.yaw));B.sound?.('impact',1,.76)}
    const day=globalThis.__gameTime?.night?0:1
    if(t>=0){const f=Math.max(0,1-t/.92);light.at.copy(p).y+=.9;light.k=(day?.9:1.25)*f**2;light.col.setHex(0x9dffe0);light.far=7}
    return sky.paint(s,p,t,Math.min(1,Math.max(0,1+t/c.time.at)),G.r,dt,day)
  }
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
      brush.rock=layers.lavaRock(T,tier)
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
  function color(c){
    let k=palette.get(c)
    if(!k)palette.set(c,k=new T.Color(c))
    return k
  }
  function vertex(p,c,a){ write(p,color(c),Math.min(1,Math.max(0,a))) }
  function write(p,k,a){
    if(count===capacity)return // 新招優先，極多目標時只裁掉最舊的尾霧
    pos.setXYZ(count,p.x,p.y,p.z);rgba.setXYZW(count++,k.r,k.g,k.b,a)
  }
  function band(a,b,c,d,col,k,end=col,e=k){
    const startColor=color(col),endColor=end===col?startColor:color(end)
    k=Math.min(1,Math.max(0,k));e=Math.min(1,Math.max(0,e))
    write(a,startColor,k);write(b,startColor,k);write(c,endColor,e)
    write(c,endColor,e);write(d,endColor,e);write(a,startColor,k)
  }
  function streak(a,b,w,col,k,tip=0,end=col,e=0){
    const checkpoint=used
    dir.subVectors(b,a);side.crossVectors(dir,eye).normalize()
    band(V().copy(a).addScaledVector(side,w),V().copy(a).addScaledVector(side,-w),
         V().copy(b).addScaledVector(side,-tip),V().copy(b).addScaledVector(side,tip),col,k,end,e)
    used=checkpoint
  }
  const polar=(p,r,a,y=0)=>V(p.x+r*Math.sin(a),p.y+y,p.z+r*Math.cos(a))
  function ring(p,r,w,col,k,y=0){
    const checkpoint=used,n=32+8*tier
    for(let i=0;i<n;i++){
      const a=tau*i/n,b=tau*(i+1)/n
      band(polar(p,r,a,y),polar(p,r,b,y),polar(p,r-w,b,y),polar(p,r-w,a,y),col,k,col,0)
      used=checkpoint
    }
  }
  function flash(p,w,col,k){
    const checkpoint=used
    for(let i=0;i<4;i++){
      const a=tau*i/4
      const v=V(Math.cos(a),Math.sin(a),0).applyQuaternion(opt.camera?.()?.quaternion||identity)
      const q=V().copy(p).addScaledVector(v,w)
      streak(p,q,w*.32,col,k*.64);streak(p,q,w*.075,0xffffff,k)
      used=checkpoint
    }
  }
  const identity=new T.Quaternion()
  const brush={save:()=>used,rewind:n=>{used=n},frostSeen:new Set(),camera:opt.camera,eye,tier,V,tau,vertex,band,streak,polar,ring,flash,light,ground:opt.height,sound:opt.sound,shake:opt.shake}
  // 單一角色持有，僅回收已播完或取消的演出。每招至多保留兩筆，清掉跨格的對象引用。
  const free={chainBolt:[],nova:[],frostBloom:[]}
  function prepareBack(){if(fine&&!brush.back&&!base.gone&&layers.backInk)brush.back=layers.backInk(T,scene,opt)}
  function prepareSever(){if(fine&&!brush.ink&&!base.gone&&layers.severInk)brush.ink=layers.severInk(T,scene,opt)}
  function startEffect(c,p,yaw){
    if(c.id==='twBack')prepareBack();else if(c.id==='gsSever')prepareSever();else build(c.id)
    const s=free[c.id]?.pop() ?? {origin:new T.Vector3(),p:new T.Vector3(),tip:new T.Vector3()}
    s.c=c;s.paint=sky&&c.id==='gsSky'?skyPaint:fall&&c.id==='meteor'?meteorPaint:bloom&&c.id==='frostBloom'?bloomPaint:links&&c.id==='chainBolt'?chainPaint:c.id==='twBack'&&brush.back?layers.paintBack:c.id==='gsSever'&&brush.ink?layers.severPaint:spells[c.id];s.yaw=yaw;s.age=-1
    if(c.id==='gsGuard'){
      prepareWard()
      // 本次施放鎖定開始時已載妥的版本。
      if(ward){s.ward=ward;s.paint=ward.paint}
    }
    s.p.copy(p);s.origin.copy(p);s.tip.copy(p)
    effects.push(s)
  }
  function remove(i){
    const s=effects[i],list=free[s.c.id]
    if(s.ward){s.ward.hide();s.ward=null}
    if(s.ink&&!s.over)(s.c.id==='meteor'?fall:s.c.id==='frostBloom'?bloom:s.c.id==='chainBolt'?links:sky).hide(s)
    for(let j=i+1;j<effects.length;j++)effects[j-1]=effects[j]
    effects.pop()
    if(!list || list.length>=2)return
    s.c=s.path=s.target=s.members=null;s.first=s.lit=s.ink=s.over=s.impact=false;s.boom=0;s.laid=null
    if(s.feet)s.feet.length=0
    list.push(s)
  }
  function clear(){brush.back?.clear();brush.ink?.reset();while(effects.length)remove(effects.length-1);prime=light.k=0;if(mesh)mesh.visible=false;if(brush.rock)brush.rock.visible=false}
  Object.defineProperties(fx,{live:{get:()=>!!(effects.length||prime||mesh?.visible||base.live)},lamp:{get:()=>light.k?light:base.lamp}})
  return Object.assign(fx,{
    supports:id=>Object.hasOwn(spells,id)||base.supports(id),
    warm(gs){base.warm(gs);if(gs){prepareWard();prepareSever();build('gsSky')}},
    primeBack(){prepareBack();if(!mesh && !base.gone){init(false);prime=2}},
    primeStaff(){if(!base.gone){init();for(const id of ['meteor','frostBloom','chainBolt'])build(id);prime=2;sky?.warm();fall?.warm();bloom?.warm();links?.warm()}},
    cue(name,c,d,p,yaw){
      if(!Object.hasOwn(spells,c.id))return base.cue(name,c,d,p,yaw)
      if(base.gone)return false
      if(name==='start'&&!effects.some(x=>x.c===c)){
        init(c.id==='meteor')
        startEffect(c,p,yaw)
      }
      const s=effects.find(x=>x.c===c)
      if(!s)return false
      if(name==='blink'){
        const x=d.x-600,z=550-d.y
        s.exit=V(x,opt.height?.(x,z)??p.y,z).clone()
        s.blink=c.t
      }
      if(name==='guardPulse'&&c.id==='gsGuard'){
        const n=Array.isArray(d)?d[0]:d
        if(s.ward)s.ward.pulse(n,Array.isArray(d)?d[1]/1000:0,c.t)
        else layers.guardPulse(s,n)
      }
      if(name==='mark'){
        const x=d.x-600,z=550-d.y
        s.target=(s.mark??=new T.Vector3()).set(x,opt.height?.(x,z)??p.y,z)
      }
      if(name==='chain'&&!s.path&&d.length){
        s.delay=Math.max(0,s.age)
        const points=s.points??=[]
        s.path=s.chain??=[]
        s.members=d.map(m=>({m,gen:m.net?.gen}))
        for(let i=0;i<d.length;i++)
          s.path[i]=bodyPoint(points[i]??=new T.Vector3(),d[i],opt.height,p.y)
        s.path.length=d.length
      }
      if(name==='shot')s.q=d
      if(c.id==='gsSky' && name==='mark'){
        const x=d.x-600,z=550-d.y
        s.target=(s.mark??=new T.Vector3()).set(x,opt.height?.(x,z)??p.y,z)
      }
      if(name==='end'&&c.id==='gsSever')s.released=true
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
      if(id!=='gsSever'&&id!=='iceSpear'&&id!=='frostBloom')return
      const s=effects.findLast(e=>e.c.id===id&&!e.struck&&e.age>=0)
      if(s&&id==="gsSever"){const x=m.X-600,z=550-m.Y;(s.seams??=[]).push({p:V(x,opt.height?.(x,z)??s.p.y,z).clone(),t:Math.max(0,s.age)});return}
      if(!s)return
      for(let i=effects.length-1;i>=0;i--){
        const e=effects[i]
        if(e.c.id!==id)continue
        if(e.struck?.m===m)remove(i)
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
      brush.frostSeen.clear();brush.back?.clear();brush.ink?.reset()
      used=permanent;count=light.k=0
      eye.set(0,0,1).applyQuaternion(opt.camera?.()?.quaternion||identity)
      if(brush.rock)brush.rock.visible=false
      if(prime){if(brush.rock){brush.rock.visible=true;brush.rock.scale.setScalar(0)}prime--;if(!prime){sky?.hide();fall?.hide();bloom?.hide();links?.hide()}vertex(eye,0,0);vertex(eye,0,0);vertex(eye,0,0)}
      for(let i=effects.length-1;i>=0;i--){
        const s=effects[i]
        if(s.age<0||s.first){
          if(blades?.[0]?.tip && blades[0].tip.distanceToSquared(p)<12)s.tip.copy(blades[0].tip)
          else s.tip.copy(p).y+=1.5
          if(s.c.id==='gsSever'&&brush.ink&&blades?.[0]?.root)(s.hilt??=p.clone()).copy(blades[0].root)
          if(s.c.id==='gsGuard'&&blades?.[0]?.root)(s.root??=p.clone()).copy(blades[0].root)
          s.yaw=yaw;s.p.copy(p)
        }else s.age+=dt
        if(s.members){
          for(let j=0;j<s.members.length;j++){
            const {m,gen}=s.members[j]
            if(m.net?.gen===gen && m.cb?.st!=='dead')bodyPoint(s.path[j],m,opt.height,s.p.y)
          }
        }
        if((s.ward&&opt.wardInvalid?.())||!s.paint(brush,s,dt))remove(i)
        s.first=false
      }
      brush.back?.flush();brush.ink?.flush()
      mesh.visible=count>0
      mesh.geometry.setDrawRange(0,count)
      if(count)for(let j=0;j<2;j++){
        const a=j?rgba:pos
        if(a.addUpdateRange){a.clearUpdateRanges();a.addUpdateRange(0,count*a.itemSize)}
        else a.updateRange.count=count*a.itemSize
        a.needsUpdate=true
      }
    },
    interrupt(){for(let i=effects.length-1;i>=0;i--)if(effects[i].ward||effects[i].age<0||brush.ink&&effects[i].c.id==='gsSever'&&!effects[i].released)remove(i)
      if(!effects.length)clear()
      base.interrupt()
    },
    reset(){clear();base.reset()},
    dispose(){clear();ward?.dispose();ward=null;brush.back?.dispose();brush.ink?.dispose();sky?.dispose();fall?.dispose();bloom?.dispose();links?.dispose();if(mesh){scene.remove(mesh);if(brush.rock){scene.remove(brush.rock);brush.rock.material.dispose();brush.rock.geometry.dispose();brush.rock=null}mesh.geometry.dispose();mesh.material.dispose();mesh=null}base.dispose()}
  })
}
