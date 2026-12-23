const fs=require('fs'),path=require('path');(async()=>{
let b=await require('playwright').chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader']});try{
let p=await b.newPage(); p.on('console',x=>console.log(x.text().slice(0,500)))
await p.route('http://test.local/**', r=>{let f=new URL(r.request().url()).pathname;return f=='/'?r.fulfill({contentType:'text/html',body:'<html></html>'}):r.fulfill({path:path.resolve('map'+f)})});await p.goto('http://test.local/');await p.addScriptTag({url:'/vendor/three-0.128.0/three.min.js'});
let result=await p.evaluate(async grid=>{
let T=THREE,r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true}),scene=new T.Scene(),camera=new T.PerspectiveCamera(55,1.5,.2,9000),wf=await import('/dev/render/waterfall.mjs'),rm=await import('/dev/render/river_mirror.mjs'),out={}
r.setSize(780,520);let g=new T.BufferGeometry(),pos=[],ix=[],W=81
function ground(x,y){x/=2.5;y/=2.5;let i=Math.floor(x)+481*Math.floor(y);x%=1;y%=1;return (grid[i]*(1-x)+grid[i+1]*x)*(1-y)+(grid[i+481]*(1-x)+grid[i+482]*x)*y}
for(let i=0;i<W;i++)for(let j=0;j<W;j++){let x=470+j*2.5,y=780+i*2.5,k=i*W+j;pos.push(x-600,ground(x,y),550-y);if(i*j)ix.push(k-W-1,k-W,k-1,k-W,k,k-1)}
g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(ix);g.computeVertexNormals()
let rock=new T.Mesh(g,new T.MeshLambertMaterial({color:0x786756,side:T.DoubleSide})),sun=new T.DirectionalLight(0xffffef,2),hem=new T.AmbientLight(0xd8e4ff,1.6);sun.position.set(2,3,2);scene.add(rock,sun,hem);scene.background=new T.Color(0x85acc3)
let level=4.2,ht=new T.DataTexture(new Float32Array(grid),481,441,T.RedFormat,T.FloatType);ht.needsUpdate=true
let u={uT:{value:3.2},tW:{value:null},tH:{value:ht},uWc:{value:0},uOK:{value:1},uHT:{value:new T.Vector4(2.5,481,441,0)},uSun:{value:new T.Vector3(-.45,.75,.35).normalize()},riverNight:{value:0}}
let f=await wf.createWaterfall(T,scene,{ground,pool:()=>level,uniforms:u}),m={uniforms:u,userData:{level:()=>level}},mir=rm.riverMirror(T,r,m,[]);console.log('base/hits/puffs',f.base,f.hits.length,f.puffs,JSON.stringify(wf.at(f.base+7,0)))
let rt=new T.WebGLRenderTarget(16,16),ct=0;let orig=r.render.bind(r);r.render=(s,c)=>{orig(s,c);if(c!==camera)console.log('mirror',r.info.render.calls,r.info.render.triangles)}
let doc=await(await fetch('/wet.json')).json(),L=new T.TextureLoader()
u.tW.value=await L.loadAsync('/tex/water.jpg');u.tF={value:await L.loadAsync('/tex/foam.jpg')};for(let v of [u.tW,u.tF])v.value.wrapS=v.value.wrapT=T.RepeatWrapping
u.uFall={value:1};u.uQ={value:3};u.riverPiers={value:Array.from({length:6},()=>new T.Vector4())};u.riverLights={value:Array.from({length:4},()=>new T.Vector4())}
let mm=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:u,vertexShader:doc.vs,fragmentShader:rm.mirrorShader(doc.fs)}),wat=[]
for(let d of doc.waters){let geo=new T.BufferGeometry();for(let [k,v] of Object.entries(d.a))geo.setAttribute(k,new T.Float32BufferAttribute(v,v.length*3/d.a.position.length));geo.setIndex(d.i);let o=new T.Mesh(geo,mm);o.renderOrder=2;scene.add(o);wat.push({m:o})}
let mirror=rm.riverMirror(T,r,m,wat)
let target=new T.WebGLMultisampleRenderTarget(780,520,{depthTexture:new T.DepthTexture(780,520,T.UnsignedIntType)});target.samples=2
for(let [id,x,y,h,ty,th] of [['day',594,830,17,896,33],['night',594,830,17,896,33],['foot',580,853,10,888,10],['side',545,866,29,890,22],['low',580,853,10,888,10],['high',580,853,10,888,10],['without',580,853,10,888,10]]){
let tide=id=='low'?-1:id=='high'?.8:0;level=Math.max(4.2,4+.4*tide)
for(let j=0;j<wat.length;j++){let d=doc.waters[j],o=wat[j].m;if(d.base){let a=o.geometry.attributes.position;for(let i=0;i<d.base.length;i++)a.setY(i,d.base[i]+tide*d.fac[i]);a.needsUpdate=true}else o.position.y=d.y0+tide*d.f}
let night=id=='night';u.riverNight.value=+night;scene.background.setHex(night?0x10162c:0x85acc3);hem.intensity=night?.09:.38;sun.intensity=night?.1:.58;camera.position.set(x-600,h,550-y);camera.lookAt(-39,th,550-ty);camera.updateMatrixWorld();f.update(camera)
let lev=await(await fetch("/levels.json")).json();m.userData.level=()=>lev[id];if(id!="without")mirror.plane(scene,camera);else mirror.release();mirror.begin(target,camera,1)
r.setRenderTarget(target);r.render(scene,camera);r.setRenderTarget(null);let stage=new T.Scene();stage.add(new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({map:target.texture})));orig(stage,new T.OrthographicCamera(-1,1,1,-1,0,2));console.log(id,r.info.render.calls,r.info.render.triangles,r.getContext().getError());out[id]=r.domElement.toDataURL().split(',')[1]
}
for(let o of f.group.children){o.material.addEventListener('dispose',()=>ct++)}
mir.release();f.dispose();console.log('disposed materials',ct,'of',f.group.children.length);return out},Array.from(new Float32Array(fs.readFileSync('G.bin').buffer)))
for(let k in result)fs.writeFileSync('full'+k+'.png',Buffer.from(result[k],'base64'))
}finally{await b.close()}})()
