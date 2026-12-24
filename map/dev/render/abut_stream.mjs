import versions from './abut_data.mjs'

const chunk = 256 * 1024
const names = ['position','normal','uv','color','index']
const distances = [0,6,13], fetchAt = [12,23,63], releaseAt = [14,27,69]

// The original 48 m meshes are always available, even on a cold teleport.
// Concatenate their arrays, retaining separate draw ranges and bounds.
export async function skyline(T,renderer,rows,material,resources) {
  let bytes=0, buffers=0
  for(let first=0;first<rows.length;){
    let size=0,n=0,count=0,last=first
    while(last<rows.length){
      const {far}=rows[last]
      const next=far.n*32+far.idx.length*2
      if(size+next>chunk)break
      size+=next; n+=far.n; count+=far.idx.length; last++
    }
    if(first===last)throw Error('oversized skyline')
    const data=new T.InterleavedBuffer(new Float32Array(n*8),8)
    const indices=new T.BufferAttribute(new Uint16Array(count),1)
    let start=0,offset=0
    for(const {bank,far} of rows.slice(first,last)){
      const geo=new T.BufferGeometry()
      resources.push(geo)
      geo.setAttribute('position',new T.BufferAttribute(new Float32Array(far.pos),3))
      geo.setIndex(far.idx)
      geo.computeVertexNormals()
      geo.translate(-bank.position.x,-bank.position.y,-bank.position.z)
      geo.computeBoundingSphere()
      for(let i=0;i<far.n;i++){
        const j=(offset+i)*8
        for(let k=0;k<3;k++){
          data.array[j+k]=geo.attributes.position.array[i*3+k]
          data.array[j+3+k]=geo.attributes.normal.array[i*3+k]
        }
        data.array[j+6]=far.uv[i*2]
        data.array[j+7]=far.uv[i*2+1]
      }
      for(const index of far.idx)indices.array[start++]=index+offset
      offset+=far.n
      geo.setAttribute('position',new T.InterleavedBufferAttribute(data,3,0))
      geo.setAttribute('normal',new T.InterleavedBufferAttribute(data,3,3))
      geo.setAttribute('uv',new T.InterleavedBufferAttribute(data,2,6))
      geo.setIndex(indices)
      geo.setDrawRange(start-far.idx.length,far.idx.length)
      const mesh=new T.Mesh(geo,material)
      mesh.castShadow=mesh.receiveShadow=true
      bank.addLevel(mesh,48)
    }
    if(renderer){
      const scene=new T.Scene(),target=new T.WebGLRenderTarget(1,1),old=renderer.getRenderTarget()
      const g=rows[first].bank.levels[0].object.geometry
      const mat=new T.MeshBasicMaterial(),proxy=new T.Mesh(g,mat)
      const {start,count}=g.drawRange
      try {
        proxy.frustumCulled=false
        scene.add(proxy)
        g.setDrawRange(start,3)
        renderer.setRenderTarget(target)
        renderer.render(scene,new T.OrthographicCamera(-1,1,1,-1,.1,2))
      } finally {
        renderer.setRenderTarget(old)
        g.setDrawRange(start,count)
        mat.dispose();target.dispose()
      }
      if(last<rows.length)await new Promise(resolve=>requestAnimationFrame(()=>resolve()))
    }
    first=last; bytes+=size; buffers+=2
  }
  return {bytes,buffers}
}

// GLBufferAttribute lets us allocate storage without transferring an array
// of zeros. Never expose a half-filled buffer to the scene or its shadows.
export function transfer(T,gl,job,budget) {
  const {arrays}=job.packet
  let used=0
  while(used<budget && job.part<arrays.length){
    const i=job.part, a=arrays[i], index=i===4
    const target=index?gl.ELEMENT_ARRAY_BUFFER:gl.ARRAY_BUFFER
    const old=gl.getParameter(index?gl.ELEMENT_ARRAY_BUFFER_BINDING:gl.ARRAY_BUFFER_BINDING)
    const length=Math.min(budget-used,a.byteLength-job.offset)
    try {
      if(!job.offset){
        const buffer=gl.createBuffer()
        if(!buffer)throw Error('bank buffer allocation failed')
        job.handles.push(buffer)
        gl.bindBuffer(target,buffer)
        gl.bufferData(target,a.byteLength,gl.STATIC_DRAW)
        const size=index?1:i===2?2:3
        const type=index?(a.BYTES_PER_ELEMENT===4?gl.UNSIGNED_INT:gl.UNSIGNED_SHORT):
          i===3?gl.UNSIGNED_BYTE:i===2?gl.UNSIGNED_SHORT:gl.SHORT
        const attr=new T.GLBufferAttribute(buffer,type,size,a.BYTES_PER_ELEMENT,a.length/size)
        attr.normalized=!index && i!==0
        if(index)job.g.setIndex(attr)
        else job.g.setAttribute(names[i],attr)
      }else gl.bindBuffer(target,job.handles[i])
      gl.bufferSubData(target,job.offset,new Uint8Array(a.buffer,a.byteOffset+job.offset,length))
    } finally { gl.bindBuffer(target,old) }
    used+=length;job.offset+=length
    if(job.offset===a.byteLength){job.part++;job.offset=0}
  }
  return used
}

