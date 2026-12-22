// Meshy marsh.json (11,499 UV vertices). Keep the shared source and crocodile clips immutable.
const K=3.6975/1.9033043384552002
const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x)
const pulse=(t,start,peak,end)=>smooth((t-start)/(peak-start))*smooth((end-t)/(end-peak))

// Weld only for neighbourhoods. Update all UV copies together, retaining their own UVs.
function unfold(geo){
  const p=geo.attributes.position,faces=geo.index.array
  if(p.count!==11499||faces.length!==30000)throw Error('Review marsh topology before retargeting')
  const seen=new Map(),ids=[],adj=[]
  for(let i=0;i<p.count;i++){
    const key=p.getX(i)+','+p.getY(i)+','+p.getZ(i)
    if(!seen.has(key)){seen.set(key,i);adj[i]=new Set()}
    ids[i]=seen.get(key)
  }
  for(let i=0;i<faces.length;i+=3)for(let j=0;j<3;j++){
    const a=ids[faces[i+j]],b=ids[faces[i+(j+1)%3]]
    adj[a].add(b);adj[b].add(a)
  }
  // Two tiny non-manifold loops inside the left thigh and right neck fold.
  const loops=[[10836,10988,10957,10894,10982,10963,10976],[3093,3021,2908,3025,3016,2953]]
  // 左右腋下和膝窩重疊的摺線，只局部平均位置，保留原本關節權重。
  const folds=[1042,1050,978,10284,10335,10296,10348,10357,10374,10391,10209,1212,1175,1235,1487,1493,1535,964,1021,1033,1087,1156,1158,1233,8870,9027,9116,9171,9184,9325,9356,9419,9426,10038,10216,10231,10271,10313,10340,7105,7070,2931,3007,5358,6151,6374,6705,6550,6715,9106,9294,9725,9714,9756,9827]
  const tips=[1283,1368,1380,1424,1448,1476,6771,6877,6908,6976,3160,3112,3360,3482,3347,3688,3499,4460,4499,4686,4611,4934,4769,5792,4826,5914,5632,6207,6245,5518,6856,6780,7061,6847,7041,7092,10844,10971]
  for(const list of [tips.concat(folds),folds.concat([4817,4874,5211,4859,5151]),folds,[]]){
    const old=p.array.slice()
    for(const i of list.concat(loops.flat()))for(let j=0;j<3;j++){
      let sum=0
      for(const n of adj[i])sum+=old[3*n+j]
      p.array[3*i+j]+=.31*(sum/adj[i].size-old[3*i+j])
    }
  }
  for(const loop of loops)for(let j=0;j<3;j++){
    const mean=loop.reduce((s,i)=>s+p.array[3*i+j],0)/loop.length
    for(const i of loop)p.array[3*i+j]=mean
  }
  // Only collapsed loops share skinning. No procedural reassignment on
  // the limbs, dorsal plates or head. Keep split UV copies in lockstep.
  const alias=new Map()
  for(const loop of loops)for(const i of loop)alias.set(i,loop[0])
  ids.forEach((src,i)=>{
    p.copyAt(i,p,src)
    if(alias.has(src))for(const a of [geo.attributes.skinIndex,geo.attributes.skinWeight])a.copyAt(i,a,alias.get(src))
  })
  // Remove collapsed faces, a doubled seam and the detached tetrahedron
  // left inside the right neck fold. The audit checks closed edge incidence.
  const internal=new Set([5419,5423,5333,5335,5336,5420])
  const keep=[]
  for(let i=0;i<faces.length;i+=3){
    const a=faces[i],b=faces[i+1],c=faces[i+2]
    const same=(u,v)=>p.getX(u)===p.getX(v)&&p.getY(u)===p.getY(v)&&p.getZ(u)===p.getZ(v)
    if(!internal.has(i/3)&&!same(a,b)&&!same(b,c)&&!same(a,c))keep.push(a,b,c)
  }
  geo.setIndex(keep)
}

export function fitMarsh(T,g,k){
  g.traverse(m=>{
    if(!m.isSkinnedMesh)return
    const geo=m.geometry=m.geometry.clone()
    const sw=geo.attributes.skinWeight
    if(sw.normalized)geo.setAttribute('skinWeight',new T.Float32BufferAttribute(Float32Array.from(sw.array,x=>x/255),4))
    unfold(geo)
    bite(T,m,k,g.children[0].position.y)
  })
}

