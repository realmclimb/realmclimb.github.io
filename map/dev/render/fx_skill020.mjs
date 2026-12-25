import {sheet020} from './fx_plane020.mjs'
// v0.20 新技能的特效。先做兩招樣板：崩山斬（裂地、岩板隆起、碎石、塵土）、交叉斬（兩道刀光交成紅色十字）。
// 掛點照 skill_motion.mjs 的提示點：呼叫端收到 W.cue(名稱, 施放中的技能, 資料) 就原樣轉給 cue()，這裡不碰規則與數值。
// 座標是場景公尺（Y 朝上），dir＝面向（0 朝 +Z，順著 rotation.y）。石頭用現成的 Meshy 石塊，跟地圖同一套筆觸。
import { createFlow, FLOW } from './fx_flow020.mjs'
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }

const NOISE = `
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return .55*noise(p)+.29*noise(p*2.03+7.1)+.16*noise(p*4.1+3.7);}`
const WORLD = 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}'

// ---------- 武器走過的軌跡 ----------
// v.x：0 刀根 → 1 刀尖；v.y：0 剛揮過 → 1 快消失。白天草地很亮，所以用「蓋過去」的混合，不只加亮
const TRAIL = NOISE + `
uniform vec3 hot,body,deep;uniform float seed,power;varying vec2 v;
void main(){
  float u=v.x,t=v.y,streak=.62*noise(vec2(u*34.+seed,t*2.6))+.38*noise(vec2(u*88.,t*5.+seed)),tear=fbm(vec2(t*6.+seed,u*3.4));
  float live=pow(max(0.,1.-t),1.35);
  float sheet=smoothstep(-.12+.80*t,.80,u+.34*(streak-.5))*(1.-smoothstep(.965,1.,u))*smoothstep(-.12,.34,1.-t+.9*(tear-.62));
  float lip=exp(-pow((u-.945)*26.,2.))*(1.-smoothstep(.0,.85,t));
  vec3 c=mix(deep,body,smoothstep(.10,.90,u*.70+.55*streak-.45*t));
  c=mix(c,hot,clamp(lip*1.25+pow(u,7.)*(1.-t)*.7,0.,1.));
  #ifdef FINE
  sheet*=.55+.9*noise(vec2(u*190.+seed,t*9.));sheet*=smoothstep(.02,.30,noise(vec2(t*42.+seed,u*7.))+.9*(1.-t)*u);
  #endif
  float a=power*live*smoothstep(1.,.86,t)*clamp(sheet*(.38+.80*streak)+lip,0.,1.);
  gl_FragColor=vec4(c*a*(1.+.35*lip),a*.92);
}`

// ---------- 迴身橫掃的刀光：照劍尖每一格的方位、高度鋪成的一圈 ----------
// v.x：0 內緣 → 1 外緣；v.y：0 劍剛經過 → 1 快消失；arc：從起掃算起轉了幾弧度。筆觸順著掃的方向拉長
const RING_V = 'attribute float side;varying vec2 v;varying float arc,facing;void main(){facing=dot(normal.xz,normalize(cameraPosition-position).xz);v=uv;arc=side;vec4 p=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;vec4 near=projectionMatrix*vec4(p.xy,min(p.z+.45,-.3),1.);gl_Position.z=near.z/near.w*gl_Position.w;}'
const RING_F = NOISE + `
uniform vec3 hot,body,deep;uniform float seed,power,thin,wall;uniform vec2 ends;varying vec2 v;varying float arc,facing;
void main(){
  float u=v.x,t=clamp(v.y,0.,1.),silk=.6*noise(vec2(u*21.+seed,arc*1.15))+.4*noise(vec2(u*55.,arc*2.6+seed)),tear=fbm(vec2(arc*2.3+seed,u*3.2));
  float back=mix(-.08,.84,pow(t,.62)); // 越舊越往外緣收窄，頭寬尾尖
  // 前緣：劍身那一段貼著劍，越往外越晚亮，收成一道往後彎的鐮刀形，不是一條直切
  float ragged=.030*(noise(vec2(u*34.,seed))-.5)*u,lead=smoothstep(.0,.018+.030*u,t-.085*pow(max(0.,u-.34),1.5)-ragged*.6);
  float sheet=smoothstep(back-.10,back+.60,u+.46*(silk-.5)),cut=1.-smoothstep(.93,.995,u+.09*(noise(vec2(arc*13.,seed))-.5));
  float lip=exp(-pow((u-.915+.03*(noise(vec2(arc*4.,seed+3.))-.5))/mix(.034,.014,t),2.))*(1.-smoothstep(.35,.95,t))*(.55+.45*noise(vec2(arc*7.,seed+9.))),head=exp(-t*11.)*smoothstep(-.10,.22,u);
  #ifdef FINE
  float hair=.6*noise(vec2(u*150.+seed*5.,arc*4.))+.4*noise(vec2(u*310.,arc*9.+seed));sheet*=mix(1.,.22+1.40*hair,.5+.5*t);lip*=.62+.7*noise(vec2(arc*24.,u*30.));
  #endif
  float gone=smoothstep(t*1.35-.34,t*1.35,tear*.62+.42*u),live=pow(1.-t,1.05);
  vec3 c=mix(deep,body,smoothstep(.10,.95,.45*u+.75*silk-.20*t));c=mix(c,hot,clamp(lip*(1.-.45*thin)+head*(.30+.45*silk)+pow(u,9.)*(1.-t)*.25,0.,1.));
  float strand=smoothstep(.50,.80,noise(vec2((u+.34*(noise(vec2(arc*.85,seed+5.))-.5))*15.+seed*3.,arc*.55)))*smoothstep(.0,.25,u)*(1.-smoothstep(.75,1.,u))*smoothstep(.18+.42*t,.50+.42*t,noise(vec2(arc*1.7+seed,u*6.))); // 餘光是幾縷斷續的絲，不是一條正圓的線
  float a=power*live*lead*gone*cut*clamp(mix(sheet*(.46+.80*silk)+lip+head*.42,strand*1.1+lip*.30*smoothstep(.45,.75,noise(vec2(arc*1.3,seed+1.))),thin),0.,1.);
  if(wall>.5){ // 風牆：由草面往上散掉的斜絲，上下都沒有邊線
    float lean=noise(vec2(u*7.+arc*2.2+seed,arc*1.1)),gust=smoothstep(.24,.78,.55*lean+.45*silk+.12*u);
    // u=0 是頂緣。弧長與年齡分開，停劍後的最新一列也維持透明。
    // 兩端各留三成弧長消散。雜紋只調整過渡內部，端點必為透明。
    float along=clamp(min(ends.x-arc,arc-ends.y)/max(.001,.30*(ends.x-ends.y)),0.,1.);
    float eddy=noise(vec2(arc*3.2-t*4.0+seed,u*4.+t*2.))-.5;
    float fringe=along+eddy*along*(1.-along)*.66;
    float softness=smoothstep(.0,.38,u)*smoothstep(.0,1.,fringe);
    // 視線與風帶相切處只柔化透明度，不移動頂點。
    softness*=smoothstep(.18,.84,abs(facing)+.105*eddy);
    a=softness*min(.92,power*live*lead)*gust*smoothstep(-.10+.45*t,.62,u+.40*(lean-.5))*(1.-smoothstep(.72,1.,u))*(.55+.45*tear);c=mix(body,hot,.25*gust);
  }
  gl_FragColor=vec4(c*a*(1.+.35*lip*(1.-wall)),a*.93);
}`

// 只把深度往鏡頭拉近 0.9 公尺（位置不動）：砍在怪身上時光蓋得過牠的身體，又還在主角後面
const NEAR = 'vec4 near=projectionMatrix*vec4(p.xy,min(p.z+.9,-.3),1.);gl_Position.z=near.z/near.w*gl_Position.w;'

// ---------- 斜斬的刀光：兩頭收尖的一道光刃，芯白熱、兩側是順著刀走的紅色拉絲 ----------
// 揮砍平面從背後看幾乎是側面，光照平面畫只剩一條線；所以寬度方向轉向鏡頭，前後左右看都有厚度
const SLASH_V = `
uniform vec3 mid,up,fwd;uniform float radius,tall,wide,from,to;
varying vec2 v;varying float turn;
void main(){
  v=uv;float a=mix(from,to,uv.x),lens=pow(max(0.,sin(3.14159*clamp(uv.x,0.,1.))),.62);
  vec3 c=mid+up*(sin(a)*tall)+fwd*(cos(a)*radius),run=normalize(up*(cos(a)*tall)-fwd*(sin(a)*radius)),eye=normalize(cameraPosition-c);
  vec3 side=cross(run,eye);float flat_=length(side);side/=max(.12,flat_);
  // 弧線正對著鏡頭彎過去的那一段，光帶會翻面：先收窄、淡掉，不留平頭的切口
  turn=smoothstep(.01,.10,flat_);
  c+=side*(uv.y-.5)*wide*(.10+.90*lens)*mix(.25,1.,turn);
  vec4 p=viewMatrix*vec4(c,1.);gl_Position=projectionMatrix*p;${NEAR}
}`
const SLASH_F = NOISE + `
uniform vec3 hot,body,deep;uniform float age,sweep,fade,seed;varying vec2 v;varying float turn;
void main(){
  float s=v.x,x=(v.y-.5)*2.,d=abs(x),tip=pow(max(0.,sin(3.14159*s)),.5),head=1.-smoothstep(sweep-.05-.13*smoothstep(0.,.7,d),sweep+.005,s),since=clamp((sweep-s)*1.4,0.,1.);
  // 拉絲：橫向很密、順著刀很長，一根根長短不同
  float k=x*9.+seed*3.,row=floor(k),len=hash(vec2(row,seed)),silk=.55*noise(vec2(x*26.+seed,s*3.-age*5.))+.45*noise(vec2(x*61.,s*7.-age*9.+seed));
  #ifdef FINE
  // 筆觸：順著刀的細毛絲，外緣一小束一小束地裂開
  float brush=.6*noise(vec2(x*150.+seed*7.,s*12.-age*16.))+.4*noise(vec2(x*310.,s*21.-age*22.+seed)),rag=noise(vec2(s*58.+seed*3.,x*4.-age*6.))-.5;
  d=clamp(d+rag*.30*smoothstep(.22,.75,d)*(.5+fade),0.,1.);silk=clamp(silk*(.52+.95*brush),0.,1.2);
  #endif
  float burn=fbm(vec2(s*8.+seed,x*2.4+age*3.)),gone=smoothstep(fade*1.3-.28,fade*1.3,burn*.55+.45*(1.-d));
  float lead=max(.03,sqrt(clamp((sweep-s)/.20,0.,1.))); // 還在往前掃的那一頭收成尖的，不是平頭
  float core=exp(-pow(d/lead*mix(10.5,19.,fade),2.)),inner=exp(-pow(d/lead*3.1,2.)),fringe=(1.-smoothstep(.22+.55*len*silk*2.*(1.-.45*fade),.42+.60*len*silk*2.,d))*(.25+.95*silk);
  vec3 c=mix(deep,body,smoothstep(.10,.75,fringe+.4*inner));c=mix(c,hot,clamp(core*1.3+inner*.26*(1.-fade),0.,1.));
  float a=head*tip*turn*gone*clamp(core*1.2+inner*.72+fringe*.80,0.,1.)*(1.-smoothstep(.82,1.,fade));
  gl_FragColor=vec4(c*a*(1.+.35*core),a*.90);
}`

