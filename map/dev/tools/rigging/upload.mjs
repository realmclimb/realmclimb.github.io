// Run from /map/index.html after sceneryReady, with the desired revision served
// on this origin. The tiny target isolates buffer transfers, NOT GPU frame time.
export async function measure(){
 const T=window.THREE,V=T.Vector3
 const {rigging}=await import('../../render/rigging.mjs')
 const {climb,Shape}=await import('../../render/bridge_base.mjs')
 const html=await (await fetch('index.html')).text()
 const src=html.slice(html.indexOf('function cliffCable('),html.indexOf('function useRope('))
 const E=(x,y,h)=>new V(x-600,h,550-y),ground=window.__v6.gridH
 const low=[454,884],high=[455,918]
 const cable=Function('THREE','E','L','SS','gridH',src+';return cliffCable')(T,E,T.MathUtils.lerp,
  (a,b,t)=>T.MathUtils.smoothstep(t,a,b),ground)({a:low,b:high})
 const renderer=new T.WebGLRenderer(),scene=new T.Scene(),cam=new T.PerspectiveCamera(54,1,.01,200)
 renderer.setSize(8,8)
 const gl=renderer.getContext()
 let bytes=0,uniform=0
 for(const [name,k] of [['bufferData',1],['bufferSubData',2]]){
  const original=gl[name].bind(gl)
  gl[name]=(...args)=>{
   const a=args[k]
   bytes+=typeof a==='number'?a:a.byteLength
   return original(...args)
  }
 }
 const locations=new Map(),lookup=gl.getUniformLocation.bind(gl)
 gl.getUniformLocation=(p,name)=>{
  const loc=lookup(p,name)
  if(name.startsWith('ropeFrame')||name==='ropeLength'||name==='pixels')locations.set(loc,name)
  return loc
 }
 for(const name of ['uniform3fv','uniform1f','uniform2f']){
  const orig=gl[name].bind(gl)
  gl[name]=(loc,...args)=>{
   if(locations.has(loc))uniform+=args[0].byteLength||args.length*4
   return orig(loc,...args)
  }
 }
 const rig=await rigging(T,scene,renderer,fetch.bind(window),o=>new T.MeshPhongMaterial(o))
 climb(new Shape(),new Shape(),{low,high,ground,seed:454*.31,fine:true,rig:rig.climb,line:t=>{
  const p=cable.line.getPoint(t)
  return [p.x+600,550-p.z,p.y]
 }})
 const p0=E(695.999,654.367,10.873),p1=E(704.816,661.844,9.308)
 const rope=new T.Mesh(new T.TubeGeometry(new T.LineCurve3(p0,p1),12,.05,6))
 const line=new T.Line(new T.BufferGeometry())
 const out=[['case','frame','geometry_B','rig_uniform_B','draws','triangles','update_ms']]
 bytes=uniform=0
 const start=performance.now()
 rig.prepare({});rig.warm()
 out.push(['load',-1,bytes,uniform,renderer.info.render.calls,renderer.info.render.triangles,(performance.now()-start).toFixed(3)])
 for(const kind of ['cliff','haul','cast']){
  rope.visible=kind==='haul';line.visible=kind==='cast'
  for(let i=-1;i<180;i++){
   const t=Math.max(0,i)/179
   cam.position.copy(E(455.8+18*t,918-15*t,76.4+3*t))
   if(kind!=='cliff'){
    const r=rope.geometry.attributes.position,pts=[]
    for(let j=0;j<=12;j++){
     const u=j/12,p=p0.clone().lerp(p1,u)
     p.y-=4*u*(1-u)*(.18+.6*(1-t))+2*(1-u)*(1-t)
     for(let k=0;k<7;k++)r.setXYZ(j*7+k,p.x+.05*Math.cos(k*Math.PI/3),p.y+.05*Math.sin(k*Math.PI/3),p.z)
     const q=E(607,726,4).lerp(E(615,725,1),u*(.01+.99*t))
     q.y+=Math.sin(u*Math.PI)*t*1.6
     pts.push(q)
    }
    r.needsUpdate=true;line.geometry.setFromPoints(pts)
    cam.position.copy(kind==='haul'?p0:pts[0]);cam.position.z+=1+21*t
   }
   bytes=uniform=0
   const start=performance.now()
   rig.update(cam.position,{rope},line)
   const elapsed=performance.now()-start
   for(const m of scene.children){
    m.frustumCulled=false
    // Measure one family at a time, including all its spans.
    if(kind!=='cliff' && m.name==='攀繩')m.visible=false
   }
   cam.lookAt(kind==='cliff'?E(455,913,75):kind==='haul'?p1:E(615,725,1))
   renderer.render(scene,cam)
   out.push([kind,i,bytes,uniform,renderer.info.render.calls,renderer.info.render.triangles,elapsed.toFixed(3)])
  }
 }
 renderer.dispose();renderer.forceContextLoss()
 return out.map(row=>row.join(',')).join('\n')+'\n'
}
