import {inkGLSL,inkAtlas} from './fx_ink020.mjs'

// 背襲的高畫質層。圖集權重分成墨底、紫緣和刺光，皆保留原筆刷的透明缺口。
const vertexShader=`
attribute vec3 mark;
attribute vec4 dye;
varying vec3 m;
varying vec4 col;
void main(){
  m=mark; col=dye;
  vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
  if(m.z < -2.5 && p.w>0.)p=vec4(m.xy*2.-1.,-.98,1.);
  gl_Position=p;
}`
const fragmentShader=inkGLSL+`
varying vec3 m;
varying vec4 col;
void main(){
  vec4 c=col;
  if(m.z>12.5){
    // 刺光由根部向尖端收細，紫暈包著白芯。
    float d=abs(m.y*2.-1.);
    float hot=1.-smoothstep(.04,.31,d);
    c.rgb=mix(vec3(.41,.032,.91),vec3(.84,.48,1.),1.-smoothstep(.2,.7,d));
    c.rgb=mix(c.rgb,vec3(1.,.96,1.),hot);
    c.a*=(1.-smoothstep(.28,1.,d))*(1.-smoothstep(.78,1.,m.x));
  }else if(m.z>11.5){
    // 只取長筆觸的覆蓋率，讓石板從乾筆缺口透出，不沿筆寬打光。
    vec2 q=vec2(pow(clamp(m.x,0.,1.),1.19),m.y);
    c.a*=inkLong(q,2.).a;
  }else if(m.z>=0.){
    vec2 q=vec2(pow(clamp(m.x,0.,1.),1.45),m.y);
    // 插值誤差會讓偶數碎片跨回上一列，先還原整數格號。
    vec4 b=m.z<4.?inkLong(q,m.z):inkChip(q,floor(m.z+.5)-4.);
    vec4 s=inkTone(b,vec3(.98,.78,1.),vec3(.58,.105,.92),vec3(.054,.009,.102));
    c.rgb*=s.rgb;
    c.a*=s.a;
  }else if(m.z< -2.5){
    c.a*=smoothstep(.29,.71,length((m.xy-.5)*vec2(1.14,1.)));
  }else{
    vec2 v=m.xy*2.-1.;
    c.a*=pow(max(0.,1.-dot(v,v)),2.4);
  }
  gl_FragColor=c;
  #include <encodings_fragment>
}`

