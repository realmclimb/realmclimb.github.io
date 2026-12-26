"""一個正式地圖頁、兩個輕量 bot，三端都跑正式 mp.js、room.js 與 WebSocket。"""
import os
import subprocess
import sys
import threading
import time
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'smoke'))
import smoke
from relay_port import relay_port

PORT = int(os.getenv('MPPORT', '0'))
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/party-weak')
OUT.mkdir(parents=True, exist_ok=True)
INIT = """
window.notes=[];window.lines=[]
addEventListener('rc:chat', e=>lines.push(e.detail.text))
addEventListener('rc:party', e=>{if(e.detail.msg)notes.push(e.detail.msg)})
window.state=()=>RC_PARTY.state()
window.partyUIReady=()=>{
  const frame=document.getElementById('rcPartyFrame'), members=state().members
  if(!frame || document.querySelector('#rcPartyInv .card'))return false
  const mates=members.filter(m=>!m.me&&m.online)
  if(!mates.length)return frame.hidden
  const rows=[...frame.querySelectorAll('.mt')]
  return !frame.hidden && rows.length===mates.length && mates.every((m,i)=>
    rows[i].querySelector('strong').textContent===m.name && rows[i].querySelector('.lv').textContent===String(m.lv??'—') &&
    rows[i].querySelector('.cr').hidden===!m.leader)
}
"""


