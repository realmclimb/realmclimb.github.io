/* 12-22 人群：500 人同在一個廣場時，每個人都畫得出來。
   三級：0 近（現有完整模型，mp.js＋avatar_runtime.mjs 建）、1 中（約 3,300 面）、2 遠（約 540 面）；3＝超出視野。
   中、遠兩級的身體、頭髮、劍、肩披由 dev/build/crowd_bake.py 從遊戲現有模型減面而來（cc/crowd.bin、cc/crowd.jpg），不是另外捏的假人。
   作法：
   - 動作：把 mp.js 給完整模型用的同一批片段（clipSet）逐格算成骨頭矩陣，放進一張貼圖，頂點著色器直接查。
     片段是執行時才烘，走路、格擋之後再改也會自動跟上，不必重跑工具。
   - 每人一列資料（位置、朝向、片段格數、膚色、髮色……），也放在貼圖。同一種零件一次畫完（一個性別的身體一次、一種髮型一次）。
   - 臉：用創角同一支五官彩繪程式畫成 80×80 小圖，全部人拼在一張臉圖集。
   - 換級：兩級同時畫 0.3 秒，用互補的網點交接，總覆蓋量不變，看不到跳動。
   - 名牌：最近約 40 人、隊友、游標指到的人用原本的名牌，其餘畫進一張文字圖集，一次畫完。會互相蓋住的先收起較遠的那個。
   createCrowd(H, 選項) 回傳 set、level、remove、update、stats。沒有 WebGL2 時回傳 null，mp.js 照舊只用完整模型。 */

export const NEAR = 0, MID = 1, FAR = 2, OUT = 3;
/* 各畫質的人數上限。名牌另計。陰影只給最近的 shadow 人。 */
export const BUDGET = {
  low: { near: 12, mid: 60, shadow: 4 },
  mid: { near: 20, mid: 90, shadow: 8 },
  high: { near: 30, mid: 110, shadow: 10 },
  ultra: { near: 30, mid: 110, shadow: 10 },
  extreme: { near: 30, mid: 140, shadow: 10 },
};
const NEAR_M = 45, MID_M = 80, OUT_M = 175;   /* 人不多時改由距離決定 */
const KEEP = .82;                              /* 已在較近一級的人，距離打八二折再排名：要明顯更近才換得掉他，邊界不會來回切 */
export const NAMES = 40;

/* 分級。list：{d 距離, tier 伺服器分級（1 近 2 中 3 遠，0 不明）, lv 目前級別, mate 隊友, wear 戴著限定外觀（全服最多十來人，簡化模型沒有做斗笠、郵差包、提燈，所以優先用完整模型）, force 指定級別}；寫回 want、rank。
   全部人依「折扣後距離」排名，前 near 名用完整模型，再來 mid 名用中級，其餘遠級。沒有人會因為名額不足而消失。 */
export function assign(list, budget) {
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    m.e = m.d * (m.lv === NEAR ? KEEP : m.lv === MID ? .92 : 1) * (m.mate || m.wear ? .7 : 1);
  }
  list.sort(byE);
  let near = 0, mid = 0;
  for (let i = 0; i < list.length; i++) {
    const m = list[i]; m.rank = i;
    if (m.force != null) { m.want = m.force; if (m.force === NEAR) near++; else if (m.force === MID) mid++; continue; }
    const hold = m.lv === undefined ? 1 : 1.1;
    if (m.d > OUT_M * (m.lv === OUT || m.lv === undefined ? .97 : 1)) m.want = OUT;
    /* 伺服器一秒才送一次位置的人（遠級）不值得用完整模型；快走近時伺服器會先升級 */
    else if (near < budget.near && m.tier !== 3 && m.d < NEAR_M * (m.lv === NEAR ? hold : 1)) { m.want = NEAR; near++; }
    else if (mid < budget.mid && m.d < MID_M * (m.lv <= MID ? hold : 1)) { m.want = MID; mid++; }
    else m.want = FAR;
  }
  return list;
}
const byE = (a, b) => a.e - b.e;

/* 名牌避讓：500 人擠在一起時名牌會疊成一團，一個都看不清楚。依優先順序放，和已經放好的重疊就先收起來（人照樣畫）。
   list：{x 中心, y 下緣, w, h, pri 越小越優先, on 目前有沒有顯示}，寫回 show；fixed 是不能動的牌子（NPC、任務）的同樣格式。
   已經顯示的人排序往前 HOLD 名，走動時不會兩個人輪流閃。 */
const PADX = 4, PADY = 2, HOLD = 12, CW = 64, CH = 24;
export function spread(list, fixed = []) {
  const grid = new Map(), hit = (q, put) => {
    const x0 = q.x - q.w / 2 - PADX / 2, x1 = q.x + q.w / 2 + PADX / 2, y1 = q.y + PADY / 2, y0 = q.y - q.h - PADY / 2;
    for (let gx = Math.floor(x0 / CW); gx <= Math.floor(x1 / CW); gx++) for (let gy = Math.floor(y0 / CH); gy <= Math.floor(y1 / CH); gy++) {
      const k = gx * 4096 + gy; let c = grid.get(k);
      if (put) { if (!c) grid.set(k, c = []); c.push([x0, x1, y0, y1]); } else if (c) for (const o of c) if (x0 < o[1] && x1 > o[0] && y0 < o[3] && y1 > o[2]) return true;
    }
    return false;
  };
  for (const q of fixed) hit(q, true);
  list.sort((a, b) => (a.pri - (a.on ? HOLD : 0)) - (b.pri - (b.on ? HOLD : 0)));
  for (const q of list) { q.show = !hit(q, false); if (q.show) hit(q, true); }
  return list;
}

/* 給沒有完整模型的人用的「輕量播放器」：介面跟 THREE.AnimationMixer／AnimationAction 用到的部分一樣，
   所以 mp.js 的 playAnim、scrub（逐格對時、補間）一行都不用改，中、遠級的動作時間和完整模型完全同一套算法。 */
