"""遊戲實機截圖（game() 也給 film.py、trace.py 用）：同一動作、同一格、同一角度，修前與修後各拍一次。
用法：shots.py 輸出目錄 gs,tw m,f [--only=站,走,跑] [--after 只拍修後] [--cloak 穿披肩] [--before=提交]
動作：背負站 背負走 背負跑 拔出 第一刀 第二刀 第三刀 戰鬥待機 站（離開戰鬥、武器還在手上）走 跑 跑圈（一圈 8 格，側面）轉身 格擋 翻滾。
修前＝用指定提交的姿勢資料與播放程式。圖檔名：武器體型_動作_角度_修前／修後.jpg。共用機器：flock /tmp/rc_browser.lock 排隊再跑。"""
import base64, json, subprocess, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / 'test/smoke'))
from smoke import ROOT, Local, scripts, sync_playwright
OPT = lambda k, d=None: next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{k}=')), d)
KEEP = ('/SW', 'cloak', 'index.json'); BEFORE = OPT('before', '73f8c54acf'); ALL = '背負站,背負走,背負跑,拔出,第一刀,第二刀,第三刀,站,戰鬥待機,走,跑,跑圈,轉身,格擋,翻滾'
JS = """async([want])=>{const d=__dbg,C=d.CB,T=THREE,R=d.renderer,draw=window.RR||(window.RR=R.render.bind(R)),out={};R.render=()=>{};
 const run=n=>{for(let i=0;i<n;i++)d.frame(1,1/60)},until=(f,n=300)=>{while(!f()&&n--)run(1);return !!f()},go=o=>{for(const k of ['KeyW','ShiftLeft','KeyA'])d.keys[k]=!!o[k]},has=(...a)=>a.some(x=>want.includes(x));
 const cam=d.camera,W=560,H=700,SIX=[['前',0,.1],['左前',.8,.1],['左',1.571,.1],['後',3.142,.12],['右後',-2.36,.12],['右',-1.571,.1]],SIDE=[['右',-1.571,.06],['左',1.571,.06]];
 const shoot=(name,views=SIX)=>{if(!want.includes(name.split('+')[0]))return;for(const [v,yaw,up] of views){const o=cam.clone(),t=d.hero.position.clone();t.y+=.84;const f=new T.Vector3(Math.sin(yaw),up,Math.cos(yaw)).applyQuaternion(d.hero.quaternion);
   cam.aspect=W/H;cam.fov=30;cam.updateProjectionMatrix();cam.position.copy(t).addScaledVector(f.normalize(),3.7);cam.lookAt(t);cam.updateMatrixWorld(true);d.scene.updateMatrixWorld(true);R.setPixelRatio(1);R.setSize(W,H,false);draw(d.scene,cam);
   const c=document.createElement('canvas');c.width=W;c.height=H;c.getContext('2d').drawImage(R.domElement,0,0,W,H);out[name.replace('+','')+'_'+v]=c.toDataURL('image/jpeg',.9).split(',')[1];cam.copy(o)}};
 d.teleport(250,385);go({});if(has('背負站','背負走','背負跑')){until(()=>!C.blade.p&&!C.atk,1200);run(60);shoot('背負站');go({KeyW:1});run(56);shoot('背負走');go({KeyW:1,ShiftLeft:1});run(70);shoot('背負跑');go({});run(50)}
 d.cbPress('atk');if(!C.blade.p||C.blade.p<.45)until(()=>C.blade.p>.45);shoot('拔出');until(()=>C.atk);until(()=>C.atk?.t>=.18||!C.atk);shoot('第一刀');d.cbPress('atk');until(()=>C.atk?.code===1);until(()=>C.atk?.t>=.18||!C.atk);shoot('第二刀');d.cbPress('atk');until(()=>C.atk?.code===2);until(()=>C.atk?.t>=.28||!C.atk);shoot('第三刀');until(()=>!C.atk);run(30);shoot('戰鬥待機');
 if(has('站')){until(()=>C.engagedT<=0,900);run(50);shoot('站');d.cbPress('atk');until(()=>C.atk);until(()=>!C.atk);run(20)}
 const phase=t=>{const a=d.heroActs[d.heroCur],u=()=>a.time/a.getClip().duration;let p=u();for(let n=120;n--;){d.frame(1,1/60);const q=u();if(q<p?(p<=t||q>=t):(p<=t&&q>=t))return;p=q}};
 go({KeyW:1});run(56);phase(.25);shoot('走');go({KeyW:1,ShiftLeft:1});run(70);phase(.1);shoot('跑');
 if(has('跑圈'))for(let i=0;i<8;i++){phase(i/8);shoot('跑圈+'+i,SIDE)}
 if(has('轉身')){go({KeyW:1,ShiftLeft:1,KeyA:1});run(12);shoot('轉身')}go({});run(30);
 if(has('格擋')){d.cbPress('block');run(16);shoot('格擋');d.cbPress('unblock');run(14)}if(has('翻滾')){go({KeyW:1});run(2);d.cbPress('dodge');go({});run(16);shoot('翻滾');until(()=>!C.dodge);run(20)}
 return out}"""

