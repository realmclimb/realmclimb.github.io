"""12-21 晝夜系統預覽版：真實地圖截圖、關閉時與原版比對、加速一輪影片、效能。依賴同 smoke.py（Playwright、Chromium、three@0.128.0）。
在儲存庫根目錄執行（瀏覽器指令請包 flock /tmp/rc_browser.lock 排隊）：
  python3 map/dev/test/perf/daynight_live.py shots 輸出目錄      城鎮、野外各黎明／正午／黃昏／夜晚 8 張（?daynight=1&gt=時刻）
  python3 map/dev/test/perf/daynight_live.py off 輸出目錄 原版.html  關閉晝夜（daynight=0）的頁面 vs 原版頁面（同地點同鏡頭、凍結時鐘），印出像素差（要是 0）
  python3 map/dev/test/perf/daynight_live.py act2 輸出目錄         第二幕主線 05～09 關鍵場景的夜晚截圖（每個任務狀態開一頁）
  python3 map/dev/test/perf/daynight_live.py video 輸出目錄        加速跑完一輪的影格（30 fps；再用 ffmpeg -framerate 30 -i f%04d.jpg -c:v libx264 -preset veryfast 合成）
  python3 map/dev/test/perf/daynight_live.py perf               同一地點：關閉／白天／夜晚各量一次每幀耗時（含繪製）
  python3 map/dev/test/perf/daynight_live.py perf_ab            關閉頁 → 開啟頁（白天／夜晚交錯）→ 關閉頁，每幀中位數與 95 百分位（PERF_FRAMES 每輪幀數、PERF_JSON 存檔）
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


def open_page(browser, port, query, page_name='index.html', init=None):
    page = browser.new_page(viewport={'width': 960, 'height': 540})
    if init:
        page.add_init_script(init)
    files = scripts()
    for src in files:
        page.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    page.route('https://accounts.google.com/**', lambda r: r.fulfill(body='', content_type='text/javascript'))
    errors = []
    page.on('pageerror', lambda e: errors.append('pageerror ' + str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and '404' not in m.text else None)
    page.goto(f'http://127.0.0.1:{port}/map/{page_name}?go&q=low&mp=0&wx=clear{query}', wait_until='domcontentloaded', timeout=240000)
    if init and '__vt' in init:
        # 凍結時鐘時 Playwright 的 wait_for_function 輪詢會跟著停住，改由這邊每秒問一次
        for _ in range(600):
            if page.evaluate(START):
                break
            page.wait_for_timeout(1000)
        else:
            raise TimeoutError('凍結時鐘：10 分鐘內沒進到遊戲')
    else:
        page.wait_for_function(START, timeout=600000, polling=1000)
    page.evaluate(INIT)
    return page, errors


def warm(page, least=10, most=40, step=11):
    """先多畫一陣子，等右下「高畫質模型 n / 17」下載完（#rcHQ 不再顯示）才開拍，第一張不會拍到半載入的城。"""
    for i in range(most):
        page.wait_for_timeout(1500)
        page.evaluate(f'()=>{{adv({step - 1});d.frame(1,1/30)}}')
        if i + 1 >= least and not page.evaluate('()=>!!document.querySelector("#rcHQ.on")'):
            break
    print('暖機', i + 1, '輪，高畫質模型', page.evaluate('()=>document.querySelector("#rcHQ")?.textContent||""'), flush=True)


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
    warm(page)
    plan = []
    for place, (x, y, yaw), pitch, dist in (('城鎮', TOWN, 0.12, 7), ('野外', FIELD, 0.14, 7.5)):
        for label, hour in (('1_黎明', 6.2), ('2_正午', 12), ('3_黃昏', 18.0), ('4_夜晚', 0)):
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


