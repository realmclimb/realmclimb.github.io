// 12-22 連續草皮：草葉由顯示卡依地形高度圖逐片長出來，近處每平方公尺上百片，不再是一叢一叢露出光地面。
// CPU 只維護玩家周圍 160 m 的「哪裡能長草」小圖（每格 0.4 m）和看得到的方塊清單，
// 走動時由近到遠補新方塊，傳送後腳邊幾格內就長滿，遠處陸續補齊。
export const TURF = {
  high: { blades: 650, reach: 40, far: 340, wide: 1.36 },
  ultra: { blades: 1700, reach: 55, far: 820, wide: 1.05, flowers: 26 },
  extreme: { blades: 3000, reach: 74, far: 1500, wide: .9, flowers: 90 },
}
const CELL = .4, BLOCK = 10, SPAN = 40, N = BLOCK * SPAN, SIDE = CELL * BLOCK
const wrap = (n, m) => ((n % m) + m) % m
export const pick = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }
// 近葉三節、中葉兩節、遠葉一片。順序是亂數，任何前綴都平均分布在方塊內。
export function blades(count, size, rows, far) {
  const v = rows * 2 + 1, pos = new Float32Array(count * v * 3), seed = new Float32Array(count * v * 3)
  const index = new Uint32Array(count * (rows * 2 - 1) * 3)
  let p = 0, k = 0
  // 低差異序列（R2）：間距平均，不會疊成一撮或空一塊。
  for (let i = 0; i < count; i++) {
    const x = (.5 + i * .7548776662) % 1, z = (.5 + i * .5698402910) % 1, r = pick(i, 7.3), base = i * v
    for (let j = 0; j < v; j++, p += 3) {
      const row = j >> 1, tip = j === v - 1
      pos[p] = tip ? 0 : j & 1 ? 1 : -1; pos[p + 1] = tip ? 1 : row / rows; pos[p + 2] = r
      seed[p] = x * size; seed[p + 1] = z * size; seed[p + 2] = (i + .5) / count + (far ? 2 : 0)
    }
    for (let j = 0; j < rows; j++) {
      const a = base + j * 2
      if (j < rows - 1) { index[k++] = a; index[k++] = a + 1; index[k++] = a + 2; index[k++] = a + 1; index[k++] = a + 3; index[k++] = a + 2 }
      else { index[k++] = a; index[k++] = a + 1; index[k++] = a + 2 }
    }
  }
  return { pos, seed, index }
}
// 草、花、螢火蟲共用：地面高度、可生長遮罩、戰鬥提示的避讓範圍。
export const field = `
uniform highp sampler2D turfG;
uniform sampler2D turfM;
uniform vec4 turfSet;
uniform vec3 turfFoot;
uniform vec4 turfZone[9];
uniform vec2 turfZoneR[9];
uniform int turfZones;
uniform vec4 turfScar[4];
uniform float turfScarK[4];
uniform int turfScars;
uniform vec4 turfBlast;
uniform vec2 turfBlastK;
uniform float uT;
vec3 turfUp,turfPos,turfTint,turfLand;
float turfHash(vec2 p){vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
// 回傳該點地面高度，順便算好地面法線與底色。跟地形三角面同一條對角線，葉根不會浮空或埋進土裡。
float turfFloor(vec2 q){
 vec2 g=vec2(q.x+600.,550.-q.y)/2.5;
 ivec2 i=ivec2(clamp(floor(g),vec2(0.),vec2(479.,439.)));
 vec2 f=clamp(g-vec2(i),0.,1.);
 vec4 a=texelFetch(turfG,i,0),b=texelFetch(turfG,i+ivec2(1,0),0),c=texelFetch(turfG,i+ivec2(0,1),0),e=texelFetch(turfG,i+ivec2(1,1),0);
 bool low=f.x+f.y<1.;
 vec2 s=low?vec2(b.a-a.a,c.a-a.a):vec2(e.a-c.a,e.a-b.a);
 turfUp=normalize(vec3(-s.x/2.5,1.,s.y/2.5));
 turfLand=mix(mix(a.rgb,b.rgb,f.x),mix(c.rgb,e.rgb,f.x),f.y);
 return low?a.a+dot(s,f):e.a-dot(s,1.-f);
}
// 怪物的攻擊預警與鎖定環範圍內草先伏倒，地上的紅圈、紅線一定看得清楚。
float turfClear(vec2 q){
 float k=1.;
 for(int n=0;n<9;n++){
  if(n>=turfZones)break;
  vec2 to=q-turfZone[n].xy,line=turfZone[n].zw;
  float along=clamp(dot(to,line)/max(dot(line,line),1e-4),0.,1.);
  k*=1.-.82*turfZoneR[n].y*(1.-smoothstep(turfZoneR[n].x,turfZoneR[n].x+.7,length(to-line*along)));
 }
 return k;
}
// 重招劈開的地：裂口兩側的草。回傳（往外倒的方向 xy, 外圍倒多少, 裡面壓多少）。邊界用雜訊打散，不是整齊的橢圓。
float turfRough(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(turfHash(i),turfHash(i+vec2(1.,0.)),f.x),mix(turfHash(i+vec2(0.,1.)),turfHash(i+1.),f.x),f.y);}
vec4 turfTorn(vec2 q){
 vec4 o=vec4(0.);
 for(int n=0;n<4;n++){
  if(n>=turfScars)break;
  // 迴身橫掃：xy 圓心、z 起掃方位、w 已經掃過幾弧度。lag＝劍過去之後又轉了幾弧度，先掃到的先倒、先站回來
  if(turfScarK[n]<0.){
   vec2 d=q-turfScar[n].xy;float r=length(d);if(r>3.9)continue;
   float lag=turfScar[n].w-mod(atan(d.x,d.y)-turfScar[n].z,6.28319),rim=3.05+.55*(turfRough(q*1.7+3.)-.4);
   float a=smoothstep(0.,.45,lag)*(1.-smoothstep(5.5,13.,lag+2.*turfRough(q*2.3)))*smoothstep(.45,.95,r)*(1.-smoothstep(rim-.45,rim+.12,r))*-turfScarK[n];
   a*=1.+.22*sin(lag*2.6)*exp(-lag*.45);
   if(a>o.z)o=vec4((d*.86+vec2(d.y,-d.x)*.5)/max(r,.05),a,0.);
   continue;
  }
  vec2 to=q-turfScar[n].xy,line=turfScar[n].zw-turfScar[n].xy;
  to-=line*clamp(dot(to,line)/max(dot(line,line),1e-4),0.,1.);
  float far=length(to);if(far>2.2)continue;
  float edge=.42+.95*(.62*turfRough(q*1.9+7.)+.38*turfRough(q*5.3)),k=turfScarK[n];
  float inner=(1.-smoothstep(edge-.12,edge+.10,far))*k,outer=(1.-smoothstep(edge+.05,edge+.62,far))*k;
  // 往兩側倒為主，不從兩個端點放射出去
  vec2 side=normalize(vec2(-line.y,line.x)+1e-5);to=mix(side*sign(dot(to,side)+1e-5),to/max(far,.05),.35);
  if(outer>o.z)o=vec4(to,outer,inner);
 }
 return o;
}
// 重招的氣浪（極致才有）：從落劍的那條線往外掃，前緣壓得最低，掃過之後慢慢站回來。強度 0 時不花力氣。
vec2 turfGust(vec2 q){
 if(turfBlastK.y<.004)return vec2(0.);
 vec2 to=q-turfBlast.xy,line=turfBlast.zw-turfBlast.xy;
 to-=line*clamp(dot(to,line)/max(dot(line,line),1e-4),0.,1.);
 float far=length(to),edge=(far-turfBlastK.x)/.75;
 return to/max(far,.05)*turfBlastK.y*(edge>0.?exp(-edge*edge*3.):.42+.58*exp(-edge*edge*.7));
}
`
const common = 'attribute vec3 seed;\nattribute vec2 cellAt;\nvarying float vTip;\n' + field
const head = common + `
void turfGrow(){
 vec3 eye=(-viewMatrix[3].xyz)*mat3(viewMatrix);
 bool far=seed.z>1.5;
 float rank=far?seed.z-2.:seed.z,side=far?8.:4.;
 // 每個方塊鏡射、換軸，看不出重複的排列。
 float roll=turfHash(cellAt*.25+17.3);
 vec2 o=seed.xy;
 if(roll>.5)o=o.yx;
 if(fract(roll*4.)>.5)o.x=side-o.x;
 if(fract(roll*8.)>.5)o.y=side-o.y;
 vec2 q=cellAt+o;
 float d=distance(q,eye.xz);
 float rnd=fract(position.z+roll*7.13),rn2=fract(rnd*57.31+seed.x*3.17);
 vec4 m=textureLod(turfM,(q+vec2(600.,550.))/160.,0.);
 // 越遠葉片越少、越寬，整體覆蓋率不變，遠近之間沒有分界線。
 float keep=far?1.-smoothstep(.72,1.,d/turfSet.x)*.9:1./(1.+pow(max(d-6.,0.)/11.,1.55));
 float grow=smoothstep(0.,.10,keep*m.r-rank);
 grow*=far?smoothstep(24.,33.,d)*(1.-smoothstep(turfSet.x*.80,turfSet.x,d)):1.-smoothstep(28.,36.,d);
 float h=turfFloor(q);
 float t=position.y;
 float tall=(.115+.21*rnd*rnd+.09*rn2)*(.35+1.3*m.g)*grow;
 // 成片高低起伏，看得出風吹過的草浪與踩低的地方。
 float swell=.5+.5*sin(q.x*.31+1.7*sin(q.y*.17))*sin(q.y*.27+1.3*sin(q.x*.13));
 tall*=.74+.5*swell;
 tall*=turfClear(q);
 float ang=rn2*6.2831853;
 vec2 dir=vec2(cos(ang),sin(ang));
 vec2 look=normalize(q-eye.xz+vec2(1e-4));
 vec2 across=vec2(-dir.y,dir.x),flat_=vec2(-look.y,look.x);
 // 葉面稍微轉向鏡頭，側看也不會消失成一條線。
 across=normalize(mix(across*sign(dot(across,flat_)+1e-4),flat_,.45));
 float wide=(.0105+.0075*rnd)*turfSet.z*min(3.6,1./sqrt(max(keep,.06)))*(far?1.9:1.);
 wide=max(wide,d*turfSet.y*.62)*step(.001,grow);
 wide*=1.-t*t*.82;
 float gust=sin(dot(q,vec2(.32,.17))-uT*1.94)+.47*cos(q.x*.92-q.y*.61-uT*3.1)+.25*sin(uT*5.3+rnd*21.);
 vec2 bend=dir*(.22+.55*rn2)*tall+vec2(.16,.074)*gust*tall*1.5;
 // 人走過去，草往兩側倒。
 vec2 dd=q-turfFoot.xy;float dl=length(dd);
 float press=(1.-smoothstep(.18,.85,dl))*step(abs(h-turfFoot.z),1.2);
 bend+=dd/max(dl,.03)*press*tall*1.5;
 vec2 gale=turfGust(q);press=max(press,min(1.,length(gale))*1.15);bend+=gale*tall*1.9;
 // 裂口兩側：外圍的草往外倒；裡面大約三成還在，折斷、趴著，其餘連根翻掉
 vec4 torn=turfTorn(q);float left=1.;
 if(torn.z>.002){
  float stay=step(fract(rnd*91.7+rn2*13.3),.32);
  left=mix(1.,stay*(.45+.45*rn2),torn.w);press=max(press,max(torn.z*1.05,torn.w*1.55));
  bend+=torn.xy*tall*(1.35*torn.z+.5*torn.w)+dir*tall*(.45*torn.z+1.2*torn.w);tall*=left;bend*=mix(1.,left,torn.w);wide*=step(.02,left);
 }
 float rise=tall*(t-.16*t*t)*(1.-.55*press);
 turfPos=vec3(q.x-0.,h-.02,q.y)+turfUp*rise;
 turfPos.xz+=bend*t*t+across*position.x*wide;
 vec3 land=turfLand;
 float warm=sin((q.x+600.)*.52+(550.-q.y)*.33)*.10+.24*(rnd-.5);
 land*=(1.16+.36*rn2)*vec3(1.04+warm,.98-warm*.15,1.16-warm);
 // 葉根落在彼此的影子裡，葉尖透光。遠處對比放緩，不閃成雜點。
 vec3 root=vec3(.27,.34,.17),mid=vec3(.60,.74,.35),top=vec3(.93,.96,.55);
 vec3 ramp=t<.5?mix(root,mid,t*2.):mix(mid,top,t*2.-1.);
 float calm=smoothstep(10.,42.,d);
 ramp=mix(ramp,mix(vec3(.50,.62,.30),vec3(.74,.84,.44),t),calm*.8);
 turfTint=mix(land*ramp,vec3(.50,.38,.20)*(.55+.6*t)*(.8+.4*rn2)*(dot(land,vec3(.4))+.35),torn.w*.62); // 沾了土
 vTip=t*(1.-.5*calm);
 turfUp=normalize(turfUp*1.6+vec3(across.x,0.,across.y)*position.x*.55*(1.-calm)+vec3(dir.x,0.,dir.y)*t*.5*(1.-calm));
}
`
// 野花：一片一片開，同一片以同一種為主。花莖一片、五瓣加花心。
export function flowers(count, size) {
  const V = 4 + 11, pos = new Float32Array(count * V * 3), seed = new Float32Array(count * V * 3), index = new Uint32Array(count * (2 + 10) * 3)
  let p = 0, k = 0
  for (let i = 0; i < count; i++) {
    const base = i * V, put = (x, y, z) => {
      pos[p] = x; pos[p + 1] = y; pos[p + 2] = z
      seed[p] = (.5 + i * .7548776662) % 1 * size; seed[p + 1] = (.5 + i * .5698402910) % 1 * size; seed[p + 2] = (i + .5) / count; p += 3
    }
    // y＝0 花莖底、1 花莖頂；2 花心、3 瓣內凹、4 瓣尖
    put(-1, 0, 0); put(1, 0, 0); put(-1, 1, 0); put(1, 1, 0); put(0, 2, 0)
    for (let j = 0; j < 10; j++) { const a = j * Math.PI / 5; put(Math.cos(a), j & 1 ? 3 : 4, Math.sin(a)) }
    index.set([base, base + 1, base + 2, base + 1, base + 3, base + 2], k); k += 6
    for (let j = 0; j < 10; j++) { index.set([base + 4, base + 5 + j, base + 5 + (j + 1) % 10], k); k += 3 }
  }
  return { pos, seed, index }
}
const bloom = common + `
float turfNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(turfHash(i),turfHash(i+vec2(1.,0.)),f.x),mix(turfHash(i+vec2(0.,1.)),turfHash(i+1.),f.x),f.y);}
void turfGrow(){
 vec3 eye=(-viewMatrix[3].xyz)*mat3(viewMatrix);
 float roll=turfHash(cellAt*.25+3.1);
 vec2 o=roll>.5?seed.yx:seed.xy;
 vec2 q=cellAt+o;
 float d=distance(q,eye.xz),r1=turfHash(q*3.7),r2=turfHash(q*5.3+9.);
 vec4 m=textureLod(turfM,(q+vec2(600.,550.))/160.,0.);
 // 花叢：兩層雜訊疊出一片一片，草原多、林地與城裡少。
 float patch_=turfNoise(q*.115)*.62+turfNoise(q*.37+7.)*.38;
 float grow=smoothstep(.54,.70,patch_)*step(.45,m.r)*step(seed.z,.25+.95*m.g)*(1.-smoothstep(34.,46.,d))*turfClear(q)*(1.-turfTorn(q).w);
 float h=turfFloor(q);
 float tall=(.24+.20*r1)*(.55+.75*m.g)*grow;
 float ang=r2*6.2831853;
 float gust=sin(dot(q,vec2(.32,.17))-uT*1.94)+.47*cos(q.x*.92-q.y*.61-uT*3.1);
 vec2 bend=vec2(cos(ang),sin(ang))*.18*tall+vec2(.16,.074)*gust*tall*1.1;
 vec2 dd=q-turfFoot.xy;float dl=length(dd);
 float press=(1.-smoothstep(.18,.85,dl))*step(abs(h-turfFoot.z),1.2);
 bend+=dd/max(dl,.03)*press*tall*1.3+turfGust(q)*tall*1.5;tall*=1.-.55*press;
 float part=position.y,stem=min(part,1.);
 vec3 root=vec3(q.x,h-.02,q.y),top=root+turfUp*tall+vec3(bend.x,0.,bend.y);
 vec2 look=normalize(q-eye.xz+vec2(1e-4));
 turfPos=mix(root,top,stem);
 // 花的種類：同一片同色系，偶爾混一朵別的。
 float kind=fract(turfNoise(q*.045+21.)*2.3+step(.86,r1)*.37);
 vec3 petal=kind<.30?vec3(.93,.91,.84):kind<.55?vec3(.98,.70,.07):kind<.78?vec3(.26,.36,.92):vec3(.86,.40,.72);
 vec3 heart=kind<.30?vec3(.95,.62,.06):kind<.55?vec3(.80,.40,.03):kind<.78?vec3(.12,.12,.42):vec3(.95,.80,.35);
 if(part<1.5){
  turfPos.xz+=vec2(-look.y,look.x)*position.x*max(.0045,d*turfSet.y*.5)*step(.001,grow);
  turfTint=turfLand*mix(vec3(.5,.62,.3),vec3(.8,.95,.45),stem);
 }else{
  float size=(kind<.55?.052:.044)*(.8+.5*r2)*step(.001,grow)*min(1.,grow*2.)*smoothstep(.2,.8,turfClear(q))*(1.+smoothstep(10.,40.,d)*.7);
  // 花面朝上，微微轉向太陽與鏡頭。
  vec3 face=normalize(turfUp+vec3(-.32,0.,.25)+vec3(-look.x,0.,-look.y)*.55+vec3(bend.x,0.,bend.y)*1.4);
  vec3 u=normalize(cross(face,vec3(0.,0.,1.))),v=cross(u,face);
  float reach=part<2.5?0.:part<3.5?.52:1.;
  turfPos+=(u*position.x+v*position.z)*size*reach+face*size*(part<2.5?.10:part<3.5?.0:.22);
  turfTint=part<2.5?heart:petal*(part<3.5?.66:1.04);
  turfUp=normalize(face+vec3(0.,.6,0.));
 }
 vTip=0.;
}
`
export function createMeadow(T, { scene, grid, NX, NY, tone, plantable, foot, wind, sun }) {
  const cells = new Uint8Array(N * N * 4), owner = new Int32Array(SPAN * SPAN * 2).fill(1e9), full = new Uint8Array(SPAN * SPAN)
  const mask = new T.DataTexture(cells, N, N, T.RGBAFormat)
  mask.wrapS = mask.wrapT = T.RepeatWrapping
  mask.minFilter = mask.magFilter = T.LinearFilter
  const land = new Float32Array(NX * NY * 4), field = new T.DataTexture(land, NX, NY, T.RGBAFormat, T.FloatType)
  field.minFilter = field.magFilter = T.NearestFilter
  function terrain() {
    for (let k = 0; k < NX * NY; k++) {
      land[k * 4] = tone[k * 3]; land[k * 4 + 1] = tone[k * 3 + 1]; land[k * 4 + 2] = tone[k * 3 + 2]; land[k * 4 + 3] = grid[k]
    }
    field.needsUpdate = true
  }
  terrain()
  const u = { turfG: { value: field }, turfM: { value: mask }, turfSet: { value: new T.Vector4(40, .001, 1, 0) }, turfFoot: foot, uT: wind,
    turfZone: { value: Array.from({ length: 9 }, () => new T.Vector4()) }, turfZoneR: { value: Array.from({ length: 9 }, () => new T.Vector2()) }, turfZones: { value: 0 },
    turfScar: { value: Array.from({ length: 4 }, () => new T.Vector4()) }, turfScarK: { value: [0, 0, 0, 0] }, turfScars: { value: 0 }, // 裂口兩側倒伏的草
    turfBlast: { value: new T.Vector4() }, turfBlastK: { value: new T.Vector2() } } // 氣浪：起點、終點／半徑、強度
  const dress = (name, code) => {
    const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
    material.name = name
    material.customProgramCacheKey = () => name
    material.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u)
    sh.vertexShader = code + sh.vertexShader
      .replace('void main() {', 'void main() {\n turfGrow();')
      .replace('#include <color_vertex>', '#include <color_vertex>\n vColor.xyz=turfTint;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=turfUp;')
      .replace('#include <begin_vertex>', 'vec3 transformed=turfPos;')
    sh.fragmentShader = 'varying float vTip;\n' + sh.fragmentShader
      .split(': vLightBack').join(': vLightFront').split(': vIndirectBack').join(': vIndirectFront')
    }
    return material
  }
  const material = dress('turf', head), petals = dress('bloom', bloom)
  const meshes = []
  let tier = null, set = null, serial = 0, cursor = 0
  const group = new T.Group()
  group.name = '草皮'
  scene.add(group)
  function clear() {
    for (const m of meshes) { group.remove(m); m.geometry.dispose() }
    meshes.length = 0
  }
  function quality(name) {
    if (tier === name) return
    tier = name; set = TURF[name] || null
    clear()
    group.visible = !!set
    cursor = 0   // 換檔範圍變大，外圈要重新補種
    if (!set) return
    const layers = [[set.blades, 4, 3, false, 420], [Math.ceil(set.blades * .46), 4, 2, false, 700], [set.far, 8, 1, true, 520]]
    if (set.flowers) layers.push([set.flowers, 4, 0, false, 700])
    for (const [n, size, rows, far, cap] of layers) {
      const b = rows ? blades(n, size, rows, far) : flowers(n, size), g = new T.InstancedBufferGeometry()
      // 前綴要和整份方塊同一套亂數名次，換級時留下的是同一批草葉。
      if (rows === 2) for (let i = 2; i < b.seed.length; i += 3) b.seed[i] *= .46
      g.setAttribute('position', new T.BufferAttribute(b.pos, 3))
      g.setAttribute('seed', new T.BufferAttribute(b.seed, 3))
      g.setIndex(new T.BufferAttribute(b.index, 1))
      const at = new T.InstancedBufferAttribute(new Float32Array(cap * 2), 2)
      at.setUsage(T.DynamicDrawUsage)
      g.setAttribute('cellAt', at)
      g.instanceCount = 0
      const mesh = new T.Mesh(g, rows ? material : petals)
      mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false
      mesh.name = '草皮 ' + ['近', '中', '遠', '花'][meshes.length]
      group.add(mesh); meshes.push(mesh)
    }
  }
  // 小圖以世界座標循環定址。方塊記著自己目前裝的是哪一塊，沒補好就不畫。
  const out = [0, 0]
  function fill(bx, by) {
    const a = wrap(bx, SPAN), b = wrap(by, SPAN), slot = b * SPAN + a
    let any = 0
    for (let j = 0; j < BLOCK; j++) for (let i = 0; i < BLOCK; i++) {
      const wx = (bx * BLOCK + i + .5) * CELL, wz = (by * BLOCK + j + .5) * CELL
      // 小圖座標是 X、-Y+1100 方向（跟世界 xz 平移 600、550 一致）
      plantable(wx, 1100 - wz, out)
      const p = ((b * BLOCK + j) * N + a * BLOCK + i) * 4
      cells[p] = out[0] * 255; cells[p + 1] = Math.min(1, out[1]) * 255; cells[p + 3] = 255
      if (out[0] > .02) any = 1
    }
    owner[slot * 2] = bx; owner[slot * 2 + 1] = by; full[slot] = any | (serial << 1 & 254)
  }
  const ring = []
  for (let y = -SPAN / 2; y < SPAN / 2; y++) for (let x = -SPAN / 2; x < SPAN / 2; x++) ring.push([x, y, Math.hypot(x + .5, y + .5)])
  ring.sort((a, b) => a[2] - b[2])
  let hx = 1e9, hy = 1e9
  function grow(x, z, budget) {
    const bx = Math.floor((x + 600) / SIDE), by = Math.floor((z + 550) / SIDE)
    if (bx !== hx || by !== hy) { hx = bx; hy = by; cursor = 0 }
    if (cursor >= ring.length) return
    const limit = performance.now() + budget, reach = (set.reach + 4) / SIDE
    let dirty = false
    for (; cursor < ring.length; cursor++) {
      const r = ring[cursor]
      if (r[2] > reach) { cursor = ring.length; break }
      const cx = bx + r[0], cy = by + r[1], slot = wrap(cy, SPAN) * SPAN + wrap(cx, SPAN)
      if (owner[slot * 2] === cx && owner[slot * 2 + 1] === cy && full[slot] >> 1 === (serial & 127)) continue
      if (performance.now() > limit) break
      fill(cx, cy); dirty = true
    }
    if (dirty) mask.needsUpdate = true
  }
  const frustum = new T.Frustum(), clip = new T.Matrix4(), box = new T.Box3()
  const hAt = (X, Y) => grid[Math.max(0, Math.min(NY - 1, Math.round(Y / 2.5))) * NX + Math.max(0, Math.min(NX - 1, Math.round(X / 2.5)))]
  function list(camera) {
    const ex = camera.position.x, ez = camera.position.z
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(clip)
    const n = [0, 0, 0, 0]
    const put = (layer, x, z, size) => {
      const at = meshes[layer].geometry.attributes.cellAt
      if (n[layer] >= at.count) return
      const h = hAt(x + 600 + size / 2, 550 - z - size / 2)
      box.min.set(x - .5, h - size, z - .5); box.max.set(x + size + .5, h + size + 1, z + size + .5)
      if (!frustum.intersectsBox(box)) return
      at.array[n[layer] * 2] = x; at.array[n[layer]++ * 2 + 1] = z
    }
    const owned = (bx, by) => { const s = wrap(by, SPAN) * SPAN + wrap(bx, SPAN); return owner[s * 2] === bx && owner[s * 2 + 1] === by }
    const planted = (bx, by) => { const s = wrap(by, SPAN) * SPAN + wrap(bx, SPAN); return owner[s * 2] === bx && owner[s * 2 + 1] === by && full[s] & 1 }
    const cx = Math.floor((ex + 600) / 4), cy = Math.floor((ez + 550) / 4)
    for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) {
      const wx = (cx + x) * 4 - 600, wz = (cy + y) * 4 - 550
      const d = Math.hypot(Math.max(wx - ex, 0, ex - wx - 4), Math.max(wz - ez, 0, ez - wz - 4))
      if (d > 36 || !planted(cx + x, cy + y)) continue
      put(d > 18.6 ? 1 : 0, wx, wz, 4)
    }
    if (meshes[3]) for (let y = -12; y <= 12; y++) for (let x = -12; x <= 12; x++) {
      const wx = (cx + x) * 4 - 600, wz = (cy + y) * 4 - 550
      if (Math.hypot(wx + 2 - ex, wz + 2 - ez) < 46 && planted(cx + x, cy + y)) put(3, wx, wz, 4)
    }
    const r = Math.ceil(set.reach / 8) + 1, fx = Math.floor((ex + 600) / 8), fy = Math.floor((ez + 550) / 8)
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const wx = (fx + x) * 8 - 600, wz = (fy + y) * 8 - 550, qx = (fx + x) * 2, qy = (fy + y) * 2
      const near = Math.hypot(Math.max(wx - ex, 0, ex - wx - 8), Math.max(wz - ez, 0, ez - wz - 8))
      const edge = Math.hypot(Math.max(Math.abs(wx - ex), Math.abs(wx + 8 - ex)), Math.max(Math.abs(wz - ez), Math.abs(wz + 8 - ez)))
      if (near > set.reach || edge < 24) continue
      // 四格都補好才畫，不讀到別處留下的舊遮罩
      if (!(owned(qx, qy) && owned(qx + 1, qy) && owned(qx, qy + 1) && owned(qx + 1, qy + 1))) continue
      if (planted(qx, qy) || planted(qx + 1, qy) || planted(qx, qy + 1) || planted(qx + 1, qy + 1)) put(2, wx, wz, 8)
    }
    for (let i = 0; i < meshes.length; i++) {
      const g = meshes[i].geometry
      g.instanceCount = n[i]; meshes[i].visible = n[i] > 0
      if (n[i]) { g.attributes.cellAt.updateRange.count = n[i] * 2; g.attributes.cellAt.needsUpdate = true }
    }
    return n
  }
  // 每個預警：圓心、方向線段（圓形與扇形為零）、半徑。list 已照急迫程度排好：
  // 前八名一定當格生效，其餘讓位；鎖定環（key 為 lock）有自己的第九格。
  const zones = new Map(), wanted = new Set()
  function flatten(list, dt) {
    wanted.clear()
    let n = 0
    for (const e of list) if (e.key === 'lock' || n < 8) { if (e.key !== 'lock') n++; wanted.add(e.key) }
    for (const [key, z] of zones) { z.live = wanted.has(key) }
    for (const e of list) {
      if (!wanted.has(e.key)) continue
      let z = zones.get(e.key)
      if (!z) {
        if (e.key !== 'lock') {
          let used = 0, old = null
          for (const [key, q] of zones) if (key !== 'lock') { used++; if (!q.live && (old === null || q.k < zones.get(old).k)) old = key }
          if (used >= 8) zones.delete(old)
        }
        zones.set(e.key, z = { k: 0 })
      }
      z.x = e.x; z.z = e.z; z.dx = e.dx; z.dz = e.dz; z.r = e.r; z.live = true
    }
    let i = 0
    for (const [key, z] of zones) {
      z.k = Math.max(0, Math.min(1, z.k + dt * (z.live ? 9 : -1.8)))
      if (!z.k && !z.live) { zones.delete(key); continue }
      u.turfZone.value[i].set(z.x, z.z, z.dx, z.dz); u.turfZoneR.value[i++].set(z.r, z.k)
    }
    u.turfZones.value = i
  }
  function update(camera, height, budget = 1.6) {
    if (!set) return
    u.turfSet.value.set(set.reach, 2 / (camera.projectionMatrix.elements[5] * height), set.wide, 0)
    grow(camera.position.x, camera.position.z, budget)
    return list(camera)
  }
  return {
    quality, update, flatten, group, material, terrain, u, meshes,
    // 道具、潮位變了就重算。舊草先留著，由近到遠換新。
    refresh() { serial = (serial + 1) & 127; cursor = 0 },
    get tier() { return tier },
    dispose() { clear(); scene.remove(group); mask.dispose(); field.dispose(); material.dispose(); petals.dispose() },
  }
}
