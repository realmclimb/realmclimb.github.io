"""T116。依賴同 smoke.py。加 --compare <基準提交> 比對並把軌跡截圖寫入指定目錄。"""
import argparse
import base64
import csv
import json
import statistics
import subprocess
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'smoke'))
import smoke

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--quality', choices=['low', 'mid', 'high'], default='low')
parser.add_argument('--compare')
parser.add_argument('--out', type=Path)
parser.add_argument('--survey', action='store_true', help='T143 出生區追擊普查')
parser.add_argument('--wolf-seeds', action='store_true', help='低畫質灰狼 #69 固定站位重播 128 種組合')
parser.add_argument('--seed', type=int, default=143)
args = parser.parse_args()
if args.wolf_seeds:
    if args.quality != 'low' or args.survey or not args.out:
        parser.error('--wolf-seeds 只用 low，請指定 --out 並與 --survey 分開跑')
    with (HERE.parents[1] / 'docs/t143/cases.csv').open() as stream:
        case = next(r for r in csv.DictReader(stream) if r['q'] == 'low' and r['id'] == '69')
        wolf = {key: float(case[key]) for key in ('x', 'y', 'h', 'hx', 'hy', 'rad', 'tx', 'ty')}
if args.survey and not args.out:
    parser.error('--survey 需指定 --out')