# 關閉比對用的「凍結時鐘」：兩頁從開頁起時間都停在同一刻（performance.now、Date、requestAnimationFrame 的時間戳），
# Math.random 用同一個種子。這樣載入花多久都不影響畫面：自動迴圈每格 dt＝0（人物、動態解析度不會因載入時間不同而跑到不同狀態），
# 潮汐、血魔球液面、雲、燈火都停在同一個時間；拍照前兩頁同樣把時鐘撥到 FREEZE_AT、一格一格往前走。
# 只用在比對（兩頁套同一段），遊戲本身不受影響。
FREEZE = """(()=>{
 const EPOCH=Date.UTC(2026,11,21,4,0,0);let VT=0
 Object.defineProperty(window,'__vt',{get:()=>VT,set:v=>{VT=+v}})
 performance.now=()=>VT
 const RD=Date
 function FD(...a){if(!new.target)return new RD(EPOCH+VT).toString();return a.length?new RD(...a):new RD(EPOCH+VT)}
 FD.prototype=RD.prototype;FD.now=()=>EPOCH+VT;FD.UTC=RD.UTC;FD.parse=RD.parse;window.Date=FD
 const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=cb=>raf(()=>cb(VT))
 let s=0x2545F491;Math.random=()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}
 window.__seed=v=>{s=v|0}
})()"""
FREEZE_AT = 90000   # 拍照時刻（開頁後第 90 秒，兩頁相同）
OFF_FRAMES = 60 + 2 * 40 + 6   # 拍照前的總幀數（SITE 60＋暖機最多 40 輪×2＋再等 3 輪×2）
# 載入完之後、拍照前，兩頁把「載入過程中累積的狀態」放回同一個起點：亂數種子、NPC 待機動作的時間（依位置給固定偏移，
# 不靠載入先後）、五位走動 NPC 回到路線起點（站著、面向原本方向）、城外野獸回出生點站著。之後兩頁跑一模一樣的幀數。
RESET = """()=>{
 __seed(20261221)
 const rot={};for(const [n,,,r] of __npc.list)if(!(n in rot))rot[n]=r
 for(const w of __npc.walkers){const p=w.R.pts[0];w.X=w.m.X=p[0];w.Y=w.m.Y=p[1];w.i=0;w.st='wait';w.t=p[2];w.v=0;w.rot=rot[w.n]??w.rot
  w.mx.stopAllAction();w.acts.Idle.reset().setEffectiveWeight(1).play();w.cur='Idle'}
 // 同一款模型（市集攤販）兩處共用骨架時，誰最後更新就是誰的姿勢：更新順序依載入先後，這裡改成固定順序（依名字、座標）
 __npc.walkers.sort((a,b)=>a.n<b.n?-1:a.n>b.n?1:0)
 __npc.mix.sort((a,b)=>a.X-b.X||a.Y-b.Y)
 for(const n of __npc.mix)if(n.mx){const k=((n.X*7.31+n.Y*3.17)%3+3)%3;n.mx.setTime(k)}
 // 城外野獸（小地圖邊緣的紅點）：回到出生點、站著不動
 let mobs=0;for(const m of d.MOBS){if(m.hx==null||m.hide)continue;m.X=m.hx;m.Y=m.hy;m.st='idle';m.t=1e9;m.v1=0;m.back=0;m.wblk=0;m.restFor=0
  if(m.cb){m.cb.agg=false;m.cb.st='idle'}mobs++}
 return [__npc.walkers.length,__npc.mix.length,mobs]}"""
TICK = """async n=>{for(let i=0;i<n;i++){__vt+=1000/30;await new Promise(r=>requestAnimationFrame(()=>r()))}}"""


