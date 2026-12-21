"""T170。以 Chromium 實際排版與派送滑鼠事件，檢查聊天紀錄、血魔球與觸控版時鐘。"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
from threading import Thread
from playwright.sync_api import sync_playwright

GAME = Path(__file__).resolve().parents[2] / 'game'
HTML = """<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="hud2.css"><link rel="stylesheet" href="adventure.css">
<body data-ui="v2"><div id="cbHud" class="v2 liquid"><div class="orb" style="position:relative"></div></div>
<canvas id="game" style="position:fixed;right:0;bottom:0"></canvas></body>"""


def check(page):
    page.evaluate("""async () => {
      const {attachInput,input} = await import('./input.mjs')
      attachInput(document.querySelector('#game'), {menu:{open:false},ready:()=>true,clearDrag:()=>{}})
      window.attacks = 0
      input.onPress('attack', () => attacks++)
      const {mountChat} = await import('./chat_ui.mjs')
      window.chat = mountChat({sync(){},blocked:()=>false})
    }""")
    result = page.evaluate("""() => {
      const log = document.querySelector('#rcChat .log')
      for(let i=0;i<220;i++) chat.line('旅人',i+'字'.repeat((i%5)*8))
      log.scrollTop = log.scrollHeight*.55
      const line = log.children[115], before = line.getBoundingClientRect().top
      for(let i=0;i<90;i++) chat.line('旅人',i+'字'.repeat(i%9))
      return [log.children.length,line.getBoundingClientRect().top-before]
    }""")
    assert result[0] == 200 and abs(result[1]) <= 1, result
    page.locator('#rcChat .log').click(position={'x': 20, 'y': 20})
    page.locator('#rcChat .new').click()
    assert page.evaluate('attacks') == 0
    page.locator('#game').click()
    assert page.evaluate('attacks') == 1
    page.set_viewport_size({'width': 390, 'height': 760})
    assert page.evaluate("""() => {
      document.body.classList.add('rc-touch')
      return document.querySelector('#rcChat .log').clientWidth
    }""") > 120
    counts = page.evaluate("""async () => {
      const {createVitalOrb} = await import('./vital_orb.mjs')
      // 控制回呼時間，保留真正的 Canvas 2D 繪製。
      let cb, gradients=0, frames=0, t=performance.now()
      const raf = window.requestAnimationFrame
      window.requestAnimationFrame = f => {cb=f;return 1}
      try {
        const orb = createVitalOrb(document.querySelector('.orb')), ctx = orb.canvas.getContext('2d')
        for(const method of ['createLinearGradient','createRadialGradient','clearRect']){
          const original = ctx[method]
          ctx[method] = function(...args){
            if(method==='clearRect')frames++;else gradients++
            return original.apply(this,args)
          }
        }
        cb(t+=40)
        const init = gradients
        for(let i=0;i<120;i++){orb.set(i,120,120-i,120,i<30);cb(t+=40)}
        const live = frames
        Object.defineProperty(document,'hidden',{value:true,configurable:true})
        for(let i=0;i<120;i++)cb(t+=40)
        return [live,gradients-init,frames-live]
      } finally {
        delete document.hidden
        window.requestAnimationFrame = raf
      }
    }""")
    assert counts == [121, 0, 0], counts
    print('聊天行數、位移', result, '血魔球繪製、新增漸層、背景繪製', counts)


def check_clock(page):
    """小地圖在觸控版移至右上角，直橫切換後仍須能看見時鐘與任務。"""
    page.evaluate("""async () => {
      const { SKY_CLOCK_CSS, createSkyClock } = await import('./sky_clock.mjs')
      for (const name of ['quest_ui','theme_parchment','hud2','adventure']) {
        const css = document.createElement('link')
        css.rel = 'stylesheet'
        css.href = name + '.css'
        await new Promise((ok, fail) => {
          css.onload = ok
          css.onerror = fail
          document.head.append(css)
        })
      }
      const styles = document.createElement('style')
      styles.textContent = '.pn,#mpHud{position:fixed}' + SKY_CLOCK_CSS
      document.head.append(styles)
      document.body.className = 'rc-touch'
      document.body.dataset.ui = 'c'
      document.body.innerHTML = '<div id="mm" class="pn"><canvas></canvas></div>' +
        '<div id="rcQuest" class="rcq"><button class="rcq-track"><strong>拾得者收</strong><span>把信交給郵管站的伊蓮</span></button></div>' +
        '<button id="rcPartyOpen">組隊</button><div id="mpHud">線上 2 人｜已同步</div>'
      createSkyClock(document.body, () => ({hour:17.5,phase:'dusk'})).draw()
    }""")
    for w, h in [(390,844), (844,390), (667,375), (568,320), (768,1024), (920,540), (320,640)]:
        page.set_viewport_size({'width':w,'height':h})
        clock, minimap, task, online, party = page.evaluate("""() =>
          ['#rcClock','#mm','.rcq-track','#mpHud','#rcPartyOpen'].map(s=>{
            const r=document.querySelector(s).getBoundingClientRect()
            return [r.left,r.top,r.right,r.bottom]
          })""")
        assert 0 <= clock[0] < clock[2] <= minimap[0]-8, (w,clock,minimap)
        assert clock[1] >= 0 and clock[3] < h
        assert task[2] <= clock[0]-8 or task[1] >= clock[3]+8, (w,task,clock)
        assert party[2] <= task[0]-8 or party[3] <= task[1]-8, (w,party,task)
        if w > 700:
            assert online[2] <= task[0]-8, (w,online,task)
        assert '17:30' in page.locator('#rcClock').get_attribute('aria-label')
        print('時鐘、地圖、任務卡', w, h, clock, minimap, task)


if __name__ == '__main__':
    handler = partial(SimpleHTTPRequestHandler, directory=str(GAME))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'))
        page = browser.new_page(viewport={'width': 960, 'height': 540})
        page.route('**/hud-test.html', lambda r: r.fulfill(body=HTML, content_type='text/html'))
        page.goto(f'http://127.0.0.1:{server.server_port}/hud-test.html')
        check(page)
        page.reload()
        check_clock(page)
        browser.close()
        server.shutdown()
