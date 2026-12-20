"""在 map 目錄執行。原版取 f50624e。30 個近景名牌，量瀏覽器主執行緒和畫面回呼。"""
import json
from base64 import b64encode
from pathlib import Path
from shutil import which
from subprocess import check_output
from playwright.sync_api import sync_playwright

def rules(css):
    return css.split('/* 頭上名牌')[1].split('*/',1)[1]

old = rules(check_output(['git','show','f50624e:map/dev/game/adventure.css'],text=True))
approved = rules(check_output(['git','show','846fdff:map/dev/game/adventure.css'],text=True))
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

def prepare(page,version):
    css={'old':old,'approved':approved,'limited':new}[version]
    page.set_content('<style>body{background:#65727b}.mpName{position:relative;display:inline-block;'
                     'text-align:center;width:220px;margin-top:60px;color:white}'+
                     css+'</style>'+''.join(labels(version=='old')))
    page.evaluate('delete window.stepGame')
    limit=30
    if version=='limited':
        source=b64encode(Path('dev/game/titles.mjs').read_bytes()).decode()
        limit=page.evaluate("""async src=>{
            const {createTitleFlow,TITLE_LIMIT}=await import(src)
            const flow=createTitleFlow()
            const peers=Array.from(document.querySelectorAll('.mpName'),(d,i)=>({
                lab:{d,shown:true},title:d.firstChild,tt:i%2?'eighth':'letter',distance:1+i
            }))
            window.stepGame=()=>{
                for(let i=0;i<peers.length;i++)flow.consider(peers[i],peers[i].distance)
                flow.apply(peers)
            }
            stepGame()
            return TITLE_LIMIT
        }""",'data:text/javascript;base64,'+source)
    page.wait_for_timeout(750)
    assert page.evaluate("document.querySelectorAll('.mpName').length===30")
    assert page.evaluate("document.getAnimations().filter(a=>a.animationName==='rcTtFlow').length")==limit
    return limit

if __name__=='__main__':
    from itertools import permutations
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=which('chromium'),args=['--enable-unsafe-swiftshader'])
        page=browser.new_page(viewport=dict(width=1200,height=800))
        cdp=page.context.new_cdp_session(page)
        cdp.send('Performance.enable')
        for order in permutations(['old','approved','limited']):
            for version in order:
                active=prepare(page,version)
                print(json.dumps(dict(case=version,active=active,**measure(page,cdp))),flush=True)
        browser.close()