class LiteAct {
  constructor(mix, clip) { this.mix = mix; this.clip = clip; this.time = 0; this.timeScale = 1; this.loop = 2201; this.clampWhenFinished = false; this.paused = false; this.enabled = true; }
  getClip() { return this.clip; }
  reset() { this.time = 0; return this; }
  setLoop(l) { this.loop = l; return this; }
  fadeIn() { return this; }
  fadeOut() { return this; }
  play() { this.mix.cur = this; return this; }
}
export class LiteMixer {
  constructor() { this.cur = null; }
  clipAction(clip) { return new LiteAct(this, clip); }
  stopAllAction() { this.cur = null; }
  update(dt) {
    const a = this.cur; if (!a || !a.timeScale) return;
    const dur = a.clip.duration; let t = a.time + dt * a.timeScale;
    a.time = a.loop === 2200 ? Math.max(0, Math.min(t, dur)) : dur > 0 ? ((t % dur) + dur) % dur : 0;   /* 2200＝只播一次 */
  }
}

/* 互補網點：k>0 畫門檻小於 k 的點；k<0 畫其餘的點（同一點不會兩級都畫，也不會都不畫） */
export const DITHER = `
float rcDither(){ivec2 p=ivec2(mod(gl_FragCoord.xy,4.));int i=p.x+p.y*4;
 float v=i==0?0.:i==1?8.:i==2?2.:i==3?10.:i==4?12.:i==5?4.:i==6?14.:i==7?6.:i==8?3.:i==9?11.:i==10?1.:i==11?9.:i==12?15.:i==13?7.:i==14?13.:5.;return (v+.5)/16.;}
bool rcFaded(float k){float t=rcDither();return k>0.?t>=k:t<1.+k;}
`;

const PEOPLE = 640, TEX = 8;                       /* 每人 8 格資料 */
const TILE = 80, TCOL = 25, TROW = 26;             /* 臉圖集 2000×2080 */
const LW = 256, LH = 40, LCOL = 8, LROW = 80;      /* 名牌圖集 2048×3200，每格 2 位元組 */
const FPS = 30, PERROW = 16;                       /* 動作貼圖：每秒 30 格，一列 16 格姿勢 */
const FADE_S = .3, BLEND_S = .15;
/* 先烘常看到的，其餘依序補上 */
const FIRST = ['Idle', 'Sword_Idle', 'MH_WALK', 'MH_RUN', 'Walking_Backwards', 'Running_Strafe_Left', 'Running_Strafe_Right', 'Sword_Block',
  'MH_A1', 'MH_A2', 'MH_A3', 'MH_HV', 'Dodge_Forward', 'Dodge_Left', 'Dodge_Backward', 'Hit_Light', 'Hit_Heavy', 'Death_A'];
/* 查不到的片段退回最接近的，不會定格 */
export function nearest(name, has) {
  if (has(name)) return name;
  const pick = /Walk.*Back|Backward/.test(name) ? 'Walking_Backwards' : /Strafe_Left/.test(name) ? 'Running_Strafe_Left' : /Strafe/.test(name) ? 'Running_Strafe_Right'
    : /WALK|Walk/.test(name) ? 'MH_WALK' : /RUN|Run|Swim_F/.test(name) ? 'MH_RUN' : /Block/i.test(name) ? 'Sword_Block' : /ROLL|STEP|Dodge/.test(name) ? 'Dodge_Forward'
    : /HIT|Hit/.test(name) ? 'Hit_Light' : /DEAD|Death/.test(name) ? 'Death_A' : /HV|JUDGE|REAP|SPIN|Heavy|Chop/.test(name) ? 'MH_HV' : /Attack|MH_[ABC]\d|THRUST|KICK/.test(name) ? 'MH_A1' : 'Idle';
  return has(pick) ? pick : has('Idle') ? 'Idle' : null;
}

const VERT = `
uniform highp sampler2D cPose,cWho;uniform float cHeadB;uniform vec3 cPivot;uniform vec4 cHead;
attribute vec4 aB,aW;attribute vec2 aI;varying float vFade;
#ifdef RC_SWORD
uniform mat4 cGrip[3],cRack[3];
#endif
vec4 rcW(int k){return texelFetch(cWho,ivec2(k,int(aI.x+.5)),0);}
vec4 rc0,rc1,rc2;
void rcAdd(float f,float bone,float w){if(w<=0.)return;int i=(int(f+.5)*${22}+int(bone+.5))*3,wd=${22 * 3 * PERROW};ivec2 p=ivec2(i%wd,i/wd);
 rc0+=w*texelFetch(cPose,p,0);rc1+=w*texelFetch(cPose,p+ivec2(1,0),0);rc2+=w*texelFetch(cPose,p+ivec2(2,0),0);}
void rcBone(float b,float w,vec4 A,vec4 B){if(w<=0.)return;
#ifdef RC_FAR
 rcAdd(floor(A.z+A.w+.5),b,w);
#else
 float p=B.w;rcAdd(A.z,b,w*(1.-A.w)*(1.-p));rcAdd(B.x,b,w*A.w*(1.-p));rcAdd(B.y,b,w*p);
#endif
}
vec3 rcP,rcN;
void rcSkin(){
 vec4 t0=rcW(0),t1=rcW(1),t2=rcW(2),t3=rcW(3);vec3 P=position/16000.,N=normal;rc0=rc1=rc2=vec4(0.);
#ifdef RC_SWORD
 int rig=int(mod(t3.w+.5,4.));mat4 M=t3.y>.5?cGrip[rig]:cRack[rig];P=(M*vec4(P,1.)).xyz;N=normalize(mat3(M)*N);
 if(t3.y<.5&&t3.w>3.5)P.z-=.045;
 rcBone(t3.y>.5?17.:3.,1.,t1,t2);
#else
 float hw=dot(step(abs(aB-cHeadB),vec4(.5)),aW/255.);
 if(hw>0.){
#ifndef RC_FAR
  float t=smoothstep(cHead.w,cHead.z,P.y),ax=abs(P.x-cHead.x)/cHead.y,f=1.;
  if(t3.z==1.)f=1.+.08*sin(3.14159*min(1.,t*.95));else if(t3.z==2.)f=1.+.1*pow(t,1.3)*smoothstep(.1,.55,ax);else if(t3.z==3.)f=1.-.12*pow(t,1.6);
  P.x=cHead.x+(P.x-cHead.x)*(1.+(f-1.)*hw);
#endif
  P=mix(P,cPivot+(P-cPivot)*t1.y,hw);}
 vec4 w=aW/255.;
#ifdef RC_FAR
 w=vec4(w.xy/(w.x+w.y),0.,0.);
#endif
 rcBone(aB.x,w.x,t1,t2);rcBone(aB.y,w.y,t1,t2);rcBone(aB.z,w.z,t1,t2);
#ifndef RC_FAR
 rcBone(aB.w,w.w,t1,t2);
#endif
#endif
 vec4 q=vec4(P,1.);P=vec3(dot(rc0,q),dot(rc1,q),dot(rc2,q))*t1.x;N=vec3(dot(rc0.xyz,N),dot(rc1.xyz,N),dot(rc2.xyz,N));
 float c=cos(t0.w),s=sin(t0.w);rcP=vec3(c*P.x+s*P.z,P.y,-s*P.x+c*P.z)+t0.xyz;rcN=normalize(vec3(c*N.x+s*N.z,N.y,-s*N.x+c*N.z));vFade=aI.y;}
`;

