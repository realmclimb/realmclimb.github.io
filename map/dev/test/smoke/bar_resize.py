"""在儲存庫根目錄執行 python3 map/dev/test/smoke/bar_resize.py。依賴同 smoke.py。"""
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
from threading import Thread
from playwright.sync_api import sync_playwright
from smoke import Local, ROOT, scripts


def check(page):
    page.wait_for_function("""()=>{
      const d=window.__dbg
      if(!d || !window.__ui?.charOpen) return false
      d.manual(true)
      d.renderer.render=()=>{}
      return d.sceneryReady && !document.querySelector('#load:not(.out)')
    }""", polling=300, timeout=300000)
    page.evaluate('()=>__dbg.frame(25,.033)')
    failures=[]
    for tab in ('stats','title','cosmetic'):
        assert page.evaluate('t=>__ui.charOpen(t)',tab)
        for w,h in [(1024,768),(1920,1080)]*2:
            # 在 resize 收到後第一個動畫幀讀值。不等 Playwright 的可見性或自動重試。
            page.evaluate("""() => {window.firstLayout=new Promise(resolve=>{
              addEventListener('resize',()=>requestAnimationFrame(()=>{
                const rect=s=>document.querySelector(s).getBoundingClientRect()
                const bar=rect('#skBar'),panel=rect('#chPanel')
                const reserve=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--skbar-top'))
                const active=document.querySelector('.charTabs [aria-pressed=true]').dataset.page
                const ok=active!=='stats'||rect('#chPanel [data-ok]').bottom<=panel.bottom
                resolve([active,innerWidth,bar.top-panel.bottom,reserve,Math.round(innerHeight-bar.top),ok,panel.height])
              }),{once:true})
            })}""")
            page.set_viewport_size({'width':w,'height':h})
            result=page.evaluate('window.firstLayout')
            print(tab,w,result)
            active,width,gap,reserved,actual,ok,height=result
            if not (active==tab and width==w and gap>=9 and reserved==actual and ok and height>0):
                failures.append(result)
    assert not failures, failures


def main():
    handler=partial(Local,directory=str(ROOT))
    with ThreadingHTTPServer(('127.0.0.1',0),handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=which('chromium'),args=['--enable-unsafe-swiftshader'])
        page=browser.new_page(viewport={'width':1200,'height':720})
        files=scripts()
        for src in files:
            page.route(src,lambda r:r.fulfill(path=files[r.request.url],content_type='application/javascript'))
        page.route('https://fonts.googleapis.com/**',lambda r:r.fulfill(body='',content_type='text/css'))
        page.goto(f'http://127.0.0.1:{server.server_port}/map/index.html?go&q=low&mp=0', wait_until='domcontentloaded')
        check(page)
        browser.close()
        server.shutdown()


if __name__=='__main__':
    main()
