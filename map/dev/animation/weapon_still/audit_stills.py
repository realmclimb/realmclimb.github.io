"""桌面靜態試裝。從 map 執行，使用專案的本機測試環境及瀏覽器鎖。"""
import argparse
import base64
import fcntl
import json
import sys
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from threading import Thread

DEV = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(DEV / 'test' / 'perf'))
from quality import Local, scripts, software_gl, sync_playwright

GROUPS = {'weapon19': ('gs', 'sh60', 'sh65'), 'arsenal19': ('bo', 'st', 'tw')}


def check(key, data):
    report = data['report']
    sex, weapon, pose = key.split('-')
    assert sex in ('m', 'f') and pose in ('back', 'idle')
    assert set(data['crosses']) == {'Left', 'Right'}
    assert not any(data['crosses'].values()), (key, data['crosses'])
    assert data['handsApart'] > 0, key
    # 束帶、握把與固定件在接合處相接。分開驗本體對人及相鄰武器。
    for name, value in report.items():
        if '-' in name:
            if name in ('sword-shield', 'bag-bow', 'bow-bag', 'bag-string', 'right-left'):
                assert value['mm'] > 0, (key, name, value)
            continue
        assert value['floor'] > 0 and value['mm'] > 0, (key, name, value)
        if (pose == 'back' and name != 'string') or name == 'bag':
            assert 20 <= value['mm'] <= value['back'] <= 40, (key, name, value)
    if pose == 'idle' and weapon.startswith('sh'):
        guard = data['guard']
        assert 0 < guard['arm'] <= 50 and guard['chin'] > 0, (key, guard)
    if pose == 'idle':
        expect = {'bo': {'Left'}, 'st': {'Right'}}.get(weapon, {'Left', 'Right'})
        assert set(data['finger']) == expect, key
        for side, digits in data['finger'].items():
            assert set(digits) == {'Thumb', 'Index', 'Middle', 'Ring', 'Pinky'}
            assert all(0 < v < 5 for v in digits.values()), (key, side, digits)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('group', choices=GROUPS)
    parser.add_argument('out', type=Path)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    results = {}
    handler = partial(Local, directory=str(DEV.parents[1]))
    with open('/tmp/rc_browser.lock', 'a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
            Thread(target=server.serve_forever, daemon=True).start()
            browser = pw.chromium.launch(executable_path=which('chromium'), **software_gl())
            page = browser.new_page()
            errors = []
            page.on('pageerror', lambda err: errors.append(str(err)))
            for url, path in scripts().items():
                page.route(url, lambda route, request, path=path: route.fulfill(
                    path=path, content_type='application/javascript'))
            for weapon in GROUPS[args.group]:
                for sex in ('m', 'f'):
                    for pose in ('idle', 'back'):
                        key = f'{sex}-{weapon}-{pose}'
                        cm = weapon[2:] or '60'
                        path = (f'/map/dev/{args.group}/index.html?still={weapon[:2]}'
                                f'&sex={sex}&pose={pose}&cm={cm}&measure')
                        page.goto(f'http://127.0.0.1:{server.server_port}{path}')
                        page.wait_for_function('!!window.ex?.report', timeout=60000)
                        assert not errors, errors
                        data = page.evaluate('ex.report')
                        data['url'] = path
                        check(key, data)
                        results[key] = data
                        jpg = page.evaluate("ex.sheet.toDataURL('image/jpeg',.956).split(',')[1]")
                        (args.out / f'{key}.jpg').write_bytes(base64.b64decode(jpg))
                        print(key, '通過')
            browser.close()
            server.shutdown()
    (args.out / 'measure.json').write_text(json.dumps(results, indent=2) + '\n')


if __name__ == '__main__':
    main()
