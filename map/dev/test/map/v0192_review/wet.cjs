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
for(let [id,x,y,h,ty,th] of [['day',594,830,17,896,33],['night',594,830,17,896,33],['foot',580,853,10,888,10],['side',528,878,15,892,29]]){
let night=id=='night';u.riverNight.value=+night;scene.background.setHex(night?0x10162c:0x85acc3);hem.intensity=night?.18:1.6;sun.intensity=night?.2:2;camera.position.set(x-600,h,550-y);camera.lookAt(-39,th,550-ty);camera.updateMatrixWorld();f.update(camera)
r.setRenderTarget(rt);mir.plane(scene,camera);console.log('restored',r.getRenderTarget()===rt)
r.setRenderTarget(null);r.render(scene,camera);console.log(id,r.info.render.calls,r.info.render.triangles,r.getContext().getError());out[id]=r.domElement.toDataURL().split(',')[1]
}
for(let o of f.group.children){o.material.addEventListener('dispose',()=>ct++)}
mir.release();f.dispose();console.log('disposed materials',ct,'of',f.group.children.length);return out},Array.from(new Float32Array(fs.readFileSync('G.bin').buffer)))
for(let k in result)fs.writeFileSync(k+'.png',Buffer.from(result[k],'base64'))
}finally{await b.close()}})()
