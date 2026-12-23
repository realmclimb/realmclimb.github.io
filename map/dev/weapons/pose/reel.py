"""遊戲實機短片：修前在左、修後在右，同一套操作、同一個鏡頭（慢慢繞一圈），正常速度。用法：reel.py 輸出.mp4 sh m [--cloak] [--before=提交] [--side=修前|修後 只重拍一邊]
內容：背著 → 出刀三連擊 → 戰鬥待機 → 走 → 跑 → 停 → 格擋 → 翻滾 → 受擊。需先接上 map/m；共用機器：flock /tmp/rc_browser.lock 排隊再跑。逐格圖放在輸出檔旁的暫存資料夾，做完刪掉。"""
import base64, shutil, subprocess, sys, threading
from http.server import ThreadingHTTPServer
from functools import partial
from pathlib import Path
from shutil import which
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'test/smoke'))
from smoke import ROOT, Local, scripts, sync_playwright
OPT = lambda k, d=None: next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{k}=')), d)
KEEP = ('/SW', 'cloak', 'index.json'); BEFORE = OPT('before', '73f8c54acf'); W, H, FPS = 440, 500, 20
SETUP = """([W,H])=>{const d=__dbg,C=d.CB,T=THREE,R=d.renderer,draw=window.RR||(window.RR=R.render.bind(R));R.render=()=>{};
 const F=window.FILM={n:0,run(n){for(let i=0;i<n;i++)d.frame(1,1/60)},until(f,n=900){while(!f()&&n--)F.run(1)},go(o){for(const k of ['KeyW','ShiftLeft'])d.keys[k]=!!o[k]},full(){const s=__grow.get().derived;C.hp=s.maxHp;C.mp=s.maxMp;C.st=s.maxSt},
  snap(total){const cam=d.camera,o=cam.clone(),t=d.hero.position.clone();t.y+=.82;const y=.75+2*Math.PI*F.n++/total,f=new T.Vector3(Math.sin(y),.12,Math.cos(y)).normalize().applyQuaternion(F.q);
   cam.aspect=W/H;cam.fov=30;cam.updateProjectionMatrix();cam.position.copy(t).addScaledVector(f,4.3);cam.lookAt(t);cam.updateMatrixWorld(true);d.scene.updateMatrixWorld(true);R.setPixelRatio(1);R.setSize(W,H,false);draw(d.scene,cam);
   const c=document.createElement('canvas');c.width=W;c.height=H;c.getContext('2d').drawImage(R.domElement,0,0,W,H);cam.copy(o);return c.toDataURL('image/jpeg',.88).split(',')[1]}};
 d.scene.traverse(o=>{if(o.isInstancedMesh||o.isPoints)o.layers.set(5)});/* 草、樹不畫，軟體算圖才跑得動 */
 d.teleport(250,385);F.go({});F.until(()=>!C.blade.p&&!C.atk&&C.engagedT<=0,1500);F.run(40);F.full();F.q=d.hero.quaternion.clone()}"""
# (片長格數, 進入時做什麼, 每格做什麼)
PLAN = [(6, '', ''), (46, "__dbg.cbPress('atk')", "if(__dbg.CB.atk&&__dbg.CB.atk.code<2&&__dbg.CB.atk.done)__dbg.cbPress('atk')"), (10, '', ''), (20, 'FILM.go({KeyW:1})', ''), (20, 'FILM.full();FILM.go({KeyW:1,ShiftLeft:1})', ''), (10, 'FILM.go({})', ''),
        (14, "FILM.full();__dbg.cbPress('block')", ''), (4, "__dbg.cbPress('unblock')", ''), (16, "FILM.full();FILM.go({KeyW:1});__dbg.frame(1,1/60);__dbg.cbPress('dodge');FILM.go({})", ''), (12, 'FILM.full();__dbg.CB.iframe=0;FILMHIT()', '')]

FREE = "FILM.go({});FILM.until(()=>!__dbg.CB.atk&&!__dbg.CB.cast&&!__dbg.CB.dodge,300);FILM.run(24);"
STILL = [('待機', FREE), ('走', FREE + 'FILM.go({KeyW:1});FILM.run(56)'), ('跑', 'FILM.go({KeyW:1,ShiftLeft:1});FILM.run(70)'), ('格擋', FREE + "__dbg.cbPress('block');FILM.run(18)"), ('翻滾', "__dbg.cbPress('unblock');" + FREE + "FILM.go({KeyW:1});FILM.run(2);__dbg.cbPress('dodge');FILM.go({});FILM.run(15)"),
         ('技能', FREE + "FILM.run(60);__dbg.trySkill('cleave');FILM.run(17)"), ('突刺', FREE + "FILM.run(70);__dbg.trySkill('pierce');FILM.run(15)")]
LOOK = """()=>{const d=__dbg,T=THREE,R=d.renderer,out={},cam=d.camera,W=440,H=500;let b={};d.heroRoot.traverse(o=>{if(o.isBone)b[o.name.replace('mixamorig','')]=o});d.scene.updateMatrixWorld(true);
 const shot=(name,t,yaw,up,dist,fov=30)=>{const o=cam.clone(),f=new T.Vector3(Math.sin(yaw),up,Math.cos(yaw)).normalize().applyQuaternion(d.hero.quaternion);cam.aspect=W/H;cam.fov=fov;cam.near=.05;cam.updateProjectionMatrix();cam.position.copy(t).addScaledVector(f,dist);cam.lookAt(t);cam.updateMatrixWorld(true);d.scene.updateMatrixWorld(true);R.setPixelRatio(1);R.setSize(W,H,false);(window.RR)(d.scene,cam);
  const c=document.createElement('canvas');c.width=W;c.height=H;c.getContext('2d').drawImage(R.domElement,0,0,W,H);out[name]=c.toDataURL('image/jpeg',.9).split(',')[1];cam.copy(o);cam.updateProjectionMatrix()};
 const mid=d.hero.position.clone();mid.y+=.84;for(const [n,y] of [['前',0],['左前',.8],['左',1.57],['後',3.14],['右後',-2.36],['右',-1.57]])shot(n,mid,y,.1,4);
 const v=n=>b[n].getWorldPosition(new T.Vector3());shot('右手',v('RightHandMiddle1'),-1.1,.25,1.25);shot('左手',v('LeftHandMiddle1'),2.2,.25,1.25);return out}"""


