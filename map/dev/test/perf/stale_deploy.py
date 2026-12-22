"""剛部署時節點回舊檔：用真的瀏覽器快取量三種情況的請求數與等待時間，並確認會自己痊癒、只重整一次。
本機伺服器照 _redirects／_headers 的做法：rcv-任何雜湊~檔名 都回同名檔，快取一年。在儲存庫根目錄執行 python3 map/dev/test/perf/stale_deploy.py。"""
import re, sys, threading, time
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

sys.path[:0] = [str(Path(__file__).resolve().parents[1] / 'smoke')]
import smoke

TARGET = 'version_watch.mjs'   # 標題畫面就會載入的模組
MOVED = dict(x.split()[:2] for x in (Path(smoke.ROOT) / 'map/_redirects').read_text(encoding='utf-8').splitlines() if x.endswith(' 302'))
S = dict(old=0, heal=True, log=[])


class Pages(smoke.Local):
    def do_GET(self):
        path = self.path.split('?')[0]
        S['log'].append(path)
        self.long = False
        if path[4:] in MOVED:   # _redirects 的 302：原網址不存，存的是轉過去的那個
            self.send_response(302)
            self.send_header('Location', '/map' + MOVED[path[4:]])
            self.send_header('Content-Length', '0')
            return self.end_headers()
        rcv = re.search(r'/rcv-[a-f0-9]{10}~', path)
        file = Path(smoke.ROOT) / re.sub(r'/rcv-[a-f0-9]{10}~', '/', path).lstrip('/')
        self.long = bool(rcv)
        if path.endswith('/map/index.html'):
            html = file.read_text(encoding='utf-8').replace('const rcPages=', 'const rcPages=true||', 1)
            if not S['heal']:
                html = re.sub(r'<script id="rcHeal">[\s\S]*?</script>', '', html)
            return self.reply(html.encode(), 'text/html; charset=utf-8')
        if rcv and path.endswith(TARGET) and S['old'] > 0:
            S['old'] -= 1
            return self.reply(b'/* old */\n' + file.read_bytes(), 'text/javascript')
        self.path = re.sub(r'/rcv-[a-f0-9]{10}~', '/', self.path)
        super().do_GET()

    def reply(self, body, kind):
        self.send_response(200)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        self.send_header('Cache-Control', 'public, max-age=31536000, immutable' if getattr(self, 'long', False) else 'no-cache')
        super().end_headers()


def main():
    http = ThreadingHTTPServer(('127.0.0.1', 0), partial(Pages, directory=str(smoke.ROOT)))
    threading.Thread(target=http.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{http.server_port}/map/index.html?mp=0&q=low'
    bad = []

    def visit(p, name):
        S['log'], loads = [], []
        p.on('domcontentloaded', lambda *_: loads.append(time.time()))
        t = time.time()
        p.goto(url, wait_until='domcontentloaded')
        p.wait_for_function('!bStart.disabled', polling=50)
        ready = time.time() - t
        p.wait_for_timeout(9000)
        rcv = [x for x in S['log'] if '/rcv-' in x]
        print(f'{name}：標題可按 {ready:.2f} 秒，帶章的請求 {len(rcv)} 個（其中 {TARGET} {sum(x.endswith(TARGET) for x in rcv)} 個），載入 {len(loads)} 次', flush=True)
        return ready, len(rcv), len(loads)

    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=127.0.0.1'])
        got = {}
        for heal in (False, True):
            S['heal'], tag = heal, '有核對' if heal else '沒核對'
            c = b.new_context()
            got[heal, '第一次'] = visit(c.new_page(), tag + ' 第一次進站')
            got[heal, '回訪'] = visit(c.new_page(), tag + ' 回訪')
            c.close()
            c = b.new_context()
            S['old'] = 1
            got[heal, '剛部署'] = visit(c.new_page(), tag + ' 剛部署（第一個回應是舊檔）')
            p = c.new_page()
            got[heal, '之後'] = visit(p, tag + ' 剛部署後再開')
            text = p.evaluate("f=>fetch(performance.getEntriesByType('resource').find(e=>e.name.endsWith(f)).name,{cache:'force-cache'}).then(r=>r.text())", TARGET)
            print('   快取裡的內容：' + ('還是舊檔' if text.startswith('/* old */') else '正確'), flush=True)
            if text.startswith('/* old */') == heal:
                bad.append(tag + ' 內容')
            c.close()
        c = b.new_context()
        S['old'] = 10 ** 6   # 節點一直是舊的
        p = c.new_page()
        n = visit(p, '節點一直回舊檔')[2]
        p.wait_for_timeout(32000)
        loads = sum(x.endswith('/map/index.html') for x in S['log'])
        print('   40 秒內共載入', loads, '次', flush=True)
        if loads != 2:
            bad.append('重整次數')
        b.close()
    for k in ('第一次', '回訪'):
        if got[True, k][1:] != got[False, k][1:]:
            bad.append(k + ' 多了請求或重整')
    if got[True, '剛部署'][2] != 2:
        bad.append('剛部署沒有剛好重整一次')
    http.shutdown()
    print('沒過：' + '、'.join(bad) if bad else '全部通過')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
