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
  const folds=[5358,6151,6374,6705,6550,6715,9106,9294,9725,9714,9756,9827]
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
  ids.forEach((src,i)=>p.copyAt(i,p,src))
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
    unfold(geo)
    const p=geo.attributes.position,bones=m.skeleton.bones
    const byName=new Map(bones.map((b,i)=>[b.name,i]))
    const index=name=>{
      if(!byName.has(name))throw Error('Missing marsh bone '+name)
      return byName.get(name)
    }
    const joints=new Uint16Array(p.count*4),weights=new Float32Array(joints.length)
    // Continuous roll-off at the shoulder, hips and neck. Armour rides with the trunk.
    for(let i=0;i<p.count;i++){
      const x=p.getX(i)*k,y=(p.getY(i)+g.children[0].position.y)*k,z=p.getZ(i)*k
      const leg=smooth((Math.abs(x)-.024-.115*smooth(y/.32))/(.17+.24*smooth(y/.42)))*smooth((.77-y)/.62)
        *smooth((z+.73)/.21)*smooth((1.44-z)/.21)
        *smooth((Math.abs(z-.32)-.03)/.29)
      const name=(z>.31?'front':'rear')+'Upr'+(x>0?'L':'R')
      const put=(j,b,w)=>{joints[4*i+j]=index(b);weights[4*i+j]=w}
      put(0,name,leg)
      if(z<-.2){
        const u=Math.min(6,Math.max(0,(-z-.2)/.267)),a=Math.floor(u)
        put(1,a?'tail'+a:'root',(1-leg)*(1-u+a))
        put(2,'tail'+Math.min(a+1,6),(1-leg)*(u-a))
      }else{
        const neck=smooth((z-.72)/.65)
        put(1,'root',(1-leg)*(1-neck))
        put(2,'neck1',(1-leg)*neck)
      }
    }
    geo.setAttribute('skinIndex',new T.BufferAttribute(joints,4))
    geo.setAttribute('skinWeight',new T.BufferAttribute(weights,4))
  })
}

// World-space planted paws. Opposing diagonal pairs lift in sequence.
// Positions are in metres, converted once into the model's bone units.
function stride(id,t,front,left){
  const phase=(front===left?0:.5)
  let lift=0,reach=0,spread=0
  if(id==='walk'){
    const a=2*Math.PI*(t/1.15+phase)
    lift=.105*Math.max(0,Math.sin(a))**2
    reach=-.121*Math.cos(a)
  }
  if(id==='emerge'||id==='lunge'){
    const climb=id==='emerge',s=t-(front?0:.18)-(climb&&left?.26:0)
    lift=(climb?.15:.09)*pulse(s,climb?.24:.74,climb?.66:1.03,climb?1:1.22)
    reach=(front?.15:.105)*pulse(s,climb?.34:.79,climb?.86:1.15,climb?1.54:1.73)
    if(!climb)reach-=.095*pulse(s,1.38,1.65,2.22)
  }
  if(id==='death'){
    spread=.13*smooth((t-.25)/.86)
    reach=(front?.08:-.09)*smooth((t-.3)/.8)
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
export function calibratedClip(T,id,data){
  const c=T.AnimationClip.parse(data)
  const tracks=[]
  for(const tr of c.tracks){
    const [bone,prop]=tr.name.split('.')
    if(prop==='quaternion'&&(/^tail/.test(bone)||bone==='neck1')){
      // The old crocodile neck compensator assumed a much longer snout.
      // Settle the jaw against the ground on death, compress before charging.
      if(bone==='neck1'&&(id==='death'||id==='warn')){
        const q=new T.Quaternion(),settle=new T.Quaternion()
        tr.times.forEach((t,i)=>{
          const roll=id==='death'?.16*smooth((t-.32)/.8):0
          const pitch=id==='death'?.133*smooth((t-.32)/.8):.19*pulse(t,0,.48,1.26)
          settle.setFromEuler(new T.Euler(pitch,0,roll))
          q.fromArray(tr.values,i*4).premultiply(settle).normalize().toArray(tr.values,i*4)
        })
      }
      if(id==='walk'&&bone==='tail1'){
        const q=new T.Quaternion(),tilt=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),.058)
        tr.times.forEach((_,i)=>q.fromArray(tr.values,i*4).premultiply(tilt).toArray(tr.values,i*4))
      }
      tracks.push(tr)
      continue
    }
    if(prop!=='position'||(bone!=='root'&&!bone.includes('Upr')))continue
    const front=bone.startsWith('front'),left=bone.endsWith('L')
    const origin=bone==='root'?[.002483673,-.047959984,-.061893658]:
      front?[(left?1:-1)*.111522,0,0]:[(left?1:-1)*.1561304,-.1115217,-.20817388]
    tr.times.forEach((t,i)=>{
      let [x,y]=torso(id,t),z=0
      if(bone!=='root'){
        const [dx,dy,dz]=stride(id,t,front,left)
        x=dx-x;y=dy-y;z=dz
      }
      tr.values.set([origin[0]+x/K,origin[1]+y/K,origin[2]+z/K],3*i)
    })
    tracks.push(tr)
  }
  return new T.AnimationClip('marsh_'+id,c.duration,tracks)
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
      if((p.getY(i)+g.children[0].position.y)*g.scale.y>.32)continue
      const key=p.getX(i)+','+p.getY(i)+','+p.getZ(i)
      if(!seen.has(key)){seen.add(key);ids.push(i)}
    }
    // The bind pose is constant. Multiply each active joint once per frame,
    // rather than recomputing a matrix for every weight of every support point.
    const {skinIndex,skinWeight}=m.geometry.attributes
    const points=[],joints=new Map()
    for(const i of ids){
      const bind=g.position.clone().fromBufferAttribute(p,i).applyMatrix4(m.bindMatrix)
      const influences=[]
      for(let j=4*i;j<4*i+4;j++){
        const weight=skinWeight.array[j],id=skinIndex.array[j]
        if(!weight)continue
        if(!joints.has(id))joints.set(id,m.bindMatrix.clone())
        influences.push({weight,matrix:joints.get(id)})
      }
      points.push({bind,influences})
    }
    info={m,points,joints,v:g.position.clone(),tmp:g.position.clone()}
    soles.set(g,info)
  }
  const {m,points,joints,v,tmp}=info
  g.updateMatrixWorld(true)
  let y=minHeight
  for(const [id,mat] of joints)mat.multiplyMatrices(m.skeleton.bones[id].matrixWorld,m.skeleton.boneInverses[id])
  for(const {bind,influences} of points){
    v.set(0,0,0)
    for(const {weight,matrix} of influences)v.addScaledVector(tmp.copy(bind).applyMatrix4(matrix),weight)
    v.applyMatrix4(m.bindMatrixInverse).applyMatrix4(m.matrixWorld)
    y=Math.max(y,marshFloor(grid,v.x,v.z)-(v.y-g.position.y))
  }
  g.position.y=y
}
