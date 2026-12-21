"""12-21 晝夜系統預覽版：真實地圖截圖、關閉時與原版比對、加速一輪影片、效能。依賴同 smoke.py（Playwright、Chromium、three@0.128.0）。
在儲存庫根目錄執行（瀏覽器指令請包 flock /tmp/rc_browser.lock 排隊）：
  python3 map/dev/test/perf/daynight_live.py shots 輸出目錄      城鎮、野外各黎明／正午／黃昏／夜晚 8 張（?daynight=1&gt=時刻）
  python3 map/dev/test/perf/daynight_live.py off 輸出目錄 原版.html  沒帶參數的頁面 vs 原版頁面（同地點同鏡頭），印出像素差
  python3 map/dev/test/perf/daynight_live.py video 輸出目錄        加速跑完一輪的影格（再用 ffmpeg 合成）
  python3 map/dev/test/perf/daynight_live.py perf               同一地點：關閉／白天／夜晚各量一次每幀耗時（含繪製）
  python3 map/dev/test/perf/daynight_live.py perf_ab            同一頁交錯量：白天／夜晚 × 點光源開／關
主控台出現新的錯誤（pageerror 或 console.error，扣掉本機缺檔的 404）就失敗。"""
import json
import os
import sys
import threading
import time
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'smoke'))
from smoke import ROOT, Local, scripts  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

TOWN = (548, 252, 120)    # 艾柏城廣場（街燈、營火、郵管站、費瑞商會）
FIELD = (440, 540, 50)    # 薩洛坡（草原、樹林、遠方熄燈之塔）
START = """()=>{if(!window.__dbg?.manual)return false;__dbg.manual(true)
 return !!__dbg.heroActs?.Idle&&!document.querySelector('#load')}"""
INIT = """()=>{
 window.d=__dbg
 // 只跳過換點後的鏡頭追趕；取樣幀用完整場景
 window.adv=(n,dt=1/30)=>{const r=d.renderer,draw=r.render;r.render=()=>{};try{for(let i=0;i<n;i++)d.frame(1,dt)}finally{r.render=draw}}
 // 教學提示框會擋住畫面（跟晝夜無關），截圖時藏起來
 const st=document.createElement('style');st.textContent='.rc-tut{display:none!important}';document.head.append(st)
}"""
# 野外放一隻灰狼在主角前方（看夜晚時怪物清不清楚）；站著不追人
WOLF = """()=>{
 const m=d.MOBS.find(m=>m.sp==='wolf'&&!m.hide&&m.g);if(!m)return null
 const a=d.cam.yaw,P=d.P
 m.X=P.X+Math.sin(a)*7+Math.cos(a)*2.5;m.Y=P.Y+Math.cos(a)*7-Math.sin(a)*2.5
 m.head=a+Math.PI-.5;m.g.visible=true;if(m.cb){m.cb.agg=false;m.cb.st='idle';m.cb.hp=m.cb.max||m.cb.hp}
 m.hx=m.X;m.hy=m.Y
 return [m.sp,Math.round(m.X),Math.round(m.Y)]}"""
SITE = """([q,x,y,yaw,pitch,dist,hour])=>{
 if(q!==d.quality)document.querySelector('#qSel [data-q='+q+']').click()
 d.setTide?.('mid',true)
 if(x!=null)d.teleport(x,y)
 d.cam.dist=dist;d.cam.yaw=d.P.head=yaw*Math.PI/180;d.cam.pitch=pitch
 if(hour!=null)__gameTime.fix(hour)
 adv(60)
 const g=window.__gameTime
 return g?{phase:g.phase,name:g.name,clock:g.clock,night:g.night,source:g.source,weight:g.weight,held:g.held}:null}"""


