/* 創角頁程式（ccpub_f2）自動改寫給地圖用；原檔不動。build_cc.py 產生 */
window.CCEMBED=function(CCX,document){const F1=window.F1||{isF1:()=>false};
{
const CL=(x,a,b)=>x<a?a:x>b?b:x,L=(a,b,t)=>a+(b-a)*t,SS=(a,b,x)=>{let t=(x-a)/(b-a);t=t<0?0:t>1?1:t;return t*t*(3-2*t)};
// ===================== 設定 =====================
const SKIN=['#fecca7','#f6d7c0','#eec3a2','#e0a983','#c98a63','#a96c48','#7d4d31','#5a3522'];
const HAIRC_OLD=['#231d1a','#4a3326','#7a4f35','#a8784f','#cfaa72','#e6d8b8','#bdbab6','#7e3434','#3a5078','#64477a'],HAIRC=/oldpal/.test(location.search)?HAIRC_OLD:['#1f1b24','#4b2c1f','#86492a','#b9773c','#e3b457','#f2dfa6','#c6cad6','#9c2f3d','#30509e','#6b3f9c'];/* 12-10 換成較濃郁的自然色（?oldpal＝舊色盤，比較用） *//* 12-09 調成較自然、不那麼飽和的髮色（配合髮色層次） */
/* 12-10 高級髮型專用：鮮豔色盤（一般髮型仍用上面的自然色盤）＋漸層預設。ALLC＝自然 10 色＋鮮豔 14 色 */
const PREMC=['#ff4f9a','#ffb0d0','#c48cff','#8456ff','#4f7dff','#86ccff','#3fdccc','#79e070','#ffe05a','#ffa640','#ff4a3c','#b0103c','#f3f0ff','#1b1d3a'],ALLC=HAIRC.concat(PREMC);
const GPRE=[['薰紫→天藍',12,15,.55,.6],['櫻粉→薰紫',11,12,.5,.6],['玫瑰→櫻粉',10,11,.55,.55],['火焰→金黃',20,18,.5,.55],['銀白→冰藍',22,15,.55,.6],['墨黑→寶藍',0,14,.62,.45],['湖水→寶藍',16,14,.5,.6],['金黃→蜜橘',18,19,.5,.6]];
const EYEC=['#a8693a','#3b2416','#6b4423','#3c6e8f','#3f7a4e','#7a8a96','#a0522d','#5e3a7a','#c08a2c'];
const DEF={sex:'m',hair:0,hairColor:1,height:1,head:1,shoulder:1,nose:1,noseH:1,noseW:1,face:0,beardA:1,beardColor:1,mark:0,beard:0,makeup:0,bust:1,hip:1,skin:0,eye:13,eyeColor:0,eyeSize:1,eyeGap:1,eyeY:0,eyeTilt:0,brow:12,browColor:1,browY:0,browSize:1,mouth:5,mouthY:0,mouthSize:1,hairColorP:12,hairG:0,hairC2:15,hairGP:.55,hairGS:.6};
let S=Object.assign({},DEF,CCX.look||{});
try{const j=JSON.parse(localStorage.getItem('rc_cc3')||'null');if(j)S=Object.assign({},DEF,j)}catch(e){}
if(S.hairKeep==null)S.hairKeep=S.hair;
/* 12-09 高級髮型：HAIRS 第三欄 1＝高級；沒買的可以套上預覽，但存檔、設定碼都會換回原本的髮型（S.hairKeep） */
let OWN=[];try{OWN=JSON.parse(localStorage.getItem('rc_own')||'[]')}catch(e){}
const hairE=i=>HAIRS[S.sex][i]||HAIRS[S.sex][0],locked=i=>!!(hairE(i)[2]===1&&!OWN.includes(hairE(i)[0]));/* 12-12 第三欄 2＝標高級但免費（製作人：試玩期不用付費） */
const HQ0=new URLSearchParams(location.search),VRW=+(HQ0.get('vrw')??0)/* 12-11 代理C：鮮豔模式邊緣光改成純同色（原混白 .35 會把背光的髮梢洗成灰濁；?vrw=.35 可比較） */,VA=(HQ0.get('va')||'.16,.46').split(',').map(Number),VF=+(HQ0.get('vf')??.3),VL=+(HQ0.get('vl')??.4);/* 鮮豔模式光線：環境光下／上、相機補光保留比例、受光面提亮 */
const isPrem=()=>!!hairE(S.hair)[2]||/gradtest/.test(location.search);/* 12-10：高級髮型才有鮮豔色盤、漸層、鮮豔上色 */
const VIVALL=!/novivid/.test(location.search);/* 12-10 製作人定案：一般髮型也用鮮豔上色（?novivid＝舊畫法，比較用） */
const hairRootHex=()=>isPrem()?ALLC[S.hairColorP]:HAIRC[S.hairColor];
const clean=()=>{const T=Object.assign({},S);if(locked(T.hair))T.hair=T.hairKeep??0;return T};
const save=()=>{if(CCX)return;try{localStorage.setItem('rc_cc3',JSON.stringify(clean()))}catch(e){}};
/* 髮型（12-08 接上）：Meshy 細緻版 10 款，男女各 5 款；h/h編號.json 已用 tools/hair_pack.py 套好底模座標（耳朵對齊）。
   頭髮掛在頭骨上：跟著頭轉、跟著「頭部大小」一起縮放。髮色只換模型顏色，髮束紋路全部來自 Meshy 法線貼圖，不加程式效果。 */
const HAIRS={m:[[1,'清爽短髮'],[4,'側分短髮'],[6,'長瀏海'],[7,'平頭短髮'],[8,'中分短髮'],[21,'狼尾短髮'],[22,'刺蝟短髮'],[23,'油頭後梳'],[24,'低馬尾長髮'],[25,'浪人高髻'],[0,'光頭'],[101,'風捲緞髮']/* 12-09 晚：製作人決定不當高級款，歸一般款 */],f:[[2,'層次短髮'],[3,'低髮髻'],[5,'高馬尾'],[9,'雙包包頭'],[10,'短雙馬尾'],[11,'高丸子頭'],[12,'皇冠編髮'],[131,'及肩半紮公主頭'],[14,'精靈長直髮'],[15,'側分及下巴短髮'],[201,'冠編長髮',2]/* 代理B F1 */,[0,'光頭']]};window.HAIRS=HAIRS;setTimeout(()=>{window.HAND=HAND;window.SS=SS;window.__fn={hairStrand,hairDepth,scalpWeights,hairTint,hairPush}},0);/* 代理B 測試用 */
/* 五官擺放（以頭為單位：r＝頭殼半寬，從鼻尖量起） */
const LAY={eyeY:.38,eyeX:.50,eyeW:.78,browY:.76,browX:.55,browW:.62,mouthY:-.19,mouthW:.50,noseW:.36};/* 12-09 照目標臉量：眼睛在下巴上 0.85、眉 1.23、鼻 0.47、嘴 0.28（單位＝頭殼半寬） */

// ===================== 五官圖（GPT 畫的 f/*.png） =====================
/* 12-09 五官全面更新：S 裡存的是「檔案編號」（f/eye9.png → 9），男女各有專屬款＋共用款 */
const FACE={
 eye:{pre:'eye',n:16,f:[[9,'杏眼'],[10,'下垂萌眼'],[11,'上揚貓眼'],[12,'星光眼']],m:[[13,'劍眼'],[14,'溫和單眼皮'],[15,'半瞇眼'],[16,'堅毅眼']],both:[[1,'閃亮大眼'],[2,'豆豆眼'],[3,'溫柔眼'],[4,'銳利眼'],[5,'睫毛大眼'],[6,'睫毛豆豆眼'],[7,'睫毛溫柔眼'],[8,'睫毛銳利眼']]},
 brow:{pre:'brow',n:15,f:[[8,'細高挑眉'],[9,'柔和平眉'],[10,'八字眉'],[11,'麻呂眉']],m:[[12,'粗平眉'],[13,'劍眉'],[14,'濃眉'],[15,'斷眉']],both:[[1,'英氣眉'],[2,'粗短眉'],[3,'柔和眉'],[4,'銳利眉'],[5,'彎月眉'],[6,'一字眉'],[7,'拱形眉']]},
 mouth:{pre:'mo',n:8,f:[[1,'溫柔微笑'],[2,'嘟嘴'],[3,'張嘴笑'],[4,'貓咪嘴']],m:[[5,'一字嘴'],[6,'歪嘴笑'],[7,'露齒大笑'],[8,'下彎嘴']]},
 nose:{pre:'no',n:8,both:[[1,'小圓鼻'],[2,'小尖鼻'],[3,'翹鼻'],[4,'寬扁鼻'],[5,'線條鼻'],[6,'點點鼻']],m:[[7,'直挺鼻樑'],[8,'鷹鉤鼻']]},
 mark:{pre:'mk',n:8,both:[[0,'無'],[1,'柔和腮紅'],[2,'動漫腮紅'],[3,'雀斑'],[4,'美人痣'],[5,'臉頰疤'],[6,'眼部刀疤'],[7,'戰士紋臉'],[8,'額頭彎月']]},
 beard:{pre:'bd',n:6,m:[[0,'無'],[1,'鬍渣'],[2,'短絡腮鬍'],[3,'山羊鬍'],[4,'小八字鬍'],[5,'下巴繫帶鬍'],[6,'濃絡腮鬍']],f:[[0,'無']]},
 makeup:{pre:'mu',n:8,f:[[0,'無'],[1,'粉色眼影'],[2,'蜜桃眼影'],[3,'淡紫眼影'],[4,'自然棕眼影'],[5,'臥蠶'],[6,'眼尾紅'],[7,'藍綠漸層'],[8,'金色亮片']],m:[[0,'無']]}};
/* 選單：眼睛、眉毛＝自己性別專屬在前＋共用；嘴巴＝自己性別在前＋另一性別；鼻子、記號＝共用在前＋專屬 */
const optList=k=>{const F=FACE[k],o=S.sex==='f'?'m':'f';if(k==='mouth')return[...F[S.sex],...F[o]];if(k==='nose'||k==='mark')return[...(F.both||[]),...(F[S.sex]||[])];return[...(F[S.sex]||[]),...(F.both||[])]};
const FDEF={f:{eye:9,brow:8,mouth:1,nose:1,mark:0,beard:0,makeup:0},m:{eye:13,brow:12,mouth:1,nose:1,mark:0,beard:0,makeup:0}};
const fixFace=()=>{for(const k in FACE)if(!optList(k).some(([id])=>id===S[k]))S[k]=FDEF[S.sex][k]};
const FIMG={};
const loadFace=()=>Promise.all(Object.entries(FACE).flatMap(([k,F])=>{FIMG[k]=[];return Array.from({length:F.n},(_,i)=>new Promise(ok=>{const im=new Image();im.onload=()=>{FIMG[k][i+1]=im;ok()};im.onerror=()=>ok();im.src=CCX.face[F.pre+(i+1)]||'data:,'}))}));
/* 鬍子：在美術圖上的寬度（頭殼半寬為單位）、中心離嘴巴的高度；記號：位置、寬度、左右成對 */
const BEARD={1:[1.6,-.08,437],2:[1.55,-.05,445],3:[.74,-.05,148],4:[.66,.07,254],5:[1.55,-.02,432],6:[1.65,-.04,452]};/* 第三個數＝圖上鬍子寬度（像素，512 畫布） */
const MARK={1:[.42,.12,.40,1,273,303],2:[.42,.12,.40,1,288,318],3:[.33,.17,.42,1,308,338],4:[.52,.20,.05,0,30,60],5:[-.42,.02,.32,0,213,243],6:[-.5,.38,.16,0,56,395],7:[.45,.08,.36,1,260,290],8:[0,1.02,.20,0,171,201]};/* x、y、寬、成對、圖上寬（像素）、畫布邊長 */
function hexRGB(h){const c=new THREE.Color(h);return[c.r*255,c.g*255,c.b*255]}
function drawImgTint(x,im,W,H,flip,test,col,base){x.clearRect(0,0,W,H);x.save();if(flip){x.translate(W,0);x.scale(-1,1)}x.drawImage(im,0,0,W,H);x.restore();if(!col)return;
 const d=x.getImageData(0,0,W,H),p=d.data,[cr,cg,cb]=hexRGB(col);
 for(let i=0;i<p.length;i+=4){if(p[i+3]<8)continue;const r=p[i],g=p[i+1],b=p[i+2],mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(r+g+b)/3;if(!test(mx,mn,l))continue;const k=l/base;p[i]=Math.min(255,cr*k);p[i+1]=Math.min(255,cg*k);p[i+2]=Math.min(255,cb*k)}
 x.putImageData(d,0,0)}
const drawEye=(x,style,iris,flip)=>{const im=FIMG.eye[style];if(im)drawImgTint(x,im,256,192,flip,(mx,mn,l)=>mx-mn>45&&l>70&&l<205,iris,118)/* 新眼睛（12-04 GPT）：虹膜是棕色漸層，依亮度換成瞳色；深色外框、眼白、高光不動 */};
const drawBrow=(x,style,col)=>{const im=FIMG.brow[style];if(im)drawImgTint(x,im,256,96,false,()=>true,col,42)/* 新眉毛是單色深棕，整條依亮度換成眉色 */};
const drawPlain=(x,k,id,W,H,flip)=>{x.clearRect(0,0,W,H);const im=FIMG[k][id];if(!im)return;x.save();if(flip){x.translate(W,0);x.scale(-1,1)}x.drawImage(im,0,0,W,H);x.restore()};

/* 主角近身影子（dev/render/near_shadow.mjs 每格更新）：臉、脖子、頭髮的自身影子改查 2.5 公釐一格的小圖。
   大影子圖只比「主角最靠太陽的那一面」更前面的東西，所以主角自己不會再以粗格子投到臉上，牆和樹的影子照舊。 */
const NEAR={ncMap:{value:null},ncMat:{value:new THREE.Matrix4()},ncK:{value:new THREE.Vector4(0,0,0,0)},ncOn:{value:0}};
/* 38：膚色亮部和頭髮背光的量（網址可調，比較用）。SKH＝開始壓亮的位置、上限；SKD＝受光面比例；HBL＝背光面的柔和底光；HGR＝髮絲紋對比 */
const NQ=new URLSearchParams(location.search),NV=(k,d)=>(NQ.get(k)||d).split(',').map(Number),SKH=NV('skh','.55,.33'),SKD=NV('skd','.8,.4')
,HBL=NV('hbl','.2,.19'),HDN=NV('hdn','1.15,.62,.40,.26,.13')/* 39 細節強度：烘的法線、髮絲凹凸、細絲、小束、大束顏色差 */,HGR=NV('hgr','1.6'),HWT=NV('hwt','.22'),HSH=NV('hsh','.5,.22,.52');
const NEARPARS=`
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
uniform sampler2D ncMap;uniform mat4 ncMat;uniform vec4 ncK;uniform float ncOn;
#if __VERSION__ >= 300
#define ncTex(p) textureLod(ncMap,p,0.)
#else
#define ncTex(p) texture2D(ncMap,p)
#endif
float ncAt(vec2 p){return unpackRGBAToDepth(ncTex(p));}
float ncSun(sampler2D m,vec2 sz,float bias,float rad,vec4 sc){
 float lit=1.;
 if(ncOn>.5){
 vec3 wn=normalize(vNormal)*(gl_FrontFacing?1.:-1.)*mat3(viewMatrix);
 vec3 wp=cameraPosition-vViewPosition*mat3(viewMatrix)+wn*.007*ncOn;/* ncOn 2＝低畫質，圖粗一倍，偏移也加倍 */
 vec3 q=(ncMat*vec4(wp,1.)).xyz;
 if(max(abs(q.x-.5),abs(q.y-.5))<.485){
 float front=min(q.z,ncAt(q.xy));lit=0.;
 for(int i=0;i<8;i++){float a=float(i)*.7854;vec2 d=vec2(cos(a),sin(a))*ncK.y;front=min(front,min(ncAt(q.xy+d),ncAt(q.xy+d*.5)));}
 for(int x=0;x<5;x++)for(int y=0;y<5;y++){vec2 d=(vec2(float(x),float(y))-2.)*.5*ncK.z;lit+=smoothstep(-.0012,.0012,ncAt(q.xy+d)-q.z+.0009*ncOn);}
 lit*=.04;
 sc.z-=((q.z-front)/ncK.w+.08)*ncK.x*sc.w;
 }}
 return min(lit,getShadow(m,sz,bias,rad,sc));
}
#endif
`;
function nearShade(sh){Object.assign(sh.uniforms,NEAR);const A='#include <lights_fragment_begin>',B='#include <shadowmap_pars_fragment>';
 if(!sh.fragmentShader.includes(A)||!sh.fragmentShader.includes(B))return;
 sh.fragmentShader=sh.fragmentShader.replace(B,B+NEARPARS).replace(A,THREE.ShaderChunk.lights_fragment_begin.replace('getShadow( directionalShadowMap[ i ]','ncSun( directionalShadowMap[ i ]'))}

// ===================== 場景 =====================
const R3=CCX.R3;
const scene=new THREE.Group();
const camera=new THREE.PerspectiveCamera(30,1,.05,50);
const hemi=new THREE.HemisphereLight(0xf2f6ff,0x3a3028,.7);;
const key=new THREE.DirectionalLight(0xfff1dc,.9);key.position.set(1.5,3,2.5);key.castShadow=true;key.shadow.mapSize.set(1024,1024);;
const rim=new THREE.DirectionalLight(0x9fd0ff,.6);rim.position.set(-2,2,-2);;
/* 12-10 測試用：?game=noon / ?game=dusk 換成戶外光（檢查頭髮進遊戲會不會走樣），正式頁面不受影響 */
const GAMEL=new URLSearchParams(location.search).get('game');
const floor=new THREE.Mesh(new THREE.CircleGeometry(1.4,48),new THREE.MeshStandardMaterial({color:'#2b3d4c',roughness:1}));floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;;
const ring=new THREE.Mesh(new THREE.RingGeometry(1.25,1.32,64),new THREE.MeshBasicMaterial({color:'#f2b33d'}));ring.rotation.x=-Math.PI/2;ring.position.y=.003;;
if(GAMEL){rim.intensity=0;if(GAMEL==='dusk'){scene.background=new THREE.Color('#e8a879');hemi.color.set(0xffc9a0);hemi.groundColor.set(0x3d3550);hemi.intensity=.6;key.color.set(0xffa860);key.intensity=1.3;key.position.set(-4,1.6,2);floor.material.color.set('#5a5a3c')}
 else{scene.background=new THREE.Color('#9cc4e8');hemi.color.set(0xcfe4ff);hemi.groundColor.set(0x6b7a45);hemi.intensity=.85;key.color.set(0xfff0d0);key.intensity=1.25;key.position.set(3,6,1.5);floor.material.color.set('#6f8f4a')}}
const loader=new THREE.GLTFLoader();if(window.MeshoptDecoder)loader.setMeshoptDecoder(MeshoptDecoder);
function d2blob(u){const i=u.indexOf(',');const mt=u.slice(5,u.indexOf(';'));const bin=atob(u.slice(i+1));const a=new Uint8Array(bin.length);for(let k=0;k<bin.length;k++)a[k]=bin.charCodeAt(k);return URL.createObjectURL(new Blob([a],{type:mt}))}
const loadGLB=f=>CCX.json(f).then(j=>new Promise((ok,no)=>{for(const b of j.buffers||[])if(b.uri&&b.uri.startsWith('data:'))b.uri=d2blob(b.uri);loader.parse(JSON.stringify(j),f.slice(0,f.lastIndexOf('/')+1),ok,no)}));
const M={},cache={},CLIPS={};
const NOSEH=.004,NOSEW=.011,HAND=1,HEADK=.85,KNOSE=.47,RF=.2577;/* 12-09 新底模：手掌美術已是正確大小（不再縮）；頭維持 85%（約 3.5 頭身）；女生頭殼半寬 0.2577，男生頭縮放到同寬 */

// ===================== 角色準備 =====================
/* 新底模（光頭素臉）：
   1. 量頭：頭殼半寬、鼻尖、下巴。
   2. 貼圖：臉部（頭的正面）把 Meshy 貼圖上的暗色接縫、刮痕、淡淡的嘴線清成附近皮膚的平均色。
   3. 膚色遮罩：換膚色只動皮膚，衣褲鞋不動。
   4. 臉部法線貼圖壓平（遮罩 B 通道），五官直接畫進皮膚貼圖，不再是貼片。 */
async function prepare(sex){const t0=performance.now();
 const gl=await loadGLB(`cc/base_${sex}.json`);
 const root=gl.scene;let sk;root.traverse(o=>{if(o.isSkinnedMesh)sk=o;if(o.isMesh){o.castShadow=true;o.frustumCulled=false}});
 root.updateMatrixWorld(true);
 const bones=sk.skeleton.bones,head=bones.find(b=>/Head$/.test(b.name)),hi=bones.indexOf(head);
 const geo=sk.geometry,P=geo.attributes.position,UV=geo.attributes.uv,SIa=geo.attributes.skinIndex,SWa=geo.attributes.skinWeight,NA=geo.attributes.normal,N=P.count;
 const wn=SWa.normalized?(SWa.array instanceof Uint8Array?1/255:1/65535):1;const mw=sk.matrixWorld,nmx=new THREE.Matrix3().getNormalMatrix(mw);
 const W=new Float32Array(N*3),NW=new Float32Array(N*3),hw=new Float32Array(N);const v=new THREE.Vector3();
 for(let i=0;i<N;i++){v.fromBufferAttribute(P,i).applyMatrix4(mw);W[i*3]=v.x;W[i*3+1]=v.y;W[i*3+2]=v.z;v.fromBufferAttribute(NA,i).applyMatrix3(nmx).normalize();NW[i*3]=v.x;NW[i*3+1]=v.y;NW[i*3+2]=v.z;
  const si=[SIa.getX(i),SIa.getY(i),SIa.getZ(i),SIa.getW(i)],swv=[SWa.getX(i),SWa.getY(i),SWa.getZ(i),SWa.getW(i)];let w=0;for(let k=0;k<4;k++)if(si[k]===hi)w+=swv[k]*wn;hw[i]=w}
 // 頭的量測
 let cx=0,cn=0,top=-9,y0=9;for(let i=0;i<N;i++)if(hw[i]>.5){cx+=W[i*3];cn++;top=Math.max(top,W[i*3+1]);y0=Math.min(y0,W[i*3+1])}cx/=cn;
 /* 12-09 新底模（無鼻素臉）：以「下巴最低點」和「頭殼最寬處」定位，鼻子是虛擬點（下巴往上 0.47 個頭殼半寬，照目標臉量的比例） */
 let chin=9;for(let i=0;i<N;i++)if(hw[i]>.5&&Math.abs(W[i*3]-cx)<.02&&NW[i*3+2]>.2)chin=Math.min(chin,W[i*3+1]);
 const HH=top-chin;
 {let a=9,b=-9;for(let i=0;i<N;i++){const y=W[i*3+1];if(hw[i]>.5&&y>chin+HH*.12&&y<chin+HH*.42){a=Math.min(a,W[i*3]);b=Math.max(b,W[i*3])}}cx=(a+b)/2}/* 中心線＝左右耳外緣的中點 */
 let r=0;for(let i=0;i<N;i++)if(hw[i]>.5&&W[i*3+1]>chin+HH*.55)r=Math.max(r,Math.abs(W[i*3]-cx));/* 頭殼半寬：耳朵以上最寬處 */
 const noseY=chin+r*KNOSE;let nz=-9;for(let i=0;i<N;i++)if(hw[i]>.5&&Math.abs(W[i*3]-cx)<.015&&Math.abs(W[i*3+1]-noseY)<.015)nz=Math.max(nz,W[i*3+2]);
 const H={cx,top,noseY,noseZ:nz,r,chin};
 /* 鼻子縮小：Meshy 的鼻子比美術圖大一倍。以鼻尖後方 3.5 公分為中心，把鼻子的點往中心收（中心強、邊緣漸弱） */
/* 鼻子改成「圓鈕扣鼻」（照美術參考）：把模型原本的大鼻子壓平成臉的曲面，再另外放一顆小圓球當鼻子（跟著頭骨動、顏色跟膚色） */
 /* 12-09 變形資料（臉型、鼻子隆起、胸臀）：記下會動到的頂點原位置與法線，每次從原位置重算，不會累積誤差 */
 let ymin=9,ymax=-9;for(let i=0;i<N;i++){ymin=Math.min(ymin,W[i*3+1]);ymax=Math.max(ymax,W[i*3+1])}const HT=ymax-ymin;
 /* 12-09 晚（跟 GPT 討論後重做）：胸部、臀部不再沿表面法線往外推（側面看是尖錐、橫板），改成「在身體裡放一個橢球，放大時橢球長出表面，
    皮膚跟橢球做平滑聯集」：形狀由橢球決定（圓、下半部飽滿、上緣緩坡、下緣自然折線），1.0 時橢球藏在身體裡＝完全不變 */
 const sz=(x0,y0,front)=>{let v=front?-9:9;for(let i=0;i<N;i++){if(Math.abs(W[i*3]-x0)>.012||Math.abs(W[i*3+1]-y0)>.012)continue;v=front?Math.max(v,W[i*3+2]):Math.min(v,W[i*3+2])}return v};
 const BL=[];for(const sd of[1,-1]){const yb=ymin+HT*.5735,yh=ymin+HT*.4118;BL.push({k:'b',sd,x:.068*sd,y:yb,z:sz(.068*sd,yb,true)-.046,dir:1},{k:'h',sd,x:.055*sd,y:yh,z:sz(.055*sd,yh,false)+.05,dir:-1})}
 const regOf=(i,B)=>{const x=W[i*3],y=W[i*3+1],z=W[i*3+2];if(B.k==='b'){if(x*B.sd<0||Math.abs(x)>.18||z<0)return 0;return (1-SS(.12,.19,Math.hypot(x-B.x,(y-B.y)*.8,z-B.z)))*(1-SS(.15,.18,Math.abs(x)))}
  if(x*B.sd<-.004||z>.02)return 0;return (1-SS(.11,.17,Math.hypot(x-B.x,(y-B.y)*.8,z-B.z)))*(1-SS(B.y+.03,B.y+.055,y))};/* 臀：上緣在衣服下擺前就收掉（不拉扯下擺） */
 const dI=[],dO=[],dN=[],dH=[],dR=[];for(let i=0;i<N;i++){const isH=hw[i]>.02&&W[i*3+1]>chin-.06,rg=BL.map(B=>regOf(i,B));if(!isH&&!rg.some(v=>v>0))continue;
  dI.push(i);dO.push(W[i*3],W[i*3+1],W[i*3+2]);dN.push(NW[i*3],NW[i*3+1],NW[i*3+2]);dH.push(isH?hw[i]:0);dR.push(...rg)}
 /* 法線：變形後重算（同位置的頂點焊在一起算，貼圖接縫不會出現折痕），用「原法線＋(新算−原算)」不改動原本的平滑度 */
 const dPos=new Map();dI.forEach((v,n)=>dPos.set(v,n));const GI=geo.index.array,dF=[];for(let t=0;t<GI.length;t+=3)if(dPos.has(GI[t])||dPos.has(GI[t+1])||dPos.has(GI[t+2]))dF.push(GI[t],GI[t+1],GI[t+2]);
 const wk=new Map(),wG=new Int32Array(dI.length);dI.forEach((v,n)=>{const k=Math.round(W[v*3]*1e5)+','+Math.round(W[v*3+1]*1e5)+','+Math.round(W[v*3+2]*1e5);let g=wk.get(k);if(g===undefined){g=wk.size;wk.set(k,g)}wG[n]=g});
 const defData={idx:Int32Array.from(dI),o:Float32Array.from(dO),n:Float32Array.from(dN),hw:Float32Array.from(dH),reg:Float32Array.from(dR),BL,pos:dPos,F:Int32Array.from(dF),wG,nG:wk.size,W,inv:new THREE.Matrix4().copy(mw).invert(),nmw:new THREE.Matrix3().getNormalMatrix(new THREE.Matrix4().copy(mw).invert())};
 defData.n0=defNormals(defData,defData.o);
 // 貼圖
 const mat=sk.material,img=mat.map.image,TW=img.width,TH=img.height;
 const cv=document.createElement('canvas');cv.width=TW;cv.height=TH;const cx2=cv.getContext('2d',{willReadFrequently:true});cx2.drawImage(img,0,0);
 const id=cx2.getImageData(0,0,TW,TH),px=id.data;
 const un=UV.normalized?(UV.array instanceof Uint16Array?65535:255):1,U=i=>UV.getX(i)/un*TW,Vv=i=>UV.getY(i)/un*TH;
 // 臉部 texel：頭的正面三角形
 const I=geo.index.array,fT=[],fX=[],fY=[],fK=[];/* fK：五官只畫在頭的前半邊。離鼻尖 0.86 個頭殼半寬以內全畫，到 1.03（耳朵前緣）淡完；沒有這層，嘴和鬍子會穿到後腦勺 */{const seen=new Uint8Array(TW*TH);
  for(let t=0;t<I.length;t+=3){const a=I[t],b=I[t+1],c=I[t+2];
   const nzm=(NW[a*3+2]+NW[b*3+2]+NW[c*3+2])/3,ym=(W[a*3+1]+W[b*3+1]+W[c*3+1])/3,xm=Math.abs((W[a*3]+W[b*3]+W[c*3])/3-cx),hm=Math.min(hw[a],hw[b],hw[c]);
   if(hm<.5||nzm<(ym<noseY+r*.4?-.5:.25)||ym>noseY+r*1.05||xm>r*.92)continue;/* 12-09：鼻子以下連臉側、下顎底面也算臉（鬍子的鬢角、下巴底才畫得到） */
   const ax=U(a),ay=Vv(a),bx=U(b),by=Vv(b),qx=U(c),qy=Vv(c),den=(by-qy)*(ax-qx)+(qx-bx)*(ay-qy);if(Math.abs(den)<1e-9)continue;
   const x0=Math.max(0,Math.floor(Math.min(ax,bx,qx))-1),x1=Math.min(TW-1,Math.ceil(Math.max(ax,bx,qx))+1),yy0=Math.max(0,Math.floor(Math.min(ay,by,qy))-1),yy1=Math.min(TH-1,Math.ceil(Math.max(ay,by,qy))+1);const tol=-1.5/Math.sqrt(Math.abs(den));
   for(let y=yy0;y<=yy1;y++)for(let x=x0;x<=x1;x++){const sx=x+.5,sy=y+.5;const l1=((by-qy)*(sx-qx)+(qx-bx)*(sy-qy))/den,l2=((qy-ay)*(sx-qx)+(ax-qx)*(sy-qy))/den,l3=1-l1-l2;if(l1<tol||l2<tol||l3<tol)continue;
    const k=y*TW+x;if(seen[k])continue;seen[k]=1;fT.push(k);fX.push(l1*W[a*3]+l2*W[b*3]+l3*W[c*3]);fY.push(l1*W[a*3+1]+l2*W[b*3+1]+l3*W[c*3+1]);fK.push(1-SS(.86,1.03,(nz-l1*W[a*3+2]-l2*W[b*3+2]-l3*W[c*3+2])/r))}}}
 // 頭部全部 texel（髮下頭皮上髮色用）：位置＋法線
 function sampleScalp(){const hT=[],hP=[],hN=[];{const seen=new Uint8Array(TW*TH);
  for(let t=0;t<I.length;t+=3){const a=I[t],b=I[t+1],c=I[t+2];if(hw[a]<.5||hw[b]<.5||hw[c]<.5)continue;if((W[a*3+1]+W[b*3+1]+W[c*3+1])/3<noseY-r*(NW[a*3+2]+NW[b*3+2]+NW[c*3+2]<-.3?.8:.2)/* 39：後腦往下多取，後頸髮尾的縫才補得到 */)continue;
   const ax=U(a),ay=Vv(a),bx=U(b),by=Vv(b),qx=U(c),qy=Vv(c),den=(by-qy)*(ax-qx)+(qx-bx)*(ay-qy);if(Math.abs(den)<1e-9)continue;
   const x0=Math.max(0,Math.floor(Math.min(ax,bx,qx))-1),x1=Math.min(TW-1,Math.ceil(Math.max(ax,bx,qx))+1),yy0=Math.max(0,Math.floor(Math.min(ay,by,qy))-1),yy1=Math.min(TH-1,Math.ceil(Math.max(ay,by,qy))+1);const tol=-1.5/Math.sqrt(Math.abs(den));
   for(let y=yy0;y<=yy1;y++)for(let x=x0;x<=x1;x++){const sx=x+.5,sy=y+.5;const l1=((by-qy)*(sx-qx)+(qx-bx)*(sy-qy))/den,l2=((qy-ay)*(sx-qx)+(ax-qx)*(sy-qy))/den,l3=1-l1-l2;if(l1<tol||l2<tol||l3<tol)continue;
    const k=y*TW+x;if(seen[k])continue;seen[k]=1;hT.push(k);for(let d=0;d<3;d++){hP.push(l1*W[a*3+d]+l2*W[b*3+d]+l3*W[c*3+d]);hN.push(l1*NW[a*3+d]+l2*NW[b*3+d]+l3*NW[c*3+d])}}}}return{T:Int32Array.from(hT),P:Float32Array.from(hP),N:Float32Array.from(hN)}}
 // 皮膚參考色：臉部 texel 的中位數
 const med=a=>{const bins=new Uint32Array(256);for(let i=0;i<a.length;i++)bins[a[i]]++;let k=a.length>>1;for(let i=0;i<256;i++)if((k-=bins[i])<0)return i};const rs=[],gs=[],bs=[];for(let n=0;n<fT.length;n+=3){const i=fT[n]*4;rs.push(px[i]);gs.push(px[i+1]);bs.push(px[i+2])}
 const ref=[med(rs),med(gs),med(bs)];const dev=i=>Math.hypot(px[i*4]-ref[0],px[i*4+1]-ref[1],px[i*4+2]-ref[2])/255;
 // 縫隙（全黑）往外補色，避免取樣混到黑邊
 const gut=new Uint8Array(TW*TH);for(let i=0;i<TW*TH;i++)gut[i]=px[i*4]+px[i*4+1]+px[i*4+2]<18?1:0;
 {for(let it=0;it<6;it++){const g=gut.slice();for(let y=1;y<TH-1;y++)for(let x=1;x<TW-1;x++){const i=y*TW+x;if(!g[i])continue;let r2=0,g2=0,b2=0,n=0;for(const j of[i-1,i+1,i-TW,i+TW])if(!g[j]){r2+=px[j*4];g2+=px[j*4+1];b2+=px[j*4+2];n++}if(n){px[i*4]=r2/n;px[i*4+1]=g2/n;px[i*4+2]=b2/n;gut[i]=0}}}}
 // 臉部清理：偏離膚色的 texel 換成附近正常皮膚的平均色（半徑 24）
 // 底圖各通道為整數，距離平方 234.09 和 6658.56 都不在整數上。只在漸層內才需要原距離。
 const dev2=i=>{const a=px[i*4]-ref[0],b=px[i*4+1]-ref[1],c=px[i*4+2]-ref[2];return a*a+b*b+c*c};
 {const R=24,Sm=[0,1,2,3].map(()=>new Uint32Array((TW+1)*(TH+1)));
  for(let y=0;y<TH;y++){let a0=0,a1=0,a2=0,a3=0;for(let x=0;x<TW;x++){const i=y*TW+x,ok=!gut[i]&&dev2(i)<(.06*255)**2?1:0;a0+=ok*px[i*4];a1+=ok*px[i*4+1];a2+=ok*px[i*4+2];a3+=ok;const o=(y+1)*(TW+1)+x+1,u=y*(TW+1)+x+1;Sm[0][o]=Sm[0][u]+a0;Sm[1][o]=Sm[1][u]+a1;Sm[2][o]=Sm[2][u]+a2;Sm[3][o]=Sm[3][u]+a3}}
  const q=(k,x0,y0,x1,y1)=>Sm[k][y1*(TW+1)+x1]-Sm[k][y0*(TW+1)+x1]-Sm[k][y1*(TW+1)+x0]+Sm[k][y0*(TW+1)+x0];
  const fix=[];for(let n=0;n<fT.length;n++){const i=fT[n],d=dev(i),k=1;/* 39：高解析臉要平滑的底，壓縮方塊紋全部抹平 */const x=i%TW,y=(i/TW)|0,x0=Math.max(0,x-R),x1=Math.min(TW,x+R+1),y0=Math.max(0,y-R),y1=Math.min(TH,y+R+1),c=q(3,x0,y0,x1,y1);
   const Lc=c<30?ref:[q(0,x0,y0,x1,y1)/c,q(1,x0,y0,x1,y1)/c,q(2,x0,y0,x1,y1)/c];fix.push([i,k,Lc])}
  for(const[i,k,Lc]of fix)for(let c=0;c<3;c++)px[i*4+c]=px[i*4+c]*(1-k)+Lc[c]*k}
 // 膚色遮罩（換膚色用）：接近皮膚參考色的 texel
 const skinIdx=[],skinW=[];for(let i=0;i<TW*TH;i++){if(gut[i])continue;const d2=dev2(i);if(d2<(.32*255)**2){skinIdx.push(i);skinW.push(d2<=51*51?1:SS(.32,.2,dev(i)))}}
 // 遮罩貼圖：B＝臉部法線壓平
 const mc=document.createElement('canvas');mc.width=mc.height=1;const mx=mc.getContext('2d');
 // 無收耳時全圖 B=0。只有需要收耳時才建立原尺寸遮罩。
 mx.fillRect(0,0,1,1);const mtex=new THREE.CanvasTexture(mc);mtex.flipY=false;
 cx2.putImageData(id,0,0);const map=new THREE.CanvasTexture(cv);map.flipY=false;map.encoding=THREE.sRGBEncoding;map.anisotropy=8;
 const rD=new Uint8Array(TW*TH),rTex=new THREE.DataTexture(rD,TW,TH,THREE.LuminanceFormat);rTex.flipY=false;rTex.needsUpdate=true;/* 12-09 晚：髮下頭皮上色處改成霧面（不反光），斜看不會有一條白亮邊 */
 const nm=mat.clone();nm.map=map;nm.userData.u={tMask:{value:mtex},tRough:{value:rTex}};
 /* 39 臉部細節：高解析五官＋皮膚。只有高以上才下載；中、低照舊畫進貼圖。換畫質時 grade 重跑一次 */
 let FH=null,FL=0;const hd39={get FH(){return FH&&FL?FH:null},get level(){return FL},async grade(){const lv=+(HQ.get('fl')??(CCX.fl?CCX.fl():0));if(lv===FL&&(FH||!lv))return;
  if(lv&&!FH){try{const m=await CCX.faceHD(),ao=await CCX.json(`cc/hd/ao_${sex}_a.json`).then(j=>j.n===N?Uint8Array.from(atob(j.a),c=>c.charCodeAt(0)):null).catch(()=>null);const f=m.faceHD(THREE,t=>document.createElement(t));f.attribute(geo,W,H,ao,hw);FH=f}catch(e){console.warn('臉部細節未載入',e);return}}
  FL=lv;nm.needsUpdate=true}};nm.customProgramCacheKey=()=>'cc'+(FH?FL:0);await hd39.grade();
 nm.onBeforeCompile=s=>{nearShade(s);if(FH&&FL){FH.patch(s,FL);s.extensions={derivatives:true}}Object.assign(s.uniforms,nm.userData.u);s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D tMask;uniform sampler2D tRough;').replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,1.0,texture2D(tRough,vUv).r);')
  .replace('#include <aomap_fragment>','#include <aomap_fragment>\nreflectedLight.directDiffuse*='+SKD[0].toFixed(2)+';reflectedLight.directSpecular*='+SKD[1].toFixed(2)+';')
  /* 額頭過亮：亮部用肩線壓低並等比例縮三色，深膚色在門檻以下，不受影響也不會變灰 */
  .replace('#include <tonemapping_fragment>','{vec3 cS=gl_FragColor.rgb;float mS=max(cS.r,max(cS.g,cS.b));if(mS>'+SKH[0].toFixed(3)+')gl_FragColor.rgb=cS*(('+SKH[0].toFixed(3)+'+'+SKH[1].toFixed(3)+'*(1.-exp(-(mS-'+SKH[0].toFixed(3)+')/'+SKH[1].toFixed(3)+')))/mS);}\n#include <tonemapping_fragment>')
  .replace('#include <normal_fragment_maps>',THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;','mapN.xy *= normalScale*(1.0-texture2D(tMask,vUv).b);'))};
 sk.material=nm;
 // 肩膀骨
 const hands=bones.filter(b=>/(Left|Right)Hand$/.test(b.name));/* 手掌縮小（Meshy 生成的手太大） */
 const sh={L:bones.find(b=>/LeftShoulder$/.test(b.name)),R:bones.find(b=>/RightShoulder$/.test(b.name))},shP={L:sh.L.position.clone(),R:sh.R.position.clone()};
 const bindMW=sk.matrixWorld.clone();
 /* 頭髮擺動用的身體碰撞體（綁定姿勢的世界座標）：脖子、肩線、上背各一根膠囊，半徑用身體頂點量 */
 const bp=n=>{const b=bones.find(x=>new RegExp(n+'$').test(x.name));return b?new THREE.Vector3().setFromMatrixPosition(b.matrixWorld):null};
 const capR=(a,b,maxD,q,f)=>{const ab=b.clone().sub(a),L2=ab.lengthSq(),ds=[];for(let i=0;i<N;i++){if(hw[i]>.3)continue;const px=W[i*3]-a.x,py=W[i*3+1]-a.y,pz=W[i*3+2]-a.z;let t=(px*ab.x+py*ab.y+pz*ab.z)/L2;if(t<0||t>1)continue;if(f&&!f(px,py,pz))continue;
   const dx=px-ab.x*t,dy=py-ab.y*t,dz=pz-ab.z*t,d=Math.hypot(dx,dy,dz);if(d<maxD)ds.push(d)}ds.sort((x,y)=>x-y);return ds.length?ds[Math.floor(ds.length*q)]:0};
 const caps=[],capBones=[];{const nk=bp('Neck'),hd=bp('Head'),la=bp('LeftArm'),ra=bp('RightArm'),s2=bp('Spine2'),s1=bp('Spine1');
  const bb=n=>bones.find(x=>new RegExp(n+'$').test(x.name));
  if(nk&&hd){caps.push([nk,hd,capR(nk,hd,.09,.45)]);capBones.push([bb('Neck'),bb('Head')])}
  /* 肩線：只量肩膀上面的皮（頭髮只會落在肩上）；兩端往內收，不超出肩頭 */
  if(la&&ra){caps.push([la.clone().lerp(ra,.16),ra.clone().lerp(la,.16),capR(la,ra,.14,.5,(x,y,z)=>y>0)]);capBones.push([bb('LeftArm'),bb('RightArm'),bb('RightArm'),.16,bb('LeftArm'),.16])}
  /* 上背：只量背後的皮（身體前後扁，用全身量會凸出胸前） */
  if(s1&&s2&&nk){/* 上背：膠囊放在背後皮膚內側（中心＝背面往前 7 公分、半徑 7 公分），不會凸出胸前 */
   const A=s1.clone(),B=nk.clone().lerp(s2,.35),rb=.07;let zb=9;for(let i=0;i<N;i++){if(hw[i]>.3)continue;const y=W[i*3+1];if(y<A.y||y>B.y||Math.abs(W[i*3]-A.x)>.05)continue;zb=Math.min(zb,W[i*3+2])}
   const d=new THREE.Vector3(0,0,zb+rb-(A.z+B.z)/2),sb=bb('Spine2');sb.updateMatrixWorld(true);const loc=d.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(sb.matrixWorld).invert());
   caps.push([A.add(d),B.add(d),rb]);capBones.push([bb('Spine1'),bb('Neck'),null,0,bb('Spine2'),.35,sb,loc])}}
 head.updateMatrixWorld(true);const headBind=new THREE.Matrix4().copy(head.matrixWorld).invert(),headBindS=new THREE.Vector3().setFromMatrixScale(head.matrixWorld).x;
 const scalp=sampleScalp();window.__prepMs=performance.now()-t0;return {hd39,caps,capBones,bindMW,defData,headBind,headBindS,root,sk,head,hands,H,sh,shP,scalp,sampleScalp,rough:{D:rD,tex:rTex},face:{T:Int32Array.from(fT),X:Float32Array.from(fX),Y:Float32Array.from(fY),K:Float32Array.from(fK),base:px,skinIdx:Int32Array.from(skinIdx),skinW:Float32Array.from(skinW),ref,TW,TH,cx:cx2,map,mtex,mx}};
}

// ===================== 畫五官與膚色進貼圖 =====================
function paint(){const C=M.cur;if(!C)return;const F=C.face,H=C.H,r=H.r;
 const out=new ImageData(new Uint8ClampedArray(F.base),F.TW,F.TH),o=out.data;
 const tc=hexRGB(SKIN[S.skin]),k0=tc[0]/F.ref[0],k1=tc[1]/F.ref[1],k2=tc[2]/F.ref[2];
 for(let n=0;n<F.skinIdx.length;n++){const i=F.skinIdx[n]*4,w=F.skinW[n];o[i]=o[i]*(1+(k0-1)*w);o[i+1]=o[i+1]*(1+(k1-1)*w);o[i+2]=o[i+2]*(1+(k2-1)*w)}
 if(C.rough&&C._rW!==C.scalpW){C._rW=C.scalpW;const R=C.rough.D;R.fill(0);if(C.scalpW){const Sc=C.scalp,w=C.scalpW;for(let q=0;q<w.length;q++)if(w[q]>0)R[Sc.T[q]]=Math.round(255*Math.min(1,w[q]*1.5))}C.rough.tex.needsUpdate=true}
 if(C.scalpW&&C.hairObj){const hc=hexRGB(hairRootHex()).map(x=>x*SPA[3]),Sc=C.scalp,w=C.scalpW;for(let q=0;q<w.length;q++){let a=w[q];if(a<=0)continue;const sk=C.scalpS;if(sk){const t=sk[q]/255;a+=(t-.60)*(C.hairHi?.16:.62)*Math.min(1,a*4)*(1-Math.min(1,Math.max(0,a-.8)*5));a=Math.min(1,Math.max(0,(a-.06)/.74));a=a*a*(3-2*a)*.97;if(a<=0)continue;const k=C.hairHi?.44+.20*t:.62+.34*t,i=Sc.T[q]*4;for(let j=0;j<3;j++)o[i+j]=o[i+j]*(1-a)+hc[j]*k*a;continue}a=a<SPA[0]?0:a>SPA[1]?1:(a-SPA[0])/(SPA[1]-SPA[0]);a=a*a*(3-2*a)*SPA[2];if(a<=0)continue;/* 12-10：頭皮上色邊緣：中等柔和＋最多 85% 不透明（太軟像噴槍、太硬像貼紙） */const i=Sc.T[q]*4;o[i]=o[i]*(1-a)+hc[0]*a;o[i+1]=o[i+1]*(1-a)+hc[1]*a;o[i+2]=o[i+2]*(1-a)+hc[2]*a}}
 const cvOf=(w,h,draw)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{willReadFrequently:true});draw(x);return x.getImageData(0,0,w,h)};
 const FA=C.hd39&&C.hd39.FH,fv=+(HQ.get('fv')??0)/* 39f：五官退回第一批，只留膚色均勻和耳朵層次 */,FH=FA&&fv&&FA.has(S)?FA:null;if(FA&&!FH)FA.skin();const parts=[],X=t=>H.cx+r*t,Y=t=>H.noseY+r*t,cv=(w,h,f)=>cvOf(w,h,f);
 const ey=LAY.eyeY+S.eyeY*.08,eg=LAY.eyeX*S.eyeGap,es=S.eyeSize,ew=r*LAY.eyeW*es,my=LAY.mouthY+S.mouthY*.06;
 /* 畫的順序：記號 → 眼妝 → 鬍子 → 鼻子 → 嘴巴 → 眼睛 → 眉毛（後畫的蓋在上面） */
 const mk=MARK[S.mark];if(mk&&FIMG.mark[S.mark]){const w=r*mk[2]*mk[5]/mk[4],im=FIMG.mark[S.mark],h=w*im.height/im.width;
  for(const sg of mk[3]?[-1,1]:[1]){const x=mk[3]?sg*Math.abs(mk[0]):mk[0];parts.push({x:X(x),y:Y(mk[1]),w,h,rot:0,mode:1,img:cv(256,Math.round(256*h/w),c=>drawPlain(c,'mark',S.mark,256,Math.round(256*h/w),mk[3]&&sg>0))})}}
 if(S.makeup&&S.sex==='f')for(const sg of[-1,1]){const w=ew*1.35;parts.push({x:X(sg*eg),y:Y(ey),w,h:w*.75,rot:sg*S.eyeTilt*.25,mode:1,img:cv(256,192,c=>drawPlain(c,'makeup',S.makeup,256,192,sg>0))})}
 const bd=BEARD[S.beard];if(bd&&S.sex==='m'){const w=r*bd[0]*512/bd[2],byk=LAY.mouthY+S.mouthY*.03+bd[1];parts.push({x:X(0),y:Y(byk),w,h:w,rot:0,mode:S.beard===1?1:0,img:cv(256,256,c=>{drawPlain(c,'beard',S.beard,256,256);const d=c.getImageData(0,0,256,256),q=d.data,[cr,cg,cb]=hexRGB(HAIRC[S.beardColor??1]),A=S.beardA;for(let i=0;i<q.length;i+=4){if(!q[i+3])continue;if(S.beard===1){for(let j=0;j<3;j++)q[i+j]=128+(q[i+j]-128)*1.8*A;continue}const k=(q[i]+q[i+1]+q[i+2])/3/75;q[i]=Math.min(255,cr*k*1.15);q[i+1]=Math.min(255,cg*k*1.15);q[i+2]=Math.min(255,cb*k*1.15);q[i+3]=Math.min(255,q[i+3]*A)}/* 12-09 修「鬍子蓋到鼻子」：這張臉鼻子到嘴只有 0.19 頭寬，美術的八字鬍太厚、上緣高過鼻頭。做法：嘴巴以上的部分往嘴巴壓扁（中間壓 2 倍、兩側鬢角幾乎不動），再把鼻頭一小圈的鬍子淡掉；鼻子改在鬍子之後畫 */const s2=256/w,myc=128-(my-byk)*s2,ncy=128+byk*s2+.02*s2,src=new Uint8ClampedArray(q),K=2.0,sg=.30*s2;for(let y=0;y<256&&y<myc;y++)for(let x=0;x<256;x++){const kx=1+(K-1)*Math.exp(-(((x-128)/sg)**2)),sy=myc-(myc-y)*kx,y0=Math.floor(sy),t=sy-y0,i=(y*256+x)*4;if(y0<0||y0>=255){q[i+3]=0;continue}const a=(y0*256+x)*4,b=a+1024;for(let k=0;k<4;k++)q[i+k]=src[a+k]*(1-t)+src[b+k]*t}for(let y=0;y<256;y++)for(let x=0;x<256;x++){const e=Math.hypot((x-128)/(.12*s2),(y-ncy)/(.10*s2));if(e>=1.1)continue;const m=SS(.7,1.1,e),i=(y*256+x)*4;if(S.beard===1){for(let k=0;k<3;k++)q[i+k]=128+(q[i+k]-128)*m}else q[i+3]*=m}c.putImageData(d,0,0)})})}/* 鬍子跟髮色；鬍渣是比例層，濃淡加強 1.8 倍 *//* 鬍子跟髮色 */
 if(FH)FH.set(S,{ex:eg,ey,ew:LAY.eyeW*es,tilt:S.eyeTilt*.25,bx:LAY.browX*S.eyeGap,by:LAY.browY+S.browY*.08+S.eyeY*.05,browW:LAY.browW,my,mouthW:LAY.mouthW},{brow:FIMG.brow[S.brow]},HAIRC[S.browColor],EYEC[S.eyeColor],fv);else{parts.push({x:X(0),y:Y(0),w:r*LAY.noseW,h:r*LAY.noseW,rot:0,mode:1,img:cv(128,128,c=>drawPlain(c,'nose',S.nose,128,128))});/* 鼻子畫在鬍子之後 */
 {const w=r*LAY.mouthW*S.mouthSize;parts.push({x:X(0),y:Y(my),w,h:w/2,rot:0,mode:1,img:cv(256,128,c=>drawPlain(c,'mouth',S.mouth,256,128))})}
 for(const sg of[-1,1])parts.push({x:X(sg*eg),y:Y(ey),w:ew,h:ew*.75,rot:sg*S.eyeTilt*.25,img:cv(256,192,x=>drawEye(x,S.eye,EYEC[S.eyeColor],sg>0))});
 const by=LAY.browY+S.browY*.08+S.eyeY*.05;for(const sg of[-1,1])parts.push({x:X(sg*LAY.browX*S.eyeGap),y:Y(by),w:r*LAY.browW*S.browSize,h:r*LAY.browW*.375*S.browSize,rot:0,img:cv(256,96,x=>{if(sg>0){x.translate(256,0);x.scale(-1,1)}drawBrow(x,S.brow,HAIRC[S.browColor])})})}
 for(const p of parts){const c=Math.cos(p.rot),s=Math.sin(p.rot),iw=p.img.width,ih=p.img.height,d=p.img.data,R=Math.hypot(p.w,p.h)/2;
  for(let n=0;n<F.T.length;n++){if(!F.K[n])continue;const dx=F.X[n]-p.x,dy=F.Y[n]-p.y;if(dx>R||dx<-R||dy>R||dy<-R)continue;const u=(dx*c+dy*s)/p.w+.5,v=.5-(-dx*s+dy*c)/p.h;if(u<0||u>=1||v<0||v>=1)continue;
   const fx=u*iw-.5,fy=v*ih-.5,x0=Math.max(0,Math.floor(fx)),y0=Math.max(0,Math.floor(fy)),x1=Math.min(iw-1,x0+1),y1=Math.min(ih-1,y0+1),ax=CL(fx-x0,0,1),ay=CL(fy-y0,0,1);
   const S4=k=>{const a=d[(y0*iw+x0)*4+k],b=d[(y0*iw+x1)*4+k],e=d[(y1*iw+x0)*4+k],f=d[(y1*iw+x1)*4+k];return(a*(1-ax)+b*ax)*(1-ay)+(e*(1-ax)+f*ax)*ay};
   const al=S4(3)/255*F.K[n];if(al<=0)continue;const i=F.T[n]*4;if(p.mode)for(let k=0;k<3;k++)o[i+k]=o[i+k]*(1+al*(S4(k)/128-1));else for(let k=0;k<3;k++)o[i+k]=o[i+k]*(1-al)+S4(k)*al}}/* mode 1＝比例層：皮膚乘上圖的明暗比例，任何膚色都自然 */
 F.cx.putImageData(out,0,0);F.map.needsUpdate=true}

