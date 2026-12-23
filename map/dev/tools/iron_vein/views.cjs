const fs=require('fs'),path=require('path'),out=process.env.LOGASSET||path.resolve(__dirname,'../../docs/weapon_refs/iron_vein')
;(async()=>{
let b=await require('playwright').chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']})
try{
let p=await b.newPage()
p.on('pageerror',console.error)
await p.route('http://model.local/**',r=>{let f=new URL(r.request().url()).pathname;return f=='/'?r.fulfill({contentType:'text/html',body:'<html></html>'}):r.fulfill({path:path.join(out,path.basename(f))})})
await p.goto('http://model.local/')
for(let f of ['build/three.min.js','examples/js/loaders/GLTFLoader.js'])await p.addScriptTag({path:require.resolve('three/'+f)})
let shots=await p.evaluate(async()=>{
const T=THREE,loader=new T.GLTFLoader(),r=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true}),s=new T.Scene()
const load=async name=>(await loader.loadAsync('/'+name+'.json')).scene
let [rock,ore,drop]=await Promise.all(['VN1','VN1o','VN1p'].map(load))
s.add(rock,ore,drop)
r.outputEncoding=T.sRGBEncoding;r.setSize(1300,820)
const sky=new T.HemisphereLight(0xfffaff,0xdac0ad,.65),sun=new T.DirectionalLight(0xffeed6,.97),rim=new T.DirectionalLight(0xc3daff,.65)
sun.position.set(-4,6,3);rim.position.set(4,4,-5);s.add(sky,sun,rim)
let floor=new T.Mesh(new T.PlaneGeometry(72,72),new T.MeshBasicMaterial({color:0xaaaaaa}))
floor.material.toneMapped=false;floor.material.color.setHex(0xa9a8a8);floor.rotation.x=-Math.PI/2;s.add(floor);s.background=new T.Color(0xd5d4d4)
let ret={}
for(let [key,x,y,z,w] of [['front',0,1.66,10,3.64],['back',0,2,-10,3.64],['left',-7,2.5,7,3.88],['close',0,1.03,1.5,1.95],['six',0,1.6,6,4.15],['right',10,1.75,0,3.2],['empty',0,1.66,10,3.64],['pickup',.4,.4,1,.46],['night',3,3,10,3.8]]){
  let item=key==='pickup'
  floor.visible=rock.visible=!item;ore.visible=key!=='empty'&&!item;drop.visible=item
  let v=w*820/1300,c=['six','close'].includes(key)?new T.PerspectiveCamera(key==='six'?24:74,1300/820,.01,40):new T.OrthographicCamera(-w/2,w/2,v/2,-v/2,.01,40)
  if(key==='night'){
    sky.color.setHex(0x899dc1);sky.intensity=.39;sun.color.setHex(0x98baf4);sun.intensity=.46;rim.intensity=.3
    floor.material.color.setHex(0x151e2d);s.background.setHex(0x485771)
  }
  c.position.set(x,y,z);c.lookAt(0,item?0:.73,0);r.render(s,c)
  ret[key]=r.domElement.toDataURL('image/jpeg',.95).split(',')[1]
}
return ret})
for(let [key,b64] of Object.entries(shots))fs.writeFileSync('/tmp/vn1/'+key+'.jpg',Buffer.from(b64,'base64'))
}finally{await b.close()}
})()