def off(browser, port, out, orig):
    """同地點同鏡頭：原版頁面兩次（雜訊底線）、新版關閉（daynight=0）一次，比像素差。兩頁都用凍結時鐘（FREEZE），差異要是 0。"""
    from PIL import Image, ImageChops
    imgs = {}
    for tag, name in (('orig_a', orig), ('new', 'index.html'), ('orig_b', orig)):
        page, errors = open_page(browser, port, '' if name != 'index.html' else '&daynight=0', name, init=FREEZE)
        page.set_default_timeout(300000)
        # 數幀數：等載入時畫了幾幀因頁而異，最後補到同樣的總數（著色器時間＝幀數×1/30 秒，兩頁要一樣）
        page.evaluate('()=>{window.__fc=0;const f=d.frame;d.frame=(n=1,dt)=>{__fc+=n;return f(n,dt)}}')
        page.evaluate(SITE, ['high', *TOWN, 0.16, 7.5, None])
        # 近景模型與貼圖逐步載入：時鐘停著，只用實際時間等（等高畫質模型下載完，再多等三輪）
        warm(page, step=2)
        for _ in range(3):
            page.wait_for_timeout(2000)
            page.evaluate('()=>adv(2)')
        t1 = time.time()
        used = page.evaluate(f'()=>{{const k={OFF_FRAMES}-__fc;if(k<0)throw Error("幀數超過 "+__fc);adv(k);return __fc}}')
        print('補幀', used, '→', OFF_FRAMES, round(time.time() - t1, 1), '秒', flush=True)
        reset = page.evaluate(RESET)
        page.evaluate(f'()=>{{__vt={FREEZE_AT}}}')
        page.evaluate('()=>{adv(60);d.frame(1,1/30)}')
        page.evaluate(TICK, 20)
        has = page.evaluate('()=>[typeof window.__gameTime,document.querySelectorAll("script").length,d.renderer.getPixelRatio(),d.quality,performance.now()]')
        page.screenshot(path=str(out / (f'off_{tag}.png')), animations='disabled', caret='hide')
        imgs[tag] = Image.open(out / f'off_{tag}.png').convert('RGB')
        print(tag, has, '重設', reset, '幀數', used, errors[:5], flush=True)
        if tag == 'new':
            assert has[0] == 'undefined', '沒帶參數時不能有 __gameTime'
            assert not errors, errors
        page.close()

    def diff(a, b):
        d = ImageChops.difference(imgs[a], imgs[b])
        h = d.convert('L').histogram()
        n = sum(h)
        changed = sum(h[1:])
        return {'不同的像素': changed, '比例%': round(changed / n * 100, 4), '最大差': max(v for band in d.getextrema() for v in band)}
    base, new = diff('orig_a', 'orig_b'), diff('orig_a', 'new')
    print('原版 vs 原版（雜訊底線）', base)
    print('原版 vs 新版（沒帶參數）', new)
    ImageChops.difference(imgs['orig_a'], imgs['new']).point(lambda v: min(255, v * 8)).save(out / 'off_diff_x8.png')
    return new, base


# 第二幕主線 05～09 的關鍵場景（夜晚 00:00）。每個任務狀態開一頁：開頁前把測試角色的第二幕存檔寫進 localStorage。
# 站位＝目標點＋(dx, dy)，鏡頭從主角背後看向目標點。
ACT1_DONE = ['01', '02', '03', '04']
ACT2_LIT = {'a2West': True, 'lamp2': True, 'lamp4': True, 'a2East': True, 'lamp3': True, 'lamp5': True,
            'a2Priority': 'lamp', 'a2Defeated': True, 'a2Reply': True, 'lamp7': True}