export function backInk(T,scene,opt){
  const g=new T.BufferGeometry(),capacity=8192
  function attr(name,size){
    const a=new T.BufferAttribute(new Float32Array(capacity*size),size).setUsage(T.DynamicDrawUsage)
    g.setAttribute(name,a);return a
  }
  const pos=attr('position',3),mark=attr('mark',3),dye=attr('dye',4),rgb=new T.Color()
  const mat=new T.ShaderMaterial({uniforms:{ink:{value:inkAtlas(T)}},vertexShader,fragmentShader,
    transparent:true,side:T.DoubleSide,toneMapped:false,depthWrite:false})
  const mesh=new T.Mesh(g,mat)
  mesh.name='TW_BACK';mesh.renderOrder=18;mesh.frustumCulled=false;mesh.visible=false
  scene.add(mesh)
  // 只借用當前骨架與網格。繪製前取這一格的世界矩陣，輪廓不寫入深度。
  const rim=new T.ShaderMaterial({
    skinning:true,transparent:true,depthWrite:false,depthTest:false,toneMapped:false,
    uniforms:{strength:{value:0}},
    vertexShader:`
      #include <skinning_pars_vertex>
      varying float edge;
      void main(){
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        edge=dot(normalize(normalMatrix*objectNormal),normalize(-mvPosition.xyz));
      }`,
    fragmentShader:`
      varying float edge;
      uniform float strength;
      void main(){
        float line=1.-smoothstep(.11,.59,abs(edge));
        if(line<.015)discard;
        gl_FragColor=vec4(mix(vec3(.36,.025,.85),vec3(.96,.62,1.),line*line),strength*line);
        #include <encodings_fragment>
      }`
  })
  const outline=new T.Group()
  outline.name='TW_BACK_RIM'
  let owner
  function trace(alpha){
    const body=opt.body?.()
    if(!body||alpha<=0)return
    if(owner!==body){
      owner=body;outline.clear()
      body.traverse(a=>{
        if(!a.isSkinnedMesh||!a.skeleton)return
        const copy=new T.SkinnedMesh(a.geometry,rim)
        copy.skeleton=a.skeleton;copy.bindMatrix=a.bindMatrix;copy.bindMatrixInverse=a.bindMatrixInverse
        copy.matrixWorldAutoUpdate=false;copy.matrixAutoUpdate=false
        copy.updateMatrixWorld=()=>{} // 不讓副本改寫原件的反綁定矩陣
        copy.matrixWorld=a.matrixWorld
        copy.frustumCulled=false;copy.renderOrder=19
        copy.userData.source=a
        outline.add(copy)
      })
      scene.add(outline)
    }
    for(const copy of outline.children){
      let a=copy.userData.source
      while(a&&a.visible)a=a.parent
      copy.visible=!a
    }
    outline.visible=true;rim.uniforms.strength.value=alpha
  }
  let count=0
  function point(p,u,v,id,k){
    pos.setXYZ(count,p.x,p.y,p.z);mark.setXYZ(count,u,v,id)
    dye.setXYZW(count++,rgb.r,rgb.g,rgb.b,k)
  }
  function quad(a,b,c,d,id,color,k,u=0,v=1){
    if(k<=0||count+6>capacity)return
    rgb.setHex(color)
    point(a,u,0,id,k);point(b,u,1,id,k);point(c,v,1,id,k)
    point(c,v,1,id,k);point(d,v,0,id,k);point(a,u,0,id,k)
  }
  return {quad,trace,night:opt.night,remote:!!opt.who,
    clear(){outline.visible=false;count=0;mesh.visible=false},
    flush(){
      if(owner&&!outline.visible){scene.remove(outline);outline.clear();owner=null}
      g.setDrawRange(0,count);mesh.visible=count>0
      if(count)for(const a of [pos,mark,dye]){
        if(a.addUpdateRange){a.clearUpdateRanges();a.addUpdateRange(0,count*a.itemSize)}
        else a.updateRange.count=count*a.itemSize
        a.needsUpdate=true
      }
    },
    dispose(){scene.remove(outline);outline.clear();rim.dispose();scene.remove(mesh);mat.dispose();g.dispose()}
  }
}

