"""從 map/ 執行 python3 dev/test/perf/t206c.py 輸出目錄 [--survey]。"""
from t206b import (SHOTS206B, ThreadingHTTPServer, partial, Local, ROOT, sync_playwright,
                   threading, which, software_gl, prepare, POSE, READY)
from PIL import Image, ImageChops
from pathlib import Path
import json, sys, base64


def check(page, errors, out):
    page.evaluate(POSE, ['ultra',[635,224,270,.08],'clear'])
    page.wait_for_function(READY,timeout=300000,polling=250)
    for i in range(2):
        page.wait_for_function("""()=>{
          advance(2)
          const g=d.stream204(true)
          return g.entered&&RC_HQ.ready&&!g.busy&&!g.queued&&!__gate().LN&&!__gate().LQ
        }""",polling=100,timeout=120000)
        if not i:
            page.evaluate('()=>d.frame(1,0)')
    assert not errors,errors
    print('ready',flush=True)
    rows=page.evaluate(SHOTS206B.replace('before206b','before206c'),['before','after','repeat'])
    for row in rows:
        f=out/(row[0]+'.png')
        f.write_bytes(base64.b64decode(row.pop().split(',')[1]))
        screen=Image.open(f).convert('RGB')
        assert screen.size==(1920,1080)
        if row[0]=='before':
            ref=screen
        r,g,b=ImageChops.difference(screen,ref).split()
        row.append(2073600-ImageChops.lighter(ImageChops.lighter(r,g),b).histogram()[0])
        print(row,errors,flush=True)
    (out/'pixel.json').write_text(json.dumps(rows))
    assert rows[1][1]<rows[0][1]==rows[2][1] and rows[1][3]==rows[0][3]
    assert not errors and all(row[-2:]==[0,0] for row in rows)
    if '--survey' in sys.argv:
        for before in [True,False]:
            data=page.evaluate("""async before=>{
              d.scene.userData.before206c=before
              const t=await import('./dev/render/trace206c.mjs')
              t.survey(3,2)
              return window.__t206c
            }""",before)
            (out/('before.json' if before else 'after.json')).write_text(json.dumps(data,indent=2))
            assert not errors,errors


if __name__=='__main__':
    out=Path(sys.argv[1])
    out.mkdir(parents=True,exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Local,directory=str(ROOT))) as server,sync_playwright() as pw:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser=pw.chromium.launch(executable_path=which('chromium'),**software_gl())
        check(*prepare(browser,server.server_port,1920,'&bench=1080'),out)
        browser.close()
