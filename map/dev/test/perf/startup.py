"""首次進站到創角。依賴同 smoke.py，保留 HTTP 與模型快取，不用 Playwright route。"""
import argparse
import gzip
import json
import re
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'smoke'))
import smoke


class Server(smoke.Local):
    # 將外部腳本映射到本機；同一組冷暖啟共用來源。排除字型、登入和多人服務。
    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/favicon.ico':
            self.send_response(204)
            self.end_headers()
            return
        if path == '/map/index.html':
            data = self.server.html
        elif path in self.server.vendor:
            data = self.server.vendor[path].read_bytes()
        else:
            file = Path(self.translate_path(path))
            if not file.is_file():
                return self.send_error(404)
            data = file.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type', self.guess_type(path))
        self.send_header('Cache-Control', 'public, max-age=600')
        if path.endswith(('.html', '.js', '.mjs', '.json', '.css', '.svg')):
            data = gzip.compress(data, compresslevel=6)
            self.send_header('Content-Encoding', 'gzip')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except ConnectionError:
            pass


INIT = """()=>{
 performance.setResourceTimingBufferSize(5000)
 window.stages=[]
 const mark=s=>stages.push([s,performance.now()])
 addEventListener('click',e=>{if(e.target.id==='bStart')mark('click')},true)
 addEventListener('input',e=>{if(e.target.id==='ccName'){window.typedAt=performance.now();__dbg.manual(true)}},true)
 const mo=new MutationObserver(()=>{
  const b=document.getElementById('bStart'),l=document.getElementById('load')
  if(b&&!b.disabled&&!window.started){
   window.started=true;mark('title')
  }
  const msg=document.getElementById('lmsg')?.textContent
  if(msg&&msg!==window.lastMsg){window.lastMsg=msg;mark(msg)}
  if(l?.classList.contains('out')&&!window.readyAt){
   window.readyAt=performance.now();mark('out');mo.disconnect();document.querySelector('#ccRail button:last-child').click();document.getElementById('ccName').focus()
  }
 })
 mo.observe(document,{childList:true,attributes:true,subtree:true})
}"""


