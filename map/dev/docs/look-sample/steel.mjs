// GS1 展示用。既有手繪紋理、護手及握柄保留；所有距離在 weaponFX 局部空間計算。
const metal = `
varying vec3 smith;
uniform samplerCube field;
uniform float seconds, pulse, front, dusk;
float ridge(float x,float w){return 1.-smoothstep(w,w+max(.00023,fwidth(x)),abs(x));}
float randSteel(vec2 v){return fract(sin(dot(v,vec2(45.31,79.1)))*19237.171);}
float score(vec2 v){
 vec2 s=vec2(v.x*72.,v.y*680.);
 float a=randSteel(floor(s));
 return smoothstep(.85,.99,a)*(1.-smoothstep(.0,.5,abs(fract(s.x)-.5)))*
  (1.-smoothstep(.07,.32,abs(fract(s.y)-.5)))*(1.-smoothstep(.7,2.1,fwidth(s.y)));
}
vec3 steel(vec3 old,vec3 n,vec3 v){
 float y=smith.y,x=smith.x;
 float mask=smoothstep(.295,.43,y-.9*abs(x));
 if(mask<.001)return old;
 float t=clamp((y-.345)/1.054,0.,1.);
 float w=.076*(1.-.935*smoothstep(1.292,1.406,y)),d=abs(x)/w;
 float bevel=smoothstep(.65,.79,d),lip=smoothstep(.89,1.,d);
 float scratches=score(mat2(.74,.67,-.67,.74)*smith.xy)+score(mat2(.82,-.57,.57,.82)*smith.xy);
 vec3 r=inverseTransformDirection(reflect(-normalize(v),n),viewMatrix);
 r.y+=.058*sin(34.*y+21.*x)+.07*sin(170.*x)+.39*sign(x)*bevel;
 vec3 env=textureCube(field,normalize(r)).rgb;
 float sky=smoothstep(-.34,.47,r.y);
 float band=pow(.5+.5*cos(10.*r.y+4.*y+.8),6.);
 vec3 cool=mix(vec3(.026,.058,.10),vec3(.28,.48,.63),sky);
 vec3 iron=cool*(.52+.43*band)+env*.58+vec3(.45,.58,.69)*band;
 iron*=.37+.56*smoothstep(.10,.68,d);
 iron*=1.-.67*ridge(d-.665,.024);
 iron+=vec3(.56,.74,.84)*(.72*ridge(d-.71,.012)+.39*bevel+.75*lip);
 iron+=vec3(.74,.85,1.)*(scratches*.85+.44*ridge(d-.23,.011));
 iron=mix(iron,old,.15);
 iron*=mix(1.,.46,dusk);
 float groove=ridge(x,.009*(1.-t*.80));
 iron*=1.-groove*.87;
 float spark=pow(.5+.5*cos(12.*t-2.15*seconds),9.);
 float sigil=abs(x)+.39*abs(y-.486);
 float endcap=1.-smoothstep(.90,.985,t);
 float surge=smoothstep(-.09,.03,front-t);
 float strength=.36+.93*spark+1.7*pulse*surge;
 vec3 ice=vec3(.035,.75,1.);
 float line=ridge(x,.0022+.0016*spark);
 iron+=(ice*(line+.23*exp(-abs(x)*137.))+.35*line*line*vec3(.55,1.,1.))*strength*endcap;
 iron+=vec3(1.,.59,.18)*ridge(sigil-.021,.0011);
 iron+=ice*ridge(sigil-.014,.0013)*strength;
 float edge=ridge(d-.91,.045)+.53*bevel+.31*exp(-abs(d-.76)*8.);
 iron+=pulse*edge*surge*vec3(.16,1.32,2.4);
 iron+=pulse*exp(-pow(abs(front-t)*7.,2.))*vec3(.47,.95,1.65);
 return mix(old,iron,mask);
}`

export function forge(T,sword,probe,night){
 const base=sword.material, mat=base.clone()
 const uniforms={field:{value:probe},dusk:{value:+night},seconds:{value:0},pulse:{value:0},front:{value:0},socketSpace:{value:sword.matrix.clone()}}
 mat.onBeforeCompile=function(sh,r){
  base.onBeforeCompile.call(this,sh,r)
  Object.assign(sh.uniforms,uniforms)
  sh.vertexShader='varying vec3 smith;uniform mat4 socketSpace;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n smith=(socketSpace*vec4(position,1.)).xyz;')
  sh.fragmentShader=sh.fragmentShader.replace('void main() {',metal+'\nvoid main() {').replace('gl_FragColor = vec4( outgoingLight,','gl_FragColor = vec4( steel(outgoingLight,normal,vViewPosition),')
 }
 mat.customProgramCacheKey=()=>base.customProgramCacheKey()+'-look66'
 return {set(on){sword.material=on?mat:base},update(time,p,f){
  uniforms.seconds.value=time;uniforms.pulse.value=p;uniforms.front.value=f
 },dispose(){sword.material=base;mat.dispose()}}
}
