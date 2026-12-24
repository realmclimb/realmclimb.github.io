"""切換鈕等待提示（按了換手、另一把還沒備妥時圖示閃，不出文字）：極致畫質短片，加五個畫質檔 × 白天夜晚的亮、暗對照。
儲存庫根目錄執行（先接上 map/m、assets）：
  python3 map/dev/test/smoke/weapon_wait.py 目錄 shoot [最多秒數]   先拍對照圖再拍短片畫格；時間到再跑一次會接著拍，全拍完結束碼 0
  python3 map/dev/test/smoke/weapon_wait.py 目錄 join 輸出.mp4      合成短片與對照圖
等待長度固定 WAIT 格（實際 12～39 格，看機器），用假的「還沒備妥」撐出來；其他都是遊戲自己跑。閃的時間軸照畫格走，不受拍攝快慢影響。"""
import io, json, re, subprocess, sys, threading, time
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from PIL import Image, ImageDraw, ImageFont
from smoke import ROOT, Local, sync_playwright

out, mode = Path(sys.argv[1]), sys.argv[2]; out.mkdir(parents=True, exist_ok=True)
PRESS, WAIT, TOTAL = 12, 30, 84
JOBS = [('day', i) for i in range(0, TOTAL, 2)] + [('night', i) for i in range(0, TOTAL, 2)] + [('day', i) for i in range(1, TOTAL, 2)]
HOUR = dict(day=12, night=22); NAME = dict(low='低', mid='中', high='高', ultra='超高', extreme='極致')
font = lambda n: ImageFont.truetype(subprocess.check_output(['fc-match', '-f', '%{file}', 'Noto Sans CJK TC:bold'], text=True), n)