// ===================== 套用設定 =====================
let mixer=null,acts={},curAct='Idle';
const hairCache={};
/* 髮下頭皮上髮色：頭髮模型只有表面髮束，髮束之間的縫會露出底模的光頭皮膚（看起來像禿一塊）。
   真人髮束下面還是頭髮，所以把「正上方有頭髮」的頭皮畫成較暗的髮色（遊戲角色常用做法）。
   只動頭髮正下方的皮膚，不動頭髮本身，也不加髮絲紋或光澤。 */
/* 個別髮型：額頭正面不畫髮色的高度（頭殼半寬，從鼻子算）；中分露額頭的髮型要拉高，不然分線旁會有一塊黑影 */
const SCALPF={};
function scalpWeights(C,geo){const Pa=geo.attributes.position,Ia=geo.index.array,mw=C.bindMW,v=new THREE.Vector3(),pts=[];
 const pushP=(x,y,z)=>{v.set(x,y,z).applyMatrix4(mw);pts.push(v.x,v.y,v.z)};
 const used=new Uint8Array(Pa.count);for(let t=0;t<Ia.length;t+=3){const a=Ia[t],b=Ia[t+1],c=Ia[t+2];if(a!==b||b!==c){used[a]=used[b]=used[c]=1}}/* 12-10：被拿掉的面（三點相同）不算頭髮覆蓋 */
 for(let i=0;i<Pa.count;i++)if(used[i])pushP(Pa.getX(i),Pa.getY(i),Pa.getZ(i));
 for(let t=0;t<Ia.length;t+=3){const a=Ia[t],b=Ia[t+1],c=Ia[t+2];if(a===b&&b===c)continue;pushP((Pa.getX(a)+Pa.getX(b)+Pa.getX(c))/3,(Pa.getY(a)+Pa.getY(b)+Pa.getY(c))/3,(Pa.getZ(a)+Pa.getZ(b)+Pa.getZ(c))/3)}
 const CS=.02,g=new Map(),key=(x,y,z)=>x*73856093^y*19349663^z*83492791;
 for(let i=0;i<pts.length;i+=3){const k=key(Math.floor(pts[i]/CS),Math.floor(pts[i+1]/CS),Math.floor(pts[i+2]/CS));let a=g.get(k);if(!a)g.set(k,a=[]);a.push(i)}
 const Sc=C.scalp,n=Sc.T.length,w=new Float32Array(n),fac=new Float32Array(n),H=C.H;const TT=[performance.now()];
 /* 12-09 晚：頭皮切成 5 mm 小格，每格只算一次「上面有沒有頭髮」（以前每個貼圖點都算，換髮型要等好幾秒） */
 const CC=.005,cm=new Map(),cid=new Int32Array(n),cx3=[],cy3=[],cz3=[],sp=[],sn=[],cnt=[],k3=(x,y,z)=>(x+512)*1048576+(y+512)*1024+(z+512);
 for(let q=0;q<n;q++){const px=Sc.P[q*3],py=Sc.P[q*3+1],pz=Sc.P[q*3+2],x=Math.floor(px/CC),y=Math.floor(py/CC),z=Math.floor(pz/CC),k=k3(x,y,z);let i=cm.get(k);if(i===undefined){i=cnt.length;cm.set(k,i);cx3.push(x);cy3.push(y);cz3.push(z);sp.push(0,0,0);sn.push(0,0,0);cnt.push(0)}cid[q]=i;
  const nl=Math.hypot(Sc.N[q*3],Sc.N[q*3+1],Sc.N[q*3+2])||1;sp[i*3]+=px;sp[i*3+1]+=py;sp[i*3+2]+=pz;sn[i*3]+=Sc.N[q*3]/nl;sn[i*3+1]+=Sc.N[q*3+1]/nl;sn[i*3+2]+=Sc.N[q*3+2]/nl;cnt[i]++;
  const nz=Sc.N[q*3+2]/nl,ry=py-H.noseY,fy=(SCALPF[C.hairId]||1.15)+(C.hairHi&&C.hairId===1?.20:0)/* 高模的瀏海自己有厚度，額頭不用墊底色 */,front=SS(.25,.45,nz)*(1-SS(H.r*(fy-.2),H.r*fy,ry)),ear=SS(H.r*.97,H.r*1.04,Math.abs(px-H.cx))*(1-SS(.06,.09,Math.abs(py-H.noseY-.05)));/* 額頭正面（瀏海下）、耳朵不上色 */
  const dn=.16*SS(.15,.55,-nz),earAt=(x,y,z)=>{const u=y/H.r,w=(H.noseZ-z)/H.r;return SS(.035,.085,Math.abs(x-H.cx)/H.r-.83-.22*u)*SS(.70,.78,w)*(1-SS(1.40,1.48,w))*(1-SS(.50,.60,u))+(C.hairHi?SS(.45,.55,w)*(1-SS(.98,1.04,w))*(1-SS(.42,.52,u))*(w<.8?1:SS(-.10,-.02,Math.abs(x-H.cx)/H.r-.83-.22*u)):0)};/* 高模的鬢角自己就有，耳前不墊色 *//* 量底模得到的耳朵範圍（單位＝頭殼半寬） *//* 39：後頸髮尾之間的縫也補底色 */fac[q]=(1-front)*(1-ear)*SS(-.03-dn,.03-dn,ry)*(1-earAt(px,ry,Sc.P[q*3+2]))*(C.hairHi?1-SS(.45,.62,-nz)*SS(.82,.88,Math.abs(px-H.cx)/H.r)*(1-SS(1.35,1.45,(H.noseZ-Sc.P[q*3+2])/H.r))*(1-SS(.55,.65,ry/H.r)):1)/* 朝後的那面是耳背 *//* 耳朵（含耳背、耳根）不上色 */}
 const NC=cnt.length,v0=new Float32Array(NC),fr=new Uint8Array(NC);TT.push(performance.now());
 let gx0=1e9,gy0=1e9,gz0=1e9,gx1=-1e9,gy1=-1e9,gz1=-1e9;for(let i=0;i<NC;i++){gx0=Math.min(gx0,cx3[i]);gy0=Math.min(gy0,cy3[i]);gz0=Math.min(gz0,cz3[i]);gx1=Math.max(gx1,cx3[i]);gy1=Math.max(gy1,cy3[i]);gz1=Math.max(gz1,cz3[i])}
 const PD=8;gx0-=PD;gy0-=PD;gz0-=PD;const GX=gx1-gx0+PD+1,GY=gy1-gy0+PD+1,GZ=gz1-gz0+PD+1,GD=new Int32Array(GX*GY*GZ).fill(-1),gi=(x,y,z)=>(x*GY+y)*GZ+z;for(let i=0;i<NC;i++)GD[gi(cx3[i]-gx0,cy3[i]-gy0,cz3[i]-gz0)]=i;/* 小格用陣列直接查（比 Map 快很多） */
 const hg=new Map();for(const[k,a]of g){const buf=new Float32Array(3*a.length);let i=0;for(const j of a){buf[i++]=pts[j];buf[i++]=pts[j+1];buf[i++]=pts[j+2]}hg.set(k,buf)}
 for(let i=0;i<NC;i++){const px=sp[i*3]/cnt[i],py=sp[i*3+1]/cnt[i],pz=sp[i*3+2]/cnt[i];let nx=sn[i*3],ny=sn[i*3+1],nz=sn[i*3+2];const nl=Math.hypot(nx,ny,nz)||1;nx/=nl;ny/=nl;nz/=nl;
  fr[i]=nz>.3&&py<H.noseY+H.r*1.45?1:0;const tmx=fr[i]?.015:.06,R=fr[i]?1:2;/* 額頭正面：頭髮要貼在 1.5 公分內才算蓋住（瀏海懸空就不上色）；頭頂後腦 8 公分內都算 */
  const cx=Math.floor(px/CS),cy=Math.floor(py/CS),cz=Math.floor(pz/CS);
  // 頭皮只需判斷有無合格髮點，找到第一個就結束。
  search:for(let dx=-R;dx<=R;dx++)for(let dy=-R;dy<=R;dy++)for(let dz=-R;dz<=R;dz++){const a=hg.get(key(cx+dx,cy+dy,cz+dz));if(!a)continue;
   for(let jj=0;jj<a.length;jj+=3){const hx=a[jj]-px,hy=a[jj+1]-py,hz=a[jj+2]-pz,t=hx*nx+hy*ny+hz*nz;if(t<-.004||t>tmx)continue;const lat=Math.hypot(hx-t*nx,hy-t*ny,hz-t*nz);if(lat<.009){v0[i]=1;break search}}}}
 TT.push(performance.now());/* 上色範圍在 3D 空間整理：合攏（填滿髮束縫隙）→ 去小碎塊 → 往內縮 → 平滑 */
 const offs=R=>{const o=[];for(let x=-R;x<=R;x++)for(let y=-R;y<=R;y++)for(let z=-R;z<=R;z++)if(x*x+y*y+z*z<=R*R+.5)o.push([x,y,z]);return o};
 const offI=R=>Int32Array.from(offs(R).map(([x,y,z])=>(x*GY+y)*GZ+z)),base=Int32Array.from({length:NC},(_,i)=>gi(cx3[i]-gx0,cy3[i]-gy0,cz3[i]-gz0));
 const morph=(src,R,isMax)=>{const o=offI(R),out=new Float32Array(NC);for(let i=0;i<NC;i++){let m=src[i];const b0=base[i];for(let t=0;t<o.length;t++){const j=GD[b0+o[t]];if(j<0)continue;const v=src[j];if(isMax?v>m:v<m)m=v;if(m===(isMax?1:0))break}out[i]=m}return out};
 const vA=morph(morph(v0,6,true),6,false),vB=morph(morph(v0,2,true),2,false);let v1=new Float32Array(NC);for(let i=0;i<NC;i++)v1[i]=fr[i]?vB[i]:vA[i];/* 合攏：頭頂後腦縫小於 3 公分就補滿；額頭正面只補 1 公分（不然 M 字髮際線的凹處會被填成一片糊色） */
 let v2=morph(morph(v1,1,false),1,true);for(let i=0;i<NC;i++)v2[i]=Math.min(v2[i],v1[i]);/* 去掉 1 公分以下的碎塊 */
 TT.push(performance.now());let v3=morph(v2,2,false);for(let i=0;i<NC;i++){const b=sn[i*3+2]/(Math.hypot(sn[i*3],sn[i*3+1],sn[i*3+2])||1);if(b<-.25&&sp[i*3+1]/cnt[i]<H.noseY+.06)v3[i]=v2[i]}/* 39：後頸不內縮，髮尾之間才補得滿 *//* 往內縮 1 公分（再平滑 1 公分＝漸層剛好收在髮際線內，外面看不到糊糊的一圈） */
 const so=offI(2),v4=new Float32Array(NC);for(let i=0;i<NC;i++){let s2=0,c2=0;const b0=base[i];for(let t=0;t<so.length;t++){const j=GD[b0+so[t]];if(j<0)continue;s2+=v3[j];c2++}v4[i]=s2/c2}
 for(let q=0;q<n;q++){const px=Sc.P[q*3]/CC-.5,py=Sc.P[q*3+1]/CC-.5,pz=Sc.P[q*3+2]/CC-.5,x0=Math.floor(px),y0=Math.floor(py),z0=Math.floor(pz);let s2=0,c2=0;
  for(let dx=0;dx<2;dx++)for(let dy=0;dy<2;dy++)for(let dz=0;dz<2;dz++){const xx=x0+dx-gx0,yy=y0+dy-gy0,zz=z0+dz-gz0;if(xx<0||yy<0||zz<0||xx>=GX||yy>=GY||zz>=GZ)continue;const j=GD[gi(xx,yy,zz)];if(j<0)continue;const ww=(dx?px-x0:1-px+x0)*(dy?py-y0:1-py+y0)*(dz?pz-z0:1-pz+z0)+1e-4;s2+=v4[j]*ww;c2+=ww}
  w[q]=(c2>0?s2/c2:v4[cid[q]])*fac[q]}
 TT.push(performance.now());window.__scT=TT.map((t,i)=>i?Math.round(t-TT[i-1]):NC);return w}

