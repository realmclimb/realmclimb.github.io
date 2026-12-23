// 惠斯崖。模型原點在包圍盒中心，寬、高、厚沿本地 X、Y、Z，正面朝 +Z。
// 模型交付前僅供開發檢查。每一款每一級共用 geometry 和 material。
export const kinds = ['face1','face2','face3','pillar1','pillar2','corner','cap1','cap2','fall']

// 用包住整個水平投影的圓檢查線段，跨越折點也不會切進通道。
export function reserved(x,y,r,paths) {
  for (const [a,b,c,d,pad] of paths) {
    const u=c-a,v=d-b
    const t=Math.max(0,Math.min(1,((x-a)*u+(y-b)*v)/(u*u+v*v||1)))
    if (Math.hypot(x-a-t*u,y-b-t*v)<=pad+r) return true
  }
  return false
}

export function layout({cliffY,gridH,solidAt,ropes,bridges,falls}) {
  const paths=ropes.map(({a,b})=>[...a,...b,5])
  for(const [a,b,c,d,width] of bridges)paths.push([a,b,c,d,width/2+6])
  paths.push(...falls)
  const slots=[],blocked=[]
  function place(kind,x,y,z,w,h,depth,angle) {
    const r=Math.hypot(w,depth)/2
    if(reserved(x,y,r,paths))return
    const c=Math.cos(angle),s=Math.sin(angle)
    // 檢查整個佔地上的既有實體。忽略已埋在地形下方的部分。
    for(let i=0;i<=Math.ceil(w);i++)for(let j=0;j<=Math.ceil(depth);j++){
      const u=w*(i/Math.ceil(w)-.5),v=depth*(j/Math.ceil(depth)-.5)
      const a=x+c*u-s*v,b=y+s*u+c*v
      for(let k=Math.max(gridH(a,b),z-h/2)+.1;k<z+h/2;k+=1){
        if(solidAt(a,b,k)){blocked.push({kind,x,y,a,b,k});return}
      }
    }
    slots.push({kind,x,y,z,w,h,depth,angle,lod:-1})
  }
  // 西側緩坡和東側水道不封牆。依坡頂與坡腳的實際高差縮放。
  for(let i=0,x=282;x<=784;i++,x+=12){
    const y=cliffY(x),lo=gridH(x,y-4),hi=gridH(x,y+6),h=hi-lo
    if(h<12)continue
    const left=(y-cliffY(x-12))/12,right=(cliffY(x+12)-y)/12
    const angle=Math.atan((left+right)/2)
    const edge=falls.some(f=>reserved(x,y,19,[f]))
    const kind=edge?'fall':Math.abs(right-left)>.09?'corner':kinds[i%3]
    place(kind,x,y,(lo+hi)/2,12.4/Math.cos(angle),h+1,5,angle)
    if(i%3===1)place(i%2?'pillar1':'pillar2',x,y-3,lo+h*.37,4,h*.8,6,angle)
    if(i%2===0)place(i%4?'cap1':'cap2',x,y+4,hi,7,3,4,angle)
  }
  return {slots,blocked,paths}
}

export function instances(T,scene,slots,models) {
  const batches=new Map(),transform=new T.Object3D()
  for(const p of slots){
    transform.position.set(p.x-600,p.z,550-p.y)
    transform.rotation.y=p.angle
    transform.scale.set(p.w,p.h,p.depth)
    transform.updateMatrix()
    p.matrix=transform.matrix.clone()
    p.groups=models[p.kind].map(model=>{
      if(!batches.has(model)){
        const mesh=new T.InstancedMesh(model.geometry,model.material,slots.length)
        mesh.frustumCulled=false
        mesh.visible=false
        scene.add(mesh)
        batches.set(model,mesh)
      }
      return batches.get(model)
    })
  }
  function update(camera){
    let dirty=false
    for(const p of slots){
      const d=camera.position.distanceTo(p.matrixPosition)
      const level=d<(p.lod===0?84:76)?0:d<(p.lod===1?254:246)?1:2
      if(p.lod!==level){p.lod=level;dirty=true}
    }
    if(!dirty)return
    for(const m of batches.values())m.count=0
    for(const p of slots){
      const mesh=p.groups[p.lod]
      if(mesh)mesh.setMatrixAt(mesh.count++,p.matrix)
    }
    for(const m of batches.values()){
      m.visible=m.count>0
      if(m.visible)m.instanceMatrix.needsUpdate=true
    }
  }
  for(const p of slots)p.matrixPosition=new T.Vector3().setFromMatrixPosition(p.matrix)
  return {update,dispose(){for(const m of batches.values()){scene.remove(m);m.dispose()}}}
}

