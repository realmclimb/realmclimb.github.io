#!/usr/bin/env python3
"""重拍創角介面的圖卡。換了髮型、五官、膚色或引擎之後跑這支；款式清單直接問 cc/cc.js，不用另外登記。
用法：python3 map/dev/creator/cards.py [種類…]   種類：pre face eye brow nose mouth mark beard makeup hair（不寫＝全部）
產生 map/cc/cards/*.webp 和 map/dev/game/creator_cards.mjs。改過 cc.js 記得也跑 dev/test/mp/avatar_parts.py。"""
import base64, hashlib, io, json, re, sys, threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
from PIL import Image
from playwright.sync_api import sync_playwright

MAP = Path(__file__).resolve().parents[2]
OUT, JS = MAP / 'cc/cards', MAP / 'dev/game/creator_cards.mjs'
# 鏡頭：距離、轉角、看的高度、俯角、寬高比
SHOT = {'pre': (1.75, .17, .14, .06, 1.12), 'hair': (1.75, .42, .16, .07, 1.02), 'face': (1.05, 0, -.005, .03, 1.3), 'eye': (.74, 0, .085, .02, 1.75), 'brow': (.78, 0, .115, .02, 1.75),
        'nose': (.68, .42, .02, .02, 1.3), 'mouth': (.68, 0, -.04, .02, 1.3), 'mark': (1.02, 0, .06, .02, 1.45), 'makeup': (.8, 0, .085, .02, 1.45), 'beard': (1.12, .22, -.02, .02, 1.15)}
WIDE = {10: (.12, 2.05), 201: (.42, 2.05), 25: (.42, 2.1), 5: (.42, 1.9), 11: (.42, 1.9), 22: (.42, 1.9), 101: (.42, 1.95)}   # 特別寬的髮型：轉角、距離
W = {'pre': 200, 'hair': 200, 'face': 250, 'eye': 176, 'brow': 176, 'nose': 150, 'mouth': 150, 'mark': 190, 'makeup': 190, 'beard': 170}
COLS = 4


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


def main(only):
    old = json.loads(re.search(r'CARDS = (\{.*\})', JS.read_text(encoding='utf-8')).group(1)) if only and JS.exists() else {}
    shots = {}
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(MAP.parent))) as srv, sync_playwright() as pw:
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--use-angle=swiftshader'])
        p = b.new_page(viewport=dict(width=700, height=600)); p.set_default_timeout(180000)
        p.on('pageerror', lambda e: print('錯誤', str(e)[:400]))
        p.goto(f'http://127.0.0.1:{srv.server_port}/map/dev/creator/cards.html'); p.wait_for_function('window.cards')
        for kind, sex, i, look in p.evaluate('cards.jobs()'):
            if only and kind not in only: continue
            d, yaw, dy, pit, ar = SHOT[kind]
            if look['hair'] in WIDE and kind in ('hair', 'pre'): yaw, d = WIDE[look['hair']]
            png = p.evaluate('([o,v])=>cards.shoot(o,v)', [look, [d, yaw, dy, pit, ar]])
            im = Image.open(io.BytesIO(base64.b64decode(png.split(',')[1]))).convert('RGB').resize((W[kind], round(W[kind] / ar)), Image.LANCZOS)
            shots.setdefault((kind, sex), []).append((i, im))
        b.close()
    OUT.mkdir(parents=True, exist_ok=True); size = 0
    for (kind, sex), items in shots.items():
        w, h = items[0][1].size; rows = -(-len(items) // COLS); sheet = Image.new('RGB', (w * COLS, h * rows), (27, 44, 66))
        for n, (_, im) in enumerate(items): sheet.paste(im, (n % COLS * w, n // COLS * h))
        f = OUT / f'{kind}_{sex}.webp'; sheet.save(f, 'WEBP', quality=80, method=6); size += f.stat().st_size
        old[kind + sex] = dict(file=f'../../cc/cards/{f.name}?v={hashlib.sha256(f.read_bytes()).hexdigest()[:10]}', cols=COLS, rows=rows, ids=[i for i, _ in items])
    JS.write_text('/* dev/creator/cards.py 產生，不要手改。每張圖集裡依序是哪些款式的編號 */\nexport const CARDS = ' + json.dumps(old, separators=(',', ':')) + '\n', encoding='utf-8')
    print('圖卡', sum(map(len, shots.values())), '張', size // 1024, 'KB')


main(sys.argv[1:])
