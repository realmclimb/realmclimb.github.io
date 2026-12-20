# 把創角頁的程式包成地圖能用的 cc/cc.js（window.CCEMBED(CCX, document)）
# 12-15 移進儲存庫（原本在 /home/claude/work/cc/build_cc.py）：用法 python3 map/dev/build/build_cc.py [創角頁 index.html]
#   地圖內創角：CCX 給真的面板元素時，創角頁的分頁、選項、縮圖、滑桿照原本的程式運作；沒給（繼續冒險、?go）就是假的 div，只建角色
# 每一處修改都要求原文剛好出現一次，創角頁改版後對不上就停下來
import subprocess,sys,pathlib
SRC=sys.argv[1] if len(sys.argv)>1 else '/home/claude/map/ccpub_f2/index.html'
OUT=pathlib.Path(__file__).resolve().parents[2]/'cc'/'cc.js'
s=open(SRC,encoding='utf-8').read()
a=s.index('<script>\n{')+9;b=s.rindex('</script>');sc=s[a:b]
P=[
 ('const med=a=>{a.sort((x,y)=>x-y);return a[a.length>>1]};','const med=a=>{const bins=new Uint32Array(256);for(let i=0;i<a.length;i++)bins[a[i]]++;let k=a.length>>1;for(let i=0;i<256;i++)if((k-=bins[i])<0)return i};'),
 ('for(const[k,a]of g)hg.set(k,Float32Array.from(a.flatMap(j=>[pts[j],pts[j+1],pts[j+2]])));','for(const[k,a]of g){const buf=new Float32Array(3*a.length);let i=0;for(const j of a){buf[i++]=pts[j];buf[i++]=pts[j+1];buf[i++]=pts[j+2]}hg.set(k,buf)}'),
 ('if(isMax?v>m:v<m)m=v','if(isMax?v>m:v<m)m=v;if(m===(isMax?1:0))break'),
 # 地圖進場的底模處理。保留原膚色距離與頭皮判定，省去無效的全圖運算。
 ('{const R=24,Sm=','// 底圖各通道為整數，距離平方 234.09 和 6658.56 都不在整數上。只在漸層內才需要原距離。\n const dev2=i=>{const a=px[i*4]-ref[0],b=px[i*4+1]-ref[1],c=px[i*4+2]-ref[2];return a*a+b*b+c*c};\n {const R=24,Sm='),
 ('!gut[i]&&dev(i)<.06','!gut[i]&&dev2(i)<(.06*255)**2'),
 ('if(gut[i])continue;const d=dev(i);if(d<.32){skinIdx.push(i);skinW.push(SS(.32,.2,d))}','if(gut[i])continue;const d2=dev2(i);if(d2<(.32*255)**2){skinIdx.push(i);skinW.push(d2<=51*51?1:SS(.32,.2,dev(i)))}'),
 ('{const D=md.data;for(let it=0;it<4;it++){const cp=D.slice();for(let y=1;y<TH-1;y++)for(let x=1;x<TW-1;x++){const i=(y*TW+x)*4+2;const m=Math.max(cp[i],cp[i-4],cp[i+4],cp[i-TW*4],cp[i+TW*4]);if(m>cp[i])D[i]=m}}}','// 新底模只寫入透明度，藍色通道全為零，省去四輪全圖膨脹。'),
 (';let best=9;\n  for(let dx=-R;',';\n  // 頭皮只需判斷有無合格髮點，找到第一個就結束。\n  search:for(let dx=-R;'),
 ('if(lat<best)best=lat}}\n  v0[i]=best<.009?1:0}','if(lat<.009){v0[i]=1;break search}}}}'),
 # 用地圖的繪圖器；角色放進一個不在場景裡的群組，再由地圖搬去當主角
 ("const R3=new THREE.WebGLRenderer({canvas:document.getElementById('c'),antialias:true});R3.setPixelRatio(Math.min(devicePixelRatio,2));R3.outputEncoding=THREE.sRGBEncoding;R3.shadowMap.enabled=true;","const R3=CCX.R3;"),
 ("const scene=new THREE.Scene();scene.background=new THREE.Color('#1d2c39');","const scene=new THREE.Group();"),
 # 創角頁的燈、地板不放進地圖（燈會照到整張地圖）
 ("scene.add(hemi)",""),("scene.add(key)",""),("scene.add(rim)",""),("scene.add(floor)",""),("scene.add(ring)",""),
 # 外觀從地圖給的設定來，不讀／不寫創角頁的存檔
 ("let S=Object.assign({},DEF);","let S=Object.assign({},DEF,CCX.look||{});"),
 ("const save=()=>{try{localStorage.setItem('rc_cc3'","const save=()=>{if(CCX)return;try{localStorage.setItem('rc_cc3'"),
 # 12-15 高級髮型 F1（冠編長髮 h201）遊戲版：原本創角頁近看用 105 萬面 l0（模型＋貼圖約 30 MB），地圖改用同一套骨頭擺動的 l2（6.9 萬面，meshopt 壓縮）＋2048² 明暗圖，全部約 3 MB；不再用精靈長直髮代替
 ("F1.load(loader,'f1/h201_l0.json')","F1.load(loader,'cc/f1/h201_l2.json')"),
 ("F1.load(loader,'f1/h201_l2.json')","F1.load(loader,'cc/f1/h201_l2.json')"),
 # 頭皮遮罩 h201_scalp.json 原本就沒有（創角頁也是 404 後當 null）：地圖直接當沒有，不發請求
 ("fetch('f1/h201_scalp.json')","Promise.resolve({ok:false})"),
 # 髮型載入失敗：清掉快取的失敗結果，再點一次可以重試（Astra 審查 #106）
 ("const src=await hairCache[id];","let src;try{src=await hairCache[id]}catch(e){delete hairCache[id];if(C.hairId===id)C.hairId=null;toast('髮型載入失敗，請再點一次');throw e}"),
 ("fetch('f1/f1_eartuck.json')","fetch('cc/f1/f1_eartuck.json')"),
 # 素材路徑：五官圖合成一包、底模與髮型在 cc/
 ("im.src=`f/${F.pre}${i+1}.png`","im.src=CCX.face[F.pre+(i+1)]||'data:,'"),
 ("const loadGLB=f=>fetch(f).then(r=>{if(!r.ok)throw new Error(f);return r.json()}).then(j=>","const loadGLB=f=>CCX.json(f).then(j=>"),
 ("loadGLB(`g/baseA_${sex}.json`)","loadGLB(`cc/base_${sex}.json`)"),
 ("loadGLB(`h/h${id}.json`)","loadGLB(`cc/h/h${id}.json`)"),
 ("F1.isF1(id)?'f1/h201_d.jpg':`h/h${id}_d.jpg`","F1.isF1(id)?'cc/f1/h201_d.jpg':(CCX.det[id]||'data:,')"),
 # 創角頁自己的動作檔不用（地圖用自己的動作）
 ("if(!CLIPS[sex])CLIPS[sex]=await fetch(`c/baseA_${sex}.json`).then(r=>r.json());","CLIPS[sex]=CLIPS[sex]||{};"),
 ("apply(true);acts[curAct].play();","apply(true);acts[curAct]&&acts[curAct].play();"),
 # 不跟著視窗改大小、不跑自己的畫面迴圈
 ("new ResizeObserver(resize).observe(document.getElementById('view'));",""),
 ("(async()=>{try{await loadFace()",
  "CCX.key=key;CCX.tick=dt=>{const C=M.cur;if(!C)return;C.head.scale.setScalar(C.headK||1);for(const h of C.hands)h.scale.setScalar(HAND);swayUpdate(C,dt)};"
  "CCX.root=()=>M.cur&&M.cur.root;"
  "CCX.code=()=>btoa(unescape(encodeURIComponent(JSON.stringify(clean()))));CCX.render=()=>render();"
  "CCX.setCode=async code=>{const j=code?JSON.parse(decodeURIComponent(escape(atob(code.trim())))):{};const sex=S.sex;S=Object.assign({},DEF,j);fixFace();if(S.sex!==sex)await setSex(S.sex);else apply(true);return M.cur.root};"
  "CCX.boot=(async()=>{try{await loadFace()"),
 ("loop();window.done=1;window.__cc=","CCX.api="),
 # 12-15 換性別重疊（男→女還在載入又切回男）：用序號讓舊的請求不覆寫最新選擇；CCX.busy＝還沒完成的換性別數，地圖據此擋「進入遊戲」（Codex PR#94）
 ("async function setSex(sex){document.getElementById('load').style.display='grid';",
  "let SEXQ=0;const PREP={};let SEXOK=null;async function setSex(sex){CCX.busy=(CCX.busy||0)+1;const sq=++SEXQ;try{const r=await setSex0(sex,sq);if(sq===SEXQ)SEXOK=null;return r}"
  # 12-15 Astra #94 審查 P2：模型載入失敗不能卡在載入畫面。只有最新一次請求失敗才處理（過期請求不動載入畫面與選項）：
  #   選項恢復成換性別前（SEXOK，按性別鈕時記下），用快取裡上次成功的模型重新接上，收起載入畫面；PREP 失敗已刪，可以重試。
  #   不是按性別鈕來的（開頁建角色、setCode）照舊丟出錯誤，給地圖走「創角角色載入失敗」的退路
  "catch(e){console.log('cc setSex fail',e&&e.message);if(sq!==SEXQ)return M.cur&&M.cur.root;if(!SEXOK){document.getElementById('load').style.display='none';throw e}"
  "{S=Object.assign({},DEF,JSON.parse(SEXOK));SEXOK=null;if(cache[S.sex]){try{await setSex0(S.sex,sq)}catch(e2){}}else if(M.cur){scene.add(M.cur.root);apply(true)}}if(sq!==SEXQ)return M.cur&&M.cur.root;"
  "document.getElementById('load').style.display='none';try{render();toast('角色模型載入失敗，請再試一次')}catch(e3){}return M.cur&&M.cur.root}finally{CCX.busy--}}\nasync function setSex0(sex,sq){document.getElementById('load').style.display='grid';"),
 # 按性別鈕：記下換之前的選項（連續切換時只記第一次，也就是上次成功的那一組）
 ("if(S.sex!==b.dataset.sex){S.sex=b.dataset.sex;","if(S.sex!==b.dataset.sex){if(!CCX.busy||!SEXOK)SEXOK=JSON.stringify(S);S.sex=b.dataset.sex;"),
 ("if(!cache[sex])cache[sex]=await prepare(sex);const C=cache[sex];M.cur=C;",
  "if(!cache[sex]){if(!PREP[sex])PREP[sex]=prepare(sex).catch(e=>{delete PREP[sex];throw e});const c=await PREP[sex];cache[sex]=cache[sex]||c}if(sq!==SEXQ)return;const C=cache[sex];M.cur=C;"),
 # 12-15 地圖內創角：切「全身／看臉」時通知地圖的鏡頭；髮型縮圖在 cc/hair/
 ("function setView(v){view=v;","function setView(v){view=v;CCX.onView&&CCX.onView(v);"),
 ('<img src="f/hair${id}.png"','<img src="cc/hair/hair${id}.png"'),
 ("const loader=new THREE.GLTFLoader();","const loader=new THREE.GLTFLoader();if(window.MeshoptDecoder)loader.setMeshoptDecoder(MeshoptDecoder);"),
 ("catch(e){document.getElementById('load').textContent='載入失敗：'+e.message;console.log(e.stack)}})();","catch(e){console.log('cc fail',e.stack);throw e}})();"),
]
for o,n in P:
    c=sc.count(o)
    if c!=1:sys.exit(f'anchor count {c}: {o[:70]}')
    sc=sc.replace(o,n)
# 地圖版的創角文字。外部創角頁已修正的項目會自然略過。
for old,new in [('鷹勾鼻', '鷹鉤鼻'), ('濃落腮鬍', '濃絡腮鬍'), ('臉型鼻子', '臉型與鼻子'), ('頭的大小', '頭部大小'), ('試玩版還沒開放購買，付費功能開發中', '試玩版尚未開放購買')]:
    sc=sc.replace(old,new)
from cc_memory import compact
sc=compact(sc)
# F1 外掛（cc/f1/f1sway.js，地圖在 cc.js 之前載入）有就用；沒載到才給「都不是 F1」的替身
js="/* 創角頁程式（ccpub_f2）自動改寫給地圖用；原檔不動。build_cc.py 產生 */\nwindow.CCEMBED=function(CCX,document){const F1=window.F1||{isF1:()=>false};\n"+sc+"\n};\n"
open(OUT,'w',encoding='utf-8').write(js)
r=subprocess.run(['node','--check',str(OUT)],capture_output=True,text=True);print('check',r.returncode,r.stderr[:500]);print(len(js))
