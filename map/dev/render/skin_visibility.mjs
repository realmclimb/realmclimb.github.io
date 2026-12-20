// r128 的靜態幾何包圍球不包含當前骨架動作。每個有影響的骨頭各存一個
// 幾何局部盒。頂點的蒙皮結果是各骨變換的凸組合，必落在世界聯集盒內。
function supports(g){
  const {position:p,skinIndex:b,skinWeight:w}=g.attributes
  if(!p||!b||!w||p.normalized||b.normalized||w.itemSize!==4||b.itemSize!==4||
     g.morphAttributes.position?.length||p.count!==b.count||b.count!==w.count)return null
  const unit=!w.normalized?1:w.array instanceof Uint8Array?255:w.array instanceof Uint16Array?65535:0
  if(!unit)return null
  const parts=[]
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
    let sum=0
    for(let k=0;k<4;k++){
      const f=k===0?w.getX(i):k===1?w.getY(i):k===2?w.getZ(i):w.getW(i)
      if(!f)continue
      if(f<0)return null
      sum+=f
      const j=k===0?b.getX(i):k===1?b.getY(i):k===2?b.getZ(i):b.getW(i)
      if(!Number.isInteger(j)||j<0||j>1023)return null
      let a=parts[j]
      if(!a)a=parts[j]={j,x,y,z,X:x,Y:y,Z:z}
      else{
        a.x=Math.min(a.x,x);a.y=Math.min(a.y,y);a.z=Math.min(a.z,z)
        a.X=Math.max(a.X,x);a.Y=Math.max(a.Y,y);a.Z=Math.max(a.Z,z)
      }
    }
    if(Math.abs(sum/unit-1)>.0001)return null
  }
  return parts.filter(Boolean)
}

export function skinVisibility(T,walls){
  const tables=new WeakMap(),poses=new WeakMap()
  const tmp=new T.Matrix4(),base=new T.Matrix4(),vp=new T.Matrix4()
  const view=new T.Frustum(),light=new T.Frustum()
  let serial=0,shadowReady=false
  function begin(c,world){
    serial++
    shadowReady=false
    view.setFromProjectionMatrix(vp.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse))
    walls.update(c,world)
  }
  function hidden(o,c,shadow){
    if(o.isInstancedMesh||o.material?.displacementMap||!o.skeleton?.boneMatrices||
       !o.material?.skinning||o.material.isShaderMaterial||Array.isArray(o.material))return false
    const g=o.geometry
    let parts=tables.get(g)
    if(parts===undefined){
      parts=supports(g)
      tables.set(g,parts)
    }
    if(!parts?.length)return false
    let state=poses.get(o)
    if(!state){
      state={box:new T.Box3(),serial:-1}
      poses.set(o,state)
    }
    const box=state.box
    if(state.serial!==serial){
      box.makeEmpty()
      const lo=box.min,hi=box.max,sk=o.skeleton
      if(parts[parts.length-1].j>=sk.bones.length)return false
      base.multiplyMatrices(o.matrixWorld,o.bindMatrixInverse)
      for(let i=0;i<parts.length;i++){
        const a=parts[i]
        tmp.fromArray(sk.boneMatrices,a.j*16).multiply(o.bindMatrix).premultiply(base)
        const m=tmp.elements
        // 以各列的正負號取盒子在該軸的兩個端點。
        for(let k=0;k<3;k++){
          const u=m[k],v=m[k+4],w=m[k+8],t=m[k+12]
          const l=t+u*(u<0?a.X:a.x)+v*(v<0?a.Y:a.y)+w*(w<0?a.Z:a.z)
          const h=t+u*(u<0?a.x:a.X)+v*(v<0?a.y:a.Y)+w*(w<0?a.z:a.Z)
          if(!k){lo.x=Math.min(lo.x,l);hi.x=Math.max(hi.x,h)}
          else if(k===1){lo.y=Math.min(lo.y,l);hi.y=Math.max(hi.y,h)}
          else{lo.z=Math.min(lo.z,l);hi.z=Math.max(hi.z,h)}
        }
      }
      // 留給權重、浮點捨入與姿勢微調。裁掉的只有本次繪製，不動角色或動畫。
      box.expandByScalar(.35+.00011*Math.max(lo.length(),hi.length()))
      state.serial=serial
    }
    if(!shadow)return !view.intersectsBox(box)||walls.covered(box)
    if(!shadowReady){
      light.setFromProjectionMatrix(vp.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse))
      shadowReady=true
    }
    return !light.intersectsBox(box)
  }
  return {begin,hidden}
}
