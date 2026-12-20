// 只由測試頁載入。以弱引用記錄 WebGL2 已配置且尚未刪除的儲存空間。
(()=>{
 const P=WebGL2RenderingContext.prototype, states=new WeakMap()
 function state(gl){
   if(!states.has(gl))states.set(gl,{items:new Map(),ids:new WeakMap(),slots:{},unit:33984})
   return states.get(gl)
 }
 function hook(name,fn){
   const real=P[name]
   P[name]=function(...args){
     const result=real.apply(this,args)
     fn(state(this),...args)
     return result
   }
 }
 function put(s,obj,type,key,bytes){
   if(!obj)return
   let id=s.ids.get(obj)
   if(!id){id=new WeakRef(obj);s.ids.set(obj,id)}
   if(!s.items.has(id))s.items.set(id,{type,sizes:{}})
   s.items.get(id).sizes[key]=bytes
 }
 for(const kind of ['Texture','Renderbuffer','Buffer']){
   hook('delete'+kind,(s,o)=>s.items.delete(s.ids.get(o)))
 }
 hook('bindBuffer',(s,t,o)=>s.slots[t]=o&&new WeakRef(o))
 hook('bufferData',(s,t,b,u,start=0,n=0)=>put(s,s.slots[t]?.deref(),'buffer',0,
   typeof b==='number'?b:n?n*b.BYTES_PER_ELEMENT:b.byteLength-start*(b.BYTES_PER_ELEMENT||1)))
 hook('bindRenderbuffer',(s,t,o)=>s.rb=o&&new WeakRef(o))
 const bpp=f=>({6406:1,6409:1,6410:2,6403:1,33189:2,33190:4,35056:4,33321:1,33323:2,34842:8,34836:16,6407:3}[f]||4)
 hook('renderbufferStorage',(s,t,f,w,h)=>put(s,s.rb?.deref(),'render',0,w*h*bpp(f)))
 hook('renderbufferStorageMultisample',(s,t,n,f,w,h)=>put(s,s.rb?.deref(),'render',0,w*h*bpp(f)*Math.max(n,1)))
 hook('activeTexture',(s,u)=>s.unit=u)
 hook('bindTexture',(s,t,o)=>s.slots[s.unit+':'+t]=o&&new WeakRef(o))
 const texture=(s,t)=>s.slots[s.unit+':'+(t>=34069&&t<=34074?34067:t)]?.deref()
 hook('texImage2D',(s,t,l,f,...a)=>{
   const [w,h]=a.length===3?[a[2].width,a[2].height]:a
   put(s,texture(s,t),'texture',t+':'+l,w*h*bpp(f))
 })
 hook('texImage3D',(s,t,l,f,w,h,d)=>put(s,texture(s,t),'volume',t+':'+l,w*h*d*bpp(f)))
 hook('compressedTexImage2D',(s,t,l,f,w,h,b,data)=>put(s,texture(s,t),'compressed',t+':'+l,data.byteLength))
 hook('generateMipmap',(s,t)=>{
   const o=texture(s,t),a=s.items.get(s.ids.get(o))
   if(a)put(s,o,'texture','mips',Math.round(Object.entries(a.sizes).reduce((n,[k,v])=>k.endsWith(':0')?n+v:n,0)/3))
 })
 window.tex196=(gl,o)=>Object.values(state(gl).items.get(state(gl).ids.get(o))?.sizes||{}).reduce((a,b)=>a+b,0)
 window.gpu196=gl=>{
   const s=state(gl),sum={},counts={}
   for(const [ref,{type,sizes}] of s.items){
     if(!ref.deref()){s.items.delete(ref);continue}
     sum[type]=(sum[type]||0)+Object.values(sizes).reduce((a,b)=>a+b,0)
     counts[type]=(counts[type]||0)+1
   }
   return {sum,counts}
 }
})()
