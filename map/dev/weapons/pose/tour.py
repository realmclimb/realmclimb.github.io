"""把一套武器在真的遊戲裡從頭打一遍並逐格錄下（見 tour.mjs）。用法：tour.py 輸出目錄 sh bo st [--sex=m] [--only=翻滾,跳躍]。需先接上 map/m；共用機器：flock /tmp/rc_browser.lock 排隊。
輸出 <武器體型>.tour.bin／.json，接著 node replay.mjs 輸出目錄 shm 前綴 --tour（用目前的程式與資料重算）→ verify.py。"""
import base64, json, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE.parents[1] / 'test/smoke'))
from smoke import ROOT, Local, scripts, sync_playwright
KEEP = ('/SW', 'cloak', 'index.json'); O = lambda k, d=None: next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{k}=')), d)
SKILLS = ['cleave', 'dash', 'quake', 'flurry', 'pierce', 'kick', 'judge', 'reap', 'wall', 'blade', 'fire', 'heal', 'warcry', 'blink']
HOOKS = 'window.FILMHIT=h=>hurtHero(3,{X:P.X+Math.sin(P.head)*2,Y:P.Y+Math.cos(P.head)*2},h);window.FILMATK=(k,c)=>startAttack(M1H[k],c,1);window.FILMSK=k=>{castCooldown[k]=0;return trySkill(k)};window.FILMJUMP=()=>jump();window.FILMLOCK=on=>{window.RC_SAFE=on;if(!on){CB.lock=null;return}const m=window.LM??=MOBS.filter(m=>!m.hide&&m.sp!=="marsh").sort((a,b)=>Math.hypot(a.X-P.X,a.Y-P.Y)-Math.hypot(b.X-P.X,b.Y-P.Y))[0];if(Math.hypot(m.X-P.X,m.Y-P.Y)>12)teleport(m.X,m.Y-7);if(!m.cb)return false;m.g.visible=true;CB.lock=m;return true};'
def main(out, kinds, sexes):
    out.mkdir(parents=True, exist_ok=True); http = ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))); threading.Thread(target=http.serve_forever, daemon=True).start(); files = scripts()
    page = (ROOT / 'map/index.html').read_text(); assert 'window.__dbg=' in page and 'function jump()' in page
    page = page.replace('window.__dbg=', HOOKS + 'window.__dbg=', 1)
    with sync_playwright() as pw:
        for sex in sexes:
            b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--js-flags=--max-old-space-size=2000']); a = b.new_page(viewport={'width': 640, 'height': 360}); a.on('pageerror', lambda x: print('錯誤', str(x)[:300]))
            for src in files: a.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
            a.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css')); a.route('**/map/m/**', lambda r: r.continue_() if any(k in r.request.url for k in KEEP) else r.abort())
            a.route('**/map/index.html*', lambda r: r.fulfill(body=page, content_type='text/html; charset=utf-8'))
            a.add_init_script(f"localStorage.rc_name='測試';localStorage.rc_cid='t1';localStorage.rc_grow=JSON.stringify({{lv:30,exp:0,st:{{str:40,agi:30,acc:20,int:40,luk:5,end:30}},pts:0,kc:{{}},sk:{json.dumps(SKILLS)},orb:0}});localStorage.rc_look=btoa(JSON.stringify({{sex:'{sex}'}}))")
            a.goto(f'http://127.0.0.1:{http.server_port}/map/index.html?go&q=low&mp=0&nopos&gt=12&wx=clear&weapons=1', wait_until='domcontentloaded')
            a.wait_for_function("()=>{const d=window.__dbg;if(!d?.manual)return false;d.manual(true);return d.heroRoot&&window.__grow&&d.heroActs?.Idle&&__mpHost.weaponTrial&&window.__inv&&window.__cloak}", polling=400, timeout=300000)
            a.evaluate("()=>{__dbg.renderer.render=()=>{};__dbg.teleport(250,385);__dbg.frame(3,1/60);window.CAP=import('./dev/weapons/pose/tour.mjs')}")
            for kind in kinds:
                a.evaluate("()=>__inv.SHOP.toggleEquip()"); a.evaluate("k=>document.querySelector('[data-trial=\"'+k+'\"]').click()", kind); a.evaluate("()=>__inv.SHOP.close()")
                a.wait_for_function("k=>{__dbg.frame(1,1/60);return __mpHost.weaponTrial.choice===k&&!!__dbg.CB.weaponFX}", arg=kind, polling=100, timeout=60000)
                names = O('only').split(',') if O('only') else a.evaluate("async()=>(await CAP).tour(__dbg,__mpHost,'list')"); r = None      # 一段一段錄、錄完就寫檔，省記憶體
                with open(out / f'{kind}{sex}.tour.part', 'wb') as f:
                    for name in names:
                        x = a.evaluate("async o=>(await CAP).tour(__dbg,__mpHost,o)", [name]); n = x.pop('bytes'); bad = x.pop('bad'); bad and print('沒錄到', bad)
                        if not n: continue
                        r = {**x, 'tags': (r['tags'] if r else []) + x['tags']}
                        for i in range(0, n, 3_000_000): f.write(base64.b64decode(a.evaluate("async([i,n])=>(await CAP).chunk(i,n)", [i, 3_000_000])))
                (out / f'{kind}{sex}.tour.part').replace(out / f'{kind}{sex}.tour.bin'); (out / f'{kind}{sex}.tour.json').write_text(json.dumps(r, ensure_ascii=False)); print(kind, sex, len(r['tags']), '格', len({t for t, _ in r['tags']}), '種', flush=True)
            b.close()
    http.shutdown()
if __name__ == '__main__': main(Path(sys.argv[1]), [a for a in sys.argv[2:] if not a.startswith('--')], O('sex', 'mf'))
