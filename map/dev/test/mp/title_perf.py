"""在 map 目錄執行。量 30 個獨立名牌的動畫回呼與主執行緒耗時，不代表遊戲幀率。"""
from pathlib import Path
from shutil import which
from subprocess import check_output
from playwright.sync_api import sync_playwright

old = check_output(['git','show','1f7a4b2:map/dev/game/titles.mjs'],text=True).split('TITLE_CSS = `')[1].split('`')[0]
new = Path('dev/game/adventure.css').read_text().split('/* 頭上名牌')[1].split('*/',1)[1]

def labels(before):
    for i in range(30):
        tier = 'rare' if i%2 else 'unique'
        title = '《看見第八盞的人》' if i%2 else '《回信的人》'
        glow = '' if before else f'<span class="glint" data-glint="{title}" aria-hidden="true"></span>'
        yield f'<div class="mpName"><span class="rcTitle t-{tier}">{title}{glow}</span>渡口旅人</div>'

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=which('chromium'),args=['--enable-unsafe-swiftshader'])
    page = browser.new_page(viewport=dict(width=1200,height=800))
    cdp = page.context.new_cdp_session(page)
    cdp.send('Performance.enable')
    def metrics():
        return {m['name']:m['value'] for m in cdp.send('Performance.getMetrics')['metrics']}
    for before in [True,False,False,True]:
        page.set_content('<style>body{background:#65727b}.mpName{position:relative;display:inline-block;'
                         'text-align:center;width:220px;margin-top:60px;color:white}'+
                         (old if before else new)+'</style>'+''.join(labels(before)))
        page.wait_for_timeout(500)
        a = metrics()
        page.evaluate('window.n=0;window.step=()=>{n++;window.tick=requestAnimationFrame(step)};tick=requestAnimationFrame(step)')
        page.wait_for_timeout(3200)
        z = metrics()
        count = page.evaluate('cancelAnimationFrame(tick);n')
        print('原版' if before else '整合版',count,{k:round((z[k]-a[k])*1000,2) for k in ['Timestamp','RecalcStyleDuration','TaskDuration']})
    browser.close()