const dark=0x0c0418,shadow=0x210b3a,plum=0x582083,iris=0xae62fc,white=0xffffff
const sat=x=>Math.min(1,Math.max(0,x))
const ease=x=>sat(x)**2*(3-2*sat(x))
const noise=i=>Math.sin(i*8.19+.7)*Math.cos(i*4.13)
export function paintBack(B,s){
  const {V,eye,ground,polar,light,back}=B,{quad}=back
  const {c,origin,exit,rear}=s,t=s.age<0?c.t-c.time.at:s.age
  if(t>=.79)return false
  const elapsed=t+c.time.at, blink=exit?elapsed-s.blink:-1
  const k=c.time.k,cam=B.camera?.(),right=V(1,0,0),up=V(0,1,0)
  if(cam){right.applyQuaternion(cam.quaternion);up.applyQuaternion(cam.quaternion)}
  const power=(1-.28*(s.backNight??=back.night?.()||0))*(back.remote ? .61 : 1)
  const add=(p,v,d)=>V().copy(p).addScaledVector(v,d)
  const screen=(p,x,y)=>add(p,right,x).addScaledVector(up,y)
  const floor=(p,h=.057)=>{p.y=(ground?.(p.x,p.z)??p.y)+h;return p}
  function glow(p,w,h,color,alpha,flat=false){
    if(alpha<=0)return
    const pt=(x,y)=>flat?floor(V(p.x+w*x,p.y,p.z+h*y)):screen(p,w*x,h*y)
    quad(pt(-1,1),pt(-1,-1),pt(1,-1),pt(1,1),-1,color,alpha)
  }
  function brush(curve,r,alpha,row,color,flat=false,n=24){
    if(alpha<=0)return
    const saved=B.save(),side=V(),tangent=V(),axis=flat?V(0,1,0):eye
    let last=curve(0),p=last,l,h
    for(let i=0;i<=n;i++){
      const u=i/n,q=i<n?curve((i+1)/n):p
      side.crossVectors(tangent.subVectors(q,last),axis).normalize()
      const w=r*Math.sin(Math.PI*u)**.57
      const a=add(p,side,w),b=add(p,side,-w)
      if(flat){floor(a);floor(b)}
      if(i&&(!flat||Math.abs(a.y-l.y)<.38))quad(l,h,b,a,row,color,alpha,(i-1)/n,u)
      l=a;h=b;last=p;p=q
    }
    B.rewind(saved)
  }
  function fleck(p,a,len,w,i,alpha,color){
    const x=Math.cos(a),y=Math.sin(a)
    const pt=(u,v)=>screen(p,len*u*x-w*v*y,len*u*y+w*v*x)
    quad(pt(1,1),pt(1,-1),pt(-1,-1),pt(-1,1),4+i%8,color,alpha)
  }
  // 兩處低伏墨影。升起的殘筆置於角色後方，避免遮住手和臉。
  function pool(p,age,fade,sign){
    if(fade<=0)return
    const size=.73+.39*ease(age/.16)
    glow(p,1.57*size,1.39*size,dark,.93*fade,true)
    glow(p,1.14*size,1.1*size,plum,.54*fade*power,true)
    for(let i=0;i<4;i++){
      const a=i*1.57+age*4*sign
      const swirl=u=>polar(p,size*(.72+.26*u),a-sign*u*2.76)
      brush(swirl,.23,.94*fade,i,dark,true)
      brush(swirl,.043,fade*power,i,iris,true)
    }
    for(let i=0;i<9;i++){
      const z=i*.235+age*2.4
      const tail=u=>screen(add(p,eye,-.54),sign*(.17+.7*z-.88*u+.23*Math.sin(u*4+i)),
        .13+(1-u)**2*(.39+.31*Math.sin(i*7)+z*.39))
      brush(tail,.09+.069*Math.abs(noise(i)),.87*fade,i%4,i%3?shadow:plum,false,13)
    }
  }
  const windup=ease(elapsed/(.045*k))
  pool(origin,elapsed,windup*(1-ease(blink/.24)),1)
  if(exit){
    const arrival=ease(blink/(.1*k))
    const settle=1-ease((t-.38)/.40)
    back.trace(power*(.43+.57*ease(blink/(.045*k)))*settle)
    pool(exit,blink,arrival*(1-ease((t-.064)/.21)),-1)
    // 刺完只留下腳下墨印，逐漸收乾，不讓上揚的碎筆遮住收刀。
    const stamp=arrival*settle
    glow(exit,1.72,1.72,dark,.94*stamp,true)
    glow(exit,1.28,1.28,plum,.72*stamp,true)
    for(let i=0;i<4;i++){
      const path=u=>polar(exit,1.14+.15*u,i*1.57-2.46*u+ease(blink/.32)*.49)
      brush(path,.195,stamp,12,dark,true,18)
      brush(path,.121,stamp*power,i,white,true,18)
    }
    // 落點的雙刀墨跡從野獸兩肩外側升起，留下可辨的出刀方向。
    const lift=ease(blink/(.083*k)),trail=1-ease((t-.02)/.27)
    if(trail>0){
      for(const side of [-1,1]){
        const curl=u=>screen(exit,side*(.17+1.22*Math.sin(2.19*u*lift)),
          .10+u*lift*(side<0?2.32:1.89))
        brush(curl,.22,trail,12,dark)
        brush(curl,.125,power*trail,side<0?1:0,white)
      }
    }
    // 弧線只連接已確認的兩個腳點，不改動角色或怪物的位置。
    const delta=V().subVectors(exit,origin),length=Math.hypot(delta.x,delta.z)
    const head=.36+.64*arrival,tail=.38*ease((blink-.12)/.23)
    if(length>.12&&blink<.35){
      const normal=V(delta.z,0,-delta.x).normalize()
      if(normal.dot(eye)<0)normal.negate()
      const radius=Math.min(2.26,.49*length)
      const path=(u,offset)=>add(V().copy(origin).lerp(exit,u),normal,
        Math.sin(Math.PI*u)*(radius+offset+.16*Math.sin(2*Math.PI*u)))
      const opacity=1-ease((blink-.105)/.245)
      const arc=u=>head-(head-tail)*u
      brush(u=>path(arc(u),0),.294,opacity,12,0x05030b,true,56)
      // 負偏移始終朝弧內。只有靠怪物的側緣留紫，筆尾散成貼地的斷墨。
      brush(u=>path(arc(u),-.19),.034,opacity*power,1,iris,true,48)
      for(let i=0;i<5;i++){
        const start=.53+.072*i,span=.19+.065*noise(i)
        const fragment=u=>path(arc(start+span*u),(i%2?-1:1)*(.14+.11*u+.048*i))
        brush(fragment,.062+.032*Math.abs(noise(i)),opacity,12,dark,true,13)
      }
    }
  }
  // 收到實際背擊才點亮命中星與背上的短痕。
  if(t<0||!rear)return true
  const hit=1-ease((t-.034)/.205),ember=1-ease((t-.075)/.68)
  const anchor=V().copy(rear).lerp(exit||s.p,.19)
  anchor.y=rear.y+.70
  // 交叉筆觸沿視線退到施術者之後，前景由角色本身的深度裁掉。
  const focus=add(anchor,eye,Math.min(-.7,exit?V().subVectors(exit,anchor).dot(eye)-.94:-.7))
  const behind=add(focus,eye,-.38)
  if(hit>0){
    if(!back.remote)quad(anchor,anchor,anchor,anchor,-3,0x080411,.66*hit)

    // 從背後落點朝怪物正面投影，主刺隨怪物方位轉，不固定在畫面左右。
    const front=V().subVectors(rear,exit||s.p);front.y=0;front.normalize()
    const dx=front.dot(right),dy=front.dot(up),sign=dx<0?-1:1
    const aim=Math.atan2(Math.max(.12,dy+.31),dx)
    // 兩刃交點在背脊以上。往鏡頭出刀時也從目標兩側露出刀尖。
    const drive=ease((t+.024)/.096)
    for(const side of [-1,1]){
      const blade=u=>{
        const v=u*(.69+.31*drive)
        return screen(focus,side*(v-.36)*(side===sign?4.18:3.53),
          (v-.36)*(side===sign?2.34:1.92)+.18*Math.sin(v*5.8)-.15)
      }
      brush(blade,.32,hit,12,dark)
      brush(blade,.244,hit*power,side===sign?0:1,white)
      brush(blade,.105,hit*power,2,white)
      const a=blade(0),b=blade(1),mid=blade(.46)
      const strip=V().subVectors(b,a).cross(eye).normalize().multiplyScalar(.049)
      quad(a,a,add(mid,strip,1),add(mid,strip,-1),13,white,hit*power)
      quad(add(mid,strip,-1),add(mid,strip,1),b,b,13,white,hit*power)
    }
    for(const [x,y,bend,w] of [[-1.93,.68,.42,.27],[-1.31,-.47,-.28,.18],[1.62,.49,-.29,.22],[.87,1.03,.27,.12]]){
      const shadowArc=u=>screen(behind,sign*x*u,y*u+bend*Math.sin(u*4.1+t*5))
      brush(shadowArc,w,hit,1,dark,false,14)
    }
    const flash=hit*power

    for(const [turn,span,width] of [[0,2.5,.153],[.23,1.54,.091],[-.18,1.91,.082],
      [.61,1.13,.106],[-.73,.74,.069],[1.07,.64,.072],[1.84,.87,.086],
      [2.47,1.16,.09],[3.06,.69,.068],[3.92,.55,.07],[4.76,.39,.052]]){
      const a=aim+sign*turn,x=Math.cos(a),y=Math.sin(a)
      const tip=screen(focus,x*span,y*span)
      quad(screen(focus,-y*width,x*width),screen(focus,y*width,-x*width),tip,tip,13,white,flash)
    }
    glow(focus,.24,.2,white,hit)
    glow(focus,.125,.115,white,hit)
    light.at.copy(anchor).addScaledVector(eye,.62);light.col.setHex(0xbc62ff);light.k=.63*hit*power;light.far=2.3
  }
  const scar=screen(focus,0,-.31)
  const seam=u=>screen(scar,(u-.5)*.74,(u-.5)*.21+.064*Math.sin(u*3.14))
  brush(seam,.088,ember*power,2,iris)
  brush(seam,.031,ember*power,1,white)

  for(let i=0;i<15;i++){
    const a=i*2.4,r=.36+t*(1.42+noise(i))
    const q=screen(behind,Math.cos(a)*r*1.48,Math.sin(a)*r*.58+t*.91)
    fleck(q,a+t*.44,.18*ember,.06*ember,i,ember,i%4?dark:iris)
  }
  return true
}