/* 12-09 髮飾（髮繩、髮圈）不跟髮色變：頭髮檔有 _acc（r,g,b,旗標）時改用頂點顏色，旗標 1 的頂點用飾品原色，其餘用髮色 */
function hairTint(h){const g=h.geometry,ac=g.attributes._acc,dep=h.userData.dep,prem=isPrem(),viv=prem||VIVALL,hc=new THREE.Color(hairRootHex()).convertSRGBToLinear();
 const u=h.userData.shadeU;if(u)u.uViv.value=viv?1:0;
 const grad=prem&&S.hairG&&h.userData.gt,lut=grad?gradLUT():null,gt=h.userData.gt;
 if(!ac&&!dep&&!grad&&!viv){h.material.color.copy(hc);return}
 let col=g.attributes.color;if(!col){col=new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);g.setAttribute('color',col)}
 const a=ac?ac.array:null,o=col.array,t=new THREE.Color(),n=col.count;
 for(let i=0;i<n;i++){let r=hc.r,gg=hc.g,b=hc.b;
  if(grad){const j=Math.min(255,Math.max(0,Math.round(gt[i]*255)))*3;r=lut[j];gg=lut[j+1];b=lut[j+2]}
  if(viv){/* 鮮豔層次：內層變暗時同時提高飽和度（線性色彩等比例變暗＝色相不變，再從亮度往外推＝更濃），不會乘成灰濁 */
   const d=dep?dep[i]:1,k=.6+.4*d,sa=1+.3*(1-d);r*=k;gg*=k;b*=k;const L=.2126*r+.7152*gg+.0722*b;r=Math.max(0,L+(r-L)*sa);gg=Math.max(0,L+(gg-L)*sa);b=Math.max(0,L+(b-L)*sa)}
  else{const k=dep?HDK[0]+HDK[1]*dep[i]:1;r=Math.min(1,r*k);gg=Math.min(1,gg*k);b=Math.min(1,b*k)}
  if(a){const f=a[i*4+3];if(f>0){t.setRGB(a[i*4],a[i*4+1],a[i*4+2]).convertSRGBToLinear();r+=(t.r-r)*f;gg+=(t.g-gg)*f;b+=(t.b-b)*f}}
  o[i*3]=r;o[i*3+1]=gg;o[i*3+2]=b}
 col.needsUpdate=true;h.material.color.set(0xffffff);if(!h.material.vertexColors){h.material.vertexColors=true;h.material.needsUpdate=true}}