def measure(context, url, out, drain, mbps):
    page = context.new_page()
    page.set_default_timeout(180000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    loaded = []

    def console(message):
        text = message.text
        if message.type == 'error' or text.startswith((
            'hero fail', 'cc fail', 'npc fail', 'creature fail', 'model fail', 'act1 load fail',
            'bridge model fail', 'dock model fail', 'pile model fail', 'S1 tree fail', 'cover fail'
        )):
            errors.append(text[:250])
        if text.startswith(('bridge models ok', 'dock models ok', 'pile models ok', 'npc ok')):
            loaded.append(text)

    page.on('console', console)
    # 暖啟仍測新訪客，僅重設本機測試房人物資料，保留 HTTP 與 Cache Storage。
    page.add_init_script("localStorage.removeItem('rc_name');localStorage.removeItem('rc_look')")
    page.add_init_script('(' + INIT + ')()')
    c = context.new_cdp_session(page)
    c.send('Network.enable')
    c.send('Network.emulateNetworkConditions', dict(offline=False, latency=60,
           downloadThroughput=mbps*125000, uploadThroughput=625000))
    rows = {}

    def start(e):
        url = e['request']['url']
        if url.startswith('http'):
            rows[e['requestId']] = dict(url=url, start=e['timestamp'], wall=e['wallTime'], size=0, cache=False)

    def event(e, **values):
        if e['requestId'] in rows:
            rows[e['requestId']].update(values)

    c.on('Network.requestWillBeSent', start)
    c.on('Network.requestServedFromCache', lambda e: event(e, cache=True))
    c.on('Network.responseReceived', lambda e: event(e, status=e['response']['status'],
         disk=e['response'].get('fromDiskCache', False)))

    def chunk(e):
        row = rows.get(e['requestId'])
        if row and e['encodedDataLength']:
            row.setdefault('chunks', []).append((e['timestamp'], e['encodedDataLength']))

    c.on('Network.dataReceived', chunk)
    c.on('Network.loadingFinished', lambda e: event(e, end=e['timestamp'], size=e['encodedDataLength']))
    page.goto(url, wait_until='domcontentloaded')
    page.click('#bStart')
    page.wait_for_function('window.readyAt && !document.querySelector("#ccUI").hidden', polling=25)
    page.keyboard.insert_text('艾柏旅人')
    assert page.input_value('#ccName') == '艾柏旅人'
    timing = page.evaluate("""()=>({stages, input:typedAt, quality:__dbg.quality,
       origin:performance.timeOrigin})""")
    if drain:
        # 新訪客的遠景在轉場結束才派發。解除輸入時的測試停格，交還操作後再停格。
        page.evaluate('__dbg.manual(false)')
        page.click('#ccNext')
        page.click('#ccGo')
        page.wait_for_function('!__mpHost.ccMode', polling=200)
        page.evaluate('__dbg.manual(true)')
        page.wait_for_function('''__dbg.sceneryReady && __dbg.creaturesReady && RC_HQ.ready &&
            __npc.mix.length === __npc.list.length && !__gate().LN && !__gate().LQ''', polling=200)
        timing['drain'] = page.evaluate('performance.now()')
        timing['background'] = page.evaluate('''()=>({
            npc:__npc.mix.length, trees:Object.keys(__dbg.s1M), cover:Object.keys(__dbg.cvM),
            species:[...new Set(__dbg.MOBS.map(m=>m.sp))], hq:RC_HQ, gate:__gate()
        })''')
        timing['loaded'] = loaded
        for prefix in ('bridge models ok', 'dock models ok', 'pile models ok'):
            if not any(line.startswith(prefix) for line in loaded):
                errors.append('缺少 ' + prefix)
    nav = next(iter(rows.values()))
    t0 = nav['start'] + (timing['origin']/1000 - nav['wall'])
    for r in rows.values():
        chunks = r.pop('chunks', [])
        for stage, cutoff in [('out', timing['stages'][-1][1]), ('input', timing['input'])]:
            r[stage] = sum(n for t, n in chunks if (t-t0)*1000 <= cutoff)
        for k in ['start', 'end']:
            if k in r:
                r[k] = round(1000*(r[k]-t0), 2)
    timing.update(requests=list(rows.values()), errors=errors)
    out.write_text(json.dumps(timing, ensure_ascii=False))
    # 完成者採含標頭的傳輸量，在途者只加截止時已收到的分段，快取命中不重計。
    for stage, end in timing['stages'][-1:] + [['input', timing['input']]]:
        sent = [r for r in rows.values() if r['start'] <= end and not r['url'].endswith('/favicon.ico')]
        sizes = [r['size'] if r.get('end', 1e10) <= end else r[stage] for r in sent]
        print(out.name, stage, round(end/1000, 2), len(sent), sum(n > 0 for n in sizes), sum(sizes), errors[:3], flush=True)
        if stage == 'input':
            ranked = sorted(zip(sizes, sent), key=lambda x: -x[0])
            for n, row in ranked[:20]:
                if n:
                    print(f"  {n:9d} {urlsplit(row['url']).path}")
    if drain:
        print(timing['background'], loaded, flush=True)
    page.close()
    assert not errors, errors


def configure(srv, html_path):
    html = re.sub('<link [^>]*fonts.googleapis.com[^>]*>', '', html_path.read_text())
    srv.vendor = {}
    for src, file in smoke.scripts().items():
        path = '/vendor/' + file.name
        srv.vendor[path] = file
        html = html.replace(src, path)
    html = html.replace('a.src=L[(Math.random()*L.length)|0]', 'a.src=L[2]')
    srv.html = html.replace('1+Math.floor(Math.random()*9);G.src', '3;G.src').encode()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    parser.add_argument('--html', type=Path, default=smoke.ROOT / 'map/index.html')
    parser.add_argument('--quality', default='auto', choices=['auto', 'low', 'mid', 'high'])
    parser.add_argument('--mbps', type=float, default=20)
    parser.add_argument('--drain', action='store_true', help='輸入後停格並等背景模型載完')
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Server, directory=str(smoke.ROOT))) as srv, sync_playwright() as pw:
        configure(srv, args.html)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        ctx = b.new_context(viewport=dict(width=960, height=540))
        for case in ('cold', 'warm'):
            measure(ctx, f'http://127.0.0.1:{srv.server_port}/map/index.html?mp=0&q={args.quality}', args.output / (case+'.json'), args.drain, args.mbps)
        b.close()
