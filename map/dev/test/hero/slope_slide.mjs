// 正式客戶端 QA。d 需提供 WALK、soleGround。60 Hz，量雙腳同一蒙皮頂點跨兩格的水平位移。
// contacts、peak 是 [暖走後格號、腳別（0 左 1 右）、毫米]，原始值直接比 5 mm。
export default (check=true)=>{
 const d=window.__dbg, P=d.P, m=d.heroRoot.getObjectByName('Mesh_0'), g=m.geometry.attributes,v=m.position.clone()
 const ids=[[],[]],stair=d.WALK.find(w=>w.x>508&&w.x<511&&w.y>289&&w.y<295&&w.tb>w.ta+3&&w.s===1)
 for(let i=0;i<g.position.count;i++){
   const b=m.skeleton.bones[g.skinIndex.getX(i)].name
   if(/Foot|Toe/.test(b))ids[+b.includes('Right')].push(i)
 }
 const go=n=>d.frame(n,1/60), key=t=>document.body.dispatchEvent(new KeyboardEvent(t,{code:'KeyW',key:'w',bubbles:true,cancelable:true}))
 function run(x,y,yaw,ramp){
   go(36);d.teleport(x,y);P.head=d.cam.yaw=yaw;go(40)
   key('keydown');go(21)
   const mins=[],a=[P.X,P.Y,P.y],old=ids.map(set=>new Float64Array(set.length*3)),hits=[]
   for(let i=0;i<60;i++){
     go(1);d.hero.updateMatrixWorld(true);m.skeleton.update()
     ids.forEach((set,f)=>{
       let best=Infinity,dist=0,low=Infinity
       set.forEach((id,j)=>{
         v.fromBufferAttribute(g.position,id);m.boneTransform(id,v).applyMatrix4(m.matrixWorld)
         const h=v.y-(ramp?ramp.ta+(550-v.z-ramp.y+ramp.hl)*(ramp.tb-ramp.ta)/(2*ramp.hl):d.soleGround(v.x,v.z))
         low=Math.min(low,h);const q=old[f],k=3*j,high=Math.max(h,q[k+1])
         if(high<best){best=high;dist=Math.hypot(v.x-q[k],v.z-q[k+2])}
         q[k]=v.x;q[k+1]=h;q[k+2]=v.z
       })
       if(!f)mins.push(Math.round(low*1000));else mins[i]=Math.min(mins[i],Math.round(low*1000))
       if(i&&best<=.008)hits.push([i,f,dist*1000])
     })
   }
   key('keyup')
   const result={distance:P.Y-a[1],rise:P.y-a[2],frames:hits.length,peak:hits.reduce((a,b)=>!a||b[2]>a[2]?b:a,null),maxMM:hits.length?Math.max(...hits.map(q=>q[2])):null,
     contacts:hits,gapMM:[Math.min(...mins),Math.max(...mins)],over:hits.filter(q=>q[2]>5)}
   if(check&&(Math.abs(result.distance)<2.5||!hits.length||result.over.length))throw Error(JSON.stringify(result))
   return result
 }
 d.manual(true)
 try{return [run(470,243,0),run(470,248,Math.PI),run(stair.x,stair.y-stair.hl+.35,0,stair),run(509.708,294.566,Math.PI,stair)]}
 finally{key('keyup');d.manual(false)}
}
