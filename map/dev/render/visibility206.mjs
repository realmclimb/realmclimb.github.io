// 城牆與角塔的實心內盒。半徑使用三種 LOD 的原始量化座標交集，
// 不依賴碰撞盒、城門座標或整段牆連續的假設。只讀本幀實際提交的實例。
export function ramparts(T) {
  const bands = new Float64Array(256*5)
  const box = new T.Box3()
  let count=0, axis, side, sign, x,y,z
  function gather(model, tower, camera) {
    if(!model)return
    const rx=tower?12000:22100, rz=tower?12000:8600, top=tower?5300:16000
    for(let i=0;i<model.ims.length;i++){
      const im=model.ims[i], pos=im.geometry.attributes.position
      if(!im.visible||!im.parent||!im.layers.test(camera.layers)||!im.material.visible||
         im.material.transparent||!im.material.depthWrite||im.material.wireframe||
         !(pos.array instanceof Int16Array)||pos.normalized)continue
      const a=im.instanceMatrix.array
      for(let j=0;j<im.count*16&&count<bands.length;j+=16){
        // 無傾斜的正交牆段。僅用正面朝向目前檢測軸的盒。
        const turn=tower&&Math.abs(a[j+axis])>.00001?8:0
        if(Math.abs(a[j+8-turn+axis])<.00001||Math.abs(a[j+turn+axis])>1e-9||a[j+5]<=0)continue
        const d=sign*(a[j+12+axis]-x), h=Math.abs(a[j+8-turn+axis])*rz
        if(d-h<5||d+h>110)continue
        const w=a[j+12+side]-z, r=Math.abs(a[j+turn+side])*rx
        if(Math.abs(w)>95)continue
        const bottom=a[j+13]-28000*a[j+5]-y, high=a[j+13]+top*a[j+5]-y
        // 水平斜率取完整投影，垂直斜率取近、遠兩面交集。
        bands[count++]=(w-r)/(w<r?d-h:d+h)
        bands[count++]=(w+r)/(w> -r?d-h:d+h)
        bands[count++]=bottom/(bottom<0?d+h:d-h)
        bands[count++]=high/(high>0?d+h:d-h)
        bands[count++]=d+h
      }
    }
  }
  return {
    update(camera,world) {
      count=0
      if(!world||!camera.isPerspectiveCamera||camera.near>1||camera.aspect>3||camera.fov>80)return
      const e=camera.matrixWorld.elements
      axis=Math.abs(e[8])>Math.abs(e[10])?0:2
      side=2-axis
      sign=e[8+axis]<0?1:-1
      x=e[12+axis];y=e[13];z=e[12+side]
      gather(world.WALLM,false,camera)
      gather(world.TOWERM,true,camera)
    },
    hidden(g,matrix){
      if(!count||g.attributes.position.normalized)return false
      if(!g.boundingBox)g.computeBoundingBox()
      box.copy(g.boundingBox).applyMatrix4(matrix).expandByScalar(.07)
      return this.covered(box)
    },
    covered(box){
      if(!count)return false
      const a=box.min,b=box.max
      const lo=axis?a.z:a.x,hi=axis?b.z:b.x
      const d=sign>0?lo-x:x-hi, far=sign>0?hi-x:x-lo
      if(d<5)return false
      const l=(side?a.z:a.x)-z,r=(side?b.z:b.x)-z
      let left=l/(l<0?d:far)
      const right=r/(r>0?d:far),bottom=(a.y-y)/(a.y<y?d:far),top=(b.y-y)/(b.y>y?d:far)
      // 從左界向右合併，必須每條視線都穿過實心部分。任何縫隙都照畫。
      for(;;){
        let end=left
        for(let i=0;i<count;i+=5){
          if(bands[i]<=left&&bands[i+1]>end&&bands[i+2]<bottom&&bands[i+3]>top&&bands[i+4]<d)end=bands[i+1]
        }
        if(end>=right)return true
        if(end===left)return false
        left=end
      }
    },
  }
}

