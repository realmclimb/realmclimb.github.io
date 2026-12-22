"""能力值面板版面檢查（12-22 Astra 第二輪退件）。從儲存庫根目錄執行：python3 map/dev/test/visual/stats_panel.py 輸出目錄
真的開地圖、換上各種極端數值與外觀加成，三種解析度量每一格：文字有沒有超出自己的格子、壓到隔壁、被視窗切掉。有任何一處就回傳 1。
正式站的數字是 Cinzel，比替代字體寬；請用 CINZEL 指定 cinzel-latin-700-normal.woff2（npm 的 @fontsource/cinzel），沒指定就停下來，不拿替代字體當結果。"""
import base64, os, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / 'smoke'), str(HERE.parent / 'perf')]
import smoke
from quality import software_gl

SIZES = ((1920, 940), (1280, 720), (1024, 768))
PLAIN = dict(dmg=1, heavy=1, crit=0, act=1, dr=0)
FULL = dict(dmg=2.35, heavy=1.1, crit=.05, act=.9, dr=.04)
WEAR = dict(str=3, agi=3, end=6, int=0, luk=0, acc=2)
ALL = dict(str=9, agi=9, end=9, int=9, luk=9, acc=9)
S = lambda **k: {**dict(str=5, agi=5, acc=5, int=5, luk=5, end=5), **k}
P = lambda **k: k
# 名稱：等級、已配、暫加、裝備、外觀
CASES = {
    '退件重現': (14, S(end=100), P(end=25), PLAIN, {}),
    '退件重現_鹿角飾': (14, S(str=40, end=100), P(end=25), FULL, WEAR),
    '力量過頭': (100, S(str=388), P(str=500), FULL, ALL),
    '耐力頂滿': (100, S(end=388), P(end=500), FULL, ALL),
    '全部三位數': (100, S(str=388, agi=388, acc=388, int=388, luk=388, end=388), P(str=500, agi=500, acc=500, int=500, luk=500, end=500), FULL, ALL),
    '全部支撐不足': (100, S(str=388, agi=388, int=388, luk=388), P(str=500, agi=500, int=500, luk=500), FULL, ALL),
}
SET = """([lv,st,pend,gear,wear])=>{const T=window.__chT;T.GROW.lv=lv;Object.assign(T.GROW.st,st);T.GROW.pts=3000;Object.assign(T.GEAR,gear);
 for(const k in st)T.wearBonus[k]=wear[k]||0;T.growApply();for(const k in T.chPend)T.chPend[k]=pend[k]||0;T.chRender()}"""
MEASURE = """()=>{
 const out=[],p=document.querySelector('#chPanel'),pr=p.getBoundingClientRect(),W=innerWidth,H=innerHeight;
 const ink=e=>{const r=document.createRange();r.selectNodeContents(e);return r.getBoundingClientRect()};
 const add=(e,what,px)=>{if(px>.6)out.push(((e.closest('[data-stat]')?.dataset.stat||e.closest('.kv')?.querySelector('span')?.textContent)||e.className)+' '+(e.className||e.tagName)+' '+what+' '+px.toFixed(1)+'px：'+e.textContent.slice(0,40))};
 for(const c of p.querySelectorAll('.cv .kv')){
  const b=c.getBoundingClientRect(),st=getComputedStyle(c),L=b.left+parseFloat(st.paddingLeft)+parseFloat(st.borderLeftWidth),R=b.right-2;
  let last=null;
  for(const e of c.children){const r=ink(e);add(e,'右邊超出',r.right-R);add(e,'上面超出',b.top-r.top);add(e,'下面超出',r.bottom-b.bottom);if(last)add(e,'壓到上一行',last-r.top-4);last=r.bottom}
 }
 for(const c of p.querySelectorAll('.cr')){
  const b=c.getBoundingClientRect(),v=c.querySelector('.val');add(v,'數值超寬',Math.max(ink(v).right-v.getBoundingClientRect().right,v.scrollWidth-v.clientWidth>0&&getComputedStyle(v).display!=='inline'?v.scrollWidth-v.clientWidth:0));
  const cells=[...c.children].filter(e=>e.offsetParent&&getComputedStyle(e).display!=='none').map(e=>[e,e.matches('img,.btns')?e.getBoundingClientRect():ink(e)]);
  for(const [e,r] of cells){add(e,'右邊超出列',r.right-b.right);add(e,'下面超出列',r.bottom-b.bottom);add(e,'上面超出列',b.top-r.top)}
  for(let i=0;i<cells.length;i++)for(let j=i+1;j<cells.length;j++){const a=cells[i][1],d=cells[j][1],w=Math.min(a.right,d.right)-Math.max(a.left,d.left),h=Math.min(a.bottom,d.bottom)-Math.max(a.top,d.top);if(w>.6&&h>3)out.push(c.dataset.stat+' '+cells[i][0].className+' 與 '+cells[j][0].className+' 重疊 '+w.toFixed(1)+'×'+h.toFixed(1))}
 }
 for(const c of p.querySelectorAll('.cd div,.predict dl>div')){const b=c.getBoundingClientRect(),[t,d]=c.children;if(!t||!d)continue;const a=ink(t),e=ink(d);add(d,'右邊超出',e.right-b.right);if(Math.min(a.bottom,e.bottom)-Math.max(a.top,e.top)>3)add(d,'壓到名稱',a.right-e.left)}
 if(!p.querySelector('.cdw')){add(p,'要捲動才看得完',p.scrollHeight-p.clientHeight);const ca=p.querySelector('.ca').getBoundingClientRect(),l=[...p.querySelectorAll('.cr')].at(-1).getBoundingClientRect();add(p,'最後一列被確認列蓋住',l.bottom-ca.top)}
 const cap=p.querySelector('.ca');for(const e of cap.children)add(e,'超出確認列',ink(e).right-cap.getBoundingClientRect().right);
 add(p,'超出畫面',Math.max(-pr.left,-pr.top,pr.right-W,pr.bottom-H));
 const s=document.querySelector('#skBar.on')?.getBoundingClientRect();if(s)add(p,'蓋到快捷列',pr.bottom-s.top);
 return out}"""
