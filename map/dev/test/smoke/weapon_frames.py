"""換武器逐格檢查：五種武器兩兩互換，每一格身上都剛好一套武器（不空手、不重疊、不閃出第三把），
換到一半倒下、換區、開視窗、攀繩、游泳、暈眩、換外觀都停在完整的一把；出招間隔各算各的；男女、白天夜晚、遠中近拍圖。
在儲存庫根目錄執行 python3 map/dev/test/smoke/weapon_frames.py 截圖目錄 [段落 ...] [舊版 weapon_trial.mjs]（先接上 map/m、assets）。
段落：m 或 f（男、女），rule 或 pic（只查規則、只拍圖）；拍圖還可指定 sw-gs 這種組合或 far（遠中近）；cost 只量先解手形、換手當格花多久與占多少記憶體；deep 量武器穿進身體多深、兩手每格移動多少（不拍圖）；不寫就全跑。記憶體小的機器分段跑。
給舊版檔案時只拍雙手劍換雙刀那一段，做前後對照。存檔用同目錄的 weapon_save.json。不連正式站。"""
import base64, io, json, sys, threading, time
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from PIL import Image, ImageDraw
from smoke import ROOT, Local, sync_playwright

shots = Path(sys.argv[1]); shots.mkdir(parents=True, exist_ok=True)
args = sys.argv[2:]
old = next((Path(a).read_text() for a in args if a.endswith('.mjs')), '')
DEEP = 'deep' in args
sexes = [x for x in 'mf' if x in args] or ['m', 'f']
only = [a for a in args if '-' in a and not a.endswith('.mjs') or a == 'far']
COST = 'cost' in args
RULE, PIC = not DEEP and not COST and ('pic' not in args or 'rule' in args), not DEEP and not COST and ('rule' not in args or 'pic' in args)
http = ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT)))
threading.Thread(target=http.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{http.server_port}/map/'
SAVE = {k: v if isinstance(v, str) else json.dumps(v, ensure_ascii=False) for k, v in json.loads((Path(__file__).parent / 'weapon_save.json').read_text()).items()}
fails = []
KIT = '''()=>{const d=__dbg,C=d.CB;for(const m of d.MOBS){m.X=m.hx=1100;m.Y=m.hy=1000}d.teleport(512,220);C.hp=200;
  for(const e of document.querySelectorAll('#rcChat,.rcq-track'))e.style.opacity=0;
  window.K=(t,c)=>document.body.dispatchEvent(new KeyboardEvent(t,{code:c,key:c.replace('Key',''),bubbles:true,cancelable:true}));
  window.tap=c=>{K('keydown',c);K('keyup',c)};window.go=n=>{for(let i=0;i<n;i++)d.frame(1,1/60)};
  // 這一格畫面上看得到的武器：原本的劍算 sw，其他照零件名字
  const up=o=>{for(;o;o=o.parent){if(!o.visible)return false;if(o===d.scene)return true}return false};
  window.seen=()=>{const a=[];if(C.sword&&up(C.sword))a.push('sw');d.heroRoot.traverse(o=>{if(o.name.startsWith('trial-')&&up(o))a.push(o.name)});return a.filter(n=>n!=='trial-arrow'||!a.includes('trial-bow')).sort().join('+')};   // 弦上的箭跟著姿勢出現、收起，屬於弓；沒有弓卻露出箭照樣算不過
  window.wear=(a,b)=>{const L=__inv.arms;if(L.on)L.toggle();L.put(1,'');if(L.kind()!==a)L.put(0,a);if(b)L.put(1,b);C.engagedT=1e4;C.st=100};
  window.st=()=>({hand:__inv.arms.kind(),p:C.blade.p,seen:seen(),shown:__mpHost.weaponTrial.choice});go(20)}'''

# 武器表面的點有沒有在身體裡：往三個方向各看一次穿出去的皮膚比穿進來多，三取二（網格有小洞、衣服疊在皮膚上都不會誤判），深度是到最近皮膚的距離。
# 握著武器的手掌與手指不算；頭髮另外記，不混進身體。座標是遊戲公尺。
DEPTH = '''()=>{const d=__dbg,T=__mpHost.THREE,V=()=>new T.Vector3(),up=o=>{for(;o;o=o.parent){if(!o.visible)return false;if(o===d.scene)return true}return false};
  const cord=o=>{for(;o;o=o.parent)if(o.name==='bowString')return true;return false},pts=new Map(),near=new T.Triangle(),c=V(),q=V(),box=new T.Box3();
  const cloud=(m)=>{if(pts.has(m))return pts.get(m);const g=m.geometry,P=g.attributes.position,I=g.index?.array,s=m.getWorldScale(V()).x||1,seen=new Set(),out=[],a=[V(),V(),V()],put=v=>{const k=[v.x,v.y,v.z].map(x=>Math.round(x*s/.015)).join();if(!seen.has(k)){seen.add(k);out.push(v.clone())}};
    for(let i=0,n=I?I.length:P.count;i<n;i+=3){for(let j=0;j<3;j++)a[j].fromBufferAttribute(P,I?I[i+j]:i+j).multiplyScalar(P.normalized?(P.array instanceof Int8Array?1/127:1/32767):1);for(let j=0;j<3;j++){const A=a[j],B=a[(j+1)%3],k=Math.max(1,Math.ceil(A.distanceTo(B)*s/.015));for(let h=0;h<k;h++)put(q.lerpVectors(A,B,h/k))}}
    pts.set(m,out);return out};
  const skin=()=>{const tri=[],lab=[];d.heroRoot.updateMatrixWorld(true);d.heroRoot.traverse(o=>{if(!o.isSkinnedMesh||!up(o))return;o.skeleton.update();const g=o.geometry,P=g.attributes.position,I=g.index.array,S=g.attributes.skinIndex,W=g.attributes.skinWeight,w=[],tag=[];
      for(let i=0;i<P.count;i++){const v=V().fromBufferAttribute(P,i);o.boneTransform(i,v);w.push(v.applyMatrix4(o.matrixWorld));let b=0;for(let j=1;j<4;j++)if(W.array[4*i+j]>W.array[4*i+b])b=j;tag.push(o.skeleton.bones[S.array[4*i+b]].name.replace('mixamorig',''))}
      for(let i=0;i<I.length;i+=3){tri.push(w[I[i]],w[I[i+1]],w[I[i+2]]);lab.push(tag[I[i]])}});return{tri,lab}};
  window.deep=()=>{const{tri,lab}=skin(),n=tri.length/3,F=new Float64Array(tri.length*3);tri.forEach((v,i)=>v.toArray(F,3*i));box.setFromPoints(tri);const arms=[],G=.03;
    const nets=[0,1,2].map(ax=>{const u=(ax+1)%3,w=(ax+2)%3,M=new Map();for(let i=0;i<n;i++){const k=9*i,r=o=>[Math.floor(Math.min(F[k+o],F[k+3+o],F[k+6+o])/G),Math.floor(Math.max(F[k+o],F[k+3+o],F[k+6+o])/G)],[a0,a1]=r(u),[b0,b1]=r(w);for(let a=a0;a<=a1;a++)for(let b=b0;b<=b1;b++){const K=a*100003+b,l=M.get(K);l?l.push(i):M.set(K,[i])}}return{ax,u,w,M}});
    const inside=p=>{const X=[p.x,p.y,p.z];let yes=0;for(const{ax,u,w,M}of nets){let sum=0;const U=X[u],Q=X[w];for(const i of M.get(Math.floor(U/G)*100003+Math.floor(Q/G))||[]){const k=9*i,a=F[k+u]-U,b=F[k+w]-Q,c=F[k+3+u]-U,e=F[k+3+w]-Q,f=F[k+6+u]-U,g=F[k+6+w]-Q,A=c*g-f*e,B=f*b-a*g,C=a*e-c*b,D=A+B+C;
      if(!D||(D>0?A<0||B<0||C<=0:A>0||B>0||C>=0))continue;if((A*F[k+ax]+B*F[k+3+ax]+C*F[k+6+ax])/D>X[ax])sum+=Math.sign(D)}yes+=sum!==0}return yes>1};
    if(d.CB.sword&&up(d.CB.sword))arms.push([d.CB.sword,'單手劍']);d.heroRoot.traverse(o=>{if(/^trial-(?!arrow)/.test(o.name)&&up(o))arms.push([o,o.name.slice(6)])});
    let best={cm:0},count=0;window.span=()=>arms.map(([o,k])=>{const B=new T.Box3();o.traverse(m=>{if(m.isMesh&&up(m))for(const l of cloud(m))B.expandByPoint(c.copy(l).applyMatrix4(m.matrixWorld))});return[k,+(B.isEmpty()?0:B.getSize(V()).length()).toFixed(2)]});for(const[o,name]of arms)o.traverse(m=>{if(!m.isMesh||!up(m))return;m.updateWorldMatrix(true,false);for(const l of cloud(m)){c.copy(l).applyMatrix4(m.matrixWorld);if(!box.containsPoint(c)||!inside(c))continue;let D=1e9,t=0;for(let i=0;i<n;i++){near.set(tri[3*i],tri[3*i+1],tri[3*i+2]);near.closestPointToPoint(c,q);const e=q.distanceToSquared(c);if(e<D){D=e;t=i}}
      if(/Hand/.test(lab[t]))continue;count++;const cm=100*Math.sqrt(D);if(cm>best.cm)best={cm:+cm.toFixed(2),part:lab[t],arm:cord(m)?'弓弦':name}}});return{...best,count}};
  // 手臂：相對胸口，這一格和上一格差多少（兩手各移動幾公分、兩手轉幾度）
  const B={};d.heroRoot.traverse(o=>{if(o.isBone)B[o.name.replace('mixamorig','')]=o});let was=null;
  window.reach=()=>{const C=B.Spine2,m=C.matrixWorld.clone().invert(),k=C.matrixWorld.getMaxScaleOnAxis(),now=[B.LeftHand,B.RightHand].map(b=>{const p=V(),q=new T.Quaternion();m.clone().multiply(b.matrixWorld).decompose(p,q,V());return{p:p.multiplyScalar(k),q}}),out=was?{手公分:Math.round(100*Math.max(...now.map((x,i)=>x.p.distanceTo(was[i].p)))),手度:Math.round(57.3*Math.max(...now.map((x,i)=>x.q.angleTo(was[i].q))))}:{};was=now;return out};
  return{tris:skin().lab.length,h:new T.Box3().setFromPoints(skin().tri).getSize(V()).y}}'''


def check(name, good, info=''):
    print('通過' if good else '不過', name, '' if good else info, flush=True)
    if not good: fails.append(name)


def run(pw, sex, hour):
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--mute-audio', '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=127.0.0.1', '--js-flags=--max-old-space-size=1400'])
    p = b.new_context(viewport=dict(width=960, height=540)).new_page(); p.set_default_timeout(90000); ev = p.evaluate
    errs = []; p.on('pageerror', lambda e: errs.append(str(e)[:200])); p.on('console', lambda m: '試用裝備' in m.text and errs.append(m.text[:300]))
    p.route('**/map/m/**', lambda r: r.continue_() if any(k in r.request.url for k in ('/SW', 'cloak', 'index.json')) else r.abort())
    for z in ('sfx', 'bgm'): p.route(f'**/map/{z}/**', lambda r: r.abort())
    if old: p.route('**/animation/weapon_trial.mjs*', lambda r: r.fulfill(body=old, content_type='text/javascript'))
    p.add_init_script("window.RC_QA=true;Object.defineProperty(window,'__dbg',{configurable:true,set(d){Object.defineProperty(window,'__dbg',{value:d,writable:true,configurable:true});if(d?.renderer){d.renderer.render0=d.renderer.render.bind(d.renderer);d.renderer.render=()=>{};d.renderer.shadowMap.enabled=false}}})")
    look = {} if sex == 'm' else {'rc_look': base64.b64encode(json.dumps(dict(sex='f', hair=2, hairColor=7)).encode()).decode()}
    p.goto(url + 'privacy.html'); ev('d=>{for(const k in d)localStorage[k]=d[k]}', {**SAVE, **look})
    p.goto(url + f'index.html?go&q=low&mp=0&nopos&gt={hour}&wx=clear', wait_until='domcontentloaded')
    p.wait_for_function("()=>{const d=window.__dbg;if(!d?.manual||!d.heroRoot||!d.heroActs?.MH_A1||!d.heroActs?.MH_DRAW||!window.__inv?.arms||!__mpHost.weaponTrial||document.getElementById('load'))return false;d.manual(true);return true}", polling=300, timeout=480000)
    ev(KIT); tag = {'m': '男', 'f': '女'}[sex] + ('夜' if hour > 19 else '日')

    def pic(box=None):
        # 畫完同一格就取，隔一下畫布會被清掉
        im = Image.open(io.BytesIO(base64.b64decode(ev("()=>{const r=__dbg.renderer;r.render0(__dbg.scene,__dbg.camera);return r.domElement.toDataURL('image/jpeg',.9)}").split(',')[1])))
        return im.crop(box) if box else im
    if ev('__dbg.CCH.api.S.sex') != sex: check(f'{tag}：外觀', False, ev('__dbg.CCH.api.S.sex'))

    def arm(x, y):
        # 裝好兩把並等另一把真的能換（檔案、貼圖、手形都好了）。玩家剛裝上就換也是先等，這裡要量的是換手本身
        ev('([x,y])=>{wear(x,y);go(2)}', [x, y])
        for _ in range(200):
            if not ev("k=>k!=='sw'&&__mpHost.weaponTrial.waits?.(k)", y): return
            ev('go(2)'); p.wait_for_timeout(20)
        check(f'{tag}：{y} 一直沒準備好', False)

    def view(dist, side=.6): ev('([d,s])=>{const D=__dbg;D.cam.dist=d;D.cam.pitch=.12;D.cam.yaw=D.P.head+s;go(3)}', [dist, side])
    steady = {}
    for k in ('sw', 'gs', 'tw', 'bo', 'st'):
        ev('k=>wear(k,k==="sw"?"gs":"sw")', k)
        for _ in range(240):
            ev('go(4)'); s = ev('st()')      # 還沒載好時手上會留著上一把，要等它真的載好
            if s['p'] == 1 and (s['seen'] == 'sw') == (k == 'sw') and not ev("k=>k!=='sw'&&__mpHost.weaponTrial.waits?.(k)", k): ev('go(4)'); break
            p.wait_for_timeout(250)
        steady[k] = ev('st()')['seen']
    check(f'{tag}：五種武器各有自己的模型', len(set(steady.values())) == 5 and all(steady.values()), steady)
    if COST:
        # 手形只解一次：直接呼叫同一份程式量它本身的時間；再量換性別（身體換掉）後第一次拔、收、換手各一格最久多久
        r = ev('''async()=>{const G=await import(new URL('./dev/animation/weapon_trial.mjs',document.baseURI).href),d=__dbg,T=__mpHost.THREE,out={};wear('sw','gs');go(60);
          for(const k of['gs','tw','bo','st']){const g=G.gripStore(),t=[];for(let i=0;i<5;i++){g.dispose();const a=performance.now();g.get(T,d.heroRoot,d.CCH.api.S.sex,k);t.push(performance.now()-a)}t.sort((a,b)=>a-b);const q=g.get(T,d.heroRoot,d.CCH.api.S.sex,k).geometry;
            let own=0;const base=d.heroRoot.getObjectByName('Mesh_0').geometry;for(const n in q.attributes)if(q.attributes[n]!==base.attributes[n])own+=q.attributes[n].array.byteLength;if(q.index&&q.index!==base.index)own+=q.index.array.byteLength;out[k]={中位毫秒:+t[2].toFixed(1),最久毫秒:+t[4].toFixed(1),網格KB:Math.round(own/1024)};g.dispose()}return out}''')
        print(f'{tag}：解一次握拳手形', r, flush=True)
        for x, y in (('gs', 'tw'), ('sw', 'gs'), ('bo', 'st')):
            ev('([a,b])=>{wear(a,b);go(70)}', [x, y]); p.wait_for_timeout(1500); w = []
            for i in range(20): w.append(ev('()=>{const t=performance.now();go(1);return performance.now()-t}'))
            r = ev('''()=>{const a=[];tap('KeyX');for(let i=0;i<30;i++){const t=performance.now();go(1);a.push([performance.now()-t,st().hand])}return a}'''); at = next(i for i, q in enumerate(r) if q[1] == y); rest = sorted(q[0] for i, q in enumerate(r) if i != at)
            print(f'{tag}：{x}→{y} 先載好後：換手當格 {r[at][0]:.1f} 毫秒，其他格中位 {rest[14]:.1f}、最久 {rest[-1]:.1f}；裝上後 20 格內最久 {max(w):.1f}', flush=True)
        # 第一次畫到新的那把：著色器、貼圖都要在換手之前就準備好
        for x, y in (('sw', 'gs'), ('gs', 'tw'), ('tw', 'st'), ('st', 'bo'), ('gs', 'sw')):
            arm(x, y); ev('go(70)'); view(3.2)
            r = ev('''()=>{const R=__dbg.renderer,I=R.info,draw=()=>{const t=performance.now();R.render0(__dbg.scene,__dbg.camera);R.getContext().finish();return Math.round(performance.now()-t)},own=()=>{const s=new Set();__dbg.heroRoot.traverse(o=>{if(o.isMesh)for(const m of[o.material].flat())for(const v of Object.values(m))if(v?.isTexture)s.add(v)});return[...s].filter(t=>!R.properties.get(t).__webglTexture).length};
              draw();draw();const ms=[],n0=I.programs.length;let fresh=0,at=0;tap('KeyX');for(let i=0;i<12;i++){const h=st().hand;go(1);const now=st().hand!==h;if(now)at=i;const k=I.programs.length;if(now)fresh=own();ms.push(draw());if(now)fresh=[fresh,I.programs.length-k]}return{換手格:ms[at],其他格中位:ms.filter((_,i)=>i!==at).sort((a,b)=>a-b)[5],沒先傳的貼圖:fresh[0],當格才編的著色器:fresh[1]}}''')
            print(f'{tag}：{x}→{y} 畫面', r, flush=True); check(f'{tag}：{x}→{y} 換手那一格不必現傳貼圖、現編著色器', r['沒先傳的貼圖'] == 0 and r['當格才編的著色器'] <= 0, r)
        r = ev('''()=>{wear('gs','tw');go(70);__dbg.heroSet(__dbg.heroRoot);const a=[];for(let i=0;i<6;i++){const t=performance.now();go(1);a.push(+(performance.now()-t).toFixed(1))}
          const C=__dbg.CB;C.engagedT=0;C.lock=null;C.blade.p=0;C.blade.dir=0;go(5);const b=[];C.engagedT=1e4;__dbg.tryAttack();for(let i=0;i<40;i++){const t=performance.now();go(1);b.push(performance.now()-t)}return{換身體後六格:a,第一次拔武器最久:+Math.max(...b).toFixed(1),看得到:seen(),拔好:C.blade.p,記憶體MB:Math.round((performance.memory?.usedJSHeapSize||0)/1048576)}}''')
        print(f'{tag}：換身體後', r, flush=True); check(f'{tag}：換身體後第一次拔武器，手上完整一把', r['看得到'] == steady['gs'] and r['拔好'] == 1, r); check(f'{tag}：沒有頁面錯誤', not errs, errs); b.close(); return
    if DEEP:
        print(f'{tag}：身體', ev(DEPTH), flush=True); rows = []; hops = []; t0 = time.time()
        for k in steady if not only or 'sw-' in only else ():   # 不換手時本來就有多深，當比較的底
            for stowed in (0, 1):
                r = ev('''([k,s])=>{const C=__dbg.CB;wear(k,k==="sw"?"gs":"sw");__dbg.teleport(512,220);if(s){C.engagedT=0;C.lock=null;C.blade.p=0;C.blade.dir=0}go(s?20:70);const r=deep();r.span=span();return r}''', [k, stowed])
                print(f'{tag}：不換手 {k}{"收著" if stowed else "拿著"}', r, flush=True)
        for x, y in [(x, y) for x in steady for y in steady if x != y and (not only or f'{x}-{y}' in only or f'{x}-' in only)]:
            for how in ('站', '跑', '收'):
                arm(x, y)
                a = ev('''([x,y,how])=>{const C=__dbg.CB;wear(x,y);__dbg.teleport(512,220);const run=how==='跑',s=how==='收';if(s){C.engagedT=0;C.lock=null;C.blade.p=0;C.blade.dir=0;C.blade.idle=0}go(s?20:70);if(run)K('keydown','KeyW');go(run?25:1);const a=[];__dbg.heroRoot.updateMatrixWorld(true);reach();tap('KeyX');
                  for(let i=1;i<=(s?13:24);i++){const h=st().hand;go(1);a.push({i,p:+(C.blade.show??C.blade.p).toFixed(2),swap:st().hand!==h,...deep(),...reach()})}K('keyup','KeyW');go(5);return a}''', [x, y, how])
                w = max(a, key=lambda q: q['cm']); rows.append((w['cm'], x, y, how, w)); print(f'{tag}：{x}→{y}{how}', w, '超過 1 公分的格', [(q['i'], q['cm'], q.get('part'), q.get('arm')) for q in a if q['cm'] > 1], flush=True)
                at = next((q for q in a if q['swap']), a[0]); far = max(a, key=lambda q: q['手公分']); spin = max(a, key=lambda q: q['手度']); hops.append((at['手公分'], x + '→' + y + how))
                print(f"    換手那格手移 {at['手公分']} 公分、轉 {at['手度']} 度；全程最大 {far['手公分']} 公分（第 {far['i']} 格）、{spin['手度']} 度（第 {spin['i']} 格）", flush=True)
        rows.sort(reverse=True, key=lambda q: q[0]); print(f'{tag}：最深五個', [(q[1] + '→' + q[2] + q[3], q[0], q[4].get('part'), q[4].get('arm'), q[4]['i']) for q in rows[:5]], round(time.time() - t0), '秒', flush=True)
        check(f'{tag}：換手那一格兩手都順著走（不超過 20 公分）', all(h[0] <= 20 for h in hops), [h for h in hops if h[0] > 20])
        check(f'{tag}：沒有頁面錯誤', not errs, errs); b.close(); return
    pairs = [('gs', 'tw')] if old else [(x, y) for x in steady for y in steady if x != y] if RULE else []
    slow = []
    for x, y in pairs:
        for run_, stowed in ((0, 0), (1, 0), (0, 1)):
            arm(x, y)
            r = ev('''([x,y,run,stowed])=>{const C=__dbg.CB;wear(x,y);__dbg.teleport(512,220);if(stowed){C.engagedT=0;C.lock=null;C.blade.p=0;C.blade.dir=0;C.blade.idle=0}go(stowed?20:70);if(run)K('keydown','KeyW');go(run?25:1);const a=[st()],ms=[];tap('KeyX');
              for(let i=0;i<30;i++){const t=performance.now();go(1);ms.push(performance.now()-t);a.push(st())}K('keyup','KeyW');go(5);return{a:a.map(q=>[q.seen,+q.p.toFixed(2),q.hand]),ms}}''', [x, y, run_, stowed])
            seq = [q[0] for q in r['a']]; hands = [q[2] for q in r['a']]; at = hands.index(y) if y in hands else 99      # 程式換成哪一把，那一格畫面就要是哪一把
            good = at < 14 and all(q == steady[k] for q, k in zip(seq, hands)) and r['a'][-1][2] == y and r['a'][-1][1] == (0 if stowed else 1)
            slow.append((max(r['ms']), sorted(r['ms'])[15], x + y))
            if not good or old: check(f'{tag}：{x}→{y}{"跑步" if run_ else "收著" if stowed else ""} 每格剛好一套', good, r['a'])
    if RULE and not old: check(f'{tag}：五種武器兩兩互換 {len(pairs)} 組 × 站著、跑步、收在背上，每一格都剛好一套武器', not any('每格' in f and f.startswith(tag) for f in fails))
    slow.sort(reverse=True)
    if slow: print('換手那一格耗時（毫秒，最久、平常）', [(round(a, 1), round(m, 1), n) for a, m, n in slow[:5]], '中位', round(sorted(x[0] for x in slow)[len(slow) // 2], 1), flush=True)
    # 連續格圖：背後斜角，看得到背上也看得到手
    for x, y in ([('gs', 'tw')] if old else [('sw', 'gs'), ('gs', 'tw'), ('tw', 'bo'), ('bo', 'st'), ('st', 'sw')] if PIC else []):
        if only and f'{x}-{y}' not in only: continue
        arm(x, y); ev("([x,y])=>{wear(x,y);__dbg.teleport(512,220);go(70)}", [x, y]); view(3.2)
        cells = []; ev("tap('KeyX')")
        for i in range(24): ev('go(1)'); cells.append((pic((292, 112, 667, 487)).resize((250, 250)), ev('()=>({...st(),p:__dbg.CB.blade.show??__dbg.CB.blade.p})')))
        sheet = Image.new('RGB', (250 * 8, 250 * 3)); dr = ImageDraw.Draw(sheet)
        for i, (im, s) in enumerate(cells): sheet.paste(im, (i % 8 * 250, i // 8 * 250)); dr.text((i % 8 * 250 + 4, i // 8 * 250 + 3), f"{i + 1} {s['seen'].replace('trial-', '')} {s['p']:.2f}", fill='yellow', stroke_width=2, stroke_fill='black')
        sheet.save(shots / f'{"修前_" if old else ""}逐格_{tag}_{x}到{y}.jpg', quality=88)
    if old: b.close(); return
    # 遠中近
    if PIC and (not only or 'far' in only):
        sheet = Image.new('RGB', (384 * 5, 300 * 3 * 2))
        for j, k in enumerate(steady):
            ev('k=>{wear(k,k==="sw"?"gs":"sw");go(80)}', k)
            for back in (0, 1):
                if back: ev("()=>{const C=__dbg.CB;C.engagedT=0;C.lock=null;C.blade.p=0;C.blade.dir=0;go(30)}")
                for i, d in enumerate((2.6, 5, 12)): view(d); sheet.paste(pic((192, 45, 768, 495)).resize((384, 300)), (j * 384, (i + back * 3) * 300))
        sheet.save(shots / f'遠中近_{tag}.jpg', quality=88)
    if not RULE: check(f'{tag}：沒有頁面錯誤', not errs, errs); b.close(); return
    # 換到一半被打斷：第 4 格還沒過中點、第 14 格已經過了
    acts = {'倒下': ("__dbg.heroDie()", "()=>{const C=__dbg.CB;document.querySelectorAll('dialog[open]').forEach(d=>d.close());C.dead=false;C.hp=200;RC_MODAL=false;C.modalAtDeath=false}"),
            '換區': ("__dbg.teleport(560,240)", ''), '開視窗': ("window.dispatchEvent(new CustomEvent('rc:open-equip',{cancelable:true}))", "()=>K('keydown','Escape')"),
            '游泳': ("__dbg.P.swim=true", "()=>{__dbg.P.swim=false}"), '暈眩': ("__dbg.CB.stun=.5", ''), '換外觀': ("__dbg.heroSet(__dbg.heroRoot)", '')}
    for name, (act, undo) in acts.items():
        for wait in (4, 14):
            arm('gs', 'tw')
            r = ev('([a,w])=>{const C=__dbg.CB;wear("gs","tw");__dbg.teleport(512,220);C.stun=0;go(70);tap("KeyX");go(w);(0,eval)(a);const q=[];for(let i=0;i<40;i++){go(1);q.push(st())}return q}', [act, wait]); p.wait_for_timeout(150)
            if undo: ev(undo); p.wait_for_timeout(100)
            ev('()=>{__dbg.CB.engagedT=1e4;go(80)}'); s = ev('st()'); a = s['hand']; ev("()=>{tap('KeyX');go(40)}"); s2 = ev('st()')
            whole = all(q['seen'] in (steady['gs'], steady['tw']) for q in r) and r[-1]['p'] in (0, 1) and r[-1]['seen'] == steady[r[-1]['hand']]
            check(f'{tag}：換到第 {wait} 格{name}：停在完整的一把，之後照常能換', whole and s['p'] == 1 and s['seen'] == steady[a] and s2['hand'] != a and s2['seen'] == steady[s2['hand']], [r[0], r[-1], s, s2])
    # 出招間隔各算各的：突進斬收招後立刻換手，另一把的火球馬上放得出來；同一把還是要等
    arm('sw', 'gs'); r = ev("""()=>{const C=__dbg.CB;const reset=()=>{C.skCd={};C.gcd=0;C.mp=100;C.st=100;C.engagedT=60};wear('sw','gs');__dbg.teleport(512,220);reset();go(70);C.gcd=0;__dbg.trySkill('dash');while(C.cast)go(1);
      const left=C.gcd,same=__dbg.trySkill('fire')||!!C.cast;reset();C.gcd=0;go(60);__dbg.trySkill('dash');while(C.cast)go(1);tap('KeyX');go(2);__dbg.trySkill('fire');let n=0;while(!C.cast&&n++<60)go(1);const g=C.cast?.id,cd=C.skCd.dash;while(C.cast)go(1);
      return{left,same,n,g,cd,hand:st().hand}}""")
    check(f'{tag}：出招間隔不跨武器；換手途中按的技能拿好就放；原本那招的冷卻照算', r['left'] > .4 and not r['same'] and r['g'] == 'fire' and r['n'] < 24 and r['hand'] == 'gs' and r['cd'] > 2, r)
    # 沒有對應武器：每一招劍技都寫原因，法術照用
    arm('sw', 'st'); r = ev("()=>{wear('sw','st');go(70);tap('KeyX');go(40);localStorage.setItem('rc_hotbar2_qa',localStorage.getItem('rc_hotbar_qa'));tap('KeyX');go(40);tap('KeyX');go(40);return[...document.querySelectorAll('#skBar .sk[data-k]')].map(e=>[e.dataset.k,e.classList.contains('need'),e.title])}")
    sword = {'cleave', 'dash', 'quake', 'flurry', 'pierce', 'kick', 'judge', 'reap', 'blade'}
    check(f'{tag}：拿法杖時九招劍技變灰並寫「需要單手劍」，八招法術與防身照用', len(r) == 17 and all(n == (k in sword) and ('需要單手劍' in t) == n for k, n, t in r), r)
    check(f'{tag}：沒有頁面錯誤', not errs, errs); b.close()


with sync_playwright() as pw:
    for x in sexes[:1] if old else sexes: run(pw, x, 12 if x == 'm' else 22)
http.shutdown()
sys.exit('沒過：' + '、'.join(fails) if fails else 0)
