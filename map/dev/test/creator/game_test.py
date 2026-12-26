"""完整遊戲頁走一遍創角：排版（四種大小）、每一頁、復原比較光線表情、名字檢查與登記、進遊戲、別人看到的樣子。
真的 index.html、cc.js、mp.js；本機假登入，模型貼圖換小圖省記憶體。
儲存庫根目錄：WS_PATH=<ws> python3 map/dev/test/creator/game_test.py 輸出資料夾 [look act enter]（先接好 map/m、assets、map/bgm）"""
import base64, io, json, os, subprocess, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
MP = Path(__file__).resolve().parents[1] / 'mp'
sys.path[:0] = [str(MP), str(MP.parent / 'smoke')]
import smoke
from relay_port import relay_port
from playwright.sync_api import sync_playwright
from PIL import Image
TINY = {}
for s, f in (('.jpg', 'JPEG'), ('.png', 'PNG')):
    o = io.BytesIO(); Image.new('RGB', (4, 4), (150, 140, 120)).save(o, f); TINY[s] = o.getvalue()
OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True); part = sys.argv[2:] or ['look', 'act', 'enter', 'remote', 'frame', 'skin']; fails, errs = [], []
def ck(n, g, i=''):
    print('通過' if g else '不過', n, '' if g else str(i)[:500], flush=True)
    if not g: fails.append(n)
LAY = '''()=>{const b=[],R=e=>e.getBoundingClientRect(),v=e=>e.getClientRects().length,W=innerWidth,HH=innerHeight,U=ccUI;
 for(const e of U.querySelectorAll('.ttl,.tools,.bar,#ccPanel,footer,#ccRail button'))if(v(e)){const r=R(e);if(r.left<-1||r.top<-1||r.right>W+1||r.bottom>HH+1)b.push('出框 '+(e.id||e.className||e.textContent))}
 for(const e of U.querySelectorAll('button,label,h3,output,.sub,.nt,dd'))if(v(e)&&!e.closest('.cards,#ccRail')&&e.scrollWidth>e.clientWidth+1)b.push('文字超出 '+e.textContent.slice(0,12));
 for(const e of U.querySelectorAll('.cards b'))if(v(e)&&e.scrollWidth>e.clientWidth)b.push('圖卡名稱被切 '+e.textContent);
 for(const e of U.querySelectorAll('.cards .none'))if(v(e))b.push('沒有圖卡 '+e.nextSibling.textContent);
 if(ccPage.scrollWidth>ccPage.clientWidth+1)b.push('頁面橫向超出');const t=R(U.querySelector('.tools')),l=R(U.querySelector('.ttl'));if(l.right>t.left)b.push('標題壓到工具');
 if(R(ccPanel).left<W/2)b.push('預覽不到一半');return {b,scroll:ccPage.scrollHeight-ccPage.clientHeight}}'''
PAGES = [('體型', 0, ''), ('臉型', 1, ''), ('眼睛', 2, 'eyes:eye'), ('眉毛', 2, 'eyes:brow'), ('鼻子', 3, 'nose:nose'), ('嘴巴', 3, 'nose:mouth'), ('耳朵', 3, 'nose:ear'), ('髮型', 4, 'hair:style'), ('髮色', 4, 'hair:color'), ('膚色', 5, 'skin:skin'), ('記號', 5, 'skin:mark'), ('鬍子或眼妝', 5, 'skin:x'), ('名字', 6, '')]
NAMES = '''window.__names={calls:[],on:true,used:new Set(['米朵','阿澈'])};const __nm=(fn,a)=>{const N=window.__names;N.calls.push([fn,a.p_name]);if(!N.on)return {error:{code:'08006'}};const t=N.used.has(a.p_name);return {data:t?{state:'taken',free:a.p_more.filter(x=>!N.used.has(x))}:{state:'free'}}};
'''
def client(r):
    t = (MP / 'fake_client.js').read_text(); a = 'async rpc(name, args) {'; assert a in t
    r.fulfill(body=NAMES + t.replace(a, a + " if(name.startsWith('name_'))return __nm(name,args);"), content_type='application/javascript')
