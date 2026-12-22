"""真的兩個分頁：新分頁接手時，舊分頁要立刻離開房間；滿員時右上角要說清楚。
正式 mp.js、room.js、transport-ws.js，中繼由 Playwright 攔截，不出網。在儲存庫根目錄執行 python3 map/dev/test/mp/tab_handoff_test.py。"""
import json, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'smoke'))
import smoke

srv = ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(smoke.ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
site = f'http://127.0.0.1:{srv.server_port}/map/'
url = site + 'handoff.html?mp=1&relay=ws://127.0.0.1:9/room'
# 只載入多人模組，用最小的地圖接口代替整張 3D 地圖。
page_html = '''<!doctype html><meta charset="utf-8"><body><script>
window.__mpHost={catOn:{},P:{X:500,Y:220,y:0,head:0},hero:null,ccMode:false,teleport(){}}
</script><script type="module">import './mp/mp.js'</script>'''


def main(pw):
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--proxy-server=127.0.0.1:9', '--proxy-bypass-list=127.0.0.1'])
    ctx = b.new_context()
    ctx.route('**/*', lambda r: r.fulfill(body=page_html, content_type='text/html') if 'handoff.html' in r.request.url
              else r.continue_() if r.request.url.startswith(site.rsplit('map/', 1)[0]) else r.abort())
    state = dict(full=False, live=[], closed=[])

    def relay(ws):
        def got(m):
            if m == 'ping':
                return ws.send('pong')
            m = json.loads(m)
            if m['t'] != 'hello':
                return
            if state['full']:
                ws.send(json.dumps(dict(t='err', code='full')))
                return ws.close(code=4003, reason='full')
            state['live'].append(m['peer'])
            ws.send(json.dumps(dict(t='welcome', members=[dict(peer=x, uid='u') for x in state['live']])))
            ws.on_close(lambda code, reason: (state['live'].remove(m['peer']), state['closed'].append(code)))
        ws.on_message(got)
    ctx.route_web_socket('**/room', relay)

    a = ctx.new_page()
    a.goto(url)
    a.wait_for_function("document.querySelector('#mpHud .n').textContent==='線上 1 人'")
    first = state['live'][0]
    n = ctx.new_page()
    n.goto(url)
    n.wait_for_function('window.RCMP?.connected')
    a.wait_for_selector('#mpAsk')
    a.wait_for_timeout(300)
    assert first not in state['live'] and len(state['live']) == 1 and state['closed'] == [1000], state
    assert a.inner_text('#mpHud .n') == '多人已移到另一個分頁', a.inner_text('#mpHud')
    # 觸發房間原本的自動重連時機，舊分頁也不能再進來。
    a.evaluate("dispatchEvent(new Event('online'))")
    a.wait_for_timeout(6000)
    assert len(state['live']) == 1 and n.evaluate('RCMP.connected'), state
    print('通過 分頁交接後舊分頁離開房間，新分頁照常')

    state['full'] = True
    c = b.new_context()
    c.route('**/*', lambda r: r.fulfill(body=page_html, content_type='text/html') if 'handoff.html' in r.request.url
            else r.continue_() if r.request.url.startswith(site.rsplit('map/', 1)[0]) else r.abort())
    c.route_web_socket('**/room', relay)
    p = c.new_page()
    p.goto(url)
    p.wait_for_function("document.querySelector('#mpHud .n').textContent.startsWith('人數已滿')")
    state['full'] = False
    p.wait_for_function("document.querySelector('#mpHud').className==='on'", timeout=40000)
    print('通過 滿員時說明原因，有空位後自動加入')
    b.close()


with sync_playwright() as pw:
    main(pw)
srv.shutdown()