def shoot(pw, port, files, kind, sex, when, cloak, out):
    git = lambda p: subprocess.check_output(['git', 'show', f'{BEFORE}:map/dev/{p}'], cwd=ROOT)
    b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--js-flags=--max-old-space-size=1500']); a = b.new_page(viewport={'width': 640, 'height': 560}); errs = []
    a.on('pageerror', lambda x: errs.append(str(x)[:200])); a.on('console', lambda m: errs.append(m.text[:200]) if '試用' in m.text else None)
    for src in files: a.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    a.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css')); a.route('**/map/m/**', lambda r: r.continue_() if any(k in r.request.url for k in KEEP) else r.abort())
    if when == '修前':
        a.route('**/dev/animation/weapon_*.mjs*', lambda r: r.fulfill(body=git('animation/' + r.request.url.split('/')[-1].split('?')[0]), content_type='application/javascript')); a.route('**/dev/weapons/*.bin*', lambda r: r.fulfill(body=git('weapons/' + r.request.url.split('/')[-1].split('?')[0]), content_type='application/octet-stream'))
    page = subprocess.check_output(['git', 'show', f'{BEFORE}:map/index.html'], cwd=ROOT).decode() if when == '修前' else (ROOT / 'map/index.html').read_text(); assert 'window.__dbg=' in page
    a.route('**/map/index.html*', lambda r: r.fulfill(body=page.replace('window.__dbg=', 'window.FILMHIT=()=>hurtHero(9,{X:P.X+1,Y:P.Y+1},false);window.__dbg=', 1), content_type='text/html; charset=utf-8'))
    a.add_init_script(f"localStorage.rc_name='測試';localStorage.rc_cid='t1';localStorage.rc_grow=JSON.stringify({{lv:10,exp:0,st:{{str:20,agi:15,acc:5,int:20,luk:5,end:15}},pts:40,kc:{{}},sk:['cleave','dash','pierce','flurry','fire'],orb:0}});localStorage.rc_look=btoa(JSON.stringify({{sex:'{sex}'}}))")
    a.goto(f'http://127.0.0.1:{port}/map/index.html?go&q=low&mp=0&nopos&gt=12&wx=clear&weapons=1', wait_until='domcontentloaded')
    a.wait_for_function("()=>{const d=window.__dbg;if(!d?.manual)return false;d.manual(true);return d.heroRoot&&window.__grow&&d.heroActs?.Idle&&__mpHost.weaponTrial&&window.__inv&&window.__cloak}", polling=400, timeout=300000)
    if cloak: a.evaluate("()=>{__inv.INV.P.cloak='cloak_wolf'}"); a.wait_for_function("()=>{__dbg.frame(1,1/60);return !!__dbg.heroRoot.userData.cloak}", polling=200, timeout=240000)
    a.evaluate("()=>{__inv.SHOP.toggleEquip()}"); a.evaluate("k=>document.querySelector('[data-trial=\"'+k+'\"]').click()", kind); a.evaluate("()=>__inv.SHOP.close()")
    a.wait_for_function("k=>{__dbg.frame(1,1/60);return __mpHost.weaponTrial.choice===k&&!!__dbg.CB.weaponFX}", arg=kind, polling=100, timeout=240000); a.evaluate(SETUP, [W, H]); total = sum(p[0] for p in PLAN); i = 0
    for n, begin, each in PLAN:
        if begin: a.evaluate('()=>{' + begin + '}')
        for _ in range(n): d = a.evaluate('t=>{FILM.run(3);' + each + ';return FILM.snap(t)}', total); (out / f'{when}_{i:04d}.jpg').write_bytes(base64.b64decode(d)); i += 1
    for name, do in STILL:
        a.evaluate('()=>{FILM.full();' + do + '}')
        for view, src in a.evaluate(LOOK).items(): (out / f'{when}_{name}_{view}.jpg').write_bytes(base64.b64decode(src))
    print(kind, sex, when, i, '格 錯誤', errs, flush=True); b.close()


if __name__ == '__main__':
    mp4, kind, sex = sys.argv[1:4]; out = Path(mp4 + '_格'); out.mkdir(parents=True, exist_ok=True)
    http = ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))); threading.Thread(target=http.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        for when in [OPT('side')] if OPT('side') else ['修前', '修後']: shoot(pw, http.server_port, scripts(), kind, sex, when, '--cloak' in sys.argv, out)
    http.shutdown(); font = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'; t = lambda s: f"drawtext=fontfile={font}:text={s}:x=12:y=8:fontsize=26:fontcolor=white:borderw=3:bordercolor=black"
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-framerate', str(FPS), '-i', f'{out}/修前_%04d.jpg', '-framerate', str(FPS), '-i', f'{out}/修後_%04d.jpg', '-filter_complex', f"[0]{t('修前')}[a];[1]{t('修後')}[b];[a][b]hstack", '-c:v', 'libx264', '-crf', '21', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4], check=True)
    if '--keep' not in sys.argv: shutil.rmtree(out)
    print(mp4, Path(mp4).stat().st_size // 1024, 'KB')
