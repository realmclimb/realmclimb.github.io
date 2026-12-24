import sites from './trestle_data.mjs'
import {transfer} from './abut_stream.mjs'

// Blender template. Positions in half millimetres, local Y up.
// Odd vertex counts can leave the index array unaligned in the packed file.
export function unpackTrestle(bytes){
  let off=0
  const view=new DataView(bytes)
  function read(Type,count){
    const start=off
    off+=count*Type.BYTES_PER_ELEMENT
    if(off>bytes.byteLength)throw Error('truncated trestle')
    return new Type(bytes.slice(start,off))
  }
  const parts=[]
  for(let i=0;i<2;i++){
    const n=view.getUint32(off,true),k=view.getUint32(off+4,true)
    off+=8
    const arrays=[read(Int16Array,n*3),read(Int16Array,n*3),read(Uint16Array,n*2),read(Uint8Array,n*3),read(Uint16Array,k)]
    if(!n||!k||k%3||arrays[4].some(v=>v>=n))throw Error('invalid trestle')
    parts.push({arrays})
  }
  if(off!==bytes.byteLength)throw Error('bad trestle length')
  return parts
}

function finish(m){
  const bind=m.onBeforeCompile,key=m.customProgramCacheKey()
  m.vertexColors=true
  m.normalScale.set(.66,.66)
  m.customProgramCacheKey=()=>key+'|trestle-rings'
  m.onBeforeCompile=function(sh,r){
    bind.call(this,sh,r)
    sh.vertexShader=sh.vertexShader.replace('#include <color_vertex>',
      '#include <color_vertex>\n vColor.rgb *= 255.0/150.0;')
    // Irregular growth rings on the two sawn ends of each horizontal beam.
    sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      if(vUv.x>.5&&vUv.y>.5){
        float streak=sin(97.*vUv.x+sin(12.*vUv.y))*.5+.5;
        diffuseColor.rgb+=vec3(.034,.044,.012)*(.56+.55*streak);
      }
      vec2 cut=(vUv-vec2(.8125,.125))*vec2(16.,24.);
      if(max(abs(cut.x),abs(cut.y))<1.001){
        cut+=vec2(.14,-.08);
        float radius=length(cut)+.035*sin(cut.y*9.+cut.x*3.)+.018*sin(cut.x*21.);
        float phase=radius*6.2+.17*sin(radius*13.);
        float fade=1.-smoothstep(.12,.45,fwidth(phase));
        float ring=smoothstep(.23,.48,abs(fract(phase)-.5));
        diffuseColor.rgb*=vec3(1.24,1.11,.93)*(1.+fade*(.17-.53*ring));
      }`)
  }
}

export function pierIndex(p){
  return sites.findIndex(([x,y,h,w])=>Math.abs(x-p.at[0])<.0001&&Math.abs(y-p.at[1])<.0001&&
    Math.abs(h-p.under)<.0001&&w===p.half)
}

// Keep the original timber index intact. Hide just the ranges covered by
// completed templates. Adjacent visible fallback ranges share a draw call.
function ranges({mesh,slots}){
  const g=mesh.geometry
  g.clearGroups()
  let from=0
  for(const s of slots)if(s.root.visible){
    if(s.start>from)g.addGroup(from,s.start-from,0)
    from=s.start+s.count
  }
  if(from<g.index.count)g.addGroup(from,g.index.count-from,0)
}

export function trestleStream(T,renderer,bridges,wood,hemp){
  finish(wood)
  hemp.vertexColors=true
  hemp.color.setScalar(255/150)
  const gl=renderer.getContext(),slots=[]
  const stats={bytes:0,last:0,peak:0,peakBytes:0,pending:0,visible:0}
  for(const b of bridges){
    b.mesh.material=[b.mesh.material]
    for(const s of b.slots){
      const [x,y,h,,bytes,version]=sites[s.id]
      const root=new T.Group(),center=new T.Vector3(x-600,h,550-y)
      root.name='木排架 '+x
      root.position.copy(center).sub(b.origin)
      root.position.y-=4.367827306985846
      root.rotation.y=Math.atan2(s.dir[1],s.dir[0])
      root.visible=false
      b.mesh.parent.add(root)
      Object.assign(s,{root,center,bytes,version,b,retry:0})
      slots.push(s)
    }
    ranges(b)
  }
  function show(s,on){
    if(s.root.visible===on)return
    s.root.visible=on
    ranges(s.b)
  }
  function release(s){
    show(s,false)
    s.root.clear()
    if(s.jobs){
      for(const j of s.jobs){
        j.g.dispose()
        for(const buffer of j.handles)gl.deleteBuffer(buffer)
      }
      stats.bytes-=s.bytes
      s.jobs=null
    }
    s.done=false
  }
  function fail(s,e){
    release(s)
    s.retry=performance.now()+15000
    console.warn('保留原木排架',s.id,e)
  }
  renderer.domElement.addEventListener('webglcontextrestored',()=>slots.forEach(release))
  let loading=false
  async function load(s){
    loading=true
    try{
      const path='../../m/Trestle'+String(s.id).padStart(2,'0')+'.bin?v='+s.version
      const res=await fetch(new URL(path,import.meta.url))
      if(!res.ok)throw Error(res.status)
      let data=await res.arrayBuffer()
      if(new Uint8Array(data)[0]===31)
        data=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      if(data.byteLength!==s.bytes+16)throw Error('trestle size mismatch')
      if(!s.wanted||stats.bytes+s.bytes>6*1024*1024)return
      s.jobs=unpackTrestle(data).map(packet=>({
        packet,g:new T.BufferGeometry(),handles:[],part:0,offset:0
      }))
      stats.bytes+=s.bytes
      stats.peakBytes=Math.max(stats.peakBytes,stats.bytes)
    }catch(e){fail(s,e)}finally{loading=false}
  }
  function attach(s){
    s.jobs.forEach((j,i)=>{
      const {g}=j
      g.boundingSphere=new T.Sphere(new T.Vector3(),26000)
      const m=new T.Mesh(g,i?hemp:wood)
      m.scale.setScalar(.0005)
      m.castShadow=m.receiveShadow=true
      m.raycast=()=>{}
      s.root.add(m)
      j.packet=null
    })
    s.done=true
  }
  function tick(eye,budget){
    stats.last=0
    const now=performance.now()
    const order=[]
    for(const s of slots){
      const {x,y,z}=s.center
      // The tall bridge can be approached at the waterline or from above.
      s.d=Math.hypot(x-eye.x,z-eye.z,Math.max(0,eye.y-y,y-eye.y-s.drop))
      s.wanted=s.d<(s.jobs?15.5:14)
      if(!s.wanted&&s.jobs)release(s)
      if(s.wanted&&!s.done&&s.retry<=now)order.push(s)
      if(s.done)show(s,s.d<(s.root.visible?13.5:12.5))
    }
    order.sort((a,b)=>a.d-b.d)
    const limit=6*1024*1024
    if(!loading&&order.filter(s=>s.jobs).length<2){
      const next=order.find(s=>!s.jobs&&stats.bytes+s.bytes<=limit)
      if(next)load(next)
    }
    for(const s of order){
      if(!s.jobs||stats.last>=budget)continue
      try{
        const job=s.jobs.find(j=>j.part<5)
        stats.last+=transfer(T,gl,job,budget-stats.last)
        if(s.jobs.every(j=>j.part===5)){
          attach(s)
          show(s,s.d<12.5)
        }
      }catch(e){fail(s,e);break}
    }
    stats.pending=order.length
    stats.visible=slots.filter(s=>s.root.visible).length
    stats.peak=Math.max(stats.peak,stats.last)
  }
  return {tick,stats}
}