// Leg vectors from the Meshy bind pose, in metres. Solve the knee on the
// outward side of the hip-to-ankle line. Clamp reach before full extension.
function plant(T,set,front,left,dx,dy,dz,roll,orientation){
  const s=left?1:-1,prefix=front?'front':'rear',side=left?'L':'R'
  const V=(x,y,z)=>new T.Vector3(s*x,y,z)
  const a=front?V(.130,-.202,-.159):V(.188,-.144,0)
  const b=front?V(-.072,-.260,.202):V(0,-.217,-.231)
  const goal=a.clone().add(b).add(new T.Vector3(dx,dy,dz))
  const r=Math.min(goal.length(),a.length()+b.length()-.012)
  const n=goal.normalize(),along=(a.lengthSq()-b.lengthSq()+r*r)/(2*r)
  const pole=a.clone().addScaledVector(n,-a.dot(n)).normalize()
  const knee=pole.multiplyScalar(Math.sqrt(Math.max(0,a.lengthSq()-along*along))).addScaledVector(n,along)
  const swing=(v,w)=>new T.Quaternion().setFromUnitVectors(v.normalize(),w.normalize())
  const upper=swing(a,knee.clone()),lower=swing(b,n.multiplyScalar(r).sub(knee))
  const pitch=x=>new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),x)
  const write=(name,q)=>set(prefix+name+side,q)
  write('Upr',upper)
  write('Lwr',upper.clone().invert().multiply(lower))
  const ankle=pitch(roll)
  if(orientation)ankle.premultiply(orientation)
  write('Horselink',lower.invert().multiply(ankle))
  write('Foot',pitch(-roll*.65))
  for(let j=0;j<4;j++){
    write('Toe'+j,pitch(-roll*.43))
    write('Toe'+j+'_tip',pitch(roll*.2))
  }
}