ACT2_SHOTS = [
    # (檔名, 任務, 步驟, 旗標, 目標點, 站位偏移, 俯角, 鏡頭距離, 看向（None＝看目標點）[, 鏡頭再往右轉幾度（目標不被主角頭擋住）])
    ('05_坡頂殘圖', '05', 1, {}, (443, 546), (-6, 0), 0.02, 8, (690, 548)),
    ('05_第七盞西岸刮痕', '05', 4, {}, (628.5, 653.5), (-6, -3), 0.16, 6.5, None),
    ('06_維修通道入口', '06', 1, {}, (621, 590), (-7, 2), 0.16, 6.5, None),
    ('06_第六盞燈台', '06', 2, {'a2Service': True}, (652, 592), (-8, 0), 0.12, 6.5, None),
    ('06_燈房背面的窗', '06', 3, {'a2Service': True}, (623, 598), (-5, 4), 0.16, 6, None),
    ('07_貝洛池繩圈', '07', 2, {}, (606, 725), (0, 8), 0.22, 6.5, None),
    ('08_克雷渡紀錄匣', '08', 0, {}, (700, 465), (8, 2), 0.16, 6.5, None),
    ('08_風車倉麻袋堆', '08', 3, {'a2Mismatch': True}, (900, 330), (-3, 3), 0.3, 6, None),
    ('09_西岸信號柱', '09', 1, {}, (626, 657), (-5, -6), 0.12, 6.5, None),
    ('09_東岸信號柱', '09', 2, {'a2West': True, 'lamp2': True, 'lamp4': True}, (702, 656), (4, 6), 0.12, 6.5, (630, 660)),
    # 答覆之後（第二幕最後一步）：各盞燈都亮（第六盞照劇情留給主線 21）
    ('09_各盞燈_坡頂看燈線', '09', 9, ACT2_LIT, (440, 540), (0, 0), 0.04, 8, (516.6, 604.3)),
    ('09_第七盞燈', '09', 9, ACT2_LIT, (697, 655), (-71, -3), 0.06, 7, None),
]
# 站位落在水裡時，繞著目標點找最近的乾地（同樣距離先找、再往外），不會拍到主角泡在水裡。
SHOT2 = """([tx,ty,dx,dy,pitch,dist,lx,ly,turn])=>{
 const dry=(x,y)=>d.waterAt(x,y)<d.gridH(x,y)+.05
 let sx=tx+dx,sy=ty+dy,moved=false
 if(!dry(sx,sy)){const r0=Math.hypot(dx,dy)||6,a0=Math.atan2(dx,dy)
  search:for(const r of [r0,r0+2,r0+4,r0+6,r0+8])for(let k=0;k<72;k++){const a=a0+(k%2?1:-1)*Math.ceil(k/2)*Math.PI/36,x=tx+Math.sin(a)*r,y=ty+Math.cos(a)*r
   if(dry(x,y)&&dry(x+Math.sin(a),y+Math.cos(a))){sx=x;sy=y;moved=true;break search}}}
 d.teleport(sx,sy)
 const ax=lx??tx,ay=ly??ty
 d.cam.dist=dist;d.cam.yaw=d.P.head=Math.atan2(ax-d.P.X,ay-d.P.Y)+(turn||0)*Math.PI/180;d.cam.pitch=pitch
 __gameTime.fix(0)
 adv(90)
 const v=__quest.view(),g=window.__gameTime
 return {quest:v.quest,step:v.step,target:v.marker&&v.marker.target,held:g.held,weight:g.weight,storm:!!RC_WEATHER?.storyStorm,
   spot:d.scene.children.filter(o=>o.isPointLight).map(l=>+l.intensity.toFixed(2)),at:[Math.round(d.P.X),Math.round(d.P.Y)],
   moved,swim:!!d.P.swim,water:d.waterAt(d.P.X,d.P.Y)>d.gridH(d.P.X,d.P.Y)+.05}}"""


def act2(browser, port, out):
    errs = []
    only = set(filter(None, os.getenv('ONLY', '').split(',')))
    for name, quest, step, flags, (tx, ty), (dx, dy), pitch, dist, look, *rest in ACT2_SHOTS:
        turn = rest[0] if rest else 0
        if only and name not in only:
            continue
        done = ACT1_DONE + [q for q in ('05', '06', '07', '08') if q < quest]
        save = {'version': 1, 'quest': quest, 'step': step, 'count': 0, 'flags': flags, 'completed': done}
        init = ("try{localStorage.setItem('rc_cid','dnshot');localStorage.setItem('rc_quest_act2_dnshot'," +
                json.dumps(json.dumps(save)) + ")}catch(e){}")
        page, errors = open_page(browser, port, '&daynight=1&gt=0', init=init)
        page.set_default_timeout(300000)
        lx, ly = look if look else (None, None)
        info = page.evaluate(SHOT2, [tx, ty, dx, dy, pitch, dist, lx, ly, turn])
        settle(page)
        page.screenshot(path=str(out / (name + '.jpg')), type='jpeg', quality=90)
        print(name, json.dumps(info, ensure_ascii=False), flush=True)
        assert info['quest'] == quest and info['step'] == step, info
        assert not info['held'] and info['weight'] == 1, '第二幕平常不能鎖光線'
        assert not info['swim'] and not info['water'], '主角站在水裡'
        errs += errors
        page.close()
    return errs


