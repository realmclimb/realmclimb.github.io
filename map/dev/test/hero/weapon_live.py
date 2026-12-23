"""在本機獨立瀏覽器記錄兩體型逐格資料。輸出目錄留在工作樹外。"""
from pathlib import Path
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
import json
import sys
import threading

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'smoke'))
from smoke import ROOT, Local, scripts, sync_playwright

SEED = {'lv': 10, 'exp': 0,
        'st': {'str': 20, 'agi': 15, 'acc': 5, 'int': 20, 'luk': 5, 'end': 15},
        'pts': 40, 'kc': {}, 'sk': ['cleave', 'dash', 'pierce', 'flurry', 'fire', 'enFire', 'enIce'], 'orb': 0}
READY = """()=>{const d=window.__dbg;if(!d)return false;d.manual(true)
return d.heroActs?.Idle&&d.creaturesReady&&d.sceneryReady&&window.__inv}"""


def check(browser, base, sex, trial, output):
    page = browser.new_page(viewport={'width': 1024, 'height': 640})
    for url, path in scripts().items():
        page.route(url, lambda r, request, path=path: r.fulfill(path=path, content_type='application/javascript'))
    page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    hotbar = [{'t': 'sk', 'id': k} for k in SEED['sk']] + [None] * 12
    page.add_init_script(f"""localStorage.setItem('rc_look', btoa(JSON.stringify({{sex:'{sex}'}})));
        localStorage.setItem('rc_name','試裝{sex}');localStorage.setItem('rc_cid','t1');
        localStorage.setItem('rc_hotbar_t1',{json.dumps(json.dumps(hotbar))});
        localStorage.setItem('rc_grow',{json.dumps(json.dumps(SEED))})""")
    page.goto(base + ('&weapons=1' if trial else ''), wait_until='domcontentloaded')
    page.wait_for_function(READY, polling=200, timeout=180000)
    assert page.evaluate('__dbg.CCH.api.S.sex') == sex
    page.evaluate('()=>{__dbg.teleport(250,385);__dbg.frame(3,1/60)}')
    for kind in (['gs', 'sh', 'bo', 'st', 'tw', ''] if trial else ['']):
        page.evaluate('()=>__inv.SHOP.toggleEquip()')
        if trial:
            page.locator('[data-trial="'+kind+'"]').click()
        else:
            assert not page.evaluate("!!__mpHost.weaponTrial || !!document.querySelector('#weaponTrial')")
        page.evaluate('()=>__inv.SHOP.close()')
        page.wait_for_function("""k=>{__dbg.frame(1,1/60)
          return (__mpHost.weaponTrial?.choice||'')===k && !!__dbg.CB.weaponFX===!!k}""",
          arg=kind, polling=100, timeout=20000)
        result = page.evaluate("""async k=>{
          const {record} = await import('./dev/test/hero/weapon_record.mjs')
          if(k!=='bo')return record(__dbg,__mpHost)
          const {bowArm} = await import('./dev/test/hero/weapon_surface.mjs')
          const check = bowArm(THREE,__dbg.heroRoot), distances=[]
          const frames = record(__dbg,__mpHost,[],()=>distances.push(check()))
          return {...frames,checks:distances}
        }""", kind)
        tag = sex+'-'+(kind or ('restored' if trial else 'default'))
        (output/(tag+'.json')).write_text(json.dumps(result))
        hits, guard, charge, element, skills, heal, lock, hurt, reply, stowed = result['out']
        assert [x[0] for x in hits] == [0, 1, 2] and guard and charge >= .75
        assert skills == ['cleave', 'pierce', 'dash', 'flurry', 'fire'] and element == 'fire' and all(heal)
        assert lock and hurt[0] > hurt[1] and reply[0] == 0 and stowed == 0
        if kind == 'bo':
            assert len(result['checks']) == len(result['trace'])
            assert all(gap[0] > 0 for gap in result['checks']), '弓弦與左臂相交'
        assert not errors, errors
        print(tag, len(result['trace']), '格')
    page.close()


if __name__ == '__main__':
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        chrome = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        url = f'http://127.0.0.1:{server.server_port}/map/index.html?go&q=low&nopos'
        check(chrome, url, 'm', False, out)
        for sex in 'mf':
            check(chrome, url, sex, True, out)
        chrome.close()