if mode == 'join':
    box = json.loads((out / 'box.json').read_text()); x, y, w, h = [round(v) for v in box]; tmp = out / 'both'; tmp.mkdir(exist_ok=True); n = 0; f, g = font(28), font(20)
    def put(kind, i, text, times=1):
        global n
        im = Image.open(out / f'{kind}_{i:03d}.jpg').convert('RGB'); d = ImageDraw.Draw(im); big = im.crop((x - 6, y - 6, x + w + 6, y + h + 6)).resize(((w + 12) * 4, (h + 12) * 4), Image.LANCZOS)
        im.paste(big, (40, 270)); d.rectangle((40, 270, 40 + big.width, 270 + big.height), outline='white', width=2); d.text((44, 274 + big.height), '切換鈕放大四倍', font=g, fill='white', stroke_width=2, stroke_fill='black')
        d.text((420, 24), text, font=f, fill='white', stroke_width=3, stroke_fill='black')
        for _ in range(times): im.save(tmp / f'{n:05d}.jpg', quality=93); n += 1
    for kind, t in (('day', '白天'), ('night', '夜晚')):
        for _ in range(2):
            for i in range(0, TOTAL, 2): put(kind, i, f'{t}・正常速度')
    odd = all((out / f'day_{i:03d}.jpg').exists() for i in range(TOTAL))
    for i in range(0, TOTAL, 1 if odd else 2): put('day', i, '白天・慢動作（四分之一速度）', 2 if odd else 4)
    subprocess.check_call(['ffmpeg', '-v', 'error', '-y', '-framerate', '30', '-i', str(tmp / '%05d.jpg'), '-c:v', 'libx264', '-crf', '19', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', sys.argv[3]])
    for p in tmp.iterdir(): p.unlink()
    tmp.rmdir(); print(n, '格', round(n / 30, 1), '秒')
    sheet = Image.new('RGB', (1500, 5 * 200 + 10), '#222'); d = ImageDraw.Draw(sheet)
    for r, q in enumerate(NAME):
        for c, (t, s) in enumerate((a, b) for a in HOUR for b in ('亮', '暗')):
            sheet.paste(Image.open(out / f'tier_{q}_{t}_{s}.png').convert('RGB').resize((370, 185), Image.LANCZOS), (5 + c * 374, 5 + r * 200)); d.text((12 + c * 374, 8 + r * 200), f"{NAME[q]}・{'白天' if t == 'day' else '夜晚'}・{s}", font=g, fill='white', stroke_width=2, stroke_fill='black')
    sheet.save(str(Path(sys.argv[3]).with_suffix('')) + '_五檔日夜.jpg', quality=92); sys.exit()

most = float(sys.argv[3]) if len(sys.argv) > 3 else 1e9; t0 = time.time()
html = (ROOT / 'map/index.html').read_text().replace('window.__dbg=', "window.LIVEDRAW=()=>{if(Q.post&&post)post.draw(scene,camera,QN,sun,CLOUDB,window.RC_WEATHER,guard?.current);else renderer.render(scene,camera);return QN};window.__dbg=", 1)
SAVE = {k: v if isinstance(v, str) else json.dumps(v, ensure_ascii=False) for k, v in json.loads((Path(__file__).parent / 'weapon_save.json').read_text()).items()}
http = ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))); threading.Thread(target=http.serve_forever, daemon=True).start(); base = f'http://127.0.0.1:{http.server_port}/map/'
KEEP = re.compile(r'/m/(SW[0-9]|cloak|index\.json|ktx/|low/)')   # 只載需要的：背景大模型會把分頁撐到被系統殺掉
JS = '''()=>{const d=__dbg,C=d.CB,R=d.renderer,draw=R.render0,W=__mpHost.weaponTrial,real=W.waits.bind(W);window.hold=0;W.waits=(k,h)=>window.hold>0||real(k,h);
 for(const m of d.MOBS){m.X=m.hx=1100;m.Y=m.hy=1000}d.teleport(512,220);C.hp=200;for(const e of document.querySelectorAll('#rcChat,.rcq-track'))e.style.display='none';
 R.render=()=>{};window.go=n=>{for(let i=0;i<n;i++){d.frame(1,1/60);if(hold)hold--}};
 window.key=c=>{for(const t of['keydown','keyup'])document.body.dispatchEvent(new KeyboardEvent(t,{code:c,key:'x',bubbles:true,cancelable:true}))};
 window.wear=(a,b)=>{const L=__inv.arms;if(L.on)L.toggle();L.put(1,'');if(L.kind()!==a)L.put(0,a);L.put(1,b);C.engagedT=1e4;C.st=100};
 // 閃爍照遊戲畫格走：ms＝按下後過了多久
 window.beat=ms=>{for(const a of document.querySelector('#wpSwap').getAnimations({subtree:true})){a.pause();a.currentTime=ms}};
 window.paint=()=>{d.scene.updateMatrixWorld(true);R.render=draw;const q=LIVEDRAW();R.render=()=>{};return q}}'''
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--mute-audio', '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=127.0.0.1', '--js-flags=--max-old-space-size=1400'])
    p = b.new_context(viewport=dict(width=1280, height=720)).new_page(); p.set_default_timeout(600000); ev = p.evaluate; errs = []; p.on('pageerror', lambda e: errs.append(str(e)[:200]))
    p.route('**/map/m/**', lambda r: r.continue_() if KEEP.search(r.request.url) else r.abort())
    for z in ('sfx', 'bgm'): p.route(f'**/map/{z}/**', lambda r: r.abort())
    p.route('**/map/index.html*', lambda r: r.fulfill(body=html, content_type='text/html; charset=utf-8')); p.add_init_script("window.RC_QA=true;Object.defineProperty(window,'__dbg',{configurable:true,set(d){Object.defineProperty(window,'__dbg',{value:d,writable:true,configurable:true});if(d?.renderer){d.renderer.render0=d.renderer.render.bind(d.renderer);d.renderer.render=()=>{};}}})")   # 載入期間不畫
    p.goto(base + 'privacy.html'); ev('d=>{for(const k in d)localStorage[k]=d[k]}', SAVE)
    p.goto(base + 'index.html?go&q=low&mp=0&nopos&gt=12&wx=clear', wait_until='domcontentloaded')
    p.wait_for_function("()=>{const d=window.__dbg;if(!d?.manual)return false;d.manual(true);return d.heroRoot&&d.heroActs?.MH_DRAW&&window.__inv?.arms&&__mpHost.weaponTrial&&window.__gameTime&&!document.getElementById('load')}", polling=400)
    ev(JS); ev("()=>wear('sw','tw')")
    for _ in range(300):
        if ev("()=>{go(2);return __dbg.CB.blade.p===1&&!__mpHost.weaponTrial.waits('tw')}"): break
        p.wait_for_timeout(100)
    print('載好', round(time.time() - t0), '秒', errs[:2], flush=True)

    def ready(t):
        ev("h=>{__gameTime.fix(h);wear('sw','tw');hold=0;__dbg.teleport(512,220);__dbg.P.head=__dbg.cam.yaw=2.2;__dbg.cam.dist=4.2;__dbg.cam.pitch=.14;go(90)}", HOUR[t])
    def shot(kw): ev('paint()'); return p.screenshot(**kw)
    r = ev("()=>{const r=document.querySelector('#wpSwap').getBoundingClientRect();return[r.x,r.y,r.width,r.height]}"); (out / 'box.json').write_text(json.dumps(r))
    def light(png):   # 圖示區（不含按鍵、名字）的平均亮度 0～255
        im = Image.open(io.BytesIO(png)).convert('L').crop((round(.45 * r[2]), 5, round(r[2] - 5), round(r[3] - 22))); return round(sum(im.getdata()) / (im.width * im.height))
    for q in NAME:
        for t in HOUR:
            if all((out / f'tier_{q}_{t}_{s}.png').exists() for s in '亮暗'): continue
            ev("q=>document.querySelector(`#qSel button[data-q=${q}]`).onclick()", q); ready(t); ev("()=>{const s=document.querySelector('#skBar .hbMain .sk[data-k]');__dbg.CB.skCd[s.dataset.k]=3;hold=9999;key('KeyX');go(2)}")
            got = {}
            for s, ms in (('亮', 100), ('暗', 300)):
                ev('m=>beat(m)', ms); png = shot(dict(clip=dict(x=r[0] - 8, y=r[1] - 8, width=210, height=105))); (out / f'tier_{q}_{t}_{s}.png').write_bytes(png)
                im = Image.open(io.BytesIO(png)); c = io.BytesIO(); im.crop((8, 8, 8 + round(r[2]), 8 + round(r[3]))).save(c, 'png'); got[s] = light(c.getvalue())
            on, words = ev("()=>[document.querySelector('#wpSwap').classList.contains('wait'),document.body.innerText.match(/備妥|載入中|就換/g)]"); ev("()=>{hold=0;go(60)}")
            print('對照', q, ev('__dbg.quality'), t, '圖示區亮度', got, '相差', got['亮'] - got['暗'], '等待中有閃' if on else '沒閃', '畫面文字', words, flush=True)
    ev("()=>document.querySelector('#qSel button[data-q=extreme]').onclick()"); done, mark = 0, time.time()
    for kind, odd in (('day', 0), ('night', 0), ('day', 1)):
        need = [i for t, i in JOBS if t == kind and i % 2 == odd and not (out / f'{kind}_{i:03d}.jpg').exists()]
        if not need: continue
        ready(kind)
        for i in range(max(need) + 1):
            if i == PRESS: ev("n=>{hold=n;key('KeyX')}", WAIT)
            ev('go(1)'); ev('m=>beat(m)', max(0, i - PRESS) * 1000 / 60)
            if i in need:
                if time.time() - t0 > most: print('時間到', done, '張'); b.close(); sys.exit(9)
                shot(dict(path=str(out / f'{kind}_{i:03d}.jpg'), type='jpeg', quality=92)); done += 1
                if done in (1, 10, 60): print(done, '張，平均', round((time.time() - mark) / done, 1), '秒', errs[:2], flush=True)
        print(kind, odd, '拍完，手上', ev('__inv.arms.kind()'), flush=True)
    b.close()
http.shutdown(); print('全拍完', errs[:3])