// 高速轉身採四拍碎步。每拍至少保留一整個顯示格，下一掌著地後才交棒。
// 鎖點取上一格實際腳掌位置，不把仍在空中的預定落點當成支撐。
export function pivotFeet(T,g){
  const legs=[],bones=new Map(),saved=new Map()
  g.traverse(b=>{if(b.isBone)bones.set(b.name,b)})
  for(const front of [true,false])for(const left of [true,false]){
    const name=(front?'front':'rear')+'Upr'+(left?'L':'R')
    const joint=bones.get(name),foot=bones.get(name.replace('Upr','Foot'))
    const rest=new T.Vector3((left?1:-1)*(front?.44:.49),front?.075:.067,front?.81:-.29)
    legs.push({front,left,rest,joint,foot,sole:foot.position.clone().multiplyScalar(g.scale.y),
      anchor:new T.Vector3(),angle:0})
  }
  const axis=new T.Vector3(0,1,0),q=new T.Quaternion(),target=new T.Vector3()
  const identity=q.clone(),flex=q.clone(),hip=target.clone(),inv=q.clone(),shift=target.clone(),offset=target.clone()
  const write=(n,r)=>{
    const bone=bones.get(n)
    bone.quaternion.copy(r)
    if(!saved.has(bone))saved.set(bone,r.clone())
    else saved.get(bone).copy(r)
  }
  const order=[3,0,2,1]
  let last=null,dir=0,phase=0,slot=0,angle=0,fade=0
  function pivot(yaw,active,dt=1/60,locomotion=true){
    const delta=last===null?0:Math.atan2(Math.sin(yaw-last),Math.cos(yaw-last))
    last=yaw
    pivot.support=-1
    const release=!active||Math.abs(delta)>.8||Math.abs(delta)<.001
    const handing=release&&dir&&Math.abs(delta)<.01
    if(release){
      fade=Math.max(0,fade-dt/(locomotion?.16:.125))
      if(fade)for(const [bone,from] of saved)bone.quaternion.slerp(from,fade)
      phase=0;dir=0
      if(!handing)return 0
    }
    if(!release)fade=1
    if(!release&&dir!==Math.sign(delta)){
      dir=Math.sign(delta);slot=0;phase=angle=0
      for(const l of legs){
        l.anchor.setFromMatrixPosition(l.foot.matrixWorld)
        l.angle=yaw-delta
      }
    }
    const arc=Math.abs(delta)
    if(!release)phase+=arc/.349
    while(phase>=1)phase--
    let support=order[slot]
    const frames=Math.max(1,Math.min(Math.round(.105/dt),Math.round(.245/arc)))
    const count=handing?1:Math.max(1,Math.round(frames-angle/arc))
    g.updateMatrixWorld(true)
    if(handing){
      // 交給下一段時，從剛落地的兩掌中選髖／肩可及的一掌，承住第一格推蹬。
      let best=Infinity
      for(const l of legs){
        if(l.anchor.y-g.position.y>l.rest.y+.025)continue
        offset.copy(l.sole).applyAxisAngle(axis,l.angle)
        const d=target.copy(l.anchor).sub(offset).distanceToSquared(hip.setFromMatrixPosition(l.joint.matrixWorld))
        if(d<best){best=d;support=legs.indexOf(l)}
      }
    }
    pivot.support=support
    for(let i=0;i<4;i++){
      if(handing&&i!==support)continue
      const l=legs[i],{front,left,joint,rest,anchor}=l
      const ahead=(order.indexOf(i)-slot+4)%4
      if(ahead&&!handing){
        const remaining=(ahead-1)*frames+count
        const lead=delta*(remaining-1+.5*frames)
        const lift=Math.sin(Math.PI*(remaining-1)/(3*frames))
        target.copy(rest).applyAxisAngle(axis,yaw+lead).add(g.position)
        target.y=g.position.y+rest.y
        const gain=1+.31*Math.sin(Math.PI*(remaining-1)/(3*frames-1))**2
        shift.subVectors(target,anchor).multiplyScalar((front?1:gain)/remaining)
        shift.y=0
        anchor.add(shift.clampLength(0,Math.min(.419,9.4*dt)))
        // 起步可能還在抬腳。避免水平補步時同一格又跳到整段的最高點。
        anchor.y+=Math.max(-.06,Math.min(.06,target.y+.087*lift-anchor.y))
        l.angle+=Math.atan2(Math.sin(yaw+lead-l.angle),Math.cos(yaw+lead-l.angle))/remaining
      }
      q.setFromAxisAngle(axis,l.angle)
      offset.copy(l.sole).applyQuaternion(q)
      target.copy(anchor).sub(offset)
      hip.setFromMatrixPosition(joint.matrixWorld)
      joint.parent.getWorldQuaternion(inv).invert()
      // 承重全程（含起步首格）到達膝伸展極限時先屈踝，避免 IK 的長度限制拖走已落地的掌。
      const flexed=i===support&&target.distanceTo(hip)>(front?.610:.540)
      if(flexed){
        const stretch=target.distanceTo(hip)-(front?.610:.540)
        flex.setFromUnitVectors(shift.copy(offset).normalize(),target.subVectors(anchor,hip).normalize())
        flex.rotateTowards(identity,Math.max(0,flex.angleTo(identity)-stretch/offset.length()*1.55))
        q.premultiply(flex)
        target.copy(anchor).sub(offset.copy(l.sole).applyQuaternion(q))
      }
      target.sub(hip).applyQuaternion(inv)
      q.premultiply(inv)
      plant(T,write,front,left,
        target.x-(left?1:-1)*(front?.058:.188),target.y+(front?.462:.361),
        target.z-(front?.043:-.231),0,q)
      if(flexed)write(l.foot.name,q.invert().multiply(inv).multiply(flex.setFromAxisAngle(axis,l.angle)))
    }
    if(handing)return 0
    angle+=arc
    if(count===1){slot=(slot+1)%4;angle=0}
    return phase
  }
  return pivot
}

