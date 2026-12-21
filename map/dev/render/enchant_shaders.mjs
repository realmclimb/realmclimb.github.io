// 材質共用的連續雜訊。所有長度用公尺，時間由戰鬥時鐘推進。
const field = `
float hash(vec2 p){
  vec3 h=fract(p.xyx*vec3(.1031,.1030,.0973));
  h+=dot(h,h.yzx+33.33);
  return fract((h.x+h.y)*h.z);
}
float noise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float ridge(float d,float w){return 1.-smoothstep(0.,w,abs(d));}
float veins(vec2 p){
  p.x+=.27*sin(p.y*1.2);
  vec2 g=abs(fract(mat2(.86,.5,-.5,.86)*p)-.5);
  return ridge(min(g.x,g.y),.065)+.5*ridge(g.x-g.y,.05);
}
`

// 用刀根和刀尖的投影建立局部座標。火焰和冷霧沿視野的上、下方對流，
// 刀刃轉向鏡頭時縮成短焰，不把掛在背上的劍拉成一整條光柱。
export const bladeVertex = `
uniform vec3 base,tip;
varying vec2 q,axis;
varying float len;
void main(){
  vec3 a=(viewMatrix*vec4(base,1.)).xyz,b=(viewMatrix*vec4(tip,1.)).xyz;
  vec2 delta=b.xy-a.xy;
  len=max(.001,length(delta));
  axis=len<=.001?vec2(0,1):delta/len;
  vec2 perp=vec2(-axis.y,axis.x);
  q=vec2(mix(-.29,len+.29,uv.x),.58*(uv.y-.5));
  vec3 p=mix(a,b,clamp(q.x/len,0.,1.));
  p.xy=a.xy+axis*q.x+perp*q.y;
  p.z+=.025;
  gl_Position=projectionMatrix*vec4(p,1.);
}`

export const bladeFragment = field + `
uniform float clock,ice,level,pulse,width;
varying vec2 q,axis;
varying float len;
#ifdef HEAT
uniform sampler2D screenPatch;
uniform vec2 corner;
uniform float warp;
#endif
void main(){
  float x=clamp(q.x/len,0.,1.);
  float edge=width*(1.-.23*x)*(1.-smoothstep(.84,1.,x));
  float dist=length(q-vec2(x*len,0.));
  float front=1.-smoothstep(level*1.24-.22,level*1.24,x);
  float gain=front*smoothstep(0.,.23,level);
  if(gain<.001)discard;
  float rim=ridge(dist-edge,.009)*smoothstep(0.,.03,x);
  float core=ridge(dist,.043);
  float halo=exp(-dist*19.);
  float wave=ridge(x-level,.16)*pulse*exp(-dist*25.);
  vec3 hot=vec3(1.,.23,.018),cold=vec3(.68,.9,1.);
  vec3 color=mix(hot,cold,ice);
  #ifdef SIMPLE
    // 遠景只做一次雜訊，保留火舌方向與冷霧流動，沒有畫面拷貝。
    vec2 drift=vec2(axis.y,axis.x)*(1.-2.*ice);
    vec2 r=q-drift*.045;
    float d=length(r-vec2(clamp(r.x,0.,len),0.));
    float n=noise(q*vec2(24.,12.)-drift*clock*4.);
    float tail=1.-smoothstep(.015,.04+.12*n,d);
    gl_FragColor=vec4(color+vec3(.58)*rim,gain*(halo*.92+rim*.6+tail*(.76-.38*ice)));
  #else
    vec2 up=vec2(axis.y,axis.x)*(1.-2.*ice);
    vec2 p=vec2(dot(q,vec2(up.y,-up.x)),dot(q,up));
    float t=clock*(1.-.54*ice);
    float n=noise(p*vec2(17.,7.)-vec2(0.,t*5.));
    float w=noise(p*vec2(46.,19.)+vec2(n*2.,-t*10.));
    float tongues=pow(abs(sin(32.*p.x+4.*n+t+1.8*w)),2.);
    float h=(.025+.142*n+.052*w+.088*tongues*n)*(1.+.22*pulse);
    vec2 r=q-up*h*.48;
    float a=clamp(r.x/len,0.,1.);
    float d=length(r-vec2(a*len,0.));
    float plume=1.-smoothstep(.012,h*.68+.02,d+.044*(w-.36));
    float flame=smoothstep(.23,.79,plume)*(.55+.55*w);
    flame+=.14*ridge(plume-.58,.12);
    float light=halo*.56+core*.48+rim*.7+wave;
    // 星芒中心只在刀身上移動，靠近尖端先淡出。
    float travel=fract(clock*.64)*2.-.3;
    float glint=ridge(q.x/len-travel,.065);
    float onBlade=smoothstep(.01,.1,travel)*(1.-smoothstep(.9,1.,travel));
    float crystal=veins(vec2(q.x*19.,q.y*26.));
    vec3 fire=mix(vec3(1.,.066,.004),vec3(1.,.75,.058),flame*flame);
    fire+=vec3(.16,.38,.45)*(rim+wave+.48*core);
    vec3 frost=mix(vec3(.72,.87,.96),vec3(.96,1.,1.),clamp(crystal*core+rim+.46*core,0.,1.));
    frost+=vec3(.64,.84,.99)*(glint*onBlade+wave);
    float star=onBlade*(glint*ridge(q.y,.087)+ridge(q.y,.003)*ridge(q.x/len-travel,.16));
    float alpha=mix(flame*1.16,.42*plume*(.46+w)+star,ice)+light*mix(.73,.39,ice);
    vec3 rgb=mix(fire,frost,ice);
    #ifdef HEAT
    if(warp>.5 && ice<.5){
      vec2 tex=(gl_FragCoord.xy-corner)/256.;
      float border=min(min(tex.x,tex.y),min(1.-tex.x,1.-tex.y));
      float distortion=smoothstep(.0,.04,border)*plume*(1.-smoothstep(.06,.23,d));
      vec3 bent=texture2D(screenPatch,tex+vec2(n-.5,w-.5)*.025).rgb;
      rgb=mix(rgb,mix(bent,rgb,clamp(alpha,0.,1.)),smoothstep(.0,.04,border));
      alpha=max(alpha,distortion*.8);
    }
    #endif
    gl_FragColor=vec4(rgb,gain*min(1.,alpha)*(1.-smoothstep(.23,.285,dist)));
  #endif
}`

