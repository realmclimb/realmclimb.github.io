// 超高、極限畫質的附魔。火焰與冷霧是沿著刀身的一段體積，逐像素往裡走 26 步，
// 有前後遮擋、會被揮刀的速度往後拖；冰霜另外長出一排立體冰晶。
const field = `
float hash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float noise(vec3 p){
  vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+1.),f.x),f.y),f.z);
}
float fbm(vec3 p){return .54*noise(p)+.30*noise(p*2.07+7.3)+.16*noise(p*4.31+3.1);}
vec3 heat(float t){
  vec3 c=mix(vec3(.36,.022,.0),vec3(.98,.20,.012),smoothstep(.04,.40,t));
  c=mix(c,vec3(1.,.60,.09),smoothstep(.36,.70,t));
  return mix(c,vec3(1.,.95,.70),smoothstep(.70,1.,t));
}
`
export const volumeVertex = `
uniform vec3 base,tip;
varying vec3 wp;
void main(){
  vec3 mid=.5*(base+tip),eye=normalize(cameraPosition-mid),ab=tip-base;
  vec3 side=cross(length(ab)<.01?vec3(0,.01,0):ab,eye);
  // 從刀尖正對著看時刀身縮成一點，改挑一條和視線不平行的軸
  if(length(side)<.02)side=cross(abs(eye.y)<.8?vec3(0,1,0):vec3(1,0,0),eye);
  side=normalize(side);
  vec3 along=normalize(cross(eye,side));
  float half0=.5*abs(dot(ab,along))+.52;
  wp=mid+along*(uv.x*2.-1.)*half0+side*(uv.y*2.-1.)*.62+eye*.02;
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`
export const volumeFragment = field + `
uniform vec3 base,tip,vBase,vTip;
uniform float clock,jitter,ice,level,pulse,width;
varying vec3 wp;
void main(){
  vec3 ro=cameraPosition,rd=wp-ro;float reach=length(rd);rd/=max(reach,1e-4);
  vec3 ab=tip-base;float L2=max(1e-5,dot(ab,ab));
  // 先用射線到刀身的最近距離剔除，大部分像素在這裡結束
  vec3 w0=ro-base;float b=dot(rd,ab),e=dot(ab,w0),d=dot(rd,w0),q=L2-b*b;
  float sc=clamp((q>1e-5?(e-b*d)/q:0.),0.,1.);
  float near0=length(w0+rd*(sc*b-d)-ab*sc);
  float reach0=.56;
  if(near0>reach0)discard;
  // 只走離刀身最近處前後各 27 公分，每步約 2 公分；起點每格、每個像素都錯開，看不出一層一層
  const int N=26;
  float stepLen=.54/float(N),start=sc*b-d-.27+stepLen*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+jitter);
  vec3 col=vec3(0.);float A=0.;
  for(int i=0;i<N;i++){
    vec3 p=ro+rd*(start+float(i)*stepLen);
    float s=clamp(dot(p-base,ab)/L2,0.,1.);
    float on=1.-smoothstep(level*1.24-.2,level*1.24,s);
    if(on<=0.)continue;
    vec3 v=p-(base+ab*s),drag=mix(vBase,vTip,s);
    vec3 flow=mix(vec3(0,1,0),vec3(0,-1,0),ice)-drag*mix(.42,.30,ice);flow/=max(.05,length(flow));
    float speed=length(drag),r0=width*(1.12-.35*s);
    vec3 a=p*mix(6.2,4.6,ice)-flow*clock*mix(2.9,.75,ice);
    float n=fbm(a),m=noise(p*13.-flow*clock*mix(6.4,1.7,ice)+n*2.4),lick=noise(p*31.-flow*clock*mix(11.,2.6,ice)+m*2.);
    v+=(vec3(n,m,noise(a.zxy+19.))-.5)*mix(.150,.105,ice)*smoothstep(-.02,.16,length(v));
    float h=dot(v,flow),side=length(v-flow*h);
    if(ice<.5){
      float H=(.17+.62*n*n+.13*m)*(1.+.35*pulse+min(.7,speed*.10))*(.72+.28*smoothstep(0.,.25,s));
      float k=clamp(h/H,0.,1.);
      float body=1.-smoothstep(.25,1.,side/((r0+.034)*(1.-.82*k)+.007+.020*m));
      float dens=body*smoothstep(-r0-.012,.0,h)*(1.-smoothstep(.62,1.,k))*(.42+.62*m+.42*lick)*smoothstep(.10+.5*k,.34+.5*k,.62*m+.5*lick+.25*(1.-k))*on;
      float temp=dens*(1.05-.80*k)+.30*(1.-smoothstep(0.,r0*1.5,length(v)));
      // 火尖上方一點點黑煙，白天的亮背景前才看得出火的厚度
      float soot=.16*on*smoothstep(.55,.95,h/H)*(1.-smoothstep(1.,1.7,h/H))*(1.-smoothstep(.02,.075,side))*n;
      float aa=1.-exp(-(dens*34.+soot*9.)*stepLen);
      col+=(1.-A)*aa*mix(vec3(.05,.035,.03),heat(temp)*(1.02+.55*temp),dens/(dens+soot*.3+1e-4));
      A+=(1.-A)*aa;
    }else{
      float H=.20+.26*n;
      float k=clamp(h/H,0.,1.);
      float dens=1.5*(1.-smoothstep(.1,1.,side/(r0+.045+.11*k)))*smoothstep(-.05,.02,h)*(1.-k)*smoothstep(.30,.74,n*.7+m*.45)*on;
      float aa=1.-exp(-dens*11.*stepLen);
      col+=(1.-A)*aa*mix(vec3(.50,.78,.97),vec3(.95,.99,1.),.35+.65*m);
      A+=(1.-A)*aa;
    }
    if(A>.97)break;
  }
  float halo=exp(-near0*mix(11.,13.,ice))*level*(.30+.55*pulse);
  col+=halo*mix(vec3(1.,.30,.05),vec3(.26,.62,1.),ice)*(1.-.75*A)*(1.-smoothstep(.25,reach0,near0));
  gl_FragColor=vec4(col,A);
}`

