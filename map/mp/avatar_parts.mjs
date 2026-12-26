// 由 dev/test/mp/avatar_parts.py 從 cc/cc.js 產生。請勿直接修改。
// 只保留底模分析、五官彩繪、形變和髮色，沒有編輯器、事件、儲存或動畫迴圈。
export function avatarParts(THREE, CCX){
let S;
const CL=(x,a,b)=>x<a?a:x>b?b:x,L=(a,b,t)=>a+(b-a)*t,SS=(a,b,x)=>{let t=(x-a)/(b-a);t=t<0?0:t>1?1:t;return t*t*(3-2*t)};
// ===================== 設定 =====================
const SKIN=['#fecca7','#f6d7c0','#eec3a2','#e0a983','#c98a63','#a96c48','#7d4d31','#5a3522'];
const HAIRC_OLD=['#231d1a','#4a3326','#7a4f35','#a8784f','#cfaa72','#e6d8b8','#bdbab6','#7e3434','#3a5078','#64477a'],HAIRC=/oldpal/.test(location.search)?HAIRC_OLD:['#1f1b24','#4b2c1f','#86492a','#b9773c','#e3b457','#f2dfa6','#c6cad6','#9c2f3d','#30509e','#6b3f9c'];/* 12-10 換成較濃郁的自然色（?oldpal＝舊色盤，比較用） *//* 12-09 調成較自然、不那麼飽和的髮色（配合髮色層次） */
/* 12-10 高級髮型專用：鮮豔色盤（一般髮型仍用上面的自然色盤）＋漸層預設。ALLC＝自然 10 色＋鮮豔 14 色 */
const PREMC=['#ff4f9a','#ffb0d0','#c48cff','#8456ff','#4f7dff','#86ccff','#3fdccc','#79e070','#ffe05a','#ffa640','#ff4a3c','#b0103c','#f3f0ff','#1b1d3a'],ALLC=HAIRC.concat(PREMC);
const GPRE=[['薰紫→天藍',12,15,.55,.6],['櫻粉→薰紫',11,12,.5,.6],['玫瑰→櫻粉',10,11,.55,.55],['火焰→金黃',20,18,.5,.55],['銀白→冰藍',22,15,.55,.6],['墨黑→寶藍',0,14,.62,.45],['湖水→寶藍',16,14,.5,.6],['金黃→蜜橘',18,19,.5,.6]];
const EYEC=['#a8693a','#3b2416','#6b4423','#3c6e8f','#3f7a4e','#7a8a96','#a0522d','#5e3a7a','#c08a2c'];
/* 12-27 外觀第 2 版：顏色存 #rrggbb（色票＋細調的結果，編號也收）；髮型存編號 hid（增減款式不會錯位），hair 只是清單位置；拿掉胸、臀、一般髮色、高級款鎖定；加耳朵大小、眉毛角度（表情用） */const CV=(A,c)=>typeof c==='string'&&/^#[0-9a-f]{6}$/.test(c)?c:A[c]||A[0];const DEF={v:2,sex:'m',hid:null,hair:0,height:1,head:1,shoulder:1,nose:1,noseH:1,noseW:1,face:0,beardA:1,beardColor:1,mark:0,beard:0,makeup:0,earSize:1,browTilt:0,skin:0,eye:13,eyeColor:0,eyeSize:1,eyeGap:1,eyeY:0,eyeTilt:0,brow:12,browColor:1,browY:0,browSize:1,mouth:5,mouthY:0,mouthSize:1,hairColorP:1,hairG:0,hairC2:11,hairGP:.52,hairGS:.55};
const HAIRS={m:[[1,'清爽短髮'],[4,'側分短髮'],[6,'長瀏海'],[7,'平頭短髮'],[8,'中分短髮'],[21,'狼尾短髮'],[22,'刺蝟短髮'],[23,'油頭後梳'],[24,'低馬尾長髮'],[25,'浪人高髻'],[0,'光頭'],[101,'風捲緞髮']/* 12-09 晚：製作人決定不當高級款，歸一般款 */],f:[[2,'層次短髮'],[3,'低髮髻'],[5,'高馬尾'],[9,'雙包包頭'],[10,'短雙馬尾'],[11,'高丸子頭'],[12,'皇冠編髮'],[131,'及肩半紮公主頭'],[14,'精靈長直髮'],[15,'側分及下巴短髮'],[201,'冠編長髮',2]/* 代理B F1 */,[0,'光頭']]};
const wear=o=>{const T=Object.assign({},DEF,o);if(T.hid!=null){const i=HAIRS[T.sex==='f'?'f':'m'].findIndex(e=>e[0]===T.hid);T.hair=i<0?0:i}return T};
const hairE=i=>HAIRS[S.sex][i]||HAIRS[S.sex][0];
const HQ0=new URLSearchParams(location.search),VRW=+(HQ0.get('vrw')??0)/* 12-11 代理C：鮮豔模式邊緣光改成純同色（原混白 .35 會把背光的髮梢洗成灰濁；?vrw=.35 可比較） */,VA=(HQ0.get('va')||'.16,.46').split(',').map(Number),VF=+(HQ0.get('vf')??.3),VL=+(HQ0.get('vl')??.4);/* 鮮豔模式光線：環境光下／上、相機補光保留比例、受光面提亮 */
const isPrem=()=>true;
const VIVALL=!/novivid/.test(location.search);/* 12-10 製作人定案：一般髮型也用鮮豔上色（?novivid＝舊畫法，比較用） */
const hairRootHex=()=>CV(ALLC,S.hairColorP);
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
const NQ=new URLSearchParams(location.search),NV=(k,d)=>(NQ.get(k)||d).split(',').map(Number),SKH=NV('skh','.55,.33'),SKD=NV('skd','.8,.4')
,HBL=NV('hbl','.2,.19'),HDN=NV('hdn','1.15,.62,.40,.26,.13')/* 39 細節強度：烘的法線、髮絲凹凸、細絲、小束、大束顏色差 */,HGR=NV('hgr','1.6'),HWT=NV('hwt','.22'),HSH=NV('hsh','.5,.22,.52');
const nearShade=()=>{};
const loader=new THREE.GLTFLoader();if(window.MeshoptDecoder)loader.setMeshoptDecoder(MeshoptDecoder);
function d2blob(u){const i=u.indexOf(',');const mt=u.slice(5,u.indexOf(';'));const bin=atob(u.slice(i+1));const a=new Uint8Array(bin.length);for(let k=0;k<bin.length;k++)a[k]=bin.charCodeAt(k);return URL.createObjectURL(new Blob([a],{type:mt}))}
const loadGLB=f=>CCX.json(f).then(j=>new Promise((ok,no)=>{for(const b of j.buffers||[])if(b.uri&&b.uri.startsWith('data:'))b.uri=d2blob(b.uri);const release=()=>{for(const b of j.buffers||[])if(b.uri?.startsWith('blob:'))URL.revokeObjectURL(b.uri)};loader.parse(JSON.stringify(j),f.slice(0,f.lastIndexOf('/')+1),gl=>{release();ok(gl)},e=>{release();no(e)})}));
const NOSEH=.004,NOSEW=.011,HAND=1,HEADK=.85,KNOSE=.47,RF=.2577;/* 12-09 新底模：手掌美術已是正確大小（不再縮）；頭維持 85%（約 3.5 頭身）；女生頭殼半寬 0.2577，男生頭縮放到同寬 */
// 每段至多約 5 ms，交還事件迴圈處理鍵盤、觸控和畫面。只用於外觀建置。
const pause=()=>globalThis.scheduler?.yield?.()??new Promise(ok=>setTimeout(ok,0))
async function prepare(sex){const t0=performance.now();
 const gl=await loadGLB(`cc/base_${sex}.json`);
 let deadline=performance.now()+5;const root=gl.scene;let sk;root.traverse(o=>{if(o.isSkinnedMesh)sk=o;if(o.isMesh){o.castShadow=true;o.frustumCulled=false}});
 root.updateMatrixWorld(true);
 const bones=sk.skeleton.bones,head=bones.find(b=>/Head$/.test(b.name)),hi=bones.indexOf(head);
 const geo=sk.geometry,P=geo.attributes.position,UV=geo.attributes.uv,SIa=geo.attributes.skinIndex,SWa=geo.attributes.skinWeight,NA=geo.attributes.normal,N=P.count;
 const wn=SWa.normalized?(SWa.array instanceof Uint8Array?1/255:1/65535):1;const mw=sk.matrixWorld,nmx=new THREE.Matrix3().getNormalMatrix(mw);
 const W=new Float32Array(N*3),NW=new Float32Array(N*3),hw=new Float32Array(N);const v=new THREE.Vector3();
 for(let i=0;i<N;i++){if(!(i&2047)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}v.fromBufferAttribute(P,i).applyMatrix4(mw);W[i*3]=v.x;W[i*3+1]=v.y;W[i*3+2]=v.z;v.fromBufferAttribute(NA,i).applyMatrix3(nmx).normalize();NW[i*3]=v.x;NW[i*3+1]=v.y;NW[i*3+2]=v.z;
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
 const dI=[],dO=[],dN=[],dH=[],dR=[];for(let i=0;i<N;i++){if(!(i&2047)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}const isH=hw[i]>.02&&W[i*3+1]>chin-.06,rg=BL.map(B=>regOf(i,B));if(!isH&&!rg.some(v=>v>0))continue;
  dI.push(i);dO.push(W[i*3],W[i*3+1],W[i*3+2]);dN.push(NW[i*3],NW[i*3+1],NW[i*3+2]);dH.push(isH?hw[i]:0);dR.push(...rg)}
 /* 法線：變形後重算（同位置的頂點焊在一起算，貼圖接縫不會出現折痕），用「原法線＋(新算−原算)」不改動原本的平滑度 */
 const dPos=new Map();dI.forEach((v,n)=>dPos.set(v,n));const GI=geo.index.array,dF=[];for(let t=0;t<GI.length;t+=3)if(dPos.has(GI[t])||dPos.has(GI[t+1])||dPos.has(GI[t+2]))dF.push(GI[t],GI[t+1],GI[t+2]);
 const wk=new Map(),wG=new Int32Array(dI.length);dI.forEach((v,n)=>{const k=Math.round(W[v*3]*1e5)+','+Math.round(W[v*3+1]*1e5)+','+Math.round(W[v*3+2]*1e5);let g=wk.get(k);if(g===undefined){g=wk.size;wk.set(k,g)}wG[n]=g});
 const defData={idx:Int32Array.from(dI),o:Float32Array.from(dO),n:Float32Array.from(dN),hw:Float32Array.from(dH),reg:Float32Array.from(dR),BL,pos:dPos,F:Int32Array.from(dF),wG,nG:wk.size,W,inv:new THREE.Matrix4().copy(mw).invert(),nmw:new THREE.Matrix3().getNormalMatrix(new THREE.Matrix4().copy(mw).invert())};
 defData.n0=defNormals(defData,defData.o);
 // 貼圖
 const mat=sk.material,img=mat.map.image,TW=1024,TH=1024;
 const cv=document.createElement('canvas');cv.width=TW;cv.height=TH;const cx2=cv.getContext('2d',{willReadFrequently:true});cx2.drawImage(img,0,0,TW,TH);
 const id=cx2.getImageData(0,0,TW,TH),px=id.data;
 const un=UV.normalized?(UV.array instanceof Uint16Array?65535:255):1,U=i=>UV.getX(i)/un*TW,Vv=i=>UV.getY(i)/un*TH;
 // 臉部 texel：頭的正面三角形
 const I=geo.index.array,fT=[],fX=[],fY=[],fK=[];/* fK：五官只畫在頭的前半邊。離鼻尖 0.86 個頭殼半寬以內全畫，到 1.03（耳朵前緣）淡完；沒有這層，嘴和鬍子會穿到後腦勺 */{const seen=new Uint8Array(TW*TH);
  for(let t=0;t<I.length;t+=3){if(!(t&63)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}const a=I[t],b=I[t+1],c=I[t+2];
   const nzm=(NW[a*3+2]+NW[b*3+2]+NW[c*3+2])/3,ym=(W[a*3+1]+W[b*3+1]+W[c*3+1])/3,xm=Math.abs((W[a*3]+W[b*3]+W[c*3])/3-cx),hm=Math.min(hw[a],hw[b],hw[c]);
   if(hm<.5||nzm<(ym<noseY+r*.4?-.5:.25)||ym>noseY+r*1.05||xm>r*.92)continue;/* 12-09：鼻子以下連臉側、下顎底面也算臉（鬍子的鬢角、下巴底才畫得到） */
   const ax=U(a),ay=Vv(a),bx=U(b),by=Vv(b),qx=U(c),qy=Vv(c),den=(by-qy)*(ax-qx)+(qx-bx)*(ay-qy);if(Math.abs(den)<1e-9)continue;
   const x0=Math.max(0,Math.floor(Math.min(ax,bx,qx))-1),x1=Math.min(TW-1,Math.ceil(Math.max(ax,bx,qx))+1),yy0=Math.max(0,Math.floor(Math.min(ay,by,qy))-1),yy1=Math.min(TH-1,Math.ceil(Math.max(ay,by,qy))+1);const tol=-1.5/Math.sqrt(Math.abs(den));
   for(let y=yy0;y<=yy1;y++)for(let x=x0;x<=x1;x++){const sx=x+.5,sy=y+.5;const l1=((by-qy)*(sx-qx)+(qx-bx)*(sy-qy))/den,l2=((qy-ay)*(sx-qx)+(ax-qx)*(sy-qy))/den,l3=1-l1-l2;if(l1<tol||l2<tol||l3<tol)continue;
    const k=y*TW+x;if(seen[k])continue;seen[k]=1;fT.push(k);fX.push(l1*W[a*3]+l2*W[b*3]+l3*W[c*3]);fY.push(l1*W[a*3+1]+l2*W[b*3+1]+l3*W[c*3+1]);fK.push(1-SS(.86,1.03,(nz-l1*W[a*3+2]-l2*W[b*3+2]-l3*W[c*3+2])/r))}}}
 // 頭部全部 texel（髮下頭皮上髮色用）：位置＋法線
 const hT=[],hP=[],hN=[];{const seen=new Uint8Array(TW*TH);
  for(let t=0;t<I.length;t+=3){if(!(t&63)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}const a=I[t],b=I[t+1],c=I[t+2];if(hw[a]<.5||hw[b]<.5||hw[c]<.5)continue;if((W[a*3+1]+W[b*3+1]+W[c*3+1])/3<noseY-r*(NW[a*3+2]+NW[b*3+2]+NW[c*3+2]<-.3?.8:.2)/* 39：後腦往下多取，後頸髮尾的縫才補得到 */)continue;
   const ax=U(a),ay=Vv(a),bx=U(b),by=Vv(b),qx=U(c),qy=Vv(c),den=(by-qy)*(ax-qx)+(qx-bx)*(ay-qy);if(Math.abs(den)<1e-9)continue;
   const x0=Math.max(0,Math.floor(Math.min(ax,bx,qx))-1),x1=Math.min(TW-1,Math.ceil(Math.max(ax,bx,qx))+1),yy0=Math.max(0,Math.floor(Math.min(ay,by,qy))-1),yy1=Math.min(TH-1,Math.ceil(Math.max(ay,by,qy))+1);const tol=-1.5/Math.sqrt(Math.abs(den));
   for(let y=yy0;y<=yy1;y++)for(let x=x0;x<=x1;x++){const sx=x+.5,sy=y+.5;const l1=((by-qy)*(sx-qx)+(qx-bx)*(sy-qy))/den,l2=((qy-ay)*(sx-qx)+(ax-qx)*(sy-qy))/den,l3=1-l1-l2;if(l1<tol||l2<tol||l3<tol)continue;
    const k=y*TW+x;if(seen[k])continue;seen[k]=1;hT.push(k);for(let d=0;d<3;d++){hP.push(l1*W[a*3+d]+l2*W[b*3+d]+l3*W[c*3+d]);hN.push(l1*NW[a*3+d]+l2*NW[b*3+d]+l3*NW[c*3+d])}}}}
 // 皮膚參考色：臉部 texel 的中位數
 await pause()
 const med=a=>{const bins=new Uint32Array(256);for(let i=0;i<a.length;i++)bins[a[i]]++;let k=a.length>>1;for(let i=0;i<256;i++)if((k-=bins[i])<0)return i};const rs=[],gs=[],bs=[];for(let n=0;n<fT.length;n+=3){if(!(n&4095)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}const i=fT[n]*4;rs.push(px[i]);gs.push(px[i+1]);bs.push(px[i+2])}
 const ref=[med(rs),med(gs),med(bs)];const dev=i=>Math.hypot(px[i*4]-ref[0],px[i*4+1]-ref[1],px[i*4+2]-ref[2])/255;
 // 縫隙（全黑）往外補色，避免取樣混到黑邊
 const gut=new Uint8Array(TW*TH);for(let i=0;i<TW*TH;i++)gut[i]=px[i*4]+px[i*4+1]+px[i*4+2]<18?1:0;
 {for(let it=0;it<6;it++){const g=gut.slice();for(let y=1;y<TH-1;y++){if(!(y&15)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}for(let x=1;x<TW-1;x++){const i=y*TW+x;if(!g[i])continue;let r2=0,g2=0,b2=0,n=0;for(const j of[i-1,i+1,i-TW,i+TW])if(!g[j]){r2+=px[j*4];g2+=px[j*4+1];b2+=px[j*4+2];n++}if(n){px[i*4]=r2/n;px[i*4+1]=g2/n;px[i*4+2]=b2/n;gut[i]=0}}}}
 }
 // 臉部清理：偏離膚色的 texel 換成附近正常皮膚的平均色（半徑 24）
 // 底圖各通道為整數，距離平方 234.09 和 6658.56 都不在整數上。只在漸層內才需要原距離。
 const dev2=i=>{const a=px[i*4]-ref[0],b=px[i*4+1]-ref[1],c=px[i*4+2]-ref[2];return a*a+b*b+c*c};
 {const R=12,Sm=[0,1,2,3].map(()=>new Uint32Array((TW+1)*(TH+1)));
  for(let y=0;y<TH;y++){if(!(y&15)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}let a0=0,a1=0,a2=0,a3=0;for(let x=0;x<TW;x++){const i=y*TW+x,ok=!gut[i]&&dev2(i)<(.06*255)**2?1:0;a0+=ok*px[i*4];a1+=ok*px[i*4+1];a2+=ok*px[i*4+2];a3+=ok;const o=(y+1)*(TW+1)+x+1,u=y*(TW+1)+x+1;Sm[0][o]=Sm[0][u]+a0;Sm[1][o]=Sm[1][u]+a1;Sm[2][o]=Sm[2][u]+a2;Sm[3][o]=Sm[3][u]+a3}}
  const q=(k,x0,y0,x1,y1)=>Sm[k][y1*(TW+1)+x1]-Sm[k][y0*(TW+1)+x1]-Sm[k][y1*(TW+1)+x0]+Sm[k][y0*(TW+1)+x0];
  const fix=[];for(let n=0;n<fT.length;n++){if(!(n&2047)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}const i=fT[n],d=dev(i),k=1;/* 39：高解析臉要平滑的底，壓縮方塊紋全部抹平 */const x=i%TW,y=(i/TW)|0,x0=Math.max(0,x-R),x1=Math.min(TW,x+R+1),y0=Math.max(0,y-R),y1=Math.min(TH,y+R+1),c=q(3,x0,y0,x1,y1);
   const Lc=c<30?ref:[q(0,x0,y0,x1,y1)/c,q(1,x0,y0,x1,y1)/c,q(2,x0,y0,x1,y1)/c];fix.push([i,k,Lc])}
  for(const[i,k,Lc]of fix)for(let c=0;c<3;c++)px[i*4+c]=px[i*4+c]*(1-k)+Lc[c]*k}
 // 膚色遮罩（換膚色用）：接近皮膚參考色的 texel
 const skinIdx=[],skinW=[];for(let i=0;i<TW*TH;i++){if(!(i&8191)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}if(gut[i])continue;const d2=dev2(i);if(d2<(.32*255)**2){skinIdx.push(i);skinW.push(d2<=51*51?1:SS(.32,.2,dev(i)))}}
 const bindMW=sk.matrixWorld.clone();
 head.updateMatrixWorld(true);const headBind=new THREE.Matrix4().copy(head.matrixWorld).invert(),headBindS=new THREE.Vector3().setFromMatrixScale(head.matrixWorld).x;
return {root,sk,H,bindMW,headBind,defData,
 scalp:{T:Int32Array.from(hT),P:Float32Array.from(hP),N:Float32Array.from(hN)},
 face:{T:Int32Array.from(fT),X:Float32Array.from(fX),Y:Float32Array.from(fY),K:Float32Array.from(fK),base:px,
 skinIdx:Int32Array.from(skinIdx),skinW:Float32Array.from(skinW),ref,TW,TH,cx:cx2}}
}
async function paint(C){let deadline=performance.now()+5;const F=C.face,H=C.H,r=H.r;
 const out=new ImageData(new Uint8ClampedArray(F.base),F.TW,F.TH),o=out.data;
 const tc=hexRGB(CV(SKIN,S.skin)),k0=tc[0]/F.ref[0],k1=tc[1]/F.ref[1],k2=tc[2]/F.ref[2];
 for(let n=0;n<F.skinIdx.length;n++){if(!(n&8191)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}const i=F.skinIdx[n]*4,w=F.skinW[n];o[i]=o[i]*(1+(k0-1)*w);o[i+1]=o[i+1]*(1+(k1-1)*w);o[i+2]=o[i+2]*(1+(k2-1)*w)}
 if(C.scalpW&&C.hairObj){const hc=hexRGB(hairRootHex()).map(x=>x*SPA[3]),Sc=C.scalp,w=C.scalpW;for(let q=0;q<w.length;q++){let a=w[q];if(a<=0)continue;const sk=C.scalpS;if(sk){const t=sk[q]/255;a+=(t-.60)*(C.hairHi?.16:.62)*Math.min(1,a*4)*(1-Math.min(1,Math.max(0,a-.8)*5));a=Math.min(1,Math.max(0,(a-.06)/.74));a=a*a*(3-2*a)*.97;if(a<=0)continue;const k=C.hairHi?.44+.20*t:.62+.34*t,i=Sc.T[q]*4;for(let j=0;j<3;j++)o[i+j]=o[i+j]*(1-a)+hc[j]*k*a;continue}a=a<SPA[0]?0:a>SPA[1]?1:(a-SPA[0])/(SPA[1]-SPA[0]);a=a*a*(3-2*a)*SPA[2];if(a<=0)continue;/* 12-10：頭皮上色邊緣：中等柔和＋最多 85% 不透明（太軟像噴槍、太硬像貼紙） */const i=Sc.T[q]*4;o[i]=o[i]*(1-a)+hc[0]*a;o[i+1]=o[i+1]*(1-a)+hc[1]*a;o[i+2]=o[i+2]*(1-a)+hc[2]*a}}
 const cvOf=(w,h,draw)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{willReadFrequently:true});draw(x);return x.getImageData(0,0,w,h)};
 const FA=C.hd39&&C.hd39.FH,fv=+(HQ.get('fv')??0)/* 39f：五官退回第一批，只留膚色均勻和耳朵層次 */,FH=FA&&fv&&FA.has(S)?FA:null;if(FA&&!FH)FA.skin();const parts=[],X=t=>H.cx+r*t,Y=t=>H.noseY+r*t,cv=(w,h,f)=>cvOf(w,h,f);
 const ey=LAY.eyeY+S.eyeY*.08,eg=LAY.eyeX*S.eyeGap,es=S.eyeSize,ew=r*LAY.eyeW*es,my=LAY.mouthY+S.mouthY*.06;
 /* 畫的順序：記號 → 眼妝 → 鬍子 → 鼻子 → 嘴巴 → 眼睛 → 眉毛（後畫的蓋在上面） */
 const mk=MARK[S.mark];if(mk&&FIMG.mark[S.mark]){const w=r*mk[2]*mk[5]/mk[4],im=FIMG.mark[S.mark],h=w*im.height/im.width;
  for(const sg of mk[3]?[-1,1]:[1]){const x=mk[3]?sg*Math.abs(mk[0]):mk[0];parts.push({x:X(x),y:Y(mk[1]),w,h,rot:0,mode:1,img:cv(256,Math.round(256*h/w),c=>drawPlain(c,'mark',S.mark,256,Math.round(256*h/w),mk[3]&&sg>0))})}}
 if(S.makeup&&S.sex==='f')for(const sg of[-1,1]){const w=ew*1.35;parts.push({x:X(sg*eg),y:Y(ey),w,h:w*.75,rot:sg*S.eyeTilt*.25,mode:1,img:cv(256,192,c=>drawPlain(c,'makeup',S.makeup,256,192,sg>0))})}
 const bd=BEARD[S.beard];if(bd&&S.sex==='m'){const w=r*bd[0]*512/bd[2],byk=LAY.mouthY+S.mouthY*.03+bd[1];parts.push({x:X(0),y:Y(byk),w,h:w,rot:0,mode:S.beard===1?1:0,img:cv(256,256,c=>{drawPlain(c,'beard',S.beard,256,256);const d=c.getImageData(0,0,256,256),q=d.data,[cr,cg,cb]=hexRGB(CV(HAIRC,S.beardColor??1)),A=S.beardA;for(let i=0;i<q.length;i+=4){if(!q[i+3])continue;if(S.beard===1){for(let j=0;j<3;j++)q[i+j]=128+(q[i+j]-128)*1.8*A;continue}const k=(q[i]+q[i+1]+q[i+2])/3/75;q[i]=Math.min(255,cr*k*1.15);q[i+1]=Math.min(255,cg*k*1.15);q[i+2]=Math.min(255,cb*k*1.15);q[i+3]=Math.min(255,q[i+3]*A)}/* 12-09 修「鬍子蓋到鼻子」：這張臉鼻子到嘴只有 0.19 頭寬，美術的八字鬍太厚、上緣高過鼻頭。做法：嘴巴以上的部分往嘴巴壓扁（中間壓 2 倍、兩側鬢角幾乎不動），再把鼻頭一小圈的鬍子淡掉；鼻子改在鬍子之後畫 */const s2=256/w,myc=128-(my-byk)*s2,ncy=128+byk*s2+.02*s2,src=new Uint8ClampedArray(q),K=2.0,sg=.30*s2;for(let y=0;y<256&&y<myc;y++)for(let x=0;x<256;x++){const kx=1+(K-1)*Math.exp(-(((x-128)/sg)**2)),sy=myc-(myc-y)*kx,y0=Math.floor(sy),t=sy-y0,i=(y*256+x)*4;if(y0<0||y0>=255){q[i+3]=0;continue}const a=(y0*256+x)*4,b=a+1024;for(let k=0;k<4;k++)q[i+k]=src[a+k]*(1-t)+src[b+k]*t}for(let y=0;y<256;y++)for(let x=0;x<256;x++){const e=Math.hypot((x-128)/(.12*s2),(y-ncy)/(.10*s2));if(e>=1.1)continue;const m=SS(.7,1.1,e),i=(y*256+x)*4;if(S.beard===1){for(let k=0;k<3;k++)q[i+k]=128+(q[i+k]-128)*m}else q[i+3]*=m}c.putImageData(d,0,0)})})}/* 鬍子跟髮色；鬍渣是比例層，濃淡加強 1.8 倍 *//* 鬍子跟髮色 */
 if(FH)FH.set(S,{ex:eg,ey,ew:LAY.eyeW*es,tilt:S.eyeTilt*.25,bx:LAY.browX*S.eyeGap,by:LAY.browY+S.browY*.08+S.eyeY*.05,browW:LAY.browW,my,mouthW:LAY.mouthW},{brow:FIMG.brow[S.brow]},CV(HAIRC,S.browColor),CV(EYEC,S.eyeColor),fv);else{parts.push({x:X(0),y:Y(0),w:r*LAY.noseW,h:r*LAY.noseW,rot:0,mode:1,img:cv(128,128,c=>drawPlain(c,'nose',S.nose,128,128))});/* 鼻子畫在鬍子之後 */
 {const w=r*LAY.mouthW*S.mouthSize;parts.push({x:X(0),y:Y(my),w,h:w/2,rot:0,mode:1,img:cv(256,128,c=>drawPlain(c,'mouth',S.mouth,256,128))})}
 for(const sg of[-1,1])parts.push({x:X(sg*eg),y:Y(ey),w:ew,h:ew*.75,rot:sg*S.eyeTilt*.25,img:cv(256,192,x=>drawEye(x,S.eye,CV(EYEC,S.eyeColor),sg>0))});
 const by=LAY.browY+S.browY*.08+S.eyeY*.05;for(const sg of[-1,1])parts.push({x:X(sg*LAY.browX*S.eyeGap),y:Y(by),w:r*LAY.browW*S.browSize,h:r*LAY.browW*.375*S.browSize,rot:sg*(S.browTilt||0),img:cv(256,96,x=>{if(sg>0){x.translate(256,0);x.scale(-1,1)}drawBrow(x,S.brow,CV(HAIRC,S.browColor))})})}
 for(const p of parts){const c=Math.cos(p.rot),s=Math.sin(p.rot),iw=p.img.width,ih=p.img.height,d=p.img.data,R=Math.hypot(p.w,p.h)/2;
  for(let n=0;n<F.T.length;n++){if(!(n&2047)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}if(!F.K[n])continue;const dx=F.X[n]-p.x,dy=F.Y[n]-p.y;if(dx>R||dx<-R||dy>R||dy<-R)continue;const u=(dx*c+dy*s)/p.w+.5,v=.5-(-dx*s+dy*c)/p.h;if(u<0||u>=1||v<0||v>=1)continue;
   const fx=u*iw-.5,fy=v*ih-.5,x0=Math.max(0,Math.floor(fx)),y0=Math.max(0,Math.floor(fy)),x1=Math.min(iw-1,x0+1),y1=Math.min(ih-1,y0+1),ax=CL(fx-x0,0,1),ay=CL(fy-y0,0,1);
   const S4=k=>{const a=d[(y0*iw+x0)*4+k],b=d[(y0*iw+x1)*4+k],e=d[(y1*iw+x0)*4+k],f=d[(y1*iw+x1)*4+k];return(a*(1-ax)+b*ax)*(1-ay)+(e*(1-ax)+f*ax)*ay};
   const al=S4(3)/255*F.K[n];if(al<=0)continue;const i=F.T[n]*4;if(p.mode)for(let k=0;k<3;k++)o[i+k]=o[i+k]*(1+al*(S4(k)/128-1));else for(let k=0;k<3;k++)o[i+k]=o[i+k]*(1-al)+S4(k)*al}}/* mode 1＝比例層：皮膚乘上圖的明暗比例，任何膚色都自然 */
F.cx.putImageData(out,0,0);return F.cx.canvas}
/* 個別髮型：額頭正面不畫髮色的高度（頭殼半寬，從鼻子算）；中分露額頭的髮型要拉高，不然分線旁會有一塊黑影 */
const SCALPF={};
async function scalpWeights(C,geo){let deadline=performance.now()+5;const Pa=geo.attributes.position,Ia=geo.index.array,mw=C.bindMW,v=new THREE.Vector3(),pts=[];
 const pushP=(x,y,z)=>{v.set(x,y,z).applyMatrix4(mw);pts.push(v.x,v.y,v.z)};
 const used=new Uint8Array(Pa.count);for(let t=0;t<Ia.length;t+=3){if(!(t&4095)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}const a=Ia[t],b=Ia[t+1],c=Ia[t+2];if(a!==b||b!==c){used[a]=used[b]=used[c]=1}}/* 12-10：被拿掉的面（三點相同）不算頭髮覆蓋 */
 for(let i=0;i<Pa.count;i++)if(used[i])pushP(Pa.getX(i),Pa.getY(i),Pa.getZ(i));
 for(let t=0;t<Ia.length;t+=3){if(!(t&4095)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}const a=Ia[t],b=Ia[t+1],c=Ia[t+2];if(a===b&&b===c)continue;pushP((Pa.getX(a)+Pa.getX(b)+Pa.getX(c))/3,(Pa.getY(a)+Pa.getY(b)+Pa.getY(c))/3,(Pa.getZ(a)+Pa.getZ(b)+Pa.getZ(c))/3)}
 const CS=.02,g=new Map(),key=(x,y,z)=>x*73856093^y*19349663^z*83492791;
 for(let i=0;i<pts.length;i+=3){const k=key(Math.floor(pts[i]/CS),Math.floor(pts[i+1]/CS),Math.floor(pts[i+2]/CS));let a=g.get(k);if(!a)g.set(k,a=[]);a.push(i)}
 const Sc=C.scalp,n=Sc.T.length,w=new Float32Array(n),fac=new Float32Array(n),H=C.H;const TT=[performance.now()];
 /* 12-09 晚：頭皮切成 5 mm 小格，每格只算一次「上面有沒有頭髮」（以前每個貼圖點都算，換髮型要等好幾秒） */
 const CC=.005,cm=new Map(),cid=new Int32Array(n),cx3=[],cy3=[],cz3=[],sp=[],sn=[],cnt=[],k3=(x,y,z)=>(x+512)*1048576+(y+512)*1024+(z+512);
 for(let q=0;q<n;q++){if(!(q&2047)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}const px=Sc.P[q*3],py=Sc.P[q*3+1],pz=Sc.P[q*3+2],x=Math.floor(px/CC),y=Math.floor(py/CC),z=Math.floor(pz/CC),k=k3(x,y,z);let i=cm.get(k);if(i===undefined){i=cnt.length;cm.set(k,i);cx3.push(x);cy3.push(y);cz3.push(z);sp.push(0,0,0);sn.push(0,0,0);cnt.push(0)}cid[q]=i;
  const nl=Math.hypot(Sc.N[q*3],Sc.N[q*3+1],Sc.N[q*3+2])||1;sp[i*3]+=px;sp[i*3+1]+=py;sp[i*3+2]+=pz;sn[i*3]+=Sc.N[q*3]/nl;sn[i*3+1]+=Sc.N[q*3+1]/nl;sn[i*3+2]+=Sc.N[q*3+2]/nl;cnt[i]++;
  const nz=Sc.N[q*3+2]/nl,ry=py-H.noseY,fy=(SCALPF[C.hairId]||1.15)+(C.hairHi&&C.hairId===1?.20:0)/* 高模的瀏海自己有厚度，額頭不用墊底色 */,front=SS(.25,.45,nz)*(1-SS(H.r*(fy-.2),H.r*fy,ry)),ear=SS(H.r*.97,H.r*1.04,Math.abs(px-H.cx))*(1-SS(.06,.09,Math.abs(py-H.noseY-.05)));/* 額頭正面（瀏海下）、耳朵不上色 */
  const dn=.16*SS(.15,.55,-nz),earAt=(x,y,z)=>{const u=y/H.r,w=(H.noseZ-z)/H.r;return SS(.035,.085,Math.abs(x-H.cx)/H.r-.83-.22*u)*SS(.70,.78,w)*(1-SS(1.40,1.48,w))*(1-SS(.50,.60,u))+(C.hairHi?SS(.45,.55,w)*(1-SS(.98,1.04,w))*(1-SS(.42,.52,u))*(w<.8?1:SS(-.10,-.02,Math.abs(x-H.cx)/H.r-.83-.22*u)):0)};/* 高模的鬢角自己就有，耳前不墊色 *//* 量底模得到的耳朵範圍（單位＝頭殼半寬） *//* 39：後頸髮尾之間的縫也補底色 */fac[q]=(1-front)*(1-ear)*SS(-.03-dn,.03-dn,ry)*(1-earAt(px,ry,Sc.P[q*3+2]))*(C.hairHi?1-SS(.45,.62,-nz)*SS(.82,.88,Math.abs(px-H.cx)/H.r)*(1-SS(1.35,1.45,(H.noseZ-Sc.P[q*3+2])/H.r))*(1-SS(.55,.65,ry/H.r)):1)/* 朝後的那面是耳背 *//* 耳朵（含耳背、耳根）不上色 */}
 const NC=cnt.length,v0=new Float32Array(NC),fr=new Uint8Array(NC);TT.push(performance.now());
 let gx0=1e9,gy0=1e9,gz0=1e9,gx1=-1e9,gy1=-1e9,gz1=-1e9;for(let i=0;i<NC;i++){if(!(i&63)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}gx0=Math.min(gx0,cx3[i]);gy0=Math.min(gy0,cy3[i]);gz0=Math.min(gz0,cz3[i]);gx1=Math.max(gx1,cx3[i]);gy1=Math.max(gy1,cy3[i]);gz1=Math.max(gz1,cz3[i])}
 const PD=8;gx0-=PD;gy0-=PD;gz0-=PD;const GX=gx1-gx0+PD+1,GY=gy1-gy0+PD+1,GZ=gz1-gz0+PD+1,GD=new Int32Array(GX*GY*GZ).fill(-1),gi=(x,y,z)=>(x*GY+y)*GZ+z;for(let i=0;i<NC;i++)GD[gi(cx3[i]-gx0,cy3[i]-gy0,cz3[i]-gz0)]=i;/* 小格用陣列直接查（比 Map 快很多） */
 const hg=new Map();for(const[k,a]of g){const buf=new Float32Array(3*a.length);let i=0;for(const j of a){buf[i++]=pts[j];buf[i++]=pts[j+1];buf[i++]=pts[j+2]}hg.set(k,buf)}
 for(let i=0;i<NC;i++){if(!(i&63)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}const px=sp[i*3]/cnt[i],py=sp[i*3+1]/cnt[i],pz=sp[i*3+2]/cnt[i];let nx=sn[i*3],ny=sn[i*3+1],nz=sn[i*3+2];const nl=Math.hypot(nx,ny,nz)||1;nx/=nl;ny/=nl;nz/=nl;
  fr[i]=nz>.3&&py<H.noseY+H.r*1.45?1:0;const tmx=fr[i]?.015:.06,R=fr[i]?1:2;/* 額頭正面：頭髮要貼在 1.5 公分內才算蓋住（瀏海懸空就不上色）；頭頂後腦 8 公分內都算 */
  const cx=Math.floor(px/CS),cy=Math.floor(py/CS),cz=Math.floor(pz/CS);
  // 頭皮只需判斷有無合格髮點，找到第一個就結束。
  search:for(let dx=-R;dx<=R;dx++)for(let dy=-R;dy<=R;dy++)for(let dz=-R;dz<=R;dz++){const a=hg.get(key(cx+dx,cy+dy,cz+dz));if(!a)continue;
   for(let jj=0;jj<a.length;jj+=3){const hx=a[jj]-px,hy=a[jj+1]-py,hz=a[jj+2]-pz,t=hx*nx+hy*ny+hz*nz;if(t<-.004||t>tmx)continue;const lat=Math.hypot(hx-t*nx,hy-t*ny,hz-t*nz);if(lat<.009){v0[i]=1;break search}}}}
 TT.push(performance.now());/* 上色範圍在 3D 空間整理：合攏（填滿髮束縫隙）→ 去小碎塊 → 往內縮 → 平滑 */
 const offs=R=>{const o=[];for(let x=-R;x<=R;x++)for(let y=-R;y<=R;y++)for(let z=-R;z<=R;z++)if(x*x+y*y+z*z<=R*R+.5)o.push([x,y,z]);return o};
 const offI=R=>Int32Array.from(offs(R).map(([x,y,z])=>(x*GY+y)*GZ+z)),base=Int32Array.from({length:NC},(_,i)=>gi(cx3[i]-gx0,cy3[i]-gy0,cz3[i]-gz0));
 const morph=async(src,R,isMax)=>{const o=offI(R),out=new Float32Array(NC);for(let i=0;i<NC;i++){if(!(i&63)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}let m=src[i];const b0=base[i];for(let t=0;t<o.length;t++){const j=GD[b0+o[t]];if(j<0)continue;const v=src[j];if(isMax?v>m:v<m)m=v;if(m===(isMax?1:0))break}out[i]=m}return out};
 const vA=await morph(await morph(v0,6,true),6,false),vB=await morph(await morph(v0,2,true),2,false);let v1=new Float32Array(NC);for(let i=0;i<NC;i++)v1[i]=fr[i]?vB[i]:vA[i];/* 合攏：頭頂後腦縫小於 3 公分就補滿；額頭正面只補 1 公分（不然 M 字髮際線的凹處會被填成一片糊色） */
 let v2=await morph(await morph(v1,1,false),1,true);for(let i=0;i<NC;i++)v2[i]=Math.min(v2[i],v1[i]);/* 去掉 1 公分以下的碎塊 */
 TT.push(performance.now());let v3=await morph(v2,2,false);for(let i=0;i<NC;i++){if(!(i&63)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}const b=sn[i*3+2]/(Math.hypot(sn[i*3],sn[i*3+1],sn[i*3+2])||1);if(b<-.25&&sp[i*3+1]/cnt[i]<H.noseY+.06)v3[i]=v2[i]}/* 39：後頸不內縮，髮尾之間才補得滿 *//* 往內縮 1 公分（再平滑 1 公分＝漸層剛好收在髮際線內，外面看不到糊糊的一圈） */
 const so=offI(2),v4=new Float32Array(NC);for(let i=0;i<NC;i++){if(!(i&63)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}let s2=0,c2=0;const b0=base[i];for(let t=0;t<so.length;t++){const j=GD[b0+so[t]];if(j<0)continue;s2+=v3[j];c2++}v4[i]=s2/c2}
 for(let q=0;q<n;q++){if(!(q&2047)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}const px=Sc.P[q*3]/CC-.5,py=Sc.P[q*3+1]/CC-.5,pz=Sc.P[q*3+2]/CC-.5,x0=Math.floor(px),y0=Math.floor(py),z0=Math.floor(pz);let s2=0,c2=0;
  for(let dx=0;dx<2;dx++)for(let dy=0;dy<2;dy++)for(let dz=0;dz<2;dz++){const xx=x0+dx-gx0,yy=y0+dy-gy0,zz=z0+dz-gz0;if(xx<0||yy<0||zz<0||xx>=GX||yy>=GY||zz>=GZ)continue;const j=GD[gi(xx,yy,zz)];if(j<0)continue;const ww=(dx?px-x0:1-px+x0)*(dy?py-y0:1-py+y0)*(dz?pz-z0:1-pz+z0)+1e-4;s2+=v4[j]*ww;c2+=ww}
  w[q]=(c2>0?s2/c2:v4[cid[q]])*fac[q]}
 TT.push(performance.now());return w}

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
function gradLUT(){const k=[CV(ALLC,S.hairColorP),CV(ALLC,S.hairC2),S.hairGP,S.hairGS].join();/* 用顏色當鍵 */if(k===_lutK)return _lut;_lutK=k;_lut=new Float32Array(768);
 const h2=x=>{const c=hexRGB(x).map(v=>srgb2lin(v/255));return lin2oklab(c[0],c[1],c[2])},A=h2(CV(ALLC,S.hairColorP)),B=h2(CV(ALLC,S.hairC2)),w=Math.max(.04,S.hairGS),c0=S.hairGP-w/2;
 for(let i=0;i<256;i++){let x=(i/255-c0)/w;x=Math.min(1,Math.max(0,x));x=x*x*(3-2*x);const c=oklab2lin(A[0]+(B[0]-A[0])*x,A[1]+(B[1]-A[1])*x,A[2]+(B[2]-A[2])*x);_lut[i*3]=c[0];_lut[i*3+1]=c[1];_lut[i*3+2]=c[2]}
 return _lut}
