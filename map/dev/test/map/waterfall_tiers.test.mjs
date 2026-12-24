import * as W from '../../render/waterfall.mjs'
const check=(x,m)=>{if(!x)throw Error(m)}
class Geo{
 attributes={position:{count:0}}
 setAttribute(k,v){this.attributes[k]=v}
 setIndex(){} computeVertexNormals(){} computeBoundingSphere(){} rotateX(){}
}
class Mesh{
 constructor(geometry,material){Object.assign(this,{geometry,material})}
 rotation={}
 position={set(x,y,z){Object.assign(this,{x,y,z})}}
}
class Attr{constructor(array){this.array=array}}
const T={TextureLoader:class{async loadAsync(){return {}}},Mesh,Group:class{children=[];add(x){this.children.push(x)}},
 BufferGeometry:Geo,InstancedBufferGeometry:Geo,PlaneGeometry:Geo,InstancedBufferAttribute:Attr,Float32BufferAttribute:Attr,
 ShaderMaterial:class{constructor(x){Object.assign(this,x)}},Vector4:class{},MeshBasicMaterial:class{},UniformsLib:{},UniformsUtils:{clone:()=>({})}}
const f=await W.createWaterfall(T,{userData:{},add(){}},{ground:()=>0,waterAt:()=>4,uniforms:{}})
const [core,mid,outer,mask,mist,pan]=f.group.children
const step=(d,low=false)=>f.update({position:{x:pan.position.x+d,z:pan.position.z}},low)
step(5,true)
check(outer.visible===false&&mist.geometry.instanceCount===Math.ceil(f.puffs/2),'low quality')
check([core,mid,mask].every(x=>x.visible!==false),'keep core')
step(5)
check(outer.visible&&mist.geometry.instanceCount===f.puffs,'restore')
for(const [m,end,w] of [[pan,260,40],[mist,420,60]]){
 const a=m.material.uniforms.uFallFade
 check(m.material.fragmentShader.includes('*uFallFade'),'shader alpha')
 for(const [d,v] of [[end-w,1],[end-w/2,.5],[end,0],[end+12,0],[end-w,1]]){
  step(d);check(Math.abs(a.value-v)<1e-6&&m.visible===(v>0),'fade '+d)
 }
}