class Deploy(smoke.Local):
    """照正式站的做法回檔：網址帶 rcv-雜湊~ 的，只有 _redirects 真的有那個資料夾的規則才轉到原檔，沒有就回首頁 html（狀態一樣是 200）"""
    RULE = {l.split('rcv-')[0] for l in (Path(smoke.ROOT) / 'map/_redirects').read_text(encoding='utf-8').splitlines() if 'rcv-:hash~*' in l}
    def do_GET(self):
        path = self.path.split('?')[0]
        if '/rcv-' in path:
            d, f = path.rsplit('/rcv-', 1); base = '/map' if d.startswith('/map/') else ''; d = d.removeprefix(base) + '/'   # 正式站的根目錄就是 map/，js/ 另外放在根目錄
            self.path = base + d + f.split('~', 1)[1] if d in self.RULE else '/map/index.html'
        elif path == '/map/index.html':
            h = (Path(smoke.ROOT) / 'map/index.html').read_text(encoding='utf-8').replace('const rcPages=', 'const rcPages=true||', 1).encode()
            self.send_response(200); self.send_header('Content-Type', 'text/html; charset=utf-8'); self.send_header('Content-Length', str(len(h))); self.end_headers(); self.wfile.write(h); return
        super().do_GET()
log = OUT / 'server.log'; srv = subprocess.Popen(['node', str(MP / 'fake_server.mjs'), '0'], stdout=open(log, 'w'), stderr=subprocess.STDOUT); PORT = relay_port(srv, log); bot = None
try:
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Deploy if 'deploy' in part else smoke.Local, directory=str(smoke.ROOT))) as hs, sync_playwright() as pw:
        threading.Thread(target=hs.serve_forever, daemon=True).start()
        b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--mute-audio', '--js-flags=--max-old-space-size=1400'])
        p = b.new_context(viewport=dict(zip(('width', 'height'), map(int, os.getenv('VIEW', '1366x768').split('x'))))).new_page(); p.set_default_timeout(90000)
        p.on('pageerror', lambda e: errs.append((e.stack or str(e))[:400])); p.on('console', lambda m: errs.append(m.text[:300]) if any(x in m.text for x in ('fail', '失敗')) and not any(x in m.text for x in ('net::', '環境音', 'Failed to fetch', '載入逾時')) else None)
        def tiny(r):
            s = Path(r.request.url.split('?')[0]).suffix
            r.fulfill(body=TINY[s], content_type='image/' + ('jpeg' if s == '.jpg' else 'png')) if s in TINY else r.continue_()
        if not os.getenv('FULL'): [p.route(g, tiny) for g in ('**/map/m/**', '**/_rc/*/m/**')]
        for z in ('sfx', 'bgm'): p.route(f'**/map/{z}/**', lambda r: r.abort())
        p.route(lambda u: '127.0.0.1' not in u, lambda r: r.abort()); p.route('**/test/fake-supabase/client.js', client)
        REMOTE = part == ['remote']
        if REMOTE: p.add_init_script("if(!localStorage['v020/rc_name']){localStorage['realm.saveGeneration']='20';const c=btoa(JSON.stringify({v:2,sex:'f',hid:10,face:3,eye:7,eyeColor:'#3c6e8f',brow:10,browColor:'#30509e',mouth:2,makeup:7,earSize:1.35,skin:'#e0a983',hairColorP:'#30509e',hairG:1,hairC2:'#86ccff',hairGP:.52,hairGS:.55,height:1,head:1,shoulder:1}));localStorage['v020/rc_name']='本人';localStorage['v020/rc_cid']='ctest';localStorage['v020/rc_look']=c}")
        p.goto(f'http://127.0.0.1:{hs.server_port}/map/index.html?{"go&nopos" if REMOTE else "cc"}&q={os.getenv("Q", "low")}&mp=1&gt=11&wx=clear&relay=ws://127.0.0.1:{PORT}/room/realmclimb-08&sbfake=http://127.0.0.1:{PORT}', wait_until='domcontentloaded')
        ev = p.evaluate
        if part == ['remote']:
            # 別人看到的樣子：同一份外觀碼，自己由 cc.js 畫、分身由 avatar_parts.mjs 畫，兩邊要一樣
            p.wait_for_function("()=>window.__mpRoom&&window.__dbg?.CCH?.api?.C&&!document.getElementById('load')&&Number.isInteger(window.__mobSync?.version)", polling=1000, timeout=420000); print('進場', flush=True)
            k = ev('JSON.parse(atob(localStorage.rc_look))'); x, y, z = ev('[__dbg.P.X,__dbg.P.Y,__dbg.P.y]')
            bot = subprocess.Popen(['node', str(MP / 'bot.mjs'), f'ws://127.0.0.1:{PORT}/room/realmclimb-08', '分身', ev('localStorage.rc_look')], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, text=True)
            bot.stdin.write(json.dumps({'mv': ev('__mobSync.version'), 'lv': 3, 's': [x + 1.3, y, z, 0, 'Idle', 0, 1, 0, 0]}) + '\n'); bot.stdin.flush()
            for n in range(12):
                if ev('[...RCMP.remotes.values()].some(r=>r.cc)'): break
                p.wait_for_timeout(8000); print('等分身', ev("[RCMP.dbg().connected,RCMP.dbg().building,RCMP.dbg().queue,RCMP.dbg().remotes,__mpRoom.peerId]"), flush=True)
            l = ev('[...RCMP.remotes.values()][0].cc.look'); ck('別人身上的欄位一樣', all(l.get(a) == v for a, v in k.items()), {a: [l.get(a), v] for a, v in k.items() if l.get(a) != v})
            q = ev('(()=>{const r=[...RCMP.remotes.values()][0];return [r.x,r.y,r.h,r.root.visible,...r.root.position.toArray(),...__dbg.hero.position.toArray()]})()'); print('位置', q)
            ev("()=>{const P=__dbg.P;P.head=Math.PI;__dbg.shot={p:[P.X+.65,P.Y-3.6,P.y+1.3],t:[P.X+.65,P.Y,P.y+1.05],fov:32}}"); p.wait_for_timeout(9000); p.screenshot(path=str(OUT / '自己和別人眼中.jpg'), type='jpeg', quality=90)
            ck('沒有程式錯誤', not errs, errs[:4]); raise SystemExit(bool(fails))
        READY = "()=>!!(window.__dbg?.CCM&&!ccUI.hidden&&(!document.getElementById('load')||document.getElementById('load').classList.contains('out')))"
        for n in range(45):
            p.wait_for_timeout(8000)
            if ev(READY): break
            if n % 3 == 2: print('等', ev("()=>[document.getElementById('load')?.className,document.getElementById('lmsg')?.textContent,!!window.__dbg,!!window.__dbg?.CCH,!!window.__dbg?.CCM,ccUI.hidden,document.body.className,document.getElementById('ttl')?.hidden]"), errs[:3], flush=True)
        else: raise SystemExit('創角沒有就緒')
        print('創角就緒', flush=True)
        ev("()=>{window.D=__dbg.CCM.ui.dev;window.idle=async()=>{while(!D.idle)await new Promise(r=>setTimeout(r,30));for(let i=0;i<2;i++)await new Promise(r=>requestAnimationFrame(r))};window.C=__dbg.CCH.api;const R=__dbg.renderer,real=R.render;window.draw=on=>{R.render=on?real:()=>{}};window.go=async(i,s)=>{if(s){const [a,b]=s.split(':');D.subs[a]=b==='x'?D.S.sex==='m'?'beard':'makeup':b}D.open(i);ccRail.children[i].click();D.render();await idle()}}")
        p.wait_for_timeout(1500); ev('idle()')
        # 雲端只有軟體繪圖，一格要一秒：不拍照時不畫，鏡頭才走得完
        def shot(n):
            ev('draw(false)'); p.wait_for_timeout(1600); ev('draw(true)'); p.wait_for_timeout(900); p.screenshot(path=str(OUT / (n + '.jpg')), type='jpeg', quality=88); ev('draw(false)')
        ck('第一張臉是女生預設臉', ev("C.S.sex==='f'&&C.C.hairDone===2"), ev('[C.S.sex,C.C.hairDone]'))
        ev('draw(false)')
        if 'look' in part:
            for w, h in [x for x in [(1366, 768), (1920, 1080), (2560, 1440), (1280, 720)] if str(x[0]) in os.getenv('SIZES', '1366 1920 2560 1280')]:
                p.set_viewport_size(dict(width=w, height=h)); p.wait_for_timeout(400)
                for sex, i in ((('f', 1), ('m', 5)) if w == 1366 else (('f', 2),)):
                    ev("async([s,i])=>{await D.set(D.preset(s,i));await D.set({hairG:true,browLink:false});await idle()}", [sex, i])
                    for n, k, s in PAGES:
                        ev('([i,s])=>go(i,s)', [k, s]); p.wait_for_timeout(120); q = ev(LAY)
                        ck(f'{w}x{h} {sex} {n}' + (f"（要捲 {q['scroll']}）" if q['scroll'] > 0 else ''), not q['b'], q['b'])
                        if n in (('眼睛', '耳朵', '髮型', '髮色', '名字') if w == 1366 and sex == 'f' else ('體型', '鬍子或眼妝') if w == 1366 else ('髮色',)): shot(f'{w}_{sex}_{n}')
            p.set_viewport_size(dict(width=1366, height=768)); p.wait_for_timeout(300)
        if 'deploy' in part:
            seen = {}
            for sex in 'fm':
                ev("async s=>{await D.set(D.preset(s,0));await idle()}", sex)
                for n, k, s in PAGES:
                    ev('([i,s])=>go(i,s)', [k, s])
                    for u in ev("[...ccUI.querySelectorAll('.cards .p')].map(e=>getComputedStyle(e).backgroundImage.slice(5,-2))"): seen.setdefault(u, n)
            bad = ev("async us=>{const o=[];for(const u of us){const r=await fetch(u),b=await r.blob();let w=0;try{w=(await createImageBitmap(b)).width}catch{}if(w<400||!/\\/cc\\/cards\\/rcv-[0-9a-f]{10}~/.test(u))o.push([u,r.status,b.type,w])}return o}", list(seen))
            ck(f'部署後的網址，{len(seen)} 張圖卡都真的解得出圖', len(seen) == 18 and not bad, [len(seen), bad[:3]]); css = ev("getComputedStyle(ccPanel).position"); ck('部署後介面樣式也讀到', css == 'absolute', css); ev("go(4,'hair:style')"); shot('部署_髮型')
        if {'frame', 'dbg', 'music'} & set(part):
            # 每一款髮型 × 高矮 × 頭大小：全身、看臉，頭髮上緣和左右、腳底離可用範圍都要留 6% 以上（實際畫出來的像素）
            ev('''()=>{window.edge=async()=>{const v=D.view,g=D.goal;let last=0;for(let i=0;i<400;i++){await new Promise(r=>requestAnimationFrame(r));const c=__dbg.camera.position,P=__dbg.P,r=Math.hypot(c.x-P.X+600,c.y-P.y-v.y,c.z-550+P.Y);if(i>5&&Math.abs(v.yaw-g.yaw)<.003&&Math.abs(r-v.d)<.01&&Math.abs(v.d-last)<.002)break;last=v.d}
              const T=__dbg.gfx.THREE,h=__dbg.hero,b=[1e4,1e4,-1e4,-1e4],p=new T.Vector3(),cam=__dbg.camera;h.updateMatrixWorld(true);cam.updateMatrixWorld();
              h.traverse(o=>{if(!o.isMesh||!o.visible||!o.geometry.attributes.position)return;const P=o.geometry.attributes.position,n=Math.max(1,P.count>>12);for(let i=0;i<P.count;i+=n){p.fromBufferAttribute(P,i);if(o.isSkinnedMesh)o.boneTransform(i,p);p.applyMatrix4(o.matrixWorld).project(cam);const x=(p.x+1)/2*innerWidth,y=(1-p.y)/2*innerHeight;if(y<innerHeight){b[0]=Math.min(b[0],x);b[2]=Math.max(b[2],x)}b[1]=Math.min(b[1],y);b[3]=Math.max(b[3],y)}});
              const W=ccPanel.getBoundingClientRect().left;return {left:b[0]/W,top:b[1]/innerHeight,right:1-b[2]/W,bottom:1-b[3]/innerHeight}}}''')
            for w, h in [x for x in [(1366, 768), (1024, 768), (1920, 1080)] if str(x[0]) in os.getenv('SIZES', '1366 1024 1920')] if 'frame' in part else []:
                p.set_viewport_size(dict(width=w, height=h)); p.wait_for_timeout(500); worst = {}
                for sex in os.getenv('SEX', 'fm'):   # 記憶體不夠時分兩次跑：SEX=f、SEX=m
                    for hair in ev(f"D.list('hair','{sex}').map(e=>e[0])"):
                        for ht, hd in ((0, 0), (50, 50)) if w == 1366 else ((0, 0),):
                            ev("async([s,h,a,b])=>{await D.set({...D.BASE(s),hair:h,height:a,head:b})}", [sex, hair, ht, hd])
                            for n, i in (('全身', 0), ('看臉', 1)):
                                q = ev("async i=>{ccRail.children[i].click();await idle();return edge()}", i); m = min(q['top'], q['left'], q['right'], q['bottom'] if n == '全身' else 1)
                                if m < worst.get(n, (9,))[0]: worst[n] = (round(m, 3), sex, hair, ht, {k: round(v, 3) for k, v in q.items()})
                                if m < .06: ck(f'{w} {sex}{hair} 身高{ht} {n}', False, q)
                for n in worst: ck(f'{w}x{h} {n} 每款髮型四邊都留 6%', worst[n][0] >= .06, ''); print('  最緊', n, worst[n])
        if 'dbg' in part:
            for i in (0, 1):
                for a in (0, 50): print(i, a, ev("async([i,a])=>{await D.set({...D.BASE('m'),height:a,head:a});ccRail.children[i].click();await idle();const e=await edge(),c=__dbg.camera.position,P=__dbg.P,g=__dbg.gridH(c.x+600,550-c.z);return [e,D.view,{real:Math.hypot(c.x-P.X+600,c.y-P.y-D.view.y,c.z-550+P.Y),pitch:__dbg.cam.pitch,over:c.y-g,cdist:__dbg.cam.dist}]}", [i, a]))
        if 'frame' in part or 'music' in part:
            p.set_viewport_size(dict(width=1024, height=768)); p.wait_for_timeout(500); r = ev("(()=>{const R=e=>e.getBoundingClientRect(),hit=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom,m=R(bMus),t=R(ccUI.querySelector('.bar')),h=R(mpHud);return [hit(m,t),hit(h,t),hit(m,h),m.toJSON(),t.toJSON()]})()"); ck('1024×768 音樂鈕、連線狀態沒有壓到工具列', not any(r[:3]), r); shot('音樂鈕_1024')
            for s, h, k in (('m', 25, 0), ('m', 25, 1), ('f', 11, 0), ('f', 11, 1)): ev("async([s,h,i])=>{await D.set({...D.BASE(s),hair:h});ccRail.children[i].click();await idle();await edge()}", [s, h, k]); shot(f'取景_{s}{h}_{k}')
        if 'act' in part:
            ev("async()=>{await D.set(D.preset('f',0));await go(0)}")
            for m in ('dusk', 'night', 'fire', 'day'):
                p.click(f'#ccUI [data-g=mood] [data-v={m}]'); p.wait_for_timeout(5000); shot('光線_' + m)
            ck('光線切回白天', abs(ev('__gameTime.weight')) < .02, ev('__gameTime.weight'))
            for f in ('smile', 'angry'):
                p.click(f'#ccUI [data-g=feel] [data-v={f}]'); p.click('#ccUI [data-g=shot] [data-v=face]'); ev('idle()'); p.wait_for_timeout(1500); shot('表情_' + f)
            ck('表情不進存檔', 'browTilt' not in ev('JSON.parse(atob(__dbg.CCH.code()))') and ev('D.S.mouth') == 1)
            p.click('#ccUI [data-g=feel] [data-v=calm]'); ev('idle()')
            ev("go(4,'hair:style')"); y0 = ev('__dbg.cam.dist'); p.click('#ccUI [data-g=hair] [data-v="12"]'); ev('idle()'); ck('換髮型', ev('C.C.hairDone') == 12)
            p.click('#ccUI .tools button >> text=復原'); ev('idle()'); ck('復原', ev('C.C.hairDone') == 2); p.keyboard.press('Control+y'); ev('idle()'); ck('重做', ev('C.C.hairDone') == 12)
            # 款數不寫死、選一款連動多項：臨時在引擎加一款眼型和連動，介面要自己長出來，復原一次全部回去
            r = ev('''async()=>{await D.set(D.preset('f',0));__dbg.CCM.ui.dev.mark();const X=__dbg.CCH,n0=D.list('eye','f').length,b={...D.S},at=D.at;X.FACE.eye.f.unshift([3000,'測試眼']);X.FACE.eye.n++;X.FIMG.eye[3000]=X.FIMG.eye[1];X.LINK.eye={3000:{brow:3,nose:4,mouth:3}};
              await go(2,'eyes:eye');const e=ccUI.querySelector('[data-g=eye] [data-v="3000"]'),first=ccUI.querySelector('[data-g=eye] button')===e;e.click();await idle();const s=[D.S.eye,D.S.brow,D.S.nose,D.S.mouth],one=D.at-at;ccUI.querySelector('.tools button').click();await idle();const back=['eye','brow','nose','mouth'].every(k=>D.S[k]===b[k]);
              X.FACE.eye.f.shift();delete X.LINK.eye;D.render();return {more:first&&n0,s,one,back}}''')
            ck('加一款眼型自己出現在最前面、連動眉鼻嘴、復原一次全回去', r['more'] and r['s'] == [3000, 3, 4, 3] and r['one'] == 1 and r['back'], r)
            ev("go(4,'hair:color')"); p.click('#ccUI .pairs button >> nth=0'); ev('idle()'); a = ev('C.S.hairColorP'); p.click('#ccUI [data-g=hairC] button >> nth=15'); ev('idle()'); ck('漸層髮根換色真的變', a != ev('C.S.hairColorP') and ev('C.S.hairG') == 1); p.wait_for_timeout(1200); shot('漸層')
            ev('draw(true)'); p.click('#ccUI .tools button >> text=比較'); p.wait_for_function('()=>!ccPair.hidden', timeout=120000); p.wait_for_timeout(500); shot('比較')
            ck('比較兩張不同', ev("(()=>{const i=ccPair.querySelectorAll('img');return i[0].src.length>5000&&i[0].src!==i[1].src})()")); p.keyboard.press('Escape'); ev('idle()'); ck('比較完角色是現在的樣子', ev("C.S.hairG===1&&ccPair.hidden"))
            ev("go(3,'nose:ear')"); r = p.locator('#ccPage input[type=range]').first; r.focus(); [p.keyboard.press('ArrowRight') for _ in range(5)]; ev('idle()'); ck('鍵盤調滑桿，靠近中間不會卡住', ev('D.S.ear') == 5 and ev('C.S.earSize') > 1, ev('D.S.ear'))
            p.wait_for_timeout(4000); ck('看耳朵時轉到側面', abs(ev('D.view.yaw') - 1.02) < .02, ev('D.view.yaw')); shot('耳朵')
            y = ev('__dbg.cam.yaw'); p.mouse.move(300, 400); p.mouse.down(); p.mouse.move(420, 400, steps=4); p.mouse.up(); p.wait_for_timeout(1500); ck('拖曳轉動', abs(ev('__dbg.cam.yaw') - y) > .3, [y, ev('__dbg.cam.yaw')])
            ev('go(0)'); p.wait_for_timeout(2500); d = ev('__dbg.cam.dist'); p.mouse.wheel(0, -900); p.wait_for_timeout(600); [p.mouse.wheel(0, -120) for _ in range(6)]; p.wait_for_timeout(1500); ck('滾輪拉近', ev('__dbg.cam.dist') < d - 1, [d, ev('__dbg.cam.dist')])
            # 站定後鏡頭不能跟著呼吸抖
            ev("go(2,'eyes:eye')"); p.wait_for_timeout(6000); q = ev("async()=>{const o=[];for(let i=0;i<20;i++){await new Promise(r=>requestAnimationFrame(r));o.push([__dbg.cam.dist,__dbg.cam.yaw,__dbg.cam.pitch,C.S.eye])}return o.map((x,i)=>i?Math.hypot(x[0]-o[i-1][0],x[1]-o[i-1][1],x[2]-o[i-1][2]):0)}"); ck('鏡頭靜止', max(q) < .002, max(q))
            sex = ev("(async()=>{document.querySelector('#ccRail button').click();document.querySelector('#ccUI [data-g=sex] [data-v=m]').click();await idle();await new Promise(r=>setTimeout(r,800));return [C.S.sex,__dbg.heroRoot===__dbg.CCH.root(),C.C.hairDone]})()"); ck('換男生，身體換好', sex == ['m', True, 1], sex)
            for i in range(6): p.click('#ccRand')
            ev('idle()'); ck('連按隨機後仍一致', ev("C.C.hairDone===D.S.hair&&C.S.face===D.S.face")); p.wait_for_timeout(500); shot('隨機')
        if 'enter' in part:
            ev("async()=>{await D.set(D.preset('f',7));await D.set({ear:20});await go(6)}"); f = p.locator('#ccName')
            for n, w in [('', '名字會顯示'), ('甲', '太短'), ('一二三四五六七八九十一二三', '現在是 13'), ('甲 乙', '空格'), ('<b>', '不能用'), ('1234', '全部都是數字'), ('伊蓮', '遊戲人物'), ('登界小編', '遊戲人物'), ('ＡＢ', '可以用')]:
                f.fill(n); p.wait_for_timeout(700); t = p.inner_text('#ccNameMsg'); ck(f'名字「{n}」', w in t, t)
            f.fill('米朵'); p.wait_for_function("()=>ccNameMsg.textContent.includes('已經有人用了')"); shot('名字_重複'); ck('建議名字', ev("ccNameMsg.querySelectorAll('button').length") == 3)
            p.click('#ccNameMsg button'); p.wait_for_function("()=>ccNameMsg.textContent.includes('可以用')"); ck('點建議就換上', f.input_value() == '小米朵', f.input_value())
            f.focus(); ev("()=>{ccName.dispatchEvent(new CompositionEvent('compositionstart'));ccName.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true}))}"); p.wait_for_timeout(500); ck('選字中的 Enter 不送出', ev('!ccSure.open')); ev("ccName.dispatchEvent(new CompositionEvent('compositionend'))"); p.wait_for_timeout(700)
            p.keyboard.press('Enter'); p.wait_for_timeout(500); ck('按 Enter 只移到按鈕', ev("document.activeElement.id==='ccNext'&&!ccSure.open")); ev('draw(true)'); p.click('#ccNext'); p.wait_for_function('()=>ccSure.open'); shot('最後確認')
            ev("__names.used.add('小米朵')"); want = ev('D.S'); p.click('#ccGo'); p.wait_for_function("()=>ccNameMsg.textContent.includes('已經有人用了')", timeout=200000); ck('按下建立那一刻被搶走：留在創角、沒有存檔', ev("!localStorage.rc_cid&&!!__dbg.CCM&&!ccUI.inert"))
            f.fill('星夜小米'); p.wait_for_function("()=>ccNameMsg.textContent.includes('可以用')"); p.click('#ccNext'); p.wait_for_function('()=>ccSure.open'); p.click('#ccGo'); p.wait_for_function("()=>!document.body.classList.contains('ccm')&&localStorage.rc_cid", timeout=200000); p.wait_for_timeout(1500); shot('進遊戲')
            k = ev('JSON.parse(atob(localStorage.rc_look))'); print('外觀碼', ev('localStorage.rc_look.length'), json.dumps(k, ensure_ascii=False)); ck('存檔欄位', k['v'] == 2 and k['hid'] == 10 and k['earSize'] == 1.14 and str(k['hairColorP']).startswith('#') and 'hair' not in k and 'bust' not in k, k)
            ck('名字已登記', ev("__names.calls.filter(c=>c[0]==='name_claim').at(-1)[1]") == '星夜小米'); ck('鏡頭還原', ev('Math.abs(__dbg.CCM===null&&__mpHost.camera?.fov-55||0)<.1'))
        ck('沒有程式錯誤', not errs, errs[:4]); b.close()
finally:
    if bot: bot.kill()
    srv.kill()
print('不過', len(fails), fails); sys.exit(bool(fails))
