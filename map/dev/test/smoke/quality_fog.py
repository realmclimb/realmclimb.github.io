"""python3 map/dev/test/smoke/quality_fog.py，依賴同 smoke.py。"""
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
from threading import Thread
from playwright.sync_api import sync_playwright
from smoke import Local, ROOT, scripts


def check_fog(page):
    page.wait_for_function("""()=>{
      const d=window.__dbg
      if(!d || !window.__gameTime) return false
      d.manual(true)
      d.renderer.render=()=>{}
      return d.sceneryReady && !document.querySelector('#load:not(.out)')
    }""", polling=300, timeout=310000)
    page.evaluate('()=>{__gameTime.fix(12);__dbg.frame(4,.033)}')
    for q,density in [('ultra',.00325),('mid',.00325),('extreme',.0028),('high',.00376),('ultra',.00325),
                      ('low',.005),('extreme',.0028),('mid',.00325)]:
        samples=page.evaluate("""q=>{
          const d=__dbg
          document.querySelector('#qSel [data-q="'+q+'"]').click()
          return [1,2].map(()=>{d.frame(1,.033)
            return [d.quality,d.scene.fog.density,d.sun.intensity,d.renderer.toneMappingExposure]})
        }""",q)
        expected=[q,density,.78 if q=='low' else 1.08,.89 if q=='low' else .93]
        print(q,samples)
        assert samples==[expected]*2,(samples,expected)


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
        page.goto(f'http://127.0.0.1:{server.server_port}/map/index.html?go&q=extreme&mp=0&gt=12&wx=clear', wait_until='domcontentloaded')
        check_fog(page)
        browser.close()
        server.shutdown()


if __name__=='__main__':
    main()
