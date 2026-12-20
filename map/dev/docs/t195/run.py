"""從 map 目錄執行 python3 dev/docs/t195/run.py > trials.csv，沿用 PC 效能測試環境。"""
import sys, threading, csv
from pathlib import Path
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
    html = html.replace('function frame(dt,t){', 'window.sim195=()=>{'+(here/'sim.js').read_text()+'};function frame(dt,t){')
    p.route('**/map/index.html?*', lambda r: r.fulfill(body=html,content_type='text/html'))
    p.on('pageerror',lambda e: print(str(e)[:160],file=sys.stderr))
    p.goto(f'http://127.0.0.1:{server.server_port}/map/index.html?q=low&mp=0&go', wait_until='commit')
    p.wait_for_function("window.__dbg?.creaturesReady&&__dbg.sceneryReady&&!!window.__inv&&!document.querySelector('#load')",polling=300,timeout=150000)
    p.evaluate('__dbg.manual(true);sim195()')
    if '--grid' in sys.argv:
        from grid import run
        run(p, sys.stdout, confirm='--confirm' in sys.argv)
        b.close()
        raise SystemExit
    writer = None
    def series(label, sp, lv, n=1, pots=0, expert=False, hp=1, atk=1):
        global writer
        options = dict(sp=sp, lv=lv, n=n, pots=pots, expert=expert, hp=hp, atk=atk)
        for first in range(19500, 19564, 8):
            runs = p.evaluate('([o,s])=>Array.from({length:8},(_,i)=>battle({...o,seed:s+i}))', [options, first])
            if not writer:
                writer = csv.DictWriter(sys.stdout, lineterminator='\n', fieldnames=['case', *runs[0]])
                writer.writeheader()
            for row in runs:
                assert row['start'] > 0 and row['used'] <= pots
                assert not row['parry'] or expert
                assert row['result'] != 'win' or row['left'] == 0
                writer.writerow(dict(case=label, **row))
            sys.stdout.flush()

    for species, level, count in [('deer',1,1), ('boar',1,1), ('boar',2,1), ('wolf',2,1),
                                  ('wolf',2,2), ('wolf',2,3), ('lynx',3,1)]:
        for trained in (False, True):
            series('base', species, level, count, 2 if species == 'lynx' else 0, trained)
    series('supply', 'wolf', 2, n=2, pots=2)
    series('supply', 'wolf', 2, n=3, pots=2)
    series('level', 'lynx', 4, pots=2)
    series('half', 'lynx', 3, pots=2, hp=.5)
    series('story', 'lynx', 3, pots=2, hp=.25, atk=.5)
    series('story', 'lynx', 3, pots=2, hp=.25, atk=.5, expert=True)
    b.close()