export const ribbonVertex = `
varying vec2 v;
void main(){ v=uv; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`
export const ribbonFragment = field + `
uniform float clock,ice;
varying vec2 v;
void main(){
  float u=v.x,t=v.y;
  vec2 flow=vec2(t*14.-clock*3.,u*5.-clock*6.);
  float n=noise(flow),f=noise(flow*2.36+n);
  float tongue=.45*n+.27*f+.28*noise(vec2(t*37.,clock*9.));
  float lick=noise(vec2(t*32.-clock*5.,u*3.-clock*8.+n));
  float edge=.65+.33*tongue+.28*(lick-.48);
  edge=min(.99,edge);
  float body=smoothstep(.05,.63,u+.35*(f-.5))*(1.-smoothstep(edge-.15,edge,u));
  float core=ridge(u-.62-.055*n,.069)+.44*ridge(u-.54-.06*f,.026);
  float tail=1.-smoothstep(.33+.45*tongue,.84+.16*f,t);
  float spark=smoothstep(.63,.87,lick)*smoothstep(.59,.85,u)*body;
  vec3 flame=mix(vec3(1.,.08,.003),vec3(1.,.63,.04),core+.29*f);
  vec3 mist=mix(vec3(.18,.65,.97),vec3(.92,.99,1.),.76*n+.36*f);
  vec3 c=mix(flame+vec3(.58,.48,.0)*spark,mist,ice)+vec3(1.,.92,.63)*core*.48;
  float density=mix(body*(.54+.71*f),body*(.35+.67*n)+.19*veins(v*8.)*body,ice);
  gl_FragColor=vec4(c,tail*(1.-.51*t)*(density+core*.92));
}`

