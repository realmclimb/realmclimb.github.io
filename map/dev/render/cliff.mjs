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

// 將最低 4% 收到埋在山體內的線段。兩級共用，從完整寬度取最低點，
// 不只看中央。離谷越遠代價越高，避免把山腳拉進另一側的步道。
export function cliffFoot(s,{gridH,soleGround}){
  const a=s.lean===undefined?0:(s.yaw??-s.side*Math.PI/2)+s.turn
  const c=Math.cos(a),d=Math.sin(a),u=Math.cos(s.lean||0),v=Math.sin(s.lean||0)
  const n=Math.ceil(s.w/.2),bottom=s.z-.5*(s.h*u+s.depth*Math.abs(v))-2.5
  let best=Infinity,bed,back
  for(const r of [0,1,2,3,4,5,6,8,10]){
    if(r>=best)break
    let low=bottom
    for(let i=0;i<=n;i++){
      const t=(i/n-.5)*s.w,x=s.x+c*t-d*r,y=s.y+d*t+c*r
      low=Math.min(low,gridH(x,y)-.85)
      if(soleGround)low=Math.min(low,soleGround(x-600,550-y)-.85)
    }
    // 谷西斜穿山徑。落點兩端也要讓出步道、肩高及斜面過渡的空間。
    const close=s.trail?.some(([x,y,z])=>{
      if(low>z+3)return false
      const dx=x-s.x,dy=y-s.y
      return Math.hypot(Math.max(0,Math.abs(dx*c+dy*d)-s.w/2),dx*d-dy*c+r)<5.5
    })
    const cost=Math.hypot(r,bottom-low)+(close?30:0)
    if(cost<best){best=cost;bed=low;back=r}
  }
  // 逆轉實例的仰角與縮放，著色器在變形之後才混入。
  const h=bed-s.z
  return [(h*u+back*v)/s.h,(h*v-back*u)/s.depth,Math.hypot(s.w/2,h,back)+1]
}

function wallMaterial(source,field,near,rock){
  const material=source.clone()
  if(rock)material.extensions={...material.extensions,derivatives:true}
  material.customProgramCacheKey=()=>(field?'cw':'vw')+(near?'Near':'Far')+(rock?'Bed':'')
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
    sh.vertexShader='attribute vec3 cwBed; varying vec4 cwRock;\n'+sh.vertexShader.replace('#include <project_vertex>',`
      // 單級岩塊直接選擇遮罩端點，保留 280 至 340 m 的遠距淡出。
      if(cwBed.z>.5 && wallDist<44.)wallDist=${near?'0.':'44.'};
      float anchorCW=1.-smoothstep(-.46,-.32,position.y);
      transformed=mix(transformed,vec3(position.x,cwBed.xy),anchorCW);
      cwRock=vec4((instanceMatrix*vec4(transformed,1.)).xyz,
        max(1.-smoothstep(-.32,-.19,position.y),1.-smoothstep(-.28,-.12,position.z)));
      #include <project_vertex>
    `)
    if(rock){
      sh.uniforms.cwStone={value:rock}
      sh.fragmentShader='uniform sampler2D cwStone; varying vec4 cwRock;\n'+sh.fragmentShader
        .replace('#include <map_fragment>',`
          #include <map_fragment>
          // 崖腳、背面與被等高線拉長的面，改用地形岩石的世界公尺比例。
          vec3 dxCW=dFdx(cwRock.xyz),dyCW=dFdy(cwRock.xyz);
          vec3 nCW=cross(dxCW,dyCW);
          vec2 txCW=dFdx(vUv),tyCW=dFdy(vUv);
          float areaCW=abs(txCW.x*tyCW.y-txCW.y*tyCW.x);
          float patchCW=max(cwRock.w,smoothstep(2000.*areaCW,4800.*areaCW+1.e-10,length(nCW)));
          vec3 wCW=abs(nCW)/max(length(nCW),1.e-10);
          wCW*=wCW; wCW*=wCW;
          wCW/=max(dot(wCW,vec3(1.)),.00001);
          vec3 pCW=cwRock.xyz*.19;
          vec4 stoneCW=texture2D(cwStone,pCW.zy)*wCW.x+texture2D(cwStone,${field?"pCW.xz":"pCW.zx"})*wCW.y+texture2D(cwStone,pCW.xy)*wCW.z;
          diffuseColor.rgb=mix(diffuseColor.rgb,mapTexelToLinear(stoneCW).rgb,patchCW);
        `)
        .replace('#include <normal_fragment_maps>',`
          #include <normal_fragment_maps>
          vec3 rockCW=normalize((viewMatrix*vec4(nCW,0.)).xyz);
          normal=normalize(mix(normal,rockCW,patchCW*.86));
        `)
    }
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
  return {slots,paths,...draw(T,scene,camera,slots,models,field,world)}
}

