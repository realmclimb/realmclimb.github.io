"""在 map 目錄執行。原版取 f50624e。30 個近景名牌，量瀏覽器主執行緒和畫面回呼。"""
import json
from pathlib import Path
from shutil import which
from subprocess import check_output
from playwright.sync_api import sync_playwright

def rules(css):
    return css.split('/* 頭上名牌')[1].split('*/',1)[1]

old = rules(check_output(['git','show','f50624e:map/dev/game/adventure.css'],text=True))
new = rules(Path('dev/game/adventure.css').read_text())

def labels(before):
    for i in range(30):
        tier = 'rare' if i%2 else 'unique'
        title = '《看見第八盞的人》' if i%2 else '《回信的人》'
        glow = f'<span class="glint" data-glint="{title}" aria-hidden="true"></span>'
        if not before: title = f'<span class="rcTitleInk">{title}</span>'
        yield f'<div class="mpName"><span class="rcTitle t-{tier}">{title}{glow}</span>渡口旅人</div>'

def measure(page, cdp, duration=6400):
    def metrics():
        return {m['name']:m['value'] for m in cdp.send('Performance.getMetrics')['metrics']}
    a = metrics()
    intervals = page.evaluate("""ms=>new Promise(resolve=>{
      const dt=[]
      let start,prev
      function draw(){
        const now=performance.now()
        if(prev)dt.push(now-prev)
        else start=now
        prev=now
        if(now-start>=ms)return resolve(dt)
        window.stepGame?.()
        requestAnimationFrame(draw)
      }
      requestAnimationFrame(draw)
    })""",duration)
    b = metrics()
    elapsed = b['Timestamp']-a['Timestamp']
    task = (b['TaskDuration']-a['TaskDuration'])*1000
    return dict(frames=len(intervals),fps=round(1000*len(intervals)/sum(intervals),2),
                elapsed_ms=round(elapsed*1000),main_ms=round(task),main_ms_s=round(task/elapsed,1),
                p95=round(sorted(intervals)[int(.95*len(intervals))],2),
                long50=sum(i>50 for i in intervals),max_ms=round(max(intervals),2),
                samples=[round(i,2) for i in intervals])

if __name__=='__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=which('chromium'),args=['--enable-unsafe-swiftshader'])
        page = browser.new_page(viewport=dict(width=1200,height=800))
        cdp = page.context.new_cdp_session(page)
        cdp.send('Performance.enable')
        for before in [True,False,False,True,True,False]:
            page.set_content('<style>body{background:#65727b}.mpName{position:relative;display:inline-block;'
                             'text-align:center;width:220px;margin-top:60px;color:white}'+
                             (old if before else new)+'</style>'+''.join(labels(before)))
            page.wait_for_timeout(750)
            assert page.evaluate("document.querySelectorAll('.mpName').length===30 && document.getAnimations().length>=30")
            print(json.dumps(dict(before=before,**measure(page,cdp))),flush=True)
        browser.close()