export function preview(T,scene,camera,world,search=location.search){
  if(!new URLSearchParams(search).has('cliffdev'))return
  const plan=layout(world)
  const geometry=new T.BoxGeometry()
  const models={},materials=[]
  for(let i=0;i<kinds.length;i++){
    models[kinds[i]]=[0,1].map(lod=>{
      const material=new T.MeshBasicMaterial({color:new T.Color().setHSL(i/9,.65,lod?.34:.6),wireframe:!!lod})
      materials.push(material)
      return {geometry,material}
    })
  }
  const view=instances(T,scene,plan.slots,models)
  const tick=(r,s,c)=>{if(c===camera)view.update(camera)}
  scene.userData.pre.push(tick)
  return {...plan,dispose(){
    const hooks=scene.userData.pre,i=hooks.indexOf(tick)
    if(i>=0)hooks.splice(i,1)
    view.dispose()
    geometry.dispose()
    for(const m of materials)m.dispose()
  }}
}

// CW1。每半公尺沿等高線反查崖面，讓同一份網格貼合不同坡度。
// RG 儲存地圖 Y（1/512 m），B 是可突出的比例，A 限制崖頂高度。
export async function contour({cliffY,gridH}) {
  const width=1061,height=181,data=new Uint8Array(width*height*4)
  // 分批讓出主執行緒，避免遊戲中背景模型到齊時整幀卡住。
  let start=performance.now()
  for(let i=0;i<width;i++){
    if(!(i%8)&&performance.now()-start>2){
      await new Promise(resolve=>setTimeout(resolve,0))
      start=performance.now()
    }
    const x=270+i/2,cy=cliffY(x),lo=gridH(x,cy-4),hi=gridH(x,cy+6)
    for(let j=0;j<height;j++){
      const z=j/2
      const p=4*(j*width+i)
      let a=cy-4,b=cy+6
      if(z<lo)b=a
      else if(z>hi)a=b
      else for(let k=0;k<11;k++){
        const mid=(a+b)/2
        if(gridH(x,mid)<z)a=mid
        else b=mid
      }
      const y=(a+b)/2,n=Math.round((y-850)*512)
      const slope=b===a?0:gridH(x,y+.5)-gridH(x,y-.5)
      data[p]=n>>8
      data[p+1]=n&255
      data[p+2]=255*Math.max(0,Math.min(1,(z-lo)/2,(hi-z)/2,(slope-.9)/1.6))
      data[p+3]=Math.min(255,Math.max(0,(hi-.65)*2))
    }
  }
  return {data,width,height}
}