function stride(id,t,front,left){
  let lift=0,reach=0,spread=0
  if(id==='emerge'||id==='lunge'){
    const climb=id==='emerge',s=t-(front?0:.18)-(climb&&left?.26:0)
    lift=(climb?.15:.09)*pulse(s,climb?.24:.74,climb?.66:1.03,climb?1:1.22)
    reach=(front?.15:.105)*pulse(s,climb?.34:.79,climb?.86:1.15,climb?1.54:1.73)
    if(!climb)reach-=.048*pulse(s,1.38,1.65,2.22)
  }
  if(id==='death'){
    spread=.055*smooth((t-.25)/.86)
    reach=(front?.065:-.028)*smooth((t-.3)/.8)
  }
  return [left?spread:-spread,lift,reach]
}
function torso(id,t){
  const cycle=Math.PI*2
  switch(id){
    case 'idle':return [0,-.025+.018*Math.sin(cycle*t/3)]
    case 'walk':return [.033*Math.sin(cycle*t/1.15),-.024+.019*Math.sin(2*cycle*t/1.15)]
    case 'warn':return [0,-.025-.061*pulse(t,0,.52,1.32)]
    case 'hit':return [.085*pulse(t,0,.24,.78),-.025-.043*pulse(t,0,.32,.94)]
    case 'death':return [.048*smooth((t-.36)/.77),-.025-.062*smooth((t-.33)/.82)]
    case 'emerge':return [0,-.025+.08*pulse(t,.18,.78,1.48)]
    case 'lunge':return [0,-.025-.05*pulse(t,0,.48,.95)+.08*pulse(t,.79,1.05,1.3)-.052*pulse(t,1.14,1.35,2.13)]
    case 'tailswipe':return [.069*pulse(t,0,.36,.65)-.082*pulse(t,.4,.71,1.32),-.025-.037*pulse(t,0,.38,.96)]
  }
}
// 關節各自限制轉角；落地後收束胸背，避免骨板壓入肩部。
export const MARSH_STEP={walk:.91,run:1.82}
const limits={hips:.045,pelvis_a:.036,pelvis_b:.042,spine_02:.089,spine_03:.076,chest:.065,clavicleL:.12,clavicleR:.12}
export function calibratedClip(T,id,data,run=false){
  const kick=id==='kick'
  const c=T.AnimationClip.parse(data),tracks=c.tracks.filter(t=>t.name.endsWith('.quaternion')||t.name==='root.position')
  const map=new Map(tracks.filter(t=>t.name.endsWith('.quaternion')).map(t=>[t.name.split('.')[0],t]))
  const root=tracks.find(t=>t.name==='root.position'),times=root.times
  const jaw=[],hips=[]
  times.forEach((t,i)=>{
    const set=(name,q)=>q.toArray(map.get(name).values,4*i)
    const rotate=(name,x=0,y=0,z=0)=>set(name,new T.Quaternion().setFromEuler(new T.Euler(x,y,z)))
    const walking=id==='walk',phase=i/(times.length-1)
    const fall=id==='death'?smooth((t-.23)/1.05):0
    const settle=id==='death'?pulse(t,1,1.36,2.36):0
    const wave=Math.sin(2*Math.PI*phase),weight=walking?wave*.45:0
    const breath=id==='idle'?.012*wave:0
    const brace=id==='lunge'?pulse(t,.15,.64,1.1):id==='warn'?pulse(t,0,.53,1.35):0
    for(const name in limits){
      const q=kick?new T.Quaternion().setFromEuler(new T.Euler(.012*wave,0,0)):new T.Quaternion().fromArray(map.get(name).values,4*i)
      const clav=name.startsWith('clavicle'),side=name==='clavicleL'?1:-1
      const x=clav?side*weight*.085:.006*brace+breath-.018*settle
      const y=name==='hips'?.034*weight:name==='chest'?-.042*weight:clav?0:.017*weight
      const z=name==='chest'?.044*weight:clav?side*(.09*brace-.08*settle):-.012*weight
      q.multiply(new T.Quaternion().setFromEuler(new T.Euler(x,y,z)))
      const rest=new T.Quaternion()
      const cap=limits[name]*(id==='death'?1-.96*fall:id==='tailswipe'?.32:1)
      set(name,rest.slerp(q,Math.min(1,cap/Math.max(.001,q.angleTo(rest)))))
    }
    const charge=id==='lunge'?pulse(t,.63,1.09,1.68):0
    // 後蹬：前掌承重，先收腿再向後展開。尾巴只抬起讓出後腿路徑。
    const braceKick=kick?pulse(t,0,.43,1.19):0
    const raise=kick?pulse(t,.21,.53,.92):0
    const drive=kick?pulse(t,.38,.53,.84):0
    const [x,y]=kick?[0,-.034+.084*raise]:torso(id,t).map(n=>n*.57)
    // 兩次對角支撐之間，重心隨離地抬升，落腳前回到支撐高度。
    const air=walking?(run?.034:.015)*pulse(phase%.5,run?.108:.27,run?.30:.38,run?.50:.5):0
    root.values.set([.002483673+(x+.37*fall)/K,-.047959984+(y+air-.075*fall+.017*settle)/K,-.061893658],3*i)
    const lean=.119*raise+charge*.115-(id==='lunge'?.045*pulse(t,0,.52,.85):0)
    // Short, reversible shift in the body. The AI alone advances the entity.
    const thrust=kick?.089*braceKick:id==='lunge'?.265*pulse(t,.73,1.09,1.74)-.16*pulse(t,0,.64,.98):0
    hips.push(0,.08921738,-.02230435+thrust/K)
    rotate('root',lean+.095*fall+.04*settle,0,-fall*1.98-.105*settle)
    for(const front of [false,true])for(const left of [false,true]){
      if(kick){
        const reach=.09*pulse(t,.08,.365,.53)-.18*drive
        plant(T,set,front,left,(left?1:-1)*.032*drive*(front?0:1),front?.034+.042*raise:.034+.03*raise+.05*drive,
          front?-.034*braceKick+.105*raise:reach,front?0:.19*drive)
        continue
      }
      if(walking){
        // 對角小跑；奔跑縮短著地期、前後腳錯開。支撐段向後的速度等於週期距離。
        const u=(phase+(front===left?0:.5)+(run&&front?.027:0))%1
        const span=run?.132:.27, step=run?MARSH_STEP.run:MARSH_STEP.walk
        const swing=smooth((u-span)/(1-span))
        const swingTime=Math.max(0,(u-span)/(1-span))
        const late=front?smooth((swingTime-.35)/.27):0
        const lift=Math.sin(Math.PI*swingTime)**.8
        const a=step*(span*.5-u)
        const d=step*span*.5
        const phase2=(u-span)/(1-span)
        const z=u<=span?a:-d+2*d*swing-.024*Math.sin(2*Math.PI*phase2)
        const side=left?1:-1
        plant(T,set,front,left,-x+side*(.012+lift*(front?.067:.022)),(front?.055-.022*late:.067)*lift-y,z+(front?.022:0),(front?-.21+.51*late:-.21)*lift)
        continue
      }
      const [dx,dy,dz]=stride(id,t,front,left)
      const roll=dy*1.75+dz*.66-y*.65
      const fold=id==='death'?pulse(t,.18,.71,1.49)+.44*settle:0
      const curl=id==='death'?smooth((t-(front?.52:.64))/.87):0
      const tuck=left?-.045*fold:.01*curl
      plant(T,set,front,left,dx*.45-x+tuck,dy*.72-y+(front?.88:.12)*lean+.055*fold+.012*curl,
        dz*.71+.37*lean+(front?.025:-.012)*curl,roll+.215*fold-.14*curl)
    }
    const euler=name=>new T.Euler().setFromQuaternion(new T.Quaternion().fromArray(map.get(name).values,4*i))
    const neck=euler('neck1')
    const warn=id==='warn'?pulse(t,0,.5,1.32):0
    const open=id==='lunge'?pulse(t,.57,.96,1.15):id==='warn'?.48*warn:
      id==='death'?.47*pulse(t,0,.36,1.6):id==='emerge'?.42*pulse(t,.22,.84,1.56):
      id==='hit'?.36*pulse(t,0,.2,.76):.09*(1-Math.cos(Math.PI*2*t/c.duration))
    jaw.push(open)
    rotate('neck1',neck.x*.48+warn*.14-.235*charge-.18*fall,neck.y*.68+.535*fall,neck.z*.5)
    rotate('head',neck.x*.24-.12*open-.15*fall,neck.y*.35+.45*fall)
    rotate('snout_01',-.075*open+.05*fall)
    rotate('snout_02',.14*open)
    for(let j=1;j<=6;j++){
      const name='tail'+j,a=euler(name)
      if(kick)rotate(name,(j<=2?.17:.38)*pulse(t,.04,.46,1.02),(j<=2?.005:.42)*pulse(t,.04,.46,1.02))
      else rotate(name,a.x*.78,a.y*.82-(j<=2?.433:.15)*fall+.13*(id==='death'?pulse(t,.6+j*.11,1.16+j*.105,2.35):0),a.z*.5)
    }
  })
  tracks.push(new T.VectorKeyframeTrack('hips.position',times,hips))
  tracks.push(new T.NumberKeyframeTrack("marshSkin.morphTargetInfluences[0]",times,jaw))
  if(id==='walk'){
    // 原片末鍵比標示的週期多半格。封閉首尾，避免切回時彈腳。
    for(const tr of tracks){
      tr.times=Float32Array.from(times,(_,i)=>i*c.duration/(times.length-1))
      tr.values.copyWithin(tr.values.length-tr.getValueSize(),0,tr.getValueSize())
    }
  }
  return new T.AnimationClip('marsh_'+(run?'run':id),c.duration,tracks)
}

