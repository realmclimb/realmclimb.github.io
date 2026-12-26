"""冷啟動標題 → 可操作的創角畫面。環境同 smoke.py。可用 --html 換成本機舊版 index.html。"""
import argparse
import os
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'smoke'))
import smoke


def measure(browser, url, html):
    page = browser.new_page(viewport={'width': 1120, 'height': 630})
    page.set_default_timeout(180000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    files = smoke.scripts()
    for src in files:
        page.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    page.route('**/map/index.html?*', lambda r: r.fulfill(path=html, content_type='text/html; charset=utf-8'))
    session = page.context.new_cdp_session(page)
    requests = []
    session.on('Network.requestWillBeSent', lambda e: requests.append(
        (e['wallTime'] * 1000, urlparse(e['request']['url']).path)))
    session.send('Network.enable')
    session.send('Network.setCacheDisabled', {'cacheDisabled': True})
    session.send('Network.emulateNetworkConditions', {
        'offline': False, 'latency': 60, 'downloadThroughput': 2_500_000, 'uploadThroughput': 625_000})
    # 直接觀察正式遊戲的事件。網路請求按發起時間計，包含開放操作時還沒下載完的資源。
    page.add_init_script("""addEventListener('click', e=>{
      if(e.target.id!=='bStart')return
      const start=performance.now(), load=document.getElementById('load')
      const observer=new MutationObserver(()=>{
        if(!load.classList.contains('out'))return
        observer.disconnect()
        const name=document.getElementById('ccName')
        if(!name.disabled && name.getClientRects().length)
          window.entryTimes=[start,performance.now()].map(t=>performance.timeOrigin+t)
      })
      observer.observe(load,{attributes:true})
    },true)""")
    page.goto(url)
    page.click('#bStart')
    page.wait_for_function('window.entryTimes')
    start, end = page.evaluate('entryTimes')
    page.click('#ccRail button:last-child')   # 名字在最後一頁
    page.fill('#ccName', '艾柏旅人')
    assert page.input_value('#ccName') == '艾柏旅人' and not errors, errors
    paths = [p for t, p in requests if start <= t < end and p.startswith('/map/')]
    print(f'開始至創角 {(end-start)/1000:.2f} 秒，地圖請求 {len(paths)}，'
          f'其中 m/ {sum(p.startswith("/map/m/") for p in paths)}', flush=True)
    page.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--html', type=Path, default=smoke.ROOT / 'map/index.html')
    args = parser.parse_args()
    handler = partial(smoke.Local, directory=str(smoke.ROOT))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'), args=[
            '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist',
            '--disable-software-rasterizer', '--enable-gpu'],
            env=dict(os.environ, EGL_PLATFORM='surfaceless', LIBGL_ALWAYS_SOFTWARE='1'))
        measure(browser, f'http://127.0.0.1:{server.server_port}/map/index.html?mp=0&q=low', args.html)
        browser.close()