// 草按地圖列生成。每 16 叢取一個保守盒，前後各留 2 m 給高度、彎曲與風。
// 只在上游換表時備份，視錐跨過區塊才改寫，維持原順序及雙緩衝的所有權。
export function grassView(T){
  const fr=new T.Frustum(), vp=new T.Matrix4(), last=new T.Matrix4(), box=new T.Box3()
  let mesh,source,color,bounds,bits,version=-1,length=0,buffer
  function write(n){
    mesh.count=n
    const a=mesh.instanceMatrix,c=mesh.instanceColor
    if(n){
      a.updateRange.count=n*16;c.updateRange.count=n*3
      a.needsUpdate=c.needsUpdate=true
    }
    version=a.version
  }
  function reset(){
    if(mesh&&mesh.instanceMatrix.array===buffer&&mesh.instanceMatrix.version===version){
      buffer.set(source)
      mesh.instanceColor.array.set(color)
      write(length)
    }
    mesh=source=color=bounds=bits=buffer=null
    version=-1
  }
  function track(o){
    if(mesh===o)return
    reset()
    mesh=o
  }
  function update(camera,enabled){
    if(!mesh)return
    if(!enabled||!mesh.parent||mesh.castShadow){reset();return}
    const a=mesh.instanceMatrix,c=mesh.instanceColor
    const fresh=a.version!==version||a.array!==buffer
    if(fresh){
      length=mesh.count
      buffer=a.array
      if(!source||source.length!==buffer.length){
        source=new Float32Array(buffer.length)
        color=new Float32Array(c.array.length)
        bits=new Uint8Array(Math.ceil(a.count/16))
        bounds=new Float32Array(bits.length*6)
      }
      source.set(buffer.subarray(0,length*16))
      color.set(c.array.subarray(0,length*3))
      for(let i=0,k=0;i<length;i+=16,k+=6){
        box.makeEmpty()
        for(let j=i*16+12;j<Math.min(length,i+16)*16;j+=16){
          box.min.x=Math.min(box.min.x,source[j]);box.max.x=Math.max(box.max.x,source[j])
          box.min.y=Math.min(box.min.y,source[j+1]);box.max.y=Math.max(box.max.y,source[j+1])
          box.min.z=Math.min(box.min.z,source[j+2]);box.max.z=Math.max(box.max.z,source[j+2])
        }
        box.expandByScalar(2)
        box.min.toArray(bounds,k);box.max.toArray(bounds,k+3)
      }
    }
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    if(!fresh&&vp.equals(last))return
    last.copy(vp)
    fr.setFromProjectionMatrix(vp)
    let dirty=fresh
    for(let i=0,b=0;i<length;i+=16,b++){
      box.min.fromArray(bounds,b*6);box.max.fromArray(bounds,b*6+3)
      const v=fr.intersectsBox(box)?1:0
      if(bits[b]!==v){dirty=true;bits[b]=v}
    }
    if(!dirty)return
    let n=0
    for(let i=0,b=0;i<length;i+=16,b++){
      if(!bits[b])continue
      const size=Math.min(length-i,16)
      for(let j=0;j<size*16;j++)buffer[n*16+j]=source[i*16+j]
      for(let j=0;j<size*3;j++)c.array[n*3+j]=color[i*3+j]
      n+=size
    }
    write(n)
  }
  return {track,update,reset}
}

