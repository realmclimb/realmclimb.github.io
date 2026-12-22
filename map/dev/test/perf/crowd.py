"""人群：拍圖與量測。在根目錄執行 python3 map/dev/test/perf/crowd.py 輸出資料夾 [量測|對照|廣場 …]，依賴同 smoke.py，需先接上 map/m。
軟體算圖量不出真實幀率：這裡只量面數、繪製次數、每格運算毫秒（鎖一個核心）、載入時間。真的顯示卡請在預覽站控制台跑 __dbg.crowd.bench()。
為了省記憶體，除了劍、肩披以外的場景模型不載入；不拍圖時不繪製。"""
import json, subprocess, sys, threading
from contextlib import contextmanager
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / 'smoke'), str(HERE)]
import smoke
from quality import software_gl

AT = [562, 236]          # 營火廣場
KEEP = ('/SW', 'cloak', 'wolf_', 'index.json')


@contextmanager
def game(q='low', w=1120, h=560, light=True):
    http = ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(smoke.ROOT)))
    threading.Thread(target=http.serve_forever, daemon=True).start()
    files = smoke.scripts()
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=which('chromium'), **software_gl())
        a = b.new_page(viewport={'width': w, 'height': h})
        a.on('pageerror', lambda x: print('錯誤', str(x)[:300]))
        a.on('console', lambda m: print(m.text[:300]) if '[mp]' in m.text or 'THREE.WebGL' in m.text else None)
        for src in files: a.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
        a.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        if light: a.route('**/map/m/**', lambda r: r.continue_() if any(k in r.request.url for k in KEEP) else r.abort())
        a.add_init_script("""localStorage.rc_name='測試';localStorage.rc_cid='hero';localStorage.rc_look=btoa('{"sex":"m"}')""")
        a.goto(f'http://127.0.0.1:{http.server_port}/map/index.html?go&q={q}&mp=0&nopos&gt=12&wx=clear', wait_until='domcontentloaded')
        a.wait_for_function("()=>{const d=window.__dbg;if(!d?.manual)return false;d.manual(true);return d.heroRoot&&window.__grow&&d.heroActs?.Idle}", polling=400, timeout=300000)
        a.evaluate("()=>{const R=__dbg.renderer;window.NR=on=>{if(on&&!window.RR){window.RR=R.render;R.render=()=>{}}else if(!on&&window.RR){R.render=window.RR;window.RR=null}};__dbg.frame(2,.033);NR(1)}")
        yield a
        b.close()
    http.shutdown()


UI = """()=>{const s=document.createElement('style');s.textContent='body>*:not(#c):not(#labels){display:none!important}#heroTag{display:none!important}';document.head.append(s)}"""
SPAWN = """async([n,radius])=>{const d=__dbg,C=d.crowd,wait=ms=>new Promise(r=>setTimeout(r,ms)),t0=performance.now(),fr=[];C.spawn(n,{radius});let vis=0,settle=0;
 while(performance.now()-t0<240000){const a=performance.now();d.frame(1,.033);fr.push(performance.now()-a);await wait(4);const s=C.stats();
  if(!vis&&s.lv[0]+s.lv[1]+s.lv[2]>=n)vis=performance.now()-t0;if(s.facesMs&&s.posesMs&&s.faces>=n&&s.lv[0]>=Math.min(s.budget.near,n)*.9){settle=performance.now()-t0;break}}
 fr.sort((a,b)=>a-b);return {人數:n,全部看得到毫秒:Math.round(vis),臉與近級補齊毫秒:Math.round(settle),載入期間最長一格:Math.round(fr[fr.length-1])}}"""
COST = """async()=>{const d=__dbg,C=d.crowd,T=window.__mpTick,ti=[];window.__mpTick=dt=>{const a=performance.now();T(dt);ti.push(performance.now()-a)};
 for(let i=0;i<240;i++){d.frame(1,.0167);await new Promise(r=>setTimeout(r,4))}window.__mpTick=T;ti.sort((a,b)=>a-b);const s=C.stats();
 return {每格毫秒中位:+ti[120].toFixed(2),每格毫秒95:+ti[228].toFixed(2),其中人群:+s.cpu.toFixed(2),級別人數:s.lv,中遠面數:s.tris,中遠繪製:s.draws,圖集名牌:s.names,程式堆積MB:Math.round((performance.memory?.usedJSHeapSize||0)/1048576)}}"""


def shot(a, path, p, t, fov=45, frames=2):
    if Path(path).exists(): return   # 已經拍好的不重拍（記憶體不足重來時接著拍）
    a.evaluate("([p,t,fov,n])=>{const d=__dbg;d.shot={p,t,fov};NR(0);d.frame(n,.033);NR(1)}", [p, t, fov, frames])
    a.screenshot(path=str(path), type='jpeg', quality=88, timeout=180000)


def enter(a, quality='high'):
    a.evaluate(UI)
    a.evaluate("p=>{__dbg.teleport(...p);NR(0);__dbg.frame(3,.033);NR(1)}", AT)
    a.wait_for_function("()=>!!__dbg.crowd", timeout=60000)
    a.evaluate("q=>{Object.defineProperty(__mpHost,'quality',{get:()=>q})}", quality)   # 人數名額照這個畫質，場景仍用最低畫質省記憶體
    return a.evaluate("()=>[__dbg.P.X,__dbg.P.Y,__dbg.P.y]")


