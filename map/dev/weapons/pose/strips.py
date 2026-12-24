"""連續格圖：遊戲實機、指定畫質，同一組切換逐格拍（預設每 1/30 秒一格、12 格），修前與修後同機位上下並排，給人眼看動作順不順。
拍：strips.py 拍 暫存目錄 gs m 修前|修後 [--before=提交] [--q=extreme] [--only=跑→第一刀,…]（flock /tmp/rc_browser.lock 排隊）
錄：strips.py 錄 暫存目錄 gs m 修前|修後；剪：strips.py 剪 暫存目錄 gs m 輸出目錄（修前修後並排短片，正常速度＋慢動作）
拼：strips.py 拼 暫存目錄 gs m 輸出目錄（不需瀏覽器；每種切換一張：修前／修後 × 右前／左後）"""
import base64, json, sys, time
from pathlib import Path
O = lambda k, d=None: next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{k}=')), d); VIEWS = {'右前': -.8, '左後': 2.45}; N = 12
JS = """()=>{const d=__dbg,C=d.CB,T=THREE,run=n=>{for(let i=0;i<n;i++){C.blade.idle=0;d.frame(1,1/60)}},go=o=>{for(const k of ['KeyW','ShiftLeft','KeyA','KeyS'])d.keys[k]=!!o[k]},until=(f,n=400)=>{while(!f()&&n--)run(1)},W1={KeyW:1},R1={KeyW:1,ShiftLeft:1};
 const calm=()=>{go({});d.cbPress('unblock');until(()=>!C.atk&&!C.cast&&!C.dodge&&!C.gcd);C.engagedT=0;C.skCd={};C.mp=99;C.st=100;C.comboT=0;C.combo=0;C.lightN=0;run(70)},hit=()=>d.cbPress('atk'),skill=k=>()=>d.trySkill(k);
 const S=window.STRIP={run,list:{
  '走':[()=>{go(W1);run(80)},()=>{},4],'跑':[()=>{go(R1);run(80)},()=>{},3],'跑→第一刀':[()=>{go(R1);run(75)},hit],'跑→重擊刺擊':[()=>{go(R1);run(80)},skill('pierce')],'跑→格擋':[()=>{go(R1);run(75)},()=>d.cbPress('block')],'跑→翻滾':[()=>{go(R1);run(75)},()=>d.cbPress('dodge')],
  '站→第一刀':[()=>{},hit],'站→審判之劍':[()=>{},skill('judge')],'站→收割揮擊':[()=>{},skill('reap')],'跑→審判之劍':[()=>{go(R1);run(75)},skill('judge')],'跑→收割揮擊':[()=>{go(R1);run(75)},skill('reap')],'停步→第一刀':[()=>{go(R1);run(75);go({});run(7)},hit],'站→跑':[()=>{},()=>go(R1),4],'跑→停':[()=>{go(R1);run(75)},()=>go({}),4],'第二刀':[()=>{hit();until(()=>C.atk?.t>.2,60)},hit],'第三刀':[()=>{hit();until(()=>C.atk?.t>.2,60);hit();until(()=>C.atk?.code===1&&C.atk.t>.2,60)},hit],'拔刀':[()=>{for(let i=0;i<2400&&(C.blade.p||C.atk);i++)d.frame(1,1/60);run(20)},hit,3],'三連擊收招→跑':[()=>{for(let i=0;i<3;i++){hit();until(()=>C.atk?.code===i,60);until(()=>!C.atk||C.atk.t>.2,60)}until(()=>!C.atk)},()=>go(R1),3]}};
 d.teleport(250,385);go({});run(30);hit();until(()=>C.atk);until(()=>!C.atk);calm();
 S.start=k=>{calm();const s=S.list[k];s[0]();S.i=0;S.k=k};
 const cam=d.camera,R=d.renderer,W=420,H=480,c=document.createElement('canvas'),x=c.getContext('2d');c.width=W;c.height=H;let floor;
 S.shot=vs=>{const o=cam.clone(),t=d.hero.position.clone();if(!S.i||!(floor===floor)||floor===undefined)floor=t.y;floor+=(t.y-floor)*.2;t.y=floor+.92;const out=vs.map(yaw=>{const f=new T.Vector3(Math.sin(yaw),.13,Math.cos(yaw)).applyAxisAngle(new T.Vector3(0,1,0),d.hero.rotation.y).normalize();cam.aspect=W/H;cam.fov=30;cam.updateProjectionMatrix();cam.position.copy(t).addScaledVector(f,5.3);cam.lookAt(t);cam.updateMatrixWorld(true);d.scene.updateMatrixWorld(true);R.setPixelRatio(1);R.setSize(W,H,false);window.RR(d.scene,cam);x.drawImage(R.domElement,0,0,W,H);return c.toDataURL('image/jpeg',.9).split(',')[1]});cam.copy(o);if(!S.i)S.list[S.k][1]();S.i++;run(S.list[S.k][2]||2);return out};return Object.keys(S.list)}"""