// 近遠兩級、左右鏡像共四批，每幀依視野與距離重排
function draw(T,scene,camera,slots,models,field,world){
  for(const s of slots){
    s.foot=cliffFoot(s,world)
    s.bounds.radius=Math.max(s.bounds.radius,s.foot[2])
  }
  const batches=[]
  for(const [level,{g}] of models.entries()){
    const material=wallMaterial(models[0].m,field,level===0,world.rock)
    g.computeBoundingBox()
    const size=g.boundingBox.getSize(new T.Vector3())
    g.center().scale(1/size.x,1/size.y,1/size.z)
    // 負實例縮放不會翻轉剔面，故鏡像網格獨立反轉三角形繞序。
    const flip=g.clone().scale(-1,1,1),idx=flip.index.array
    for(let j=0;j<idx.length;j+=3)[idx[j],idx[j+1]]=[idx[j+1],idx[j]]
    for(const geo of [g,flip]){
      geo.setAttribute('cwBed',new T.InstancedBufferAttribute(new Float32Array(slots.length*3),3))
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
      let first=d>=44?2:0,last=d<=28?0:2
      if(s.single){
        // 谷口多層交疊的斜面，近遠輪廓差會在互補遮罩留下網點。進退用不同門檻，避免來回跳級。
        s.far=s.farOnly||d>=(s.far?35:40)
        first=last=s.far?2:0
      }
      for(let k=first;k<=last;k+=2){
        const m=batches[k+Number(s.mirror)]
        m.geometry.attributes.cwBed.setXYZ(m.count,s.foot[0],s.foot[1],s.single?1:0)
        m.setMatrixAt(m.count,s.matrix)
        m.setColorAt(m.count++,s.color)
      }
    }
    stats.calls=stats.triangles=0
    for(const m of batches){
      m.visible=m.count>0
      if(!m.visible)continue
      m.geometry.attributes.cwBed.needsUpdate=true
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
  // 西肩轉角的等高線斜穿直牆，第一層上方的長岩若仍朝正東，南端會懸在谷口。
  for(const s of slots)if(s.side===-1&&s.row===1&&s.y>1000&&s.y<1005){
    s.yaw=.83
    s.turn=0
  }
  // 東側長岩的末端原本越過坡腳，露出底緣與背面。沿岩層縮短，再把尾端轉回坡內。
  for(const s of slots)if(!s.side&&s.row===0&&Math.abs(s.x-860.59)<.1&&Math.abs(s.y-983.13)<.1){
    s.w=14.6
    s.y-=.45
    s.yaw+=.09
    s.z-=3.6
  }
  // 谷口的山徑與岩腳斜交。沿折線分段嵌進坡內，保留原有近遠模與鏡像批次。
  const skirt=[
    [845.2,990.8,11.2,.62,8.1,11,1.6],
    [849,993.19,9.8,.64,7,7.2,.98],
    [852.4,996.03,11.2,.64,8.4,10.5,1.35],
    [856.8,1000.48,10.6,.84,8.7,9.1,3.1],
    [860.8,1004.82,10.3,1.09,8.7,9,3.8],
    [841.1,987.75,10.35,.65,7,8,1.7]
  ]
  for(const [i,[x,y,z,yaw,w,h,depth]] of skirt.entries()){
    slots.push({side:0,row:10,x,y,z,yaw,w,h,depth,lean:.04,turn:0,mirror:i%2===0,tint:i*.16-.32})
  }
  // 主岩蓋住的舊補洞塊。排完再移除，保留其餘岩層的亂數、山徑讓位與補洞判定。
  const buried=[[855.08,1001.88],[859.36,1007.67],
    [853.28,1000.23],[854.61,1001.35],[856.55,1005.03],[857.89,1006.13]]
  for(let i=slots.length-1;i>=0;i--){
    const s=slots[i]
    if(s.row!==9)continue
    // 兩塊從側面仍看得到窄邊，保留遠模封口。
    s.farOnly=(Math.abs(s.x-850.21)<.02&&Math.abs(s.y-997.51)<.02)||
      (Math.abs(s.x-858.46)<.02&&Math.abs(s.y-1004.36)<.02)
    if(buried.some(([x,y])=>Math.abs(s.x-x)<.02&&Math.abs(s.y-y)<.02))slots.splice(i,1)
  }
  // 中層補洞岩原本懸出地圖北緣，縮回下方岩層上。
  for(const s of slots)if(s.row===9&&Math.abs(s.x-993.3)<.1&&Math.abs(s.y-1097)<.1){
    s.w=12.4
    s.y=1094.3
  }
  // 北端崖冠從谷底仰看，邊界最後一列比原本第六層高。兩個眼位共用同一段遠模。
  // 側別、層、X、Y、中心高、寬、高度、厚度、後仰、偏角、鏡像、只用遠模
  const ends=[
    [1,7,1001.2,1093.8,89,13.5,18,5.3,.19,.08,true,true],
    [1,7,1002.6,1083.5,88.5,15,16,4.7,.23,-.05,false,true],
    [1,6,999,1096.7,77.3,9,19,5.5,.16,-.2,false,true],
    [1,5,996.9,1096.4,64.3,9.5,19,5,.14,-.16,true,true],
    [1,4,995.1,1095.5,52.7,9.4,17,4.9,.13,.04,false,true],
    [-1,6,846.4,1094.2,77.4,16.8,18.6,6.7,.23,.05,true,true],
    [-1,5,850.8,1096.8,64.6,10.4,17,5.1,.22,-.08,false,true],
    // 西側高地的背坡從南向北降低，貼坡並交錯兩端。
    [1,0,780.7,1016,74.1,19,26.8,6.4,.13,.06,false,false],
    [1,0,780.5,1029,73.6,20.5,25.8,6.1,.15,-.04,true,false],
    [1,0,780.8,1043,69.6,21,19.8,5.7,.21,.08,false,false],
  ]
  for(const [side,row,x,y,z,w,h,depth,lean,turn,mirror,farOnly] of ends){
    slots.push({side,row,x,y,z,w,h,depth,lean,turn,mirror,farOnly,tint:mirror ? .17 : -.21})
  }
  // 山徑北側原有補洞岩只露出尖角。下埋至路肩，長邊順著路線轉彎。
  const shoulder=[
    [822.3,967.1,821.55,964.81,31.8,7.3,13,3.32,.685],
    [824.3,968.6,824.1,966.87,29.9,6.6,14,3.25,.685],
    [826.7,969.7,826.6,968.91,27.6,6.4,14,3.15,.685],
    [827.5,971.4,828.23,971.29,25.7,6.1,14,3.12,.94],
  ]
  for(const [u,v,x,y,z,w,h,depth,yaw] of shoulder){
    const s=slots.find(s=>s.row===9&&Math.abs(s.x-u)<.1&&Math.abs(s.y-v)<.1)
    if(s)Object.assign(s,{x,y,z,w,h,depth,yaw,turn:0,lean:.035,shoulder:true})
  }
  for(const s of slots)s.trail=marks.filter(([x,y,z])=>z<s.z&&Math.hypot(x-s.x,y-s.y)<s.w/2+16)
  return slots
}
function pose(T,scene,camera,slots,models,[r,g,b],world){
  const q=new T.Quaternion(),e=new T.Euler(0,0,0,'YXZ')
  for(const s of slots){
    const center=new T.Vector3(s.x-600,s.z,550-s.y),tone=macro(s.x,s.y,s.z)
    s.bounds=new T.Sphere(center,13*Math.max(1,s.size||1)+4)
    e.set(-s.lean,(s.yaw??-s.side*Math.PI/2)+s.turn,0)
    s.matrix=new T.Matrix4().compose(center,q.setFromEuler(e),new T.Vector3(s.w,s.h,s.depth))
    s.color=new T.Color((r+s.tint*.07)*tone,(g+s.tint*.04)*tone,(b-s.tint*.03)*tone)
  }
  return {slots,...draw(T,scene,camera,slots,models,null,world)}
}
// 整片崖壁的明暗：三四十公尺一大片深淺，越靠近水越暗。同一種岩塊遠看才不會像壁紙
export function macro(x,y,z){
  const n=Math.sin(x*.093+z*.05+1.3)*.5+Math.sin(x*.041-z*.11+y*.03)*.35+Math.sin(x*.21+z*.17)*.15
  return (1+.17*n)*(.84+.16*Math.min(1,Math.max(0,(z-3)/16)))
}
// 谷底低處沿斜格半埋鑿面散石。前三組補山徑邊，後兩組收左右轉角。
// 欄位為 RK 編號、地圖 X/Y、中心高、朝向、寬高深與仰角。尺寸為公尺。
export function talusPlan(){
  return [
    [2, 849.312, 992.883, 9.145, -2.46, 1.514, 1.137, 1.274, 0.592],
    [1, 849.241, 993.123, 9.202, 2.698, 1.279, 1.323, 1.636, 0.383],
    [1, 849.187, 992.562, 8.736, 0.302, 2.166, 1.392, 1.144, 0.008],
    [1, 852.067, 995.246, 9.239, 0.733, 1.282, 1.333, 0.836, 0.442],
    [2, 851.81, 995.432, 9.727, 1.67, 1.259, 0.742, 1.166, -0.446],
    [3, 852.474, 994.954, 8.873, -2.59, 1.612, 1.103, 1.019, 0.463],
    [1, 854.589, 997.59, 9.22, 3.033, 1.489, 1.4, 1.256, -0.212],
    [1, 858.963, 1000.715, 8.61, 0.481, 2.569, 2.051, 2.435, 0.606],
    [1, 857.287, 999.11, 8.73, -1.445, 2.365, 1.469, 1.819, 0.444],
    [2, 860.887, 1002.515, 9.0, 1.1, 2.192, 2.354, 1.671, 0.581],
    [3, 858.799, 1000.552, 8.836, 2.413, 3.146, 2.128, 1.583, -0.512],
    [3,862.52,988.23,9.84,.67,3.7,2.85,2.57,.46],
    [1,861.13,989.26,9.67,-.9,2.64,2.42,3.15,.32],
    [2,859.76,989.45,9.42,1.23,2.25,1.74,1.96,-.63],
    [1,863.56,987.4,9.81,2.79,1.92,2.31,2.02,-.6]
  ].map(([rk,x,y,z,a,w,h,depth,lean])=>({rk,x,y,z,a,w,h,depth,lean}))
}

// 與 rockModels 共用 RK 資源。近遠各三批，每塊同時只畫一級。
async function talus(T,scene,camera,load,wall){
  const slots=talusPlan()
  for(const s of slots){
    const center=new T.Vector3(s.x-600,s.z,550-s.y)
    s.bounds=new T.Sphere(center,.5*Math.hypot(s.w,s.h,s.depth))
    s.matrix=new T.Matrix4().compose(center,new T.Quaternion().setFromEuler(new T.Euler(-s.lean,s.a,0,'YXZ')),new T.Vector3(s.w,s.h,s.depth))
  }
  const groups=await Promise.all([1,2,3].map(async rk=>{
    const pair=await Promise.all(['','f'].map(suffix=>load('RK'+rk+suffix)))
    const src=pair[0].m
    const mat=new T.MeshPhongMaterial({map:src.map,normalMap:src.normalMap,specular:0,shininess:0,color:0xffdccb})
    const items=slots.filter(s=>s.rk===rk)
    return pair.map(({g})=>{
      g.computeBoundingBox()
      const size=g.boundingBox.getSize(new T.Vector3())
      g.center().scale(1/size.x,1/size.y,1/size.z)
      const m=new T.InstancedMesh(g,mat,items.length)
      m.frustumCulled=false
      m.receiveShadow=true
      m.visible=false
      m.name='谷口散石 RK'+rk
      return m
    })
  }))
  const batches=groups.flat(),fr=new T.Frustum(),vp=new T.Matrix4()
  for(const m of batches)scene.add(m)
  scene.userData.pre.push((r,sc,c)=>{
    if(c!==camera)return
    fr.setFromProjectionMatrix(vp.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse))
    for(const m of batches)m.count=0
    const mv=scene.userData.mirrorView
    for(const s of slots){
      const d=c.position.distanceTo(s.bounds.center)
      if(d>=180||!fr.intersectsSphere(s.bounds)&&!(mv?.on&&mv.fr.intersectsSphere(s.bounds)))continue
      const m=groups[s.rk-1][d<62?0:1]
      m.setMatrixAt(m.count++,s.matrix)
    }
    for(const m of batches){
      m.visible=m.count>0
      if(!m.visible)continue
      m.instanceMatrix.needsUpdate=true
      wall.stats.calls++
      wall.stats.triangles+=m.count*m.geometry.index.count/3
    }
  })
  return {slots,batches}
}

export async function buildValley(T,scene,camera,world,load){
  const models=await Promise.all(['CW1','CW1f'].map(load)),slots=valleyPlan(world),q=new T.Quaternion(),e=new T.Euler(0,0,0,'YXZ')
  for(const s of slots){
    const center=new T.Vector3(s.x-600,s.z,550-s.y)
    s.bounds=new T.Sphere(center,17)
    s.single=s.farOnly||s.x>=824&&s.x<=864&&s.y>=972&&s.y<=1012
    // 正面 +Z 轉向谷內，再往後仰
    e.set(-s.lean,(s.yaw??-s.side*Math.PI/2)+s.turn,0)
    s.matrix=new T.Matrix4().compose(center,q.setFromEuler(e),new T.Vector3(s.w,s.h,s.depth))
    s.color=new T.Color(.60+s.tint*.07,.53+s.tint*.04,.49-s.tint*.03)
  }
  const wall=draw(T,scene,camera,slots,models,null,world)
  const rocks=await talus(T,scene,camera,load,wall).catch(e=>console.warn('谷口散石未載入',e.message))
  return {slots,...wall,rocks}
}
