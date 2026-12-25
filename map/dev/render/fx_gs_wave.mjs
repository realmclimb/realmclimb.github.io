import {sheet020} from './fx_plane020.mjs'
// 破空巨刃。每位玩家三個預配網格，蓄力沿劍軸，飛行後固定發射原點和方向。
const vertexShader=`
varying vec2 v;
uniform float mode;
void main(){
  v=uv;
  vec3 p=position;
  if(mode>.5&&mode<1.5){
    float a=3.14159265*(uv.x-.5);
    float edge=cos(a), h=sin(a), width=edge*(1.-uv.y);
    p=vec3(.16*h,h,1.1*(edge-1.)-1.24*width);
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
  }else if(mode<1.5){
    // 平筆以弧長為橫軸，沿運動方向拉出乾刷的缺口。
    float x=v.x,d=v.y-.59;
    float rough=sin(67.*x+age*8.)*.012+sin(133.*x)*.009;
    float grain=sin(d*162.+sin(x*18.)*2.+sin(d*52.+x*7.)*3.+age*4.)*.5+.5;
    float bristle=grain*grain*pow(.5+.5*sin(x*23.+d*37.),2.);
    float y=abs(d+rough);
    h=1.-smoothstep(.14,.355,y);
    hot=1.-smoothstep(.067,.126,y+rough*.7);
    a=(1.-smoothstep(.33,.405,y+.16*bristle))*(1.-bristle*smoothstep(.045,.19,y));
    a*=level*smoothstep(0.,.09,min(x,1.-x));
    rim=vec3(.016,.285,.247);
    #if DETAIL>=2
      hot+=.67*smoothstep(.88,1.,grain)*smoothstep(.11,.21,y);
    #endif
  }else if(mode>2.5){
    vec2 p=v*2.-1.;
    float r=length(p),b=atan(p.y,p.x+.0001);
    if(mode<3.5){
      h=1.-smoothstep(.08,.39,r);
      hot=.75*(1.-smoothstep(.0,.18,r));
      a=level*(.58+.21*h)*(1.-smoothstep(.04,.99,r));
      rim=vec3(.26,.215,.325);
    }else{
      float l=.13+.83*pow(abs(cos(3.*b+.53+.11*sin(5.*b))),19.);
      float f=r/l;
      h=1.-smoothstep(.57,.98,f);hot=1.-smoothstep(.36,.69,f);
      a=(1.-smoothstep(.68,1.,f))*level;
    }
  }else{
    vec2 p=2.*v-1.;
    float u=p.x+.34*age;
    float puff=length(vec2(p.x,p.y+.39-.22*sin(u*6.+age*18.)-.12*sin(u*14.)));
    a=(1.-smoothstep(.07,.94,puff))*.66*level;
    rim=vec3(.46,.29,.105);jade=vec3(1.,.84,.56);
    h=.5+.34*p.y; hot=0.;
  }
  gl_FragColor=vec4(mix(mix(rim,jade,min(h,1.)),ice,min(hot,1.)),clamp(a,0.,1.));
}`

