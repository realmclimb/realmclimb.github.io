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

export function trestleStream(T,renderer,parent,old,keep,material,origin){
  const gl=renderer.getContext(),center=new T.Vector3(35.125,2.6,288)
  const root=new T.Group()
  root.name='木排架 635.125'
  root.position.set(35.125,0,288).sub(origin)
  root.visible=false
  parent.add(root)
  finish(material)
  const stats={bytes:0,last:0,peak:0,ready:false}
  let jobs=null,loading=false,retry=0
  function reset(){
    root.clear()
    for(const j of jobs||[]){
      j.g.dispose()
      for(const b of j.handles)gl.deleteBuffer(b)
    }
    jobs=null
    old.setDrawRange(0,Infinity)
    stats.bytes=0;stats.ready=false
  }
  function fail(e){
    reset();retry=performance.now()+15000
    console.warn('保留原木排架',e)
  }
  renderer.domElement.addEventListener('webglcontextrestored',reset)
  async function load(){
    loading=true
    try{
      const url=new URL('../../m/Trestle635.bin?v=9e704d5de2',import.meta.url)
      const res=await fetch(url)
      if(!res.ok)throw Error(res.status)
      jobs=unpackTrestle(await res.arrayBuffer()).map(packet=>({
        packet,g:new T.BufferGeometry(),handles:[],part:0,offset:0
      }))
    }catch(e){fail(e)}finally{loading=false}
  }
  function attach(){
    jobs.forEach(({g},i)=>{
      g.boundingSphere=new T.Sphere(new T.Vector3(),12000)
      for(const h of i?[0,.016,.032]:[0]){
        const m=new T.Mesh(g,material)
        m.scale.setScalar(.0005)
        m.position.y=h
        m.castShadow=m.receiveShadow=true
        m.raycast=()=>{}
        root.add(m)
      }
    })
    for(const j of jobs)j.packet=null
    stats.ready=true
  }
  function tick(eye,budget){
    stats.last=0
    const d=eye.distanceTo(center)
    if(d<38&&!stats.ready){
      if(!jobs&&!loading&&performance.now()>retry)load()
      if(jobs&&budget>0){
        try{
          const job=jobs.find(j=>j.part<5)
          stats.last=transfer(T,gl,job,budget)
          stats.bytes+=stats.last
          stats.peak=Math.max(stats.peak,stats.last)
          if(jobs.every(j=>j.part===5))attach()
        }catch(e){fail(e)}
      }
    }
    root.visible=stats.ready&&d<(root.visible?33:30)
    old.setDrawRange(0,root.visible?keep:Infinity)
  }
  return {tick,stats}
}