// 刀身：火是鋼條從刃口往裡燒紅，中間還看得到原本的鋼；冰是一層帶裂紋的薄霜
export const steelFragment = field + `
varying vec2 bladeCoord;
uniform float clock,ice,level,width;
float vein(vec2 p){float a=noise(vec3(p,3.)),b=noise(vec3(p*2.1+a*1.7,8.));return 1.-smoothstep(.0,.075,abs(a*.6+b*.4-.5));}
void main(){
  float x=bladeCoord.x;
  if(x<0.||x>1.)discard;
  float r=clamp(bladeCoord.y/(width*max(.15,1.-smoothstep(.81,1.,x))),0.,1.6);
  float sweep=1.-smoothstep(1.15*level-.15,1.15*level,x);
  vec2 p=vec2(x*15.,r*1.6);
  float bevel=smoothstep(.30,1.15,r);
  if(ice<.5){
    float flow=fbm(vec3(x*9.-clock*.9,r*1.7,clock*.55)),crack=vein(p*vec2(1.,1.3)+vec2(-clock*.12,0.));
    float t=clamp(.22+.62*bevel+.55*(flow-.45)+.35*crack*(1.-bevel*.5)+.12*sin(clock*5.+x*7.),0.,1.);
    vec3 c=heat(t)*(1.05+.9*t*t);
    gl_FragColor=vec4(c,sweep*clamp(.16+1.05*t,0.,.97));
  }else{
    float crack=vein(p*1.35),frost=fbm(vec3(p*3.1,2.)),glint=1.-smoothstep(0.,.10,abs(x-fract(clock*.5)*2.+.4+r*.04));
    vec3 c=mix(vec3(.12,.34,.58),vec3(.60,.86,1.),clamp(.25+.6*bevel+.5*(frost-.4),0.,1.))+crack*vec3(.34,.42,.44)+glint*.7;
    gl_FragColor=vec4(c,sweep*clamp(.36+.42*bevel+.35*crack+.25*frost,0.,.94));
  }
}`

