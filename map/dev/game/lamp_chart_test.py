"""05「七盞燈的缺口」對圖：真的點對話，每一句圖上該亮的燈、該畫的線都對，關掉對話圖就收起來。
用法（瀏覽器一次一個，要排隊）：flock -w 5000 /tmp/rc_browser.lock python3 lamp_chart_test.py [截圖資料夾]"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
from threading import Thread
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[3]
out = Path(sys.argv[1]) if len(sys.argv) > 1 else None


class Q(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


with ThreadingHTTPServer(('127.0.0.1', 0), partial(Q, directory=str(ROOT))) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever, daemon=True).start()
    b = pw.chromium.launch(executable_path=which('chromium'))
    p = b.new_page(viewport={'width': 1280, 'height': 720})
    errs = []
    p.on('pageerror', lambda e: errs.append(str(e)))
    url = f'http://127.0.0.1:{server.server_port}/map/dev/game/blank.html'
    p.route(url, lambda r: r.fulfill(content_type='text/html', body='<body style="background:linear-gradient(#9cc4dd,#6f9a4a);height:100vh;margin:0">'))
    p.goto(url)
    p.evaluate("""async()=>{
      const {createQuestEngine,linkActs}=await import('./quest.mjs'),{mountQuestUI}=await import('./quest_ui.mjs'),{mountLampChart}=await import('./lamp_chart.mjs')
      const get=f=>fetch(f).then(r=>r.json()),data=linkActs(await get('./quests_act1.json'),await get('./quests_act2.json'))
      const m=new Map([['b',JSON.stringify({version:1,quest:'05',step:1,count:0,flags:{reply:'clear'},completed:['01','02','03','04']})],['a',JSON.stringify({version:1,quest:null,step:0,count:0,flags:{reply:'clear'},completed:['01','02','03','04']})]])
      window.q=createQuestEngine(data,{key:'a',nextKey:'b',storage:{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}})
      window.chart=mountLampChart(); window.ui=mountQuestUI(q,{onLine:at=>at?chart.show(at):chart.hide()}); q.sync()
    }""")
    assert p.evaluate("q.view().quest+'.'+q.view().step") == '05.1', p.evaluate('q.view()')
    shot = lambda n: out and p.screenshot(path=str(out / f'{n}.jpg'), type='jpeg', quality=88)
    look = lambda: p.evaluate("()=>({open:chart.isOpen,names:[...document.querySelectorAll('.lamp-chart .nm')].map(n=>n.textContent),lines:document.querySelectorAll('.lamp-chart .ln').length,scrape:!!document.querySelector('.lamp-chart .miss'),note:!!document.querySelector('.lamp-chart .note')})")
    N = ['第一盞', '第二盞', '第三盞', '第四盞', '第五盞', '第六盞', '第七盞']
    # 任務一步 → 每一句該看到的（亮幾盞、幾段線、刮痕、小字）
    WANT = {'a2ChartStart': [(0, 0, False, False), (0, 0, False, False), (1, 0, False, False)], 'a2Chart23': [(3, 0, False, False), (3, 2, False, False)],
            'a2Chart45': [(7, 5, False, False), (7, 5, True, False), (7, 5, True, True)]}
    k = 0
    for id, lines in WANT.items():
        assert not look()['open']
        assert p.evaluate(f"q.interact('{id}')"), id
        for i, (lit, ln, scr, note) in enumerate(lines):
            p.wait_for_timeout(3900 if id == 'a2Chart45' and i == 0 else 2300)
            v = look()
            assert v == dict(open=True, names=N[:lit], lines=ln, scrape=scr, note=note), (id, i, v)
            # 圖在畫面裡、沒有蓋住對話文字
            box = p.evaluate("()=>{const a=document.querySelector('.lamp-chart').getBoundingClientRect(),b=document.querySelector('.rcq-modal').getBoundingClientRect();return [a.top,a.bottom,b.top,a.left,a.right,b.left,innerHeight]}")
            assert box[0] >= 0 and box[1] <= box[6] and box[3] >= 0 and (box[1] <= box[2] + 2 or box[4] <= box[5] + 2), box
            k += 1; shot(f'{k:02d}_{id}_{i}')
            p.click('.rcq-modal .rcq-go'); p.wait_for_timeout(120)
        p.wait_for_timeout(200)
        assert not look()['open'], '對話結束圖要收起來'
    assert p.evaluate("q.view().step") == 4
    assert not errs, errs
    b.close()
    print('對圖三步、每一句的燈與線、收起來都通過')