// ---------- 十字交會的星芒：永遠面向鏡頭，兩條斜的長芒加一圈短刺 ----------
const STAR_V = 'uniform vec3 mid;uniform float size;varying vec2 v;void main(){v=uv*2.-1.;vec4 p=viewMatrix*vec4(mid,1.);p.xy+=position.xy*size;gl_Position=projectionMatrix*p;' + NEAR + '}'
const STAR_F = NOISE + `
uniform vec3 hot,body;uniform float age,slant,power;varying vec2 v;
void main(){
  float r=length(v),k=1.-smoothstep(0.,1.,age),c=cos(slant),s=sin(slant);
  vec2 a=vec2(c*v.x+s*v.y,-s*v.x+c*v.y),b=vec2(c*v.x-s*v.y,s*v.x+c*v.y);
  float w=.013*k+.0015,ray=w/(abs(a.y)+w)*pow(max(0.,1.-abs(a.x)),2.2)+w/(abs(b.y)+w)*pow(max(0.,1.-abs(b.x)),2.2);
  float ang=atan(v.y,v.x),spike=pow(noise(vec2(ang*9.+31.,2.)),4.)*exp(-r*5.2)*1.3;
  float core=exp(-r*r*mix(95.,190.,age))*1.4+exp(-r*r*16.)*.42*k,m=(ray*.62+spike+core)*k*power*(1.-smoothstep(.82,1.,r));
  vec3 col=mix(body,hot,clamp(core*.9+ray*.5-.10,0.,1.));float al=clamp(m,0.,1.);
  gl_FragColor=vec4(col*min(m,1.25),al*.80);
}`

// ---------- 地裂 ----------
// v.x：離人多遠（0～1），v.y：橫向公尺。裂口裡面照視線往下偏移，看得到土壁和底下的金光；草坪上也看得出是一道溝，不是貼紙
const CRACK_V = `
attribute float side;varying vec2 v;varying vec3 wp;
void main(){v=vec2(uv.x,side);wp=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`
const CRACK_F = NOISE + `
uniform float len,grow,heat,fade,seed,day;uniform vec3 along,across,soil,lit;varying vec2 v;varying vec3 wp;
float mid(float s){return .20*(noise(vec2(s*1.7+seed,1.))-.5)+.13*(noise(vec2(s*5.1+seed,4.))-.5)+.05*(noise(vec2(s*13.,seed))-.5);}
float wide(float s,float q){return (.095+.250*pow(max(0.,1.-s/len),.55))*(.62+.76*noise(vec2(s*3.3+q*9.+seed,q*5.)))*smoothstep(.0,.35,s)*(1.-smoothstep(grow-.45,grow,s));}
float twig(float s,float x){ // 往兩側岔出去的細縫
  float d=9.;for(int i=0;i<7;i++){float k=float(i),s0=.35+k*.66+.3*hash(vec2(k,seed)),dir=mod(k,2.)<.5?1.:-1.,q=(x-mid(s0))*dir;
    float run=s-s0-q*(.75+.6*hash(vec2(k,3.)))-.05*sin(q*31.+k),l=.24+.40*hash(vec2(k,7.));
    if(q>0.&&q<l&&s0<grow)d=min(d,abs(run)/(.022*(1.-q/l)+.003));}
  return 1.-smoothstep(.6,1.4,d);}
void main(){
  float s=v.x*len,x=v.y,c=mid(s),w=wide(s,step(c,x)),d=abs(x-c);
  vec3 eye=normalize(cameraPosition-wp);vec2 slip=-vec2(dot(eye,along),dot(eye,across))/max(.35,eye.y);
  float open=1.-smoothstep(grow-.45,grow,s),hole=(1.-smoothstep(w*.86,w+.008,d))*smoothstep(.0,.30,open),arm=twig(s,x)*open;
  // 往下走三層：第一層是土壁，越深越亮
  float depth=0.;for(int i=1;i<=6;i++){float h=.045*float(i);float xx=x+slip.y*h,ss=s+slip.x*h;float ww=wide(ss,step(mid(ss),xx))*(1.-h*1.7);if(abs(xx-mid(ss))<ww)depth=float(i)/6.;else break;}
  float grain=fbm(vec2(s*16.,x*22.)+seed),pulse=.86+.14*sin(s*9.-heat*7.);
  vec3 wall=soil*(.20+.40*grain)*lit,fire=mix(vec3(.62,.16,.02),mix(vec3(1.,.55,.12),vec3(1.,.94,.70),smoothstep(.55,1.,depth*(.7+.5*grain))),smoothstep(.15,.7,depth));
  fire*=mix(vec3(.55,.10,.03),vec3(1.),smoothstep(.0,.62,heat)); // 漸漸冷掉：白金 → 橘 → 暗紅
  vec3 inside=mix(wall,fire,smoothstep(.12,.75,depth*(.65+.6*grain))*heat*pulse);
  float rim=(1.-smoothstep(0.,.055+.05*grain,d-w))*(1.-hole),crumb=smoothstep(.52,.75,grain)*(1.-smoothstep(.05,.30,d-w))*(1.-hole);
  vec3 dirt=soil*(.55+.75*grain)*lit;
  // 裂口兩側翻出來的泥土：邊緣用雜訊打散，和倒伏的草交錯，不是一塊平滑的色塊
  float patch_=fbm(vec2(s*1.9,x*2.3)+seed*3.1),bare=smoothstep(.10,-.16,d-(.22+1.45*patch_*patch_+.22*grain))*smoothstep(.0,.5,open)*smoothstep(-.1,.5,s)*(.62+.38*smoothstep(.30,.62,grain));
  float a=max(hole,arm*.9);vec3 col=mix(mix(dirt,vec3(1.,.62,.20),mix(.75,.35,day)*heat*rim),mix(inside,mix(wall*.5,vec3(1.,.66,.24),heat*.8),arm*(1.-hole)),a);
  a=max(a,max(rim*.92,crumb*.85)*open*smoothstep(.05,.3,s));
  col=mix(dirt*(.72+.5*fbm(vec2(s*7.,x*9.)+seed)),col,a>.001?a/max(a,bare):0.);a=max(a,bare*.94);
  float halo=exp(-max(0.,d-w)*mix(7.,18.,day))*heat*.42*open*smoothstep(0.,.5,s);
  gl_FragColor=vec4((col*a+mix(vec3(1.,.55,.16),vec3(1.,.48,.16),day)*halo*(1.-a))*fade,max(a,halo*.7*day)*fade);
}`
// 從裂口往上透出的光幕
const CURTAIN_F = NOISE + `
uniform float len,grow,heat,seed,day;varying vec2 v;
void main(){float s=v.x*len,h=v.y,n=noise(vec2(s*5.+seed,h*1.2-heat*2.)),m=noise(vec2(s*17.,seed));
  float top=(.30+.70*n*(1.-.55*v.x))*mix(1.,.55,day),a=pow(max(0.,1.-h/top),1.7)*(.35+.65*m)*(.35+.65*smoothstep(0.,.10,h))*heat*(1.-smoothstep(grow-.35,grow,s))*smoothstep(0.,.35,s);
  // 白天草地是亮黃綠，金光加上去只會更黃：改用白熱芯、窄窄一圈橘邊，而且蓋過草色。橘色一多就像著火
  vec3 c=mix(mix(vec3(1.,.56,.12),vec3(1.,.50,.20),day),vec3(1.,.96,.84),pow(max(0.,1.-h),mix(2.4,1.1,day)));a*=mix(1.,.55,day);gl_FragColor=vec4(c*a*.95,a*mix(.16,.80,day));}`

// 光柱：繞著直軸轉向鏡頭，從背後順著裂口看過去也有亮度。at.w＝寬、look＝(高, 亂數, 出現的時刻, 0)
const SHAFT_V = `
attribute vec4 at,look;uniform float now;varying vec2 v;varying float a,k;
void main(){v=vec2(uv.x*2.-1.,uv.y);k=look.y;float t=now-look.z;a=t<0.?0.:min(1.,t*22.)*pow(max(0.,1.-t/.62),1.5);
  vec3 e=cameraPosition-at.xyz;vec2 s=normalize(vec2(e.z,-e.x)+1e-4);vec3 p=at.xyz+vec3(s.x,0.,s.y)*position.x*at.w+vec3(0.,uv.y*look.x*(.55+.45*min(1.,t*9.)),0.);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`
const SHAFT_F = NOISE + `
uniform float now,day;varying vec2 v;varying float a,k;
void main(){float x=v.x*(1.+.45*v.y),ray=.45+.75*pow(noise(vec2(x*5.+k*40.,now*3.)),1.6)+.35*noise(vec2(x*15.+k*9.,now*5.));
  float g=exp(-x*x*4.6)*(1.-smoothstep(.72,1.,abs(v.x)))*pow(max(0.,1.-v.y),1.55)*ray*a;vec3 c=mix(mix(vec3(1.,.46,.07),vec3(1.,.52,.22),day),vec3(1.,.95,.80),clamp(g*1.25+.25*(1.-v.y)+.35*day,0.,1.));g*=mix(1.,.50,day);gl_FragColor=vec4(c*g,g*mix(.55,.85,day));}`

// ---------- 塵土：一團團有受光面的煙，不是平的圓點 ----------
const PUFF_V = `
attribute vec4 at,look;attribute float floorY;varying vec2 v;varying vec4 k;varying float sun,lift;uniform vec3 sunDir;
void main(){v=uv*2.-1.;k=look;vec4 p=viewMatrix*vec4(at.xyz,1.);p.xy+=position.xy*2.*at.w;p.z+=at.w*.35;
  lift=at.y-floorY+dot(viewMatrix[1].xyz,vec3(position.xy*2.*at.w,0.));
  vec3 s=normalize((viewMatrix*vec4(sunDir,0.)).xyz);sun=0.;gl_Position=projectionMatrix*p;}`
