"""連續格圖：遊戲實機、指定畫質，同一組切換逐格拍（預設每 1/30 秒一格、12 格），修前與修後同機位上下並排，給人眼看動作順不順。
拍：strips.py 拍 暫存目錄 gs m 修前|修後 [--before=提交] [--q=extreme] [--only=跑→第一刀,…]（flock /tmp/rc_browser.lock 排隊）
拼：strips.py 拼 暫存目錄 gs m 輸出目錄（不需瀏覽器；每種切換一張：修前／修後 × 右前／左後）"""
import base64, json, sys, time
from pathlib import Path
O = lambda k, d=None: next((a.split('=', 1)[1] for a in sys.argv if a.startswith(f'--{k}=')), d); VIEWS = {'右前': -.8, '左後': 2.45}; N = 12
JS = """()=>{const d=__dbg,C=d.CB,T=THREE,run=n=>{for(let i=0;i<n;i++){C.blade.idle=0;d.frame(1,1/60)}},go=o=>{for(const k of ['KeyW','ShiftLeft','KeyA','KeyS'])d.keys[k]=!!o[k]},until=(f,n=400)=>{while(!f()&&n--)run(1)},W1={KeyW:1},R1={KeyW:1,ShiftLeft:1};
 const calm=()=>{go({});d.cbPress('unblock');until(()=>!C.atk&&!C.cast&&!C.dodge&&!C.gcd);C.engagedT=0;C.skCd={};C.mp=99;C.st=100;C.comboT=0;C.combo=0;C.lightN=0;run(70)},hit=()=>d.cbPress('atk'),skill=k=>()=>d.trySkill(k);
 const S=window.STRIP={run,list:{
  '走':[()=>{go(W1);run(80)},()=>{},4],'跑':[()=>{go(R1);run(80)},()=>{},3],'跑→第一刀':[()=>{go(R1);run(75)},hit],'跑→重擊刺擊':[()=>{go(R1);run(80)},skill('pierce')],'跑→格擋':[()=>{go(R1);run(75)},()=>d.cbPress('block')],'跑→翻滾':[()=>{go(R1);run(75)},()=>d.cbPress('dodge')],
  '站→第一刀':[()=>{},hit],'站→審判之劍':[()=>{},skill('judge')],'站→收割揮擊':[()=>{},skill('reap')],'跑→審判之劍':[()=>{go(R1);run(75)},skill('judge')],'跑→收割揮擊':[()=>{go(R1);run(75)},skill('reap')],'停步→第一刀':[()=>{go(R1);run(75);go({});run(7)},hit],'站→跑':[()=>{},()=>go(R1),4],'跑→停':[()=>{go(R1);run(75)},()=>go({}),4],'三連擊收招→跑':[()=>{for(let i=0;i<3;i++){hit();until(()=>C.atk?.code===i,60);until(()=>!C.atk||C.atk.t>.2,60)}until(()=>!C.atk)},()=>go(R1),3]}};
 d.teleport(250,385);go({});run(30);hit();until(()=>C.atk);until(()=>!C.atk);calm();
 S.start=k=>{calm();const s=S.list[k];s[0]();S.i=0;S.k=k};
 const cam=d.camera,R=d.renderer,W=420,H=480,c=document.createElement('canvas'),x=c.getContext('2d');c.width=W;c.height=H;let floor;
 S.shot=vs=>{const o=cam.clone(),t=d.hero.position.clone();if(!S.i)floor=t.y;floor+=(t.y-floor)*.2;t.y=floor+.92;const out=vs.map(yaw=>{const f=new T.Vector3(Math.sin(yaw),.13,Math.cos(yaw)).applyAxisAngle(new T.Vector3(0,1,0),d.hero.rotation.y).normalize();cam.aspect=W/H;cam.fov=30;cam.updateProjectionMatrix();cam.position.copy(t).addScaledVector(f,5.3);cam.lookAt(t);cam.updateMatrixWorld(true);d.scene.updateMatrixWorld(true);R.setPixelRatio(1);R.setSize(W,H,false);window.RR(d.scene,cam);x.drawImage(R.domElement,0,0,W,H);return c.toDataURL('image/jpeg',.9).split(',')[1]});cam.copy(o);if(!S.i)S.list[S.k][1]();S.i++;run(S.list[S.k][2]||2);return out};return Object.keys(S.list)}"""

def shoot(tmp, kind, sex, when):
    from shots import game, serve, sync_playwright, wear
    http = serve()
    with sync_playwright() as pw:
        b, a, errs = game(pw, http, sex, O('before', '7804c179') if when == '修前' else None, skills=('pierce', 'judge', 'reap'), q=O('q', 'extreme')); wear(a, kind); names = a.evaluate(JS); names = O('only').split(',') if O('only') else names
        for k in names:
            t = time.time(); d = tmp / f'{kind}{sex}_{when}_{k}'; d.mkdir(parents=True, exist_ok=True); a.evaluate('k=>STRIP.start(k)', k)
            for i in range(N):
                for v, x in zip(VIEWS, a.evaluate('v=>STRIP.shot(v)', list(VIEWS.values()))): (d / f'{v}_{i:02d}.jpg').write_bytes(base64.b64decode(x))
            print(kind, sex, when, k, round(time.time() - t), '秒', errs[-2:], flush=True)
        b.close()
    http.shutdown()

def join(tmp, kind, sex, out):
    from PIL import Image, ImageDraw, ImageFont
    F = lambda s: ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', s); w, h = 210, 240; out.mkdir(parents=True, exist_ok=True); names = {p.name.split('_', 2)[2] for p in tmp.glob(f'{kind}{sex}_*')}
    for k in sorted(names):
        rows = [(v, x) for v in VIEWS for x in ('修前', '修後') if (tmp / f'{kind}{sex}_{x}_{k}').exists()]; s = Image.new('RGB', (64 + w * N, 40 + h * len(rows)), (24, 26, 32)); D = ImageDraw.Draw(s); D.text((12, 6), f"{dict(gs='雙手劍', tw='雙刀')[kind]}・{'男' if sex == 'm' else '女'}　{k}　（極致畫質，由左到右連續）", font=F(22), fill='white')
        for r, (v, x) in enumerate(rows):
            D.text((6, 40 + r * h + 90), x, font=F(24), fill=(255, 190, 120) if x == '修前' else (140, 225, 160)); D.text((12, 40 + r * h + 124), v, font=F(18), fill='white')
            for i in range(N): s.paste(Image.open(tmp / f'{kind}{sex}_{x}_{k}' / f'{v}_{i:02d}.jpg').resize((w, h), Image.LANCZOS), (64 + i * w, 40 + r * h))
        f = out / f"{dict(gs='雙手劍', tw='雙刀')[kind]}_{'男' if sex == 'm' else '女'}_{k.replace('→', '到')}.jpg"; s.save(f, quality=86); print(f)

if __name__ == '__main__': shoot(Path(sys.argv[2]), *sys.argv[3:6]) if sys.argv[1] == '拍' else join(Path(sys.argv[2]), sys.argv[3], sys.argv[4], Path(sys.argv[5]))
