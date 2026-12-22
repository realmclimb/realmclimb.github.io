"""從倉庫根目錄執行，僅在本機 Chromium 的分頁改寫測試入口，隔離正式存檔。"""
import sys, threading, subprocess, json
from pathlib import Path
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
from collections import Counter

HERE = Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'perf'))
from quality import Local, scripts, software_gl, sync_playwright
ROOT = HERE.parents[3]
BASE = '9211954a060fe0d71d2fc6311ec7a9faa6ee2cd7'
GROW = dict(lv=10,exp=0,st=dict(str=20,agi=15,acc=5,int=20,luk=5,end=15),pts=40,kc={},sk=[],orb=0)

def load(browser,port,html,probe,base=False):
    p = browser.new_page(viewport=dict(width=1024,height=640))
    for url,path in scripts().items():
        p.route(url,lambda r,request,path=path:r.fulfill(path=path,content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(body='',content_type='text/css'))
    if base:
        for mod in ('animation/motion_v2.mjs','game/settings_ui.mjs','game/cues.mjs'):
            body = subprocess.check_output(['git','show',BASE+':map/dev/'+mod],cwd=ROOT)
            p.route('**/dev/'+mod+'*',lambda r,request,body=body:r.fulfill(body=body,content_type='application/javascript'))
    marker = 'window.__ok=true;window.__dbg={'
    assert html.count(marker)==1
    p.route('**/map/index.html?*',lambda r:r.fulfill(body=html.replace(marker,probe+';'+marker),content_type='text/html'))
    p.add_init_script(f"localStorage.setItem('rc_name','試驗');localStorage.setItem('rc_cid','t1');localStorage.setItem('rc_grow',{json.dumps(json.dumps(GROW))})")
    p.goto(f'http://127.0.0.1:{port}/map/index.html?go&q=low&nopos',wait_until='domcontentloaded')
    p.wait_for_function("""()=>{const d=window.__dbg;if(!d)return false;d.manual(true)
      return d.heroActs?.Idle&&d.creaturesReady&&d.sceneryReady&&window.__inv}""",polling=200,timeout=180000)
    p.evaluate("""()=>{Object.assign(window,{d:__dbg,C:__dbg.CB,step:n=>d.frame(n,1/60),press:k=>d.cbPress(k)})
      d.renderer.render=()=>{};d.teleport(250,385);__gameTime.fix(12);step(12)}""")
    p.evaluate((HERE/'pairs.js').read_text())
    return p

def run(browser,port):
    # 同一個分頁、同一套判定，只有 stepDodge 使用的積分函式有別。
    old = subprocess.check_output(['git','show',BASE+':map/dev/combat/combat.js'],cwd=ROOT,text=True)
    block = old[old.index('function rollTravel'):old.index('// ---------- 命中（照遊戲')]
    probe = """window.z={D,cbMove,cbMob,mobInit},window.current=stepDodge;
      window.original=(()=>{"""+block+';return stepDodge})();window.swap=fn=>{stepDodge=fn}'
    p=load(browser,port,(ROOT/'map/index.html').read_text(),probe)
    for sp in ('wolf','boar'):
        for kind in ('back','roll'):
            a,b=[p.evaluate(f"()=>{{swap({v});return pair('{sp}','{kind}',1100)}}") for v in ('original','current')]
            for x,y in zip(a,b):
                assert x[3:]==y[3:] and (x[1]=='hit')==(y[1]=='hit'), (sp,kind,x,y)
            for k in (slice(100),slice(100,None)):
                print(sp,kind,Counter(x[1]for x in a[k]),Counter(x[1]for x in b[k]))
    p.close()

def main(check):
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
        try:
            check(browser,server.server_port)
        finally:
            browser.close()
            server.shutdown()

if __name__=='__main__':
    main(run)