// Both lips share a single sealed surface and the same snout bones. Insert
// narrow rings along the mouth seam. The middle ring recedes during opening,
// giving the mouth a dark interior without splitting the skin or moving UVs.
function bite(T,m,k,offset){
  const geo=m.geometry,attr=geo.attributes
  const data=Object.fromEntries(Object.entries(attr).map(([key,a])=>[key,Array.from(a.array)]))
  const {position:p,skinIndex:idx,skinWeight:wt}=data
  const y=i=>(p[3*i+1]+offset)*k,z=i=>p[3*i+2]*k
  const seam=i=>y(i)-.348-.085*(z(i)-1.58)
  let faces=geo.index.array
  for(const level of [-.016,0,.016]){
    const next=[],cache=new Map()
    function cut(a,b){
      if(seam(a)>seam(b))return cut(b,a)
      const key=a*65536+b
      if(cache.has(key))return cache.get(key)
      const j=p.length/3,f=(level-seam(a))/(seam(b)-seam(a))
      cache.set(key,j)
      // Both UV islands interpolate the same four influences at a cut.
      const weights=new Map()
      for(const [i,u] of [[a,1-f],[b,f]])for(let l=i*4;l<i*4+4;l++)
        weights.set(idx[l],(weights.get(idx[l])||0)+wt[l]*u)
      const top=[...weights].sort((a,b)=>b[1]-a[1]).slice(0,4)
      const sum=top.reduce((s,b)=>s+b[1],0)
      for(let n=0;n<4;n++){idx.push(top[n]?.[0]??0);wt.push((top[n]?.[1]??0)/sum)}
      for(const [name,v] of Object.entries(data)){
        if(v===wt||v===idx)continue
        const size=attr[name].itemSize
        for(let n=0;n<size;n++)v.push(v[a*size+n]*(1-f)+v[b*size+n]*f)
      }
      return j
    }
    for(let i=0;i<faces.length;i+=3){
      const tri=[faces[i],faces[i+1],faces[i+2]]
      const flag=tri.map(j=>seam(j)>level)
      const lone=flag.findIndex((v,j)=>v!==flag[(j+1)%3]&&v!==flag[(j+2)%3])
      if(lone<0||tri.every(i=>z(i)<1.18)){next.push(...tri);continue}
      const a=tri[lone],b=tri[(lone+1)%3],c=tri[(lone+2)%3]
      const splitB=Math.max(z(a),z(b))>=1.18,splitC=Math.max(z(a),z(c))>=1.18
      const u=splitB?cut(a,b):b,v=splitC?cut(a,c):c
      next.push(a,u,v)
      if(splitB)next.push(u,b,c)

      if(splitC)next.push(u,c,v)
    }
    faces=next
  }
  const delta=[],color=[]
  for(let i=0;i<p.length/3;i++){
    const u=smooth((z(i)-1.32)/.18),w=Math.max(0,1-Math.abs(seam(i))/.016)*u
    const a=.54*u*smooth((.016-seam(i))/.032)
    const dy=y(i)-.31,dz=z(i)-1.36
    delta.push(-.44*w*p[i*3],((Math.cos(a)-1)*dy-Math.sin(a)*dz)/k,
      (Math.sin(a)*dy+(Math.cos(a)-1)*dz-.51*w*dz)/k)
    const inner=u*smooth((.0165-Math.abs(seam(i)))/.004)
    color.push(1-.89*inner,1-.985*inner,1-.978*inner)
  }
  for(const [name,v] of Object.entries(data)){
    const a=attr[name]
    geo.setAttribute(name,new T.BufferAttribute(new a.array.constructor(v),a.itemSize,a.normalized))
  }
  geo.setIndex(faces)
  geo.setAttribute('color',new T.Float32BufferAttribute(color,3))
  geo.morphTargetsRelative=true
  geo.morphAttributes.position=[new T.Float32BufferAttribute(delta,3)]
  m.updateMorphTargets()
  m.name='marshSkin'
  m.material=m.material.clone()
  m.material.vertexColors=true
  m.material.morphTargets=true
}
// Same diagonal as the rendered 2.5 m terrain cells (soleGround).
export function marshFloor(grid,x,z){
  const X=x+600,Y=550-z,i=Math.floor(X/2.5)*2.5,j=Math.floor(Y/2.5)*2.5
  const u=(X-i)/2.5,v=(Y-j)/2.5
  return u+v<=1?grid(i,j)*(1-u-v)+grid(i+2.5,j)*u+grid(i,j+2.5)*v:
    grid(i+2.5,j+2.5)*(u+v-1)+grid(i+2.5,j)*(1-v)+grid(i,j+2.5)*(1-u)
}

