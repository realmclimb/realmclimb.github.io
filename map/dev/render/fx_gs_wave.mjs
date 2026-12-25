// 破空巨刃。每位玩家兩個預配網格，蓄力沿劍軸，飛行後固定發射原點和方向。
const vertexShader=`
varying vec2 v;
uniform float mode;
void main(){
  v=uv;
  vec3 p=position;
  if(mode>.5){
    float x=uv.x*2.-1.;
    float arc=sqrt(max(0.,1.-x*x));
    p=vec3(x,-x*.48+(uv.y-.5)*arc, -(1.-arc)*.53+(uv.y-.5)*arc*.32);
  }
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`
const fragmentShader=`
varying vec2 v;
uniform float mode,age,level,flash;
void main(){
  vec3 rim=vec3(.015,.20,.31), jade=vec3(.046,.93,.69), ice=vec3(.92,1.,.89);
  float a,h,hot;
  if(mode<.5){
    float x=abs(2.*v.x-1.);
    float f=sin(3.14159*v.y);
    float t=fract(x+age*2.6+v.y*.34);
    float rays=pow(max(0.,sin(v.y*(39.+float(DETAIL)*15.)+age*6.+x*2.+1.7*sin(24.*v.y+age*5.))),6.);
    float stream=rays*smoothstep(.38,1.,t)*(1.-x);
    h=.51+exp(-x*5.)+stream;
    hot=stream*.8+exp(-x*16.)+flash*exp(-x*3.);
    a=f*(h-.51+stream+flash*.66*(1.-x))*level;
  }else{
    float x=2.*v.x-1.;
    float s=1.-x*x;
    float y=(v.y-.54)*2.;
    float rake=sin(x*19.-age*34.+sin(x*7.));
    float d=abs(y+.012*rake);
    h=exp(-d*5.);
    a=(1.-smoothstep(.04,.58,d))*level;
    hot=1.-smoothstep(.01,.09,d);
    #if DETAIL>=1
      h+=.7*exp(-abs(d-.18+.03*rake)*49.);
    #endif
    #if DETAIL>=2
      float trail=exp(-abs(y+.46-.14*rake)*19.);
      h+=trail;
      a+=trail*.73*level;
    #endif
    #if DETAIL>=3
      float silk=pow(abs(sin(y*39.+x*4.+age*19.+rake)),9.);
      h+=silk*.65;
      a+=level*.6*silk*(1.-abs(y));
    #endif
    #if DETAIL>=4
      float fleck=smoothstep(.82,1.,sin(y*65.+age*35.)*sin(x*81.+y*5.));
      hot+=fleck;
      a+=fleck*level;
    #endif
    a*=smoothstep(0.,.12,s);
  }
  gl_FragColor=vec4(mix(mix(rim,jade,min(h,1.)),ice,min(hot,1.)),clamp(a,0.,1.));
}`

export function withWave(base,T,scene,{tier=1,camera,sound=()=>{},shake=()=>{}}){
  const group=new T.Group(), V=()=>new T.Vector3()
  group.name='GS_WAVE'
  scene.add(group)
  function sheet(mode){
    const geometry=new T.PlaneGeometry(1,1,mode?24+tier*14:1,mode?6:1)
    const uniforms={mode:{value:mode},level:{value:0},age:{value:0},flash:{value:0}}
    const material=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,defines:{DETAIL:tier},
      transparent:true,depthWrite:false,side:T.DoubleSide})
    const mesh=new T.Mesh(geometry,material)
    mesh.frustumCulled=false
    mesh.renderOrder=7
    group.add(mesh)
    return mesh
  }
  const charge=sheet(0), wave=sheet(1), cu=charge.material.uniforms, wu=wave.material.uniforms
  const origin=V(), forward=V(), up=V(), right=V(), normal=V(), basis=new T.Matrix4()
  const pulse={at:V(),col:new T.Color(0x63ffcd),k:0,far:3}
  let cast,flight,prime,lamp
  function clear(){
    cast=flight=lamp=null
    group.visible=prime=charge.visible=wave.visible=false
    cu.level.value=wu.level.value=0
  }
  clear()
  const fx=Object.create(base)
  Object.defineProperties(fx,{live:{get:()=>group.visible||base.live},lamp:{get:()=>lamp||base.lamp}})
  return Object.assign(fx,{
    supports:id=>id==='gsWave'||base.supports(id),
    warm(rocks){
      base.warm(rocks)
      if(rocks&&!base.gone&&!group.visible)prime=group.visible=charge.visible=wave.visible=true
    },
    cue(name,c,q,at,yaw){
      if(c?.id!=='gsWave')return base.cue(name,c,q,at,yaw)
      if(base.gone)return false
      if(name==='start'){clear();cast=c;group.visible=true}
      if(cast!==c)return false
      if(name==='full')sound('cut',.45,1.4)
      if(name==='shot'){
        flight={c,q}
        origin.copy(at);origin.y+=.99
        const a=q?Math.PI-q.dir:yaw
        forward.set(Math.sin(a),0,Math.cos(a))
        wave.rotation.y=a
        wave.scale.set(c.S.shape.w,1.65,1)
        sound('cut',1,.68)
        shake(.09,forward.x,forward.z)
      }
      if(name==='end')cast=null
      return true
    },
    update(dt,blades,at,yaw){
      base.update(dt,blades,at,yaw)
      if(!group.visible)return
      if(prime){prime=false;return}
      lamp=null
      const b=blades?.[0]
      charge.visible=!!(cast&&!flight&&b&&b.root.distanceToSquared(b.tip)>.001)
      if(charge.visible){
        const t=cast.t, k=Math.min(1,t/cast.S.charge)
        const flash=t>=cast.S.charge?Math.exp(-27*(t-cast.S.charge)):0
        charge.position.copy(b.root).lerp(b.tip,.5)
        up.subVectors(b.tip,b.root)
        charge.scale.set(1.22-.57*k+.59*flash,up.length()*1.23,1)
        up.normalize()
        const cam=typeof camera==='function'?camera():camera
        normal.subVectors(cam?.position||at,charge.position)
        right.crossVectors(up,normal).normalize()
        normal.crossVectors(right,up)
        charge.quaternion.setFromRotationMatrix(basis.makeBasis(right,up,normal))
        cu.age.value=t;cu.level.value=.48+k;cu.flash.value=flash
        pulse.at.copy(charge.position);pulse.k=k*1.5+flash*5
        if(tier>=2||flash)lamp=pulse
      }
      wave.visible=false
      if(flight){
        const {c,q}=flight,G=c.S.shape
        const d=q?q.d:(c.t-c.time.at)*G.speed
        wave.position.copy(origin).addScaledVector(forward,Math.min(G.range,d))
        wu.age.value=d/G.speed
        wu.level.value=1-T.MathUtils.smoothstep(d,G.range-.75,G.range)
        if(q?.over||d>=G.range)flight=null
        else {
          wave.visible=true
          if(tier>=3){pulse.at.copy(wave.position);pulse.k=3*wu.level.value;lamp=pulse}
        }
      }
      group.visible=!!(cast||flight)
    },
    interrupt(){cast=null;charge.visible=false;lamp=null;if(!flight)clear();base.interrupt()},
    reset(){clear();base.reset()},
    dispose(){clear();scene.remove(group);for(const o of group.children){o.geometry.dispose();o.material.dispose()}base.dispose()}
  })
}
