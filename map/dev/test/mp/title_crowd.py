"""本機假中繼 30 名近景玩家。環境同 character_tabs.py，參數為輸出目錄。"""
import json
import subprocess
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
from playwright.sync_api import sync_playwright
from avatar_test import HERE, OUT, PORT, bots, send, smoke, start, place
from title_perf import measure, approved, new

sys.path.insert(0,str(HERE.parent/'perf'))
from quality import software_gl

def run(browser,port):
    p=start(browser,port)
    cdp=p.context.new_cdp_session(p)
    cdp.send('Performance.enable')
    place(p,30,False)
    for i,bot in enumerate(bots):
        send(bot,tt='letter' if i%2 else 'eighth')
    p.wait_for_function("()=>peers().every(r=>r.title && r.size===512)")
    # 同頁直接更換流光規則。先移除正式樣式表的流光動畫，避免舊版疊上新版容器。
    p.evaluate("""()=>{
      const sheet=[...document.styleSheets].find(s=>s.href?.includes('adventure.css'))
      const first=[...sheet.cssRules].findIndex(rule=>rule.selectorText==='.rcTitle')
      if(first<0)throw Error('找不到稱號樣式')
      while(sheet.cssRules.length>first)sheet.deleteRule(first)
      window.variant=document.head.appendChild(document.createElement('style'))
      window.stepGame=()=>__dbg.frame(1)
      __dbg.renderer.render=draw
      __dbg.cam.dist=12
      __dbg.cam.pitch=.42
      __dbg.frame(2)
    }""")
    with (OUT/'crowd.jsonl').open('w') as out:
        for before in [True,False,False,True]:
            p.evaluate("css=>{variant.textContent=css; stepGame()}",approved if before else new)
            p.wait_for_timeout(800)
            live=p.evaluate("""()=>[peers().length,peers().filter(r=>r.size===512).length,
             peers().filter(r=>r.title?.getClientRects().length).length,
             document.getAnimations().filter(a=>a.animationName==='rcTtFlow').length]""")
            print('玩家、近景、可見、流光',live,flush=True)
            assert live==[30,30,30,30 if before else 6]
            result=dict(before=before,live=live,**measure(p,cdp,10000))
            print(json.dumps(result),file=out,flush=True)
            print('原版' if before else '新版',result['fps'],result['long50'],flush=True)
        # 同一個已完成繪製的場景，僅變更名牌。以相同相位比較。
        for name,css in [('before',approved),('after',new)]:
            p.evaluate("""async css=>{
              variant.textContent=css
              await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
              for(const a of document.getAnimations()){
                if(!a.animationName?.startsWith('rcTt'))continue
                a.pause()
                a.currentTime=.30*a.effect.getTiming().duration
              }
            }""",css)
            p.screenshot(path=str(OUT/f'crowd-{name}.png'))

if __name__=='__main__':
    server=subprocess.Popen(['node',str(HERE/'fake_server.mjs'),str(PORT)],stdout=subprocess.DEVNULL)
    try:
        with ThreadingHTTPServer(('127.0.0.1',0),partial(smoke.Local,directory=str(smoke.ROOT))) as hs,sync_playwright() as pw:
            threading.Thread(target=hs.serve_forever,daemon=True).start()
            run(pw.chromium.launch(executable_path=which('chromium'),**software_gl()),hs.server_port)
    finally:
        for bot in bots:
            bot.terminate()
        server.terminate()
