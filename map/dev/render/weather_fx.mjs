import { contactRain } from './rain_contact.mjs'
import { roofIndex, atlas } from './shelter.mjs'

// 最大雨絲數、高度圖邊長、地圖公尺、雨圈密度。
export const levels = {
  low: [1200, 256, 32, 0],
  mid: [2800, 512, 48, 1],
  high: [5500, 512, 48, 2],
  ultra: [9000, 1024, 64, 3],
  extreme: [14000, 1024, 64, 4],
}
const clamp = (x) => Math.min(1, Math.max(0, x || 0))
const roof = `
uniform sampler2D wxRoof;
uniform vec3 wxOrigin;
uniform float wxRain,wxTime,wxTier,wxWet;
uniform vec2 wxWind;
float wxTop(vec2 p){
 vec2 uv=(vec2(p.x+600.,550.-p.y)-wxOrigin.xy)*wxOrigin.z;
 if(wxOrigin.z==0.||max(abs(uv.x-.5),abs(uv.y-.5))>=.5)return -128.;
 vec2 v=texture2D(wxRoof,uv).rg;
 return dot(v,vec2(652.8,2.55))-128.;
}
`
// 每個水滴在世界座標生成一圈波峰與內側波谷，中心避開格界，遠景淡出。
const rings =
  roof +
  `
float wet96=0.;
vec2 wxRing(vec2 x,float dist,float spread){
 vec2 p=x*(.98+.12*wxTier);
 vec2 cell=floor(p);
 vec3 a=fract(cell.xyx*vec3(.1031,.1030,.0973));
 a+=dot(a,a.yzx+33.33);
 vec3 r=fract((a.xxy+a.yzz)*a.zyx);
 float age=fract(wxTime*(1.15+.6*r.y)+r.x);
 vec2 offset=fract(p)-(.28+.44*r.yz);
 float radius=length(offset);
 float delta=radius-.25*age*spread;
 float width=.013+dist*.0009;
 float crest=max(0.,1.-abs(delta)/width)-.65*max(0.,1.-abs(delta+width)/width);
 return offset/max(.001,radius)*crest*max(0.,1.-age/max(.2,spread))*smoothstep(0.,.08,age)*smoothstep(r.z*.75,r.z*.75+.25,wxRain);
}
`
const land = `
if(wxWet+wxRain>0.){
 float openSky=step(wxTop(wxWorld.xz),wxWorld.y+.12);
 vec3 eye=(-viewMatrix[3].xyz)*mat3(viewMatrix)-wxWorld;
 float dist=length(eye);
 float wet=wxWet*openSky;
 wet96=wet;
 diffuseColor.rgb*=mix(vec3(1.),vec3(.68,.72,.78),wet);
 if(wxRain>0.&&wxTier>0.&&dist<18.&&openSky>.5){
   float spread=wxSpread;
   vec2 ripple=wxRing(wxWorld.xz,dist,spread);
   diffuseColor.rgb+=vec3(.095,.112,.129)*length(ripple)*(1.-smoothstep(8.,18.,dist));
 }
 diffuseColor.rgb+=vec3(.085,.105,.135)*wet*pow(clamp(1.-abs(eye.y)/max(dist,.01),0.,1.),4.);
}
`
const wave = `
 if(wxRain>0.&&cd<26.&&wxTop(vW.xz)<vW.y+.1){
   vec2 hit=wxRing(vW.xz,cd,1.)*(1.-smoothstep(10.,26.,cd));
   if(wxTier>=3.){
     hit+=wxRing(vW.zx*1.47+3.4,cd,.81)*.68*(1.-smoothstep(8.,21.,cd));
     if(wxTier>3.5)hit+=wxRing(vW.zx*1.92-6.4,cd,.62)*.51*(1.-smoothstep(5.,15.,cd));
   }
   N=normalize(N+vec3(hit.x,0.,hit.y)*.42);
   col+=length(hit)*vec3(.24,.3,.34);
 }
`
const breeze = `
uniform vec2 wxWind;
uniform float wxTime;
vec2 wxBend(vec2 p,float height){
 float t=wxTime*2.6+dot(p,vec2(.31,.19));
 return wxWind*height*(.68+.21*sin(t)+.11*sin(t*2.31));
}
`
function bind(m, id, fn) {
  const key = m.customProgramCacheKey(),
    old = m.onBeforeCompile
  m.customProgramCacheKey = () => key + '|weather-' + id
  m.onBeforeCompile = function (sh, r) {
    old.call(this, sh, r)
    fn(sh)
  }
  m.needsUpdate = true
}
function rain(T, u) {
  const g = new T.InstancedBufferGeometry()
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3))
  const seeds = new Float32Array(levels.extreme[0] * 4)
  let seed = 186
  for (let i = 0; i < seeds.length; i++)
    seeds[i] = (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  g.setAttribute('wxSeed', new T.InstancedBufferAttribute(seeds, 4))
  const m = new T.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader:
      roof +
      `
 #include <packing>
 uniform sampler2D wxShadow;
 uniform mat4 wxVP;
 uniform vec3 wxSun;
 uniform float wxGust,wxFlash,wxAmbient,wxDirect,wxHasMap;
 varying vec3 tintDrop;
 float wxLit(vec3 p){
   if(wxHasMap<.5)return 1.;
   vec3 v=(wxVP*vec4(p,1.)).xyz;
   if(max(abs(v.x-.5),abs(v.y-.5))>.498)return 1.;
   return step(v.z-.00025,unpackRGBAToDepth(texture2D(wxShadow,v.xy)));
 }
 attribute vec4 wxSeed;
 uniform float wxSpan;
 uniform vec2 wxShift;
 varying vec3 vDrop;
 void main(){

 if(wxTier>2.5){
  float key=fract(wxSeed.x*75.3+wxSeed.z*11.71);
  float large=step(.945,key);
  float span=mix(wxSpan*.77,14.,large);
  vec3 dim=vec3(span,18.,span);
  float speed=8.5+wxSeed.w*8.+key*2.;
  float freq=.9+wxSeed.x;
  float phase=wxTime*freq+wxSeed.y*31.4;
  float sway=sin(phase);
  vec2 crossWind=vec2(-wxWind.y,wxWind.x);
  float weight=.67+.55*wxSeed.z;
  vec2 bias=vec2(wxSeed.w-.5,key-.5)*.28;
  vec2 offset=crossWind*(.15+.38*wxGust);
  vec3 a=wxSeed.xyz*dim;
  a.y-=wxTime*speed;
  a.xz+=wxShift*weight+offset*sway+bias*wxTime;
  vec3 d=mod(a-cameraPosition+dim*.5,dim)-dim*.5;
  vec3 p=d+cameraPosition;
  float dist=length(d);
  float fade=smoothstep(.65,1.7,dist)*(1.-smoothstep(.32*span,.49*span,dist))*(1.-smoothstep(6.,8.9,abs(d.y)));
  vec2 slope=(3.8*wxWind*weight+offset*freq*cos(phase)+bias)/speed;
  float len=(.006+.013*wxSeed.y)*speed*(1.+large*.18)*(.8+.36*wxRain);
  float top=wxTop(p.xz);
  if(wxTop(p.xz-slope)>p.y+1.||wxTop(p.xz-slope*3.)>p.y+3.)fade=0.;
  float start=clamp(top-p.y,0.,len);
  vec3 ray=vec3(-slope.x,1.,-slope.y);
  vec4 mv=viewMatrix*vec4(p+ray*mix(start,len,position.y),1.);
  vec3 dir=mat3(viewMatrix)*ray;
  vec2 side=normalize(vec2(dir.y,-dir.x)+vec2(.0001));
  float width=(.0028+.0041*wxSeed.x+.00083*dist)*(1.+large*.85);
  mv.xy+=side*position.x*width*(1.-.62*position.y);
  gl_Position=projectionMatrix*mv;
  float shine=max(0.,dot(d/max(.01,dist),wxSun));
  float light=wxLit(p);
  float spec=light*(.08+pow(shine,5.)*1.4)*wxDirect;
  tintDrop=vec3(.47,.61,.76)*wxAmbient*(.52+.48*light)+vec3(1.,.94,.82)*spec+vec3(.65,.82,1.)*wxFlash;
  float alpha=fade*(.18+.51*wxRain)*(.32+.68*fract(wxSeed.z*5.1+key))*(1.-start/len);
  vDrop=vec3(position.xy,alpha*(1.+.29*large+.45*wxFlash));
  return;
 }
 tintDrop=vec3(.74,.84,.96);
  float size=wxSpan;
  vec3 dim=vec3(size,18.,size);
  vec3 a=wxSeed.xyz*dim;
  a.y-=wxTime*(11.+wxSeed.w*5.);
  a.xz+=wxShift*(.84+.32*wxSeed.w);
  vec3 d=mod(a-cameraPosition+dim*.5,dim)-dim*.5;
  vec3 p=d+cameraPosition;
  float dist=length(d);
  float fade=smoothstep(.8,2.3,dist)*(1.-smoothstep(.31*size,.5*size,dist))*(1.-smoothstep(6.,8.9,abs(d.y)));
  float top=wxTop(p.xz);
  if(wxTier>=2.&&dot(wxWind,wxWind)>.01){
    // 沿斜雨向上風取樣，只有在該高度之上有遮蔽才截斷。
    if(wxTop(p.xz-wxWind*.28)>p.y+1.||wxTop(p.xz-wxWind*.84)>p.y+3.)top=p.y+2.;
  }
  vec3 ray=vec3(-wxWind.x*.28,1.,-wxWind.y*.28);
  float len=(.26+.32*wxSeed.w)*(.72+.52*wxRain);
  float clip=max(0.,top-p.y);
  p+=ray*mix(min(clip,len),len,position.y);
  vec4 mv=viewMatrix*vec4(p,1.);
  vec3 dir=mat3(viewMatrix)*ray;
  vec2 side=normalize(vec2(dir.y,-dir.x)+vec2(.0001));
  mv.xy+=side*position.x*(.006+.0008*dist);
  gl_Position=projectionMatrix*mv;
  vDrop=vec3(position.xy,(clip>=len?0.:fade)*(.15+.28*wxRain)*(.6+.4*wxSeed.z));
 }`,
    fragmentShader: `
 varying vec3 vDrop;
 varying vec3 tintDrop;
 uniform float wxTier;
 void main(){
  float a=vDrop.z*(1.-abs(vDrop.x))*(1.-vDrop.y*vDrop.y);
  if(wxTier>=3.){
    a*=smoothstep(.0,.16,vDrop.y)*(1.-smoothstep(.41,1.,vDrop.y));
  }
  gl_FragColor=vec4(tintDrop,a);
  #include <encodings_fragment>
 }`,
  })
  const mesh = new T.Mesh(g, m)
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.name = '鏡頭雨絲'
  mesh.renderOrder = 4
  return mesh
}

