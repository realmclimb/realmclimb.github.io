()=>{
// 逐頂點用第一次碰地的位置作基準。重新離地才重設，不能每格把上一格當成零。
window.slip=(sp,mv,dd,i)=>{
 stage(sp,mv,dd,i*Math.PI/4)
 const skin=m.g.getObjectByProperty('isSkinnedMesh',true),{bones,boneInverses}=skin.skeleton,{skinIndex:id,skinWeight:w,position:p}=skin.geometry.attributes
 const owner=new Map(),legs=['frontHorselinkL','frontHorselinkR','rearHorselinkL','rearHorselinkR'].map(name=>{
 const l={pts:[],max:0,n:0,d:0}
 bones.find(b=>b.name===name).traverse(b=>owner.set(bones.indexOf(b),l));return l})
 for(let j=0;j<p.count;j++){
 let k=4*j;for(let n=k+1;n<4*j+4;n++)if(w.array[n]>w.array[k])k=n
 const l=owner.get(id.array[k]);if(!l)continue
 const q=new T.Vector3().fromBufferAttribute(p,j).applyMatrix4(skin.bindMatrix),parts=[]
 for(let n=4*j;n<4*j+4;n++)if(w.array[n])parts.push([q.clone().applyMatrix4(boneInverses[id.array[n]]),bones[id.array[n]].matrixWorld,w.array[n]])
 l.pts.push({parts,last:null})
 }
 let hit=0,worst=0,frame=0,count=0,air=0
 const v=new T.Vector3(),a=new T.Vector3()
 window.take=()=>{
  m.g.updateMatrixWorld(true)
  if(!s.userData.wardViews?.size)return
  count++
  let contact=false
  for(const l of legs){
   let down=false
   for(const pt of l.pts){
    a.set(0,0,0);let tot=0
    for(const [q,b,r] of pt.parts){a.addScaledVector(v.copy(q).applyMatrix4(b),r);tot+=r}
    a.divideScalar(tot)
    const h=a.y-qa.soleGround(a.x,a.z)
    if(h>.02){pt.last=null;continue}
    down=contact=true
    if(!pt.last)pt.last=a.clone()
    else{
     const len=1000*Math.hypot(pt.last.x-a.x,pt.last.z-a.z)
     l.max=Math.max(l.max,len)
     if(len>worst){worst=len;frame=f+1}
    }
   }
   if(down){if(!l.d)l.n++;l.d++}else l.d=0
  }
  if(!contact)air++
 }
 for(let j=1;j<=115;j++){if(tick()[9])hit=1}
 window.take=null
 return [hit,count,...legs.map(l=>l.max.toFixed(3)),frame,...legs.map(l=>l.n),air]
}
}