const PUFF_F = NOISE + `
uniform vec3 tint,ambient,sunCol,sunView;uniform float airy,moonDust;varying vec2 v;varying vec4 k;varying float lift;
void main(){
  float r=length(v);if(r>1.)discard;float c=cos(k.y),s=sin(k.y);vec2 q=mat2(c,s,-s,c)*v;
  float n=fbm(q*2.1+k.z*17.),f=fbm(q*5.3+k.z*31.-k.w*.6),body=1.-smoothstep(.20,1.,r+.62*(n-.46)+.22*(f-.5));
  float a=body*k.x*smoothstep(.02,.5,body+.35*f);if(a<.004)discard;
  #ifdef SOFT
  a*=smoothstep(-.03,.26,lift); // 貼地那一側慢慢淡掉，和地面沒有切線
  // 往光的方向多看兩層，厚的地方自己擋住自己
  vec2 toSun=mat2(c,s,-s,c)*sunView.xy;float thick=0.;for(int i=1;i<=2;i++){vec2 w=q+toSun*.20*float(i);thick+=smoothstep(.95,.25,length(w)+.6*(fbm(w*2.1+k.z*17.)-.46));}
  float self=exp(-thick*.62);
  #else
  float self=1.;
  #endif
  self=mix(self,1.,airy*.85); // 薄塵：光透得過去，不互相遮成黑的
  float e=.09;vec2 g=vec2(fbm((q+vec2(e,0.))*2.1+k.z*17.)-n,fbm((q+vec2(0.,e))*2.1+k.z*17.)-n)/e;g=mat2(c,-s,s,c)*g;
  vec3 N=normalize(vec3(v*.95+g*.75,sqrt(max(.05,1.-r*r))));
  float day=clamp(.20+.85*dot(N,sunView),0.,1.);day=mix(day,.55+.30*day,airy);vec3 col=tint*(ambient*(1.20+.55*N.y*(1.-airy))+sunCol*day*1.65*self)*(.80+.40*n);
  // 夜間只留下薄薄的劍光反射，外緣先消散。白天沿用原色與透明度。
  if(moonDust>0.){
    col=mix(col,vec3(.265,.235,.365)*(.84+.32*n),moonDust);
    a*=mix(1.,.36*(1.-smoothstep(.28,.98,r)),moonDust);
  }
  gl_FragColor=vec4(col*a,a);
}`

// ---------- 亮屑：照飛行方向拉長 ----------
const SPARK_V = `
attribute vec4 at,vel;attribute vec3 col;varying vec2 v;varying vec3 c;varying float a;
void main(){v=position.xy*2.;c=col;a=vel.w;vec4 p=viewMatrix*vec4(at.xyz,1.);vec2 d=(viewMatrix*vec4(vel.xyz,0.)).xy;float l=length(d);d=l>.001?d/l:vec2(0,1);
  #ifdef TAIL
  p.xy+=d*(position.y-.35)*at.w*(1.+min(16.,l*1.7))
  #else
  p.xy+=d*position.y*at.w*(1.+min(7.,l*.75))
  #endif
  +vec2(-d.y,d.x)*position.x*at.w*1.5;gl_Position=projectionMatrix*p;}`
const SPARK_F = 'varying vec2 v;varying vec3 c;varying float a;\n#ifdef TAIL\nfloat len(float y){return y>0.?y*2.4:-y;}\n#else\nfloat len(float y){return abs(y);}\n#endif\nvoid main(){float y=min(1.,len(v.y)),w=.55*pow(max(0.,1.-y),.8)+.02,x=v.x/w,g=exp(-x*x*3.2)*smoothstep(1.,.55,y)*a,h=exp(-x*x*14.)*smoothstep(.9,.1,y);gl_FragColor=vec4(mix(c,vec3(1.,.96,.88),h*.85)*g*1.15,g*.85);}'

export const SCARS = 4 // 畫面上同時最多幾段壓平的草，再多就丟掉最舊的
export const LOOK = {
  gsCrag: { hot: 0xf7fcff, body: 0x9cc7f2, deep: 0x2d5f9e, len: 5 },
  twCross: { hot: 0xfff4ee, body: 0xff2f55, deep: 0x8e0a2c },
  gsSweep: { hot: 0xfffaff, body: 0x8d6cff, deep: 0x34189c, r: 3.15 }, // 紫光：崩山斬是藍弧加橘色地裂、交叉斬紅、收割揮擊淡青，草地黃綠
  twFlow: { hot: FLOW.hot, body: FLOW.body, deep: FLOW.deep },
}
const ARC = { hot: 0xffffff, body: 0x3f9bff, deep: 0x0b3a9c } // 崩山斬的大弧：白芯藍邊，在黃綠草地和夜裡都分得出來

/* 選項
   height(x, z) 地面高度｜rocks() 回傳 Promise<[{ geometry, material }]>（Meshy 石塊，原點在中心、單位公尺）｜light() 回傳 { dir, sun, ambient }（場景現在的光）
   body() 主角的根節點（流影步抄殘影用）｜night() 0 白天～1 深夜｜camera() 現在的鏡頭（塵土受光方向用）｜shake(k, dirX, dirZ) 鏡頭震動｜sound(名稱, 音量, 音高) 音效｜tier 畫質 0～4｜who 誰放的（壓草要分得出是哪一位玩家的哪一招） */
