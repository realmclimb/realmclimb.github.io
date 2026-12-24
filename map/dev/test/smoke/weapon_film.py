"""換武器修前修後短片：真遊戲極致畫質、同一機位、同一串按鍵，左修前右修後。
在儲存庫根目錄執行（先接上 map/m、assets）：
  python3 map/dev/test/smoke/weapon_film.py 暫存目錄 old|new 時刻 [最多跑幾秒]   先拍畫格；中斷或時間到再跑一次，會從沒拍的接著拍，全拍完結束碼 0
  python3 map/dev/test/smoke/weapon_film.py 暫存目錄 join 輸出.mp4              兩邊都拍完後合成
old＝OLD 這個提交的程式（模型、動作資料用同一份）。正常速度整段一次，再把每次換手放慢成四分之一。"""
import base64, io, json, re, subprocess, sys, threading, time
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from PIL import Image, ImageDraw, ImageFont
from smoke import ROOT, Local, sync_playwright

OLD = '63376a34'
ORDER = ['sw', 'gs', 'tw', 'bo', 'st', 'sw']
GAP, SWAP = 54, 26   # 每次換手隔幾格、放慢的那段幾格（60 格一秒）
out, mode = Path(sys.argv[1]), sys.argv[2]
total = GAP * (len(ORDER) - 1) + 12
slow = [i for k in range(len(ORDER) - 1) for i in range(12 + GAP * k, 12 + GAP * k + SWAP)]   # 第 12＋54k 格按下切換鍵
need = sorted(set(range(0, total, 2)) | set(slow))

