import { wardFeet } from './ward_feet.mjs'
// 盾與獸都已擺好當格姿勢才量。每片盾按橫向 4 cm 分欄取外緣，避免把兩翼當成平牆。
export function wardContact(T,scene,panels,pivot,group){
  let feet
  const front=new Float32Array(81),v=new T.Vector3(),mat=new T.Matrix4(),bones=[]
  const tracked=new Set(),offsets=new Map(),local=new T.Matrix4()
  let top=0,rise=1,aerial=false,active=false,near=false,settle=0,remaining=Infinity,travel=0,rings=[]
  const points=new WeakMap(),parts=new WeakMap(),dir=new T.Vector3(),inverse=new T.Matrix4()
  // 每個骨架只找一次受力關節。根節點、髖、著地腳不參與格擋退讓。
  function anchors(sk){
    if(parts.has(sk))return parts.get(sk)
    const map=sk.bones.map(b=>{
      for(let o=b;o?.isBone;o=o.parent){
        if(/^(neck1|tail1)$/.test(o.name))return o
      }
      return null
    })
    parts.set(sk,map);return map
  }
  function profile(){
    front.fill(-Infinity)
    top=0
    pivot.updateMatrix()
    const slope=Math.tan(pivot.rotation.x)
    for(const p of panels){
      p.updateMatrix()
      mat.multiplyMatrices(pivot.matrix,p.matrix)
      const a=p.geometry.attributes.position
      for(let i=0;i<a.count;i++){
        v.fromBufferAttribute(a,i).applyMatrix4(mat)
        top=Math.max(top,v.y)
        const col=40+Math.round(v.x*25)
        for(let j=col-1;j<=col+1;j++)front[j]=Math.max(front[j],v.z-slope*v.y)
      }
    }
    // 長三角形跨過沒有頂點的欄位時，以兩側較外的深度保守補齊。
    let left=-1
    for(let i=0;i<front.length;i++)if(Number.isFinite(front[i])){
      if(left>=0)for(let j=left+1;j<i;j++)front[j]=Math.max(front[left],front[i])
      left=i
    }
  }
  // r128 的 boneTransform 直接讀整數權重。依 GPU 的 normalized 規則還原，再投影到盾的座標。
  function contact(m,sin,cos,saved){
    let needed=0,limit=.035,rigid=-Infinity
    const joints=new Set(),buffers=[]
    const g=m.g,slope=Math.tan(pivot.rotation.x)
    const o=group.position
    local.makeRotationY(-group.rotation.y)
    local.setPosition(-o.x*cos+o.z*sin,-o.y,-o.x*sin-o.z*cos)

    g.updateMatrixWorld(true)
    g.traverseVisible(mesh=>{
      if(!mesh.isSkinnedMesh)return
      const {position:a,skinIndex:id,skinWeight:w}=mesh.geometry.attributes
      const sk=mesh.skeleton,anchor=anchors(sk)
      let buf=points.get(mesh)
      if(!buf||buf.length!==5*a.count)points.set(mesh,buf=new Float64Array(5*a.count))
      buffers.push(buf)
      const unit=w.normalized?1/(2**(8*w.array.BYTES_PER_ELEMENT)-1):1
      for(let i=0;i<sk.bones.length;i++){
        const b=bones[i]??=new T.Matrix4()
        b.multiplyMatrices(local,sk.bones[i].matrixWorld).multiply(sk.boneInverses[i]).multiply(mesh.bindMatrix)
      }
      for(let i=0;i<a.count;i++){
        const x=a.getX(i),y=a.getY(i),z=a.getZ(i)
        let side=0,d=0,h=0,influence=0
        for(let k=0;k<4;k++){
          const j=4*i+k,q=w.array[j]*unit
          if(!q)continue
          const joint=anchor[id.array[j]]
          if(joint){influence+=q;joints.add(joint)}
          const e=bones[id.array[j]].elements
          side+=q*(x*e[0]+y*e[4]+z*e[8]+e[12])
          h+=q*(x*e[1]+y*e[5]+z*e[9]+e[13])
          d+=q*(x*e[2]+y*e[6]+z*e[10]+e[14])
        }
        const p=5*i
        buf[p]=side;buf[p+1]=h;buf[p+2]=d;buf[p+3]=influence
        const need=h>=0&&h<=(rise<1?Math.min(2.35,top+.025):2.35)&&Math.abs(side)<=1.6?front[40+Math.round(side*25)]+slope*h+.025-d:-Infinity
        buf[p+4]=need
        if(influence>0)needed=Math.max(needed,need)
      }
      // 相鄰頂點的位移差至多為當格原邊長的 24%，由三角不等式保證不超過 1.24 倍。
      const ix=mesh.geometry.index?.array,n=ix?ix.length:a.count
      for(let i=0;i+2<n&&limit>0;i+=3){
        for(let k=0;k<3;k++){
          const a=i+k,b=i+(k+1)%3,x=5*(ix?ix[a]:a),y=5*(ix?ix[b]:b)
          const delta=Math.abs(buf[x+3]-buf[y+3])
          if(delta>0)limit=Math.min(limit,.24*Math.hypot(buf[x]-buf[y],buf[x+1]-buf[y+1],buf[x+2]-buf[y+2])/delta)
        }
      }
    })
    const shift=Math.min(needed,limit)
    if(shift>0)for(const j of joints){
      if(saved.has(j))continue
      saved.set(j,j.position.clone())
      inverse.copy(j.parent.matrixWorld).invert()
      dir.set(sin,0,cos).multiplyScalar(shift).applyMatrix4(inverse)
      v.set(0,0,0).applyMatrix4(inverse)
      j.position.add(dir.sub(v))
      j.updateMatrixWorld(true)
    }
    // 所有頂點都要檢查，包含爪、背甲和混合權重的頸部。剩餘深度由整個模型退讓。
    for(const buf of buffers)for(let i=0;i<buf.length;i+=5)
      rigid=Math.max(rigid,buf[i+4]-shift*buf[i+3])
    return rigid
  }
  // 提前分攤揮爪、突進與出劍前的讓位。用攻擊動作時間與碰撞膠囊預估，
  // 真正接觸以當格蒙皮為準。一般站立的怪不預退。
  function anticipate(c,d,side){
    const move=c.moves?.[c.mv]
    if(!move||!c.capF||Math.abs(side)>1.2||!['wind','strike','recover'].includes(c.st))return 0
    const rush=move.shape==='line'||move.shape==='leap'
    // 爪擊轉身時膠囊的前向投影會縮短，但伸掌和出劍仍需要完整行程。
    const reach=Math.max(c.mv==='tiger_swipe'?2.89:0,(move.behind?Math.max(c.capB,c.capF):c.capF)+c.capW)
    const distance=rush?Math.min(d,reach+.15):d
    const wind=c.st==='wind'?Math.max(0,c.wind-c.t):0
    const until=wind+(move.at||0)-(c.st==='strike'?c.t:0)
    const counter=reach+(move.behind?1.90:1.86)-distance-2.46*Math.max(0,remaining-.04)
    const length=move.behind?1.54:move.shape==='circle'?1.43:move.shape==='leap'?1.32:c.h+(c.mv==='tiger_swipe' ? .51 : .36)
    const lead=move.shape==='leap' ? .4 : (move.behind||move.shape==='circle') ? .26 : .12
    const swing=reach+length-distance-2.5*Math.max(0,until-lead)
    return Math.max(0,counter,c.st==='recover'?0:swing)
  }
  function show(mobs,dt,saved,tier,floor,undo){
    if(tier&&tier!=='ultra'&&tier!=='extreme'){clear();return}
    const o=group.position,sin=Math.sin(group.rotation.y),cos=Math.cos(group.rotation.y)
    let margin=Infinity
    aerial=near=false
    if(active&&rise<1&&!mobs.some(m=>(m.sp==='lynx'||m.sp==='wolf')&&m.g?.visible&&m.cb&&m.cb.st!=='dead'&&
      Math.hypot(m.g.position.x-o.x,m.g.position.z-o.z)<4.6))rise=1
    if(active||settle>0)for(const m of mobs){
      const g=m.g
      if(!g?.visible||!m.cb||m.cb.st==='dead')continue
      const dx=g.position.x-o.x,dz=g.position.z-o.z
      const d=dx*sin+dz*cos,side=dx*cos-dz*sin
      if(d<.1||d>7.6||Math.abs(side)>Math.min(3,d*3.1)||Math.abs(g.position.y-o.y)>2.6)continue
      if(active)tracked.add(m)
      else if(!tracked.has(m))continue
      // 開盾時劍還在身前。近身先形成下緣，再升到完整高度，不讓尚未出現的盾頂撞飛獸頭。
      if(active&&!near){
        if(rise<1&&pivot.scale){
          pivot.scale.y=pivot.scale.x*rise
          pivot.updateMatrixWorld(true)
        }
        profile()
      }
      near=true
      // 衝刺時模型還在上一格；取當格座標，不把突進本身截成慢動作。
      // 收招後逐步交回原本的骨架跟隨，避免受擊位移的第一格跳回舊座標。
      let initialLag=0
      if(!saved.has(g)&&Number.isFinite(m.X)&&Number.isFinite(m.Y)){
        const lagX=g.position.x-(m.X-600),lagZ=g.position.z-(550-m.Y)
        const lag=Math.hypot(lagX,lagZ)
        if(m.sp==='lynx'&&m.cb.mv==='tiger_swipe'&&!offsets.has(g))initialLag=lag
        if(lag>0){
          const blend=Math.min(1,settle/.22)
          saved.set(g,g.position.clone())
          g.position.x-=lagX*blend;g.position.z-=lagZ*blend
          g.updateMatrixWorld(true)
        }
      }
      if(active){
        if(Math.abs(side)<1.2&&m.cb.moves?.[m.cb.mv]?.shape==="leap"&&(m.cb.st==="wind"||m.cb.st==="strike"))aerial=true
        const actual=contact(m,sin,cos,saved)
        const ahead=anticipate(m.cb,d,side)
        const pace=m.cb.moves?.[m.cb.mv]?.shape==='leap' ? .0498 : .049
        // 起手先扣除既有模型跟隨的偏差；反擊時可借用 2.5 公分緩衝的一部分。
        const budget=(offsets.get(g)?.value||0)+Math.max(0,pace*Math.min(1,dt*60)-initialLag)
        // 灰狼緊貼劍尖時，起手不可為了放進完整盾面而將牠瞬移出去。
        const opening=m.sp==='wolf'&&rise<1
        const required=opening?Math.min(actual,budget):m.sp==='lynx'?Math.max(actual-.015,Math.min(actual,budget)):actual
        const need=Math.max(required,Math.min(ahead,budget))
        margin=Math.min(margin,Math.max(0,need)-actual)
        if(need>0){
          let offset=offsets.get(g)
          if(!offset)offsets.set(g,offset={value:0,rig:m.sp==='lynx'?m.rig:null})
          offset.target=need
        }
      }
    }
    // 劍尖尚未收回且中間沒有容納盾面的空隙時，先保留蓄光。只影響這格繪製。
    if(active&&rise<1&&margin<-.001&&undo){
      const visible=pivot.visible
      pivot.visible=false
      undo.push(()=>{pivot.visible=visible})
    }
    // 在已驗過的空間內用空隙把盾迎向對手，最靠近的一隻決定上限。
    if(active&&Number.isFinite(margin)&&margin>0&&travel>0){
      for(const p of [pivot,...rings])if(p.visible&&!saved.has(p)){
        saved.set(p,p.position.clone())
        p.position.z+=Math.min(margin,travel)
        p.updateMatrixWorld(true)
      }
    }
    if(!active)settle=Math.max(0,settle-dt)
    for(const [g,r] of offsets){
      const step=r.contact&&!active ? .008 : .042
      r.contact=active
      r.value=Math.max(r.target||0,r.value-Math.min(step,Math.max(0,dt)*2.52))
      r.target=0
      if(!g.visible||!r.value){
        if(r.rig?.wardStep===r)delete r.rig.wardStep
        offsets.delete(g);continue
      }
      // 下一次足掌反解使用畫面行程，戰鬥座標仍由遊戲持有。
      if(r.rig){
        r.x=sin*r.value;r.z=cos*r.value
        r.rig.wardStep=r
      }
      if(!saved.has(g))saved.set(g,g.position.clone())
      g.position.x+=sin*r.value
      g.position.z+=cos*r.value
      g.updateMatrixWorld(true)
    }
    if(floor&&undo)for(const m of tracked){
      if(!m.g?.visible||m.cb?.st==='dead'||!['wolf','boar','lynx','marsh'].includes(m.sp))continue
      // 斜坡上根節點也隨退讓升降，保留原動作的跳躍高度。臺階落差不套到腿上。
      const p=m.g.position,base=saved.get(m.g)
      if(base){
        const dy=floor(p.x,p.z)-floor(base.x,base.z)
        if(Math.abs(dy)<.6*Math.hypot(p.x-base.x,p.z-base.z))p.y+=dy
      }
      feet??=wardFeet(T)
      feet(m,dt,floor,undo)
    }
    if(!active&&!settle&&!offsets.size)clear()
  }
  function clear(){
    for(const r of offsets.values())if(r.rig?.wardStep===r)delete r.rig.wardStep
    feet=null
    active=aerial=near=false;settle=0;tracked.clear();offsets.clear();scene.userData.wardViews?.delete(show)
  }
  return {
    get aerial(){return aerial},
    get near(){return near},
    set(on,time=Infinity,room=0,marks=[],growth=1){
      rise=growth
      travel=room;rings=marks
      remaining=time
      active=on
      if(on)settle=1.2
      if(on)(scene.userData.wardViews??=new Set()).add(show)
    },
    // 自然收招後保留短暫的座標跟隨，涵蓋擊退後再次追擊急停。取消、換檔立即清空。
    finish(){if(active||!tracked.size)clear()},
    clear
  }
}
