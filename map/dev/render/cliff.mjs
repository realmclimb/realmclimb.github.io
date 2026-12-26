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
  const slots=[],lines=ropes.map(({a,b})=>[...a,...b,3]),hole=[]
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
      const hit=path=>{
        const [a,,c,,pad]=path
        return x+rx>=Math.min(a,c)-pad&&x-rx<=Math.max(a,c)+pad&&
          reserved(x,y,Math.hypot(rx,9),[path])
      }
      if(paths.some(hit)){
        if(lines.some(hit)&&!paths.slice(ropes.length).some(hit))hole.push({x,y,row,z:lo+h*(row+.5)/layers,h:Math.min(19,Math.max(15,h/layers*1.3))})
        continue
      }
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
  // 攀繩後面原本整段空著，從繩上側看會看進兩旁岩塊的空心背面。
  // 照同一張格子補滿，亂數另起，其他岩塊一塊都不動。崖面凸起由著色器在繩邊壓平，不碰繩和人
  seed=4517
  for(const q of hole)slots.push({fill:true,rope:true,...q,w:15.2+.8*rand(),z:q.z+(rand()-.5)*.48,h:q.h+.8*rand(),
    depth:3.2+.6*rand(),mirror:rand()<.5,tint:rand()-.5})
  return {slots,paths}
}