// 密集近灌木仍整批投影，只有主畫面少送尾段。始終按生成順序做穩定分割。
// 保留會因相機靠近而收起的整株，另外留出推葉 22 cm、風與陣風的餘量。
export function shrubView(T,rigid=false){
  const vp=new T.Matrix4(), last=new T.Matrix4(), fr=new T.Frustum()
  const m=new T.Matrix4(), box=new T.Box3(), root=new T.Vector3()
  let source,matrices,colors,cuts,flags,version,n,visible
  function reorder(o){
    const a=o.instanceMatrix,c=o.instanceColor,k=o.geometry.attributes.detailCut
    let p=0,q=visible
    for(let i=0;i<n;i++){
      const j=flags[i]?p++:q++
      for(let u=0;u<16;u++)a.array[j*16+u]=matrices[i*16+u]
      if(rigid)continue
      for(let u=0;u<3;u++)c.array[j*3+u]=colors[i*3+u]
      k.array[j]=cuts[i]
    }
    a.updateRange.count=n*16
    a.needsUpdate=true
    if(!rigid){
      c.updateRange.count=n*3;k.updateRange.count=n
      c.needsUpdate=k.needsUpdate=true
    }
    version=a.version
  }
  function reset(){
    if(source&&source.instanceMatrix.version===version&&source.count===n&&visible<n){
      visible=n
      flags.fill(1)
      reorder(source)
    }
    source=null
  }
  function update(o,camera,minCount=18){
    if(!o?.visible||o.count<minCount||(!rigid&&!o.geometry.attributes.detailCut)||o.geometry.attributes.position.normalized){
      reset()
      return
    }
    const a=o.instanceMatrix, g=o.geometry
    const fresh=source!==o||n!==o.count||version!==a.version
    if(fresh){
      if(!flags||flags.length<a.count){
        matrices=new Float32Array(a.array.length)
        if(!rigid){
          colors=new Float32Array(o.instanceColor.array.length)
          cuts=new Float32Array(a.count)
        }
        flags=new Uint8Array(a.count)
      }
      source=o;n=o.count
      matrices.set(a.array)
      if(!rigid){
        colors.set(o.instanceColor.array)
        cuts.set(g.attributes.detailCut.array)
      }
      if(!g.boundingBox)g.computeBoundingBox()
    }
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    if(!fresh&&vp.equals(last))return
    last.copy(vp)
    fr.setFromProjectionMatrix(vp)
    let dirty=fresh
    visible=0
    for(let i=0;i<n;i++){
      m.fromArray(matrices,i*16).premultiply(o.matrixWorld)
      box.copy(g.boundingBox).applyMatrix4(m).expandByScalar(rigid ? .08 : .65)
      const v=(!rigid&&root.setFromMatrixPosition(m).distanceToSquared(camera.position)<16)||fr.intersectsBox(box)?1:0
      if(flags[i]!==v)dirty=true
      flags[i]=v
      visible+=v
    }
    if(dirty)reorder(o)
  }
  return {update,reset,limit(o){return o===source?visible:o.count}}
}

// wallLOD 的大包圍球同時保留轉頭餘量與畫外投影。提交主畫面前再按本幀裁面收緊。
// 只收沒有額外實例屬性的剛性近模，保留整批給陰影使用。
export function quayView(T){
  const batches=new Map()
  let camera,scene
  function restore(b,o){
    b.view.reset()
    if(b.early&&o.renderOrder===-1)o.renderOrder=0
  }
  function reset(){
    if(!batches.size)return
    batches.forEach(restore)
    batches.clear()
  }
  function updateBatch(b,o){
    if(o.parent!==scene){
      restore(b,o)
      batches.delete(o)
      return
    }
    // 僅牆和塔提早寫入深度。木板和碼頭其他部件有等深交點，維持原次序。
    if(b.early)o.renderOrder=-1
    b.view.update(o,camera,1)
  }
  return {
    reset,
    track(o){
      if(!o.userData.loc||batches.has(o)||o.instanceColor||o.renderOrder!==0)return
      const m=o.material,name=m.map?.name
      if(!/^(DK1n|TW1n|WL1n)_/.test(name)||m.transparent||!m.depthWrite||!m.depthTest)return
      for(const k in o.geometry.attributes)if(o.geometry.attributes[k].isInstancedBufferAttribute)return
      batches.set(o,{view:shrubView(T,true),early:name[0]!=='D'})
    },
    update(c,s){
      camera=c
      scene=s
      batches.forEach(updateBatch)
    },
    limit(o){return batches.get(o)?.view.limit(o)??o.count}
  }
}
