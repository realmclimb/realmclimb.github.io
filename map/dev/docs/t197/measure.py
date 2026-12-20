"""在 map 目錄以 T195 的 PC 測試環境量測單獸。"""
import argparse, json, subprocess, sys, threading
from pathlib import Path

root = Path(__file__).resolve().parent


def script():
    src = (root.parent/'t195/sim.js').read_text()
    def add(marker, replacement):
        nonlocal src
        assert src.count(marker) == 1
        src = src.replace(marker, replacement)
    add("let result = 'timeout'", (root/'observe.js').read_text()+"\nlet result='timeout'")
    add('cbMobBody(m, g)', 'cbMobBody(m, g);observe(m,prev,g,time)')
    add('      firstThird,','      stops,longest,winds,near,minGap,nearGap,early,')
    return src


def run(page, file, worker=0, workers=1):
    for sp, count in [('lynx',5000), ('boar',600), ('wolf',600)]:
        for j in range(count):
            if (j//3)%workers != worker:
                continue
            model = j%3
            opts = dict(sp=sp,lv={'wolf':2,'boar':1,'lynx':3}[sp],seed=19500+j//3,
                        expert=model==2,regular=model==1,pots=2 if sp=='lynx' else 0)
            row=page.evaluate('battle',opts)
            file.write(json.dumps(row,separators=(',',':'))+'\n')
            if j%3==2:
                file.flush()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--before', action='store_true', help='使用修前的戰鬥模組')
    parser.add_argument('--worker', type=int, default=0)
    parser.add_argument('--workers', type=int, default=1)
    args = parser.parse_args()
    if not 0 <= args.worker < args.workers:
        parser.error('分片編號必須從 0 開始，且小於分片總數')
    sys.dont_write_bytecode = True
    from http.server import ThreadingHTTPServer
    from functools import partial
    from shutil import which
    here = Path(__file__).resolve().parent
    sys.path.insert(0, str(here.parents[1] / 'test/perf'))
    from quality import Local, ROOT, scripts, software_gl, sync_playwright

    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=which('chromium'), **software_gl())
        p = b.new_page()
        for src, path in scripts().items():
            p.route(src, lambda r, request, path=path: r.fulfill(path=path, content_type='application/javascript'))
        p.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        p.add_init_script("localStorage.rc_name='測試';localStorage.rc_cid='t195';localStorage.rc_tut=JSON.stringify({version:1,done:['move','camera','elaine','journal'],ready:[]})")
        html = (ROOT/'map/index.html').read_text()
        if args.before:
            # 只在本次測試的記憶體中替換，工作樹和部署頁面不變。
            old = subprocess.check_output(
                ['git','show','4e6bf03:map/dev/combat/combat.js'], cwd=root, text=True)
            start = html.index('// ===== COMBAT BEGIN =====')
            end = html.index('// ===== COMBAT END =====', start)
            html = html[:start] + old.rstrip() + html[end+len('// ===== COMBAT END ====='):]
        html = html.replace('function frame(dt,t){', 'window.sim197=()=>{'+script()+'};function frame(dt,t){')
        p.route('**/map/index.html?*', lambda r: r.fulfill(body=html,content_type='text/html'))
        p.on('pageerror',lambda e: print(str(e)[:160],file=sys.stderr))
        p.goto(f'http://127.0.0.1:{server.server_port}/map/index.html?q=low&mp=0&go', wait_until='commit')
        p.wait_for_function("window.__dbg?.creaturesReady&&__dbg.sceneryReady&&!!window.__inv&&!document.querySelector('#load')",polling=300,timeout=360000)
        p.evaluate('__dbg.manual(true);sim197()')
        run(p, sys.stdout, args.worker, args.workers)
        b.close()