const soles=new WeakMap()
// Called after the mixer and world placement. Move only the visual group.
// The swim path and the charge's airborne interval are lower bounds.
export function seatMarsh(g,grid,minHeight=-Infinity){
  let info=soles.get(g)
  if(!info){
    const m=g.getObjectByProperty('isSkinnedMesh',true)
    if(!m)return
    const p=m.geometry.attributes.position,seen=new Set(),ids=[]
    for(let i=0;i<p.count;i++){
      const low=(p.getY(i)+g.children[0].position.y)*g.scale.y<.4
      const key=p.getX(i)+','+p.getY(i)+','+p.getZ(i)
      if(!seen.has(key)){seen.add(key);ids.push([i,low])}
    }
    // The bind pose is constant. Multiply each active joint once per frame,
    // rather than recomputing a matrix for every weight of every support point.
    const {skinIndex,skinWeight}=m.geometry.attributes
    const points=[],joints=new Map()
    const origin=g.position.clone().set(0,0,0).applyMatrix4(m.bindMatrix)
    for(const [i,low] of ids){
      const bind=g.position.clone().fromBufferAttribute(p,i).applyMatrix4(m.bindMatrix)
      const influences=[]
      for(let j=4*i;j<4*i+4;j++){
        const weight=skinWeight.array[j],id=skinIndex.array[j]
        if(!weight)continue
        if(!joints.has(id))joints.set(id,m.bindMatrix.clone())
        influences.push({weight,matrix:joints.get(id)})
      }
      const delta=bind.clone().fromBufferAttribute(m.geometry.morphAttributes.position[0],i)
      const offset=delta.applyMatrix4(m.bindMatrix).sub(origin)
      points.push({bind,influences,low,offset})
    }
    info={m,points,joints,root:g.getObjectByName("root"),v:g.position.clone(),tmp:g.position.clone(),pos:g.position.clone()}
    soles.set(g,info)
  }
  const {m,points,joints,v,tmp,root,pos}=info
  g.updateMatrixWorld(true)
  let y=minHeight
  for(const [id,mat] of joints)mat.multiplyMatrices(m.skeleton.bones[id].matrixWorld,m.skeleton.boneInverses[id])
  // Once on its side, the shoulder and dorsal plates can support the body.
  const prone=Math.abs(root.quaternion.z)>.13
  for(const {bind,influences,low,offset} of points){
    if(!prone&&!low)continue
    pos.copy(bind).addScaledVector(offset,m.morphTargetInfluences[0])
    v.set(0,0,0)
    for(const {weight,matrix} of influences)v.addScaledVector(tmp.copy(pos).applyMatrix4(matrix),weight)
    v.applyMatrix4(m.bindMatrixInverse).applyMatrix4(m.matrixWorld)
    y=Math.max(y,marshFloor(grid,v.x,v.z)-(v.y-g.position.y))
  }
  g.position.y=y
}