export function withWave(base,T,scene,{tier=1,camera,sound=()=>{},shake=()=>{}}){
  const group=new T.Group(), V=()=>new T.Vector3()
  group.name='GS_WAVE'
  scene.add(group)
  function sheet(mode){
    const geometry=sheet020(T,1,1,mode===1?24+tier*10:1,mode===1?10+tier*2:1)
    const uniforms={mode:{value:mode},level:{value:0},age:{value:0},flash:{value:0}}
    const material=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,defines:{DETAIL:tier},
      transparent:true,depthWrite:false,side:T.DoubleSide})
    const mesh=new T.Mesh(geometry,material)
    mesh.frustumCulled=false
    mesh.renderOrder=7
    group.add(mesh)
    return mesh
  }
  const charge=sheet(0), wave=sheet(1), dust=sheet(2), cu=charge.material.uniforms, wu=wave.material.uniforms
  const soil=sheet(3),star=sheet(4)
  soil.rotation.x=-Math.PI/2;soil.scale.set(7.2,7.7,1);soil.renderOrder=5
  let beat=-1,hold=0
  const origin=V(), forward=V(), up=V(), right=V(), normal=V(), basis=new T.Matrix4()
  const pulse={at:V(),col:new T.Color(0x63ffcd),k:0,far:3}
  const gust={from:V(),to:V(),r:1.18,k:1}
  let cast,flight,prime,lamp
  function clear(){
    beat=-1;soil.visible=star.visible=false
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
    waveContact(m){
      if(!flight||beat>=0&&beat<.052)return
      beat=0
      star.position.set(m.X-600,(m.g?.position.y??origin.y-1.3)+1.15,550-m.Y)
      // 規則先以半徑碰到獸身。將筆芯（uv.y=.59）對到受擊面，補回頂點著色器的後掠量。
      const w=flight.c.S.shape.w
      const h=T.MathUtils.clamp((star.position.y-origin.y)/w,-1,1)
      const back=w*(1.1-(1.1-1.24*.41)*Math.sqrt(1-h*h))
      star.position.addScaledVector(forward,-.42)
      const at=(star.position.x-origin.x)*forward.x+(star.position.z-origin.z)*forward.z
      hold=T.MathUtils.clamp(at+back,0,flight.c.S.shape.range)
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
      soil.visible=dust.visible=wave.visible=false
      star.visible=beat>=0
      const freeze=beat<0?0:1-T.MathUtils.smoothstep(beat,.052,.126)
      if(beat>=0){
        const cam=typeof camera==='function'?camera():camera
        if(cam)star.quaternion.copy(cam.quaternion)
        const k=1-T.MathUtils.smoothstep(beat,.052,.21)
        star.scale.setScalar(2.65+.84*(1-k))
        star.material.uniforms.level.value=k
        beat+=dt
        if(beat>.21)beat=-1
      }
      if(flight){
        const {c,q}=flight,G=c.S.shape
        // 只暫停這一片刃，沿原路追上判定，貫穿多隻時也不疊第二片。
        const now=q?q.d:(c.t-c.time.at)*G.speed
        const d=beat>=0||freeze>0 ? hold+Math.max(0,now-hold)*(1-freeze) : now
        wave.position.copy(origin).addScaledVector(forward,Math.min(G.range,d))
        wu.age.value=d/G.speed
        wu.level.value=1-T.MathUtils.smoothstep(d,G.range-.75,G.range)
        if(q?.over||now>=G.range)flight=null
        else {
          dust.visible=wave.visible=true
          const ground=wave.position.y-G.w
          gust.to.copy(wave.position);gust.to.y=ground
          soil.visible=true;soil.position.copy(gust.to);soil.position.y+=.066
          soil.material.uniforms.level.value=wu.level.value*Math.min(1,d)
          gust.from.copy(gust.to).addScaledVector(forward,-Math.min(d,1.8))
          gust.k=wu.level.value
          dust.position.copy(gust.to).addScaledVector(forward,-1.15)
          dust.position.addScaledVector(right.set(forward.z,0,-forward.x),.99)
          dust.position.y+=.26
          dust.material.uniforms.age.value=d/G.speed
          dust.material.uniforms.level.value=wu.level.value*Math.min(1,d)
          if(tier>=3){pulse.at.copy(wave.position);pulse.k=.65*wu.level.value;lamp=pulse}
        }
      }
      group.visible=!!(cast||flight||beat>=0)
    },
    interrupt(){cast=null;charge.visible=false;lamp=null;if(!flight)clear();base.interrupt()},
    reset(){clear();base.reset()},
    dispose(){clear();scene.remove(group);for(const o of group.children){o.geometry.dispose();o.material.dispose()}base.dispose()}
  })
}
