// 沿 T182 的站位走動。只隔離死亡中斷，移動、戰鬥追擊、碰撞、資源串流仍由正式 frame 推進。
async()=>{
 const {P,CB,cam,walkTop,waterAt,blocked,renderer:r}=d
 const pad=(await import('./dev/game/input.mjs')).input
 const dist=(x,y)=>Math.hypot(x-P.X,y-P.Y)
 /* 尋路 */
 window.leg196=async([x,y])=>{
   const draw=r.render
   let path=[],prev=[],tries=0,m=0,i=0
   avoid=[]
   pad.press('KeyW')
   pad.press('ShiftLeft')
   r.render=()=>{}
   try{
     for(;i<3000&&dist(x,y)>3;i++){
       if(!path.length){
         path=plan(['go',x,y,2])
         if(!path.length||++tries>12)break
       }
       while(path.length>1&&dist(...path[0])<.6)path.shift()
       const [a,b]=path[0]
       cam.yaw=Math.atan2(a-P.X,b-P.Y)
       const px=P.X,py=P.Y
       CB.hp=10000
       d.frame(1,1/30)
       m+=dist(px,py)
       prev.push([px,py])
       if(prev.length>36&&dist(...prev.shift())<.45){avoid.push([a,b]);path=[];prev=[]}
       if(i%25===0)await new Promise(resolve=>setTimeout(resolve,0))
     }
   }finally{pad.release('KeyW');pad.release('ShiftLeft');r.render=draw}
   return {x,y,frames:i,meters:m,remaining:dist(x,y),dead:CB.dead}
 }
}