export function streamBanks(T,renderer,rows,mat,base){
  const gl=renderer.getContext(), slots=[]
  let active,worker,bytes=base.bytes,buffers=base.buffers
  const stats={...base,peakBytes:bytes,peakBuffers:buffers,last:0,peak:0,total:bytes}
  for(const {bank,id,e} of rows)for(const tier of [0,1,2]){
    slots.push({bank,id,tier,dir:e.dir,scale:id?2000:5000,retry:0})
  }
  function release(s) {
    if(s.mesh){
      const {bank,mesh}=s
      bank.remove(mesh)
      bank.levels.splice(bank.levels.findIndex(l=>l.object===mesh),1)
      if(bank.levels.length===1)bank.levels[0].object.visible=true
      s.mesh=null
    }
    if(s.g){
      s.g.dispose()
      // An unrendered geometry has not registered Three's dispose hook yet.
      for(const b of s.handles)gl.deleteBuffer(b)
      bytes-=s.bytes;buffers-=5
      s.g=null;s.handles=null
    }
    s.packet=null
  }
  function fail(s,error){
    release(s)
    s.retry=performance.now()+15000
    if(active===s)active=null
    console.warn('橋端暫留較遠級',s.id,s.tier,error)
  }
  async function start(s){
    active=s
    try{
      const name=s.id?'AbutBank'+s.id:'Abut626'
      const url=new URL('../../m/'+name+'-'+s.tier+'.bin?v='+versions[s.id][s.tier],import.meta.url)
      const response=await fetch(url)
      if(!response.ok)throw Error(response.status)
      const data=await response.arrayBuffer()
      if(!worker)worker=new Worker(new URL('./abut_worker.js?v=94435c0a8e',import.meta.url))
      worker.onmessage=({data})=>{
        if(data.error)return fail(s,data.error)
        active=null
        if(s.wanted)s.packet=data
      }
      worker.onerror=e=>{worker.terminate();worker=null;fail(s,e.message)}
      worker.postMessage({bytes:data,scale:s.scale},[data])
    }catch(e){fail(s,e)}
  }
  function attach(s){
    const [x,y,z,r]=s.packet.sphere, [u,v]=s.dir
    s.g.boundingSphere=new T.Sphere(new T.Vector3(x,y,z).multiplyScalar(s.scale),r*s.scale)
    const m=s.mesh=new T.Mesh(s.g,mat)
    m.position.set(-u,0,v)
    m.rotation.y=Math.atan2(v,u)
    m.scale.setScalar(1/s.scale)
    m.castShadow=m.receiveShadow=true
    m.raycast=()=>{} // GPU-only buffers. Gameplay uses WALK and COLS.
    s.bank.addLevel(m,distances[s.tier])
    s.packet=null
  }
  renderer.domElement.addEventListener('webglcontextrestored',()=>slots.forEach(release))
  function tick(eye){
    const now=performance.now()
    stats.last=0
    for(const s of slots){
      s.d=s.bank.position.distanceTo(eye)
      s.wanted=s.d<(s.g||s.packet?releaseAt:fetchAt)[s.tier]
      if(!s.wanted && (s.g||s.packet))release(s)
    }
    // Prioritise the currently visible tier, then prepare its neighbours.
    const order=slots.filter(s=>s.wanted&&!s.mesh&&s.retry<=now)
    const score=s=>s.d+Math.abs(s.tier-(s.d<6?0:s.d<13?1:2))*20
    order.sort((a,b)=>score(a)-score(b))
    if(!active && order.filter(s=>s.packet).length<2){
      const s=order.find(s=>!s.packet)
      if(s)start(s)
    }
    for(const s of order){
      if(!s.packet)continue
      if(!s.g){
        s.bytes=s.packet.arrays.reduce((n,a)=>n+a.byteLength,0)
        if(bytes+s.bytes>16*1024*1024||buffers+5>60)continue
        bytes+=s.bytes;buffers+=5
        s.g=new T.BufferGeometry();s.handles=[];s.part=0;s.offset=0
      }
      try{
        stats.last+=transfer(T,gl,s,chunk-stats.last)
        if(s.part===5)attach(s)
      }catch(e){fail(s,e);break}
      if(stats.last===chunk)break
    }
    stats.bytes=bytes;stats.buffers=buffers
    stats.peak=Math.max(stats.peak,stats.last)
    stats.peakBytes=Math.max(stats.peakBytes,bytes)
    stats.peakBuffers=Math.max(stats.peakBuffers,buffers)
    stats.pending=order.length;stats.total+=stats.last
  }
  return {tick,stats}
}
