"""從 map 目錄執行。共用專案 Playwright、three@0.128.0，不連正式站。"""
import argparse
import base64
from functools import partial
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
from shutil import which
import subprocess
import sys
from threading import Thread

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(HERE.parent / 'test' / 'perf'))
from quality import Local, scripts, software_gl, sync_playwright


def capture(page, name, duration, output, filename=None):
    output.mkdir(exist_ok=True, parents=True)
    fps = 30
    total = round(duration * fps)
    film = output / ((filename or name) + '.mp4')
    temporary = film.with_suffix('.part.mp4')
    with subprocess.Popen([
        'ffmpeg', '-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg',
        '-framerate', str(fps), '-i', '-', '-vf', 'scale=in_range=full:out_range=tv,format=yuv420p',
        '-c:v', 'libx264', '-threads', '2', '-preset', 'veryfast', '-crf', '16',
        '-movflags', '+faststart', str(temporary),
    ], stdin=subprocess.PIPE) as proc:
        for index in range(total):
            jpeg = page.evaluate("""([name, t]) => {
                ex.draw(name, t)
                return ex.output.toDataURL('image/jpeg', .94).split(',')[1]
            }""", [name, index * duration / total])
            proc.stdin.write(base64.b64decode(jpeg))
        proc.stdin.close()
        if proc.wait():
            raise RuntimeError('影片輸出失敗 ' + name)
    temporary.replace(film)
    print(film, total, flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--sex', choices=['m','f'], default='m')
    ap.add_argument('--film', type=Path, help='選填錄影目錄')
    ap.add_argument('--rear', action='store_true', help='影片左鏡改拍背面')
    ap.add_argument('--report', type=Path, help='量測明細')
    ap.add_argument('--step', type=int, default=1, help='每幾個頂點檢查一個')
    ap.add_argument('actions', nargs='*')
    args = ap.parse_args()
    if args.step < 1:
        ap.error('頂點間隔需大於零')
    handler = partial(Local, directory=str(ROOT))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'), **software_gl())
        page = browser.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        for url, path in scripts().items():
            page.route(url, lambda route, request, path=path: route.fulfill(
                path=path, content_type='application/javascript'))
        page.goto(f'http://127.0.0.1:{server.server_port}/map/dev/arsenal19/index.html?manual&sex={args.sex}')
        page.wait_for_function('!!window.ex', timeout=90000)
        assert page.evaluate('ex.model.X.api.S.sex') == args.sex
        names = page.evaluate('[...document.querySelectorAll("#act option")].map(o=>o.value)')
        selected = args.actions or names
        unknown = set(selected) - set(names)
        if unknown:
            ap.error('未知動作 ' + ', '.join(unknown))
        times = page.evaluate("""names => Object.fromEntries(names.map(name => {
            const move = ex.moves.find(row => row[0] === name)
            return [name, move[3]]
        }))""", selected)
        data = page.evaluate((HERE / 'probe.js').read_text(),
                             dict(rate=60, step=args.step, choose=selected))
        assert set(data) == set(selected)
        if args.report:
            args.report.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
        failures = []
        for name, values in data.items():
            for part, (depth, time, tag) in values.items():
                if part in ('pull','dn','dtip','chin'):
                    continue
                limit = 0 if part.startswith('clip') else .0005
                # 每秒 60 格，相鄰掛點不得跳超過 10 公分或轉超過 25 度。
                if part == 'travel':
                    limit = 0.1
                elif part == 'rotation':
                    limit = 0.436332
                if depth is None or depth > limit:
                    failures.append((name, part, depth, time, tag))
            print(name, '掌心誤差 mm', round(values['grip'][0]*1000, 3),
                  '裝備離地 mm', round(-values['floor'][0]*1000, 2))
        if args.film:
            if args.rear:
                page.evaluate('ex.rear(true)')
            for name in selected:
                capture(page, name, times[name], args.film, name + ('-rear' if args.rear else ''))
        browser.close()
        server.shutdown()
        if failures or errors:
            raise SystemExit(str(failures + errors))


if __name__ == '__main__':
    main()