def measure(a, counts=(100, 200, 300, 500)):
    pid = subprocess.run("ps -eo pid,rss,args --sort=-rss|grep -- --type=renderer|grep -v grep|head -1|awk '{print $1}'", shell=True, capture_output=True, text=True).stdout.strip()
    subprocess.run(['taskset', '-acp', '1', pid], stdout=subprocess.DEVNULL)
    for n in counts:
        r = a.evaluate(SPAWN, [n, 25]); r.update(a.evaluate(COST)); print(json.dumps(r, ensure_ascii=False), flush=True)


WHOLE = """()=>{const d=__dbg,R=d.renderer,C=d.crowd,one=()=>{let t=0,c=0,n=0;const real=window.RR||R.render,i=R.info,keep=i.autoReset;i.autoReset=false;i.reset();d.shot=null;NR(0);d.frame(1,.001);t=i.render.triangles;c=i.render.calls;i.autoReset=keep;NR(1);return [t,c]};
 const all=one();C.off(true);const bare=one();C.off(false);const s=C.stats(),tags=[...document.querySelectorAll('.mpName')].filter(e=>e.style.display!=='none').length;return {全部面數:all[0],全部繪製:all[1],沒有人群面數:bare[0],沒有人群繪製:bare[1],中遠面數:s.tris,中遠繪製:s.draws,級別人數:s.lv,原名牌:tags,圖集名牌:s.names}}"""


def plaza(a, out, at):
    X, Y, Z = at
    print(json.dumps(a.evaluate(SPAWN, [500, 25]), ensure_ascii=False), flush=True)
    for name, p, t, fov in (('廣場500_俯視', [X, Y - 34, Z + 26], [X, Y - 2, Z], 50), ('廣場500_平視', [X, Y - 9, Z + 2.4], [X, Y + 4, Z + 1], 55), ('廣場500_側面', [X - 26, Y - 8, Z + 4], [X, Y, Z + 1], 50)):
        shot(a, out / f'{name}.jpg', p, t, fov, 12)   # 多跑幾格讓名牌避讓排好
    print(json.dumps(a.evaluate(WHOLE), ensure_ascii=False), flush=True)


SETUP = """async()=>{const d=__dbg,C=d.crowd,wait=ms=>new Promise(r=>setTimeout(r,ms));C.spawn(9,{radius:1,still:true});
 const look=[{sex:'m',hair:6,hairColor:4,skin:2,eye:13,brow:13,mouth:5,height:1.05,beard:3},{sex:'f',hair:8,hairColor:8,skin:0,eye:9,brow:8,mouth:1,makeup:1},{sex:'f',hair:10,hairColorP:12,hairG:1,hairC2:15,skin:5,eye:11,brow:8,mouth:3}],X=d.P.X,Y=d.P.Y;
 window.place=(act,t,blade,f)=>{C.people.forEach((p,i)=>{const g=i/3|0,k=i%3;p.X=X-4.9+g*3.7+k*1.2;p.Y=Y+5;p.y=__mpHost.walkTop(p.X,p.Y,d.P.y+2);p.rs=(p.rs||0)+1;
  p.peer.presence.s=[p.X,p.Y,p.y,f||0,act,t,0,0,p.rs,blade??(g===1?0:1000)];Object.assign(p.peer.presence,{k:btoa(JSON.stringify(look[g])),cloak:g===2?'cloak_wolf':'',style:['copper','steel','plain'][g],n:'近中遠'[k]})})};
 place('MH_IDLE',.3);for(let i=0;i<900;i++){d.frame(1,.033);C.people.forEach((p,i)=>C.level(p.peer.peer,i%3));await wait(20);if(i%5===0)C.resend();const s=C.stats();if(s.lv[0]===3&&s.faces===9&&s.posesMs)break}}"""
POSE = "async([act,t,b,f])=>{place(act,t,b,f);__dbg.crowd.resend();for(let i=0;i<14;i++){__dbg.frame(1,.033);await new Promise(r=>setTimeout(r,25))}}"


def compare(a, out, at):
    X, Y, Z = at; cam = ([X - .2, Y + .6, Z + 1.3], [X - .2, Y + 5, Z + .75], 70)
    a.evaluate(SETUP)
    for name, act, t, b, f in (('待機', 'MH_IDLE', .3, None, 0), ('走', 'MH_WALK', .3, None, .6), ('跑', 'MH_RUN', .2, 1000, -.6), ('揮砍', 'MH_A2', .25, 1000, 0), ('格擋', 'Sword_Block', .8, 1000, 0), ('翻滾', 'Dodge_Forward', .45, 1000, 1.2), ('倒下', 'Death_A', 2.5, 1000, 0), ('背面背劍', 'MH_IDLE', .3, 0, 3.14)):
        a.evaluate(POSE, [act, t, b, f]); shot(a, out / f'對照_{name}.jpg', *cam)
    a.evaluate(POSE, ['MH_IDLE', .3, 1000, 0])   # 換級連續 10 格：每組依序 近→中、中→近／遠、遠→中
    a.evaluate("()=>{const C=__dbg.crowd;C.people.forEach((p,i)=>C.level(p.peer.peer,[1,2,1,1,0,1,1,2,1][i]))}")
    for k in range(10): shot(a, out / f'換級_{k}.jpg', *cam, 1)


if __name__ == '__main__':
    out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
    with game() as a:
        at = enter(a)
        for job in sys.argv[2:] or ['量測', '廣場', '對照']:
            {'量測': lambda: measure(a), '廣場': lambda: plaza(a, out, at), '對照': lambda: compare(a, out, at)}[job]()