export function wallPlan({cliffY,gridH,ropes,bridges,falls}) {
  const paths=ropes.map(({a,b})=>[...a,...b,3])
  for(const [a,b,c,d,w] of bridges)paths.push([a,b,c,d,w/2+6])
  paths.push(...falls)
  const slots=[]
  let seed=819
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  for(let row=0;row<5;row++){
    for(let x=282+5.4*(row%2);x<=784;x+=10.8){
      const y=cliffY(x),lo=gridH(x,y-4),h=gridH(x,y+6)-lo
      const layers=Math.min(5,Math.max(2,Math.ceil(h/13.5)))
      if(h<12||row>=layers)continue
      // 岩塊兩側輪廓不齊，左右要疊三成，接縫才看不到底下的地形
      const w=15.2+.8*rand()
      // 包含整個採樣範圍、崖線彎折和最凸出的岩尖。
      const rx=w/2+.85
      if(paths.some(path=>{
        const [a,,c,,pad]=path
        return x+rx>=Math.min(a,c)-pad&&x-rx<=Math.max(a,c)+pad&&
          reserved(x,y,Math.hypot(rx,9),[path])
      }))continue
      const z=lo+h*(row+.5)/layers+(rand()-.5)*.48
      slots.push({x,y,z,row,w,h:Math.min(19,Math.max(15,h/layers*1.3)+.8*rand()),
        depth:3.6+1.1*rand(),mirror:rand()<.5,tint:rand()-.5})
    }
  }
  // 瀑布兩側放不下整塊的空隙，用窄塊補到水邊，邊緣高低錯開
  for(const [ax,,cx,,pad] of falls){
    const mid=(ax*.8+cx*.2)
    for(const side of [-1,1])for(let row=0;row<6;row++){
      const w=6.4+3.6*rand(),x=mid+side*(pad-1.2+w*.5+2.2*rand()),y=cliffY(x),lo=gridH(x,y-4),h=gridH(x,y+6)-lo
      const z=lo+h*(row+.5)/6+(rand()-.5)*2
      slots.push({fill:true,x,y,z,row,w,h:11+4*rand(),depth:3.4+1.6*rand(),mirror:rand()<.5,tint:rand()-.5})
      const x2=x+side*(w*.5+3.2),y2=cliffY(x2)
      slots.push({fill:true,x:x2,y:y2,z:z+(rand()-.5)*5,row,w:7+3*rand(),h:12+4*rand(),depth:3.4+1.6*rand(),mirror:rand()<.5,tint:rand()-.5})
    }
  }
  return {slots,paths}
}