/* 單一材質改寫：BODY 用貼圖＋膚色＋臉圖集；COLOR 用頂點色＋髮色（或劍的染色） */
function patch(sh, kind, U, far) {
  Object.assign(sh.uniforms, U);
  const def = (far ? '#define RC_FAR\n' : '') + (kind === 'sword' ? '#define RC_SWORD\n' : '');
  const body = kind === 'body';
  sh.vertexShader = def + sh.vertexShader
    .replace('#include <common>', '#include <common>\n' + VERT + (body ? 'varying vec4 vGain,vScalp;varying vec3 vFace;varying vec2 vTile;' : 'attribute vec4 aC,aS;varying vec4 vCol,vTint;varying vec3 vShade,vTint2;varying vec2 vGrad;'))
    .replace('#include <beginnormal_vertex>', 'rcSkin();vec3 objectNormal=rcN;')
    .replace('#include <begin_vertex>', 'vec3 transformed=rcP;' + (body
      ? 'vGain=rcW(4);vScalp=vec4(pow(rcW(5).rgb,vec3(.4545))*.72,mod(rcW(2).z,2.)*dot(step(abs(aB-cHeadB),vec4(.5)),aW/255.));vFace=vec3((position.xy/16000.-cHead.xz2)/cHead.y,normal.z/127.*step(.4,dot(step(abs(aB-cHeadB),vec4(.5)),aW/255.)));vTile=vec2(mod(vGain.w,' + TCOL + '.),floor(vGain.w/' + TCOL + '.));'
      : 'vec4 a=rcW(5),b=rcW(6),c=rcW(7);vCol=aC/255.;vShade=aS.xyz/255.;vTint=' + (kind === 'sword' ? 'vec4(c.rgb,floor(rcW(2).z*.5+.1))' : 'a') + ';vTint2=b.rgb;vGrad=vec2(b.w,c.w);'))
    .replace('cHead.xz2', 'vec2(cHead.x,cFaceY)');
  if (body) sh.vertexShader = sh.vertexShader.replace('uniform vec4 cHead;', 'uniform vec4 cHead;uniform float cFaceY;');
  sh.fragmentShader = def + sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vFade;' + DITHER + (body ? 'varying vec4 vGain,vScalp;varying vec3 vFace;varying vec2 vTile;uniform sampler2D cFace;' : 'varying vec4 vCol,vTint;varying vec3 vShade,vTint2;varying vec2 vGrad;'))
    .replace('#include <clipping_planes_fragment>', 'if(rcFaded(vFade))discard;\n#include <clipping_planes_fragment>');
  if (body) sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
 vec4 bt=texture2D(map,vUv);vec3 rgb=clamp(bt.rgb*mix(vec3(1.),vGain.rgb,bt.a),0.,1.);
 {vec2 q=vec2(vFace.x*.5+.5,(1.25-vFace.y)*.5);vec2 g=clamp(q,.02,.98);
  vec4 ft=texture2D(cFace,(vTile+g)*vec2(${(TILE / (TILE * TCOL)).toFixed(8)},${(1 / TROW).toFixed(8)}));
  float on=smoothstep(.12,.34,vFace.z)*step(0.,q.x)*step(q.x,1.)*step(0.,q.y)*step(q.y,1.);rgb=rgb*(1.-ft.a*on)+ft.rgb*on;
  /* 髮下頭皮上髮色（完整模型也這樣畫），髮束縫隙不露膚色；額頭正面與耳朵不上 */
  float sc=vScalp.a*smoothstep(.25,.45,vFace.y)*(1.-smoothstep(.05,.3,vFace.z)*(1.-smoothstep(1.15,1.35,vFace.y)))*(1.-smoothstep(.93,.99,abs(vFace.x)));rgb=mix(rgb,vScalp.rgb,sc*.9);}
 diffuseColor*=mapTexelToLinear(vec4(rgb,1.));`);
  else {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', kind === 'sword'
      ? 'diffuseColor.rgb=sRGBToLinear(vec4(vCol.rgb,1.)).rgb*mix(vec3(1.),vTint.rgb,vCol.a);'
      : `vec3 hc=vTint.rgb;if(vTint.w>.5){float w=max(.04,vGrad.y),x=clamp((vShade.y-vGrad.x+w*.5)/w,0.,1.);hc=mix(hc,vTint2,x*x*(3.-2.*x));}
 {float L=dot(hc,vec3(.2126,.7152,.0722));hc=max(vec3(0.),L+(hc-L)*(1.+.3*(1.-vShade.x)));}
 diffuseColor.rgb=mix(sRGBToLinear(vec4(vCol.rgb,1.)).rgb,hc*vShade.x,vCol.a);`);
    /* 附魔的劍：火紅、冰藍的自發光（完整特效仍只在近級） */
    if (kind === 'sword') sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'if(vTint.w>.5)totalEmissiveRadiance+=vTint.w>1.5?vec3(.12,.42,.8):vec3(.9,.26,.03);\n#include <emissivemap_fragment>');
    /* 頭髮的打光照抄近景鮮豔上色（avatar_parts.mjs hairShade）的公式，只少了髮絲細紋，換級時顏色才接得上 */
    if (kind === 'hair') sh.fragmentShader = sh.fragmentShader.replace('#include <aomap_fragment>', `if(vCol.a>.5){
  vec3 V=normalize(vViewPosition),G=normalize(vNormal)*(gl_FrontFacing?1.:-1.),D=diffuseColor.rgb;float lum=dot(D,vec3(.2126,.7152,.0722));
  float up=dot(G,normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz))*.5+.5,nf=max(dot(G,normalize(vec3(-.45,.75,.55))),0.);
  reflectedLight.directSpecular*=.2;reflectedLight.indirectDiffuse=mix(.16,.46,up)*D;reflectedLight.directDiffuse+=.45*nf*D*RECIPROCAL_PI;
#if NUM_DIR_LIGHTS>0
  reflectedLight.directDiffuse+=.4*smoothstep(.2,.9,dot(G,directionalLights[0].direction))*mix(D,vec3(1.),.45*smoothstep(0.,.12,lum))*vec3(1.,.879,.723);
#endif
  reflectedLight.indirectDiffuse+=pow(1.-max(dot(G,V),0.),2.5)*.35*D;}
 #include <aomap_fragment>`).replace('#include <tonemapping_fragment>', 'if(vCol.a>.5){vec3 cO=gl_FragColor.rgb;float mO=max(cO.r,max(cO.g,cO.b));if(mO>.72)gl_FragColor.rgb=cO*((.72+.28*(1.-exp(-(mO-.72)/.28)))/mO);}\n#include <tonemapping_fragment>');
  }
}