// 刀光：外緣最熱，往後拉成破碎的火舌；冰的那邊是一片碎裂的薄冰
export const sheetVertex = `
varying vec2 v;varying float y;
void main(){v=uv;y=position.y;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`
export const sheetFragment = field + `
uniform float clock,ice,ground,born;
varying vec2 v;varying float y;
// 回傳：離碎片邊界多近、這一片自己的亂數
vec2 shard(vec2 p){
  vec2 g=floor(p),f=fract(p),best=vec2(9.),who=vec2(0.),near0=vec2(0.);float a=9.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec2 o=vec2(float(i),float(j)),r=o+.15+.7*vec2(hash(vec3(g+o,1.)),hash(vec3(g+o,2.)))-f;
    float d=dot(r,r);if(d<a){a=d;near0=r;who=g+o;}}
  float e=9.;
  for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){
    vec2 o=vec2(float(i),float(j)),r=o+.15+.7*vec2(hash(vec3(g+o,1.)),hash(vec3(g+o,2.)))-f,q=r-near0;
    if(dot(q,q)>.0001)e=min(e,dot(.5*(r+near0),q/max(1e-3,length(q))));}
  return vec2(e,hash(vec3(who,5.)));
}
void main(){
  float u=v.x,t=v.y,foot=smoothstep(ground+.01,ground+.24,y);   // 掃到地面那一段漸漸散掉，不會切出一條直線
  float n=fbm(vec3(t*7.-clock*1.6,u*3.2-clock*2.4,clock*1.3)),m=fbm(vec3(t*17.-clock*3.,u*7.+n*2.,clock*2.1));
  float live=(1.-smoothstep(.18+.55*n,.62+.38*n,t))*foot*(1.-smoothstep(born*.45+.25*(n-.5)*born,born*.97+.001,t));   // 刀剛揮出來的那一端也要慢慢淡，不留直邊
  if(ice<.5){
    float edge=.70+.26*n;
    float body=smoothstep(.10+.5*t,.62,u+.32*(m-.5))*(1.-smoothstep(edge,edge+.10,u));
    float tear=smoothstep(.30,.58,m+.55*(1.-t)*u);
    float lip=(1.-smoothstep(0.,.085,abs(u-edge+.045)))*(1.-t);
    float temp=body*tear*(1.08-.95*t)*(.45+.75*u)+.75*lip;
    float A=live*clamp(body*tear*(1.05-.55*t)+lip,0.,1.);
    vec3 c=heat(temp)*(1.+.6*temp);
    gl_FragColor=vec4(c*A+vec3(1.,.28,.04)*.22*body*live*(1.-t),A*.9);
  }else{
    // 一片極薄的冰弧：順著刀走的拉絲、外緣一道亮刃，往後裂成一片片再化成霜粉
    float silk=.5*noise(vec3(u*46.,t*2.3,1.))+.3*noise(vec3(u*110.,t*4.,2.))+.2*n;
    float body=smoothstep(.12+.55*t,.80,u+.20*(n-.5))*(1.-smoothstep(.93,.99,u));
    vec2 s=shard(vec2(t*7.+u*1.2,u*4.2));
    float fall=smoothstep(.12,.75,t),keep=1.-smoothstep(s.y*.55+.25,s.y*.55+.45,t+.12*n);
    float gap=smoothstep(.012,.05,s.x-.10*fall),rim=(1.-smoothstep(.0,.045,abs(s.x-.10*fall-.03)))*smoothstep(.06,.3,t);
    float lip=(1.-smoothstep(0.,.045,abs(u-.925)))*pow(max(1e-4,1.-t),1.6);
    float dust=smoothstep(.66,.84,noise(vec3(u*58.,t*70.,clock*2.)))*smoothstep(.15,.5,t)*body;
    float shade=.30+.55*smoothstep(.25,.75,silk)+.22*(s.y-.5)*fall;
    vec3 c=mix(vec3(.05,.25,.62),vec3(.58,.86,1.),clamp(shade+.25*u,0.,1.))+rim*vec3(.30,.36,.38)+lip*vec3(.75,.85,.9);
    float A=live*body*keep*gap*(.26+.50*smoothstep(.3,.8,silk)+.4*rim)+live*(lip*.95+dust*.55*(1.-t));
    gl_FragColor=vec4((c+dust*.4)*A,clamp(A,0.,1.)*.84);
  }
}`