if mode == 'join':
    font = lambda n: ImageFont.truetype(subprocess.check_output(['fc-match', '-f', '%{file}', 'Noto Sans CJK TC:bold'], text=True), n)
    f, g = font(30), font(22); tmp = out / 'both'; tmp.mkdir(exist_ok=True); n = 0
    def frame(i, text):
        global n
        im = Image.new('RGB', (1280, 720))
        for x, k, t in ((0, 'old', '修前'), (640, 'new', '修後')):
            im.paste(Image.open(out / k / f'{i:04d}.jpg'), (x, 0)); d = ImageDraw.Draw(im)
            d.text((x + 18, 14), t, font=f, fill='white', stroke_width=3, stroke_fill='black')
        d.text((18, 680), text, font=g, fill='white', stroke_width=2, stroke_fill='black'); d.line((640, 0, 640, 720), fill='black', width=2); im.save(tmp / f'{n:05d}.jpg', quality=93); n += 1
    names = dict(sw='單手劍', gs='雙手劍', tw='雙刀', bo='弓', st='法杖')
    pair = lambda i: (lambda k: names[ORDER[k]] + ' → ' + names[ORDER[k + 1]])(max(0, min(len(ORDER) - 2, (i - 12) // GAP)))
    for i in range(0, total, 2): frame(i, '正常速度　' + pair(i))
    for i in slow:
        for _ in range(2): frame(i, '慢動作（四分之一速度）　' + pair(i))
    subprocess.check_call(['ffmpeg', '-v', 'error', '-y', '-framerate', '30', '-i', str(tmp / '%05d.jpg'), '-c:v', 'libx264', '-crf', '19', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', sys.argv[3]])
    for p in tmp.iterdir(): p.unlink()
    tmp.rmdir(); print(n, '格', n / 30, '秒'); sys.exit()

hour = float(sys.argv[3]); most = float(sys.argv[4]) if len(sys.argv) > 4 else 1e9
shots = out / mode; shots.mkdir(parents=True, exist_ok=True)
left = [i for i in need if not (shots / f'{i:04d}.jpg').exists()]
if not left: sys.exit(0)
git = lambda p: subprocess.check_output(['git', 'show', f'{OLD}:{p}'], cwd=ROOT)
page_html = (git('map/index.html').decode() if mode == 'old' else (ROOT / 'map/index.html').read_text())
assert page_html.count('window.__dbg=') >= 1
page_html = page_html.replace('window.__dbg=', "window.LIVEDRAW=()=>{if(Q.post&&post){post.draw(scene,camera,QN,sun,CLOUDB,window.RC_WEATHER,guard?.current);return QN+' 後製'}renderer.render(scene,camera);return QN+' 無後製'};window.__dbg=", 1)
changed = subprocess.check_output(['git', 'diff', '--name-only', OLD, '--', 'map/dev/animation', 'map/dev/game', 'map/dev/combat', 'map/mp'], cwd=ROOT, text=True).split()
SAVE = {k: v if isinstance(v, str) else json.dumps(v, ensure_ascii=False) for k, v in json.loads((Path(__file__).parent / 'weapon_save.json').read_text()).items()}
http = ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))); threading.Thread(target=http.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{http.server_port}/map/'
JS = '''()=>{const d=__dbg,C=d.CB,R=d.renderer,draw=R.render.bind(R);R.render=()=>{};
 for(const m of d.MOBS){m.X=m.hx=1100;m.Y=m.hy=1000}d.teleport(512,220);C.hp=200;
 window.go=n=>{for(let i=0;i<n;i++)d.frame(1,1/60)};window.key=c=>{for(const t of['keydown','keyup'])document.body.dispatchEvent(new KeyboardEvent(t,{code:c,key:'x',bubbles:true,cancelable:true}))};
 window.hand=()=>__inv.arms.kind();
 window.wear=(a,b)=>{const L=__inv.arms;if(L.on)L.toggle();L.put(1,'');if(L.kind()!==a)L.put(0,a);if(b)L.put(1,b);C.engagedT=1e4;C.st=100};
 // 換完就把下一把放進另一格，連續換五次不中斷；手上那把不動
 window.next=k=>{const L=__inv.arms;L.put(L.on?0:1,k)};
 window.snap=()=>{const c=d.camera,o=c.clone(),t=d.hero.position.clone();t.y+=.8;const T=__mpHost.THREE,f=new T.Vector3(Math.sin(2.45),.16,Math.cos(2.45)).applyQuaternion(d.hero.quaternion).normalize();R.setPixelRatio(1);R.setSize(640,720,false);c.position.copy(t).addScaledVector(f,3);c.fov=44;c.near=.05;c.aspect=640/720;c.lookAt(t);c.updateProjectionMatrix();c.updateMatrixWorld(true);d.scene.updateMatrixWorld(true);R.render=draw;const m=LIVEDRAW();const s=R.domElement.toDataURL('image/jpeg',.94);R.render=()=>{};c.copy(o);c.updateProjectionMatrix();return[m,s.split(',')[1]]}}'''
t0 = time.time()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--mute-audio', '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=127.0.0.1', '--js-flags=--max-old-space-size=1800'])
    p = b.new_context(viewport=dict(width=640, height=720)).new_page(); p.set_default_timeout(600000); errs = []; p.on('pageerror', lambda e: errs.append(str(e)[:200]))
    p.route('**/map/m/**', lambda r: r.continue_() if any(k in r.request.url for k in ('/SW', 'cloak', 'index.json')) else r.abort())
    for z in ('sfx', 'bgm'): p.route(f'**/map/{z}/**', lambda r: r.abort())
    if mode == 'old':
        for f in changed:
            if f.endswith('.mjs') or f.endswith('.js'):
                try: body = git(f)
                except subprocess.CalledProcessError: continue
                p.route(re.compile(re.escape('/' + f) + r'(\?|$)'), lambda r, body=body: r.fulfill(body=body, content_type='text/javascript; charset=utf-8'))
    p.route('**/map/index.html*', lambda r: r.fulfill(body=page_html, content_type='text/html; charset=utf-8'))
    p.add_init_script('window.RC_QA=true')
    p.goto(base + 'privacy.html'); p.evaluate('d=>{for(const k in d)localStorage[k]=d[k]}', SAVE)
    p.goto(base + f'index.html?go&q=extreme&mp=0&nopos&gt={hour}&wx=clear', wait_until='domcontentloaded')
    p.wait_for_function("()=>{const d=window.__dbg;if(!d?.manual)return false;d.manual(true);return d.heroRoot&&d.heroActs?.MH_DRAW&&window.__inv?.arms&&__mpHost.weaponTrial&&!document.getElementById('load')}", polling=400, timeout=600000)
    p.evaluate(JS)
    for k in dict.fromkeys(ORDER):   # 五把都先載好、手形先解好，拍的時候才不會等
        p.evaluate("k=>wear(k,k==='sw'?'gs':'sw')", k); w = time.time()
        while time.time() - w < 90:
            if p.evaluate("k=>{go(4);const T=__mpHost.weaponTrial;return hand()===k&&__dbg.CB.blade.p===1&&T.choice===(k==='sw'?'':k)&&!!__dbg.CB.weaponFX===(k!=='sw')&&!(k!=='sw'&&T.waits?.(k))}", k): break
            p.wait_for_timeout(200)
    print('載好', round(time.time() - t0), '秒', errs[:2], flush=True)
    p.evaluate("([a,b])=>{wear(a,b);__dbg.teleport(512,220);__dbg.P.head=__dbg.cam.yaw=2.2;go(90)}", ORDER[:2]); done = 0; mark = time.time()
    for i in range(total):
        k, r = divmod(i - 12, GAP)
        if i >= 12 and r == 0 and k < len(ORDER) - 1:
            if p.evaluate('hand()') != ORDER[k]: sys.exit(f'第 {i} 格手上不是 {ORDER[k]}')
            p.evaluate("()=>key('KeyX')")
        p.evaluate('go(1)')
        if i >= 12 and r == SWAP + 6 and k + 2 < len(ORDER):
            p.evaluate('k=>next(k)', ORDER[k + 2])
            for _ in range(100):      # 等另一把備好；等的時候畫面時間不走
                if not p.evaluate("k=>k!=='sw'&&!!__mpHost.weaponTrial.waits?.(k)", ORDER[k + 2]): break
                p.evaluate('go(1)'); p.wait_for_timeout(30)
        if i in need and not (shots / f'{i:04d}.jpg').exists():
            if time.time() - t0 > most: print('時間到，還剩', sum(not (shots / f'{j:04d}.jpg').exists() for j in need)); b.close(); sys.exit(9)
            m, d = p.evaluate('snap()'); (shots / f'{i:04d}.jpg').write_bytes(base64.b64decode(d)); done += 1
            if done in (1, 10, 50): print(m, done, '張，平均', round((time.time() - mark) / done, 1), '秒一張', errs[:2], flush=True)
    b.close()
http.shutdown(); print('拍完', mode, errs[:3])
