// 以實際移動後的座標拉出箭身，撞牆不照預定距離多畫。
const vertexShader=`
varying vec2 v;
void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
const fragmentShader=`
uniform float kind,t,fade;
varying vec2 v;
void main(){
  float x=v.x,y=v.y;
  float a,h;
  vec3 jade=vec3(.05,.91,.62),rim=vec3(.006,.24,.28),hot=vec3(.89,1.,.86);
  if(kind<.5){
    float r=x*6.28318;
    float wind=.5+.5*sin(5.*r+9.*y-18.*t);
    float line=pow(wind,5.);
    h=.42+line+.98*y+1.23*smoothstep(.57,.93,y);
    a=(.08+.79*line+.94*y*y)*smoothstep(0.,.23,y);
    #if DETAIL>=2
      h+=.4*pow(.5+.5*cos(9.*r+26.*y-33.*t),6.);
    #endif
  }else if(kind<1.5){
    float w=.08+.76*sqrt(max(0.,1.-x));
    float z=(y-.5)*2./w;
    float d=abs(z);
    h=2.2*exp(-d*9.);
    a=1.-smoothstep(.01,.68,d);
    #if DETAIL>=1
      float streak=exp(-abs(d-.31-.08*sin(11.*x+21.*t))*25.);
      h+=streak;a+=.61*streak;
    #endif
    #if DETAIL>=3
      float wisps=pow(abs(sin(18.*z+4.*x+8.*t)),7.)*(1.-smoothstep(.13,.96,d));
      h+=.77*wisps;a+=wisps;
    #endif
    a*=smoothstep(0.,.45,x);
  }else{
    vec2 p=2.*v-1.;
    float r=length(p),u=atan(p.y,p.x+.00001);
    float d=abs(r-.76-.026*sin(5.*u+7.*t));
    h=1.8*exp(-d*18.);
    a=(1.-smoothstep(.01,.21,d))*(.76+.24*sin(3.*u));
    if(kind>2.5){
      a*=.77*pow(.5+.5*sin(13.*u+sin(29.*u)),.55);
      jade=vec3(.93,.72,.41);rim=vec3(.5,.35,.18);
    }
  }
  #if DETAIL>=4
    h+=.27*sin(y*127.+x*24.+t*57.);
  #endif
  gl_FragColor=vec4(mix(mix(rim,jade,smoothstep(0.,1.,h)),hot,smoothstep(.97,1.65,h)),min(a,1.)*fade);
}`

export function withLunge(base,T,scene,{tier=1,shake=()=>{},sound=()=>{}}){
  const V=()=>new T.Vector3(),group=new T.Group()
  scene.add(group);group.name='GS_LUNGE'
  function mesh(kind,g=new T.PlaneGeometry()){
    const uniforms={t:{value:0},fade:{value:0},kind:{value:kind}}
    const m=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,defines:{DETAIL:tier},transparent:true,depthWrite:false,side:T.DoubleSide})
    const o=new T.Mesh(g,m)
    o.renderOrder=7;group.add(o)
    return o
  }
  const cone=mesh(0,new T.ConeGeometry(1,1,16+8*tier,1,true).rotateX(Math.PI/2))
  const lines=Array.from({length:tier>=3?3:2},()=>mesh(1))
  const ring=mesh(2),dust=mesh(3)
  dust.rotation.x=-Math.PI/2
  const pulse={at:V(),col:new T.Color(0x5fffc5),far:2.6,k:0}
  const dir=V(),axis=V(),across=V(),normal=V(),origin=V(),point=V(),basis=new T.Matrix4(),z=V().set(0,0,1)
  let cast,age,prime,impact,lamp
  function clear(){
    age=0;impact=-1;prime=group.visible=false;cast=lamp=null
    for(const o of group.children){o.visible=false;o.material.uniforms.fade.value=0}
  }
  clear()
  function show(o,a){
    o.visible=a>0;o.material.uniforms.fade.value=Math.max(0,a);o.material.uniforms.t.value=age
  }
  const fx=Object.create(base)
  Object.defineProperties(fx,{live:{get:()=>group.visible||base.live},lamp:{get:()=>lamp||base.lamp}})
  return Object.assign(fx,{
    supports:id=>id==='gsLunge'||base.supports(id),
    warm(rocks){
      base.warm(rocks)
      if(rocks&&!base.gone&&!group.visible){prime=group.visible=true;for(const o of group.children)o.visible=true}
    },
    cue(name,c,i,at,yaw){
      if(c?.id!=='gsLunge')return base.cue(name,c,i,at,yaw)
      if(base.gone)return false
      if(name==='start'){
        clear();cast=c;group.visible=true
        origin.copy(at);dust.position.copy(at);dust.position.y+=.045;origin.y+=.81
        sound('gust',.8,1.23)
      }
      if(cast!==c)return false
      if(name==='swing'){impact=age;sound('cut',1,1.14);shake(.06,Math.sin(yaw),Math.cos(yaw))}
      if(name==='end')cast=null
      return true
    },
    update(dt,blades,at,yaw){
      base.update(dt,blades,at,yaw)
      if(!group.visible)return
      if(prime){prime=false;return}
      age+=dt
      const b=blades?.[0], since=impact<0?0:Math.max(0,age-impact-dt)
      const fade=1-T.MathUtils.smoothstep(since,0,.28)
      if(!cast&&(!fade||impact<0)){clear();return}
      if(impact<0||age-dt<=impact+1e-7){
        dir.set(Math.sin(yaw),0,Math.cos(yaw))
        if(b&&b.root.distanceToSquared(b.tip)>.001)point.copy(b.tip)
        else {point.copy(at).addScaledVector(dir,1.55);point.y+=.85}
        ring.position.copy(point);ring.quaternion.setFromUnitVectors(z,dir)
      }
      const u=cast?Math.min(1,cast.t/cast.time.at):1
      cone.position.copy(point).addScaledVector(dir,-.397)
      cone.quaternion.copy(ring.quaternion)
      const radius=.087+.138*u+.06*since
      cone.scale.set(radius,radius,.995)
      show(cone,fade*Math.min(1,u*4))
      axis.subVectors(point,origin)
      const length=axis.length()
      axis.normalize()
      across.set(axis.z,0,-axis.x).normalize()
      normal.crossVectors(across,axis)
      lines.forEach((o,i)=>{
        o.position.copy(origin).lerp(point,.5)
        o.quaternion.setFromRotationMatrix(basis.makeBasis(axis,normal,across))
        o.rotateX(i*Math.PI/lines.length)
        o.scale.set(length,.91+since*6,1)
        show(o,fade*(i?.63:1)*Math.min(1,u*3))
      })
      dust.scale.setScalar(.45+age*6)
      show(dust,1-age/.24)
      ring.scale.setScalar(.45+since*7)
      show(ring,impact<0?0:fade)
      lamp=null
      if(tier>=2&&fade){pulse.at.copy(point);pulse.k=fade*(impact<0?1.7:4);lamp=pulse}
      if(!fade)clear()
    },
    interrupt(){clear();base.interrupt()},
    reset(){clear();base.reset()},
    dispose(){clear();scene.remove(group);for(const o of group.children){o.geometry.dispose();o.material.dispose()}base.dispose()}
  })
}