/* 12-10 漸層：在 OKLab（人眼感受均勻的色彩空間）裡混色，粉→藍中間不會變灰濁；256 格查表，拖滑桿只重算查表＋逐點查值 */
function srgb2lin(c){return c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4)}
function lin2oklab(r,g,b){const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
 return[.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s]}
function oklab2lin(L,A,B){const l=Math.pow(L+.3963377774*A+.2158037573*B,3),m=Math.pow(L-.1055613458*A-.0638541728*B,3),s=Math.pow(L-.0894841775*A-1.291485548*B,3);
 return[Math.max(0,4.0767416621*l-3.3077115913*m+.2309699292*s),Math.max(0,-1.2684380046*l+2.6097574011*m-.3413193965*s),Math.max(0,-.0041960863*l-.7034186147*m+1.707614701*s)]}
let _lutK='',_lut=null;
function gradLUT(){const k=[S.hairColorP,S.hairC2,S.hairGP,S.hairGS].join();if(k===_lutK)return _lut;_lutK=k;_lut=new Float32Array(768);
 const h2=x=>{const c=hexRGB(x).map(v=>srgb2lin(v/255));return lin2oklab(c[0],c[1],c[2])},A=h2(ALLC[S.hairColorP]),B=h2(ALLC[S.hairC2]),w=Math.max(.04,S.hairGS),c0=S.hairGP-w/2;
 for(let i=0;i<256;i++){let x=(i/255-c0)/w;x=Math.min(1,Math.max(0,x));x=x*x*(3-2*x);const c=oklab2lin(A[0]+(B[0]-A[0])*x,A[1]+(B[1]-A[1])*x,A[2]+(B[2]-A[2])*x);_lut[i*3]=c[0];_lut[i*3+1]=c[1];_lut[i*3+2]=c[2]}
 return _lut}
/* 漸層座標：底模綁定座標的高度，頭頂＝0、這款頭髮最低點＝1（每款各自算，短髮也有完整漸層） */
function gradCoord(C,geo){if(geo.userData.gt)return geo.userData.gt;const Pa=geo.attributes.position,n=Pa.count,mw=C.bindMW,v=new THREE.Vector3(),y=new Float32Array(n);let lo=9;
 for(let i=0;i<n;i++){v.fromBufferAttribute(Pa,i).applyMatrix4(mw);y[i]=v.y;if(v.y<lo)lo=v.y}
 const top=C.H.top-.01,den=Math.max(.05,top-lo);for(let i=0;i<n;i++)y[i]=Math.min(1,Math.max(0,(top-y[i])/den));return geo.userData.gt=y}