// 相同細度的拓撲只計算一次。每套特效仍有自己的索引緩衝。
const grids=new Map()
function gridIndex(T,n,width=1){
  const key=n*16+width
  if(!grids.has(key)){
    const idx=new Uint16Array(n*width*6)
    let k=0
    for(let i=0;i<n;i++)for(let j=0;j<width;j++){
      const a=i*(width+1)+j,b=a+width+1
      if(width===1){
        idx[k++]=a;idx[k++]=a+1;idx[k++]=b;idx[k++]=b;idx[k++]=a+1;idx[k++]=b+1
      }else{
        idx[k++]=a;idx[k++]=b;idx[k++]=a+1;idx[k++]=a+1;idx[k++]=b;idx[k++]=b+1
      }
    }
    grids.set(key,idx)
  }
  return new T.BufferAttribute(grids.get(key).slice(),1)
}
export function createSkill020(T, scene, { height = () => 0, rocks = null, light = null, shake = () => {}, sound = () => {}, camera = null, body = null, night = null, tier = 1, who = 'me' } = {}) {
  // 畫質：0 低、1 中、2 高（筆觸更細）、3 超高（動態光、有厚度的塵、火星拖尾）、4 極致（空氣扭曲、壓草、餘燼、更多碎屑、裂縫慢慢冷）
  const low = tier === 0, fine = tier >= 2 ? { FINE: 1 } : {}, rich = tier >= 3, top = tier >= 4
  // 地面高度先查好存成 0.4 公尺的格子，再內插。直接查一次要翻過附近所有建築與道具，命中那一格原本得查一千多次，畫面會頓一下
  const real = height, CELL = 0.4, known = new Map(), todo = []
  const probe = (i, j) => { const k = i * 65536 + j; let v = known.get(k); if (v === undefined) known.set(k, (v = real(i * CELL, j * CELL))); return v }
  height = (x, z) => { const a = x / CELL, b = z / CELL, i = Math.floor(a), j = Math.floor(b), f = a - i, g = b - j; return (probe(i, j) * (1 - f) + probe(i + 1, j) * f) * (1 - g) + (probe(i, j + 1) * (1 - f) + probe(i + 1, j + 1) * f) * g }
  const group = new T.Group(), V = () => new T.Vector3(), C = (h) => new T.Color(h), dead = new Set() // 兩刀共用同一片網格，用集合才不會釋放兩次
  group.name = 'fxSkill020'; group.visible = false; scene.add(group)
  const paint = (vertexShader, fragmentShader, uniforms, extra = {}) => { const m = new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation, ...extra }); dead.add(m); return m }
  const add = (g, m, order) => { const o = new T.Mesh(g, m); o.frustumCulled = false; o.visible = false; o.renderOrder = order; group.add(o); dead.add(g); return o }
  const sunDir = V().set(-0.4, 0.75, 0.52).normalize(), sunView = V()
  let randomState = 11
  const rand = () => (randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0) / 4294967296
  let clock = 0, busy = 0
  const day = { value: 1 } // 1＝白天、0＝夜裡

  // 軌跡：兩條（左右手各一），每格取刀根與刀尖，中間補成弧線
  const SUB = low ? 4 : rich ? 12 : 8, MAX = 26
  const trails = [0, 1].map((k) => {
    const n = MAX * SUB, g = new T.BufferGeometry(), pos = new T.BufferAttribute(new Float32Array(n * 6), 3).setUsage(T.DynamicDrawUsage), uv = new T.BufferAttribute(new Float32Array(n * 4), 2).setUsage(T.DynamicDrawUsage)
    const idx=gridIndex(T,n-1)
    g.setAttribute('position', pos); g.setAttribute('uv', uv); g.setIndex(idx)
    const u = { hot: { value: C(0xffffff) }, body: { value: C(0xffffff) }, deep: { value: C(0xffffff) }, seed: { value: k * 7.3 }, power: { value: 1 } }
    return { m: add(g, paint(WORLD, TRAIL, u, { defines: { ...fine } }), 6), u, pos, uv, rows: [], life: 0.16, on: false }
  })
  const cr = (o, a, b, c, d, f) => { const f2 = f * f, f3 = f2 * f; return o.set(0, 0, 0).addScaledVector(a, -0.5 * f3 + f2 - 0.5 * f).addScaledVector(b, 1.5 * f3 - 2.5 * f2 + 1).addScaledVector(c, -1.5 * f3 + 2 * f2 + 0.5 * f).addScaledVector(d, 0.5 * f3 - 0.5 * f2) }
  const p1 = V(), p2 = V()
  function stepTrail(q, dt, blade) {
    for (const r of q.rows) r.t += dt
    while (q.rows.length && q.rows.at(-1).t > q.life) q.rows.pop()
    if (q.on && blade) { q.rows.unshift({ a: blade.root.clone(), b: blade.tip.clone(), t: 0 }); if (q.rows.length > MAX) q.rows.pop() }
    const R = q.rows, n = R.length; q.m.visible = n > 1
    if (n < 2) return
    let k = 0
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < SUB + (i === n - 2 ? 1 : 0); j++) {
      const f = j / SUB, A = R[Math.max(0, i - 1)], B = R[i], D = R[i + 1], E = R[Math.min(n - 1, i + 2)]
      cr(p1, A.a, B.a, D.a, E.a, f); cr(p2, A.b, B.b, D.b, E.b, f); q.pos.setXYZ(k, p1.x, p1.y, p1.z); q.pos.setXYZ(k + 1, p2.x, p2.y, p2.z)
      const t = Math.max(clamp((B.t + (D.t - B.t) * f) / q.life), Math.pow((i + f) / (n - 1), 1.6)); // 最舊的一端一定淡完，起點不留直邊
      q.uv.setXY(k, 0, t); q.uv.setXY(k + 1, 1, t); k += 2
    }
    q.pos.needsUpdate = q.uv.needsUpdate = true; q.m.geometry.setDrawRange(0, Math.max(0, (k / 2 - 1) * 6))
  }

  // 迴身橫掃的一圈：0 主刀光、1 外緣的細線（留得最久，收勢的餘光）、2 從草面捲起來的風牆（超高以上，讓一圈有高度，不是平的盤子）
  const RN = [72, 110, 150, 200, 240][tier], rings = [{ life: [0.34, 0.36, 0.38, 0.46, 0.52][tier], out: 0, wide: 2.35, dy: 0, grow: 0.10, thin: 0, power: 1 }, ...(tier >= 1 ? [{ life: rich ? 0.80 : 0.55, out: 0.12, wide: 0.95, dy: 0.06, grow: 0.55, thin: 1, power: 0.9 }] : []), ...(rich ? [{ life: top ? 0.80 : 0.66, out: 0.05, wide: 0, dy: 0, grow: 0.75, thin: 0, power: top ? 1.5 : 1.1, wall: top ? 1.45 : 1.1 }] : [])].map((q, k) => {
    const g = new T.BufferGeometry(), n = RN + 1, attr = (size) => new T.BufferAttribute(new Float32Array(n * 2 * size), size).setUsage(T.DynamicDrawUsage), pos = attr(3), uv = attr(2), side = attr(1)
    const idx=gridIndex(T,RN)
    g.setAttribute('position', pos); g.setAttribute('uv', uv); g.setAttribute('side', side); g.setIndex(idx)
    if (q.wall) g.setAttribute('normal', attr(3))
    const u = { hot: { value: C(LOOK.gsSweep.hot) }, body: { value: C(k === 2 ? 0xa892ff : LOOK.gsSweep.body) }, deep: { value: C(LOOK.gsSweep.deep) }, seed: { value: 2 + k * 5.7 }, power: { value: q.power }, thin: { value: q.thin }, wall: { value: q.wall ? 1 : 0 }, ends: { value: new T.Vector2() } }
    return { ...q, u, m: add(g, paint(RING_V, RING_F, u, { defines: { ...fine } }), k === 2 ? 5 : 6), pos, uv, side }
  }), LONG = Math.max(...rings.map((q) => q.life))
  const swept = { rows: [], arc: 0, az: 0, on: false, dust: 0, spark: 0, mote: 0, cut: -1, scar: null }

  // 斜斬兩片與星芒
  const sheet = sheet020(T,1, 1, low ? 28 : rich ? 110 : 64, 6), slashes = [0, 1, 2].map((k) => { const u = Object.fromEntries(['mid', 'up', 'fwd'].map((n) => [n, { value: V() }])); Object.assign(u, { radius: { value: 1.9 }, tall: { value: 1.2 }, wide: { value: 0.5 }, from: { value: 1.32 }, to: { value: -1.32 }, age: { value: 0 }, sweep: { value: 0 }, fade: { value: 0 }, seed: { value: 3 + 11 * k }, hot: { value: C(LOOK.twCross.hot) }, body: { value: C(LOOK.twCross.body) }, deep: { value: C(LOOK.twCross.deep) } }); return { m: add(k ? sheet : sheet, paint(SLASH_V, SLASH_F, u, { defines: { ...fine } }), 7), u, t: 9 } })
  const star = (() => { const u = { mid: { value: V() }, size: { value: 1 }, age: { value: 1 }, slant: { value: 0.86 }, power: { value: 1 }, hot: { value: C(LOOK.twCross.hot) }, body: { value: C(LOOK.twCross.body) } }; return { m: add(sheet020(T,2, 2), paint(STAR_V, STAR_F, u, { depthTest: true }), 8), u, t: 9, life: 0.2 } })()

  // 橫掃砍中野獸的斬擊火花：一道順著刀走的短光，最多同時六處
  const nickG = sheet020(T,2, 2), nicks = Array.from({ length: low ? 3 : 6 }, () => { const u = { mid: { value: V() }, size: { value: 1 }, age: { value: 1 }, slant: { value: 0.10 }, power: { value: 1.2 }, hot: { value: C(0xffffff) }, body: { value: C(0xb79cff) } }; return { m: add(nickG, paint(STAR_V, STAR_F, u), 8), u, t: 9 } })

  // 地裂
  const LIFE = top ? 4.2 : 3.2, LEN = LOOK.gsCrag.len, END = 6.0, SEG = low ? 36 : 72, ACR = 12, HALF = 1.3
  const crack = (() => {
    const g = new T.BufferGeometry(), n = (SEG + 1) * (ACR + 1), pos = new T.BufferAttribute(new Float32Array(n * 3), 3), uv = new T.BufferAttribute(new Float32Array(n * 2), 2), side = new T.BufferAttribute(new Float32Array(n), 1)
    const idx=gridIndex(T,SEG,ACR)
    g.setAttribute('position', pos); g.setAttribute('uv', uv); g.setAttribute('side', side); g.setIndex(idx)
    const u = { len: { value: LEN }, grow: { value: 0 }, heat: { value: 0 }, fade: { value: 0 }, seed: { value: 1 }, along: { value: V() }, across: { value: V() }, soil: { value: C(0x8a6844) }, lit: { value: C(0xffffff) }, day }
    const m = add(g, paint(CRACK_V, CRACK_F, u, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), 2)
    const cg = sheet020(T,1, 1, SEG, 1), cu = { len: u.len, grow: u.grow, heat: { value: 0 }, seed: u.seed, day }, cm = add(cg, paint(WORLD, CURTAIN_F, cu), 5)
    return { m, u, pos, uv, side, t: 99, cm, cu, cp: cg.attributes.position }
  })()
  // 和著色器裡同一條中線（只取大彎），岩板才會貼著裂口
  const ghash = (x, y) => { const f = (v) => v - Math.floor(v); let a = f(x * 0.1031), b = f(y * 0.1031), c = f(x * 0.1031); const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return f((a + b) * c) }
  const gnoise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), s = (t) => t * t * (3 - 2 * t), f = s(x - i), g = s(y - j), l = (a, b, t) => a + (b - a) * t; return l(l(ghash(i, j), ghash(i + 1, j), f), l(ghash(i, j + 1), ghash(i + 1, j + 1), f), g) }
  const bendAt = (s, seed) => 0.2 * (gnoise(s * 1.7 + seed, 1) - 0.5) + 0.13 * (gnoise(s * 5.1 + seed, 4) - 0.5)

  // 石塊：岩板（從裂口兩側頂出來）與飛石共用
  const STONE = [30, 74, 78, 104, 176][tier], stones = []; let rockMesh = null, asked = false, gone = false
  const ZERO = new T.Matrix4().makeScale(0, 0, 0), o = new T.Object3D(), qa = new T.Quaternion(), qb = new T.Quaternion(), ax = V()
  function needRocks() {
    if (asked || !rocks) return; asked = true
    Promise.resolve(rocks()).then((list) => { if (gone) return; rockMesh = list.map(({ geometry, material }) => { const m = new T.InstancedMesh(geometry, material, STONE); m.count = 0; m.castShadow = !low; m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(T.DynamicDrawUsage); group.add(m); return m }); if (!cast && busy <= 0) { prime = 2; group.visible = true } }).catch((e) => console.warn('技能石塊載入失敗，只播光與塵', e.message))
  }

  // 塵土與亮屑
  const pool = (n, attrs, mat, order) => { const g = new T.InstancedBufferGeometry(), q = sheet020(T,1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv); const A = {}; for (const [k, s] of Object.entries(attrs)) g.setAttribute(k, (A[k] = new T.InstancedBufferAttribute(new Float32Array(n * s), s).setUsage(T.DynamicDrawUsage))); return { m: add(g, mat, order), A, list: [], n } }
  const pu = { moonDust: { value: 0 }, airy: { value: 0 }, tint: { value: C(0xf2cf86) }, ambient: { value: C(0x808890) }, sunCol: { value: C(0xffffff) }, sunView: { value: sunView }, sunDir: { value: sunDir } }
  const puffs = pool([44, 100, 112, 150, 200][tier], { at: 4, look: 4, floorY: 1 }, paint(PUFF_V, PUFF_F, pu, { defines: rich ? { SOFT: 1 } : {} }), 4), sparks = pool([60, 160, 160, 240, 420][tier], { at: 4, vel: 4, col: 3 }, paint(SPARK_V, SPARK_F, {}, { defines: rich ? { TAIL: 1 } : {} }), 8)
  const shaftU = { now: { value: 0 }, day }, SH = low ? 7 : 15, shafts = pool(SH, { at: 4, look: 4 }, paint(SHAFT_V, SHAFT_F, shaftU), 5)
  const puff = (x, y, z, vx, vy, vz, size, life, a) => { if (puffs.list.length < puffs.n) puffs.list.push({ x, y, z, vx, vy, vz, s: size, l: life, t: 0, a, r: rand() * 6.28, w: (rand() - 0.5) * 1.1, k: rand() }) }
  const spark = (p, vx, vy, vz, size, life, c, g = 7, drag = 3.2) => { if (sparks.list.length < sparks.n) sparks.list.push({ x: p.x, y: p.y, z: p.z, vx, vy, vz, s: size, l: life, t: 0, c, g, drag }) }

  // 出招時場景尚未套用晝夜光，每次從原值算以免重複衰減。
  function lightNow() {
    const L = light?.()
    if (!L) return
    const k = Math.max(0, Math.min(1, night?.() || 0))
    sunDir.copy(L.dir).normalize()
    pu.sunCol.value.copy(L.sun).multiplyScalar(1 - .80 * k)
    pu.ambient.value.copy(L.ambient).multiplyScalar(1 - .72 * k)
    crack.u.lit.value.copy(pu.ambient.value).add(pu.sunCol.value)
    day.value = smooth(.12,.42,L.sun.r*.3 + L.sun.g*.6 + L.sun.b*.1) * (1-k)
  }
  const p1c = C(0), GOLD = C(0xffb43c), EMBER = C(0xff7a22), PALE = C(0xffe2ae), RED = C(0xff2f55), PINK = C(0xff8fa6), VIOLET = C(0x8d6cff), LILAC = C(0xd9ccff)

  // ============================== 崩山斬 ==============================
  function crag(at, dir) {
    const s = Math.sin(dir), c = Math.cos(dir), seed = 1 + Math.floor(rand() * 40), reach = clamp(tipAt(at, s, c), 1.2, 2.2), start = reach - 0.45 // 劍尖真正落地的那一點；裂縫從劍身前段底下開始
    crack.u.len.value = END - start
    scars.unshift({ key: `${who}:${++serial}`, from: V().set(at.x + s * (start + 0.25), at.y, at.z + c * (start + 0.25)), to: V().set(at.x + s * (END - 0.8), at.y, at.z + c * (END - 0.8)), t: 0, k: 0 }); if (scars.length > SCARS) scars.length = SCARS
    crack.t = 0; crack.u.seed.value = seed; crack.u.along.value.set(s, 0, c); crack.u.across.value.set(c, 0, -s)
    const spot = (d, x) => [at.x + s * d + c * x, at.z + c * d - s * x], L = crack.u.len.value
    for (let i = 0, k = 0; i <= SEG; i++) for (let j = 0; j <= ACR; j++, k++) { const d = (i / SEG) * L, x = ((j / ACR) * 2 - 1) * HALF, [X, Z] = spot(d + start, x); crack.pos.setXYZ(k, X, height(X, Z) + 0.03, Z); crack.uv.setXY(k, i / SEG, j / ACR); crack.side.setX(k, x) }
    crack.pos.needsUpdate = crack.uv.needsUpdate = crack.side.needsUpdate = true
    for (let i = 0; i <= SEG; i++) { const d = (i / SEG) * L, [X, Z] = spot(d + start, bendAt(d, seed)), Y = height(X, Z); crack.cp.setXYZ(i, X, Y + 1.25, Z); crack.cp.setXYZ(i + SEG + 1, X, Y - 0.02, Z) }
    crack.cp.needsUpdate = true
    shaftU.now.value = 0; shafts.m.geometry.instanceCount = SH
    for (let i = 0; i < SH; i++) { const f = (i + 0.35 + 0.3 * rand()) / SH, d = 0.25 + f * (L - 0.6), [X, Z] = spot(d + start, bendAt(d, seed)); shafts.A.at.setXYZW(i, X, height(X, Z) - 0.03, Z, 0.95 * (1 - 0.35 * f)); shafts.A.look.setXYZW(i, (1.9 + 1.1 * rand()) * (1 - 0.45 * day.value) * (1 - 0.3 * f), rand(), 0.004 + d * 0.030, 0) }
    shafts.A.at.needsUpdate = shafts.A.look.needsUpdate = true
    { const [X, Z] = spot(reach, 0); star.t = 0; star.life = 0.2; star.u.power.value = 1.3; star.u.mid.value.set(X, height(X, Z) + 0.42, Z); star.u.hot.value.setHex(0xfffbe8); star.u.body.value.setHex(day.value > 0.5 ? 0xff8a3a : 0xffb43c); star.u.slant.value = 0.16; star.grow = 2.7 }
    // 岩板：左右交錯，越遠越小、越晚；往外翻，像地殼被劈開。草有 0.5 公尺高，近處的岩板要翻到 1.1～1.3 公尺，最遠的也有 0.7
    stones.length = 0; needRocks()
    const slabs = low ? 9 : 15
    for (let i = 0; i < slabs; i++) {
      const f = (i + 0.4 + 0.4 * rand()) / slabs, d = 0.50 + f * (L - 0.9), sgn = i % 2 ? 1 : -1, size = (1.02 - 0.40 * f) * (0.88 + 0.24 * rand()) * (i === slabs - 1 ? 1.2 : 1), x = bendAt(d, seed) + sgn * (0.20 * (1 - 0.5 * f) + size * (0.34 + 0.12 * rand())), [X, Z] = spot(d + start, x)
      stones.push({ slab: true, kind: i % 3, x: X, z: Z, y: height(X, Z), size, wait: 0.012 + d * 0.030, lean: sgn * (0.30 + 0.42 * rand()), yaw: rand() * 6.28, pitch: 0.10 + (rand() - 0.5) * 0.55, dir, rise: 0.10 + 0.12 * rand(), keep: 1.05 + 0.5 * rand() })
    }
    const shards = low ? 5 : 16
    for (let i = 0; i < shards; i++) {
      const f = (i + 0.5 * rand()) / shards, d = 0.5 + f * (L - 1.0), sgn = i % 2 ? 1 : -1, x = bendAt(d, seed) + sgn * (0.92 + 0.42 * rand()) * (1 - 0.12 * f), [X, Z] = spot(d + start, x)
      stones.push({ slab: true, kind: (i + 1) % 3, x: X, z: Z, y: height(X, Z), size: (0.46 + 0.22 * rand()) * (1 - 0.2 * f), wait: 0.05 + d * 0.031, lean: sgn * (0.55 + 0.4 * rand()), yaw: rand() * 6.28, pitch: (rand() - 0.5) * 0.7, dir, rise: 0.06 + 0.16 * rand(), keep: 0.75 + 0.5 * rand() })
    }
    // 噴起來的土石：落劍點那一把噴得最高（過頭頂），沿裂口一路噴過去；落地會彈
    for (let i = slabs + shards; i < STONE; i++) {
      const core = i % 5 < 2, d = core ? 0.1 + 0.8 * rand() : 0.3 + rand() * (L - 0.9), sgn = rand() < 0.5 ? 1 : -1, [X, Z] = spot(d + start, bendAt(d, seed)), v = (core ? 0.5 : 1.2) + 2.2 * rand(), up = core ? 7.2 + 2.6 * rand() : 4.2 + 3.4 * rand() * (1 - d / 8), f = (rand() - 0.25) * 2
      stones.push({ kind: i % 3, x: X, z: Z, y: height(X, Z) + 0.1, size: 0.07 + 0.17 * rand() * rand() + 0.03, wait: 0.008 + d * 0.026, vx: c * sgn * v + s * f, vz: -s * sgn * v + c * f, vy: up, ax: V().set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(), w: 6 + rand() * 12, a: rand() * 6.28, keep: 1.25 + 0.6 * rand(), rest: false })
    }
    // 塵柱：落劍點一大把往上衝，沿裂口再噴一排矮的
    const [HX, HZ] = spot(reach - 0.3, 0), HY = height(HX, HZ), jets = low ? 9 : 26
    for (let i = 0; i < jets; i++) {
      const near = i % 5 < 4, d = near ? reach - 0.25 + (rand() - 0.5) * 0.7 : 0.9 + rand() * (L - 1.3), [X, Z] = spot(d + (near ? 0 : start), bendAt(d, seed) + (rand() - 0.5) * 0.35), up = near ? 3.4 + 3.6 * rand() : 1.0 + 0.9 * rand()
      late.push({ t: near ? 0.01 + 0.05 * rand() : d * 0.030, f: () => puff(X, height(X, Z) + 0.2, Z, (rand() - 0.5) * 1.1, up, (rand() - 0.5) * 1.1, (near ? 0.24 : 0.15) + 0.16 * rand(), 0.55 + 0.40 * rand(), near ? 0.85 : 0.42) })
    }
    // 塵浪：貼著草面往兩側推開
    const N = low ? 14 : 40
    for (let i = 0; i < N; i++) {
      const d = (i / N) * L, sgn = i % 2 ? 1 : -1, [X, Z] = spot(d + start, bendAt(d, seed) + sgn * 0.75), v = 4.2 + 3.4 * rand(), f = 0.3 + 0.9 * rand()
      late.push({ t: 0.012 + d * 0.030, f: () => puff(X, height(X, Z) + 0.22, Z, c * sgn * v + s * f, 0.15 + 0.3 * rand(), -s * sgn * v + c * f, 0.15 + 0.13 * rand(), 0.40 + 0.30 * rand(), 0.46) })
    }
    for (let i = 0; i < (low ? 8 : 18); i++) { const a = (i / 18) * 6.28 + rand() * 0.3, v = 3.6 + 1.8 * rand(); puff(HX + Math.sin(a) * 0.4, HY + 0.32, HZ + Math.cos(a) * 0.4, Math.sin(a) * v, 0.4 + 0.4 * rand(), Math.cos(a) * v, 0.26 + 0.14 * rand(), 0.5 + 0.3 * rand(), 0.6) }
    for (let i = 0; i < (low ? 22 : 70); i++) { const core = i % 3 === 0, d = core ? 0.1 + rand() * 0.6 : rand() * L * 0.85, [X, Z] = spot(d + start, bendAt(d, seed)); late.push({ t: 0.01 + d * 0.028, f: () => spark(p1.set(X, height(X, Z) + 0.15, Z), (rand() - 0.5) * 3.4, (core ? 5.0 : 3.0) + 4.6 * rand(), (rand() - 0.5) * 3.4, 0.028 + 0.030 * rand(), 0.40 + 0.50 * rand(), day.value > 0.5 ? (i % 4 ? PALE : EMBER) : i % 3 ? GOLD : EMBER) }) }
    if (top) for (let i = 0; i < (day.value > 0.5 ? 36 : 90); i++) { const d = rand() * L, [X, Z] = spot(d + start, bendAt(d, seed) + (rand() - 0.5) * 0.5); late.push({ t: 0.10 + d * 0.03 + rand() * 0.5, f: () => spark(p1.set(X, height(X, Z) + 0.05, Z), (rand() - 0.5) * 0.9, 0.7 + 1.2 * rand(), (rand() - 0.5) * 0.9, 0.012 + 0.014 * rand(), 1.0 + 1.5 * rand(), i % 4 ? EMBER : GOLD, -0.35, 0.7) }) } // 餘燼往上飄
    blast = { t: 0, from: V().set(at.x + s * start, at.y, at.z + c * start), to: V().set(at.x + s * (start + L), at.y, at.z + c * (start + L)), reach: 2.9, life: 0.62, k: 1 }
    lamp = { t: 0, at: V().set(at.x + s * 2.6, at.y + 0.9, at.z + c * 2.6), col: C(0xff9a3c), k: 3.4, far: 9, life: 0.85 }
    haze = { t: 0, a: blast.from, b: blast.to, k: 0.10, wide: 0.55, life: 0.9, up: 0.5 }
    shake(0.22, s, c); busy = LIFE + 1.5 // 草要慢慢立回來，那段時間也得繼續更新
  }
  const late = []
  let blast = null, lamp = null, haze = null, serial = 0
  const flow = createFlow({ T, group, paint, add, tier, noise: NOISE, spark, puff, rand, body, day, height: (x, z) => height(x, z), later: (t, f) => late.push({ flow: true, t, f }), set: (k, v) => { if (k === 'lamp') lamp = v; else if (k === 'haze') haze = v; else blast = v } })
  const scars = [] // 壓平的草：每次施放一段，新的在前

  // ============================== 交叉斬 ==============================
  function slash(i, at, dir) {
    const q = slashes[i], s = Math.sin(dir), c = Math.cos(dir), tilt = (i ? -1 : 1) * 0.86
    // 右刀由右上往左下、左刀由左上往右下。平面沿面向軸倒向一側
    const side = V().set(-c, 0, s); q.u.fwd.value.set(s, 0, c); q.u.up.value.set(0, Math.cos(tilt), 0).addScaledVector(side, Math.sin(tilt)); 
    q.u.mid.value.copy(at).addScaledVector(q.u.fwd.value, 0.10); q.u.mid.value.y += 0.86; q.t = -0.028; busy = Math.max(busy, 0.9)
    const pt = V(); for (let k = 0; k < (low ? 8 : 22); k++) { const a = 1.0 - 2.0 * rand(), r = 1.7 + 0.3 * rand(); pt.copy(q.u.mid.value).addScaledVector(q.u.up.value, Math.sin(a) * r * 0.78).addScaledVector(q.u.fwd.value, Math.cos(a) * r); const v = 3.2 + 3.4 * rand(); spark(pt, (-Math.cos(a) * q.u.up.value.x + s * 0.5) * v, (-Math.cos(a) * q.u.up.value.y) * v * 0.8, (-Math.cos(a) * q.u.up.value.z + c * 0.5) * v, 0.020 + 0.022 * rand(), 0.18 + 0.26 * rand(), k % 3 ? RED : PINK, 2.5, 5) }
    if (i) {
      star.life = 0.2; star.grow = 1; star.u.power.value = 0.9; // 夜裡交會點不要整塊過曝
      star.u.slant.value = 0.86; star.u.hot.value.setHex(LOOK.twCross.hot); star.u.body.value.setHex(LOOK.twCross.body)
      star.t = 0; star.u.mid.value.copy(at).addScaledVector(q.u.fwd.value, 1.95); star.u.mid.value.y += 0.86; star.u.size.value = 1.1
      for (let k = 0; k < (low ? 12 : 34); k++) { const a = Math.floor(rand() * 4) * 1.5708 + 0.785 + (rand() - 0.5) * 0.5, v = 2.6 + 5.2 * rand(); spark(star.u.mid.value, side.x * Math.cos(a) * v + s * 1.1, Math.sin(a) * v, side.z * Math.cos(a) * v + c * 1.1, 0.022 + 0.026 * rand(), 0.20 + 0.28 * rand(), k % 4 ? RED : PINK, 3, 5.5) }
    }
    const mid = V().copy(at).addScaledVector(q.u.fwd.value, 1.7), reach = V().copy(q.u.up.value).multiplyScalar(1.15); mid.y += 0.86
    haze = { t: 0, a: mid.clone().add(reach), b: mid.clone().sub(reach), k: i ? 0.13 : 0.09, wide: 0.42, life: 0.30, up: 0 }
    lamp = { t: 0, at: mid, col: C(0xff5a72), k: i ? 2.8 : 1.6, far: 6.5, life: i ? 0.30 : 0.18 }
    blast = { t: 0, from: V().set(mid.x, at.y, mid.z), to: V().set(mid.x + s * 0.01, at.y, mid.z), reach: 2.1, life: 0.34, k: i ? 0.8 : 0.5 }
    if (top) for (let k = 0; k < 26; k++) { const v = 0.5 + 1.6 * rand(), a = rand() * 6.28; spark(p1.copy(mid).addScaledVector(q.u.up.value, (rand() - 0.5) * 2.2), Math.sin(a) * v + s * 0.8, 0.2 + 0.7 * rand(), Math.cos(a) * v + c * 0.8, 0.008 + 0.010 * rand(), 0.5 + 0.7 * rand(), k % 3 ? RED : PINK, 0.4, 1.8) }
    shake(i ? 0.055 : 0.03, s, c)
  }

  // ============================== 迴身橫掃 ==============================
  // 每一格讀劍尖在主角四周的方位、距離、高度，刀光、塵土、倒草都從這裡來，劍掃到哪就到哪
  function sweep(dt, blade, t) {
    const S = swept, R = LOOK.gsSweep.r
    for (const q of S.rows) q.t += dt
    while (S.rows.length > 1 && S.rows.at(-2).t > LONG) S.rows.pop()
    if (S.rows.length === 1 && S.rows[0].t > LONG) S.rows.length = 0
    const on = !!blade && t > 0.165 && t < 0.70
    if (on) {
      const x = blade.tip.x - here.x, z = blade.tip.z - here.z, far = Math.hypot(x, z), az = Math.atan2(x, z)
      if (!S.on) { S.on = true; S.arc = 0; S.dust = S.spark = S.mote = 0; S.cut = -1; S.rows.length = 0; sound('sweep', 1) }
      else { let d = (((az - S.az + Math.PI) % 6.28319) + 6.28319) % 6.28319 - Math.PI; if (d < -0.7) d += 6.28319; if (t < 0.24 && d < 0) d = 0; S.arc += d } // 一格轉很多時（掉格）也照掃的方向算
      let slope = 0; const ext = smooth(0.19, 0.32, t) * (1 - smooth(0.55, 0.69, t)), r = far + ext * (R - far); S.az = az
      S.rows.unshift({ az, arc: S.arc, r, y: blade.tip.y - here.y + (slope = (blade.tip.y - blade.root.y) / 0.78) * (r - far) * 0.85, slope, ext, t: 0 }); if (S.rows.length > 120) S.rows.pop()
      if (t > 0.21 && !S.scar) { S.scar = { key: `${who}:${++serial}`, spin: true, from: V().set(here.x, here.y, here.z), to: V().set(az, 0, 0), arc: S.arc, t: 0, k: 1 }; scars.unshift(S.scar); if (scars.length > SCARS) scars.length = SCARS; busy = 3.2 }
      if (S.scar) S.scar.to.z = S.arc - S.scar.arc
      const last = S.rows[1]; if (last && ext > 0.15) trailDust(last, S.rows[0])
      if (lamp?.spin) { lamp.at.set(here.x + Math.sin(az) * 1.9, here.y + 1.0, here.z + Math.cos(az) * 1.9); lamp.k = 3.2 * ext }
      if (haze?.spin) { const a = az - 0.30, b = az - 0.95; haze.a.set(here.x + Math.sin(a) * (r + 0.1), here.y + 0.7, here.z + Math.cos(a) * (r + 0.1)); haze.b.set(here.x + Math.sin(b) * (r + 0.1), here.y + 0.7, here.z + Math.cos(b) * (r + 0.1)); haze.k = 0.14 * ext }
    } else if (S.on) { S.on = false; S.scar = null }
    if (S.cut >= 0) { S.cut += dt; if (S.cut >= 0.12) { S.rows.length = 0; S.cut = -1 } } // 被打斷：刀光、風牆 0.12 秒內淡完
    for (const q of rings) { q.u.power.value = q.power * (S.cut >= 0 ? 1 - S.cut / 0.12 : 1); lay(q) }
  }
  // 從最新到最舊，照弧度平均取點；方位、半徑、高度各自內插，畫出來是圓弧不是折線
  function lay(q) {
    const L = swept.rows, n = L.length; let end = 0; while (end < n - 1 && L[end].t < q.life) end++
    const span = n > 1 ? L[0].arc - L[end].arc : 0; q.m.visible = span > 0.02 && L[0].t < q.life; if (!q.m.visible) return
    for (let i = 0, j = 0; i <= RN; i++) {
      const arc = L[0].arc - (i / RN) * span; while (j < end - 1 && L[j + 1].arc > arc) j++
      const A = L[j], B = L[j + 1], f = clamp((A.arc - arc) / Math.max(1e-5, A.arc - B.arc)), age = Math.max((A.t + (B.t - A.t) * f) / q.life, (i / RN) ** 3), az = L[0].az - (L[0].arc - arc), e = A.ext + (B.ext - A.ext) * f, tall = A.y + (B.y - A.y) * f
      const out = A.r + (B.r - A.r) * f + (q.out + q.grow * age) * e, inn = Math.max(0.85, out - q.wide * (0.35 + 0.65 * e)), y = here.y + tall + q.dy * e, s = Math.sin(az), c = Math.cos(az), drop = (A.slope + (B.slope - A.slope) * f) * (out - inn) * 0.92
      q.pos.setXYZ(2 * i, here.x + s * inn, y - drop, here.z + c * inn); q.pos.setXYZ(2 * i + 1, here.x + s * out, y, here.z + c * out)
      if (q.wall) {
        if (!i) q.u.ends.value.set(L[0].arc, L[end].arc)
        const g = height(here.x + s * out, here.z + c * out)
        // 只循實際弧長略收高度，左右端保留八成；不做畫面空間變形。
        const taper = .8 + .2 * smooth(0, .30, Math.min(i, RN - i) / RN)
        const h = q.wall * e * (0.45 + 0.55 * Math.sin(Math.min(1, age * 2.2) * 1.5708))
        const top = out + 0.22 * age
        q.pos.setXYZ(2 * i, here.x + s * top, g + .20 + (.02 + h) * taper, here.z + c * top)
        q.pos.setXYZ(2 * i + 1, here.x + s * out, g + .20, here.z + c * out)
      }
      q.uv.setXY(2 * i, 0, age); q.uv.setXY(2 * i + 1, 1, age); q.side.setX(2 * i, arc); q.side.setX(2 * i + 1, arc)
    }
    if (q.wall) {
      // 取實際風帶切線，含劍尖半徑在起收招時的變化。
      const N = q.m.geometry.attributes.normal
      for (let i = 0; i <= RN; i++) {
        const a = 2 * Math.max(0, i - 3) + 1, b = 2 * Math.min(RN, i + 3) + 1
        const x = q.pos.getZ(b) - q.pos.getZ(a), z = q.pos.getX(a) - q.pos.getX(b)
        const d = Math.max(1e-6, Math.sqrt(x*x + z*z))
        N.setXYZ(2*i, x/d, 0, z/d); N.setXYZ(2*i+1, x/d, 0, z/d)
      }
      N.needsUpdate = true
    }
    q.pos.needsUpdate = q.uv.needsUpdate = q.side.needsUpdate = true
  }
  // p＝打中的位置、dir＝劍當時往哪邊走（方位角）、grade 0～3 越大越重。命中的先後由 skill_cast020 安排
  function strike(p, dir, grade = 1) {
    if (gone) return
    const rosy = last === 'twFlow'
    const q = nicks.reduce((a, b) => (b.t > a.t ? b : a)), s = Math.sin(dir), c = Math.cos(dir), n = (low ? 7 : rich ? 22 : 14) + 4 * grade
    q.t = 0; q.u.body.value.setHex(rosy ? FLOW.body : 0xb79cff); q.u.mid.value.copy(p); q.u.slant.value = 0.06 + 0.16 * rand(); q.big = 0.85 + 0.16 * grade; group.visible = true; busy = Math.max(busy, 0.7)
    for (let i = 0; i < n; i++) { const v = 3.5 + 6 * rand(), w = (rand() - 0.5) * 2.6; spark(p, s * v + c * w, (rand() - 0.25) * 3.2, c * v - s * w, 0.022 + 0.022 * rand(), 0.16 + 0.24 * rand(), rosy ? (i % 3 ? PINK : RED) : i % 3 ? LILAC : VIOLET, 5, 4.5) }
  }

  // 劍從 a 掃到 b 之間：貼地的塵往外滾、亮屑順著刀飛。數量照弧度算，和每秒幾格無關
  function trailDust(b, a) {
    const S = swept, d = a.arc - b.arc, per = [4, 8, 9.5, 13, 17][tier], bits = [2.5, 6, 8, 18, 34][tier]
    for (S.dust += d * per; S.dust >= 1; S.dust--) {
      const az = a.az - rand() * d, r = 2.15 + 0.95 * rand(), s = Math.sin(az), c = Math.cos(az), v = 3.0 + 2.6 * rand(), x = here.x + s * r, z = here.z + c * r
      late.push({ spin: true, t: 0.015 + 0.03 * rand(), f: () => puff(x, height(x, z) + 0.30, z, s * v + c * 1.3, 0.12 + 0.35 * rand(), c * v - s * 1.3, (0.24 + 0.18 * rand()) * (1 + 0.35 * pu.airy.value), 0.50 + 0.45 * rand(), (0.44 + 0.18 * rand()) * (1 - 0.42 * pu.airy.value)) })
    }
    for (S.spark += d * bits; S.spark >= 1; S.spark--) {
      const az = a.az - rand() * d, r = a.r - 0.55 * rand() * rand(), s = Math.sin(az), c = Math.cos(az), v = 3 + 4.5 * rand(), w = 0.8 + 2.2 * rand()
      spark(p1.set(here.x + s * r, here.y + a.y + (rand() - 0.5) * 0.22, here.z + c * r), c * v + s * w, 0.3 + 1.4 * rand(), -s * v + c * w, (rich ? 0.022 : 0.016) + 0.024 * rand(), 0.22 + (top ? 0.55 : 0.30) * rand(), S.spark % 3 > 1 ? LILAC : VIOLET, 2.2, 3.6)
    }
    if (top) for (S.mote += d * 15; S.mote >= 1; S.mote--) { // 極致：掃過的地方浮起光點，慢慢往上飄散
      const az = a.az - rand() * d, r = 1.5 + 1.7 * rand(), x = here.x + Math.sin(az) * r, z = here.z + Math.cos(az) * r, w = 0.3 + 0.7 * rand()
      late.push({ spin: true, t: 0.10 + 0.35 * rand(), f: () => spark(p1.set(x, height(x, z) + 0.35 + 0.5 * rand(), z), Math.cos(az) * w, 0.45 + 0.7 * rand(), -Math.sin(az) * w, 0.024 + 0.026 * rand(), 0.7 + 0.9 * rand(), rand() < 0.4 ? LILAC : VIOLET, -0.4, 0.9) })
    }
  }

  // ============================== 崩山斬的大弧刀光 ==============================
  // 從右肩後上方翻過頭頂，劈到劍尖落地的那一點。平面往右倒一點，玩家從背後看才是一道弧，不是一條直線
  function chop(at, dir) {
    const q = slashes[2], s = Math.sin(dir), c = Math.cos(dir), tilt = 0.40
    q.u.fwd.value.set(s, 0, c); q.u.up.value.set(-c * Math.sin(tilt), Math.cos(tilt), s * Math.sin(tilt)); q.u.mid.value.copy(at).addScaledVector(q.u.fwd.value, 0.28); q.u.mid.value.y += 0.86
    q.u.from.value = 2.05; q.u.to.value = -0.50; for (const k of ['hot', 'body', 'deep']) q.u[k].value.setHex(ARC[k]); q.t = 0; busy = Math.max(busy, 0.9); chopped = true
  }
  let chopped = false, tipped = false; const tip = V()
  const tipAt = (at, s, c) => (tipped ? (tip.x - at.x) * s + (tip.z - at.z) * c : 1.75)

  // ============================== 對外 ==============================
  // name、c、data 就是 W.cue 給的；at＝主角腳下的場景座標，dir＝面向
  let cast = null, last = '', facing = 0, prime = 0; const here = V()
  // 起手時就把前方要用到的地面高度排進去，分攤到舉劍那幾格慢慢查
  function survey(at, dir, far = 6.6, wide = 2.6) {
    known.clear(); todo.length = 0; const s = Math.sin(dir), c = Math.cos(dir), seen = new Set()
    for (let d = far; d > -0.6; d -= 0.36) for (let x = -wide; x <= wide; x += 0.36) { const i = Math.floor((at.x + s * d + c * x) / CELL), j = Math.floor((at.z + c * d - s * x) / CELL), k = i * 65536 + j; if (!seen.has(k)) { seen.add(k); todo.push([i, j]) } }
  }
  function ring(at) { // 橫掃只用到腳邊一圈的地面高度
    known.clear(); todo.length = 0; for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) { const d = Math.hypot(i, j) * CELL; if (d > 1.0 && d < 4.7) todo.push([Math.floor(at.x / CELL) + i, Math.floor(at.z / CELL) + j]) }
  }
  function dry() { // 暖機：頂點全在同一點或亮度是 0，畫了也看不到
    prime--; const on = prime > 0
    group.traverse((o) => { if (!o.isMesh) return; o.visible = on; if (on && o.isInstancedMesh) { o.count = 1; o.setMatrixAt(0, ZERO); o.instanceMatrix.needsUpdate = true } else if (on && o.geometry.isInstancedBufferGeometry) o.geometry.instanceCount = 1 })
  }
  function cue(name, c, data, at, dir) {
    if (gone || !LOOK[c?.id]) return false
    lightNow(); group.visible = true
    if (at) { here.copy(at); facing = dir || 0 }
    if (name === 'start') { cast = c; last = c.id; const thin = c.id === 'gsSweep' || c.id === 'twFlow'; pu.moonDust.value = c.id === 'gsSweep' ? smooth(.05,.95,night?.() || 0) : 0; pu.airy.value = thin ? day.value : 0; if (thin) pu.tint.value.setHex(0x9c9484).lerp(p1c.setHex(0xa89f8b), day.value); else pu.tint.value.setHex(0xf2cf86) // 橫掃的塵繞一整圈：白天是受光的淺土黃薄塵，夜裡維持灰土色
      chopped = tipped = false; if (c.id === 'gsCrag' && at) survey(at, dir); const Q = LOOK[c.id]; for (const q of trails) { q.u.hot.value.setHex(Q.hot); q.u.body.value.setHex(Q.body); q.u.deep.value.setHex(Q.deep); q.on = false; q.life = c.id === 'gsCrag' ? 0.17 : 0.13 } if (c.id === 'twFlow') { sound('glide', 1); if (at) { survey(at, dir, 5.2, 1.3); flow.start(here, dir) } return true } needRocks(); if (c.id !== 'twCross') sound('raise', c.id === 'gsCrag' ? 1 : 0.7); if (c.id === 'gsSweep') { swept.on = false; swept.scar = null; if (at) ring(at); lamp = { t: 0, spin: true, at: V().copy(here), col: C(0xa48cff), k: 0, far: 7.5, life: 1.2 }; haze = { t: 0, spin: true, a: V(), b: V(), k: 0, wide: 0.5, life: 1.4, up: 0, keep: V().set(here.x, here.y + 0.95, here.z), keepR: 1.85 } } }
    else if (name === 'swing') { if (c.id === 'gsCrag') { crag(at, dir); sound('impact', 1) } else if (c.id === 'gsSweep') { sound('gust', 1); shake(0.09, Math.sin(dir), Math.cos(dir)); busy = Math.max(busy, 1) } else if (c.id === 'twFlow') { if (at) flow.swing(here, dir); sound('flow', 1); shake(0.06, Math.sin(dir), Math.cos(dir)); busy = Math.max(busy, top ? 1.6 : 0.9) } else { slash(data, at, dir); sound('cut', 1, data ? 1.1 : 0.98) } }
    else if (name === 'end') { cast = null; for (const q of trails) q.on = false }
    return true
  }
  // 起手到命中之間才畫刀光：崩山斬看下劈那一段，交叉斬看各自那一刀
  function gate(c) { const t = c.t / (c.time?.k || 1); return c.id === 'gsSweep' || c.id === 'twFlow' ? [false, false] : c.id === 'gsCrag' ? [t > 0.425 && t < 0.56, false] : [t > 0.10 && t < 0.235, t > 0.245 && t < 0.375] }
  let whoosh = 0
  // at、dir：主角現在的位置與面向（施放那一刻可能還在轉身，刀光要照揮下去那時的面向）
  function update(dt, blades = [], at = null, dir = 0) {
    if (!group.visible) return
    if (at) { here.copy(at); facing = dir }
    clock += dt; busy -= dt
    if (blades[0] && cast?.id === 'gsCrag') { tip.copy(blades[0].tip); tipped = true }
    for (let i = 0; i < 24 && todo.length; i++) { const [a, b] = todo.pop(); probe(a, b) }
    if (cast && !cast.over && cast.id === 'gsCrag' && !chopped && cast.t / (cast.time?.k || 1) >= 0.448) chop(here, facing)
    if (cast && !cast.over) { const g = gate(cast); g.forEach((v, i) => { if (v && !trails[i].on && cast.id === 'gsCrag') sound('swing', 1); trails[i].on = v }) } else for (const q of trails) q.on = false
    trails.forEach((q, i) => stepTrail(q, dt, blades[i]))
    const spin = cast && !cast.over && cast.id === 'gsSweep'; if (spin || swept.on || swept.rows.length) sweep(dt, spin ? blades[0] : null, spin ? cast.t / (cast.time?.k || 1) : 9)
    if (last === 'twFlow') { const on = cast?.id === 'twFlow' && !cast.over; if (on || flow.live) { flow.update(dt, blades, here, facing, on ? cast.t / (cast.time?.k || 1) : 9, on); busy = Math.max(busy, 0.05) } }
    for (let i = late.length - 1; i >= 0; i--) if ((late[i].t -= dt) <= 0) { late[i].f(); late.splice(i, 1) }
    const cam = camera?.(); if (cam) sunView.copy(sunDir).transformDirection(cam.matrixWorldInverse); else sunView.set(0.3, 0.7, 0.6)
    for (const q of slashes) { q.t += dt; if (q === slashes[2]) { stepChop(q); continue } const on = q.t < 0.36; q.m.visible = on && q.t > -0.05; if (!on) continue; const u = q.u, t = Math.max(0, q.t + 0.028); u.age.value = t; u.sweep.value = 1.06 * smooth(0, 0.066, t) + 0.0001; u.fade.value = smooth(0.09, 0.36, t); const g = 1 - Math.exp(-t * 11); u.radius.value = 1.65 + 0.80 * g; u.tall.value = 1.30 + 0.42 * g; u.wide.value = 0.80 * (1 - 0.35 * u.fade.value) }
    star.t += dt; star.m.visible = star.t < star.life; if (star.m.visible) { star.u.age.value = star.t / star.life; star.u.size.value = (star.grow || 1) * (0.8 + 0.7 * (1 - Math.exp(-star.t * 22))) }
    for (const q of nicks) { q.t += dt; q.m.visible = q.t < 0.18; if (q.m.visible) { q.u.age.value = q.t / 0.18; q.u.size.value = q.big * (0.75 + 0.6 * (1 - Math.exp(-q.t * 26))) } }
    crack.t += dt; shaftU.now.value = crack.t; shafts.m.visible = crack.t < 0.85; const on = crack.t < LIFE; crack.m.visible = on; crack.cm.visible = crack.t < 0.62
    if (on) { const t = crack.t, u = crack.u; u.grow.value = (u.len.value + 0.5) * (1 - Math.pow(1 - clamp(t / 0.20), 1.8)); u.heat.value = (1 - smooth(0.35, top ? 3.0 : 1.55, t)) * (1 + 0.25 * Math.exp(-t * 9)); u.fade.value = 1 - smooth(LIFE - 1, LIFE, t); crack.cu.heat.value = Math.pow(1 - clamp(t / 0.62), 1.25) }
    for (const q of [blast, lamp, haze]) if (q) q.t += dt
    for (const q of scars) { q.t += dt; if (q.spin) { if (q !== swept.scar) q.to.z += dt * 6.5; q.k = 1 - smooth(17, 20, q.to.z); continue } q.k = q.t < LIFE - 0.25 ? Math.min(1, q.k + dt * 9) : Math.max(0, q.k - dt * 0.75) }
    while (scars.length && scars.at(-1).t > 1 && scars.at(-1).k <= 0) scars.pop()
    stepStones(dt); stepPuffs(dt); stepSparks(dt)
    if (prime > 0) dry()
    if (busy <= 0 && !cast && !(prime > 0)) { group.visible = false; stones.length = 0 }
  }
  function stepChop(q) { // 0.448～0.52 秒掃完，和劍同時到地；之後 0.3 秒由上往下散掉
    const t = q.t, on = t < 0.40, u = q.u; q.m.visible = on; if (!on) return
    const g = 1 - Math.exp(-Math.max(0, t - 0.06) * 9); u.age.value = t; u.sweep.value = 1.06 * Math.pow(clamp(t / 0.078), 1.5) + 0.0001; u.fade.value = smooth(0.11, 0.40, t); u.radius.value = 1.72 + 0.34 * g; u.tall.value = 1.86 + 0.30 * g; u.wide.value = 1.05 * (1 - 0.35 * u.fade.value)
  }
  function stepStones(dt) {
    if (!rockMesh) return
    const n = rockMesh.map(() => 0)
    for (const r of stones) {
      if ((r.wait -= dt) > 0) continue
      r.t = (r.t || 0) + dt; const gone = smooth(r.keep, r.keep + (r.slab ? 0.75 : 0.35), r.t); if (gone >= 1) continue
      if (r.slab) { // 頂出來會衝過頭再回來一點，最後沉回去
        const e = 1 - Math.exp(-r.t * 17) * Math.cos(r.t * 21), up = r.size * (-0.95 + (0.95 + r.rise * 1.7) * e) - gone * r.size * 1.7
        o.position.set(r.x, r.y + up, r.z); o.rotation.set(0, 0, 0); qa.setFromAxisAngle(ax.set(Math.sin(r.dir), 0, Math.cos(r.dir)), r.lean * e * -1); qb.setFromAxisAngle(ax.set(0, 1, 0), r.yaw); o.quaternion.copy(qa).multiply(qb); qb.setFromAxisAngle(ax.set(1, 0, 0), r.pitch); o.quaternion.multiply(qb); o.scale.set(r.size * 0.86, r.size * 1.75, r.size * 0.62)
      } else {
        if (!r.rest) { r.vy -= 19 * dt; r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt; r.a += r.w * dt; const g = height(r.x, r.z) + r.size * 0.32; if (r.y < g && r.vy < 0) { r.y = g; if (r.vy < -1.6) { r.vy *= -0.34; r.vx *= 0.55; r.vz *= 0.55; r.w *= 0.5 } else r.rest = true } }
        o.position.set(r.x, r.y - gone * r.size, r.z); o.quaternion.setFromAxisAngle(r.ax, r.a); o.scale.setScalar(r.size * (1 - 0.4 * gone))
      }
      const k = r.kind % rockMesh.length; o.updateMatrix(); rockMesh[k].setMatrixAt(n[k]++, o.matrix)
    }
    rockMesh.forEach((m, k) => { m.count = n[k]; m.visible = n[k] > 0; m.instanceMatrix.needsUpdate = true })
  }
  function stepPuffs(dt) {
    const L = puffs.list, { at, look, floorY } = puffs.A; let k = 0
    for (let i = L.length - 1; i >= 0; i--) { const p = L[i]; if ((p.t += dt) >= p.l) L.splice(i, 1) }
    for (const p of L) { const f = p.t / p.l, d = Math.exp(-3.6 * dt); p.vx *= d; p.vz *= d; p.vy *= Math.exp(-1.7 * dt); p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += p.w * dt; const s = p.s * (1 + 2.1 * Math.sqrt(f)), G = height(p.x, p.z), y = Math.max(p.y, G + s * 0.42); floorY.setX(k, G); at.setXYZW(k, p.x, y, p.z, s); look.setXYZW(k++, p.a * smooth(0, 0.09, f) * Math.pow(1 - f, 1.35) * (1 - 0.62 * smooth(0.5, 2.3, y - G)), p.r, p.k, p.t) }
    at.needsUpdate = look.needsUpdate = floorY.needsUpdate = true; puffs.m.geometry.instanceCount = k; puffs.m.visible = k > 0
  }
  function stepSparks(dt) {
    const L = sparks.list, { at, vel, col } = sparks.A; let k = 0
    for (let i = L.length - 1; i >= 0; i--) { const p = L[i]; if ((p.t += dt) >= p.l) L.splice(i, 1) }
    for (const p of L) { const d = Math.exp(-p.drag * dt), f = p.t / p.l; p.vx *= d; p.vz *= d; p.vy = p.vy * d - p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; at.setXYZW(k, p.x, p.y, p.z, p.s * (1 - 0.5 * f)); vel.setXYZW(k, p.vx, p.vy, p.vz, 1 - f * f); col.setXYZ(k++, p.c.r, p.c.g, p.c.b) }
    at.needsUpdate = vel.needsUpdate = col.needsUpdate = true; sparks.m.geometry.instanceCount = k; sparks.m.visible = k > 0
  }
  function clear() { cast = null; busy = 0; flow.clear(); late.length = stones.length = puffs.list.length = sparks.list.length = 0; for (const q of trails) { q.on = false; q.rows.length = 0; q.m.visible = false } for (const q of slashes) q.t = 9; star.t = crack.t = 99; swept.rows.length = 0; swept.on = false; swept.scar = null; swept.cut = -1; for (const q of nicks) q.t = 9; for (const q of rings) q.m.visible = false; blast = lamp = haze = null; scars.length = 0; prime = 0; group.visible = false }
  return {
    group, cue, update, strike, supports: (id) => !!LOOK[id],
    // 被打斷：還沒揮出去的刀光收掉；已經裂開的地、飛出去的石頭照樣播完
    interrupt() { if (cast?.id === 'twFlow') { flow.interrupt(); for (const q of [lamp, haze, blast]) if (q) q.life = Math.min(q.life, q.t + 0.1); for (let i = late.length - 1; i >= 0; i--) if (late[i].flow) late.splice(i, 1) } if (cast?.id === 'gsSweep') { swept.cut = 0; for (const q of [lamp, haze]) if (q?.spin) q.life = q.t + 0.1; for (let i = late.length - 1; i >= 0; i--) if (late[i].spin) late.splice(i, 1) } cast = null; for (const q of trails) q.on = false },
    reset: clear,
    restartRandom() { randomState = 11 },
    // 拿起武器就先載石塊，並把每種材質先畫兩格（收成一點，看不見）：著色器現在就編好，第一次施放才不會頓
    warm(rocksToo = true) { if (gone) return; if (rocksToo) needRocks(); if (!rocksToo) flow.warm(); if (!group.visible) { prime = 2; group.visible = true } },
    get live() { return group.visible }, get gone() { return gone }, get ghosts() { return flow.count },
    // 給畫面其他部分用的（index.html 的 SW20.post／zones）：沒有就回 null
    get lamp() { if (!rich || !lamp || lamp.t >= lamp.life || !group.visible) return null; const f = lamp.t / lamp.life; return { at: lamp.at, col: lamp.col, far: lamp.far, k: lamp.k * Math.min(1, lamp.t * 40 + 0.4) * (1 - f) ** 1.7 } }, // 照亮附近的草、角色、怪
    get haze() { if (!top || !haze || haze.t >= haze.life || !group.visible) return null; const f = haze.t / haze.life; return { a: haze.a, b: haze.b, wide: haze.wide * (0.7 + 0.9 * f), k: haze.k * (1 - f) * Math.min(1, haze.t * 30), up: haze.up, t: clock, keep: haze.keep, keepR: haze.keepR } }, // 空氣扭曲
    get blast() { if (!top || !blast || blast.t >= blast.life || !group.visible) return null; const f = blast.t / blast.life; return { from: blast.from, to: blast.to, r: blast.reach * (1 - (1 - f) ** 2), k: blast.k * (1 - f) } }, // 氣浪壓草
    get scars() { return scars }, // 倒伏的草：[{ key: 玩家:第幾招, from, to, k 壓多平 0～1 }]，最多 SCARS 段。spin＝迴身橫掃的一圈：from 圓心、to.x 起掃方位、to.z 已經掃過幾弧度
    // 收掉（換畫質、玩家離線）：草痕、燈光、熱浪、氣浪一起清空，之後再收到招式事件也不理
    dispose() { if (gone) return; gone = true; clear(); flow.dispose(); scene.remove(group); for (const d of dead) d.dispose(); for (const m of rockMesh || []) m.dispose() },
  }
}
