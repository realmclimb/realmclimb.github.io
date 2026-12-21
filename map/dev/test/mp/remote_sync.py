"""從儲存庫根目錄執行 python3 map/dev/test/mp/remote_sync.py
需 Python Playwright、Chromium、Node、three@0.128.0 和 ws（同 mp_test.py）。
兩個獨立遊戲頁面共用本機中繼。只略過繪圖，保留遊戲更新、位置插值及名牌 DOM。
"""
import json
import subprocess
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from tempfile import TemporaryDirectory

from playwright.sync_api import TimeoutError as PlaywrightTimeout, sync_playwright
sys.dont_write_bytecode = True
from relay_port import relay_port

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / 'smoke'), str(HERE.parent / 'perf')]
import smoke
from quality import software_gl


def client(browser, url, name, errors):
    page = browser.new_page(viewport={'width': 640, 'height': 360})
    page.on('pageerror', lambda e: errors.append((name, str(e))))
    files = smoke.scripts()
    for src in files:
        page.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    page.route('**/test/fake-supabase/client.js', lambda r: r.fulfill(
        path=HERE / 'fake_client.js', content_type='application/javascript'))
    page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    page.add_init_script(f'localStorage.rc_name = {json.dumps(name)}')
    page.add_init_script("""localStorage.rc_cid = 'hero'
        localStorage.rc_look = btoa('{"sex":"m"}')
        localStorage.rc_title_hero = JSON.stringify({own:['lamp1','lynx'],on:null})
        window.lines = []
        addEventListener('rc:chat', e => { if (!e.detail.me) lines.push(e.detail) })
        window.peer = () => [...RCMP.remotes.values()][0]
    """)
    page.goto(url, wait_until='domcontentloaded')
    page.wait_for_function("""() => {
        const d = window.__dbg
        if (!d) return false
        d.manual(true)
        d.renderer.render = () => {}
        return d.heroRoot && window.__titles && window.RCMP?.connected && RCMP.writable
    }""", polling=300, timeout=180000)
    print(name, '已連線', flush=True)
    return page


def expect(page, step, predicate, arg=None):
    try:
        page.wait_for_function(predicate, arg=arg, timeout=15000, polling=80)
    except PlaywrightTimeout as exc:
        state = page.evaluate("""() => ({
            mp: RCMP.dbg(), title: peer()?.title?.textContent, samples: peer()?.ns,
            party: RC_PARTY.state(), lines
        })""")
        raise AssertionError(f'{step} 逾時，接收端狀態 {state}') from exc
    print('通過', step, flush=True)


def check(browser, url):
    errors = []
    a = client(browser, url, '渡工甲', errors)
    b = client(browser, url, '旅人乙', errors)
    for page in (a, b):
        page.evaluate('() => { setInterval(() => __dbg.frame(), 40) }')
    for page, name in [(a, '旅人乙'), (b, '渡工甲')]:
        expect(page, f'看見{name}', 'name => RCMP.remotes.size === 1 && peer()?.name === name', name)

    # 甲移到草地後小步移動。舊版在寫入時間環前已經設過座標，
    # 所以除了插值後的座標和名牌，還要確認位置樣本真的有入環。
    def move(x, title):
        a.evaluate('x => __dbg.teleport(x, 239)', x)
        expect(b, f'{title or "無稱號"} 移動至 {x},239', """([x, title]) => {
            const r = peer()
            return r && r.ns > 0 && Math.hypot(r.x-x, r.y-239) < .15 &&
                (title ? r.title?.textContent === title && r.lab.d.contains(r.title)
                       : !r.title && !r.lab.d.textContent.includes('《'))
        }""", [x, title])

    def equip(key):
        if not a.evaluate('id => __titles.api.equip(id)', key):
            raise AssertionError(f'無法切換稱號 {key}')

    equip('lamp1')
    move(407, '《點燈人》')
    move(410, '《點燈人》')
    equip('lynx')
    move(412, '《夜鉤猞獵人》')
    equip(None)
    move(408, None)

    for sender, receiver, name, text in [(a, b, '渡工甲', '渡船集合'), (b, a, '旅人乙', '收到')]:
        sender.evaluate('s => RC_CHAT.say(s)', text)
        expect(receiver, f'收到{name}的聊天', """([name,text]) =>
            lines.some(line => line.name === name && line.text === text)""", [name, text])

    leader = a.evaluate('RC_PARTY.state().me')
    member = b.evaluate('RC_PARTY.state().me')
    invite = a.evaluate('id => RC_PARTY.invite(id)', member)
    if not invite['ok']:
        raise AssertionError(invite)
    expect(b, '收到組隊邀請', 'id => RC_PARTY.state().incoming.some(v => v.peer === id)', leader)
    if not b.evaluate('id => RC_PARTY.accept(id)', leader):
        raise AssertionError('接受邀請失敗')
    team = a.evaluate('RC_PARTY.state().id')
    for page, role in [(a, '隊長'), (b, '隊員')]:
        expect(page, role + '同步兩人隊伍', """([team,leader,member]) => {
            const s = RC_PARTY.state()
            return team && s.id === team && s.leader === leader && !s.pending &&
                s.members.length === 2 && [leader,member].every(id => s.members.some(m => m.peer === id))
        }""", [team, leader, member])

    expect(b, '關頁前仍看得見隊長', 'id => RCMP.remotes.has(id)', leader)
    a.close()
    expect(b, '關頁後移除遠端玩家', '() => RCMP.connected && RCMP.remotes.size === 0')
    if errors:
        raise AssertionError(errors)


def main():
    handler = partial(smoke.Local, directory=str(smoke.ROOT))
    with TemporaryDirectory() as tmp, ThreadingHTTPServer(('127.0.0.1', 0), handler) as http:
        log = Path(tmp) / 'relay.log'
        with log.open('w') as out:
            server = subprocess.Popen(['node', str(HERE / 'fake_server.mjs'), '0'], stdout=out)
        try:
            port = relay_port(server, log)
            url = (f'http://127.0.0.1:{http.server_port}/map/index.html?go&q=low&mp=1&nopos'
                   f'&relay=ws://127.0.0.1:{port}/room/realmclimb-08&sbfake=http://127.0.0.1:{port}')
            threading.Thread(target=http.serve_forever, daemon=True).start()
            try:
                with sync_playwright() as pw:
                    with pw.chromium.launch(executable_path=which('chromium'), **software_gl()) as browser:
                        check(browser, url)
            finally:
                http.shutdown()
        finally:
            server.terminate()
            server.wait()


if __name__ == '__main__':
    main()