// 在事件的第一格重排折線，其餘幀只改透明度。細核心和外暈共用朝鏡頭的帶狀幾何。
function bolt(T) {
  const g = new T.BufferGeometry(),
    vertices = new Float32Array(6 * 80 * 3),
    uv = new Float32Array(6 * 80 * 2)
  g.setAttribute('position', new T.BufferAttribute(vertices, 3))
  g.setAttribute('uv', new T.BufferAttribute(uv, 2))
  const power = { value: 0 }
  const m = new T.ShaderMaterial({
    uniforms: { power },
    depthWrite: false,
    transparent: true,
    side: T.DoubleSide,
    blending: T.AdditiveBlending,
    vertexShader: `varying float across; void main(){vec4 p=modelViewMatrix*vec4(position,1.);p.x+=uv.x*uv.y*max(.38,-p.z*.006);across=uv.x;gl_Position=projectionMatrix*p;}`,
    fragmentShader: `uniform float power;varying float across;void main(){float f=1.-abs(across);gl_FragColor=vec4(mix(vec3(.32,.52,1.),vec3(1.),pow(f,6.)),power*(.36*f*f+pow(f,13.)));}`,
  })
  const mesh = new T.Mesh(g, m)
  mesh.name = '閃電'
  mesh.visible = false
  mesh.frustumCulled = false
  let seed = 0,
    count = 0
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5
  function branch(x, y, z, n, sign) {
    for (let i = 0; i < n; i++) {
      const a = x + rand() * (sign ? 3 : 5) + sign * 1.1,
        b = y + (sign ? -1.5 : 3.1),
        c = z + rand() * 3
      for (let j = 0; j < 6; j++) {
        const end = j === 2 || j === 4 || j === 5
        vertices[count * 3] = end ? a : x
        vertices[count * 3 + 1] = end ? b : y
        vertices[count * 3 + 2] = end ? c : z
        uv[count * 2] = j === 0 || j === 3 || j === 5 ? -1 : 1
        uv[count * 2 + 1] = sign ? 0.51 * (1 - i / n) : 1
        count++
      }
      if (!sign && i % 6 === 4) branch(x, y, z, 8, i % 12 === 4 ? 1 : -1)
      x = a
      y = b
      z = c
    }
  }
  function fire(e) {
    seed = e.id
    count = 0
    branch(e.x - 600, e.h, 550 - e.y, 32, 0)
    g.setDrawRange(0, count)
    g.attributes.position.needsUpdate = g.attributes.uv.needsUpdate = true
  }
  return { mesh, power, fire }
}