HOOK = 'window.__ui=Object.assign(window.__ui||{},{char:chToggle'


def main():
    out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
    http = ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(smoke.ROOT)))
    threading.Thread(target=http.serve_forever, daemon=True).start()
    font = "@font-face{font-family:Cinzel;font-weight:400 900;src:url(data:font/woff2;base64,%s)}@font-face{font-family:'LXGW WenKai TC';src:local('Noto Serif CJK TC')}" % base64.b64encode(Path(os.environ['CINZEL']).read_bytes()).decode()
    files, errs, bad = smoke.scripts(), [], 0
    html = (smoke.ROOT / 'map/index.html').read_text(encoding='utf-8')
    if html.count(HOOK) != 1: raise SystemExit('找不到能力值面板的接點')
    html = html.replace(HOOK, 'window.__chT={GROW,GEAR,get wearBonus(){return wearBonus},chPend,growApply,chRender};' + HOOK)
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=which('chromium'), **software_gl())
        a = b.new_page(viewport={'width': 1280, 'height': 720})
        a.on('pageerror', lambda x: errs.append(str(x)[:200]))
        for src in files: a.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
        a.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body=font, content_type='text/css'))
        a.route('**/map/index.html*', lambda r: r.fulfill(body=html, content_type='text/html; charset=utf-8'))
        a.add_init_script("""localStorage.rc_name="登界最長名字的旅人十六個字喔喔";localStorage.rc_cid='hero';localStorage.rc_look=btoa('{"sex":"m"}')""")
        a.goto(f'http://127.0.0.1:{http.server_port}/map/index.html?go&q=low&mp=0&nopos&gt=12&wx=clear', wait_until='domcontentloaded')
        a.wait_for_function("()=>{const d=window.__dbg;if(!d?.manual)return false;d.manual(true);return d.heroRoot&&window.__grow?.get().derived&&window.__chT}", polling=400, timeout=300000)
        a.evaluate("()=>document.fonts.ready")
        a.evaluate("()=>{__dbg.frame(3,.033);__ui.charOpen('stats')}")
        a.evaluate("()=>document.fonts.load('700 19px Cinzel','0123456789')")
        if not a.evaluate("()=>[...document.fonts].some(f=>f.family==='Cinzel'&&f.status==='loaded')"): raise SystemExit('數字字體沒載入')
        if a.evaluate("()=>document.querySelector('#chPanel').hidden"): raise SystemExit('面板沒打開')
        for w, h in SIZES:
            a.set_viewport_size({'width': w, 'height': h}); a.evaluate("__dbg.frame(2,.033)"); a.wait_for_timeout(300)
            for name, case in CASES.items():
                a.evaluate(SET, list(case)); a.wait_for_timeout(80)
                got = a.evaluate(MEASURE); bad += len(got)
                print(('不過 ' if got else '通過 ') + f'{w}x{h} {name}', *got, sep='\n    ', flush=True)
                a.locator('#chPanel').screenshot(path=str(out / f'{w}x{h}_{name}.png'))
                a.click('#chPanel [data-detail]'); a.wait_for_timeout(60)
                got = a.evaluate(MEASURE); bad += len(got)
                if got: print('不過 ' + f'{w}x{h} {name} 詳細數據', *got, sep='\n    ', flush=True)
                if name == '全部三位數': a.locator('#chPanel').screenshot(path=str(out / f'{w}x{h}_{name}_詳細.png'))
                a.click('#chPanel [data-detail]')
        b.close()
    http.shutdown()
    print('共', bad, '處溢出；頁面錯誤', errs)
    return 1 if bad or errs else 0


if __name__ == '__main__':
    sys.exit(main())