def lit(x):
    if len(x) < 16000: raise SystemExit('畫面全黑，重開瀏覽器再續錄')
def shoot(tmp, kind, sex, when):
    from shots import game, serve, sync_playwright, wear
    http = serve()
    with sync_playwright() as pw:
        b, a, errs = game(pw, http, sex, O('before', '7804c179') if when == '修前' else None, skills=('pierce', 'judge', 'reap'), q=O('q', 'extreme'), gt=O('gt', 12)); wear(a, kind); names = a.evaluate(JS); names = O('only').split(',') if O('only') else names
        for k in names:
            t = time.time(); d = tmp / f'{kind}{sex}_{when}_{k}'; d.mkdir(parents=True, exist_ok=True); a.evaluate('k=>STRIP.start(k)', k)
            for i in range(N):
                for v, x in zip(VIEWS, a.evaluate('v=>STRIP.shot(v)', list(VIEWS.values()))): lit(x); (d / f'{v}_{i:02d}.jpg').write_bytes(base64.b64decode(x))
            print(kind, sex, when, k, round(time.time() - t), '秒', errs[-2:], flush=True)
        b.close()
    http.shutdown()

# 給製作人看的短片：同一套操作錄兩次（修前、修後），左右並排 1280×720、30 格；先正常速度，再把 SLOW 那幾段放慢一半
FILM = """kind=>{const S=STRIP,d=__dbg,C=d.CB,go=o=>{for(const k of ['KeyW','ShiftLeft'])d.keys[k]=!!o[k]},W1={KeyW:1},R1={KeyW:1,ShiftLeft:1},free=()=>{C.skCd={};C.mp=99;C.st=100;C.engagedT=0};
 S.start('走');go({});for(let i=0;i<60;i++)S.run(1);S.n=0;S.at=0;S.k='走';S.list['走'][1]=()=>{};S.list['走'][2]=1;const hit=()=>d.cbPress('atk');
 S.plan=kind==='gs'?[[.5,()=>go(W1)],[1.4,()=>go(R1)],[2.6,hit],[3.5,()=>{free();go(R1)}],[4.3,()=>d.trySkill('judge')],[5.5,()=>{free();go({})}],[6.2,()=>d.trySkill('reap')]]:[[.5,()=>go(W1)],[1.7,()=>go(R1)],[3.1,hit],[4,()=>{free();go(R1)}],[5,()=>go({})],[5.5,hit],[5.75,hit],[6.1,hit]];
 S.step=want=>{while(S.at<S.plan.length&&S.n/60>=S.plan[S.at][0]-1e-6)S.plan[S.at++][1]();S.n++;if(!want){S.run(1);S.i++;return ''}return S.shot([-.8])[0]}}"""
LEN = 7.4; SLOW = {'gs': [(2.5, 3.3), (4.2, 5.5)], 'tw': [(1.6, 2.6), (5.4, 6.7)]}
def film(tmp, kind, sex, when):
    from shots import game, serve, sync_playwright, wear
    http = serve(); d = tmp / f'片_{kind}{sex}_{when}'; d.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        b, a, errs = game(pw, http, sex, O('before', '7804c179') if when == '修前' else None, skills=('pierce', 'judge', 'reap'), q=O('q', 'extreme'), gt=O('gt', 12)); wear(a, kind); a.evaluate(JS.replace('W=420,H=480', 'W=640,H=720').replace('f,5.3', 'f,4.9')); a.evaluate(FILM, kind); t = time.time()
        for i in range(round(LEN * 60)):
            want = (i % 2 == 0 or any(p <= i / 60 < q for p, q in SLOW[kind])) and not (d / f'{i:04d}.jpg').exists()      # 已拍過的跳過，崩潰後可續錄
            x = a.evaluate('w=>STRIP.step(w)', want)
            if x: lit(x); (d / f'{i:04d}.jpg').write_bytes(base64.b64decode(x))
        print('片', kind, sex, when, round(time.time() - t), '秒', errs[-2:], flush=True); b.close()
    http.shutdown()