def video(browser, port, out, seconds=36, fps=30):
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

    def fresh():
        page, errors = open_page(browser, port, '&daynight=1&gt=4')
        page.set_default_timeout(300000)
        page.evaluate(SITE, ['high', *TOWN, 0.13, 7.5, 4])
        warm(page)
        settle(page)
        return page, errors
    frames = seconds * fps
    # 已經存好的影格不重拍（中途分頁當掉時，重跑會從缺的那一格接著拍）；VIDEO_PAGE 格換一次新分頁，避免軟體繪圖長時間累積記憶體
    todo = [i for i in range(frames) if not (out / f'f{i:04d}.jpg').is_file()]
    per = int(os.getenv('VIDEO_PAGE', '360'))
    print('要拍', len(todo), '格（共', frames, '）', flush=True)
    page, errors, used, crashes = None, [], 0, 0
    t0 = time.time()
    k = 0
    while k < len(todo):
        i = todo[k]
        if page is None or used >= per:
            if page:
                page.close()
            page, errs = fresh()
            errors += errs
            used = 0
        try:  # 由週期第 8 分鐘（夜晚後段）開始，跑完一整輪
            url, clock, name = page.evaluate("""([m,i,n,dt])=>{__gameTime.fix(__gameTime.at(m*60000).hour)  // 錨點是 2 小時的整數倍，週期內分鐘直接換算
          d.cam.yaw=d.P.head=(120+28*Math.sin(i/n*Math.PI*2))*Math.PI/180
          adv(1,dt);d.frame(1,dt)
          return [d.renderer.domElement.toDataURL('image/jpeg',.92),__gameTime.clock,__gameTime.name]}""", [(8 + 120 * i / frames) % 120, i, frames, 1 / fps])
        except Exception as e:  # 分頁當掉：換新分頁從這一格接著拍
            crashes += 1
            print('第', i, '格分頁出錯，換新分頁：', str(e)[:120], flush=True)
            if crashes > 5:
                raise
            try:
                page.close()
            except Exception:
                pass
            page = None
            continue
        used += 1
        k += 1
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
    if page:
        page.close()
    return errors


def perf(browser, port):
    """每幀耗時（含繪製、gl.finish）。同一頁面依序：晝夜關閉的頁面、白天、夜晚。"""
    res = {}
    for tag, query, hour in (('關閉', '&daynight=0', None), ('白天', '&daynight=1&gt=12', 12), ('夜晚', '&daynight=1&gt=0', 0)):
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
    """減少機器負載起伏的影響：關閉頁 → 開啟頁（白天、夜晚交錯 3 輪）→ 再一次關閉頁；每輪 30 幀取中位數。
    點光源數量固定（開啟時一直是 3 盞），不在量測中切換，避免整批著色器重編。"""
    from statistics import median
    n = int(os.getenv('PERF_FRAMES', '30'))
    MEASURE = """([h,n])=>{if(h!=null)__gameTime.fix(h)
      const gl=d.renderer.getContext(),a=[]
      for(let i=0;i<3;i++){d.frame(1,1/30);gl.finish()}
      for(let i=0;i<n;i++){const t=performance.now();d.frame(1,1/30);gl.finish();a.push(performance.now()-t)}
      return a}"""

    def pct(a, p):
        a = sorted(a)
        return a[min(len(a) - 1, max(0, round(p / 100 * (len(a) - 1))))]
    res, raw = {}, {}
    for idx, (tag, query) in enumerate((('關閉', '&daynight=0'), ('開啟', '&daynight=1&gt=12'), ('關閉', '&daynight=0'))):
        page, errors = open_page(browser, port, query)
        page.set_default_timeout(300000)
        page.evaluate(SITE, ['high', *TOWN, 0.16, 7.5, 12 if query else None])
        settle(page)
        for _ in range(3 if query else 2):
            for hour in ((12, 0) if query else (None,)):
                key = (f'關閉（{"前" if idx == 0 else "後"}）') if hour is None else ('白天' if hour == 12 else '夜晚')
                a = page.evaluate(MEASURE, [hour, n])
                res.setdefault(key, []).append(median(a))
                raw.setdefault(key, []).extend(a)
        page.close()
    raw['關閉（前後合計）'] = raw.get('關閉（前）', []) + raw.get('關閉（後）', [])
    out = {}
    for k, v in raw.items():
        out[k] = {'幀數': len(v), '中位數': round(median(v), 1), '95百分位': round(pct(v, 95), 1),
                  '各輪中位數': [round(x, 1) for x in res.get(k, [])]}
        print(k, json.dumps(out[k], ensure_ascii=False), flush=True)
    if os.getenv('PERF_JSON'):
        Path(os.getenv('PERF_JSON')).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')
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
        elif mode == 'act2':
            errs = act2(browser, port, out)
        elif mode == 'video':
            errs = video(browser, port, out, int(os.getenv('SECONDS_', '36')), int(os.getenv('FPS', '30')))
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