READY = "()=>{const d=window.__dbg;if(!d?.manual)return false;d.manual(true);return d.heroRoot&&window.__grow&&d.heroActs?.Idle&&__mpHost.weaponTrial&&window.__inv&&window.__cloak}"


def serve():
    h = ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))); threading.Thread(target=h.serve_forever, daemon=True).start(); return h


def game(pw, http, sex='m', before=None, cloak=False, extra='', size=(640, 720), skills=(), route=None, q='low', gt=12):
    """開一個停在手動逐格的遊戲。before＝用那個提交的武器程式與資料。回傳（瀏覽器, 頁面, 錯誤清單）"""
    git = lambda p: subprocess.check_output(['git', 'show', f'{before}:map/{p}'], cwd=ROOT); files = scripts(); name = lambda r: r.request.url.split('/')[-1].split('?')[0]
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--js-flags=--max-old-space-size=1500']); a = b.new_page(viewport={'width': size[0], 'height': size[1]}); errs = []
    a.on('pageerror', lambda x: errs.append(str(x)[:200])); a.on('console', lambda m: errs.append(m.text[:200]) if '試用' in m.text else None)
    for src in files: a.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    a.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css')); a.route('**/map/m/**', lambda r: r.continue_() if any(k in r.request.url for k in KEEP) else r.abort())
    for k, f in (route or {}).items(): a.route(f'**/{k}*', (lambda f: lambda r: r.fulfill(path=f, content_type='application/javascript' if f.suffix == '.mjs' else 'application/octet-stream'))(f))      # 只換掉這幾個檔（預覽還沒定案的資料）
    if before:
        a.route('**/dev/animation/weapon_*.mjs*', lambda r: r.fulfill(body=git('dev/animation/' + name(r)), content_type='application/javascript')); a.route('**/dev/weapons/*.bin*', lambda r: r.fulfill(body=git('dev/weapons/' + name(r)), content_type='application/octet-stream')); a.route('**/map/index.html*', lambda r: r.fulfill(body=git('index.html'), content_type='text/html; charset=utf-8'))
    a.add_init_script(f"localStorage.rc_name='測試';localStorage.rc_cid='t1';localStorage.rc_look=btoa(JSON.stringify({{sex:'{sex}'}}))")
    if skills: a.add_init_script("localStorage.rc_grow=" + json.dumps(json.dumps(dict(lv=6, exp=0, pts=50, st=dict.fromkeys(('str', 'agi', 'acc', 'int', 'luk', 'end'), 5), kc={}, sk=list(skills), orb=0))))      # 只在這個測試瀏覽器裡先學會
    a.goto(f'http://127.0.0.1:{http.server_port}/map/index.html?go&q={q}&mp=0&nopos&gt={gt}&wx=clear&weapons=1{extra}', wait_until='domcontentloaded'); a.wait_for_function(READY, polling=400, timeout=400000)
    if cloak: a.evaluate("()=>{__inv.INV.P.cloak='cloak_wolf'}"); a.wait_for_function("()=>{__dbg.frame(1,1/60);return !!__dbg.heroRoot.userData.cloak}", polling=200, timeout=30000)
    return b, a, errs


def wear(a, kind):
    a.evaluate("()=>{window.RR||(window.RR=__dbg.renderer.render.bind(__dbg.renderer));__dbg.renderer.render=()=>{};__inv.SHOP.toggleEquip()}"); a.evaluate("k=>document.querySelector('[data-trial=\"'+k+'\"]').click()", kind); a.evaluate("()=>__inv.SHOP.close()")
    a.wait_for_function("k=>{__dbg.frame(1,1/60);return __mpHost.weaponTrial.choice===k&&!!__dbg.CB.weaponFX}", arg=kind, polling=100, timeout=60000)


def main(out, kinds, sexes, cloak):
    want = OPT('only', ALL).split(','); http = serve()
    with sync_playwright() as pw:
        for sex in sexes:
            for when in ('修後',) if '--after' in sys.argv else ('修前', '修後'):
                b, a, errs = game(pw, http, sex, BEFORE if when == '修前' else None, cloak, OPT('extra', ''))
                for kind in kinds:
                    wear(a, kind)
                    for k, v in a.evaluate(JS, [want]).items(): (out / f'{kind}{sex}{"披" if cloak else ""}_{k}_{when}.jpg').write_bytes(base64.b64decode(v))
                    print(kind, sex, when, '錯誤', errs, flush=True)
                b.close()
    http.shutdown()

if __name__ == '__main__':
    o = Path(sys.argv[1]); o.mkdir(parents=True, exist_ok=True); main(o, sys.argv[2].split(','), sys.argv[3].split(','), '--cloak' in sys.argv)