def cut(tmp, kind, sex, out):
    import subprocess
    from PIL import Image, ImageDraw, ImageFont
    F = lambda s: ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', s); who = {'gs': '雙手劍', 'tw': '雙刀'}[kind]; man = '男' if sex == 'm' else '女'; out.mkdir(parents=True, exist_ok=True); f = out / f'{who}_{man}_修前修後.mp4'; A, B = (tmp / f'片_{kind}{sex}_{x}' for x in ('修前', '修後'))
    p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '1280x720', '-r', '30', '-i', '-', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(f)], stdin=subprocess.PIPE)
    for speed, seq in [('正常速度', range(0, round(LEN * 60), 2))] + [('慢動作（一半）', range(round(a * 60), round(b * 60))) for a, b in SLOW[kind]]:
        for i in seq:
            s = Image.new('RGB', (1280, 720)); [s.paste(Image.open(q / f'{i:04d}.jpg').convert('RGB'), (640 * j, 0)) for j, q in enumerate((A, B))]; D = ImageDraw.Draw(s); D.line((640, 0, 640, 720), fill='white', width=2); T = lambda xy, t, z, c, **k: D.text(xy, t, font=F(z), fill=c, stroke_width=4, stroke_fill=(20, 22, 28), **k)
            T((20, 12), '修前', 40, (255, 190, 120)); T((660, 12), '修後', 40, (140, 225, 160)); T((1260, 706), f'{who}・{man}　{speed}', 30, 'white', anchor='rb'); p.stdin.write(s.tobytes())
    p.stdin.close(); p.wait(); print(f, round(f.stat().st_size / 1e6, 1), 'MB')

def join(tmp, kind, sex, out):
    from PIL import Image, ImageDraw, ImageFont
    F = lambda s: ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', s); w, h = 210, 240; out.mkdir(parents=True, exist_ok=True); names = {p.name.split('_', 2)[2] for p in tmp.glob(f'{kind}{sex}_*')}
    for k in sorted(names):
        rows = [(v, x) for v in VIEWS for x in ('修前', '修後') if (tmp / f'{kind}{sex}_{x}_{k}').exists()]; s = Image.new('RGB', (64 + w * N, 40 + h * len(rows)), (24, 26, 32)); D = ImageDraw.Draw(s); D.text((12, 6), f"{dict(gs='雙手劍', tw='雙刀')[kind]}・{'男' if sex == 'm' else '女'}　{k}　（極致畫質，由左到右連續）", font=F(22), fill='white')
        for r, (v, x) in enumerate(rows):
            D.text((6, 40 + r * h + 90), x, font=F(24), fill=(255, 190, 120) if x == '修前' else (140, 225, 160)); D.text((12, 40 + r * h + 124), v, font=F(18), fill='white')
            for i in range(N): s.paste(Image.open(tmp / f'{kind}{sex}_{x}_{k}' / f'{v}_{i:02d}.jpg').resize((w, h), Image.LANCZOS), (64 + i * w, 40 + r * h))
        f = out / f"{dict(gs='雙手劍', tw='雙刀')[kind]}_{'男' if sex == 'm' else '女'}_{k.replace('→', '到')}.jpg"; s.save(f, quality=86); print(f)

if __name__ == '__main__': {'拍': shoot, '錄': film}[sys.argv[1]](Path(sys.argv[2]), *sys.argv[3:6]) if sys.argv[1] in '拍錄' else (cut if sys.argv[1] == '剪' else join)(Path(sys.argv[2]), sys.argv[3], sys.argv[4], Path(sys.argv[5]))