export function createCrowd(H, { clipSet, runtime, quality = () => 'high', mate = () => false, assets = new URL('../cc/', import.meta.url).href } = {}) {
  const T = H.THREE, R = H.renderer;
  if (!T || !R || !R.capabilities.isWebGL2 || R.capabilities.maxTextureSize < 4096 || R.capabilities.maxVertexTextures < 2) return null;
  const members = new Map(), list = [], free = Array.from({ length: PEOPLE }, (_, i) => PEOPLE - 1 - i);
  const who = new Float32Array(PEOPLE * TEX * 4);
  const data = (px, w, h, format, type) => { const t = new T.DataTexture(px, w, h, format, type); t.magFilter = t.minFilter = T.NearestFilter; t.generateMipmaps = false; return t; };
  const whoT = data(who, TEX, PEOPLE, T.RGBAFormat, T.FloatType);
  const poseH = 512, poseT = data(null, 66 * PERROW, poseH, T.RGBAFormat, T.FloatType); poseT.needsUpdate = true;
  const faceT = data(null, TILE * TCOL, TILE * TROW, T.RGBAFormat, T.UnsignedByteType);
  faceT.magFilter = T.LinearFilter; faceT.minFilter = T.LinearMipmapLinearFilter; faceT.generateMipmaps = true; faceT.needsUpdate = true;
  const nameT = data(null, LW * LCOL, LH * LROW, T.RGBAFormat, T.UnsignedShort4444Type); nameT.magFilter = nameT.minFilter = T.LinearFilter; nameT.needsUpdate = true;
  const root = new T.Group(); root.name = 'crowd'; root.matrixAutoUpdate = false;
  const st = { ready: false, err: '', t0: performance.now(), readyMs: 0, facesMs: 0, posesMs: 0, cpu: 0, tris: 0, draws: 0, lv: [0, 0, 0, 0], names: 0, poses: 0, faces: 0, slice: 0, swaps: 0 };
  let meta = null, bin = null, dispose = false;
  const draws = [], byKey = new Map();
  const rigs = {};                 /* 性別 → { clips, at: Map(片段 → {f0, n, dur}) } */
  const frustum = new T.Frustum(), pv = new T.Matrix4(), ball = new T.Sphere(new T.Vector3(), 1.6), spot = new T.Vector2();

  /* ---------- 模型 ---------- */
  async function load() {
    const [buf, img] = await Promise.all([
      fetch(assets + 'crowd.bin?v=b729da197f').then(r => { if (!r.ok) throw Error('crowd.bin'); return r.arrayBuffer(); }),
      fetch(assets + 'crowd.jpg?v=eb494b09d7').then(r => { if (!r.ok) throw Error('crowd.jpg'); return r.blob(); }).then(b => createImageBitmap(b, { colorSpaceConversion: 'none' })),
    ]);
    const len = new Uint32Array(buf, 4, 1)[0]; meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, len))); bin = { buf, at: 8 + len };
    const w = img.width, h = img.height / 2, cv = document.createElement('canvas'); cv.width = w; cv.height = h * 2;
    const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0); img.close?.();
    const a = x.getImageData(0, 0, w, h).data, m = x.getImageData(0, h, w, h).data; for (let i = 0; i < a.length; i += 4) a[i + 3] = m[i];
    const map = new T.DataTexture(new Uint8Array(a.buffer), w, h, T.RGBAFormat);
    map.encoding = T.sRGBEncoding; map.magFilter = T.LinearFilter; map.minFilter = T.LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 4; map.needsUpdate = true;
    const U = { cPose: { value: poseT }, cWho: { value: whoT }, cFace: { value: faceT }, cHeadB: { value: meta.bones.indexOf('Head') } };
    const M = k => new T.Matrix4().fromArray(k), order = ['m', 'f', 'f8'];
    U.cGrip = { value: order.map(k => M(meta.sword[k].hand)) }; U.cRack = { value: order.map(k => M(meta.sword[k].back)) };
    const mats = {};
    const material = (kind, sex, far) => {
      const id = kind + sex + far; if (mats[id]) return mats[id];
      const b = meta.body[sex], u = { ...U, cPivot: { value: new T.Vector3().fromArray(b.pivot) }, cHead: { value: new T.Vector4(b.cx, b.r, b.chin, b.chin + b.r * .85) }, cFaceY: { value: b.noseY } };
      const m = new T.MeshStandardMaterial({ roughness: kind === 'sword' ? .5 : kind === 'hair' ? .75 : .85, metalness: 0, map: kind === 'body' ? map : null, side: kind === 'body' || kind === 'sword' ? T.FrontSide : T.DoubleSide });
      m.onBeforeCompile = sh => patch(sh, kind, u, far); m.customProgramCacheKey = () => 'rcCrowd' + kind + (far ? 'F' : 'M');
      return mats[id] = m;
    };
    for (const [name, g] of Object.entries(meta.geoms)) {
      const lod = +name.slice(-1), key = name.slice(0, -1).replace(/_$/, ''), kind = key.startsWith('body') ? 'body' : key.startsWith('hair') ? 'hair' : key.startsWith('cloak') ? 'cloak' : 'sword';
      const sex = kind === 'sword' ? 'm' : key.split('_')[1][0];
      mesh(key + lod, geometry(g), material(kind, sex, lod === FAR), g.i / 3);
    }
    H.ccSRGB?.(root);
    extras();
  }
  function geometry(g) {
    const o = new T.InstancedBufferGeometry(), at = (C, k, n) => new C(bin.buf, bin.at + g[k], g.n * n), A = (n, a, s) => o.setAttribute(n, new T.BufferAttribute(a, s));
    A('position', at(Int16Array, 'pos', 4), 4); A('normal', at(Int8Array, 'nor', 4), 4); A('aB', at(Uint8Array, 'bi', 4), 4); A('aW', at(Uint8Array, 'bw', 4), 4);
    if (g.uv != null) o.setAttribute('uv', new T.BufferAttribute(at(Uint16Array, 'uv', 2), 2, true));
    if (g.col != null) { A('aC', at(Uint8Array, 'col', 4), 4); A('aS', at(Uint8Array, 'shade', 4), 4); }
    o.setIndex(new T.BufferAttribute(new Uint16Array(bin.buf, bin.at + g.idx, g.i), 1)); return o;
  }
  function mesh(key, g, material, tris, order = 0) {
    const a = new T.InstancedBufferAttribute(new Float32Array(PEOPLE * 2), 2).setUsage(T.DynamicDrawUsage); g.setAttribute('aI', a); g.instanceCount = 0;
    const m = new T.Mesh(g, material); m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = !!tris && material.isMeshStandardMaterial; m.castShadow = false; m.visible = false; m.renderOrder = order; m.userData.crowd = key;
    root.add(m); const d = { m, g, a, n: 0, tris }; draws.push(d); byKey.set(key, d); return d;
  }
  /* 腳下淡影與文字圖集：各一次繪製 */
  function extras() {
    const quad = () => { const g = new T.InstancedBufferGeometry(), p = new T.PlaneGeometry(1, 1); g.setAttribute('position', p.attributes.position); g.setIndex(p.index); return g; };
    const read = 'uniform highp sampler2D cWho;attribute vec2 aI;varying float vA;varying vec2 vQ;\n#include <common>\n#include <fog_pars_vertex>\n';
    const blob = new T.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { cWho: { value: whoT } },
      vertexShader: read + 'void main(){vec4 t=texelFetch(cWho,ivec2(0,int(aI.x+.5)),0);vQ=position.xy*2.;vA=aI.y;gl_Position=projectionMatrix*viewMatrix*vec4(t.x+position.x*.95,t.y+.035,t.z-position.y*.95,1.);}',
      fragmentShader: 'varying float vA;varying vec2 vQ;void main(){float a=1.-smoothstep(.15,1.,length(vQ));gl_FragColor=vec4(0.,0.,0.,a*a*.42*vA);}' });
    mesh('blob', quad(), blob, 2, 1);
    nameU = { cWho: { value: whoT }, cName: { value: nameT }, cPx: { value: new T.Vector2(1, 1) } };
    const tag = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: nameU,
      vertexShader: read + `uniform vec2 cPx;void main(){int i=int(aI.x+.5);vec4 t=texelFetch(cWho,ivec2(0,i),0),q=texelFetch(cWho,ivec2(1,i),0);
 vec4 p=viewMatrix*vec4(t.x,t.y+1.62*q.x+.26,t.z,1.);float d=-p.z,k=clamp(1.15-d/110.,.5,1.);p.xyz*=1.-.35/max(d,1.);p=projectionMatrix*p;
 vec2 o=(position.xy+vec2(0.,.5))*vec2(${LW}.,${LH}.)*k;o.y=floor(o.y);gl_Position=p+vec4(o*cPx*p.w,0.,0.);
 vQ=(vec2(float(i%${LCOL}),float(i/${LCOL}))+vec2(position.x+.5,.5-position.y))/vec2(${LCOL}.,${LROW}.);vA=aI.y;}`,
      fragmentShader: 'uniform sampler2D cName;varying float vA;varying vec2 vQ;void main(){vec4 c=texture2D(cName,vQ);if(c.a<.02)discard;gl_FragColor=vec4(c.rgb/c.a,c.a*vA);\n#include <encodings_fragment>\n}' });
    mesh('name', quad(), tag, 2, 6);
  }
  let nameU = null;

  /* ---------- 動作貼圖 ---------- */
  let row = 0; const jobs = [];
  async function rig(sex, rt) {
    const base = await rt.rig(sex, meta.body[sex].r); await 0;
    let hip = null; base.root.traverse(o => { if (o.isBone && /Hips$/.test(o.name) && !hip) hip = o; });
    const names = new Set(); base.root.traverse(o => names.add(o.name));
    base.root.userData.hipK = hip.position.y / .71327;
    const clips = clipSet(sex, Math.round(base.root.userData.hipK * 100) / 100, names, base.root);
    const bones = meta.bones.map(n => base.sk.skeleton.bones.findIndex(b => b.name === 'mixamorig' + n));
    const g = rigs[sex] = { clips, at: new Map(), base, bones, mix: new T.AnimationMixer(base.root), rest: base.sk.skeleton.bones.map(b => [b, b.position.clone(), b.quaternion.clone(), b.scale.clone()]) };
    const done = new Set();
    for (const n of [...FIRST, ...Object.keys(clips)]) { const c = clips[n]; if (c && !done.has(c)) { done.add(c); jobs.push({ g, c, n, first: FIRST.includes(n) }); } }
    jobs.sort((a, b) => b.first - a.first);
  }
  const mt = new T.Matrix4();
  /* 每次最多用 ms 毫秒；一段片段寫滿整列再上傳那幾列，不重傳整張 */
  function bake(ms) {
    const end = performance.now() + ms;
    while (jobs.length) {
      const j = jobs[0], { g, c } = j;
      if (!j.px) {
        j.n = Math.max(2, Math.ceil(c.duration * FPS) + 1); j.rows = Math.ceil(j.n / PERROW); j.i = 0;
        if (row + j.rows > poseH) { jobs.length = 0; st.err = '動作貼圖已滿'; return; }
        j.px = new Float32Array(j.rows * PERROW * 66 * 4); g.mix.stopAllAction(); for (const [b, p, q, s] of g.rest) { b.position.copy(p); b.quaternion.copy(q); b.scale.copy(s); }
        j.act = g.mix.clipAction(c); j.act.setLoop(T.LoopOnce); j.act.clampWhenFinished = true; j.act.reset().play();
      }
      while (j.i < j.n) {
        j.act.time = Math.min(j.i / (j.n - 1) * c.duration, c.duration - 1e-4); j.act.paused = false; j.act.enabled = true; g.mix.update(0); g.base.root.updateMatrixWorld(true);
        const S = g.base.sk.skeleton; let o = j.i * 264;
        for (const b of g.bones) { const e = mt.multiplyMatrices(S.bones[b].matrixWorld, S.boneInverses[b]).elements; for (let r = 0; r < 3; r++) { j.px[o++] = e[r]; j.px[o++] = e[4 + r]; j.px[o++] = e[8 + r]; j.px[o++] = e[12 + r]; } }
        j.i++; if (performance.now() > end) return;
      }
      const src = data(j.px, 66 * PERROW, j.rows, T.RGBAFormat, T.FloatType); R.copyTextureToTexture(spot.set(0, row), src, poseT); src.dispose();
      g.at.set(c, { f0: row * PERROW, n: j.n, dur: c.duration }); row += j.rows; st.poses++; g.mix.uncacheClip(c); jobs.shift();
      if (performance.now() > end) return;
    }
    if (!st.posesMs && rigs.m && rigs.f) { st.posesMs = Math.round(performance.now() - st.t0); for (const s in rigs) rigs[s].base = rigs[s].mix = rigs[s].rest = null; }
  }
  /* 片段＋時間 → 貼圖格數。尚未烘好或沒有的片段退回最接近的 */
  function seek(m, clip) {
    const g = rigs[m.sex]; if (!g) return null;
    const p = g.at.get(clip); if (p) return p;
    const n = nearest(clip.name, k => g.at.has(g.clips[k])); return n ? g.at.get(g.clips[n]) : null;
  }

  /* ---------- 一個人 ---------- */
  let rtP = null, rt = null;
  function set(peer, r) {
    let m = members.get(peer);
    if (!m) {
      if (!free.length) return null;
      const s = free.pop(); m = { peer, r, slot: s, lv: undefined, old: OUT, k: 1, want: FAR, look: null, sex: 'm', hair: null, faceOk: false, full: false, tag: false, tagA: 0, op: 1, name: null, act: null, pa: null, pf: 0, pw: 0, blade: 1, d: 1e9, rank: 1e9, force: null, plate: null };
      who.fill(0, s * 32, s * 32 + 32); who[s * 32 + 4] = who[s * 32 + 5] = 1;who[s * 32 + 19] = TCOL * TROW - 1; members.set(peer, m); list.push(m);
    }
    m.r = r; if (rt) dress(m); return m;
  }
  const tint = new T.Color();
  function dress(m) {
    const r = m.r;
    if (m.look !== r.look) {
      const o = rt.describe(r.look || ''), i = m.slot * 32, b = meta?.body[o.sex]; if (!b) return;
      m.look = r.look; m.bad = false; m.sex = o.sex; m.hair = !o.hair ? null : meta.geoms['hair_' + o.sex + o.look.hair + '_1'] ? 'hair_' + o.sex + o.look.hair : 'hair_' + o.sex + 0; m.rig = o.sex === 'm' ? 0 : o.look.hair === 8 ? 2 : 1; m.faceOk = false; m.act = m.pa = null;
      who[i + 4] = o.look.height; who[i + 5] = o.look.head; who[i + 14] = o.look.face; m.scalp = o.hair ? 1 : 0;
      for (let k = 0; k < 3; k++) { who[i + 16 + k] = o.skin[k] / b.ref[k]; who[i + 20 + k] = o.hair1[k]; who[i + 24 + k] = o.hair2[k]; }
      who[i + 23] = o.grad ? 1 : 0; who[i + 27] = o.look.hairGP; who[i + 31] = o.look.hairGS;
      who[i + 19] = TCOL * TROW - 1;   /* 臉還沒畫好前指到最後一格（永遠空白），先看到素臉 */
    }
    if (m.style !== r.style) { m.style = r.style; const s = r.style || {}, i = m.slot * 32; m.sword = s.model || 'SW1'; tint.setHex(s.model ? 0xffffff : s.tint ?? 0xffffff); who[i + 28] = tint.r; who[i + 29] = tint.g; who[i + 30] = tint.b; }
    m.cloak = r.cloak === 'cloak_wolf' ? 'cloak_' + m.sex : null; who[m.slot * 32 + 15] = m.rig + (m.cloak ? 4 : 0);
  }
  function remove(peer) {
    const m = members.get(peer); if (!m) return;
    members.delete(peer); list.splice(list.indexOf(m), 1); free.push(m.slot); m.gone = true; if (m.r.lab) { m.r.lab.suppressed = false; m.r.lab.d.style.opacity = 1; }
  }
  function level(peer, lv) { const m = members.get(peer); if (!m) return null; if (lv !== undefined) m.force = lv; return m.lv; }

  /* 臉：近的先畫，一次一張。彩繪本身每 5 毫秒會讓出，不卡畫面 */
  let painting = false;
  async function paint() {
    if (painting || !rt || !st.ready) return; let best = null;
    for (const m of list) if (!m.faceOk && m.look != null && !m.bad && (!best || m.d < best.d)) best = m;
    if (!best) { if (!st.facesMs && list.length) st.facesMs = Math.round(performance.now() - st.t0); return; }
    painting = true; const m = best, look = m.look;
    try {
      const px = await rt.face(look, TILE, { base: meta.body[m.sex] });
      if (!m.gone && m.look === look) {
        const src = data(px, TILE, TILE, T.RGBAFormat, T.UnsignedByteType);
        R.copyTextureToTexture(spot.set((m.slot % TCOL) * TILE, Math.floor(m.slot / TCOL) * TILE), src, faceT); src.dispose();
        who[m.slot * 32 + 19] = m.slot; m.faceOk = true; st.faces++;
      }
    } catch (e) { m.bad = true; st.err = e.message; }
    painting = false;
  }

  /* ---------- 名牌 ---------- */
  const nc = document.createElement('canvas'); nc.width = LW; nc.height = LH; const nx = nc.getContext('2d', { willReadFrequently: true });
  const nd = new Uint16Array(LW * LH);
  function plate(m, title) {
    const r = m.r; nx.clearRect(0, 0, LW, LH); nx.textAlign = 'center'; nx.textBaseline = 'middle';
    nx.font = '12px system-ui,sans-serif'; const w = Math.min(LW - 6, nx.measureText(r.name).width + 15), x = Math.round((LW - w) / 2);
    nx.fillStyle = 'rgba(16,20,24,.74)'; nx.beginPath(); nx.roundRect ? nx.roundRect(x, 20, w, 19, 4) : nx.rect(x, 20, w, 19); nx.fill(); nx.fillStyle = '#f6f2e8'; nx.fillText(r.name, LW / 2, 30, LW - 20);
    if (title) { nx.font = '700 13px system-ui,sans-serif'; nx.lineWidth = 3; nx.strokeStyle = 'rgba(0,0,0,.8)'; nx.strokeText(title.text, LW / 2, 10); nx.fillStyle = title.color; nx.fillText(title.text, LW / 2, 10); }
    /* 一格兩位元組、預乘透明度 */
    const p = nx.getImageData(0, 0, LW, LH).data; for (let i = 0, j = 0; i < p.length; i += 4, j++) { const a = p[i + 3] / 255; nd[j] = (Math.round(p[i] * a / 17) << 12) | (Math.round(p[i + 1] * a / 17) << 8) | (Math.round(p[i + 2] * a / 17) << 4) | Math.round(p[i + 3] / 17); }
    const src = data(nd, LW, LH, T.RGBAFormat, T.UnsignedShort4444Type); R.copyTextureToTexture(spot.set((m.slot % LCOL) * LW, Math.floor(m.slot / LCOL) * LH), src, nameT); src.dispose();
  }
  const TITLE = { 't-unique': '#ffcf39', 't-rare': '#60e2ff' };
  const titleOf = r => r.title ? { text: r.title.textContent, color: TITLE[r.title.className.split(' ')[1]] || '#ffe9b0' } : null;
  let hover = null, mx = -1, my = -1; const onMove = e => { mx = e.clientX; my = e.clientY; }; globalThis.addEventListener?.('pointermove', onMove, { passive: true });
  const v = new T.Vector3();
  /* 每 0.15 秒重排一次要顯示哪些名牌；游標指到的人與隊友最優先，其餘由近到遠。寬高用實際畫面大小 */
  let tagT = 1; const fixedW = new WeakMap(), tags = [], tagW = new Map();
  function wide(name) { let w = tagW.get(name); if (w === undefined) { if (tagW.size > 2000) tagW.clear(); nx.font = '12px system-ui,sans-serif'; w = Math.min(LW - 6, nx.measureText(name).width + 15); tagW.set(name, w); } return w; }
  function arrange(camera) {
    const W = innerWidth, Hh = innerHeight, fixed = []; tags.length = 0;
    for (const l of H.LB || []) if (l.shown && l.cat !== 'pl') { const n = l.d.textContent; let q = fixedW.get(l); if (!q || q.n !== n) fixedW.set(l, q = { n, w: l.d.offsetWidth, h: l.d.offsetHeight }); fixed.push({ x: l.lx, y: l.ly, w: q.w, h: q.h }); }
    for (const m of list) {
      const r = m.r, o = m.slot * 32; m.tag = false; if (!r.ns || m.lv === OUT || m.lv === undefined || m.d >= 80) continue;
      const full = m.full = !!r.lab && (m.rank < NAMES || m.mate || m === hover);
      v.set(r.x - 600, full ? r.lab.y : r.h + 1.62 * who[o + 4] + .26, 550 - r.y).applyMatrix4(camera.matrixWorldInverse); const d = -v.z; if (d < .3) continue;
      v.applyMatrix4(camera.projectionMatrix); if (Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) continue;
      let w, h; if (full) { const n = r.lab.d.textContent; if (m.labN !== n || !m.labW) { m.labW = r.lab.d.offsetWidth; m.labH = r.lab.d.offsetHeight; m.labN = m.labW ? n : null; } w = m.labW || wide(r.name) * 1.4; h = m.labH || 26; } else { const k = Math.min(1, Math.max(.5, 1.15 - d / 110)); w = wide(r.name) * k; h = (r.title ? 40 : 21) * k; }
      tags.push({ m, x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * Hh, w, h, pri: m === hover ? -1000 : m.mate ? -500 : m.rank, on: m.tagA > 0 });
    }
    for (const q of spread(tags, fixed)) q.m.tag = q.show;
  }
  function point(camera) {   /* 游標 40 點內最近的人 */
    let best = null, bd = 40; if (mx >= 0 && !document.pointerLockElement) for (const m of list) { if (m.lv === OUT || m.d > 80) continue; const r = m.r; v.set(r.x - 600, r.h + 1, 550 - r.y).project(camera); if (v.z > 1) continue; const d = Math.hypot((v.x + 1) / 2 * innerWidth - mx, (1 - v.y) / 2 * innerHeight - my); if (d < bd) { bd = d; best = m; } }
    hover = best;
  }

  /* ---------- 每格 ---------- */
  const add = (key, m, k) => { const d = byKey.get(key); if (!d || d.n >= PEOPLE) return; d.a.array[d.n * 2] = m.slot; d.a.array[d.n * 2 + 1] = k; d.n++; };
  function pose(m, dt) {
    const r = m.r, i = m.slot * 32; let a = r.cur; if (!a) return;
    let clip = a.getClip(), t = a.time; const p = r.bladeP ?? 1;
    /* 站著拔劍、收劍：直接播拔劍、收劍的完整片段；邊走邊拔只換劍的位置 */
    if (p > 0 && p < 1) { const g = rigs[m.sex], c = g && /Idle|IDLE/.test(clip.name) && g.clips[r.bladeR ? 'MH_SHEATHE' : 'MH_DRAW']; if (c && g.at.has(c)) { clip = c; t = (r.bladeR ? 1 - p : p) * c.duration; } }
    const q = seek(m, clip); if (!q) return;
    if (m.act !== clip) { if (m.act) { m.pa = 1; m.pw = 1; m.pf = Math.round(who[i + 6] + who[i + 7]); } m.act = clip; }
    if (m.pw > 0) m.pw = Math.max(0, m.pw - dt / BLEND_S);
    let u = q.dur > 0 ? t / clip.duration : 0; if (q.dur !== clip.duration) u = u % 1; const f = Math.max(0, Math.min(1, u)) * (q.n - 1), f0 = Math.min(q.n - 1, Math.floor(f));
    who[i + 6] = q.f0 + f0; who[i + 7] = f - f0; who[i + 8] = q.f0 + Math.min(q.n - 1, f0 + 1); who[i + 9] = m.pf; who[i + 11] = m.pw;
    who[i + 13] = p >= 24 / 54 ? 1 : 0; m.posed = true;
  }
  const nearReady = m => { const r = m.r; return !!(r.cc && r.cc.fade && r.ccLook === r.look && r.mix && r.mix === r.cc.mix); };
  let tick = 1, nameJobs = 0;
  function update(dt, camera) {
    const t0 = performance.now(), P = H.P, budget = BUDGET[quality()] || BUDGET.high;
    if (!rtP && list.length) start();
    if (!st.ready) { if (meta && rigs.m && rigs.f) { bake(6); if (!jobs.some(j => j.first) && st.poses) { st.ready = true; st.readyMs = Math.round(performance.now() - st.t0); } } }
    else if (jobs.length || !st.posesMs) bake(2.5);
    for (let i = 0; i < list.length; i++) { const m = list[i], r = m.r; m.d = r.ns ? Math.hypot(r.x - P.X, r.y - P.Y) : 1e9; m.tier = r.tier || 0; m.wear = !!r.cosmetics; }
    if ((tick += dt) > .2) { tick = 0; for (const m of list) m.mate = mate(m.peer); assign(list, budget); point(camera); }
    if (!st.ready) { root.visible = false; return; }
    root.visible = true; paint();
    for (const d of draws) d.n = 0;
    pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pv);
    if ((tagT += dt) > .15) { tagT = 0; arrange(camera); }
    st.lv[0] = st.lv[1] = st.lv[2] = st.lv[3] = 0; nameJobs = 0; let named = 0;
    for (let i = 0; i < list.length; i++) {
      const m = list[i], r = m.r, o = m.slot * 32; if (m.look !== r.look || m.style !== r.style) dress(m); if (!r.ns) continue;
      who[o] = r.x - 600; who[o + 1] = r.h; who[o + 2] = 550 - r.y; who[o + 3] = r.f; who[o + 10] = (m.scalp || 0) + (r.enchantEl === 'fire' ? 2 : r.enchantEl === 'ice' ? 4 : 0); pose(m, dt);
      /* 換級：近級要等完整模型建好；上一次交接完才開始下一次 */
      const to = m.want === NEAR && !nearReady(m) ? MID : m.want;
      if (m.lv === undefined) { if (m.posed) { m.lv = to; m.old = to; m.k = 1; } else continue; }
      if (m.k >= 1 && to !== m.lv) { m.old = m.lv; m.lv = to; m.k = m.old === OUT || to === OUT ? 1 : 0; st.swaps++; }
      if (m.k < 1) { m.k = Math.min(1, m.k + dt / FADE_S); if (m.old === NEAR && !nearReady(m)) m.k = 1; }
      if (m.k >= 1) m.old = m.lv;
      st.lv[m.lv]++;
      /* 完整模型的淡入淡出由它自己的材質做同一套網點 */
      const nk = m.lv === NEAR ? (m.k >= 1 ? 1 : m.k) : m.old === NEAR && m.k < 1 ? m.k - 1 : 0;
      r.nearK = nk; if (r.cc?.fade) r.cc.fade.value = nk || 1;
      const shadow = m.lv === NEAR && m.rank < budget.shadow; if (r.cc && r.cc.cast !== shadow) { r.cc.cast = shadow; r.root.traverse(q => { if (q.isMesh) q.castShadow = shadow; }); }
      const full = m.full, ta = m.tagA = Math.max(0, Math.min(1, (m.tagA || 0) + (m.tag ? dt : -dt) / .2));
      if (r.lab) { const off = !full || !ta; if (r.lab.suppressed !== off) r.lab.suppressed = off; const op = full ? Math.round(ta * 10) / 10 : 1; if (m.op !== op) { m.op = op; r.lab.d.style.opacity = op; } }
      if (m.lv === OUT) continue;
      ball.center.set(who[o], r.h + .9, who[o + 2]); if (!frustum.intersectsSphere(ball)) continue;
      if (m.lv !== NEAR) part(m, m.lv, m.k >= 1 ? 1 : m.k); if (m.k < 1 && m.old !== NEAR) part(m, m.old, m.k - 1);
      if (!shadow && m.d < 70) add('blob', m, Math.min(1, (70 - m.d) / 15));
      if (!full && ta && m.d < 80 && H.catOn?.pl !== false) {
        const tt = r.title ? r.title.className : '', key = r.name + '|' + tt; if (m.plate !== key) { if (nameJobs >= 12) continue; nameJobs++; plate(m, titleOf(r)); m.plate = key; }
        add('name', m, ta * Math.min(1, (80 - m.d) / 12)); named++;
      }
    }
    whoT.needsUpdate = true; if (nameU) { const s = R.getSize(spot); nameU.cPx.value.set(2 / s.x, 2 / s.y); }
    st.tris = st.draws = 0; st.names = named;
    for (const d of draws) { d.m.visible = d.n > 0; if (!d.n) continue; d.g.instanceCount = d.n; d.a.updateRange.count = d.n * 2; d.a.needsUpdate = true; st.tris += d.n * d.tris; st.draws++; }
    const ms = performance.now() - t0; st.cpu = st.cpu ? st.cpu * .95 + ms * .05 : ms; st.slice = Math.max(st.slice, ms);
  }
  function part(m, lod, k) { add('body_' + m.sex + lod, m, k); if (m.hair) add(m.hair + lod, m, k); if (m.sword) add(m.sword + lod, m, k); if (m.cloak) add(m.cloak + lod, m, k); }
  function start() {
    rtP = (async () => {
      st.t0 = performance.now();
      const p = runtime(); p.catch(() => {}); if (!meta || !root.children.length) await load(); rt = await p; if (dispose) return;
      H.scene.add(root); for (const m of list) dress(m);
      for (const s of ['m', 'f']) if (!rigs[s]) await rig(s, rt);
      st.err = '';
    })().catch(e => { st.err = e.message || 'error'; console.log('[mp] 人群模型稍後重試', e.stack); setTimeout(() => { rtP = null; }, 10000); });   /* 重試前照舊用完整模型 */
  }
  return {
    set, level, remove, update, stats: () => ({ ...st, lv: st.lv.slice(), people: list.length, budget: BUDGET[quality()] }), root, members, draws,
    get ready() { return st.ready; }, get failed() { return !!st.err && !st.ready; }, want: peer => members.get(peer)?.want, clips: sex => rigs[sex]?.clips,
    dispose() { dispose = true; H.scene.remove(root); globalThis.removeEventListener?.('pointermove', onMove); for (const d of draws) { d.g.dispose(); d.m.material.dispose(); } for (const t of [whoT, poseT, faceT, nameT]) t.dispose(); },
  };
}