/* 漸層座標：底模綁定座標的高度，頭頂＝0、這款頭髮最低點＝1（每款各自算，短髮也有完整漸層） */
function gradCoord(C,geo){if(geo.userData.gt)return geo.userData.gt;const Pa=geo.attributes.position,n=Pa.count,mw=C.bindMW,v=new THREE.Vector3(),y=new Float32Array(n);/* 12-27 漸層起迄改用大部分頭髮的上下緣（最高 6%、最低 16% 以內）：短髮最低的一根在後頸，拿它當髮尾會看不到第二個顏色 */
 for(let i=0;i<n;i++){v.fromBufferAttribute(Pa,i).applyMatrix4(mw);y[i]=v.y}const q=Float32Array.from(y).sort(),top=q[Math.min(n-1,Math.floor(n*.94))],lo=q[Math.floor(n*.16)],den=Math.max(.04,top-lo);
 for(let i=0;i<n;i++)y[i]=Math.min(1,Math.max(0,(top-y[i])/den));return geo.userData.gt=y}
/* 12-09 髮色層次（使用者：單色像油漆）：越靠近頭皮的頭髮越暗、外層越亮，只改顏色深淺，不加髮絲紋、不加光澤 */
const HDK=[.72,.36];/* 12-10：有了縫隙陰影貼圖，內層壓暗改輕（原 .58/.52 會讓貼頭皮的髮片變黑） */
async function hairDepth(C,geo){let deadline=performance.now()+5;if(geo.userData.dep)return geo.userData.dep;const Pa=geo.attributes.position,n=Pa.count,mw=C.bindMW,v=new THREE.Vector3(),CS=.02,key=(x,y,z)=>x*73856093^y*19349663^z*83492791;
 if(!C.scalpG){/* 12-09 晚：頭皮先縮成 5 mm 一點（約 4 萬點）再分格，算距離快幾十倍 */const Sc=C.scalp,cell=new Map(),CC=.005;for(let q=0;q<Sc.T.length;q++){if(!(q&2047)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}const x=Sc.P[q*3],y=Sc.P[q*3+1],z=Sc.P[q*3+2],k=key(Math.floor(x/CC),Math.floor(y/CC),Math.floor(z/CC));let c=cell.get(k);if(!c)cell.set(k,c=[0,0,0,0]);c[0]+=x;c[1]+=y;c[2]+=z;c[3]++}
  const tmp=new Map();for(const c of cell.values()){const x=c[0]/c[3],y=c[1]/c[3],z=c[2]/c[3],k=key(Math.floor(x/CS),Math.floor(y/CS),Math.floor(z/CS));let b=tmp.get(k);if(!b)tmp.set(k,b=[]);b.push(x,y,z)}
  C.scalpG=new Map();for(const[k,b]of tmp)C.scalpG.set(k,Float32Array.from(b))}
 const g=C.scalpG,dep=new Float32Array(n);
 for(let i=0;i<n;i++){if(!(i&127)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}v.set(Pa.getX(i),Pa.getY(i),Pa.getZ(i)).applyMatrix4(mw);const cx=Math.floor(v.x/CS),cy=Math.floor(v.y/CS),cz=Math.floor(v.z/CS);let best=.08*.08;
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
function hairDet(id){if(!detCache[id])detCache[id]=new Promise(ok=>texLoader.load(F1.isF1(id)?'cc/f1/h201_d.jpg':(CCX.det[id]||'data:,'),t=>{t.flipY=false;t.encoding=THREE.LinearEncoding;t.anisotropy=8;ok(t)},undefined,()=>{delete detCache[id];ok(null)}));return detCache[id]}
function hairStrand(C,geo){if(geo.attributes.hairT)return;const Pa=geo.attributes.position,Na=geo.attributes.normal,n=Pa.count,H=C.H,mw=C.bindMW,v=new THREE.Vector3(),nv=new THREE.Vector3(),t=new THREE.Vector3();
 const cr=new THREE.Vector3(H.cx,H.top-.04,H.noseZ-H.r*1.05),out=new Float32Array(n*3),inv=new THREE.Matrix4().copy(mw).invert();
 for(let i=0;i<n;i++){v.fromBufferAttribute(Pa,i).applyMatrix4(mw);nv.fromBufferAttribute(Na,i).normalize();t.copy(v).sub(cr);if(t.lengthSq()<1e-6)t.set(0,-1,0);t.normalize();
  t.addScaledVector(nv,-t.dot(nv));if(t.lengthSq()<1e-6)t.set(0,-1,0);t.normalize().transformDirection(inv);out[i*3]=t.x;out[i*3+1]=t.y;out[i*3+2]=t.z}
 geo.setAttribute('hairT',new THREE.BufferAttribute(out,3))}
function hairShade(sh,h){if(!SHADE)return;const det=h.userData.det,hd=h.userData.hd;if(hd)sh.extensions={derivatives:true};
 const u={uViv:{value:h.userData.vivid?1:0}/* 12-11 代理C：編譯時就照目前狀態開鮮豔模式（原本固定 0，要換過一次顏色才會開） */,tDet:{value:det||WHITE1},uDet:{value:det||hd?1:0},uKey:{value:new THREE.Vector3(0,1,0)},uKeyC:{value:new THREE.Color(0xfff1dc)}};if(hd)Object.assign(u,{tHN:{value:hd.tex},tHS:{value:hd.st||WHITE1}});Object.assign(sh.uniforms,u);h.userData.shadeU=u;nearShade(sh);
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
function earAux(C){const g=C.sk.geometry,D=C.defData,F=C.face,ax=C.earTuck&&C.earTuck.aux||null;if(C._aux===ax)return;C._aux=ax;
 if(!C._idx0)C._idx0=g.index;const a=C._idx0.array;
 if(ax&&ax.hide){const hs=new Uint8Array(a.length/3);for(const f of ax.hide)hs[f]=1;const o=new a.constructor(a.length-ax.hide.length*3),key=new Set();let k=0;
  for(let f=0;f<a.length/3;f++){if(hs[f]){key.add(a[f*3]+','+a[f*3+1]+','+a[f*3+2]);continue}o[k++]=a[f*3];o[k++]=a[f*3+1];o[k++]=a[f*3+2]}
  g.setIndex(new THREE.BufferAttribute(o,1));const m=new Uint8Array(D.F.length/3);for(let t=0;t<D.F.length;t+=3)if(key.has(D.F[t]+','+D.F[t+1]+','+D.F[t+2]))m[t/3]=1;D.fHide=m}
 else{g.setIndex(C._idx0);D.fHide=null}
}
function defNormals(D,X){/* X＝變形頂點目前位置（世界座標）；回傳每個變形頂點的面積加權法線（焊接後） */
 const acc=new Float32Array(D.nG*3),W=D.W,F=D.F,pos=D.pos,p=[0,0,0,0,0,0,0,0,0];
 for(let t=0;t<F.length;t+=3){if(D.fHide&&D.fHide[t/3])continue;for(let c=0;c<3;c++){const v=F[t+c],n=pos.get(v);if(n!==undefined){p[c*3]=X[n*3];p[c*3+1]=X[n*3+1];p[c*3+2]=X[n*3+2]}else{p[c*3]=W[v*3];p[c*3+1]=W[v*3+1];p[c*3+2]=W[v*3+2]}}
  const ux=p[3]-p[0],uy=p[4]-p[1],uz=p[5]-p[2],vx=p[6]-p[0],vy=p[7]-p[1],vz=p[8]-p[2],nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
  for(let c=0;c<3;c++){const n=pos.get(F[t+c]);if(n===undefined)continue;const g=D.wG[n];acc[g*3]+=nx;acc[g*3+1]+=ny;acc[g*3+2]+=nz}}
 const out=new Float32Array(D.idx.length*3);for(let n=0;n<D.idx.length;n++){const g=D.wG[n];let x=acc[g*3],y=acc[g*3+1],z=acc[g*3+2];const l=Math.hypot(x,y,z)||1;out[n*3]=x/l;out[n*3+1]=y/l;out[n*3+2]=z/l}return out}
function deform(C){const D=C.defData,H=C.H,P=C.sk.geometry.attributes.position,NA=C.sk.geometry.attributes.normal,v=new THREE.Vector3(),nv=new THREE.Vector3();
 let TW=null;if(C.earTuck){if(D.tuckSrc!==C.earTuck){const M=new THREE.Matrix4().copy(D.inv).invert(),m3=new THREE.Matrix3().setFromMatrix4(M),w=new THREE.Vector3(),mp=new Map();for(const[i,d]of C.earTuck){const k=D.pos.get(i);if(k===undefined)continue;w.set(d[0],d[1],d[2]).applyMatrix3(m3);mp.set(k,[w.x,w.y,w.z])}D.tuckW=mp;const nn=new Map(),src=C.earTuck.aux&&C.earTuck.aux.n;if(src)for(const[i,d]of src){const k=D.pos.get(i);if(k===undefined)continue;w.set(d[0],d[1],d[2]).applyMatrix3(m3).normalize();nn.set(k,[w.x,w.y,w.z,d[3]])}D.tuckNW=nn;D.tuckSrc=C.earTuck;window.__tuckN=mp.size}TW=D.tuckW}
 const r=H.r,ye=H.chin+r*.85,nh=NOSEH*S.noseH,sx=NOSEW*S.noseW,sy=NOSEW*1.35,kb=0,kh=0,/* 胸臀滑桿已移除，舊設定碼裡的值一律不套用 */tb=Math.max(0,kb)/.8,th=Math.max(0,kh)/.8;
 const X=new Float32Array(D.idx.length*3),nb=D.BL.length;
 for(let n=0;n<D.idx.length;n++){let x=D.o[n*3],y=D.o[n*3+1],z=D.o[n*3+2],nx=D.n[n*3],ny=D.n[n*3+1],nz=D.n[n*3+2];const hw=D.hw[n];
  if(hw>0){const t=SS(ye,H.chin,y),ax=Math.abs(x-H.cx)/r;let f=1,dy=0;
   if(S.face===1){f=1+.08*Math.sin(Math.PI*Math.min(1,t*.95));dy=.014*t*t*t}/* 圓臉：臉頰飽滿、下巴短一點 */
   else if(S.face===2){f=1+.10*Math.pow(t,1.3)*SS(.1,.55,ax);dy=.006*Math.pow(t,4)}/* 方臉：下顎角變寬 */
   else if(S.face===3){f=1-.12*Math.pow(t,1.6);dy=-.016*t*t*t*(1-SS(0,.5,ax))}/* 尖下巴：下半臉收窄、下巴尖長 */
   x=H.cx+(x-H.cx)*(1+(f-1)*hw);y+=dy*hw;{const es=S.earSize||1;if(es!==1){const e=D.ear||(D.ear=(()=>{let sy=0,sz=0,c=0;for(let q=0;q<D.idx.length;q++){if(!(D.hw[q]>.5))continue;const a=Math.abs(D.o[q*3]-H.cx)/r,yy=(D.o[q*3+1]-H.noseY)/r;if(a>1.03&&yy>-.35&&yy<.7){sy+=D.o[q*3+1];sz+=D.o[q*3+2];c++}}return{y:sy/c,z:sz/c}})());const o=Math.abs(D.o[n*3]-H.cx)/r,w=SS(.9,1.04,o)*(1-SS(r*.42,r*.62,Math.abs(D.o[n*3+1]-e.y)))*(1-SS(r*.3,r*.5,Math.abs(D.o[n*3+2]-e.z)))*hw*(es-1);if(w){const sd=x>H.cx?1:-1,px=H.cx+sd*r*.94;x+=(x-px)*w*1.15;y+=(y-e.y)*w;z+=(z-e.z)*w}}}
   if(nh>0){const dx=(x-H.cx)/sx,dyy=(y-H.noseY+NOSEW*.3)/sy;if(nz>.3&&Math.abs(dx)<6&&Math.abs(dyy)<6){const g=Math.exp(-(dx*dx+dyy*dyy)/2),d=nh*g*hw;z+=d}}}
  if(TW){const t=TW.get(n);if(t){x+=t[0];y+=t[1];z+=t[2]}}
  X[n*3]=x;X[n*3+1]=y;X[n*3+2]=z}
 const n1=defNormals(D,X);
 for(let n=0;n<D.idx.length;n++){v.set(X[n*3],X[n*3+1],X[n*3+2]).applyMatrix4(D.inv);P.setXYZ(D.idx[n],v.x,v.y,v.z);
  {const tw=TW&&TW.get(n),k=tw?Math.min(1,Math.hypot(tw[0],tw[1],tw[2])/.002):0;/* 收耳的點：不再加回原本耳朵的法線細節（原法線−原算法線），否則平掉的耳朵還看得到耳廓明暗 */nv.set((D.n[n*3]-D.n0[n*3])*(1-k)+n1[n*3],(D.n[n*3+1]-D.n0[n*3+1])*(1-k)+n1[n*3+1],(D.n[n*3+2]-D.n0[n*3+2])*(1-k)+n1[n*3+2]).normalize();const tn=D.tuckNW&&D.tuckNW.get(n);if(tn){const q=tn[3];nv.multiplyScalar(1-q).add(new THREE.Vector3(tn[0]*q,tn[1]*q,tn[2]*q)).normalize()}/* 收耳盒內：法線用平滑頭殼的，盒邊 2.5 cm 漸變回原法線 */nv.applyMatrix3(D.nmw).normalize()}NA.setXYZ(D.idx[n],nv.x,nv.y,nv.z)}
 P.needsUpdate=NA.needsUpdate=true;C.sk.geometry.computeBoundingSphere()}
const skinTone=f=>f  .replace('#include <aomap_fragment>','#include <aomap_fragment>\nreflectedLight.directDiffuse*='+SKD[0].toFixed(2)+';reflectedLight.directSpecular*='+SKD[1].toFixed(2)+';').replace('#include <tonemapping_fragment>','{vec3 cS=gl_FragColor.rgb;float mS=max(cS.r,max(cS.g,cS.b));if(mS>'+SKH[0].toFixed(3)+')gl_FragColor.rgb=cS*(('+SKH[0].toFixed(3)+'+'+SKH[1].toFixed(3)+'*(1.-exp(-(mS-'+SKH[0].toFixed(3)+')/'+SKH[1].toFixed(3)+')))/mS);}\n#include <tonemapping_fragment>');
return {DEF,SS,skinTone,loader,earAux,prepare,loadFace,loadGLB,paint,deform,hairDet,scalpWeights,hairStrand,hairDepth,
 gradCoord,hairTint,hairShade,HRF,HNS,HEADK,RF,
 select(look){S=wear(look);fixFace();return hairE(S.hair)[0]},
 vivid:()=>isPrem()||VIVALL,skin:()=>hexRGB(CV(SKIN,S.skin))}
}