def launch(pw):
    exe = which('chromium') or '/usr/bin/google-chrome'
    return pw.chromium.launch(executable_path=exe, args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'])


def open_page(browser, port, query, page_name='index.html'):
    page = browser.new_page(viewport={'width': 960, 'height': 540})
    files = scripts()
    for src in files:
        page.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    page.route('https://accounts.google.com/**', lambda r: r.fulfill(body='', content_type='text/javascript'))
    errors = []
    page.on('pageerror', lambda e: errors.append('pageerror ' + str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and '404' not in m.text else None)
    page.goto(f'http://127.0.0.1:{port}/map/{page_name}?go&q=low&mp=0&wx=clear{query}', wait_until='domcontentloaded', timeout=240000)
    page.wait_for_function(START, timeout=600000, polling=1000)
    page.evaluate(INIT)
    return page, errors


def settle(page):
    # 近景模型與貼圖是逐步載入的：多畫幾格、等一下再拍
    for _ in range(3):
        page.wait_for_timeout(1200)
        page.evaluate('()=>{adv(10);d.frame(1,1/30)}')


def shots(browser, port, out):
    page, errors = open_page(browser, port, '&daynight=1&gt=12')
    # 校時：解除固定時刻後，遊戲時間要用伺服器回應（本機伺服器的 Date 標頭）校正過的時間，相位跟這台電腦算的一致
    live = page.evaluate('()=>{__gameTime.fix(null);adv(1);const g=__gameTime;const r=[g.source,g.offset,g.phase,g.clock,g.night];__gameTime.fix(12);adv(1);return r}')
    minute = (time.time() * 1000 % 7200000) / 60000
    want = 'night' if minute < 15 or minute >= 105 else 'dawn' if minute < 22 else 'day' if minute < 98 else 'dusk'
    print('校時', live, '這台電腦算的週期內分鐘', round(minute, 2), want, flush=True)
    assert live[0] == 'http' and abs(live[1]) < 3000 and (live[2] == want or abs(minute % 1) < 0.05), live
    # 先在城裡多畫一陣子，讓近景高模、人物都載入（第一張不會拍到空城）
    page.evaluate(SITE, ['high', *TOWN, 0.12, 7, 12])
    for _ in range(10):
        page.wait_for_timeout(1500)
        page.evaluate('()=>{adv(10);d.frame(1,1/30)}')
    plan = []
    for place, (x, y, yaw), pitch, dist in (('城鎮', TOWN, 0.12, 7), ('野外', FIELD, 0.14, 7.5)):
        for label, hour in (('1_黎明', 5.9), ('2_正午', 12), ('3_黃昏', 18.1), ('4_夜晚', 0)):
            plan.append((f'{place}_{label}', 'high', x, y, yaw, pitch, dist, hour))
    for name, q, x, y, yaw, pitch, dist, hour in plan:
        info = page.evaluate(SITE, [q, x, y, yaw, pitch, dist, hour])
        if name.startswith('野外'):
            info['wolf'] = page.evaluate(WOLF)
        settle(page)
        page.screenshot(path=str(out / (name + '.jpg')), quality=92)
        print(name, json.dumps(info, ensure_ascii=False), flush=True)
        assert info and info['weight'] == 1 and not info['held'], info
        assert info['source'] == 'fixed'
    page.close()
    return errors


def off(browser, port, out, orig):
    """同地點同鏡頭：原版頁面兩次（雜訊底線）、新版沒帶參數一次，比像素差。"""
    from PIL import Image, ImageChops
    imgs = {}
    for tag, name in (('orig_a', orig), ('new', 'index.html'), ('orig_b', orig)):
        page, errors = open_page(browser, port, '', name)
        page.evaluate(SITE, ['high', *TOWN, 0.16, 7.5, None])
        settle(page)
        has = page.evaluate('()=>[typeof window.__gameTime,document.querySelectorAll("script").length]')
        page.screenshot(path=str(out / (f'off_{tag}.png')))
        imgs[tag] = Image.open(out / f'off_{tag}.png').convert('RGB')
        print(tag, has, errors[:5], flush=True)
        if tag == 'new':
            assert has[0] == 'undefined', '沒帶參數時不能有 __gameTime'
            assert not errors, errors
        page.close()

    def diff(a, b):
        d = ImageChops.difference(imgs[a], imgs[b]).convert('L')
        h = d.histogram()
        n = sum(h)
        big = sum(h[16:]) / n
        mean = sum(i * c for i, c in enumerate(h)) / n
        return round(mean, 3), round(big * 100, 3)
    base, new = diff('orig_a', 'orig_b'), diff('orig_a', 'new')
    print('原版 vs 原版（雜訊）平均差、差>16 的像素%', base)
    print('原版 vs 新版（沒帶參數）平均差、差>16 的像素%', new)
    ImageChops.difference(imgs['orig_a'], imgs['new']).point(lambda v: min(255, v * 8)).save(out / 'off_diff_x8.png')
    return new, base


def video(browser, port, out, seconds=36, fps=20):
    """從夜晚後段開始加速跑完一整輪（現實 2 小時 → seconds 秒），鏡頭在廣場慢慢左右轉。
    直接讀畫布（比整頁截圖快很多），右上角另外印遊戲時刻與時段；介面與名牌看截圖。"""
    import base64
    import io
    from PIL import Image, ImageDraw, ImageFont
    font = None
    for idx in range(6):
        try:
            f = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', 26, index=idx)
            if 'TC' in ' '.join(f.getname()):
                font = f
                break
        except OSError:
            break
    font = font or ImageFont.load_default()
    page, errors = open_page(browser, port, '&daynight=1&gt=4')
    page.evaluate(SITE, ['high', *TOWN, 0.13, 7.5, 4])
    settle(page)
    frames = seconds * fps
    t0 = time.time()
    for i in range(frames):
        minute = (8 + 120 * i / frames) % 120  # 由週期第 8 分鐘（夜晚後段）開始，跑完一整輪
        url, clock, name = page.evaluate("""([m,i,n])=>{__gameTime.fix(__gameTime.at(m*60000).hour)  // 錨點是 2 小時的整數倍，週期內分鐘直接換算
          d.cam.yaw=d.P.head=(120+28*Math.sin(i/n*Math.PI*2))*Math.PI/180
          adv(1,1/20);d.frame(1,1/20)
          return [d.renderer.domElement.toDataURL('image/jpeg',.92),__gameTime.clock,__gameTime.name]}""", [minute, i, frames])
        im = Image.open(io.BytesIO(base64.b64decode(url.split(',', 1)[1]))).convert('RGB').resize((960, 540))
        g = ImageDraw.Draw(im, 'RGBA')
        text = f'遊戲時刻 {clock}　{name}'
        sub = '現實 2 小時一輪，影片加速 200 倍'
        g.rounded_rectangle((16, 14, 330, 92), 10, fill=(10, 14, 24, 150))
        g.text((30, 20), text, font=font, fill=(255, 255, 255))
        g.text((30, 58), sub, font=font.font_variant(size=18) if hasattr(font, 'font_variant') else font, fill=(255, 233, 168))
        im.save(out / f'f{i:04d}.jpg', quality=90)
        if i % 60 == 0:
            print(i, round(time.time() - t0), clock, name, flush=True)
    page.close()
    return errors


def perf(browser, port):
    """每幀耗時（含繪製、gl.finish）。同一頁面依序：晝夜關閉的頁面、白天、夜晚。"""
    res = {}
    for tag, query, hour in (('關閉', '', None), ('白天', '&daynight=1&gt=12', 12), ('夜晚', '&daynight=1&gt=0', 0)):
        page, errors = open_page(browser, port, query)
        page.evaluate(SITE, ['high', *TOWN, 0.16, 7.5, hour])
        settle(page)
        ms = page.evaluate("""()=>{const gl=d.renderer.getContext(),a=[]
          for(let i=0;i<5;i++){d.frame(1,1/30);gl.finish()}
          for(let i=0;i<40;i++){const t=performance.now();d.frame(1,1/30);gl.finish();a.push(performance.now()-t)}
          a.sort((x,y)=>x-y);return [a[10],a[20],a[30]]}""")
        res[tag] = [round(v, 1) for v in ms]
        print(tag, '每幀毫秒（25%／中位數／75%）', res[tag], errors[:3], flush=True)
        page.close()
    return res


def perf_ab(browser, port):
    """同一頁交錯量（減少機器負載起伏的影響）：白天／夜晚 × 點光源開／關，每輪 30 幀、共 5 輪，取中位數。"""
    from statistics import median
    page, errors = open_page(browser, port, '&daynight=1&gt=12')
    page.evaluate(SITE, ['high', *TOWN, 0.16, 7.5, 12])
    settle(page)
    page.evaluate("""()=>{window.PL=d.scene.children.filter(o=>o.isPointLight)
      // 兩種燈光數量的著色器都先編好，量的時候不含編譯
      for(const v of [false,true]){for(const l of PL)l.visible=v;d.frame(1,1/30);d.renderer.getContext().finish()}}""")
    res = {}
    for _ in range(5):
        for hour in (12, 0):
            for lights in (True, False):
                ms = page.evaluate("""([h,v])=>{__gameTime.fix(h);for(const l of PL)l.visible=v
                  const gl=d.renderer.getContext(),a=[]
                  for(let i=0;i<3;i++){d.frame(1,1/30);gl.finish()}
                  for(let i=0;i<30;i++){const t=performance.now();d.frame(1,1/30);gl.finish();a.push(performance.now()-t)}
                  a.sort((x,y)=>x-y);return a[15]}""", [hour, lights])
                res.setdefault(('白天' if hour == 12 else '夜晚', '點光源開' if lights else '點光源關'), []).append(ms)
    for k, v in res.items():
        print(k, '每幀中位數毫秒（5 輪）', [round(x, 1) for x in v], '→', round(median(v), 1), flush=True)
    page.close()
    return errors


if __name__ == '__main__':
    mode = sys.argv[1]
    out = Path(sys.argv[2]) if len(sys.argv) > 2 and mode != 'perf' else None
    if out:
        out.mkdir(exist_ok=True, parents=True)
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = launch(pw)
        port = server.server_port
        if mode == 'shots':
            errs = shots(browser, port, out)
        elif mode == 'off':
            off(browser, port, out, sys.argv[3])
            errs = []
        elif mode == 'video':
            errs = video(browser, port, out, int(os.getenv('SECONDS_', '36')), int(os.getenv('FPS', '20')))
        elif mode == 'perf':
            perf(browser, port)
            errs = []
        elif mode == 'perf_ab':
            errs = perf_ab(browser, port)
        browser.close()
        server.shutdown()
    if errs:
        print('主控台錯誤：', *errs[:20], sep='\n')
        sys.exit(1)
    print('完成')