/* 12-09 髮色層次（使用者：單色像油漆）：越靠近頭皮的頭髮越暗、外層越亮，只改顏色深淺，不加髮絲紋、不加光澤 */
const HDK=[.72,.36];/* 12-10：有了縫隙陰影貼圖，內層壓暗改輕（原 .58/.52 會讓貼頭皮的髮片變黑） */
/* 12-09 頭髮陷進額頭／臉的部分推回皮膚外 2 mm：細瀏海一半埋進額頭時，只會露出一截一截像碎片（使用者回報「雜渣」） */
function hairPush(C,geo){if(geo.userData.pushed)return;geo.userData.pushed=1;if(!/dopush/.test(location.search))return;/* 12-09 晚：頭髮改成離線貼頭（tools/hair_refit.py），不再需要執行時外推 */
 const Pa=geo.attributes.position,n=Pa.count,mw=C.bindMW,inv=mw.clone().invert(),v=new THREE.Vector3(),Sc=C.scalp,H=C.H,CS=.02,g=new Map(),key=(x,y,z)=>x*73856093^y*19349663^z*83492791;
 for(let q=0;q<Sc.T.length;q++){const nl=Math.hypot(Sc.N[q*3],Sc.N[q*3+1],Sc.N[q*3+2])||1;if(Sc.N[q*3+2]/nl<.45||Sc.P[q*3+1]<H.noseY)continue;const k=key(Math.floor(Sc.P[q*3]/CS),Math.floor(Sc.P[q*3+1]/CS),Math.floor(Sc.P[q*3+2]/CS));let b=g.get(k);if(!b)g.set(k,b=[]);b.push(q)}
 let moved=0;const D=new Float32Array(n*3);
 for(let i=0;i<n;i++){v.set(Pa.getX(i),Pa.getY(i),Pa.getZ(i)).applyMatrix4(mw);const cx=Math.floor(v.x/CS),cy=Math.floor(v.y/CS),cz=Math.floor(v.z/CS);let best=9,bq=-1;
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++){const b=g.get(key(cx+dx,cy+dy,cz+dz));if(!b)continue;for(const q of b){const d=(Sc.P[q*3]-v.x)**2+(Sc.P[q*3+1]-v.y)**2+(Sc.P[q*3+2]-v.z)**2;if(d<best){best=d;bq=q}}}
  if(bq<0||best>.0004)continue;const q=bq,nl=Math.hypot(Sc.N[q*3],Sc.N[q*3+1],Sc.N[q*3+2])||1,nx=Sc.N[q*3]/nl,ny=Sc.N[q*3+1]/nl,nz=Sc.N[q*3+2]/nl;
  const sd=(v.x-Sc.P[q*3])*nx+(v.y-Sc.P[q*3+1])*ny+(v.z-Sc.P[q*3+2])*nz;if(sd>=.002||sd<-.012)continue;const m=.002-sd;D[i*3]=nx*m;D[i*3+1]=ny*m;D[i*3+2]=nz*m;moved++}
 /* 推動量往相鄰頂點擴散（每圈 ×0.75），避免只推一半的三角形被拉成細針；同位置的重複頂點（貼圖接縫）一起動，不會裂開 */
 const km=new Map(),vid=new Int32Array(n);let nk=0;for(let i=0;i<n;i++){const k=Math.round(Pa.getX(i)*1e5)+','+Math.round(Pa.getY(i)*1e5)+','+Math.round(Pa.getZ(i)*1e5);let id=km.get(k);if(id===undefined){id=nk++;km.set(k,id)}vid[i]=id}
 const K=new Float32Array(nk*3);for(let i=0;i<n;i++){const id=vid[i];if(D[i*3]*D[i*3]+D[i*3+1]*D[i*3+1]+D[i*3+2]*D[i*3+2]>K[id*3]**2+K[id*3+1]**2+K[id*3+2]**2){K[id*3]=D[i*3];K[id*3+1]=D[i*3+1];K[id*3+2]=D[i*3+2]}}
 const Ia=geo.index.array,nb=Array.from({length:nk},()=>[]);for(let t=0;t<Ia.length;t+=3)for(let e=0;e<3;e++){const a=vid[Ia[t+e]],b=vid[Ia[t+(e+1)%3]];nb[a].push(b);nb[b].push(a)}
 for(let it=0;it<4;it++){const K2=K.slice();for(let i=0;i<nk;i++){let bx=K[i*3],by=K[i*3+1],bz=K[i*3+2],bl=bx*bx+by*by+bz*bz;for(const j of nb[i]){const jx=K[j*3]*.75,jy=K[j*3+1]*.75,jz=K[j*3+2]*.75,jl=jx*jx+jy*jy+jz*jz;if(jl>bl){bl=jl;bx=jx;by=jy;bz=jz}}K2[i*3]=bx;K2[i*3+1]=by;K2[i*3+2]=bz}K.set(K2)}
 for(let i=0;i<n;i++){const id=vid[i];if(!K[id*3]&&!K[id*3+1]&&!K[id*3+2])continue;v.set(Pa.getX(i),Pa.getY(i),Pa.getZ(i)).applyMatrix4(mw);v.x+=K[id*3];v.y+=K[id*3+1];v.z+=K[id*3+2];v.applyMatrix4(inv);Pa.setXYZ(i,v.x,v.y,v.z)}
 Pa.needsUpdate=true;window.__pushed=moved}
/* 39：頭皮上的髮根筆觸：從頭頂往外的細線（長短不一），讓髮際線是一根根收進皮膚，不是一塊色 */
function scalpStroke(C){const Sc=C.scalp,n=Sc.T.length,o=new Uint8Array(n),H=C.H,hh=(a,b)=>{const v=Math.sin(a*127.1+b*311.7)*43758.5453;return v-Math.floor(v)},vn=(x,y)=>{const i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j,u=a*a*(3-2*a),v=b*b*(3-2*b),q=hh(i,j),w=hh(i+1,j),e=hh(i,j+1),f=hh(i+1,j+1);return q+(w-q)*u+(e-q)*v+(q-w-e+f)*u*v},cx=H.cx,cy=H.top-.06,cz=H.noseZ-H.r*1.05;
 for(let q=0;q<n;q++){const x=Sc.P[q*3]-cx,y=Sc.P[q*3+1]-cy,z=Sc.P[q*3+2]-cz,a=Math.atan2(x,z),d=Math.hypot(x,z)+Math.max(0,-y),s=vn(a*120,d*17)*.55+vn(a*260+9,d*34)*.45;o[q]=255*Math.min(1,Math.max(0,(s-.5)*1.7+.5))}return o}
function hairDepth(C,geo){if(geo.userData.dep)return geo.userData.dep;const Pa=geo.attributes.position,n=Pa.count,mw=C.bindMW,v=new THREE.Vector3(),CS=.02,key=(x,y,z)=>x*73856093^y*19349663^z*83492791;
 if(!C.scalpG){/* 12-09 晚：頭皮先縮成 5 mm 一點（約 4 萬點）再分格，算距離快幾十倍 */const Sc=C.scalp,cell=new Map(),CC=.005;for(let q=0;q<Sc.T.length;q++){const x=Sc.P[q*3],y=Sc.P[q*3+1],z=Sc.P[q*3+2],k=key(Math.floor(x/CC),Math.floor(y/CC),Math.floor(z/CC));let c=cell.get(k);if(!c)cell.set(k,c=[0,0,0,0]);c[0]+=x;c[1]+=y;c[2]+=z;c[3]++}
  const tmp=new Map();for(const c of cell.values()){const x=c[0]/c[3],y=c[1]/c[3],z=c[2]/c[3],k=key(Math.floor(x/CS),Math.floor(y/CS),Math.floor(z/CS));let b=tmp.get(k);if(!b)tmp.set(k,b=[]);b.push(x,y,z)}
  C.scalpG=new Map();for(const[k,b]of tmp)C.scalpG.set(k,Float32Array.from(b))}
 const g=C.scalpG,dep=new Float32Array(n);
 for(let i=0;i<n;i++){v.set(Pa.getX(i),Pa.getY(i),Pa.getZ(i)).applyMatrix4(mw);const cx=Math.floor(v.x/CS),cy=Math.floor(v.y/CS),cz=Math.floor(v.z/CS);let best=.08*.08;
  for(let dx=-2;dx<=2;dx++)for(let dy=-2;dy<=2;dy++)for(let dz=-2;dz<=2;dz++){const b=g.get(key(cx+dx,cy+dy,cz+dz));if(!b)continue;for(let j=0;j<b.length;j+=3){const ex=b[j]-v.x,ey=b[j+1]-v.y,ez=b[j+2]-v.z,d=ex*ex+ey*ey+ez*ez;if(d<best)best=d}}
  dep[i]=SS(.004,.045,Math.sqrt(best))}
 return geo.userData.dep=dep}
/* ===================== 12-10 頭髮顯示效果（動漫頭髮） =====================
   1. 細節圖 h/h{id}_d.jpg：Meshy 高模顏色的深淺（髮絲明暗、髮根髮梢），乘在玩家選的髮色上 → 換色也保留髮絲層次
   2. 髮絲方向光帶（Kajiya-Kay，兩層：白色窄光＋髮色寬光）＝動漫頭髮頭頂的光環；方向＝從頭頂往外放射（沿髮束）
   3. 邊緣光（輪廓亮一點）；材質改霧面，不再有塑膠白亮條紋
   ?oldhair 可切回舊顯示對照 */
const WHITE1=new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1,THREE.RGBAFormat);WHITE1.needsUpdate=true;
const SHADE=!/oldhair/.test(location.search),HQ=new URLSearchParams(location.search),HKK=+(HQ.get('hk')??0),HDC=+(HQ.get('dk')??2.2),HRF=+(HQ.get('hr')??.75),HAO=+(HQ.get('ao')??1.8),SPA=(HQ.get('sp2')||'.12,.7,.85,.72').split(',').map(Number),HNS=+(HQ.get('ns')??1.6),HSP=+(HQ.get('sp')??.2),HFL=+(HQ.get('fl')??1.5),HFA=+(HQ.get('fa')??.5),HFX=+(HQ.get('fx')??-.45),HFY=+(HQ.get('fy')??.75),detCache={},texLoader=new THREE.TextureLoader();
function hairDet(id){if(!detCache[id])detCache[id]=new Promise(ok=>texLoader.load(F1.isF1(id)?'cc/f1/h201_d.jpg':(CCX.det[id]||'data:,'),t=>{t.flipY=false;t.encoding=THREE.LinearEncoding;t.anisotropy=8;ok(t)},undefined,()=>ok(null)));return detCache[id]}
function hairStrand(C,geo){if(geo.attributes.hairT)return;const Pa=geo.attributes.position,Na=geo.attributes.normal,n=Pa.count,H=C.H,mw=C.bindMW,v=new THREE.Vector3(),nv=new THREE.Vector3(),t=new THREE.Vector3();
 const cr=new THREE.Vector3(H.cx,H.top-.04,H.noseZ-H.r*1.05),out=new Float32Array(n*3),inv=new THREE.Matrix4().copy(mw).invert();
 for(let i=0;i<n;i++){v.fromBufferAttribute(Pa,i).applyMatrix4(mw);nv.fromBufferAttribute(Na,i).normalize();t.copy(v).sub(cr);if(t.lengthSq()<1e-6)t.set(0,-1,0);t.normalize();
  t.addScaledVector(nv,-t.dot(nv));if(t.lengthSq()<1e-6)t.set(0,-1,0);t.normalize().transformDirection(inv);out[i*3]=t.x;out[i*3+1]=t.y;out[i*3+2]=t.z}
 geo.setAttribute('hairT',new THREE.BufferAttribute(out,3))}
function hairShade(sh,h){if(!SHADE)return;const det=h.userData.det,hd=h.userData.hd;if(hd)sh.extensions={derivatives:true};
 const u={uViv:{value:(isPrem()||VIVALL)?1:0}/* 12-11 代理C：編譯時就照目前狀態開鮮豔模式（原本固定 0，要換過一次顏色才會開） */,tDet:{value:det||WHITE1},uDet:{value:det||hd?1:0},uKey:{value:new THREE.Vector3(0,1,0)},uKeyC:{value:new THREE.Color(0xfff1dc)}};if(hd)Object.assign(u,{tHN:{value:hd.tex},tHS:{value:hd.st||WHITE1}});Object.assign(sh.uniforms,u);h.userData.shadeU=u;nearShade(sh);
 const hasFAO=!!(h.geometry&&h.geometry.attributes._aux);/* 12-12 細遮蔽（髮絲間的縫）放在頂點 _aux.w：接縫兩側共用頂點→不會有接縫亮暗線 */
 sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute vec3 hairT;varying vec3 vHT;varying float vFAO;'+(hd?'attribute vec2 hU;attribute vec3 hD;varying vec3 vHU;':'')+(hasFAO?'attribute vec4 _aux;':'')).replace('#include <project_vertex>','#include <project_vertex>\n'+(hd?'vHU=vec3(hU,hD.z);':'')+'vHT=normalize((modelViewMatrix*vec4(hairT,0.)).xyz);vFAO='+(hasFAO?'_aux.w':'0.')+';');
 /* 39：有高模細節的款式 → 法線和縫隙陰影用烘出來的，再加順髮流的細髮絲 */
 if(hd)sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D tHN,tHS;varying vec3 vHU;')
  .replace('#include <normal_fragment_maps>',`{vec3 hn=texture2D(tHN,vHU.xy).xyz;vec2 xy=(hn.xy*2.-1.)*${HDN[0].toFixed(2)};float z2=max(1.-dot(xy,xy),.04);
   vec3 q0=dFdx(vViewPosition.xyz)*-1.,q1=dFdy(vViewPosition.xyz)*-1.;vec2 s0=dFdx(vHU.xy),s1=dFdy(vHU.xy);float dt=s0.x*s1.y-s0.y*s1.x;
   if(abs(dt)>1e-16){vec3 Tu=(q0*s1.y-q1*s0.y)*sign(dt),Tv=(q1*s0.x-q0*s1.x)*sign(dt),n0=normalize(vNormal);Tu=normalize(Tu-n0*dot(Tu,n0));vec3 Bv=cross(n0,Tu);Bv*=sign(dot(Bv,Tv));${hd.st?`/* 細髮絲的凹凸：直接在貼圖上量高低差（用畫面差分會有 2x2 方塊）；看遠就淡出，不會閃 */
    float px=length(vec2(length(s0),length(s1)))*2048.,fd=1.-smoothstep(.9,2.8,px);if(fd>.01){const float e=.7/2048.;vec2 g=vec2(dot(texture2D(tHS,vHU.xy+vec2(e,0.)).rg-texture2D(tHS,vHU.xy-vec2(e,0.)).rg,vec2(.55,.8)),dot(texture2D(tHS,vHU.xy+vec2(0.,e)).rg-texture2D(tHS,vHU.xy-vec2(0.,e)).rg,vec2(.55,.8)));xy-=g*fd*${(HDN[1]*(hd.geo?.6:1)).toFixed(2)};z2=max(1.-dot(xy,xy),.04);}`:''}
    normal=normalize(Tu*xy.x+Bv*xy.y+n0*sqrt(z2))*(gl_FrontFacing?1.:-1.);}
    /* 邊緣不讓法線翻到背面，才不會冒出一圈反光 */vec3 Ve=normalize(vViewPosition);normal=normalize(normal+Ve*max(.22-dot(normal,Ve),0.));}`);
 sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D tDet;uniform float uDet,uViv;uniform vec3 uKey,uKeyC;varying vec3 vHT;varying float vFAO;')
  .replace('#include <color_fragment>','#include <color_fragment>\n'+(hd?`vec3 hN=texture2D(tHN,vHU.xy).xyz;if(vHU.x>.99)hN.b=.84;/* 細髮束沒有自己的烘圖 */vec4 dTx=vec4(.8*mix(1.,.86,1.-smoothstep(.25,.75,hN.b)),mix(.42,1.,smoothstep(.12,.92,hN.b)),0.,1.);${hd.st?`{vec4 st=texture2D(tHS,vHU.xy);dTx.r*=1.+${(HDN[2]*(hd.geo?.45:1)).toFixed(3)}*(st.r-.5)+${HDN[3].toFixed(3)}*(st.g-.5)+${HDN[4].toFixed(3)}*(st.b-.5);}`:''}float tipH=1.-smoothstep(.10,.62,vHU.z);diffuseColor.rgb*=${hd.geo?'mix(.84,1.42,pow(tipH,1.3))*mix(.62,1.10,smoothstep(.30,.95,hN.b))':'mix(1.,mix(.86,1.16,tipH)*mix(.80,1.,smoothstep(.1,.7,hN.b)),1.)'};`:'vec4 dTx=texture2D(tDet,vUv);')+'float dtl=mix(.8,dTx.r,uDet);float kd=pow(dtl*1.25,'+(HDC*HGR[0]).toFixed(2)+')*pow(mix(1.,dTx.g,uDet),'+HAO.toFixed(2)+');kd*=pow(max(1.-vFAO*uDet,0.),'+(hd?0:HAO).toFixed(2)+');vec3 hBase=diffuseColor.rgb;/* 鮮豔模式：髮絲溝槽往同色系的深色走（不是乘成灰黑），髮絲凸起只微微提亮 */vec3 hDeep=hBase*.4;float hL=dot(hDeep,vec3(.2126,.7152,.0722));hDeep=max(vec3(0.),hL+(hDeep-hL)*1.3);'+(hd?'/* 金髮的暗部往蜂蜜色走，不要變橄欖綠 */{float yl=clamp((min(hBase.r,hBase.g)-hBase.b)/max(hBase.r,1e-3),0.,1.)*smoothstep(.55,.8,hBase.g/max(hBase.r,1e-3));hDeep*=mix(vec3(1.),vec3(1.42,.90,.62),yl);hBase*=mix(vec3(1.),vec3(1.10,.97,.90),yl);}':'')+'vec3 hViv=mix(hBase,hDeep,clamp(1.-kd,0.,1.))*(1.+.18*clamp(kd-1.,0.,1.));diffuseColor.rgb=mix(hBase*kd,hViv,uViv);'+(hd&&hd.st?'/* 深髮色乘法看不出髮絲：讓一部分髮絲本身淺一點，散著分布，不是亮帶 */{vec4 sk=texture2D(tHS,vHU.xy);float dkH=1.-smoothstep(.02,.09,dot(hBase,vec3(.2126,.7152,.0722)));diffuseColor.rgb+=dkH*'+(hd.geo?'mix(vec3(.030,.029,.034),hBase*.36,smoothstep(.12,.45,(max(hBase.r,max(hBase.g,hBase.b))-min(hBase.r,min(hBase.g,hBase.b)))/max(max(hBase.r,max(hBase.g,hBase.b)),1e-4)))/* 有顏色的深髮（棕）用自己的顏色提亮，不洗灰 */':'vec3(.030,.029,.034)')+'*'+(hd.geo?'(.50*clamp((sk.g-.40)*2.2+(sk.b-.5)*1.6,0.,1.)+.48*smoothstep(.62,.98,hN.b)*(.45+.55*sk.b))*smoothstep(.55,1.,hN.b)':'clamp((sk.r-.46)*2.4+(sk.g-.5)*1.4,0.,1.)*smoothstep(.45,.95,dtl)')+';}':''))
  .replace('#include <aomap_fragment>',`{vec3 Vv=normalize(vViewPosition),Lk=normalize(uKey),Hh=normalize(Lk+Vv);vec3 gN=normalize(vNormal)*(gl_FrontFacing?1.:-1.);vec3 Tt=normalize(vHT-gN*dot(vHT,gN));/* 光帶用平滑的幾何法線算（法線貼圖只管細紋），光帶才會連成一條不碎 */
   float sh1=-.08+(dtl-.8)*.9,sh2=.12+(dtl-.8)*.6;vec3 T1=normalize(Tt+gN*sh1),T2=normalize(Tt+gN*sh2);
   float d1=dot(T1,Hh),d2=dot(T2,Hh),k1=pow(sqrt(max(0.,1.-d1*d1)),90.),k2=pow(sqrt(max(0.,1.-d2*d2)),10.);
   float nl=smoothstep(-.15,.45,dot(gN,Lk));
   vec3 hiC=mix(diffuseColor.rgb*2.2,vec3(1.),.25);reflectedLight.directSpecular+=${HKK.toFixed(2)}*uKeyC*nl*(k1*.16*hiC+k2*.10*diffuseColor.rgb*2.)*smoothstep(.6,1.,dtl);/* 光帶用「亮一階的髮色」，不是白色反光（白色會像抹髮油） */
   float rimF=pow(1.-max(dot(gN,Vv),0.),3.);reflectedLight.indirectDiffuse+=${HKK.toFixed(2)}*rimF*.22*diffuseColor.rgb;
   {/* 12-10 頭髮專用補光：跟著相機的方向光，用含細紋的法線算 → 髮絲溝槽有明暗；環境光略降讓對比出來 */
    reflectedLight.directSpecular*=${(hd?HSP*.5:HSP).toFixed(2)};${hd?'reflectedLight.indirectSpecular*=.15;':''}/* 頭髮不要塑膠反光：細紋法線上的鏡面反光會變成一塊塊灰藍亮斑 */
    vec3 Lf=normalize(vec3(${HFX.toFixed(2)},${HFY.toFixed(2)},.55));float nf=max(dot(normal,Lf),0.);
    reflectedLight.indirectDiffuse*=${HFA.toFixed(2)};reflectedLight.directDiffuse+=${HFL.toFixed(2)}*nf*BRDF_Diffuse_Lambert(diffuseColor.rgb);
    if(uViv>.5){/* 鮮豔模式：環境光改成不帶色的白光（原本半球光地面是咖啡色，乘上髮色會變濁），上亮下暗留出立體感；相機補光減弱；邊緣用同色系亮一階的柔光（透光感），不是白色反光 */
     vec3 gNa=normalize(vNormal)*(gl_FrontFacing?1.:-1.);float up=dot(gNa,normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz))*.5+.5;
     reflectedLight.indirectDiffuse=mix(${VA[0].toFixed(2)},${VA[1].toFixed(2)},up)*BRDF_Diffuse_Lambert(diffuseColor.rgb)*3.14159;
     reflectedLight.directDiffuse-=${(HFL*(1-VF)).toFixed(2)}*nf*BRDF_Diffuse_Lambert(diffuseColor.rgb);
     {float kl=smoothstep(.2,.9,dot(gNa,normalize(uKey)));reflectedLight.directDiffuse+=${VL.toFixed(2)}*kl*mix(diffuseColor.rgb,vec3(1.),${HWT[0].toFixed(2)}*smoothstep(0.,.12,dot(diffuseColor.rgb,vec3(.2126,.7152,.0722))))*uKeyC;}/* 12-12 製作人核准：深色頭髮受光面少混白，黑髮不再發灰 */
     /* 38b：背光面的柔和底光。跟髮色走，另加一點點中性光，黑髮也看得到髮束；不是亮帶也不是邊緣光 */
     {float dk=1.-smoothstep(-.1,.6,dot(gNa,normalize(uKey))),dy=1.;
     #if NUM_DIR_LIGHTS>0
     dy=mix(.12,1.,smoothstep(.45,.85,max(directionalLights[0].color.r,directionalLights[0].color.b)));/* 夜裡跟著變暗，不然黑髮會發灰 */
     #endif
     reflectedLight.indirectDiffuse+=dy*dk*(${HBL[0].toFixed(3)}*diffuseColor.rgb*smoothstep(.35,.95,dtl)+${HBL[1].toFixed(3)}*vec3(.32,.31,.34)*(.45+.55*dk)/max(dk,.05)*(1.-smoothstep(.015,${hd?'.075':'.12'},dot(hBase,vec3(.2126,.7152,.0722))))*(.3+.7*nf)*(.3+.7*smoothstep(.35,.95,dtl))${hd&&hd.st?'*clamp(1.+'+(hd.geo?'1.1':'2.6')+'*(texture2D(tHS,vHU.xy).r-.5)+1.6*(texture2D(tHS,vHU.xy).g-.5),.25,2.4)':''});}
     float rimV=pow(1.-max(dot(gNa,Vv),0.),2.5);vec3 lift=mix(diffuseColor.rgb,vec3(1.),${VRW.toFixed(2)});
     reflectedLight.indirectDiffuse+=rimV*.35*lift*smoothstep(.55,.9,dtl+.1);}
    #if NUM_DIR_LIGHTS>1
    if(uViv<.5){/* 藍色背光：改用平滑幾何法線算，不讓它在細紋上閃出一條條灰藍光 */vec3 rd=directionalLights[1].direction,rc=directionalLights[1].color,gNv=normalize(vNormal)*(gl_FrontFacing?1.:-1.);
     reflectedLight.directDiffuse+=(.6*max(dot(gNv,rd),0.)-max(dot(normal,rd),0.))*rc*BRDF_Diffuse_Lambert(diffuseColor.rgb);}
    #endif
   }}
  #include <aomap_fragment>`).replace('#include <tonemapping_fragment>','if(uViv>.5){/* 淺色髮在白天過曝：底色越亮壓越多，深色髮不動 */vec3 cO=gl_FragColor.rgb*mix(1.,'+HSH[2].toFixed(3)+',smoothstep(.08,.38,dot(hBase,vec3(.2126,.7152,.0722))));gl_FragColor.rgb=cO;float mO=max(cO.r,max(cO.g,cO.b));if(mO>'+HSH[0].toFixed(3)+'){float nO='+HSH[0].toFixed(3)+'+'+HSH[1].toFixed(3)+'*(1.-exp(-(mO-'+HSH[0].toFixed(3)+')/'+HSH[1].toFixed(3)+'));gl_FragColor.rgb=cO*(nO/mO);}}\n#include <tonemapping_fragment>')}
