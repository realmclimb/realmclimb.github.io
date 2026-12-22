"""真的兩個分頁：新分頁接手時，舊分頁要立刻離開房間；滿員時右上角要說清楚。
正式 mp.js、room.js、transport-ws.js，WebSocket 換成頁面內的假中繼，不出網。在儲存庫根目錄執行 python3 map/dev/test/mp/tab_handoff_test.py。"""
import sys, threading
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
window.relay={full:false,open:0,closed:[],hellos:0}
window.WebSocket=class{
 constructor(){this.readyState=0;relay.open++;setTimeout(()=>{this.readyState=1;this.onopen?.()},5)}
 send(s){const say=o=>setTimeout(()=>this.readyState===1&&this.onmessage?.({data:o}),1);if(s==='ping')return say('pong')
  const m=JSON.parse(s);if(m.t!=='hello')return;relay.hellos++
  if(relay.full){say('{"t":"err","code":"full"}');setTimeout(()=>this.close(4003),5)}else say(JSON.stringify({t:'welcome',members:[{peer:m.peer,uid:'u'}]}))}
 close(code){if(this.readyState===3)return;this.readyState=3;relay.open--;relay.closed.push(code||1005);setTimeout(()=>this.onclose?.({code:code||1005}),1)}}
if(location.search.includes('full'))relay.full=true
window.__mpHost={catOn:{},P:{X:500,Y:220,y:0,head:0},hero:null,ccMode:false,teleport(){}}
</script><script type="module">import './mp/mp.js'</script>'''


def main(pw):
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--proxy-server=127.0.0.1:9', '--proxy-bypass-list=127.0.0.1'])
    ctx = b.new_context()
    serve = lambda r: (r.fulfill(body=page_html, content_type='text/html') if 'handoff.html' in r.request.url
                       else r.continue_() if r.request.url.startswith(site.rsplit('map/', 1)[0]) else r.abort())
    ctx.route('**/*', serve)
    a = ctx.new_page()
    a.goto(url)
    a.wait_for_function("document.querySelector('#mpHud .n').textContent==='線上 1 人'")
    n = ctx.new_page()
    n.goto(url)
    n.wait_for_function('window.RCMP?.connected')
    a.wait_for_selector('#mpAsk')
    a.wait_for_timeout(300)
    assert a.evaluate('[relay.open,relay.closed.length]') == [0, 1], a.evaluate('relay')
    assert a.inner_text('#mpHud .n') == '多人已移到另一個分頁', a.inner_text('#mpHud')
    # 觸發房間原本的自動重連時機，舊分頁也不能再進來。
    a.evaluate("dispatchEvent(new Event('online'))")
    a.wait_for_timeout(6000)
    assert a.evaluate('[relay.open,relay.hellos]') == [0, 1] and n.evaluate('RCMP.connected&&relay.open===1'), a.evaluate('relay')
    print('通過 分頁交接後舊分頁離開房間，新分頁照常')

    p = b.new_context()
    p.route('**/*', serve)
    p = p.new_page()
    p.goto(url + '&full')
    p.wait_for_function("document.querySelector('#mpHud .n').textContent.startsWith('人數已滿')")
    p.evaluate('relay.full=false')
    p.wait_for_function("document.querySelector('#mpHud').className==='on'", timeout=40000)
    print('通過 滿員時說明原因，有空位後自動加入')
    b.close()


with sync_playwright() as pw:
    main(pw)
srv.shutdown()