// 繩後壓平崖面凸起、收進崖唇，和著色器同一條式子（碰撞工具、測試用）。x 是地圖座標，z 是高度
export function ropeFold(fold,x,z,mid=454.5){
  const ss=(a,b,t)=>{t=Math.max(0,Math.min(1,(t-a)/(b-a)));return t*t*(3-2*t)}
  const d=Math.abs(x-mid)
  return fold*(1-.85*(1-ss(4,13,d))*ss(40,58,z))-1.7*(1-ss(2,10,d))*ss(58,68,z)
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

function wallMaterial(source,field,near,rock,rope=1e5){
  const material=source.clone()
  if(rock)material.extensions={...material.extensions,derivatives:true}
  material.customProgramCacheKey=()=>(field?'cw':'vw')+(near?'Near':'Far')+(rock?'Bed':'')
  material.onBeforeCompile=sh=>{
    if(!field)sh.vertexShader='varying float wallDist;\n'+sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nwallDist=distance(cameraPosition,instanceMatrix[3].xyz);')
    else sh.uniforms.wallField={value:field},sh.uniforms.wallRope={value:rope},sh.vertexShader='uniform sampler2D wallField; uniform float wallRope; varying float wallDist;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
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
      // 繩後那一段不往外鼓，崖唇再收進去，攀繩的人和崖面保持距離
      float calm=1.-.85*(1.-smoothstep(4.,13.,abs(q.x-wallRope)))*smoothstep(40.,58.,q.y);
      fold=fold*calm-1.7*(1.-smoothstep(2.,10.,abs(q.x-wallRope)))*smoothstep(58.,68.,q.y);dfold*=calm;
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
    // 兩級使用相同貼圖、同一組像素遮罩。遠模先補滿、近模才退，中間兩級並存：
    // 兩級輪廓不同，若剛好互補，凸出來的那一級會變成網點，看穿到後面。
    sh.fragmentShader='varying float wallDist;\n'+sh.fragmentShader.replace('#include <clipping_planes_fragment>',`
      #include <clipping_planes_fragment>
      float rankCW=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      if(rankCW ${near?'< smoothstep(36.,44.,wallDist)':'>= smoothstep(28.,36.,wallDist)'} || rankCW< smoothstep(280.,340.,wallDist))discard;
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
  return {slots,paths,inside:inside({data,width,height},paths.slice(world.ropes.length)),...draw(T,scene,camera,slots,models,field,world)}
}

// 攀繩時鏡頭不能鑽進岩塊。用和著色器同一條崖面式子判斷，外緣多留一塊岩石厚
function inside({data,width,height},paths){
  return (x,y,z)=>{
    if(x<282||x>784)return false
    const i=Math.max(0,Math.min(width-1,Math.round((x-270)*2))),j=Math.max(0,Math.min(height-1,Math.round(z*2))),p=4*(j*width+i)
    if(z>data[p+3]/2+1||reserved(x,y,0,paths))return false
    const X=x-600,ss=(a,b,t)=>{t=Math.max(0,Math.min(1,(t-a)/(b-a)));return t*t*(3-2*t)}
    const fold=(2.3*(.5+.5*Math.sin(X*.113+Math.sin(z*.055+X*.021)*1.4))+3.1*(.5+.5*Math.sin(X*.047+1.7+z*.018)))*ss(20,36,z)
    return y>850+(data[p]*256+data[p+1])/512-1.05-ropeFold(fold,x,z)-2.6
  }
}

// 近遠兩級、左右鏡像共四批，每幀依視野與距離重排
function draw(T,scene,camera,slots,models,field,world){
  for(const s of slots){
    s.foot=cliffFoot(s,world)
    s.bounds.radius=Math.max(s.bounds.radius,s.foot[2])
  }
  const batches=[]
  for(const [level,{g}] of models.entries()){
    const material=wallMaterial(models[0].m,field,level===0,world.rock,field&&world.ropes?.length?(world.ropes[0].a[0]+world.ropes[0].b[0])/2-600:undefined)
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

// 葛雷高地下到界門谷的山路，12-26 把溝底順成緩坡。下面是改之前的地面高（毫米，2.5 公尺一格），
// 只給 valleyPlan 用：岩塊照舊地形取位，亂數順序不變，其他地方的岩壁一塊都不會移位
const BEFORE={x:314,y:377,w:27,mm:[
  35875,28442,22067,17173,14083,13022,13393,13718,13951,14108,14215,14297,14372,14446,14511,14512,14400,14168,13828,13409,12951,12498,12084,11727,11431,11184,10969,
  57818,53182,47233,40639,33976,27739,22345,21294,20271,19300,18413,17642,17000,16485,16073,15679,15231,14715,14138,13524,12914,12353,11874,11486,11184,10949,10755,
  59028,57564,56173,54812,52549,48422,43097,40920,38702,36485,34319,32250,30305,28495,26804,25082,23239,21336,19437,17618,15951,14502,13307,12374,11678,11173,10804,
  59317,57811,56356,54919,53460,51937,50322,48603,46793,44916,43005,41092,39192,37270,35321,33144,30630,27909,25112,22371,19807,17519,15572,13988,12753,11821,11135,
  59700,58140,56589,55039,53470,51866,50210,48497,46728,44913,43065,41196,39315,37421,35509,33371,30893,28209,25450,22741,20192,17892,15901,14244,12917,11890,11120,
  60141,58522,56864,55179,53482,51779,50072,48361,46636,44889,43109,41286,39413,37489,35488,33302,30748,28014,25240,22548,20034,17769,15799,14144,12803,11756,10970,
  60588,58920,57159,55345,53519,51714,49951,48230,46538,44845,43119,41330,39458,37500,35230,32858,30564,27801,25030,22371,19905,17685,15742,14091,12735,11666,10863,
  60991,59290,57453,55537,53604,51709,49885,48139,46450,44779,43077,41300,39420,37432,34863,31675,29223,27381,24846,22229,19812,17634,15716,14069,12701,11614,10797,
  61355,59649,57778,55807,53809,51848,49966,48176,46457,44766,43049,41258,39362,37356,34654,30589,26983,24981,23951,22213,19832,17681,15774,14124,12742,11634,10798,
  63081,61487,59711,57816,55877,53961,52116,50357,48668,47011,45334,43592,41754,39816,37131,32655,27394,23716,22489,22616,22100,19958,17855,15980,14316,12852,11661,
  66441,65101,63572,61908,60174,58431,56723,55073,53474,51901,50318,48689,46991,45219,42590,37795,31686,25340,21320,21057,22883,24111,22700,20421,18230,16034,14065,
  70874,69905,68761,67470,66070,64601,63098,61586,60079,58580,57083,55579,54061,52526,50001,44819,37865,30309,23131,18200,18942,23126,26968,27438,24784,21654,18567,
  75828,75315,74663,73858,72894,71774,70513,69140,67696,66225,64770,63365,62030,60768,58388,52825,44992,36142,27417,19771,14159,15623,22752,29900,32926,29952,25513,
  80800,80774,80662,80398,79921,79186,78183,76942,75531,74046,72588,71245,70070,69075,66857,60943,52299,42215,31961,22697,15381,10705,12314,21619,31638,36836,34690,
  85344,85769,86159,86404,86388,86023,85271,84162,82787,81287,79815,78507,77451,76670,74965,68677,59008,47865,36266,25530,16832,11120,9097,10090,18909,30300,37274,
  89058,89822,90583,91203,91535,91463,90933,89970,88676,87212,85762,84489,83503,82839,81918,77283,66467,52423,39790,27904,18080,11487,9101,9106,9111,14800,25727,
  91542,92467,93387,94165,94658,94750,94385,93583,92438,91098,89739,88519,87552,86883,86450,84595,77102,61985,43205,29436,18918,11743,9104,9109,9114,9119,11016,
  92364,93233,94057,94735,95160,95250,94965,94315,93368,92228,91022,89872,88872,88073,87481,87057,84854,75504,57328,34941,19145,11826,9108,9113,9118,9123,9128,
  92218,92889,93455,93868,94083,94069,93810,93312,92600,91718,90720,89669,88627,87647,86772,86032,85440,83979,74585,55288,31097,12806,9111,9116,9121,9126,9131,
  92053,92490,92762,92877,92857,92726,92496,92166,91719,91132,90386,89476,88427,87293,86154,85103,84233,83614,83218,76070,57580,33223,14063,9120,9125,9130,9135,
  91785,91983,91971,91809,91575,91338,91134,90955,90749,90435,89928,89171,88151,86921,85587,84295,83201,82433,82064,82095,79030,63357,40716,20351,9454,9133,9138,
  91349,91328,91085,90713,90322,90009,89823,89750,89714,89598,89276,88654,87697,86450,85034,83623,82406,81544,81138,81198,81648,81764,70837,50525,27950,12072,9142]}
export function before(gridH){
  const {x,y,w,mm}=BEFORE,rows=mm.length/w
  // 不是這張地圖（測試用的假地形）就原樣交回
  if(Math.abs(gridH(785,1005)-81)>9)return gridH
  const at=(i,j)=>i>=x&&j>=y&&i<x+w&&j<y+rows?mm[(j-y)*w+i-x]/1000:gridH(i*2.5,j*2.5)
  return (X,Y)=>{
    const i=Math.floor(X/2.5),j=Math.floor(Y/2.5)
    if(i<x-1||j<y-1||i>=x+w||j>=y+rows)return gridH(X,Y)
    const u=X/2.5-i,v=Y/2.5-j
    return (at(i,j)*(1-u)+at(i+1,j)*u)*(1-v)+(at(i,j+1)*(1-u)+at(i+1,j+1)*u)*v
  }
}

// 界門谷兩側的高牆：由下往上逐層找出山壁的位置與斜度，岩塊跟著往後仰，一塊疊一塊鋪滿
export function valleyPlan(world) {
  const gridH=before(world.gridH)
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
  // PASSFIX 12-26 山路兩側：凸進路面的往山裡推，路外（下坡側）頂端冒過路面、會看到空心背面的往下沉，0 是拿掉（被新岩塊完全擋住的也拿掉，面數才不增加）。
  // 編號是上面排完的順序，數字是 X、Y、高度各移幾公尺
  const passFix={
    139:0, 156:[0,0,-5.12], 166:[0,0,-7.6], 175:0, 192:[-0.7,1.44,0], 196:0, 200:[0,0,-0.31], 213:0,
    225:[0,0,-6.44], 226:[-0.6,1.04,0], 229:[0,0,-6.2], 237:0, 251:0, 253:[-0.42,0.68,0], 266:0, 274:0, 282:0,
    284:0, 285:0, 286:0, 287:0, 289:0, 290:0, 292:0, 293:0, 295:0, 298:0, 300:0, 301:0, 302:0, 304:0, 305:0,
    308:0, 309:0, 310:0, 311:0, 313:0, 315:0, 316:0, 320:0, 330:0, 333:0, 335:[-0.65,0.46,0], 337:[-0.32,0.24,0],
    338:[-0.36,0.18,0], 339:[-0.62,0.51,0], 340:[-1.17,0.26,0], 342:[0,0,-2.19], 343:[-0.29,0.27,0],
    344:[-0.67,0.44,0], 345:0, 346:[-0.6,0.53,0], 348:[-1.11,1.15,0], 349:0, 351:[-0.51,0.62,0],
    352:[-0.79,0.9,0], 353:0, 354:[-0.95,1.29,0], 355:0, 356:[-0.71,0.97,0], 358:[-0.43,0.68,0],
    359:[-0.62,1.03,0], 360:0, 361:[-1.81,0.85,0], 362:[-1.52,1.86,0], 363:0, 369:[-0.23,0.77,0]
  }
  if(gridH!==world.gridH)for(let i=slots.length-1;i>=0;i--){
    const f=passFix[i],s=slots[i]
    if(f===0)slots.splice(i,1)
    else if(f){s.x+=f[0];s.y+=f[1];s.z+=f[2]}
  }
  // PASSADD 新路面兩側貼一層岩塊，蓋住地形一格一格的尖面：x,y,z,朝向,寬,高,深,後仰,鏡像,深淺
  if(gridH!==world.gridH)for(const [x,y,z,yaw,w,h,depth,lean,mirror,tint] of [
      [839.76,972.5,22.91,-2.22,7.26,7.74,2.1,0.2,0,0.36],
      [842.59,976.03,19.83,-2.25,8.12,7.08,2.1,0.2,0,0.06],
      [845.58,979.33,16.81,-2.32,8.12,6.98,2.1,0.27,1,0.22],
      [848.94,982.5,13.88,-2.34,7.41,7.03,2.1,0.2,1,-0.16],
      [852.07,984.97,11.66,-2.39,7.11,6.93,2.1,0.2,0,0.36],
      [841.81,973.8,26.66,-2.23,9.02,8.48,2.8,0.22,0,0.2],
      [844.62,977.2,23.61,-2.29,8.38,8.93,2.8,0.18,0,0.14],
      [847.93,980.32,20.63,-2.29,8.44,9.08,2.8,0.17,1,0.38],
      [851.31,983.08,17.75,-2.3,8.89,8.43,2.8,0.19,1,-0.2],
      [854.44,984.98,16.78,-2.53,8.26,9.35,2.8,0.22,1,0.21],
      [846.65,978.38,28.11,-2.25,9.18,9.21,3.2,0.15,0,0.11],
      [850.31,981.28,25.18,-2.28,9.13,9.93,3.2,0.16,0,0.13],
      [853.54,983.28,22.96,-2.41,9.26,9.81,3.2,0.21,0,0.24],
      [821.41,967.55,34.88,0.6,8.12,8.1,2.1,0.23,0,0.33],
      [825.22,969.74,31.64,0.6,7.75,7.03,2.1,0.12,0,-0.24],
      [828.33,972.5,28.42,0.75,7.18,7.15,2.1,0.33,0,-0.27],
      [830.94,975.2,25.23,0.88,8.03,7.49,2.1,0.3,1,-0.29],
      [833.74,978.85,22.1,0.85,7.78,7,2.1,0.34,1,-0.47],
      [835.63,983.44,19.03,0.92,7.64,6.94,2.1,0.45,1,0.08],
      [838.25,987.45,16.04,0.82,8.02,7.31,2.1,0.12,1,0.23],
      [842.54,989.86,13.14,0.86,7.74,7,2.1,0.12,1,0.26],
      [846.8,993.08,11.52,0.69,7.77,6.93,2.1,0.22,0,0.05],
      [822.82,969.16,38.56,0.65,7.97,9.29,2.8,0.2,1,-0.45],
      [826.65,971.71,35.33,0.61,8.25,9.54,2.8,0.22,1,0.36],
      [829.42,973.91,32.12,0.8,8.28,8.7,2.8,0.18,0,0.32],
      [831.99,977.3,28.96,0.94,8.29,9.03,2.8,0.17,1,0.5],
      [833.96,981.68,25.86,0.9,9.18,9.3,2.8,0.28,0,0.3],
      [836.33,986.03,22.82,0.83,8.89,8.3,2.8,0.17,0,0.23],
      [839.79,989.16,19.87,0.88,8.65,8.49,2.8,0.12,0,0.07],
      [844.21,992,17.22,0.78,8.98,8.77,2.8,0.12,0,-0.18],
      [820.69,968.68,46.18,0.53,9.91,10.01,3.2,0.16,0,-0.07],
      [824.34,971,42.94,0.65,9.08,9.98,3.2,0.16,1,-0.37],
      [827.52,973.43,39.72,0.75,9.54,10.69,3.2,0.15,1,0.17],
      [829.9,976.03,36.53,0.93,9.01,10.14,3.2,0.15,1,0.39],
      [832.23,980.06,33.4,0.86,9.31,10.35,3.2,0.22,1,0.47],
      [834.23,984.62,30.33,0.88,9.61,9.92,3.2,0.11,0,-0.38],
      [837.56,988.07,27.34,0.89,9.34,10.2,3.2,0.07,0,0.06],
      [841.56,990.76,24.44,0.87,9.66,10.16,3.2,0.1,1,0.42],
      [846.08,993.96,22.82,0.65,9.2,10.46,3.2,0.13,1,0.19],
      [800.69,963.33,50.94,0.17,8.12,6.92,2.1,0.55,0,0.2],
      [806.73,963.55,46.83,0.22,7.85,7.17,2.1,0.51,0,-0.35],
      [812.39,964.62,42.64,0.24,7.51,8.01,2.1,0.32,0,-0.28]
  ])slots.push({side:0,row:11,x,y,z,yaw,w,h,depth,lean,turn:0,mirror:!!mirror,tint})
  // 腳要讓開的是順過的新路
  if(gridH!==world.gridH){
    const P=[[785,954.8],[810,959.5],[822,962.5],[832,969.5],[840,979.5],[848,988.5],[876,1009.5]];marks.length=0
    for(let i=1;i<P.length;i++)for(let k=0;k<12;k++){
      const x=P[i-1][0]+(P[i][0]-P[i-1][0])*k/12,y=P[i-1][1]+(P[i][1]-P[i-1][1])*k/12
      marks.push([x,y,world.gridH(x,y)])
    }
  }
  // 12-26 製作人：界門兩側到岩壁之間沒封，走過去會看到地圖切平的邊。用同一種岩塊把門框兩邊接到谷壁；碰撞在 index.html 的 SOLID.GW。排在最後，不動前面的亂數
  let n=0
  for(const side of [-1,1])for(let row=0;row<4;row++)for(let k=0;k<4;k++,n++){
    slots.push({side:0,row:12,x:925+side*([33.5,43,52.5,62][k]+(row%2?-1.5:1.5)),y:1090.5-[0,.8,2.6,5][k]+row+(n*7%5-2)*.25,
      z:14.2+row*10.4+(n*3%4-1.5)*.4,yaw:-side*[.04,.12,.3,.5][k],w:14.8+n%3*.6,h:15.6+n%4*.5,depth:5.2+n%3*.4,lean:.07,turn:0,mirror:n%2===0,tint:n*37%10/10-.5})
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