const crystalVertex = `
attribute vec3 seed;
uniform float clock;
varying vec3 n,eye;varying float tall;varying float spark;
void main(){
  vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);
  n=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal);
  eye=normalize(cameraPosition-w.xyz);tall=position.y;
  spark=pow(max(1e-4,sin(clock*(1.3+seed.x*2.1)+seed.y*6.28)),26.);
  gl_Position=projectionMatrix*viewMatrix*w;
}`
const crystalFragment = `
varying vec3 n,eye;varying float tall;varying float spark;
uniform vec3 sunDir;
void main(){
  vec3 N=normalize(n),E=normalize(eye);
  float f=pow(clamp(1.-abs(dot(N,E)),1e-4,1.),2.2),sun=max(0.,dot(N,sunDir));
  float gloss=pow(max(1e-4,dot(reflect(-E,N),sunDir)),36.);
  vec3 c=mix(vec3(.05,.27,.60),vec3(.46,.80,1.),clamp(tall*.70+.35*sun,0.,1.));
  c+=f*vec3(.52,.62,.66)+gloss*1.4+spark*smoothstep(.45,1.,tall)*1.2;
  gl_FragColor=vec4(c,1.);
}`

export function crystals(T) {
  const count=30,g=new T.CylinderGeometry(.40,.5,.66,6,1,false),cap=new T.ConeGeometry(.40,.34,6,1,true)
  g.translate(0,.33,0);cap.translate(0,.83,0)
  const a=g.toNonIndexed(),b=cap.toNonIndexed(),P=new Float32Array(a.attributes.position.array.length+b.attributes.position.array.length)
  P.set(a.attributes.position.array);P.set(b.attributes.position.array,a.attributes.position.array.length)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(P,3));geo.computeVertexNormals()
  for(const x of [g,cap,a,b])x.dispose()
  const rand=(i,k)=>{const s=Math.sin(i*127.1+k*311.7)*43758.5453;return s-Math.floor(s)}
  const seed=new Float32Array(count*3).map((_,i)=>rand(i,3))
  geo.setAttribute('seed',new T.InstancedBufferAttribute(seed,3))
  const uniforms={clock:{value:0},sunDir:{value:new T.Vector3(-.4,.75,.52).normalize()}}
  const mesh=new T.InstancedMesh(geo,new T.ShaderMaterial({uniforms,vertexShader:crystalVertex,fragmentShader:crystalFragment}),count)
  mesh.frustumCulled=mesh.visible=false
  mesh.matrixAutoUpdate=false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const o=new T.Object3D(),dir=new T.Vector3(),up=new T.Vector3(0,1,0),size=new T.Vector3(),box=new T.Box3()
  let last=null,axis=0,half=.03,thick=.01
  // 冰晶長在兩側刃口和刀面，根部埋進鋼裡，往刀尖斜出去
  function step(item,level,clock){
    const {baseY,tipY}=item.userData,model=item.children[0]
    if(model!==last){
      last=model
      model.updateMatrix();box.setFromBufferAttribute(model.geometry.attributes.position).applyMatrix4(model.matrix).getSize(size)
      axis=size.x>=size.z?0:2;half=Math.min(.045,Math.max(size.x,size.z)*.5*.42);thick=Math.min(.02,Math.min(size.x,size.z)*.4)
    }
    uniforms.clock.value=clock%300
    mesh.matrix.copy(item.matrixWorld);mesh.matrixWorldNeedsUpdate=true
    const L=tipY-baseY
    for(let i=0;i<count;i++){
      const at=.05+.92*(i+.6*rand(i,1))/count,face=i%5===4,s=i%2?1:-1
      const taper=1-.55*Math.max(0,at-.72)/.28
      const grown=Math.min(1,Math.max(0,(level*1.3-at)/.22)),ease=grown*grown*(3-2*grown)
      const big=(.046+.088*rand(i,2)**2)*(face?.62:1)*taper*L/.62*ease*(.97+.03*Math.sin(clock*2.1+i))
      const off=(face?0:s*half*taper),lean=.55+.55*rand(i,4),skew=(rand(i,5)-.5)*.9
      const across=face?(rand(i,6)-.5)*half:off,out=face?(i%10<5?1:-1)*thick:0
      o.position.set(axis?out:across,baseY+L*at,axis?across:out)
      if(face)dir.set(axis?Math.sign(out):skew*.4,.9,axis?skew*.4:Math.sign(out))
      else dir.set(axis?skew*.55:s*lean,.85,axis?s*lean:skew*.55)
      o.quaternion.setFromUnitVectors(up,dir.normalize())
      o.scale.set(big*.30,big,big*.30)
      o.updateMatrix();mesh.setMatrixAt(i,o.matrix)
    }
    mesh.instanceMatrix.needsUpdate=true
    mesh.visible=level>.02
  }
  return {mesh,step,dispose(){geo.dispose();mesh.material.dispose();mesh.dispose()}}
}