function wallMaterial(source,field,near){
  const material=source.clone()
  material.customProgramCacheKey=()=>(field?'cw':'vw')+(near?'Near':'Far')
  material.onBeforeCompile=sh=>{
    if(!field)sh.vertexShader='varying float wallDist;\n'+sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nwallDist=distance(cameraPosition,instanceMatrix[3].xyz);')
    else sh.uniforms.wallField={value:field},sh.vertexShader='uniform sampler2D wallField; varying float wallDist;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 q=(instanceMatrix*vec4(transformed,1.)).xyz;
      // 在世界空間扭曲岩層，相鄰兩塊的接縫也跟著走，保留重疊寬度。
      vec2 shift=vec2(.55*sin(q.y*.27+q.x*.09)+.24*sin(q.y*.51-q.x*.22),
        1.25*sin(q.x*.206+q.y*.115)+.65*sin(q.x*.411-q.y*.223)+.42*cos(q.x*.62));
      transformed.xy+=shift/vec2(instanceMatrix[0].x,instanceMatrix[1].y);
      q.xy+=shift;
      vec4 profile=texture2D(wallField,(vec2(q.x+330.,q.y)*2.+.5)/vec2(1061.,181.));
      transformed.y+=min(0.,profile.a*127.5-q.y)/instanceMatrix[1].y;
      float ground=-300.-dot(profile.rg,vec2(256.,1.))*(255./512.);
      // 中段整片推到地形外面，凹槽也不露底；崖頂、崖腳才收進地形
      float inset=mix(2.6,-1.05+.19*sin(q.x*.49-q.y*.28)+.21*cos(q.x*.32+q.y*.42),smoothstep(.0,.8,profile.b));
      // 十幾公尺一道的大起伏：遠看有凸有凹、有明有暗，不會像一張壁紙。崖腳不動，才不會推到路上
      float rise=smoothstep(20.,36.,q.y),wa=q.x*.113+sin(q.y*.055+q.x*.021)*1.4,wb=q.x*.047+1.7+q.y*.018;
      float fold=(2.3*(.5+.5*sin(wa))+3.1*(.5+.5*sin(wb)))*rise,dfold=(2.3*.5*cos(wa)*.13+3.1*.5*cos(wb)*.047)*rise;
      inset-=fold;
      #ifndef FLAT_SHADED
      vNormal=normalize(vNormal+(viewMatrix*vec4(-dfold*3.2,0.,0.,0.)).xyz);
      #endif
      transformed.z+=(ground-inset-instanceMatrix[3].z)/instanceMatrix[2].z;
      wallDist=distance(cameraPosition,instanceMatrix[3].xyz);
    `)
    // 兩級使用相同貼圖、互補像素遮罩，避免透明排序和換級時整片閃動。
    sh.fragmentShader='varying float wallDist;\n'+sh.fragmentShader.replace('#include <clipping_planes_fragment>',`
      #include <clipping_planes_fragment>
      float rankCW=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      if(rankCW ${near?'<':'>='} smoothstep(28.,44.,wallDist) || rankCW< smoothstep(280.,340.,wallDist))discard;
    `)
  }
  return material
}

export async function build(T,scene,camera,world,load){
  const models=await Promise.all(['CW1','CW1f'].map(load))
  const {slots,paths}=wallPlan(world),{data,width,height}=await contour(world)
  const field=new T.DataTexture(data,width,height,T.RGBAFormat)
  field.magFilter=field.minFilter=T.LinearFilter
  field.needsUpdate=true
  for(const s of slots){
    const center=new T.Vector3(s.x-600,s.z,550-s.y)
    s.bounds=new T.Sphere(center,17)
    s.matrix=new T.Matrix4().makeScale(s.w,s.h,s.depth).setPosition(center)
    const m=macro(s.x,s.y,s.z);s.color=new T.Color((.66+s.tint*.12)*m,(.60+s.tint*.06)*m,(.56-s.tint*.05)*m)
  }
  return {slots,paths,...draw(T,scene,camera,slots,models,field)}
}

// 近遠兩級、左右鏡像共四批，每幀依視野與距離重排
function draw(T,scene,camera,slots,models,field){
  const batches=[]
  for(const [level,{g}] of models.entries()){
    const material=wallMaterial(models[0].m,field,level===0)
    g.computeBoundingBox()
    const size=g.boundingBox.getSize(new T.Vector3())
    g.center().scale(1/size.x,1/size.y,1/size.z)
    // 負實例縮放不會翻轉剔面，故鏡像網格獨立反轉三角形繞序。
    const flip=g.clone().scale(-1,1,1),idx=flip.index.array
    for(let j=0;j<idx.length;j+=3)[idx[j],idx[j+1]]=[idx[j+1],idx[j]]
    for(const geo of [g,flip]){
      const m=new T.InstancedMesh(geo,material,slots.length)
      // r128 首次 setColorAt 按當下 count 配置，不能等裁切完才建。
      m.instanceColor=new T.InstancedBufferAttribute(new Float32Array(slots.length*3),3)
      m.name=level?'CW1f':'CW1'
      m.frustumCulled=false
      m.visible=false
      m.receiveShadow=true
      batches.push(m)
      scene.add(m)
    }
  }
  const frustum=new T.Frustum(),vp=new T.Matrix4(),stats={calls:0,triangles:0}
  const tick=(r,sc,c)=>{
    if(c!==camera)return
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse))
    for(const m of batches)m.count=0
    const mv=scene.userData.mirrorView
    for(const s of slots){
      const d=c.position.distanceTo(s.bounds.center)
      if(d>=340||!frustum.intersectsSphere(s.bounds)&&!(mv?.on&&mv.fr.intersectsSphere(s.bounds)))continue
      for(let k=d>=44?2:0;k<=(d<=28?0:2);k+=2){
        const m=batches[k+Number(s.mirror)]
        m.setMatrixAt(m.count,s.matrix)
        m.setColorAt(m.count++,s.color)
      }
    }
    stats.calls=stats.triangles=0
    for(const m of batches){
      m.visible=m.count>0
      if(!m.visible)continue
      m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true
      stats.calls++
      stats.triangles+=m.geometry.index.count/3*m.count
    }
  }
  scene.userData.pre.push(tick)
  return {batches,stats}
}

// 界門谷兩側的高牆：由下往上逐層找出山壁的位置與斜度，岩塊跟著往後仰，一塊疊一塊鋪滿
export function valleyPlan({gridH}) {
  const slots=[];let seed=2571
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  // 谷西側有一條山徑從法倫谷切下來（ROUTES.fall），岩塊往崖裡推，讓開路面兩側各 2.6 公尺；推不開的才不放
  const trail=[[876,1009.5],[842,984],[836,975],[831,967],[820,958]],marks=[]
  for(let i=0;i<trail.length-1;i++)for(let k=0;k<12;k++){
    const x=trail[i][0]+(trail[i+1][0]-trail[i][0])*k/12,y=trail[i][1]+(trail[i+1][1]-trail[i][1])*k/12
    marks.push([x,y,gridH(x,y)])
  }
  const onPath=(s,x,y)=>{
    const yaw=(s.yaw??-s.side*Math.PI/2)+s.turn,u=Math.sin(yaw),v=-Math.cos(yaw),tilt=Math.tan(s.lean)
    return marks.some(([px,py,pz])=>{
      if(s.z-s.h*.5>pz+6||s.z+s.h*.5<pz)return false
      // 岩塊往後仰，越低的地方越往前伸；量路面到肩膀這一段
      const dx=px-x,dy=py-y,across=Math.max(0,Math.abs(dx*v-dy*u)-s.w*.5),half=s.h*.5
      return [0,1.2,2.4].some(z=>{
        const out=Math.max(-half,Math.min(half,s.z-pz-z))*tilt
        return Math.hypot(across,Math.max(0,Math.abs(dx*u+dy*v-out)-s.depth*.5))<3.1
      })
    })
  }
  const put=s=>{
    const yaw=s.yaw??-s.side*Math.PI/2,u=Math.sin(yaw),v=-Math.cos(yaw)
    for(let back=0;back<=3;back+=.25){
      const x=s.x-u*back,y=s.y-v*back
      if(onPath(s,x,y))continue
      // 正面幾乎整塊埋在坡裡（只剩尖角穿出來）或背面大半懸空的不放，補洞時改試小一號
      let seen=0,loose=0
      for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++){
        const z=s.z+b*.2*s.h,o=s.depth*.45-b*.2*s.h*Math.tan(s.lean),r=o-s.depth*.9,px=x+v*a*.2*s.w,py=y-u*a*.2*s.w
        if(gridH(px+u*o,py+v*o)<z)seen++
        if(gridH(px+u*r,py+v*r)<z-.5)loose++
      }
      if(seen<4||loose>12)return false
      s.x=x;s.y=y;slots.push(s);return true
    }
    return false
  }
  for(const side of [-1,1])for(let row=0;row<7;row++)for(let y=976+5.6*(row%2);y<=1098;y+=10.6){
    // 從谷中央往外走，記下爬到這一層高度的位置
    const at=h=>{for(let x=925+side*50;Math.abs(x-925)<112;x+=side*.25)if(gridH(x,y)>=h)return x;return null}
    const foot=at(12.5),z=12+row*11.2
    if(foot===null)continue
    const rim=gridH(foot+side*30,y)
    const lo=at(Math.max(10,z-5)),hi=at(z+5)
    if(z+3>rim||lo===null||hi===null||Math.abs(hi-lo)>16)continue
    const lean=Math.atan2(Math.abs(hi-lo),10),x=(lo+hi)/2
    put({side,row,x:x-side*(.35+.5*rand()),y:y+(rand()-.5)*1.6,z:Math.min(z,rim-6.6)+(rand()-.5)*1.2,lean,
      w:14.6+1.4*rand(),h:15.4+1.6*rand(),depth:4.2+1.2*rand(),turn:(rand()-.5)*.14,mirror:rand()<.5,tint:rand()-.5})
  }
  // 谷口兩肩：崖面彎來彎去，改成在陡坡上撒點，每塊照當地的坡向和斜度貼上去
  const grade=(x,y)=>[(gridH(x+3,y)-gridH(x-3,y))/6,(gridH(x,y+3)-gridH(x,y-3))/6]
  const spots=[]
  for(let y=932;y<=1014;y+=1.5)for(let x=770;x<=1082;x+=1.5)if(Math.abs(x-925)>45){
    const [u,v]=grade(x,y),steep=Math.hypot(u,v),z=gridH(x,y)
    if(steep>1.35&&z>11)spots.push({x,y,z,u,v,steep,key:rand()})
  }
  spots.sort((a,b)=>a.key-b.key)
  for(const p of spots){
    if(slots.some(s=>Math.hypot(s.x-p.x,s.y-p.y,(s.z-p.z)*.95)<7.5))continue
    const nx=-p.u/p.steep,ny=-p.v/p.steep
    // 崖頂那一圈壓低，岩塊不冒出平台
    const over=Math.max(0,p.z+6.6-Math.max(gridH(p.x-nx*9,p.y-ny*9),p.z))
    put({side:0,row:0,x:p.x+nx*.6,y:p.y+ny*.6,z:p.z-over*.8,lean:Math.min(.6,Math.atan(1/p.steep)),
      yaw:Math.atan2(nx,-ny),w:14.6+1.4*rand(),h:15.4+1.6*rand(),depth:4.2+1.2*rand(),turn:(rand()-.5)*.14,mirror:rand()<.5,tint:rand()-.5})
  }
  // 補洞：陡坡上每一點都要有岩塊擋在前面。由低往高掃，沒蓋到就在那裡再貼一塊，崖腳和轉角才不會露出草坡或岩塊底面
  const hidden=(x,y,z)=>slots.some(s=>{
    const yaw=s.yaw??-s.side*Math.PI/2,u=Math.sin(yaw),v=-Math.cos(yaw),dx=x-s.x,dy=y-s.y,dz=z-s.z,out=dx*u+dy*v+dz*Math.tan(s.lean)
    return Math.abs(dx*v-dy*u)<s.w*.40&&Math.abs(dz)<s.h*.42&&out<s.depth*.14&&out>-9
  })
  const bare=[]
  for(let y=938;y<=1097;y+=1.5)for(let x=780;x<=1070;x+=1)if(Math.abs(x-925)>45){
    const [u,v]=grade(x,y),steep=Math.hypot(u,v),z=gridH(x,y)
    if(steep>1.1&&z>10.8&&z<46&&z+3<gridH(x+u/steep*9,y+v/steep*9))bare.push({x,y,z,u,v,steep})
  }
  bare.sort((p,q)=>p.z-q.z)
  for(const p of bare)if(!hidden(p.x,p.y,p.z)){
    const nx=-p.u/p.steep,ny=-p.v/p.steep,over=Math.max(0,p.z+6.6-Math.max(gridH(p.x-nx*9,p.y-ny*9),p.z))
    // 路邊放不下大塊就換小塊
    for(const k of [1,.72,.5,.36,.25])if(put({side:0,row:9,x:p.x+nx*1.7*k,y:p.y+ny*1.7*k,z:p.z-over*.8*k,lean:Math.min(.6,Math.atan(1/p.steep)),
      yaw:Math.atan2(nx,-ny),w:(14.6+1.4*rand())*k,h:(15.4+1.6*rand())*k,depth:(4.2+1.2*rand())*k,turn:(rand()-.5)*.14,mirror:rand()<.5,tint:rand()-.5}))break
  }
  return slots
}
// 貝洛池四周：瀑布兩側的崖面、半腰石台與池岸陡坡。地形格子在這裡會露出一根根鋸齒，照坡向貼岩塊蓋住。
// free(x,y,z,r) 回傳 false 的地方不放（水路、橋、步道）
export function bankPlan({gridH},{box:[x0,y0,x1,y1],free,seed=4177}) {
  const slots=[],rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const grade=(x,y)=>[(gridH(x+2,y)-gridH(x-2,y))/4,(gridH(x,y+2)-gridH(x,y-2))/4]
  const spots=[]
  for(let y=y0;y<=y1;y+=1.5)for(let x=x0;x<=x1;x+=1.5){
    const [u,v]=grade(x,y),steep=Math.hypot(u,v),z=gridH(x,y)
    if(steep>1.05&&free(x,y,z,0))spots.push({x,y,z,u,v,steep,key:rand()})
  }
  const top=(p,nx,ny,k)=>Math.max(gridH(p.x-nx*9*k,p.y-ny*9*k),p.z)
  const put=(p,k)=>{
    const nx=-p.u/p.steep,ny=-p.v/p.steep,h=(13.5+3.5*rand())*k,w=(12+4*rand())*k,depth=(4.2+1.6*rand())*k
    // 頂端不冒出平台、底部伸進水裡或土裡
    const over=Math.max(0,p.z+h*.44-top(p,nx,ny,k)),z=p.z-over*.85,x=p.x-nx*.10*depth,y=p.y-ny*.10*depth
    if(!free(x+nx*depth*.5,y+ny*depth*.5,z,w*.42)||!free(x,y,z,w*.42))return false
    let seen=0,loose=0
    const lean=Math.min(.62,Math.atan(1/p.steep)),yaw=Math.atan2(nx,-ny)
    for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++){
      const q=z+b*.2*h,o=depth*.45-b*.2*h*Math.tan(lean),m=o-depth*.95,px=x-ny*a*.2*w,py=y+nx*a*.2*w
      if(gridH(px+nx*o,py+ny*o)<q-.5)seen++
      if(gridH(px+nx*m,py+ny*m)<q-.6)loose++
    }
    // 岩塊底邊要伸進坡裡或水底，不然從下面會看到一片懸空的石板
    let foot=0
    for(let a=-2;a<=2;a++){const q=z-.46*h,o=depth*.35+.46*h*Math.tan(lean),px=x-ny*a*.2*w,py=y+nx*a*.2*w;if(gridH(px+nx*o,py+ny*o)>q-.2)foot++}
    if(foot<4)return false
    if(seen<22||loose>9)return false   // 大半埋在坡裡只露幾片尖角的，看起來像浮在半空的碎石
    slots.push({side:0,row:k<1?9:0,x,y,z,w,h,depth,lean,yaw,turn:(rand()-.5)*.2,mirror:rand()<.5,tint:rand()-.5,size:k})
    return true
  }
  spots.sort((a,b)=>a.key-b.key)
  const near=(p,d)=>slots.some(s=>Math.hypot(s.x-p.x,s.y-p.y,(s.z-p.z)*.9)<d*Math.max(.35,s.size))
  // 只放少數大塊當露頭：鋪滿小塊遠看是一片碎屑，近看也亂
  let big=0
  for(const p of spots)if(big<18&&!near(p,16)&&put(p,1.45))big++
  for(const p of spots)if(!near(p,13.5))put(p,1)
  return slots
}
export async function buildBanks(T,scene,camera,world,plan,load){
  const slots=bankPlan(world,plan)
  return pose(T,scene,camera,slots,await Promise.all(['CW1','CW1f'].map(load)),[.56,.52,.48])
}
function pose(T,scene,camera,slots,models,[r,g,b]){
  const q=new T.Quaternion(),e=new T.Euler(0,0,0,'YXZ')
  for(const s of slots){
    const center=new T.Vector3(s.x-600,s.z,550-s.y),tone=macro(s.x,s.y,s.z)
    s.bounds=new T.Sphere(center,13*Math.max(1,s.size||1)+4)
    e.set(-s.lean,(s.yaw??-s.side*Math.PI/2)+s.turn,0)
    s.matrix=new T.Matrix4().compose(center,q.setFromEuler(e),new T.Vector3(s.w,s.h,s.depth))
    s.color=new T.Color((r+s.tint*.07)*tone,(g+s.tint*.04)*tone,(b-s.tint*.03)*tone)
  }
  return {slots,...draw(T,scene,camera,slots,models,null)}
}
// 整片崖壁的明暗：三四十公尺一大片深淺，越靠近水越暗。同一種岩塊遠看才不會像壁紙
export function macro(x,y,z){
  const n=Math.sin(x*.093+z*.05+1.3)*.5+Math.sin(x*.041-z*.11+y*.03)*.35+Math.sin(x*.21+z*.17)*.15
  return (1+.17*n)*(.84+.16*Math.min(1,Math.max(0,(z-3)/16)))
}
export async function buildValley(T,scene,camera,world,load){
  const models=await Promise.all(['CW1','CW1f'].map(load)),slots=valleyPlan(world),q=new T.Quaternion(),e=new T.Euler(0,0,0,'YXZ')
  for(const s of slots){
    const center=new T.Vector3(s.x-600,s.z,550-s.y)
    s.bounds=new T.Sphere(center,17)
    // 正面 +Z 轉向谷內，再往後仰
    e.set(-s.lean,(s.yaw??-s.side*Math.PI/2)+s.turn,0)
    s.matrix=new T.Matrix4().compose(center,q.setFromEuler(e),new T.Vector3(s.w,s.h,s.depth))
    s.color=new T.Color(.60+s.tint*.07,.53+s.tint*.04,.49-s.tint*.03)
  }
  return {slots,...draw(T,scene,camera,slots,models,null)}
}