def client(browser, port, name, errors, files):
    p = browser.new_page()
    p.set_default_timeout(22000)
    p.on('pageerror', lambda e: errors.append((name, str(e))))
    p.on('console', lambda m: errors.append((name, m.text)) if '組隊同步失敗' in m.text else None)
    p.add_init_script(INIT + f"localStorage.rc_name='{name}'")
    for src in files:
        p.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    p.route('**/test/fake-supabase/client.js', lambda r: r.fulfill(path=HERE / 'fake_client.js', content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    p.route('https://accounts.google.com/**', lambda r: r.fulfill(body='', status=404))
    # bot 只替代場景、名牌與位置，組隊和聊天封包全部交由正式模組產生。
    bot = name != '阿蘭'
    page = 'dev/test/mp/party_bot' if bot else 'index'
    if name == '小美':
        # T149：延遲模組完成，超過舊版的 10 秒上限。沿用原本的上線時限。
        src = (HERE.parents[2] / 'mp/room.js').read_text()
        p.route('**/mp/room.js*', lambda r: r.fulfill(
            body='await new Promise(r=>setTimeout(r,11500));window.lateRoom=true;\n' + src,
            content_type='application/javascript'))
    response = p.goto(f'http://127.0.0.1:{port}/map/{page}.html?go&q=low&mp=1&nopos&relay=ws://127.0.0.1:{PORT}/room/realmclimb-08&sbfake=http://127.0.0.1:{PORT}', wait_until='domcontentloaded')
    assert response.ok, response.status
    if not bot:
        p.wait_for_function("""()=>{
          const d=window.__dbg
          if(!d)return false
          d.manual(true)
          return d.heroActs?.Idle && window.__mpHost && window.RC_PARTY
        }""", timeout=180000)
        p.evaluate("""()=>{
          document.getElementById('load')?.remove()
          __dbg.renderer.render=()=>{}
          __dbg.teleport(560,240)
          setInterval(()=>__dbg.frame(1),60)
        }""")
    p.wait_for_function('window.RC_PARTY?.online')
    if name == '小美':
        assert p.evaluate('window.lateRoom'), '未重播延遲載入'
    if bot:
        p.evaluate("__mpRoom.presence({s:[565,240,1,0,'Idle',0,1,0,0]})")
    return p


def check(pages, relay):
    a, b, c = pages
    ids = {p: p.evaluate('state().me') for p in pages}

    def ready():
        for p in pages:
            # chat.test.mjs 規定首份完整快照之前的話視為歷史。附近名單在重連時仍可能是舊快取。
            p.wait_for_function('''RC_PARTY.online && RC_PARTY.nearby().length===2 &&
                __mpRoom.peers().filter(p=>!p.isMe && p.sayBase!=null).length===2''')

    def invite(p, q):
        r = p.evaluate('id=>RC_PARTY.invite(id)', ids[q])
        assert r['ok'] and '已邀請' in r['msg'], r

    def card(p, q):
        p.wait_for_function('id=>state().incoming.some(v=>v.peer===id)', arg=ids[q])
        if p == a:
            p.wait_for_selector(f'#rcPartyInv [data-p="{ids[q]}"]')

    def act(p, method, q=None):
        assert p.evaluate("([method,id])=>RC_PARTY[method](id)", [method, ids.get(q)]), method

    def agree(*team):
        # 同一個取樣週期比對三端，亦檢查隊外的人、邀請卡及未確認狀態。
        until = time.monotonic() + 23
        expected = [ids[p] for p in team]
        while time.monotonic() < until:
            states = {p: p.evaluate('state()') for p in pages}
            if all(not s['incoming'] and not s['invited'] and not s['pending'] and
                   s['leader'] == (expected[0] if p in team else '') and
                   s['id'] == (states[team[0]]['id'] if p in team else '') and
                   [m['peer'] for m in s['members']] == (expected if p in team else [])
                   for p, s in states.items()) and a.evaluate('partyUIReady()'):
                return
            a.wait_for_timeout(120)
        raise AssertionError((list(states.values()), a.evaluate("document.querySelector('#rcPartyFrame')?.outerHTML")))

    def cut(p, ms):
        relay.stdin.write(f'{ids[p]} {ms}\n')
        relay.stdin.flush()
        p.wait_for_function('!RC_PARTY.online')
        print('中繼中斷', ms, 'ms')

    ready()
    invite(a, b)
    card(b, a)
    cut(a, 3000)
    b.wait_for_function('!state().incoming.length')
    assert a.evaluate("!state().id && notes.includes('連線中斷，邀請已取消')")
    ready()
    agree()
    invite(a, b)
    card(b, a)
    act(a, 'leave')
    agree()
    print('通過 邀請中斷線，重連後可立即重邀')
    invite(b, a)
    invite(c, a)
    card(a, b)
    card(a, c)
    assert a.evaluate("([b,c])=>[RC_PARTY.accept(b), RC_PARTY.accept(c), RC_PARTY.decline(c)]",
                      [ids[b], ids[c]]) == [True, False, True]
    agree(b, a)
    assert a.evaluate("notes.some(t=>t.includes('無法接受其他邀請'))")
    assert c.evaluate("!notes.some(t=>t.includes('加入了隊伍')) && notes.some(t=>t.includes('婉拒'))")
    act(a, 'leave')
    agree()
    print('通過 同時兩張邀請只接受一張，另一張可婉拒')
    invite(b, a)
    card(a, b)
    act(b, 'leave')
    agree()
    print('通過 撤回卡片')
    invite(b, a)
    card(a, b)
    # 同一個發送週期留下接受回覆，但最新的隊伍已清空。隊長不應播報加入。
    b.evaluate('notes.length=0')
    assert a.evaluate('id=>RC_PARTY.accept(id) && RC_PARTY.leave()', ids[b])
    agree()
    assert not b.evaluate("notes.some(t=>t.includes('加入了隊伍'))")
    print('通過 接受後立即離開不誤報加入')
    invite(b, a)
    card(a, b)
    a.click('#rcPartyInv [data-dec]')
    agree()
    assert b.evaluate("notes.some(t=>t.includes('婉拒'))")
    print('通過 婉拒及提示')
    invite(a, b)
    invite(a, c)
    for p in [b, c]:
        card(p, a)
        act(p, 'accept', a)
    a.wait_for_function('state().members.length===3')
    order = [next(p for p in pages if ids[p] == m['peer']) for m in a.evaluate('state().members')]
    agree(*order)
    print('通過 三人接受及名單')
    # 遠端最後座標不再有效時，不沿用舊的距離。站著不動則仍應顯示。
    for x, hint in [(601, '較遠・41 公尺'), ('?', '—'), (601, '較遠・41 公尺')]:
        c.evaluate("x=>__mpRoom.presence({s:[x,240,1,0,'Idle',0,1,0,0]})", x)
        a.wait_for_function("t=>document.querySelector('#rcPartyFrame small')?.textContent===t", arg=hint)

    cut(c, 3000)
    agree(a, b)
    ready()
    agree(a, b)
    assert c.evaluate("notes.includes('連線中斷，已離開隊伍')")
    assert a.evaluate("!document.querySelector('#rcPartyFrame small')")
    c.evaluate("__mpRoom.presence({s:[565,240,1,0,'Idle',0,1,0,0]})")
    invite(a, c)
    card(c, a)
    act(c, 'accept', a)
    agree(a, b, c)
    print('通過 隊員斷線只移除該員，重連後可重新加入')
    act(a, 'kick', c)
    agree(a, b)
    assert c.evaluate("notes.includes('你已被移出隊伍')")
    act(b, 'leave')
    agree()
    print('通過 踢人、離隊及清空')
    invite(a, b)
    invite(b, a)
    card(a, b)
    card(b, a)
    act(a, 'accept', b)
    act(b, 'accept', a)
    agree(*sorted([a,b], key=ids.get))
    act(a, 'leave')
    agree()
    print('通過 互邀同時接受')
    invite(a, b)
    card(b, a)
    act(b, 'accept', a)
    agree(a, b)
    invite(a, c)
    card(c, a)
    act(c, 'accept', a)
    agree(a, b, c)
    cut(a, 3000)
    for p in [b, c]:
        p.wait_for_function("!state().id && notes.some(t=>t.includes('隊長已離線'))")
    assert a.evaluate("!state().id && RC_PARTY.invite('小美').msg==='目前沒有連線，無法組隊'")
    ready()
    agree()
    assert a.evaluate("notes.includes('連線中斷，隊伍已解散')")
    print('通過 隊長斷線及重連')
    for p, prefix in zip(pages, 'ABC'):
        p.evaluate("k=>{for(let i=0;i<8;i++) RC_CHAT.say(k+i)}", prefix)
    for p in pages:
        p.wait_for_function('lines.length>=24')
        for prefix in 'ABC':
            assert [t for t in p.evaluate('lines') if t.startswith(prefix)] == [prefix+str(i) for i in range(8)]
    print('通過 三端連發各八句，依發送者順序、不重複')
    cut(a, 6000)
    assert a.evaluate('RC_CHAT.online()===0')
    a.keyboard.press('Enter')
    a.fill('#rcChat input', '離線測試')
    a.keyboard.press('Enter')
    a.wait_for_function("document.querySelector('#rcChat .log').textContent.includes('只有你看得到')")
    b.evaluate("RC_CHAT.say('離線期間')")
    ready()
    b.evaluate("RC_CHAT.say('回來了')")
    a.wait_for_function("lines.includes('回來了')")
    assert '離線期間' not in a.evaluate('lines')
    for p in pages:
        assert p.evaluate("lines.filter(t=>t==='離線測試').length") == int(p == a)
        assert len(p.evaluate('lines.filter(t=>/^[ABC][0-7]$/.test(t))')) == 24
    agree()
    print('通過 重連不重播聊天')


def main():
    global PORT
    files, errors, pages = smoke.scripts(), [], []
    with (OUT / 'server.log').open('w') as log, ThreadingHTTPServer(
        ('127.0.0.1', 0), partial(smoke.Local, directory=str(smoke.ROOT))
    ) as hs, sync_playwright() as pw:
        threading.Thread(target=hs.serve_forever, daemon=True).start()
        relay = subprocess.Popen(['node', str(HERE/'fake_server.mjs'), str(PORT)],
                                 env=dict(os.environ, MP_WEAK='1'), text=True, stdin=subprocess.PIPE, stdout=log)
        try:
            PORT = relay_port(relay, OUT / 'server.log')
            browser = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
            for name in ['阿蘭', '小美', '阿強']:
                pages.append(client(browser, hs.server_port, name, errors, files))
            assert relay.poll() is None, '假中繼啟動失敗，請檢查 MPPORT'
            check(pages, relay)
            assert not errors, errors
            trace = (OUT / 'server.log').read_text()
            assert ' burst' in trace, '未觸發連發第八句丟包'
            print('中繼捨棄訊息數', trace.count('DROP '), '（含一次連發第八句）')
        except Exception:
            print(errors[:5])
            for p in pages:
                print(p.evaluate('[state(),notes,lines,RC_PARTY.nearby()]'))
            raise
        finally:
            relay.terminate()
            relay.wait()
            hs.shutdown()


if __name__ == '__main__':
    main()
