// flock /tmp/rc_browser.lock node dev/test/croc/render.cjs 輸出目錄 [film]
// 只讀本地三個模型；逐格手動步進，截取與繪製在同一輪完成。
const {chromium}=require('playwright'), fs=require('node:fs'), path=require('node:path')
const {spawn}=require('node:child_process')
const dir=path.resolve(process.argv[2]), root=path.resolve(__dirname,'../../..')
const three=path.dirname(require.resolve('three/package.json'))
async function main(){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
 try{
 const p=await browser.newPage(),errors=[]
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 await p.route('**/*',r=>{
   const a=new URL(r.request().url()).pathname
   if(a==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8">'})
   const file=a.startsWith('/three/')?three+a.slice(6):root+a
   if(a==='/dev/render/look.mjs')return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(file,'utf8')+'\nexport {compile,finish}'})
   return r.fulfill({path:file})
 })
 await p.goto('http://localhost/')
 for(const url of ['/three/build/three.min.js','/three/examples/js/loaders/GLTFLoader.js','/cc/meshopt_decoder.js'])await p.addScriptTag({url})
 await p.evaluate(async()=>{
   const T=THREE, {crocMotion}=await import('/dev/game/croc_motion.mjs')
   const {fitMarsh,calibratedClip}=await import('/dev/game/marsh_rig.mjs')
   const {compile,finish}=await import('/dev/render/look.mjs')
   const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
   renderer.outputEncoding=T.sRGBEncoding;renderer.toneMapping=T.ACESFilmicToneMapping
   renderer.toneMappingExposure=.93
   renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
   const scene=new T.Scene(),cam=new T.PerspectiveCamera(32,16/9,.02,100)
   const sun=new T.DirectionalLight(),sky=new T.HemisphereLight()
   scene.add(sun,sky,sun.target)
   sun.castShadow=true;sun.shadow.mapSize.set(2048,2048)
   Object.assign(sun.shadow.camera,{left:-6,right:6,bottom:-6,top:6,near:.1,far:36})
   sun.shadow.normalBias=.009
   scene.fog=new T.FogExp2(0x989faa,.0028)
   const ground=new T.PlaneGeometry(90,90,240,240),rgb=[]
   for(let i=0;i<ground.attributes.position.count;i++){
     const v=.76+.08*Math.sin(73*i)+.06*Math.cos(49*i)
     rgb.push(.24*v,.209*v,.145*v)
   }
   ground.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
   const land=new T.Mesh(ground,new T.MeshStandardMaterial({vertexColors:true,roughness:.94}))
   land.rotation.x=-Math.PI/2;land.receiveShadow=true;scene.add(land)
   const pool=new T.Mesh(new T.PlaneGeometry(80,80),new T.MeshPhongMaterial({color:0x246568,transparent:true,opacity:.67,depthWrite:false}))
   pool.rotation.x=-Math.PI/2;scene.add(pool)
   const loader=new T.GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
   const animals={}
   for(const [id,len] of [['croc',3.4],['wolf',2.87],['marsh',3.6975]]){
     const model=(await loader.loadAsync('/g/'+id+'.json')).scene
     const data=await fetch(id==='marsh'?'/g/marsh_moves.json':'/c/'+id+'.json').then(r=>r.json())
     const g=animals[id]=new T.Group(),bb=new T.Box3().setFromObject(model)
     g.scale.setScalar(len/(bb.max.z-bb.min.z));model.position.y=-bb.min.y;g.add(model);scene.add(g)
     if(id==='croc'){
       const clips=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,T.AnimationClip.parse(v)]))
       window.rig=crocMotion(T,g,clips)
     }else{
       if(id==='marsh')fitMarsh(T,g,g.scale.y)
       const mix=new T.AnimationMixer(model)
       mix.clipAction(id==='wolf'?T.AnimationClip.parse(data.wolf_idle):calibratedClip(T,'idle',data.idle)).play()
       mix.update(.4)
     }
     g.traverse(o=>{
       if(!o.isSkinnedMesh)return
       o.castShadow=o.receiveShadow=true;o.frustumCulled=false
       const m=o.material
       for(const tex of [m.map,m.normalMap])if(tex)tex.anisotropy=8
       m.onBeforeCompile=sh=>{
         compile(T,m,sh,false,{},null)
         finish(sh,m,{},2,'c',{},null,sun,'figure')
       }
     })
   }
   const {croc,wolf,marsh}=animals
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
   window.draw=({t,dt=1/60,z=0,yaw=0,water=0,action='',night=false,group=false,d=3.7,w=960,az=1.18,el=.31,label='',target=.12,render=true})=>{
     wolf.visible=marsh.visible=group
     croc.position.set(0,0,z);croc.rotation.y=yaw
     rig.update(dt,()=>0,water,action,t)
     if(!render)return
     const y=Math.max(0,water-.34),f=z+target
     pool.visible=water>.001;pool.position.y=water
     if(group){
       wolf.position.set(-.38,0,3.45);marsh.position.set(-.38,0,-3.6)
       wolf.rotation.y=marsh.rotation.y=.22
     }
     sun.position.set(4,7,f+4);sun.target.position.z=f
     sky.color.setHex(night?0x8095ca:0xbfdcff);sky.groundColor.setHex(night?0x413d4c:0x997961)
     sky.intensity=night?.32:.588
     sun.color.setHex(night?0x7da8ff:0xffefdb);sun.intensity=night?.44:1.08*1.17
     scene.background=new T.Color(night?0x0d1728:0x91b6c2)
     if(canvas.width!==w){canvas.width=w;canvas.height=w*9/16;renderer.setSize(w,canvas.height)}
     const aim=y+(group?.46:.31)
     cam.position.set(d*Math.sin(az)*Math.cos(el),aim+d*Math.sin(el),f+d*Math.cos(az)*Math.cos(el))
     cam.lookAt(0,aim,f)
     renderer.render(scene,cam)
     ctx.drawImage(renderer.domElement,0,0)
     ctx.fillStyle='#0e1b20db';ctx.fillRect(0,0,w,44)
     ctx.fillStyle='#eff7ed';ctx.font='bold 20px "Noto Sans CJK TC"';ctx.fillText(label,20,29)
     return canvas.toDataURL('image/jpeg',.94).split(',')[1]
   }
 })
 const frame=async data=>{const s=await p.evaluate(o=>draw(o),data);if(errors.length)throw Error(errors.join('\n').slice(0,1400));if(s)return Buffer.from(s,'base64')}
 const save=async(name,data)=>fs.writeFileSync(path.join(dir,name+'.jpg'),await frame(data))
 if(!process.argv[3]){
   for(const night of [false,true])for(const [i,d] of [24,15,10.8].entries()){
     await save('group'+(+night*3+i),{night,t:0,group:true,d,w:1440,az:1.37,el:.24,label:(night?'夜間':'日間')+'    '+d+' m     灰狼  ／  普通鱷魚  ／  沼背獸'})
   }
   for(const [i,t] of [0,.49,.65,1.39].entries())await save('detail'+i,{t,action:'croc_snap',w:1280,az:1.15,el:.19,d:1.64,target:1.1,label:'岸上咬     '+t.toFixed(2)+' s'})
   await save('full',{t:0,w:1280,d:3.6,az:1.36,label:'普通鱷魚    3.4 m'})
 }
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
