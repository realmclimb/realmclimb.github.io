"""在真的遊戲裡錄下主角骨架與蒙皮，給 Blender 用。用法：capture.py 輸出目錄 [武器代號…] [--sex=m] [--clips 只錄動作片段]。需先接上 map/m。
約 8 分鐘，建議男女分開跑。"""
import gzip, json, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / 'test/smoke'))
from smoke import ROOT, Local, scripts, sync_playwright
KEEP = ('/SW', 'cloak', 'index.json')   # 其他場景模型不載入，省記憶體

def main(out, kinds, sexes='mf'):
    http = ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT)))
    threading.Thread(target=http.serve_forever, daemon=True).start(); files = scripts()
    with sync_playwright() as pw:
        for sex in sexes:
            b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--js-flags=--max-old-space-size=1500'])
            a = b.new_page(viewport={'width': 640, 'height': 360})
            a.on('pageerror', lambda x: print('錯誤', str(x)[:300]))
            for src in files: a.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
            a.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
            a.route('**/map/m/**', lambda r: r.continue_() if any(k in r.request.url for k in KEEP) else r.abort())
            a.add_init_script(f"localStorage.rc_name='測試';localStorage.rc_cid='t1';localStorage.rc_grow=JSON.stringify({{lv:10,exp:0,st:{{str:20,agi:15,acc:5,int:20,luk:5,end:15}},pts:40,kc:{{}},sk:['cleave','dash','pierce','flurry','fire','enFire','enIce'],orb:0}});localStorage.rc_look=btoa(JSON.stringify({{sex:'{sex}'}}))")
            a.goto(f'http://127.0.0.1:{http.server_port}/map/index.html?go&q=low&mp=0&nopos&gt=12&wx=clear&weapons=1', wait_until='domcontentloaded')
            a.wait_for_function("()=>{const d=window.__dbg;if(!d?.manual)return false;d.manual(true);return d.heroRoot&&window.__grow&&d.heroActs?.Idle&&__mpHost.weaponTrial&&window.__inv&&window.__cloak}", polling=400, timeout=300000)
            assert a.evaluate('__dbg.CCH.api.S.sex') == sex
            a.evaluate("()=>{__dbg.renderer.render=()=>{};__dbg.teleport(250,385);__dbg.frame(3,1/60);window.CAP=import('./dev/weapons/pose/capture.mjs')}")
            def save(name, r):
                with gzip.open(out / f'{name}.json.gz', 'wt', compresslevel=4) as f: json.dump(r, f)
            for kind in kinds:   # 每套武器一份實際遊玩錄影（修改前後對照用）與武器模型
                a.evaluate("()=>__inv.SHOP.toggleEquip()"); a.evaluate("k=>document.querySelector('[data-trial=\"'+k+'\"]').click()", kind); a.evaluate("()=>__inv.SHOP.close()")
                a.wait_for_function("k=>{__dbg.frame(1,1/60);return __mpHost.weaponTrial.choice===k&&!!__dbg.CB.weaponFX}", arg=kind, polling=100, timeout=60000)
                r = a.evaluate("async()=>(await CAP).tape(__dbg,__mpHost)"); r['meshes'] = a.evaluate("async()=>(await CAP).meshes(__dbg)")
                a.evaluate("()=>{__inv.INV.P.cloak='cloak_wolf'}")
                a.wait_for_function("()=>{__dbg.frame(1,1/60);return !!__dbg.heroRoot.userData.cloak}", polling=200, timeout=30000)
                n = len(r['meshes']); r['cloak'] = [m for m in a.evaluate("async()=>(await CAP).meshes(__dbg)") if 'cloak' in m['name'].lower() or not any(m['name'] == x['name'] for x in r['meshes'])]
                a.evaluate("()=>{__inv.INV.P.cloak=''}"); a.wait_for_function("()=>{__dbg.frame(1,1/60);return !__dbg.heroRoot.userData.cloak}", polling=200, timeout=30000)
                save(kind + sex, r); print(kind, sex, len(r['frames']), [(m['name'], len(m['pos']) // 3, m.get('parent')) for m in r['meshes']], '披肩', [(m['name'], len(m['pos']) // 3) for m in r['cloak']], flush=True)
            if not kinds or '--moves' in sys.argv:
                a.evaluate("()=>__inv.SHOP.toggleEquip()"); a.evaluate("()=>document.querySelector('[data-trial=gs]').click()"); a.evaluate("()=>__inv.SHOP.close()")
                a.wait_for_function("()=>{__dbg.frame(1,1/60);return !!__dbg.CB.weaponFX}", polling=100, timeout=60000)
                r = a.evaluate("async()=>(await CAP).moves(__dbg,__mpHost)"); save('moves' + sex, r); print('出招', sex, len(r['frames']), r['saw'], flush=True)
            a.evaluate("()=>document.querySelector('[data-trial=\"\"]')?.click()"); r = a.evaluate("async()=>(await CAP).clips(__dbg,__mpHost)"); save('clips' + sex, r)
            print('片段', sex, {k: len(v.get('frames', [])) or v['same'] for k, v in r['clips'].items()}, flush=True)
            b.close()
    http.shutdown()

if __name__ == '__main__':
    out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True); arg = [a for a in sys.argv[2:] if not a.startswith('--')]; main(out, [] if '--clips' in sys.argv else arg or ['gs', 'sh', 'tw', 'bo', 'st'], next((a[6:] for a in sys.argv if a.startswith('--sex=')), 'mf'))