export const surfaceVertex = `
varying vec2 v;
void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
export const surfaceFragment = field + `
uniform float ice,level;
varying vec2 v;
void main(){
 float d=length(v-.5)*2.;
 gl_FragColor=vec4(mix(vec3(1.,.31,.035),vec3(.1,.6,1.),ice),.48*level*pow(max(0.,1.-d*d),3.));
}`

// 以綁定姿勢的座標計算斑塊。頂點隨骨架移動，紋路不在毛皮上滑動。
export const skinVertex = `
#include <common>
#include <skinning_pars_vertex>
uniform vec3 center;
uniform float radius;
varying vec3 offset;
void main(){
  #include <skinbase_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  offset=(position-center)/radius;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(transformed,1.);
}`
export const skinFragment = field + `
uniform float age,ice,growth,level;
varying vec3 offset;
void main(){
  float d=length(offset);
  if(d>growth*1.13)discard;
  vec2 p=offset.xy+offset.z*vec2(.72,-.64);
  vec2 b=offset.yz+offset.x*vec2(-.35,.73);
  float n=.55*noise(p*5.)+.45*noise(b*6.);
  float f=noise(p*24.+noise(b*15.)*2.);
  float edge=growth*(.78+.23*n+.11*f)-d;
  if(edge<=0.)discard;
  float mask=smoothstep(.0,.09,edge);
  vec3 col;
  if(ice>.5){
    float crystals=veins(p*4.5+.45*n)+.52*veins(b*9.);
    float rim=1.-smoothstep(.01,.094,edge);
    col=mix(vec3(.14,.38,.53),vec3(.94,1.,1.),clamp(.39*n+.19*f+.73*crystals+.88*rim,0.,1.));
    mask*=.37+.46*f+.28*rim;
  }else{
    float hot=1.-smoothstep(.04,.69,age);
    float embers=smoothstep(.5,.85,f)*(.5+n)+.68*ridge(edge-.13,.11)*n;
    col=vec3(.036,.016,.009)+vec3(1.55,.32,.012)*hot*(embers+.17*n);
    mask*=.78+.21*n;
  }
  gl_FragColor=vec4(col,level*mask);
}`

export const flameVertex = `
varying vec2 v;
void main(){
  v=uv;
  vec4 anchor=viewMatrix*instanceMatrix[3];
  anchor.xy+=vec2(position.x,uv.y-.1)*length(instanceMatrix[1].xyz);
  gl_Position=projectionMatrix*anchor;
}`
export const flameFragment = field + `
uniform float age,level;
varying vec2 v;
void main(){
  float n=noise(vec2(v.x*4.+gl_FragCoord.x*.002,v.y*5.-age*11.));
  float x=v.x-.5+v.y*(n-.5)*.55;
  float fire=1.-smoothstep(.0,.42,abs(x)+v.y*.45-.16*n);
  gl_FragColor=vec4(vec3(1.,.12+.72*fire,.02),level*fire*(1.-smoothstep(.68,.96,v.y)));
}`

export const steelVertex = `
uniform vec3 base,tip;
varying vec2 bladeCoord;
void main(){
  vec3 delta=tip-base;
  vec3 w=(modelMatrix*vec4(position,1.)).xyz-base;
  float x=dot(w,delta)/max(dot(delta,delta),.00001);
  bladeCoord=vec2(x,length(w-x*delta));
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
export const steelFragment = field + `
varying vec2 bladeCoord;
uniform float clock,ice,level,width;
void main(){
  float x=bladeCoord.x;
  if(x<0.||x>1.)discard;
  float r=bladeCoord.y/(width*max(.15,1.-smoothstep(.81,1.,x)));
  float sweep=1.-smoothstep(1.15*level-.15,1.15*level,x);
  vec2 p=vec2(x*13.,r*1.4);
  float filigree=veins(p+.18*noise(p*2.))+.43*veins(p*2.6)+.21*noise(p*4.);
  float bevel=smoothstep(.24,1.18,r);
  float reflection=ridge(x-fract(clock*.64)*2.+.3+r*.032,.102);
  vec3 iceColor=mix(vec3(.21,.47,.63),vec3(.57,.83,.98),bevel)+filigree*.76+reflection*.83;
  vec3 heat=mix(vec3(.56,.075,.012),vec3(1.,.79,.23),bevel);
  gl_FragColor=vec4(mix(heat,iceColor,ice),sweep*min(.96,.43+.55*bevel+.38*ice*filigree));
}`

export const flareVertex = `
varying vec2 v;
void main(){
  v=uv;
  vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
  center.xy+=position.xy*length(modelMatrix[0].xyz);
  center.z+=.09;
  gl_Position=projectionMatrix*center;
}`
export const flareFragment = field + `
varying vec2 v;
uniform float ice,level;
void main(){
  vec2 p=(v-.5)*2.;
  float r=length(p),a=atan(p.y,p.x),t=1.-level;
  float n=noise(p*6.-t*2.)*.65+noise(p*14.)*.35;
  float ring=ridge(r-.15-.57*t+.24*(n-.4),.19);
  float rays=pow(abs(cos(3.*a)),26.)*ridge(r-.37,.48);
  float burn=ring*(.55+n)+max(0.,.74-r)*n;
  float cold=rays+.48*veins(p*4.)*ring;
  vec3 c=mix(vec3(1.,.15+.51*n,.01),vec3(.31,.81,1.),ice);
  gl_FragColor=vec4(c,mix(burn,cold,ice)*level*(1.-smoothstep(.81,1.,r)));
}`
