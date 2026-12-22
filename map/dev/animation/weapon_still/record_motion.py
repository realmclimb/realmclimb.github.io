"""由 map 目錄執行。只經本機 HTTP 讀取試裝頁和素材，每格共用錄影與量測的姿勢。"""
import argparse
import base64
import fcntl
import json
import subprocess
import sys
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from threading import Thread

DEV = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(DEV / 'test' / 'perf'))
from quality import Local, scripts, software_gl, sync_playwright


def record(page, weapon, sex, output, select=None, fps=20):
    output.mkdir(exist_ok=True, parents=True)
    clips = page.evaluate('ex.motion.rows.map(r=>r.slice(0,3))')
    if select:
        missing = set(select) - {row[0] for row in clips}
        if missing:
            raise ValueError(f'沒有這些片段 {sorted(missing)}')
    page.evaluate("""async () => {
        const { cameras } = await import('/map/dev/animation/weapon_still/record.mjs')
        window.movie = cameras(THREE, ex)
    }""")
    for key, title, seconds in clips:
        if select and key not in select:
            continue
        name = f'{sex}-{weapon}-{key}'
        total = round(seconds * fps)
        measurements = []
        best = 0
        target = output / (name + '.mp4')
        command = [
            'ffmpeg', '-y', '-loglevel', 'error', '-threads', '1', '-f', 'image2pipe',
            '-c:v', 'mjpeg', '-framerate', str(fps), '-i', '-',
            '-vf', 'scale=in_range=full:out_range=tv,format=yuv420p',
            '-c:v', 'libx264', '-threads', '2', '-preset', 'veryfast', '-crf', '18',
            '-movflags', '+faststart', str(target),
        ]
        with subprocess.Popen(command, stdin=subprocess.PIPE) as proc:
            for i in range(total):
                seconds_in = seconds * i / total
                jpg, data, reach = page.evaluate(
                    "([k,t,dt])=>movie(k,t,dt)", [key, seconds_in, seconds / total])
                frame = base64.b64decode(jpg)
                proc.stdin.write(frame)
                measurements.append([
                    round(1000 * seconds_in), data['cross'], data['back'], round(reach * 1000)])
                if key == ('rack' if weapon == 'bo' else 'back') and abs(reach) > best:
                    best = abs(reach)
                    target.with_suffix('.jpg').write_bytes(frame)
            proc.stdin.close()
            if proc.wait():
                raise RuntimeError(name)
        result = json.dumps([title, fps, measurements], ensure_ascii=False)
        target.with_suffix('.json').write_text(result, encoding='utf-8')
        print(name, '格數', total, '手部交叉格', [i for i, row in enumerate(measurements) if row[1]],
              flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('weapon', choices=['gs', 'sh', 'bo', 'tw', 'st'])
    parser.add_argument('sex', choices=['m', 'f'])
    parser.add_argument('out', type=Path)
    parser.add_argument('--only', nargs='+')
    args = parser.parse_args()
    group = 'weapon19' if args.weapon in ('gs', 'sh') else 'arsenal19'
    handler = partial(Local, directory=str(DEV.parents[1]))
    with open('/tmp/rc_browser.lock', 'a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        with ThreadingHTTPServer(('127.0.0.1', 0), handler) as http, sync_playwright() as pw:
            Thread(target=http.serve_forever, daemon=True).start()
            browser = pw.chromium.launch(executable_path=which('chromium'), **software_gl())
            page = browser.new_page()
            for url, path in scripts().items():
                page.route(url, lambda route, request, path=path: route.fulfill(
                    path=path, content_type='application/javascript'))
            path = f'/map/dev/{group}/index.html?manual&motion={args.weapon}&sex={args.sex}'
            page.goto(f'http://127.0.0.1:{http.server_port}{path}')
            page.wait_for_function('!!window.ex?.motion', timeout=60000)
            record(page, args.weapon, args.sex, args.out, args.only)
            browser.close()
            http.shutdown()


if __name__ == '__main__':
    main()
