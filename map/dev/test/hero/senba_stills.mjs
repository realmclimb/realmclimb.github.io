// 四個美術定格，只供正式客戶端 QA 手動掛載。沒有更新迴圈或戰鬥事件。
export function senbaStills(T,d,boar,phase,grade=4,artbook=null){
 const group=new T.Group(),v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
 group.name='senba-study'
 d.scene.add(group)
 let seed=73471
 const random=()=>((seed=seed*16807%2147483647)/2147483647),tau=2*Math.PI
 // 反射相機也會繪製場景，紙面必須以主鏡的朝向為準。
 const camera=new T.PerspectiveCamera()
 const world=([x,y,h])=>v(x-600,h,550-y)
 camera.position.copy(world(d.shot.p));camera.lookAt(world(d.shot.t))
 const hero=d.hero.position.clone(),foe=boar.g.position.clone()
 const right=v(1).applyQuaternion(camera.quaternion),far=v(right.z,0,-right.x).normalize()
 const at=(p,x,y,z=0)=>p.clone().addScaledVector(right,x).addScaledVector(far,z).add(v(0,y))
 const textures=new Map()
 function art(key,w,h,paint){
  if(textures.has(key))return textures.get(key)
  const a=document.createElement('canvas');a.width=w;a.height=h
  const c=a.getContext('2d');c.lineJoin='round';c.lineCap='round'
  paint(c,w,h)
  const tex=new T.CanvasTexture(a)
  artbook?.set(key,a)
  tex.anisotropy=4
  textures.set(key,tex);return tex
 }
 function tile(tex,p,w,h,z=0,alpha=1,order=12,ground=false,light=false){
  const mat=new T.MeshBasicMaterial({map:tex,side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false,opacity:alpha,
   blending:light?T.AdditiveBlending:T.NormalBlending})
  const m=new T.Mesh(new T.PlaneGeometry(w,h),mat)
  m.position.copy(p);m.renderOrder=order
  if(ground)m.rotation.x=-Math.PI/2
  else m.quaternion.copy(camera.quaternion)
  m.rotateZ(z);group.add(m);return m
 }
 function mist(p,w,h,k,ground=false,color='255,155,37',dark=false){
  const tex=art(color+dark,192,192,c=>{
   const g=c.createRadialGradient(96,96,0,96,96,96)
   for(const [t,a] of (dark?[[0,1],[.55,.98],[.83,.55],[1,0]]:[[0,1],[.14,.6],[.48,.17],[1,0]]))g.addColorStop(t,'rgba('+color+','+a+')')
   c.fillStyle=g;c.fillRect(0,0,192,192)
  })
  return tile(tex,p,w,h,0,k,dark?3:8,ground,!dark)
 }
 function sheet(c,points,col,line='#ef9b2b',px=1.4){
  c.beginPath()
  points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y))
  c.closePath()
  c.fillStyle=col;c.fill()
  if(px){c.lineWidth=px;c.strokeStyle=line;c.stroke()}
 }
 function wash(c,from,to,a,b){
  const g=c.createLinearGradient(...from,...to)
  g.addColorStop(0,a);g.addColorStop(1,b);return g
 }
 function crane(p,w,flip=false,tilt=0,big=false,fold=0){
  const tex=art('ori'+fold+big,1024,640,c=>{
   if(big){
    // 以正面展翼的肩線為準。外側長飛羽、較短內翼與翻折的紙背分層。
    const edge='#d9a046',lit='#fff3bf',shade='#968889'
    c.scale(4,4)
    c.lineJoin='round'
    for(const side of [1,-1]){
     c.save()
     c.translate(128,0);c.scale(side,1)
     const shoulder=[7,101],tip=[125,15],elbow=[54,39]
     sheet(c,[shoulder,[19,69],elbow,tip,[100,62],[65,85],[36,105]],wash(c,tip,shoulder,'#fffef7','#ded7cb'),edge,1.4)
     sheet(c,[[19,69],elbow,tip,[74,47]],'#fffdf9',edge,1)
     sheet(c,[tip,[100,62],[74,47]],'#d0c9c2',edge,.8)
     sheet(c,[shoulder,[74,47],tip,[84,69]],'#fffcf1',edge,.94)
     sheet(c,[shoulder,[84,69],[108,56],[77,89],[33,103]],'#eee9df',edge,1.2)
     sheet(c,[shoulder,[108,56],[69,74]],'#fffef9',edge,1)
     sheet(c,[shoulder,[77,89],[90,80],[50,106]],'#fff8e4',edge,1.1)
     sheet(c,[[16,106],[50,106],[90,80],[46,95]],'#b9b1b0',edge,.75)
     sheet(c,[[20,67],[42,48],shoulder],shade,edge,.82)
     sheet(c,[shoulder,[20,67],[56,44]],'#fffefa',edge,.89)
     sheet(c,[shoulder,[84,69],[36,90]],lit,edge,.42)
     c.restore()
    }
    // 摺尾向下斜展，頸部保留白色主面與窄灰側面。
    sheet(c,[[117,104],[79,150],[127,128],[143,113]],'#faf7f3',edge,1.3)
    sheet(c,[[79,150],[119,111],[128,116]],'#c5bcb4',edge,.8)
    sheet(c,[[122,114],[105,157],[143,119]],'#fffdf5',edge,1)
    sheet(c,[[111,96],[136,85],[152,102],[130,132],[103,108]],'#f6f1e8',edge,1.5)
    sheet(c,[[103,108],[139,107],[130,132]],'#cfc5be',edge,.94)
    sheet(c,[[130,132],[139,107],[152,102]],'#fffef8',edge,.89)
    sheet(c,[[122,100],[116,55],[123,21],[131,10],[141,14],[157,26],[134,21],[127,53],[141,98],[138,109]],'#fffef8',edge,1.2)
    sheet(c,[[122,100],[116,55],[123,21],[121,54],[135,104]],'#b2aeb2',edge,.61)
    sheet(c,[[134,20],[140,16],[157,26]],'#c99547',edge,.56)
    c.fillStyle='#5a4145';c.beginPath();c.arc(132,15.6,1.65,0,tau);c.fill()
    return
   }
   c.translate(0,100);c.scale(4,3.65)
   const A=[126,119],L=[6,big?-7:13+fold*31],R=[246,big?-7:18-fold*10],N=[big?134:146,-18],B=[big?162:186,8],Q=[big?111:124,-4]
   const gold='#e2a33b',sun='#fff7b3',brown='#b96116'
   c.shadowColor='#ffd86b';c.shadowBlur=14
   if(!big)sheet(c,[[45,137],[90,90],A],'#ffe39f',gold,2)
   if(!big)sheet(c,[[45,137],[100,106],A],'#fff8dc',gold,.95)
   if(big){
    sheet(c,[A,[108,62],Q,N,B,[134,1],[142,62]],'#fcf7ee',gold,2)
    sheet(c,[A,[112,5],[128,-10]],'#bdbac4',gold,1)
    sheet(c,[N,B,[133,-1]],'#9c531e',brown,1)
   }else{
   sheet(c,[A,[102,88],Q,N,B,[147,-4],[134,103]],'#fffef7',gold,2.4)
   sheet(c,[N,[147,-4],B],'#fbb34b',brown,.85)
   sheet(c,[Q,[101,92],A,N],'#fffdf1',gold,1.2)
   sheet(c,[[104,87],[126,-2],[120,101]],'#ffe6a8',gold,1)
   }
   c.shadowBlur=0
   // 翼面內折，先琥珀色紙背，再白色折面、淡金水紋與細亮邊。
   for(const [tip,crease,ridge,base] of [[L,[76,84],[81,48],[106,107]],[R,big?[176,84]:[189,93],big?[171,48]:[166,52],big?[146,107]:[142,110]]]){
    sheet(c,[A,crease,tip,ridge],wash(c,tip,A,'#dedce1','#92858a'),brown,2.2)
    sheet(c,[tip,crease,base], '#d6c5ad',gold,1.7)
    sheet(c,[tip,ridge,A],wash(c,ridge,A,'#fffefa','#b3a5a2'),gold,3.8)
    sheet(c,[tip,[ridge[0],ridge[1]+13],A],wash(c,tip,A,'#fffefa','#d2cacc'),'#eabe5d',1.6)
    sheet(c,[tip,crease,A], 'rgba(110,90,86,.32)',sun,.94)
    c.strokeStyle='#ffe5a4';c.lineWidth=1
    c.beginPath();c.moveTo(...A);c.quadraticCurveTo(ridge[0],ridge[1]-1,tip[0]*.72+ridge[0]*.28,tip[1]*.72+ridge[1]*.28);c.stroke()
    c.strokeStyle='#fffde3';c.lineWidth=1.32
    c.beginPath();c.moveTo(...ridge);c.lineTo(...tip);c.lineTo(...crease);c.stroke()
   }
   sheet(c,[A,[109,100],[125,104],[146,96]],'#fff7c5',gold,1.1)
   c.strokeStyle='#edbe68';c.lineWidth=1.24
   for(const [x,y,r] of [[72,64,.71],[179,61,-.67]]){
    c.save();c.translate(x,y);c.rotate(r);c.scale(1,.33)
    c.beginPath();c.moveTo(-25,0);c.bezierCurveTo(8,-6,-2,19,11,6);c.bezierCurveTo(19,-1,1,-14,-2,2);c.stroke();c.restore()
   }
   c.fillStyle=brown;c.beginPath();c.arc(big?130:143,-9,3,0,tau);c.fill()
  })
  const m=tile(tex,p,w,w*.625,tilt,1,18)
  m.material.color.setScalar(big?.8:.69)
  // 紙面保持冷灰，金色僅留在邊緣。
  if(flip)m.scale.x=-1
  mist(at(p,0,-.12*w),w*.97,w*.41,big?.4:.13)
 }
 function mail(p,w,angle,open=false,flip=false){
  const tex=art(open?'open':'closed',640,640,c=>{
   c.scale(4,4);c.shadowBlur=6;c.shadowColor='#f59324'
   if(open){
    sheet(c,[[10,70],[80,9],[149,70]],'#ffc064')
    sheet(c,[[32,85],[28,12],[120,6],[131,83]],'#ffedbf','#c8711b',3)
    for(let i=0;i<6;i++){
     c.lineWidth=2;c.strokeStyle='#d49242';c.beginPath()
     for(let j=0;j<12;j++)c.lineTo(43+5*j,24+i*7+random()*6-j*.4)
     c.stroke()
    }
   }
   const top=open?68:35
   sheet(c,[[9,top],[151,top],[151,123],[9,123]],'#ffdc97','#c96c16',2)
   c.shadowBlur=0
   sheet(c,[[9,top],[9,123],[80,87],[151,123],[151,top],[80,99]],'#fff7da')
   sheet(c,[[9,123],[80,80],[151,123]],'#ffedbd')
   if(!open)sheet(c,[[9,top],[151,top],[80,93]],'#fffcdf')
   const y=open?84:86
   for(const [r,col] of [[14,'#b14413'],[11,'#ff8f29'],[9,'#ba401c']]){
    c.beginPath();c.arc(80,y,r,0,tau);c.fillStyle=col;c.fill()
   }
   sheet(c,[[75,y],[81,y-6],[84,y+3],[78,y+5]],'#ffd265')
  })
  const m=tile(tex,p,w,w,angle,1,17)
  m.material.color.setScalar(open?.49:.6)
  if(open||flip)m.renderOrder=23
  if(flip)m.rotateY(-.15)
 }
 // 貼合石板起伏；深度測試只讓地表顯出染色。
 const floor=p=>d.gridH(p.x+600,550-p.z)+.084
 function lay(m){
  const {width:w,height:h}=m.geometry.parameters
  m.geometry.dispose();m.geometry=new T.PlaneGeometry(w,h,48,48)
  const a=m.geometry.attributes.position
  for(let i=0;i<a.count;i++){
   const p=v().fromBufferAttribute(a,i).applyQuaternion(m.quaternion).add(m.position)
   a.setZ(i,floor(p)-m.position.y)
  }
 }
 const burst=phase===3,mid=hero.clone().lerp(foe,.48)
 const center=burst?foe:mid
 lay(mist(center,10.4,10.4,burst?.59:.53,true,'36,29,40',true))
 if(burst){
  // 背景暗幕在兩個角色後方，保留深度遮擋。
  const back=art('eve',8,8,c=>{c.fillStyle='#21192d';c.fillRect(0,0,8,8)})
  tile(back,at(foe,0,1,1.35),23,18,0,.46,2)
 }
 // 沿筆勢的法向擠出筆腹、飛白和羽化亮暈。
 function stroke(path,width,k=1,ground=false,soft=false){
  const n=56,pts=[],axis=[]
  for(let j=0;j<=n;j++){
   const p=path(j/n)
   if(ground)p.y=floor(p)+.014
   pts.push(p)
  }
  const normal=ground?v(0,1):v(0,0,1).applyQuaternion(camera.quaternion)
  for(let j=0;j<=n;j++)axis.push(pts[Math.min(n,j+1)].clone().sub(pts[Math.max(0,j-1)]).cross(normal).normalize())
  const data=[],rgba=[],idx=[]
  function strip(l,r,ink,alpha,beta=alpha){
   const first=data.length/3
   for(let j=0;j<=n;j++){
    const t=j/n,b=Math.sin(Math.PI*t)**.68
    const pressure=(1-Math.exp(-32*t))*(1-t)**.81*(1+.16*Math.sin(t*11))
    for(const edge of [l,r]){
     const offset=edge(t,b,pressure)*width
     const p=pts[j].clone().addScaledVector(axis[j],offset)
     if(ground)p.y=floor(p)+.016
     data.push(p.x,p.y,p.z)
     rgba.push(ink[0],ink[1],ink[2],(edge===l?alpha:beta)*k*Math.min(1,b*3))
    }
    const i=first+2*j
    if(j)idx.push(i-2,i-1,i,i,i-1,i+1)
   }
  }
  const amber=[.83,.28,.038],gold=[1,.56,.106],white=[1,.958,.812]
  for(const a of [-1,1]){
   strip(()=>0,(t,b)=>a*2.5*b,gold,.25,0)
   strip(()=>0,(t,b)=>a*1.3*b,gold,.42,0)
  }
  strip((t,b,w)=>-w*.56,(t,b,w)=>w*.76,amber,.83)
  strip((t,b,w)=>-w*.51,(t,b,w)=>w*.67,gold,.98)
  strip((t,b,w)=>-w*.43,(t,b,w)=>w*.38,white,1)
  if(!soft){
   for(let i=0;i<(grade>1?2:1);i++){
    const a=i?-.74:.78,j=random()*9
    const side=(t,b,w)=>b*(a+.13*Math.sin(t*9+j))
    strip(side,(t,b,w)=>side(t,b,w)+w*(.08+.13*Math.cos(t*21+j)),i%2?gold:white,.95)
   }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(data,3))
  g.setAttribute('color',new T.Float32BufferAttribute(rgba,4));g.setIndex(idx)
  const mat=new T.ShaderMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,
   vertexShader:'attribute vec4 color; varying vec4 tint; void main(){tint=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:'varying vec4 tint;void main(){gl_FragColor=tint;}'})
  const m=new T.Mesh(g,mat);m.renderOrder=ground?6:11;group.add(m)
 }
 function brushRing(p,r,width,count,shift,k){
  for(let i=0;i<count;i++){
   const a=shift+tau*i/count
   const arc=(.73+random()*.24)*tau/count
   const polar=(x,off)=>at(p,(r+off)*Math.cos(x),0,(r+off)*Math.sin(x)*(burst?.69:.59))
   stroke(t=>polar(a+t*arc,width*(Math.sin(t*5+i)*.53+t-.5)),width*(.76+.76*random()),k,true)
   for(let j=0;j<(grade>1?2:1);j++){
    const b=a+(.14+.23*j)*arc,u=j?1:-1
    stroke(t=>polar(b+t*arc*.74,width*u*(.16+2.16*t*t+.33*Math.sin(t*6))),width*.57,k,true)
   }
  }
 }
 if(phase!==1||grade===0)brushRing(center,burst?3.89:3.62,burst?.203:phase===0?.175:.074,17,.9,phase===2?.7:1)
 if(burst)brushRing(center,3.28,.121,14,.35,.96)
 if(!phase){
  for(const [x,z,r,a] of [[-.94,-.97,.79,1.1],[.14,.31,.72,.36],[-1.63,-.41,.53,2.06],[.39,-1.43,.41,1.89]]){
   stroke(t=>at(mid,x+r*Math.cos(a+t*4.37)+t*.56,0,z+.67*r*Math.sin(a+t*4.37)),.118,1,true)
   stroke(t=>at(mid,x-.85+1.54*t,0,z+.27*Math.sin(t*5+a)),.072,.85,true)
  }
 }
 const rain=art('rain',64,512,c=>{
  for(const [w,col] of [[21,'91,144,251'],[6,'89,163,255'],[2.8,'148,210,255']]){
   const g=c.createLinearGradient(0,0,0,504)
   g.addColorStop(0,'rgba('+col+',0)');g.addColorStop(.98,'rgba('+col+','+(w>10?.15:.94)+')')
   c.fillStyle=g;c.fillRect(32-w/2,0,w,501)
  }
  c.fillStyle='#bfedff';c.beginPath();c.arc(32,498,5,0,tau);c.fill()
 })
 if(phase===0||burst)for(let i=0;i<(grade>1?36:16);i++){
  const a=random()*tau,r=1.5+1.94*random(),h=1.09+random()*1.44
  const q=at(center,Math.cos(a)*r,h*.5+.04+random()*.26,Math.sin(a)*r)
  tile(rain,q,.172,h,0,.42+.36*random(),10)
 }
 const bones={}
 d.hero.traverse(o=>{if(o.isBone)bones[o.name.replace('mixamorig','')]=o})
 const saved=[]
 function point(b,end,dir){
  const src=end.getWorldPosition(v()).sub(b.getWorldPosition(v())).normalize()
  saved.push([b,b.quaternion.clone()])
  const turn=new T.Quaternion().setFromUnitVectors(src,dir.normalize())
  const parent=b.parent.getWorldQuaternion(new T.Quaternion())
  b.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent))
  b.updateMatrixWorld(true)
 }
 const hands=[]
 for(const side of ['Left','Right']){
  const sign=side==='Left'?-1:1
  const a=bones[side+'Arm'],f=bones[side+'ForeArm'],h=bones[side+'Hand']
  const out=phase===3,send=phase===2&&sign===-1
  if(phase===2&&!send)continue
  point(a,f,out?v(sign*.46,-.19,sign*.82):send?v(-.5,.08,-1):v(sign*.11,-.78,-.72))
  point(f,h,out?v(sign*.46,.37,sign*.82):send?v(-.32,.42,-1):v(-sign*.54,.28,-1))
  hands.push(h.getWorldPosition(v()))
 }
 if(phase<2){
  const p=hands[0].clone().lerp(hands[1],.5).add(v(-.064,.052,-.093))
  mail(p,.799,-.069,phase===0,true)
  mist(at(p,.025,.18,-.16),1.47,1.31,.48)
  mist(at(p,0,.165,-.21),.73,.54,.36)
  mist(at(hero,-.16,1.06,-.27),.87,1.1,.32,false,'255,153,50')
  lay(mist(at(hero,-.22,0),2.6,1.53,1,true,'255,182,73'))
 }
 const spark=(p,size,k)=>{
  const tex=art('glint',256,256,c=>{
   c.translate(128,128)
   for(let i=0;i<4;i++){
    sheet(c,[[-4,0],[0,-126],[4,0],[0,126]],i%2?'#fff2b5':'white','#ffcd5f',1)
    c.rotate(Math.PI/4);c.scale(.76,.76)
   }
  })
  tile(tex,p,size,size,random(),k,22)
 }
 if(phase===1){
  const hub=hero.clone();const loop=(a,r,up)=>at(hub,Math.cos(a)*r,up+.19*Math.cos(a+.9)+.08*Math.sin(2*a),Math.sin(a)*r*.71)
  for(let i=0;i<12;i++){
   const a=tau*i/12-.63,up=1.27+Math.sin(a)*.81+.13*Math.cos(4*a)
   const p=loop(a,1.53,up)
   const w=.78+.12*Math.cos(a*3)+.12*(i%2)
   crane(p,w,Math.sin(a)>0,.18*Math.cos(a*2)-.08,false,i%2)
   stroke(t=>loop(a-1.16*(1-t),1.53+.09*(1-t),up-.14*(1-t)),.042,.94,false,true)
   if(grade>1)stroke(t=>loop(a-.72*(1-t),1.49-.2*(1-t),up-.14*(1-t)+.09*Math.sin(t*4)),.013,.72,false,true)
  }
 }
 if(phase===2){
  const p=at(foe,.36,.71,-.67),from=at(hero,.51,1.63)
  for(let i=0;i<3;i++)stroke(t=>p.clone().lerp(from,t).add(v(0,.24*Math.sin(4*t+i*.61)+.23*i*t,0)),[.188,.122,.084][i],.98,false,true)
  crane(at(p,.99,.37,-.04),1.82,true,.24)
  for(let i=0;i<3;i++){
   stroke(t=>at(foe,-.52+i*.37+.24*t*t,1.31+t*.54,-.21),.128)
  }
  for(let j=0;j<12;j++){
   const a=j*tau/12,l=.31+random()*.62
   stroke(t=>at(p,Math.cos(a)*t*l,Math.sin(a)*t*l,-.1),j%3?.035:.095,1,false,true)
  }
  mist(p,1.3,1.3,1)
  mist(p,.52,.34,1,false,'255,251,235');spark(at(p,0,0,-.15),1.68,1)
 }
 if(burst){
  const f=at(foe,.62,.015,.59)
  for(let i=0;i<(grade>1?36:14);i++){
   const x=(random()-.36)*6,h=1+3.6*random()
   stroke(t=>at(f,x*t,h*t,.2),i%3?.029:.108,random()*.6+.33,false,true)
  }
  for(const [w,h,k] of [[3,4,.42],[1.7,4,.48],[.76,3,.79],[2.5,.59,.76]])
   mist(at(f,0,h*.25),w,h,k)
  lay(mist(foe,4.6,4.2,.89,true))
  const core=at(foe,1.08,.094,-.08)
  mist(core,2.55,.89,1,false,'255,201,110')
  mist(core,.91,.52,1,false,'255,251,218')
  spark(core,1.06,1)
  const hot=art('flare',512,512,c=>{
   c.translate(256,256)
   for(let i=0;i<33;i++){
    const w=2+8*random(),r=102+random()*145
    sheet(c,[[-w,0],[0,-r],[w,0]],'#ffffd8','#fff3a3',0)
    c.rotate(2.39996)
   }
   const g=c.createRadialGradient(0,0,8,0,0,178)
   g.addColorStop(0,'#ffffff');g.addColorStop(.32,'#fffde3');g.addColorStop(1,'#ffd67000')
   c.fillStyle=g;c.fillRect(-192,-192,384,384)
  })
  tile(hot,core,1.72,1.02,.12,1,17)
  mist(at(core,0,.26,-.1),2.06,1.52,.59,false,'255,193,94').renderOrder=19
  for(let i=0;i<23;i++){
   const x=random()*2.81-.78,h=.14+random()**2*2.32
   stroke(t=>at(core,x*t,h*t,.25*t),.058+.087*random(),.86,false,true)
  }
  for(let i=0;i<2;i++)stroke(t=>{
   const a=t*6.41+i*Math.PI
   return at(f,3.17*Math.sin(a),.58+2.51*t,1+Math.cos(a)*.92)
  },.086,.82)
  crane(at(f,.12,2.81,.24),3.72,false,0,true)
  for(const [x,y,z,w] of [[-1.75,2.66,.75,.68],[-1.04,1.62,.18,.96],[1.98,2.1,.54,.8],[2.6,3.1,.6,.88],[1.3,1.3,.31,.54],[-.4,1.93,.37,.45],[.39,1.04,.64,.61]]){
   crane(at(f,x,y,z),w,x<0,x*.12,false,1)
  }
  for(const [x,y,z,w] of [[-1.59,1.57,-.39,.66],[.96,.32,-2.33,.74],[2.11,1.62,-.36,.55],[4.74,1.22,-.41,.71],[1.84,.56,-.42,.51],[-2.43,2.3,.65,.68]]){
   mail(at(f,x,y,z),w,random()-.45)
  }
 }
 const feather=art('f',128,96,c=>sheet(c,[[5,70],[82,8],[121,12],[69,65]],'#fff4c8','#fcad3c',3))
 for(let i=0;i<(burst?86:phase===0?28:18);i++){
  const x=random()*7-3.3,y=.15+random()*(burst?3.41:1.7)
  const p=at(mid,x,y,1.6-random()*2.94)
  if(i%5===0)tile(feather,p,.28,.187,random()*5,.94)
  else spark(p,.021+.131*random()**4,.67)
 }
 return ()=>{
  for(const [b,q] of saved)b.quaternion.copy(q)
  d.hero.updateMatrixWorld(true)
  d.scene.remove(group)
  group.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})
  textures.forEach(t=>t.dispose())
 }
}

// 在正式客戶端固定機位重烘。將傳回的資料網址另存為 dev/render/senba_ink.webp。
export function bakeSenbaAtlas(T,d,boar){
 const artbook=new Map()
 for(let phase=0;phase<4;phase++)senbaStills(T,d,boar,phase,4,artbook)()
 const a=document.createElement('canvas')
 a.width=a.height=1024
 const ctx=a.getContext('2d')
 const slots=[['ori0true',0,0,1024,640],['open',0,640,384,384],['closed',384,640,320,320],['flare',704,640,320,320]]
 for(const [key,x,y,w,h] of slots)ctx.drawImage(artbook.get(key),x,y,w,h)
 return a.toDataURL('image/webp',.96)
}
