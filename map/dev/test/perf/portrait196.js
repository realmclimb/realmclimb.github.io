// 真實遊戲骨架與材質。固定單人鏡頭和燈光，不讓雲、草、潮汐或其他角色影響差異。
async()=>{
 const T=__mpHost.THREE,r=d.renderer,api=d.CCH.api
 const scene=new T.Scene(),cam=new T.OrthographicCamera(-.52,.52,.52,-.52,.01,10)
 scene.background=new T.Color(0x627786)
 scene.add(new T.HemisphereLight(0xffffff,0xdad6cc,1.05))
 const light=new T.DirectionalLight(0xfff5e8,.95)
 light.position.set(1,2,3)
 scene.add(light)
 r.shadowMap.enabled=false
 r.setSize(840,840,false)
 const images=[]
 for(const [sex,id] of [['m',1],['f',14],['f',201],['f',14]]){
   const hair=HAIRS[sex].findIndex(h=>h[0]===id)
   await d.CCH.setCode(btoa(JSON.stringify({sex,hair})))
   const c=api.C
   for(let i=0;i<600&&(!c.hairObj||c.hairId!==id||window.__hairReady!==id);i++)await new Promise(resolve=>setTimeout(resolve,50))
   if(!c.hairObj||c.hairId!==id||window.__hairReady!==id)throw Error('換髮失敗')
   const root=c.root,parent=root.parent
   scene.add(root)
   try{
     root.updateMatrixWorld(true)
     const head=c.head.getWorldPosition(new T.Vector3())
     head.y-=.08
     cam.position.copy(head).add(new T.Vector3(1,.04,3))
     cam.lookAt(head)
     r.render(scene,cam)
     images.push(r.domElement.toDataURL())
   }finally{scene.remove(root);parent?.add(root)}
   if(c.sampleScalp){c.scalp.P=c.scalp.N=null;c.scalpWC=null}
 }
 return images
}