async function setHair(C){const id=(HAIRS[S.sex][S.hair]||HAIRS[S.sex][0])[0];
 if(C.hairId===id){if(C.hairObj)hairTint(C.hairObj);return}/* 同一款（含載入中）只換顏色 */
 const seq=C.hairSeq=(C.hairSeq||0)+1;C.hairId=id;/* 12-09：載入新髮型期間保留舊髮型（不閃光頭、不露舊頭皮上色），新的好了才一次換掉 */
 const drop=()=>{if(C.hairObj){C.head.remove(C.hairObj);C.hairObj=null}C.scalpW=null};if(!id){drop();C.earTuck=null;earAux(C);deform(C);paint();return}
 if(!hairCache[id]){toast('載入髮型…');hairCache[id]=F1.isF1(id)?/* 代理B F1：二進位 glb（105 萬面）＋低模給頭皮上色用 */Promise.all([F1.load(loader,'cc/f1/h201_l2.json'),F1.load(loader,'cc/f1/h201_l2.json'),Promise.resolve({ok:false}).then(r=>r.ok?r.json():null).then(j=>j?Uint8Array.from(atob(j.b64),c=>c.charCodeAt(0)).buffer:null).catch(()=>null)/* 12-12 公開版只能放 .json：模型改 glTF JSON（內嵌 base64）、頭皮遮罩改 base64 */,fetch('cc/f1/f1_eartuck.json').then(r=>r.ok?r.json():null).catch(()=>null)]).then(([a,b,sc,tk])=>{const m=F1.mesh(a),lo=F1.mesh(b);if(tk){const mp=new Map();for(let i=0;i<tk.idx.length;i++)mp.set(tk.idx[i],[tk.d[i*3],tk.d[i*3+1],tk.d[i*3+2]]);mp.aux={hide:tk.hide||null,tex:tk.tex||null};if(tk.n){const nm=new Map();for(let i=0;i<tk.idx.length;i++)nm.set(tk.idx[i],[tk.n[i*3],tk.n[i*3+1],tk.n[i*3+2],tk.w?tk.w[i]:1]);mp.aux.n=nm}m.userData.f1tuck=mp}/* 12-11 F1v2 蓋耳款：戴上時耳朵收平到頭側（本來就蓋在頭髮下；不收的話耳垂會從臉旁露出、髮束擺動時穿過耳朵） */if(sc){const u=new Uint8Array(sc),f=new Float32Array(u.length);for(let i=0;i<u.length;i++)f[i]=u[i]/255;m.userData.f1scalp=f}/* 頭皮上色離線算好（女底模） */const t0=performance.now();F1.prepGeo(m.geometry);F1.prepGeo(lo.geometry);m.userData.f1low=lo;window.__f1prep=performance.now()-t0;return m}):loadGLB(`cc/h/h${id}.json`).then(g=>{let m;g.scene.traverse(o=>{if(o.isMesh)m=o});return m})}
 const _tl=performance.now();let src;try{src=await hairCache[id]}catch(e){delete hairCache[id];if(C.hairId===id)C.hairId=null;toast('髮型載入失敗，請再點一次');throw e}if(seq!==C.hairSeq)return;/* 載入途中又換了別款 */
 if(F1.isF1(id)){const t0=performance.now();F1.faceFollow(C,src.geometry,S.face,SS);F1.faceFollow(C,src.userData.f1low.geometry,S.face,SS);window.__f1face=performance.now()-t0}
 let hd=null;{const lv=+(HQ.get('hd')??(CCX.hd?CCX.hd():0));C.hairLv=lv;hd=lv&&SHADE&&CCX.hairHD&&!F1.isF1(id)?await CCX.hairHD().then(async m=>{const hi=/nohi/.test(location.search)?null:await m.hairHi(THREE,R3,id,lv);if(hi)return hi;if(!m.HAVE.has(id))return null;let g=src.userData.hdGeo;if(!g){g=src.userData.hdGeo=src.geometry.clone();g.userData={};g.deleteAttribute('hairT');g.deleteAttribute('swayW')}return m.hairHD(THREE,R3,id,g,lv)}).catch(e=>{console.warn('頭髮細節未載入',e);return null}):null;if(seq!==C.hairSeq)return}
 const HG=hd?hd.geo||src.userData.hdGeo:src.geometry;const _ta=performance.now();if(!C.scalp.P)C.scalp=C.sampleScalp();hairPush(C,HG);hairStrand(C,HG);const h=new THREE.Mesh(HG,new THREE.MeshStandardMaterial({roughness:SHADE?HRF:.72,metalness:0,normalMap:src.material.normalMap,normalScale:src.material.normalScale.clone().multiplyScalar(SHADE?HNS:1),side:THREE.DoubleSide}));h.userData.det=SHADE?await hairDet(id):null;h.userData.hd=hd;C.hairHDon=!!hd;h.userData.dep=/nodepth/.test(location.search)?null:hairDepth(C,HG);h.userData.gt=gradCoord(C,HG);hairTint(h);const _tb=performance.now();
 h.castShadow=true;h.frustumCulled=false;h.onBeforeRender=(r,sc,cam)=>{const u=h.userData.shadeU;if(u)u.uKey.value.copy(key.position).normalize().transformDirection(cam.matrixWorldInverse)};h.matrixAutoUpdate=false;h.matrix.multiplyMatrices(C.headBind,C.bindMW);if(F1.isF1(id)){h.updateMatrixWorld(true);F1.init(C,h,src.userData.sway,hairShade)}else swayInit(C,h,HG);const _tc=performance.now();/* 底模綁定姿勢的座標 → 頭骨座標 */
 const _t0=performance.now();C.hairHi=!!(hd&&hd.geo);const wk=id+(C.hairHi?'h':''),sw=(C.scalpWC||(C.scalpWC={}))[wk]||(C.scalpWC[wk]=F1.isF1(id)&&src.userData.f1scalp&&src.userData.f1scalp.length===C.scalp.T.length?src.userData.f1scalp:scalpWeights(C,F1.isF1(id)?src.userData.f1low.geometry:src.geometry));window.__scalpMs=performance.now()-_t0;drop();C.scalpW=/noscalp/.test(location.search)?null:sw;C.scalpS=hd?(C.scalpSC||(C.scalpSC={}))[id]||(C.scalpSC[id]=scalpStroke(C)):null;h.userData.hair=id;C.head.add(h);C.hairObj=h;C.earTuck=F1.isF1(id)?src.userData.f1tuck||null:null;earAux(C);deform(C);const _td=performance.now();paint();window.__hairT={load:_ta-_tl,depth:_tb-_ta,sway:_tc-_tb,scalp:window.__scalpMs,paint:performance.now()-_td};window.__hairReady=id;clearTimeout(C.scalpTimer);C.scalpTimer=setTimeout(()=>{C.scalp.P=C.scalp.N=null;C.scalpWC=C.scalpSC=null},30000)}

/* ===================== 頭髮擺動（12-09） =====================
   頭髮是一整塊硬模型掛在頭骨上。耳朵以下的頭髮給「擺動權重」（越下面越大），每幀：
   1. 重力：頭歪、低頭時，下半段頭髮往世界的下方轉回去（不會跟著頭一起翹起來）。
   2. 慣性：頭移動時，髮尾慢半拍、帶一點回彈（彈簧）。
   3. 防穿模：髮尾碰到脖子、肩線、上背的膠囊就推到表面外。
   全部在頂點著色器做，不加骨頭、不改模型檔；短髮（耳朵以下沒有頭髮）自動不受影響。 */
const SWAY={on:false,grav:.75,k:45,c:7,drag:.5,runV:3.5,maxOff:.05,len:.13};
/* drag＝空氣阻力：角色往前跑時髮尾往後飄。遊戲裡角色真的在移動就自然產生；捏臉畫面是原地跑，用 runV 假裝在跑。 */
function swayInit(C,h,geo){const Pa=geo.attributes.position,n=Pa.count,v=new THREE.Vector3(),mw=C.bindMW;
 const yRoot=C.H.noseY+.01;let wsum=0;
 if(!geo.attributes.swayW){const w=new Float32Array(n);for(let i=0;i<n;i++){v.fromBufferAttribute(Pa,i).applyMatrix4(mw);const t=CL((yRoot-v.y)/SWAY.len,0,1);w[i]=t*t*(3-2*t);wsum+=w[i]}
  geo.setAttribute('swayW',new THREE.BufferAttribute(w,1));geo.userData.swayAmt=wsum/n}
 const u={uB:{value:mw.clone()},uBi:{value:mw.clone().invert()},uPiv:{value:new THREE.Vector3(C.H.cx,yRoot+.02,-.02)},uRot:{value:new THREE.Matrix3()},uOff:{value:new THREE.Vector3()},
  uCa:{value:[0,1,2].map(()=>new THREE.Vector4(0,-9,0,0))},uCb:{value:[0,1,2].map(()=>new THREE.Vector3(0,-9,0))}};
 /* 綁定姿勢下頭髮本來就碰到膠囊的地方（貼著脖子的髮尾）不能被推開 → 半徑用「綁定姿勢下頭髮最近點」再縮一點 */
 {const P=[];for(let i=0;i<n;i+=3){v.fromBufferAttribute(Pa,i).applyMatrix4(mw);P.push(v.clone())}
  C.capsH=C.caps.map(([a,b,r])=>{const ab=b.clone().sub(a),L2=ab.lengthSq();let m=9;for(const p of P){const t=CL(p.clone().sub(a).dot(ab)/L2,0,1);m=Math.min(m,p.distanceTo(a.clone().addScaledVector(ab,t)))}return Math.max(.005,Math.min(r,m-.004))})}
 h.material.onBeforeCompile=sh=>{Object.assign(sh.uniforms,u);
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute float swayW;uniform mat4 uB,uBi;uniform vec3 uPiv,uOff;uniform mat3 uRot;uniform vec4 uCa[3];uniform vec3 uCb[3];')
  .replace('#include <begin_vertex>',`#include <begin_vertex>
   if(swayW>0.){vec3 q=(uB*vec4(transformed,1.)).xyz;vec3 d=q-uPiv;q+=swayW*((uRot*d)-d)+swayW*uOff;
    for(int k=0;k<3;k++){vec3 a=uCa[k].xyz,b=uCb[k];float r=uCa[k].w;if(r<=0.)continue;vec3 ab=b-a;float t=clamp(dot(q-a,ab)/dot(ab,ab),0.,1.);vec3 c=a+ab*t,e=q-c;float L=length(e);if(L<r&&L>1e-5)q=mix(q,c+e/L*r,clamp(swayW*4.,0.,1.));}
    transformed=(uBi*vec4(q,1.)).xyz;}`);hairShade(sh,h)};
 {/* 著色程式依有沒有高模細節分開快取，不然先載到哪款就全部用哪款的 */const hd=h.userData.hd,k='hair'+(hd?hd.st?2:1:0)+(hd&&hd.geo?'g':'')+(geo.attributes._aux?'a':'');h.material.customProgramCacheKey=()=>k}
 h.material.needsUpdate=true;h.userData.sway={u,x:null,v:new THREE.Vector3(),gs:new THREE.Vector3(0,-1,0)}}
const _m3b=new THREE.Matrix3(),_T=new THREE.Matrix4(),_Ti=new THREE.Matrix4(),_m3=new THREE.Matrix3(),_q=new THREE.Quaternion(),_v=new THREE.Vector3(),_w=new THREE.Vector3(),_I=new THREE.Quaternion(),_D=new THREE.Vector3(0,-1,0);
function swayUpdate(C,dt){const h=C.hairObj;if(h&&h.userData.f1){F1.update(C,h,dt);return}if(!h||!h.userData.sway)return;const S_=h.userData.sway,u=S_.u;
 C.root.updateMatrixWorld(true);_T.multiplyMatrices(C.head.matrixWorld,C.headBind);_Ti.copy(_T).invert();_m3.setFromMatrix4(_Ti);
 if(!SWAY.on){u.uRot.value.identity();u.uOff.value.set(0,0,0);for(let k=0;k<3;k++)u.uCa.value[k].w=0;return}
 /* 1. 重力（帶一點延遲＝擺盪） */const g=_v.copy(_D).applyMatrix3(_m3).normalize();S_.gs.lerp(g,Math.min(1,dt*7)).normalize();
 _q.setFromUnitVectors(_D,S_.gs);_q.slerp(_I,1-SWAY.grav);u.uRot.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(_q));
 /* 2. 慣性彈簧（世界座標） */const tgt=_w.copy(u.uPiv.value).applyMatrix4(_T);if(!S_.x){S_.x=tgt.clone();S_.v.set(0,0,0)}
 const st=Math.min(dt,1/30);if(!S_.pt)S_.pt=tgt.clone();const vt=tgt.clone().sub(S_.pt).divideScalar(Math.max(st,1e-4));S_.pt.copy(tgt);const wind=new THREE.Vector3();if(C.windV)wind.copy(C.windV);else if(/Run|Walk/.test(curAct)){C.root.getWorldDirection(wind);wind.y=0;wind.normalize().multiplyScalar(SWAY.runV*(/Walk/.test(curAct)?.45:1))}for(let i=0;i<2;i++){const a=S_.x.clone().sub(tgt).multiplyScalar(-SWAY.k).addScaledVector(S_.v.clone().sub(vt),-SWAY.c).addScaledVector(S_.v.clone().add(wind),-SWAY.drag);S_.v.addScaledVector(a,st/2);S_.x.addScaledVector(S_.v,st/2)}
 const off=S_.x.clone().sub(tgt).applyMatrix3(_m3);if(off.length()>SWAY.maxOff)off.setLength(SWAY.maxOff);u.uOff.value.copy(off);
 /* 3. 碰撞膠囊換到頭髮的綁定座標 */
 for(let k=0;k<C.caps.length&&k<3;k++){const cb=C.capBones[k];const A=_v.setFromMatrixPosition(cb[0].matrixWorld);if(cb[2])A.lerp(new THREE.Vector3().setFromMatrixPosition(cb[2].matrixWorld),cb[3]);A.applyMatrix4(_Ti);
  const B=new THREE.Vector3().setFromMatrixPosition(cb[1].matrixWorld);if(cb[4])B.lerp(new THREE.Vector3().setFromMatrixPosition(cb[4].matrixWorld),cb[5]);
  if(cb[6]){const o=cb[7].clone().applyMatrix3(_m3b.setFromMatrix4(cb[6].matrixWorld));A.applyMatrix4(_T).add(o).applyMatrix4(_Ti);B.add(o)}B.applyMatrix4(_Ti);
  u.uCa.value[k].set(A.x,A.y,A.z,C.capsH[k]);u.uCb.value[k].copy(B)}}