export function createWeatherFX(T, scene, env) {
  const sun=scene.children.find(o=>o.isDirectionalLight&&o.castShadow)
  const hemi=scene.children.find(o=>o.isHemisphereLight)
  const u = {
    wxGust: {value:0}, wxFlash: {value:0},
    wxAmbient: {value:1}, wxDirect: {value:1}, wxHasMap:{value:0},
    wxVP: {value:new T.Matrix4()}, wxShadow: {value:null},
    wxSun: {value:new T.Vector3(-.45,.75,.35).normalize()},
    wxRain: { value: 0 },
    wxWet: { value: 0 },
    wxTier: { value: 0 },
    wxTime: { value: 0 },
    wxShift: { value: new T.Vector2() },
    wxWind: { value: new T.Vector2() },
    wxSpan: { value: 20 },
    wxRoof: { value: null },
    wxOrigin: { value: new T.Vector3() },
  }
  const drops = rain(T, u),
    arc = bolt(T),
    map = atlas(T, u),
    bound = new WeakSet()
  scene.add(drops, arc.mesh)
  const contacts=env&&contactRain(T,scene,u,env)
  // 在本幀重建陰影貼圖後讀取，避免切檔讀到已釋放的貼圖。
  drops.onBeforeRender=()=>{
    u.wxShadow.value=sun?.shadow.map?.texture??null
    u.wxHasMap.value=u.wxShadow.value?1:0
    if(sun)u.wxVP.value.copy(sun.shadow.matrix)
  }
  let index,
    level = levels.low,
    last = 0,
    age = Infinity
  function setup(columns, walk, at) {
    index = roofIndex(columns, walk, at)
  }
  function setQuality(q) {
    level = levels[q] || levels.low
    u.wxSpan.value = level[2] * 0.66
    u.wxTier.value = level[3]
  }
  function update(dt, camera, player, w) {
    const wind = w?.wind,
      v = clamp(wind?.strength) * (1 + 0.35 * clamp(wind?.gust)),
      rain = clamp(w?.rain)
    const step = Math.min(0.1, Math.max(0, dt))
    u.wxWind.value.set((wind?.x || 0) * v, -(wind?.y || 0) * v)
    u.wxGust.value=clamp(wind?.gust)
    u.wxFlash.value=clamp(w?.flash)
    u.wxAmbient.value=clamp(hemi?.intensity??.67)
    u.wxDirect.value=clamp(sun?.intensity??.84)
    if(sun)u.wxSun.value.subVectors(sun.position,sun.target.position).normalize()
    u.wxTime.value += step
    u.wxShift.value.addScaledVector(u.wxWind.value, step * 3.8)
    const wet = clamp(w?.wet)
    if (index && (rain || wet))
      map.update(index, camera.position.x + 600, 550 - camera.position.z, level[1], level[2])
    const o = u.wxOrigin.value
    // 新地點尚未完成第一張圖前不在屋內漏雨，音效和風推仍可直接查靜態格。
    const covered =
      o.z > 0 &&
      Math.max(
        Math.abs((camera.position.x + 600 - o.x) * o.z - 0.5),
        Math.abs((550 - camera.position.z - o.y) * o.z - 0.5),
      ) < 0.25
    u.wxWet.value = covered ? wet : 0
    u.wxRain.value = covered ? rain : 0
    if(contacts)contacts(step,camera.position,index)
    drops.visible = u.wxRain.value > 0.001
    drops.geometry.instanceCount = Math.ceil(level[0] * Math.sqrt(rain))
    const e = w?.lightning
    age += Math.max(0, dt)
    if (e?.id > last && Number.isFinite(e.x + e.y + e.h)) {
      last = e.id
      age = 0
      arc.fire(e)
    }
    arc.power.value = age < 0.85 && e?.id === last ? clamp(w?.flash) : 0
    arc.mesh.visible = arc.power.value > 0.003
  }
  function ground(m, terrain = false) {
    bind(m, terrain ? 'terrain' : 'deck', (sh) => {
      Object.assign(sh.uniforms, u)
      if (!terrain)
        sh.vertexShader =
          'varying vec3 wxWorld;\n' +
          sh.vertexShader.replace(
            '#include <project_vertex>',
            `
    vec4 wxPos=vec4(transformed,1.);
    #ifdef USE_INSTANCING
    wxPos=instanceMatrix*wxPos;
    #endif
    wxWorld=(modelMatrix*wxPos).xyz;
    #include <project_vertex>`,
          )
      sh.fragmentShader =
        rings +
        (terrain ? '' : 'varying vec3 wxWorld;\n') +
        sh.fragmentShader.replace(
          '#include <alphatest_fragment>',
          (terrain
            ? land
                .replaceAll('wxWorld', 'vWp')
                .replace(
                  'wxSpread',
                  'smoothstep(.84,.98,normalize(vWn).y)*clamp(.12+vAw.w+.48*vAw.x+.3*vAw.z,.12,.86)',
                )
            : land.replace('wxSpread', '.72')) + '\n#include <alphatest_fragment>',
        )
    })
  }
  function water(m) {
    bind(m, 'water', (sh) => {
      Object.assign(sh.uniforms, u)
      sh.fragmentShader = rings + sh.fragmentShader.replace('float F=.02', wave + 'float F=.02')
    })
  }
  function plant(m, type) {
    if (bound.has(m)) return
    bound.add(m)
    bind(m, type, (sh) => {
      sh.uniforms.wxTime = u.wxTime
      sh.uniforms.wxWind = u.wxWind
      let s = sh.vertexShader
      if (type === 'cover') s = s.replace('if(cvDepth<3.5)', 'wq.xz+=wxBend(io.xz,hg*.18);if(cvDepth<3.5)')
      else if (type === 'card')
        s = s.replace(
          'vec4 mvPosition=viewMatrix*vec4(p,1.);',
          'p.xz+=wxBend(instanceMatrix[3].xz,.037*length(y)*smoothstep(.24,1.,(p.y-instanceMatrix[3].y)/length(y)));vec4 mvPosition=viewMatrix*vec4(p,1.);',
        )
      else
        s = s.replace(
          '#include <project_vertex>',
          `
     #ifdef USE_INSTANCING
     vec3 wxUp=instanceMatrix[1].xyz;
     float wxH=${type === 'tree' ? '.037*length(wxUp)*smoothstep(.24,1.,transformed.y)' : type === 'reed' ? '.085*transformed.y*max(0.,transformed.y)*length(wxUp)' : '.29*max(0.,transformed.y)*length(wxUp)'};
     vec2 wxDelta=wxBend(instanceMatrix[3].xz,wxH);
     vec2 wxX=instanceMatrix[0].xz,wxZ=instanceMatrix[2].xz;
     transformed.xz+=vec2(dot(wxDelta,wxX),dot(wxDelta,wxZ))/max(vec2(.0001),vec2(dot(wxX,wxX),dot(wxZ,wxZ)));
     #endif
     #include <project_vertex>`,
        )
      sh.vertexShader = breeze + s
    })
  }
  return {
    get ready() {
      return !!index
    },
    shelter: (x, y, h) => (index ? index.shelter(x, y, h) : 0),
    // 個人劇情暴雨前預編譯。只借用物件，不移出場景、不改能見度與天氣。
    stormMeshes: [drops, arc.mesh],
    setup,
    update,
    setQuality,
    ground,
    water,
    plant,
  }
}
