// 破空巨刃。每位玩家三個預配網格，蓄力沿劍軸，飛行後固定發射原點和方向。
const vertexShader=`
varying vec2 v;
uniform float mode;
void main(){
  v=uv;
  vec3 p=position;
  if(mode>.5&&mode<1.5){
    // 同一截面由背側尾緣繞過發光刃口，再回到正側尾緣。
    float a=3.14159265*(uv.x-.5);
    float edge=cos(a), h=sin(a), side=2.*uv.y-1.;
    float width=edge*abs(side);
    float bevel=.18*edge*sin(3.14159265*side);
    p=vec3(-h+.13*width+bevel,h-.23*width+bevel*.45,1.12*(edge-1.)-.91*width);
  }
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`
const fragmentShader=`
varying vec2 v;
uniform float mode,age,level,flash,closeView;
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
  }else if(mode<1.5){
    float d=abs(v.y*2.-1.);
    float x=v.x;
    float sweep=sin(8.*x-4.*age+1.5*sin(7.*x));
    float edge=.15+.035*sweep;
    #if DETAIL>=1
      edge+=.02*sin(19.*x+8.*age);
    #endif
    h=1.-smoothstep(.16,.9,d);
    hot=1.-smoothstep(.04,edge+.16,d);
    a=(1.-smoothstep(.32,1.,d))*level;
    #if DETAIL>=2
      h+=.16*sweep*d;
    #endif
    #if DETAIL>=3
      hot+=.16*exp(-6.*abs(d-.27+.07*sweep));
      a*=1.-.22*d*d*(.5+.5*sin(27.*x+4.*sweep+6.*age));
    #endif
    #if DETAIL>=4
      hot+=.19*exp(-11.*d);
      jade=mix(jade,vec3(.18,.81,1.),smoothstep(.38,.96,d));
    #endif
  }else{
    vec2 p=2.*v-1.;
    float u=p.x+.34*age;
    float puff=length(vec2(p.x,p.y+.39-.22*sin(u*6.+age*18.)-.12*sin(u*14.)));
    a=(1.-smoothstep(.07,.94,puff))*.66*level;
    rim=vec3(.46,.29,.105);jade=vec3(1.,.84,.56);
    h=.5+.34*p.y; hot=0.;
  }
  // 逐像素按視深柔化飛刃，保留遠半片、蓄力及貼地揚塵。
  if(mode>.5 && mode<1.5 && closeView>0.)
    a*=mix(1.,smoothstep(2.72,4.62,1./gl_FragCoord.w),closeView);
  gl_FragColor=vec4(mix(mix(rim,jade,min(h,1.)),ice,min(hot,1.)),clamp(a,0.,1.));
}`

export function withWave(base,T,scene,{tier=1,camera,sound=()=>{},shake=()=>{}}){
  const group=new T.Group(), V=()=>new T.Vector3()
  group.name='GS_WAVE'
  scene.add(group)
  function sheet(mode){
    const geometry=new T.PlaneGeometry(1,1,mode===1?24+tier*10:1,mode===1?10+tier*2:1)
    const uniforms={closeView:{value:0},mode:{value:mode},level:{value:0},age:{value:0},flash:{value:0}}
    const material=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,defines:{DETAIL:tier},
      transparent:true,depthWrite:false,side:T.DoubleSide})
    const mesh=new T.Mesh(geometry,material)
    mesh.frustumCulled=false
    mesh.renderOrder=7
    group.add(mesh)
    return mesh
  }
  const charge=sheet(0), wave=sheet(1), dust=sheet(2), cu=charge.material.uniforms, wu=wave.material.uniforms
  const origin=V(), forward=V(), up=V(), right=V(), normal=V(), basis=new T.Matrix4()
  const pulse={at:V(),col:new T.Color(0x63ffcd),k:0,far:3}
  const gust={from:V(),to:V(),r:1.18,k:1}
  let cast,flight,prime,lamp
  function clear(){
    cast=flight=lamp=null
    group.visible=prime=charge.visible=dust.visible=wave.visible=false
    cu.level.value=wu.level.value=dust.material.uniforms.level.value=0
  }
  clear()
  const fx=Object.create(base)
  Object.defineProperties(fx,{live:{get:()=>group.visible||base.live},blast:{get:()=>wave.visible&&!prime?gust:base.blast},lamp:{get:()=>lamp||base.lamp}})
  return Object.assign(fx,{
    supports:id=>id==='gsWave'||base.supports(id),
    warm(rocks){
      base.warm(rocks)
      if(rocks&&!base.gone&&!group.visible)prime=group.visible=charge.visible=dust.visible=wave.visible=true
    },
    cue(name,c,q,at,yaw){
      if(c?.id!=='gsWave')return base.cue(name,c,q,at,yaw)
      if(base.gone)return false
      if(name==='start'){clear();cast=c;group.visible=true}
      if(cast!==c)return false
      if(name==='full')sound('cut',.45,1.4)
      if(name==='shot'){
        flight={c,q}
        origin.copy(at);origin.y+=c.S.shape.w
        const a=q?Math.PI-q.dir:yaw
        forward.set(Math.sin(a),0,Math.cos(a))
        wave.rotation.y=a
        wave.scale.setScalar(c.S.shape.w)
        dust.rotation.y=a+.76;dust.scale.set(2.7,1.07,1)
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
      dust.visible=wave.visible=false
      if(flight){
        const {c,q}=flight,G=c.S.shape
        const d=q?q.d:(c.t-c.time.at)*G.speed
        wave.position.copy(origin).addScaledVector(forward,Math.min(G.range,d))
        const eye=(typeof camera==='function'?camera():camera)?.position
        wu.closeView.value=eye?1-T.MathUtils.smoothstep(eye.distanceTo(at),3.9,6):0
        wu.age.value=d/G.speed
        wu.level.value=1-T.MathUtils.smoothstep(d,G.range-.75,G.range)
        if(q?.over||d>=G.range)flight=null
        else {
          dust.visible=wave.visible=true
          const ground=wave.position.y-G.w
          gust.to.copy(wave.position);gust.to.y=ground
          gust.from.copy(gust.to).addScaledVector(forward,-Math.min(d,1.8))
          gust.k=wu.level.value
          dust.position.copy(gust.to).addScaledVector(forward,-1.15)
          dust.position.addScaledVector(right.set(forward.z,0,-forward.x),.99)
          dust.position.y+=.26
          dust.material.uniforms.age.value=d/G.speed
          dust.material.uniforms.level.value=wu.level.value*Math.min(1,d)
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