/* 除錯：?swaydbg=1 顯示碰撞膠囊（紅色半透明） */
function swayDebug(C){if(!/swaydbg/.test(location.search))return;if(!C.dbg){C.dbg=[0,1,2].map(()=>{const g=new THREE.Group(),m=new THREE.MeshBasicMaterial({color:0xff2020,transparent:true,opacity:.35,depthWrite:false});
  const cy=new THREE.Mesh(new THREE.CylinderGeometry(1,1,1,16,1,true),m),s1=new THREE.Mesh(new THREE.SphereGeometry(1,16,12),m),s2=s1.clone();g.add(cy,s1,s2);g.userData={cy,s1,s2};scene.add(g);return g})}
 for(let k=0;k<C.capBones.length&&k<3;k++){const cb=C.capBones[k],A=new THREE.Vector3().setFromMatrixPosition(cb[0].matrixWorld);if(cb[2])A.lerp(new THREE.Vector3().setFromMatrixPosition(cb[2].matrixWorld),cb[3]);
  const B=new THREE.Vector3().setFromMatrixPosition(cb[1].matrixWorld);if(cb[4])B.lerp(new THREE.Vector3().setFromMatrixPosition(cb[4].matrixWorld),cb[5]);
  if(cb[6]){const o=cb[7].clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(cb[6].matrixWorld));A.add(o);B.add(o)}
  const T=new THREE.Matrix4().multiplyMatrices(C.head.matrixWorld,C.headBind),sc=new THREE.Vector3().setFromMatrixScale(T).x,r=(C.capsH?C.capsH[k]:C.caps[k][2])*sc,g=C.dbg[k].userData;
  g.s1.position.copy(A);g.s2.position.copy(B);g.s1.scale.setScalar(r);g.s2.scale.setScalar(r);const mid=A.clone().add(B).multiplyScalar(.5),len=A.distanceTo(B);
  g.cy.position.copy(mid);g.cy.scale.set(r,len,r);g.cy.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),B.clone().sub(A).normalize())}}
function apply(full){const C=M.cur;if(!C)return;fixFace();setHair(C);
 C.root.scale.setScalar(S.height);C.headK=S.head*C.headN;
 for(const s of['L','R'])C.sh[s].position.copy(C.shP[s]).setX(C.shP[s].x*S.shoulder);
 deform(C);if(C.hairObj&&C.hairObj.userData.f1)F1.faceFollow(C,C.hairObj.geometry,S.face,SS);/* 代理B F1：頭髮跟臉型一起變 */
 if(full!==false)paint();save()}
/* 12-09 變形：臉型（下半臉左右寬窄、下巴長短）→ 鼻子隆起（往前推的小丘）→ 胸臀（沿皮膚表面方向往外推） */
/* 12-12 收耳第二版：耳朵貼平到頭側平滑曲面後，原本朝內的耳朵三角形會翻面 → 隱藏；耳朵區的法線貼圖壓平（遮罩 B 通道），不再看到耳廓紋 */
function earAux(C){const g=C.sk.geometry,D=C.defData,F=C.face,ax=C.earTuck&&C.earTuck.aux||null;if(C._aux===ax)return;C._aux=ax;
 if(!C._idx0)C._idx0=g.index;const a=C._idx0.array;
 if(ax&&ax.hide){const hs=new Uint8Array(a.length/3);for(const f of ax.hide)hs[f]=1;const o=new a.constructor(a.length-ax.hide.length*3),key=new Set();let k=0;
  for(let f=0;f<a.length/3;f++){if(hs[f]){key.add(a[f*3]+','+a[f*3+1]+','+a[f*3+2]);continue}o[k++]=a[f*3];o[k++]=a[f*3+1];o[k++]=a[f*3+2]}
  g.setIndex(new THREE.BufferAttribute(o,1));const m=new Uint8Array(D.F.length/3);for(let t=0;t<D.F.length;t+=3)if(key.has(D.F[t]+','+D.F[t+1]+','+D.F[t+2]))m[t/3]=1;D.fHide=m;window.__earHide=ax.hide.length}
 else{g.setIndex(C._idx0);D.fHide=null;window.__earHide=0}
 if(F){const run=ax&&ax.tex,cv=F.mx.canvas,w=run?F.TW:1,h=run?F.TH:1;if(cv.width!==w||cv.height!==h){F.mtex.dispose();cv.width=w;cv.height=h}
  if(run){const md=F.mx.createImageData(w,h),D=md.data;for(let i=3;i<D.length;i+=4)D[i]=255;for(let j=0;j<run.length;j+=3)for(let i=run[j],end=i+run[j+1];i<end;i++)D[i*4+2]=Math.max(D[i*4+2],run[j+2]);F.mx.putImageData(md,0,0)}
  else F.mx.fillRect(0,0,1,1);F.mtex.needsUpdate=true}}
function defNormals(D,X){/* X＝變形頂點目前位置（世界座標）；回傳每個變形頂點的面積加權法線（焊接後） */
 const acc=new Float32Array(D.nG*3),W=D.W,F=D.F,pos=D.pos,p=[0,0,0,0,0,0,0,0,0];
 for(let t=0;t<F.length;t+=3){if(D.fHide&&D.fHide[t/3])continue;for(let c=0;c<3;c++){const v=F[t+c],n=pos.get(v);if(n!==undefined){p[c*3]=X[n*3];p[c*3+1]=X[n*3+1];p[c*3+2]=X[n*3+2]}else{p[c*3]=W[v*3];p[c*3+1]=W[v*3+1];p[c*3+2]=W[v*3+2]}}
  const ux=p[3]-p[0],uy=p[4]-p[1],uz=p[5]-p[2],vx=p[6]-p[0],vy=p[7]-p[1],vz=p[8]-p[2],nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
  for(let c=0;c<3;c++){const n=pos.get(F[t+c]);if(n===undefined)continue;const g=D.wG[n];acc[g*3]+=nx;acc[g*3+1]+=ny;acc[g*3+2]+=nz}}
 const out=new Float32Array(D.idx.length*3);for(let n=0;n<D.idx.length;n++){const g=D.wG[n];let x=acc[g*3],y=acc[g*3+1],z=acc[g*3+2];const l=Math.hypot(x,y,z)||1;out[n*3]=x/l;out[n*3+1]=y/l;out[n*3+2]=z/l}return out}
/* 12-09 變形：臉型（下半臉左右寬窄、下巴長短）→ 鼻子隆起（往前推的小丘）→ 胸臀（身體裡的橢球長出來，跟皮膚平滑聯集） */
function deform(C){const D=C.defData,H=C.H,P=C.sk.geometry.attributes.position,NA=C.sk.geometry.attributes.normal,v=new THREE.Vector3(),nv=new THREE.Vector3();
 const fem=S.sex==='f',key=[S.face,S.noseH,S.noseW,C.earTuck?1:0].join();if(C._def===key)return;C._def=key;
 let TW=null;if(C.earTuck){if(D.tuckSrc!==C.earTuck){const M=new THREE.Matrix4().copy(D.inv).invert(),m3=new THREE.Matrix3().setFromMatrix4(M),w=new THREE.Vector3(),mp=new Map();for(const[i,d]of C.earTuck){const k=D.pos.get(i);if(k===undefined)continue;w.set(d[0],d[1],d[2]).applyMatrix3(m3);mp.set(k,[w.x,w.y,w.z])}D.tuckW=mp;const nn=new Map(),src=C.earTuck.aux&&C.earTuck.aux.n;if(src)for(const[i,d]of src){const k=D.pos.get(i);if(k===undefined)continue;w.set(d[0],d[1],d[2]).applyMatrix3(m3).normalize();nn.set(k,[w.x,w.y,w.z,d[3]])}D.tuckNW=nn;D.tuckSrc=C.earTuck;window.__tuckN=mp.size}TW=D.tuckW}
 const r=H.r,ye=H.chin+r*.85,nh=NOSEH*S.noseH,sx=NOSEW*S.noseW,sy=NOSEW*1.35,kb=0,kh=0,/* 胸臀滑桿已移除，舊設定碼裡的值一律不套用 */tb=Math.max(0,kb)/.8,th=Math.max(0,kh)/.8;
 const smax=(a,b,k)=>{const h=Math.max(k-Math.abs(a-b),0)/k;return Math.max(a,b)+h*h*k/4},smin=(a,b,k)=>{const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k/4};
 /* 橢球參數（t＝0 在 100%，1 在 180%）：胸＝寬 5.5→6.7、上緣 8.5（緩坡）、下緣 4.8→6.0、往前 3→8.2 公分，越大越往下沉一點；臀＝寬 6.2→7.4、上 8.5、下 6→7.2、往後 4→9 公分 */
 const EL=D.BL.map(B=>B.k==='b'?{B,t:tb,E:[B.x,B.y-.012*tb,B.z],a:.055+.012*tb,bu:.085,bl:.048+.012*tb,c:.03+.052*tb}:{B,t:th,E:[B.x,B.y-.01*th,B.z],a:.062+.012*th,bu:.065,bl:.06+.012*th,c:.04+.05*th});
 const X=new Float32Array(D.idx.length*3),nb=D.BL.length;
 for(let n=0;n<D.idx.length;n++){let x=D.o[n*3],y=D.o[n*3+1],z=D.o[n*3+2],nx=D.n[n*3],ny=D.n[n*3+1],nz=D.n[n*3+2];const hw=D.hw[n];
  if(hw>0){const t=SS(ye,H.chin,y),ax=Math.abs(x-H.cx)/r;let f=1,dy=0;
   if(S.face===1){f=1+.08*Math.sin(Math.PI*Math.min(1,t*.95));dy=.014*t*t*t}/* 圓臉：臉頰飽滿、下巴短一點 */
   else if(S.face===2){f=1+.10*Math.pow(t,1.3)*SS(.1,.55,ax);dy=.006*Math.pow(t,4)}/* 方臉：下顎角變寬 */
   else if(S.face===3){f=1-.12*Math.pow(t,1.6);dy=-.016*t*t*t*(1-SS(0,.5,ax))}/* 尖下巴：下半臉收窄、下巴尖長 */
   x=H.cx+(x-H.cx)*(1+(f-1)*hw);y+=dy*hw;
   if(nh>0){const dx=(x-H.cx)/sx,dyy=(y-H.noseY+NOSEW*.3)/sy;if(nz>.3&&Math.abs(dx)<6&&Math.abs(dyy)<6){const g=Math.exp(-(dx*dx+dyy*dyy)/2),d=nh*g*hw;z+=d}}}
  for(const kind of'bh'){/* 胸、臀：身體表面沿原法線往外移，移到「身體 ∪ 兩顆橢球」平滑聯集的表面上（距離場做法，形狀由橢球決定，接縫都是平滑的） */
   let rg=0;for(let b=0;b<nb;b++)if(D.BL[b].k===kind)rg=Math.max(rg,D.reg[n*nb+b]);if(!rg)continue;const kk=kind==='b'?kb:kh,tt=kind==='b'?tb:th;
   if(kk<0){const w=rg*kk*(kind==='b'?.03:.025);x+=nx*w;y+=ny*w;z+=nz*w;continue}/* 縮小：沿法線往內收一點 */
   if(!tt)continue;const km=kind==='b'?.05:.012,kbody=kind==='b'?.045:.03;/* km：兩顆之間（胸＝衣服撐平，臀＝保留股溝）；kbody：跟身體接的地方多平滑 */
   const sdf=(px,py,pz)=>{let d=9;for(const e of EL){if(e.B.k!==kind)continue;const lx=px-e.E[0],ly=py-e.E[1],lz=(pz-e.E[2])*e.B.dir,ra=e.a,rb=ly>0?e.bu:e.bl,rc=lz>0?e.c:e.c*.8;
     const k0=Math.hypot(lx/ra,ly/rb,lz/rc),k1=Math.hypot(lx/(ra*ra),ly/(rb*rb),lz/(rc*rc)),de=k0*(k0-1)/(k1||1e-9);d=d>8?de:smin(d,de,km)}return d};
   let gx=0,gy=0,gz=0,gw=0,eN=null,eD=9;for(const e of EL){if(e.B.k!==kind)continue;const dd=Math.hypot(x-e.E[0],y-e.E[1],z-e.E[2])||1e-6,ww=1/dd**4;gx+=ww*(x-e.E[0])/dd;gy+=ww*(y-e.E[1])/dd;gz+=ww*(z-e.E[2])/dd;gw+=ww;if(dd<eD){eD=dd;eN=e}}
   const gl=Math.hypot(gx,gy,gz)||1;let mx=.35*nx+.65*gx/gl,my=.35*ny+.65*gy/gl,mz=.35*nz+.65*gz/gl;/* 兩顆中心的方向依距離平滑混合（中間不會裂開） */const ml=Math.hypot(mx,my,mz)||1;mx/=ml;my/=ml;mz/=ml;const cs=Math.max(.25,mx*nx+my*ny+mz*nz);/* 往外移的方向：表面法線和「離橢球中心」方向各取一部分（只用法線，胸下緣會往下滑成一層台階） */
   const kb2=kind==='b'?kbody+(.075-kbody)*SS(eN.E[1]+.01,eN.E[1]-.02,y):kbody,U=s2=>smin(s2*cs,sdf(x+mx*s2,y+my*s2,z+mz*s2),kb2);/* 胸下緣接得更緩 */
   if(U(0)<0){let lo=0,hi=.16;for(let it=0;it<14;it++){const m=(lo+hi)/2;if(U(m)<0)lo=m;else hi=m}const w=hi*rg;x+=mx*w;y+=my*w;z+=mz*w}}
  if(TW){const t=TW.get(n);if(t){x+=t[0];y+=t[1];z+=t[2]}}
  X[n*3]=x;X[n*3+1]=y;X[n*3+2]=z}
 const n1=defNormals(D,X);
 for(let n=0;n<D.idx.length;n++){v.set(X[n*3],X[n*3+1],X[n*3+2]).applyMatrix4(D.inv);P.setXYZ(D.idx[n],v.x,v.y,v.z);
  {const tw=TW&&TW.get(n),k=tw?Math.min(1,Math.hypot(tw[0],tw[1],tw[2])/.002):0;/* 收耳的點：不再加回原本耳朵的法線細節（原法線−原算法線），否則平掉的耳朵還看得到耳廓明暗 */nv.set((D.n[n*3]-D.n0[n*3])*(1-k)+n1[n*3],(D.n[n*3+1]-D.n0[n*3+1])*(1-k)+n1[n*3+1],(D.n[n*3+2]-D.n0[n*3+2])*(1-k)+n1[n*3+2]).normalize();const tn=D.tuckNW&&D.tuckNW.get(n);if(tn){const q=tn[3];nv.multiplyScalar(1-q).add(new THREE.Vector3(tn[0]*q,tn[1]*q,tn[2]*q)).normalize()}/* 收耳盒內：法線用平滑頭殼的，盒邊 2.5 cm 漸變回原法線 */nv.applyMatrix3(D.nmw).normalize()}NA.setXYZ(D.idx[n],nv.x,nv.y,nv.z)}
 P.needsUpdate=NA.needsUpdate=true;C.sk.geometry.computeBoundingSphere()}
let dTimer=0;const applySoon=()=>{apply(false);clearTimeout(dTimer);dTimer=setTimeout(()=>apply(true),120)};
let SEXQ=0;const PREP={};let SEXOK=null;async function setSex(sex){CCX.busy=(CCX.busy||0)+1;const sq=++SEXQ;try{const r=await setSex0(sex,sq);if(sq===SEXQ)SEXOK=null;return r}catch(e){console.log('cc setSex fail',e&&e.message);if(sq!==SEXQ)return M.cur&&M.cur.root;if(!SEXOK){document.getElementById('load').style.display='none';throw e}{S=Object.assign({},DEF,JSON.parse(SEXOK));SEXOK=null;if(cache[S.sex]){try{await setSex0(S.sex,sq)}catch(e2){}}else if(M.cur){scene.add(M.cur.root);apply(true)}}if(sq!==SEXQ)return M.cur&&M.cur.root;document.getElementById('load').style.display='none';try{render();toast('角色模型載入失敗，請再試一次')}catch(e3){}return M.cur&&M.cur.root}finally{CCX.busy--}}
async function setSex0(sex,sq){document.getElementById('load').style.display='grid';
 if(M.cur)scene.remove(M.cur.root);
 if(!cache[sex]){if(!PREP[sex])PREP[sex]=prepare(sex).catch(e=>{delete PREP[sex];throw e});const c=await PREP[sex];cache[sex]=cache[sex]||c}if(sq!==SEXQ)return;const C=cache[sex];M.cur=C;scene.add(C.root);
 // 男女頭寬統一（以女生為準）
 if(!cache.f&&sex==='m')C.headN=C.headN||1;
 C.headN=HEADK*(C.H.r>0?RF/C.H.r:1);
 CLIPS[sex]=CLIPS[sex]||{};
 mixer=new THREE.AnimationMixer(C.root);acts={};for(const n in CLIPS[sex])acts[n]=mixer.clipAction(THREE.AnimationClip.parse(CLIPS[sex][n]));
 apply(true);acts[curAct]&&acts[curAct].play();
 document.getElementById('load').style.display='none'}

