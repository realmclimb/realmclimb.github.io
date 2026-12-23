const fs=require('fs'),path=require('path'),out=process.env.LOGASSET||path.resolve(__dirname,'../../docs/weapon_refs/fallen_log')
;(async()=>{
let b=await require('playwright').chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']})
try{
let p=await b.newPage()
p.on('pageerror',console.error)
await p.route('http://model.local/**',r=>{let f=new URL(r.request().url()).pathname;return f=='/'?r.fulfill({contentType:'text/html',body:'<html></html>'}):r.fulfill({path:path.join(out,path.basename(f))})})
await p.goto('http://model.local/')
for(let f of ['build/three.min.js','examples/js/loaders/GLTFLoader.js'])await p.addScriptTag({path:require.resolve('three/'+f)})
for(let model of process.argv.slice(2).length?process.argv.slice(2):['LOG1']){
let shots=await p.evaluate(async model=>{
let T=THREE,r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true}),s=new T.Scene(),g=await new T.GLTFLoader().loadAsync('/'+model.split('_')[0]+'.json')
s.add(g.scene);s.background=new T.Color(0xd9d8d4)
r.outputEncoding=T.sRGBEncoding
s.add(new T.HemisphereLight(0xfffcf5,0xe4c7b0,.81))
for(let [x,y,z,a] of [[3,9,5,1.27],[-6,4,-6,.75],[0,-6,-1,.42]]){
 let l=new T.DirectionalLight(0xfff5e8,a);l.position.set(x,y,z);s.add(l)
}
let o={}
const geometry=[
 ['shoulder',[-19,1.6,32],[-19,-1.72,0],13.5,890],
 ['lip',[3,9,15],[.5,-.20,0],10,820],
 ['end',[34,.4,5.3],[22.3,-1.52,0],6.5,1250]
]
for(let [id,eye,target,width,h] of model.endsWith('_detail')?geometry:[
 ['front',[-1,9,55],[-1,-1.65,0],55,540],
 ['back',[-1,10,-55],[-1,-1.65,0],55,540],
 ['roots',[-40,6,12],[-23,-1.9,0],15,1120],
 ['break',[36,4,7],[21.6,-1.5,0],8.8,1120],
 ['path',[21.5,1.52,0],[11,-.57,0],0,1120],
 ['below',[-9,-10,3.7],[-14,-2,0],0,1120]
]){
 let w=['roots','break'].includes(id)?1410:2000,y=width*h/w/2
 let c=width?new T.OrthographicCamera(-width/2,width/2,y,-y,.05,120):new T.PerspectiveCamera(62,w/h,.05,120)
 c.position.set(...eye);c.lookAt(...target)
 r.setSize(w,h);r.render(s,c)
 o[id]=r.domElement.toDataURL('image/jpeg',.95).split(',')[1]
}
return o
},model)
for(let [id,b64] of Object.entries(shots))fs.writeFileSync(path.join(model.startsWith("LOG1_")||model=="LOG1"?out:(process.env.LOGCACHE||"/tmp/log-crown"),model+'-'+id+'.jpg'),Buffer.from(b64,'base64'))
}
}finally{await b.close()}
})()