html = (smoke.ROOT / 'map/index.html').read_text()
hook = (HERE / ('survey.js' if args.survey or args.wolf_seeds else 'chase.js')).read_text()
handler = partial(smoke.Local, directory=str(smoke.ROOT))
with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    browser = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
    url = f'http://127.0.0.1:{server.server_port}/map/index.html?go&q={args.quality}'
    for rev in ([args.compare, None] if args.compare else [None]):
        page = browser.new_page(viewport={'width': 1080, 'height': 700})
        src = html
        if rev:
            old = subprocess.check_output(['git', 'show', rev + ':map/dev/combat/combat.js'], cwd=HERE).decode()
            src = src.replace((HERE.parents[1] / 'combat/combat.js').read_text().strip(), old)
            assert src != html
        src = src.replace('window.__ok=true;', hook + '\nwindow.__ok=true;')
        page.route(url, lambda r: r.fulfill(body=src, content_type='text/html; charset=utf-8'))
        files = smoke.scripts()
        for path in files:
            page.route(path, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
        page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        page.on('pageerror', lambda e: print(e))
        page.goto(url, wait_until='domcontentloaded')
        page.wait_for_function("""() => {
          const d=window.__dbg
          if(!d)return false
          d.manual(true)
          return d.heroActs?.Idle && d.creaturesReady && d.sceneryReady
        }""", polling=100, timeout=120000)
        assert page.evaluate('__dbg.quality') == args.quality
        label = 'before' if rev else 'after'
        if args.wolf_seeds:
            data = page.evaluate('([seed,p])=>survey(seed,p)', [args.seed, wolf])
            args.out.mkdir(parents=True, exist_ok=True)
            (args.out / (label + '.json')).write_text(json.dumps(data))
            issues = [r['roll'] for r in data if not r['hit'] or r['stall'] > 45]
            print(label, '灰狼 #69 未命中或停滯', issues, flush=True)
            page.close()
            continue
        if args.survey:
            dest = args.out / label
            dest.mkdir(parents=True, exist_ok=True)
            page.on('console', lambda msg: print(msg.text, flush=True) if msg.text.startswith('T143') else None)
            # 通行範圍改變會使隨機抽樣換號。固定回歸重播 T143 的原始站位，其他種子照常抽樣。
            fixed = []
            if args.seed == 143:
                with (HERE.parents[1] / 'docs/t143/cases.csv').open() as stream:
                    for r in csv.DictReader(stream):
                        if r['q'] == args.quality:
                            assert int(r['id']) == len(fixed)
                            point = {k: float(r[k]) for k in ('x', 'y', 'h', 'hx', 'hy', 'rad', 'tx', 'ty')}
                            fixed.append(dict(point, sp=r['sp'], tags=r['tags'].split(), extra=False if r['extra'] == 'False' else r['extra']))
                assert len(fixed) == 348
            data = page.evaluate('([seed, fixed]) => survey(seed, null, fixed)', [args.seed, fixed])
            report = []
            for sp in sorted({r['sp'] for r in data}):
                group = [r for r in data if r['sp'] == sp and not r['extra']]
                worst = max(group, key=lambda r: (r['stall'], r.get('hit') or 361))
                jpg = page.evaluate('surveyShot', worst['id'])
                (dest / f'{sp}.jpg').write_bytes(base64.b64decode(jpg))
                if sp == 'deer':
                    report.append(f"deer  出生區 {len(group)}  逃離至 26 m 外 {sum(r['furthest'] > 26 for r in group)}  "
                                  f"守候 {sum(bool(r['guard']) for r in group)}  最差 #{worst['id']}")
                    continue
                hits = [r['hit'] / 30 for r in group if r['hit']]
                stalls = sum(r['stall'] > 45 for r in group)
                report.append(f"{sp}  停滯 {stalls}/{len(group)} ({stalls / len(group):.1%})  "
                              f"命中 {len(hits)}  命中中位秒數 {statistics.median(hits) if hits else '-'}  "
                              f"最差 #{worst['id']}  {worst['stall']/30:.2f} 秒")
            for key in ('clip', 'kiteClip', 'overlap', 'circle', 'jitter', 'pinned'):
                report.append(f"{key}  {[r['id'] for r in data if r.get(key)]}")
            report.append(f"未回巢  {[r['id'] for r in data if r['home'] == 900]}")
            summary = '\n'.join(report)
            print(label, args.quality, args.seed, summary, sep='\n', flush=True)
            (dest / 'summary.txt').write_text(summary + '\n')
            for row in data:
                del row['trace']
            (dest / 'rows.json').write_text(json.dumps(data, ensure_ascii=False))
            page.close()
            continue
        data = page.evaluate('runChase', label)
        print(label, data, flush=True)
        if args.out:
            page.locator('#traces').screenshot(path=args.out / (label + '.png'))
        page.close()
    browser.close()
    server.shutdown()
if args.wolf_seeds:
    assert len(data) == 128 and not issues, issues
    sys.exit(0)
if args.survey:
    # 有掩蔽的樣本可能根本沒有合法攻擊角度，保留在分母並列出明細。
    deer = [r for r in data if r['sp'] == 'deer']
    assert len(deer) == 66
    data = [r for r in data if r['sp'] != 'deer']
    issues = [r['id'] for r in data if r['clip'] or r['kiteClip'] or r['overlap']
              or not r['kite'] or not r['resetOK'] or r['home'] == 900
              or ('有阻擋' not in r['tags'] and (not r['hit'] or r['stall'] > 45))]
    issues.extend(r['id'] for r in deer if r['clip'] or r['overlap'] or not r['resetOK'] or r['home'] == 900
                  or (r['furthest'] < 10 and not r['guard']))
    if args.seed == 143:
        # T168：原先 14 個灌木守候點必須命中，只剩岩石與城牆需要守候。
        guard = {281, 319}
        assert len(data) == 348
        for r in data:
            i = r['id']
            if i in guard:
                if r['wind'] or not r['wait'] or (r['resume'] or 0) <= 0:
                    issues.append(i)
                elif i == 319 and (not 322 <= r['guardY'] <= 325 or r['circle'] or r['jitter']):
                    issues.append(i)
            elif i == 249 and r['jitter']:
                issues.append(i)
            elif not r['hit'] or r['guard'] or i in (65, 69, 70, 318) and r['activeStall'] > 45:
                issues.append(i)
    assert not issues, issues
    sys.exit(0)
issues = [r for r in data['rows'] + data['cape'] + data['meadow']
          if not (0 < r['attack'] <= 8 and r['stall'] <= .8)]
assert not issues, (args.quality, issues)
assert len(data['cape']) == 10 and len(data['meadow']) == 7