// ===================== 介面 =====================
const TABS=[['body','體型'],['face','臉型與鼻子'],['hair','髮型'],['eyes','眼睛'],['brow','眉毛'],['mouth','嘴巴'],['detail','細節'],['skin','膚色']];const FACETABS=['face','hair','eyes','brow','mouth','detail'];let tab='body';
const slider=(k,label,min,max,step,fmt=v=>v.toFixed(2))=>`<div class="row"><label for="s_${k}">${label}<b id="v_${k}">${fmt(S[k])}</b></label><input type="range" id="s_${k}" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${S[k]}"></div>`;
const pct=v=>Math.round(v*100)+'%',sgn=v=>(v>0?'+':'')+Math.round(v*100);
const opts=(k,list,names)=>`<div class="opts">${(list||optList(k)).map(([id,n],i)=>`<button class="opt${S[k]===id?' on':''}" data-k="${k}" data-v="${id}"><canvas data-prev="${k}" data-i="${id}" width="112" height="80"></canvas>${n}</button>`).join('')}</div>`;
const FSHAPE=[[0,'鵝蛋臉'],[1,'圓臉'],[2,'方臉'],[3,'尖下巴']];
const sw=(k,cols)=>`<div class="sw">${cols.map((c,i)=>`<button style="background:${c}" class="${S[k]===i?'on':''}" data-k="${k}" data-v="${i}" aria-label="顏色 ${i+1}"></button>`).join('')}</div>`;
function render(){document.getElementById('tabs').innerHTML=TABS.map(([k,n])=>`<button class="tab${tab===k?' on':''}" data-tab="${k}">${n}</button>`).join('');
 let h='';
 if(tab==='body')h=`<h3>性別</h3><div><button data-sex="m" class="${S.sex==='m'?'on':''}">男</button> <button data-sex="f" class="${S.sex==='f'?'on':''}">女</button></div>`+slider('height','身高',.92,1.08,.01,pct)+slider('head','頭部大小',.9,1.1,.01,pct)+slider('shoulder','肩寬',.85,1.15,.01,pct)+/* 12-09 晚：胸部、臀部滑桿依製作人決定移除（試玩版不做） */`<p class="note">身高 100% 約 1.63 公尺。</p>`;
 if(tab==='hair'){const L=HAIRS[S.sex],btn=([id,n,pr],i)=>`<button class="opt${S.hair===i?' on':''}" data-k="hair" data-v="${i}">${pr?'<i class="tag">高級</i>':''}${id?`<img src="cc/hair/hair${id}.png" alt="" style="width:56px;height:56px;border-radius:4px;background:#2b3d4c;object-fit:cover" onerror="this.style.visibility='hidden'">`:'<span style="width:56px;height:56px;display:grid;place-items:center;border-radius:4px;background:#2b3d4c">—</span>'}${n}</button>`;
  const nor=L.map((e,i)=>e[2]||!e[0]?'':btn(e,i)).join('')+L.map((e,i)=>!e[2]&&!e[0]?btn(e,i):'').join(''),/* 光頭排最後（存的編號不變） */pre=L.map((e,i)=>e[2]?btn(e,i):'').join('');
  h=`<h3>款式（${S.sex==='m'?'男':'女'}）</h3><div class="opts">${nor}</div>`+(pre?`<h3>高級髮型</h3>${L.some(x=>x[2]===2)?'<p class="note">試玩期間免費使用。</p>':''}<div class="opts">${pre}</div>`:'')+(locked(S.hair)?`<div class="prem">預覽中：「${hairE(S.hair)[1]}」是高級髮型，購買後才能使用。存檔或複製設定碼時會換回你原本的髮型。<div><button id="bBuy">購買解鎖</button> <button id="bUnprev">取消預覽</button></div></div>`:'')+(isPrem()?premColorUI():`<h3>髮色</h3>`+sw('hairColor',HAIRC)+`<p class="note">漸層髮色、鮮豔色盤是高級髮型專用。</p>`)+`<p class="note">眉毛、鬍子的顏色各自在「眉毛」「細節」調，不跟髮色變。</p>`}
 if(tab==='face')h=`<h3>臉型</h3><div class="opts">${FSHAPE.map(([id,n])=>`<button class="opt${S.face===id?' on':''}" data-k="face" data-v="${id}">${n}</button>`).join('')}</div><h3>鼻子</h3>`+opts('nose')+slider('noseH','鼻子高度',0,2,.05,pct)+slider('noseW','鼻子寬度',.7,1.4,.01,pct);
 if(tab==='eyes')h=`<h3>款式（${S.sex==='m'?'男':'女'}生專屬在前）</h3>`+opts('eye')+`<h3>瞳孔顏色</h3>`+sw('eyeColor',EYEC)+slider('eyeSize','大小',.75,1.3,.01,pct)+slider('eyeGap','眼距',.85,1.15,.01,pct)+slider('eyeY','高低',-1,1,.05,sgn)+slider('eyeTilt','眼角角度',-1,1,.05,sgn);
 if(tab==='brow')h=`<h3>款式（${S.sex==='m'?'男':'女'}生專屬在前）</h3>`+opts('brow')+`<h3>顏色</h3>`+sw('browColor',HAIRC)+slider('browSize','粗細大小',.8,1.25,.01,pct)+slider('browY','高低',-1,1,.05,sgn);
 if(tab==='mouth')h=`<h3>款式</h3>`+opts('mouth')+slider('mouthSize','大小',.8,1.25,.01,pct)+slider('mouthY','高低',-1,1,.05,sgn);
 if(tab==='detail')h=(S.sex==='m'?`<h3>鬍子</h3>`+opts('beard')+`<h3>鬍子顏色</h3>`+sw('beardColor',HAIRC)+slider('beardA','鬍子濃淡',.4,1.6,.01,pct)+`<p class="note">鬍子顏色獨立，不跟髮色變。</p>`:`<h3>眼妝</h3>`+opts('makeup'))+`<h3>臉部記號</h3>`+opts('mark');
 if(tab==='skin')h=`<h3>膚色</h3>`+sw('skin',SKIN)+`<p class="note">只換皮膚的顏色，衣服、鞋子不受影響。</p>`;
 document.getElementById('body').innerHTML=h;drawPreviews()}
function premColorUI(){const g=S.hairG;
 return `<h3>髮色${g?'（髮根）':''} <i class="ptag">高級</i></h3>`+sw('hairColorP',ALLC)
  +`<h3>漸層</h3><div><button data-k="hairG" data-v="0" class="${g?'':'on'}">單色</button> <button data-k="hairG" data-v="1" class="${g?'on':''}">漸層</button></div>`
  +(g?`<h3>髮尾顏色</h3>`+sw('hairC2',ALLC)+slider('hairGP','漸層位置（越大越靠髮尾）',.15,.9,.01,pct)+slider('hairGS','漸層柔和度',.08,1,.01,pct)
   +`<h3>推薦搭配</h3><div class="gpre">${GPRE.map(([n,a,b],i)=>`<button data-gp="${i}" style="background:linear-gradient(90deg,${ALLC[a]},${ALLC[b]})"><span>${n}</span></button>`).join('')}</div>`:'')}
function drawPreviews(){document.querySelectorAll('canvas[data-prev]').forEach(c=>{const x=c.getContext('2d'),id=+c.dataset.i,k=c.dataset.prev;x.clearRect(0,0,112,80);
 const sk=hexRGB(SKIN[S.skin]);x.fillStyle=SKIN[S.skin];x.fillRect(0,0,112,80);
 if(!id&&k!=='eye'&&k!=='brow'){x.fillStyle='rgba(0,0,0,.35)';x.font='22px sans-serif';x.textAlign='center';x.fillText('—',56,48);return}
 const t=document.createElement('canvas'),tx=t.getContext('2d');let z=1;
 if(k==='eye'){t.width=256;t.height=192;drawEye(tx,id,EYEC[S.eyeColor],false)}
 else if(k==='brow'){t.width=256;t.height=96;drawBrow(tx,id,HAIRC[S.browColor])}
 else{const im=FIMG[k][id];if(!im)return;t.width=im.width;t.height=im.height;tx.drawImage(im,0,0);z={nose:2.2,mouth:1.25,makeup:1.4,beard:1.15,mark:1}[k]||1;
  const d=tx.getImageData(0,0,t.width,t.height),q=d.data,mul=k!=='beard'||id===1,hc=hexRGB(HAIRC[S.beardColor??1]);
  for(let i=0;i<q.length;i+=4){const a=q[i+3]/255;if(mul){for(let j=0;j<3;j++)q[i+j]=sk[j]*(1+a*(q[i+j]/128-1))}else{const l=(q[i]+q[i+1]+q[i+2])/3/75;for(let j=0;j<3;j++)q[i+j]=sk[j]*(1-a)+Math.min(255,hc[j]*l*1.15)*a}q[i+3]=255}
  tx.putImageData(d,0,0)}
 const s=Math.min(104/t.width,72/t.height)*z;x.drawImage(t,56-t.width*s/2,40-t.height*s/2,t.width*s,t.height*s)})}
document.getElementById('tabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b){tab=b.dataset.tab;render();if(FACETABS.includes(tab))setView('face')}});
document.getElementById('body').addEventListener('input',e=>{const k=e.target.dataset.k;if(!k)return;S[k]=+e.target.value;const lab=document.getElementById('v_'+k);if(lab)lab.textContent=['height','head','shoulder','noseH','noseW','beardA','bust','hip','eyeSize','eyeGap','browSize','mouthSize','hairGP','hairGS'].includes(k)?pct(S[k]):sgn(S[k]);applySoon()});
document.getElementById('body').addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.sex){if(S.sex!==b.dataset.sex){if(!CCX.busy||!SEXOK)SEXOK=JSON.stringify(S);S.sex=b.dataset.sex;if(!HAIRS[S.sex][S.hair]||locked(S.hair))S.hair=S.hairKeep=0;fixFace();render();await setSex(S.sex)}return}
 if(b.dataset.gp!==undefined){const p=GPRE[+b.dataset.gp];S.hairColorP=p[1];S.hairC2=p[2];S.hairGP=p[3];S.hairGS=p[4];S.hairG=1;render();apply(true);return}
 if(b.id==='bBuy'){toast('試玩版尚未開放購買');return}
 if(b.id==='bUnprev'){S.hair=S.hairKeep??0;render();apply(false);return}
 if(b.dataset.k&&b.dataset.v!==undefined){S[b.dataset.k]=+b.dataset.v;if(b.dataset.k==='hair'){if(locked(S.hair))toast('高級髮型預覽中');else S.hairKeep=S.hair}render();apply(b.dataset.k!=='hair')}});
let toastT;const toast=t=>{const e=document.getElementById('toast');e.textContent=t;e.classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>e.classList.remove('show'),2200)};
document.getElementById('bRand').onclick=()=>{const r=(a,b)=>a+Math.random()*(b-a),ri=n=>Math.floor(Math.random()*n);const hc=ri(6);const pk=k=>{const l=optList(k);return l[ri(l.length)][0]};const HN=HAIRS[S.sex].map((e,i)=>e[0]&&!e[2]?i:-1).filter(i=>i>=0),hi=HN[ri(HN.length)];Object.assign(S,{hair:hi,hairKeep:hi,hairColor:hc,beardColor:hc,skin:ri(SKIN.length),eye:pk('eye'),eyeColor:ri(EYEC.length),eyeSize:r(.9,1.12),eyeGap:r(.94,1.06),eyeY:r(-.4,.4),eyeTilt:r(-.4,.4),brow:pk('brow'),browColor:hc,browY:r(-.4,.4),mouth:pk('mouth'),nose:pk('nose'),face:ri(4),mark:Math.random()<.4?pk('mark'):0,beard:Math.random()<.4?pk('beard'):0,makeup:Math.random()<.5?pk('makeup'):0});render();apply(true)};
document.getElementById('bReset').onclick=()=>{const sex=S.sex;S=Object.assign({},DEF,{sex});render();apply(true)};
document.getElementById('bCopy').onclick=async()=>{const code=btoa(unescape(encodeURIComponent(JSON.stringify(clean()))));try{await navigator.clipboard.writeText(code);toast('設定碼已複製')}catch(e){toast('無法複製：'+code.slice(0,24)+'…')}};
document.getElementById('bPaste').onclick=async()=>{let code='';try{code=await navigator.clipboard.readText()}catch(e){}if(!code){toast('剪貼簿沒有設定碼');return}try{const j=JSON.parse(decodeURIComponent(escape(atob(code.trim()))));const sex=S.sex;S=Object.assign({},DEF,j);render();if(S.sex!==sex)await setSex(S.sex);apply(true);toast('已套用設定碼')}catch(e){toast('設定碼看不懂')}};
// 鏡頭
let view='full',yaw=0,spin=false,drag=null;const camT={full:{y:.85,d:4.3},face:{y:1.36,d:1.95}};let camCur={y:.85,d:4.3};
function setView(v){view=v;CCX.onView&&CCX.onView(v);document.getElementById('vFull').classList.toggle('on',v==='full');document.getElementById('vFace').classList.toggle('on',v==='face')}
document.getElementById('vFull').onclick=()=>setView('full');document.getElementById('vFace').onclick=()=>setView('face');
document.getElementById('vSpin').onclick=e=>{spin=!spin;e.target.classList.toggle('on',spin)};
document.querySelectorAll('.an').forEach(b=>b.onclick=()=>{const n=b.dataset.a;if(!acts[n]||n===curAct)return;acts[curAct].fadeOut(.25);acts[n].reset().fadeIn(.25).play();curAct=n;document.querySelectorAll('.an').forEach(x=>x.classList.toggle('on',x===b))});
const cv=document.getElementById('c');cv.addEventListener('pointerdown',e=>{drag={x:e.clientX};cv.setPointerCapture(e.pointerId)});cv.addEventListener('pointermove',e=>{if(drag){yaw+=(e.clientX-drag.x)*.01;drag.x=e.clientX}});cv.addEventListener('pointerup',()=>drag=null);
cv.addEventListener('wheel',e=>{e.preventDefault();setView(e.deltaY<0?'face':'full')},{passive:false});
function resize(){const v=document.getElementById('view');R3.setSize(v.clientWidth,v.clientHeight,false);camera.aspect=v.clientWidth/v.clientHeight;camera.updateProjectionMatrix()}

const clock=new THREE.Clock();
function loop(){const dt=Math.min(.05,clock.getDelta());if(mixer&&!window.__pause&&!window.__manual)mixer.update(dt);const C=M.cur;if(C){C.head.scale.setScalar(C.headK||1);for(const h of C.hands)h.scale.setScalar(HAND)}if(C&&!window.__manual){swayUpdate(C,dt);swayDebug(C)}if(spin&&!drag)yaw+=dt*.5;
 const t=camT[view];camCur.y=L(camCur.y,t.y*S.height,Math.min(1,dt*6));camCur.d=L(camCur.d,t.d,Math.min(1,dt*6));
 camera.position.set(Math.sin(yaw)*camCur.d,camCur.y+(view==='full'?.25:0),Math.cos(yaw)*camCur.d);camera.lookAt(0,camCur.y,0);R3.render(scene,camera);requestAnimationFrame(loop)}
CCX.key=key;CCX.near=NEAR;CCX.tick=dt=>{const C=M.cur;if(!C)return;C.head.scale.setScalar(C.headK||1);for(const h of C.hands)h.scale.setScalar(HAND);swayUpdate(C,dt);CCX.blink(dt)};CCX.face39=()=>M.cur&&M.cur.hd39&&M.cur.hd39.FH;
/* 換畫質：臉和頭髮各自升降級。失敗就留在原本的樣子 */
CCX.regrade=async()=>{const C=M.cur;if(!C||!C.hd39)return;const a=C.hd39.level;await C.hd39.grade();if(M.cur!==C)return;const lv=+(HQ.get('hd')??(CCX.hd?CCX.hd():0));if(C.hairLv!==undefined&&lv!==C.hairLv&&C.hairId){C.hairId=null;await setHair(C)}else if(a!==C.hd39.level)paint()};
/* 眨眼：約 2.5 到 6 秒一次，偶爾連眨兩下。閉眼 0.05 秒、睜開 0.09 秒。CCX.mood='smile' 時改成笑眼 */
let bkT=2,bkN=0;const BK=[[.03,1],[.03,2],[.06,3],[.04,2],[.05,1]];CCX.mood='';CCX.blink=dt=>{const F=CCX.face39();if(!F)return;if(CCX.mood==='smile'){F.state(4);bkT=1;bkN=0;return}if(CCX.mood==='open'){F.state(0);return}if(CCX.mood==='closed'){F.state(3);return}bkT-=dt;if(bkT>0)return;if(bkN<BK.length){if(bkN===0&&F.warm()){bkT=.2;return}F.state(BK[bkN][1]);bkT=BK[bkN][0];bkN++;return}F.state(0);bkN=0;bkT=Math.random()<.15?.12:2.5+Math.random()*3.5};CCX.root=()=>M.cur&&M.cur.root;CCX.code=()=>btoa(unescape(encodeURIComponent(JSON.stringify(clean()))));CCX.render=()=>render();CCX.setCode=async code=>{const j=code?JSON.parse(decodeURIComponent(escape(atob(code.trim())))):{};const sex=S.sex;S=Object.assign({},DEF,j);fixFace();if(S.sex!==sex)await setSex(S.sex);else apply(true);return M.cur.root};CCX.boot=(async()=>{try{await loadFace();fixFace();render();await setSex(S.sex);if(FACETABS.includes(tab))setView('face');CCX.api={get camera(){return camera},R3,SWAY,cam(y,d){camT[view]={y,d};camCur.y=y;camCur.d=d},step(dt){window.__manual=1;const C=M.cur;mixer.update(dt);C.head.scale.setScalar(C.headK||1);swayUpdate(C,dt)},pose(n,t){const a=acts[n];if(!a)return;if(curAct!==n){for(const k in acts)acts[k].stop();a.play();curAct=n}a.time=t;window.__pause=1;mixer.update(0)},get C(){return M.cur},get S(){return S},set yaw(v){yaw=v},set S(v){S=v},setHair,apply,setView,M,render,paint,setSex,LAY,acts,get mixer(){return mixer},set tab(v){tab=v;render()}}}
 catch(e){console.log('cc fail',e.stack);throw e}})();
}

};
