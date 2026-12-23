"""修前修後短影片：同一套操作、同一個鏡頭，待機→走→跑→急停→三連擊→收勢，每秒 30 張，正常速度。拍攝時按住「自動收刀」的計時，整段武器都在手上。
拍：film.py 拍 暫存目錄 tw,gs 體型 修前|修後 [--before=提交]（排隊 flock /tmp/rc_browser.lock）
拼：film.py 拼 暫存目錄 tw m 標題 輸出.mp4 輸出圖.jpg（不需瀏覽器）"""
import base64, json, subprocess, sys
from pathlib import Path
START = """()=>{const d=__dbg,C=d.CB,T=THREE,F=window.FILM={i:0,t:0,step:0,chain:0},run=n=>{for(let i=0;i<n;i++)d.frame(1,1/60)};
 F.go=o=>{for(const k of ['KeyW','ShiftLeft','KeyA','KeyS'])d.keys[k]=!!o[k]};d.teleport(250,385);F.go({});for(let i=0;i<1500&&(C.blade.p||C.atk);i++)run(1);run(20);d.cbPress('atk');for(let i=0;i<300&&!C.atk;i++)run(1);for(let i=0;i<300&&C.atk;i++)run(1);for(let i=0;i<900&&C.engagedT>0;i++)run(1);run(25);
 F.log=[];const B={},inv=new T.Matrix4(),vv=new T.Vector3(),at=(o,x=0,y=0,z=0)=>vv.set(x,y,z).applyMatrix4(o.matrixWorld).applyMatrix4(inv).toArray().map(a=>+a.toFixed(4));d.heroRoot.traverse(o=>{if(o.isBone)B[o.name.replace('mixamorig','')]=o});
 const plan=[[0,()=>F.go({})],[1.1,()=>F.go({KeyW:1})],[2.7,()=>F.go({KeyW:1,ShiftLeft:1})],[4.6,()=>F.go({})],[4.95,()=>{F.chain=1;d.cbPress('atk')}]];
 F.act=()=>{while(F.step<plan.length&&F.t>=plan[F.step][0]-1e-6)plan[F.step++][1]();if(F.chain&&F.chain<3&&C.atk?.code===F.chain-1&&C.atk.t>.16){F.chain++;d.cbPress('atk')}F.t+=1/60;C.blade.idle=0;d.frame(1,1/60);d.hero.updateMatrixWorld(true);inv.copy(d.hero.matrixWorld).invert();const g=[];d.heroRoot.traverse(o=>{if(o.name.startsWith('trial-'))g.push(o)});F.log.push({tag:F.t<1.1?'站':F.t<2.7?'走':F.t<4.6?'跑':F.t<4.95?'急停':'連擊與收勢',n:d.heroCur,L:at(B.LeftHand),R:at(B.RightHand),tip:g.map(o=>at(o,0,0,o.name==='trial-sword'?1.38:.5))})};
 const W=540,H=540,cam=d.camera,R=d.renderer,c=document.createElement('canvas'),x=c.getContext('2d');c.width=W;c.height=H;let floor=null;
 F.shot=(yaw)=>{const o=cam.clone(),t=d.hero.position.clone();floor=floor===null?t.y:floor+(t.y-floor)*.15;t.y=floor+.86;const f=new T.Vector3(Math.sin(yaw),.13,Math.cos(yaw)).applyAxisAngle(new T.Vector3(0,1,0),d.hero.rotation.y).normalize();cam.aspect=W/H;cam.fov=30;cam.updateProjectionMatrix();cam.position.copy(t).addScaledVector(f,5.1);cam.lookAt(t);cam.updateMatrixWorld(true);d.scene.updateMatrixWorld(true);R.setPixelRatio(1);R.setSize(W,H,false);window.RR(d.scene,cam);x.drawImage(R.domElement,0,0,W,H);cam.copy(o);return c.toDataURL('image/jpeg',.88).split(',')[1]}}"""
LONG = 7.6
# 展示用的長片（只拍現在的版本，單一鏡頭）：站→走→跑→走→停→三連擊→回待機→跑步直接攻擊→跑接格擋→跑接刺擊→停。片長內把「戰鬥狀態」提早結束，才看得到回待機
SHOW = START.replace("const plan=[[0", """const W1={KeyW:1},R1={KeyW:1,ShiftLeft:1},U=()=>{F.chain=0;C.engagedT=0;C.skCd={};C.mp=99;C.st=100};
 const plan=[[0,()=>F.go({})],[1,()=>F.go(W1)],[2.2,()=>F.go(R1)],[3.7,()=>F.go(W1)],[4.8,()=>F.go({})],[5.7,()=>{F.chain=1;d.cbPress('atk')}],[7.3,U],[9,()=>F.go(R1)],[10.2,()=>d.cbPress('atk')],[11.6,()=>{U();F.go(R1)}],[12.7,()=>d.cbPress('block')],[13.4,()=>{d.cbPress('unblock');U()}],[14.6,()=>d.trySkill('pierce')],[15.7,()=>{F.go({});U()}]];const old=[[0""")
SPAN = 17
TITLE = [(0, '待機'), (1, '走'), (2.2, '跑'), (3.7, '走'), (4.8, '停'), (5.7, '三連擊'), (7.3, '回待機'), (9, '跑'), (10.2, '跑步直接攻擊'), (11.6, '跑'), (12.7, '跑接格擋'), (13.4, '跑'), (14.6, '跑接刺擊'), (15.7, '停')]
PICK = [('站', .8), ('走', 1.9), ('走', 2.35), ('跑', 3.6), ('跑', 3.9), ('急停', 4.75), ('連擊', 5.15), ('連擊', 5.6)]      # 對照圖用的時刻


def shoot(tmp, kinds, sex, when, before):
    from shots import game, serve, sync_playwright, wear
    http = serve(); views = {'右前': -.85, '後': 2.75}; import time
    with sync_playwright() as pw:
        b, a, errs = game(pw, http, sex, before if when == '修前' else None)
        for k in kinds:
            wear(a, k[:2]); d = tmp / f'{k}{sex}_{when}'; d.mkdir(parents=True, exist_ok=True)
            a.evaluate(START); t = time.time(); n = round(LONG * 30)
            for i in range(0, n, 10):
                for j, r in enumerate(a.evaluate("([n,s,v,k])=>{const o=[];for(let i=0;i<n;i++){o.push(v.map((y,j)=>j&&!k.includes(s+i)?'':FILM.shot(y)));FILM.act();FILM.act()}return o}", [min(10, n - i), i, list(views.values()), [round(t * 30) for _, t in PICK]])):
                    for v, x in zip(views, r): x and (d / f'{v}_{i + j:03d}.jpg').write_bytes(base64.b64decode(x))
            json.dump(a.evaluate('()=>FILM.log'), open(d / 'log.json', 'w')); print(k, sex, when, n, '格', round(time.time() - t), '秒', errs, flush=True)
        b.close()
    http.shutdown()


def show(tmp, kinds, sex, out):
    """長片：直接出 mp4 與一張抽格圖。中間的圖片拼完就刪"""
    import io, shutil, time
    from PIL import Image, ImageDraw, ImageFont
    from shots import game, serve, sync_playwright, wear
    http = serve(); font = ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', 24); who = {'gs': '雙手劍', 'tw': '雙刀'}; man = '男' if sex == 'm' else '女'
    with sync_playwright() as pw:
        b, a, errs = game(pw, http, sex, skills=('pierce',))
        for k in kinds:
            wear(a, k); a.evaluate(SHOW); d = tmp / f'長片_{k}{sex}'; shutil.rmtree(d, ignore_errors=True); d.mkdir(parents=True); n = SPAN * 30; t = time.time(); tags = []
            for i in range(0, n, 10):
                for j, (x, tag) in enumerate(a.evaluate("([n,v])=>{const o=[];for(let i=0;i<n;i++){o.push([FILM.shot(v),__dbg.heroCur]);FILM.act();FILM.act()}return o}", [min(10, n - i), -.85])):
                    s = Image.open(io.BytesIO(base64.b64decode(x))).convert('RGB'); now = [y for u, y in TITLE if (i + j) / 30 >= u - 1e-6][-1]; ImageDraw.Draw(s).text((14, 10), f'{who[k]}・{man}　{now}', font=font, fill='white', stroke_width=3, stroke_fill=(20, 22, 28)); s.save(d / f'{i + j:04d}.jpg', quality=90); tags.append(tag)
            f = Path(out) / f'武器_{who[k]}_{man}_動作.mp4'
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', '30', '-i', str(d / '%04d.jpg'), '-vf', 'zscale=min=170m:rin=full:m=709:r=limited,format=yuv420p', '-c:v', 'libx264', '-crf', '23', '-movflags', '+faststart', str(f)], check=True)
            g = Image.new('RGB', (270 * 8, 540))
            for q, u in enumerate((.6, 1.8, 2.45, 3.4, 3.95, 5.4, 6, 8.6, 9.25, 10.45, 10.65, 12.9, 13.1, 14.8, 14.95, 16.5)): g.paste(Image.open(d / f'{round(u * 30):04d}.jpg').resize((270, 270)), (270 * (q % 8), 270 * (q // 8)))
            g.save(f.with_suffix('.jpg'), quality=85); print(k, sex, n, '格', round(time.time() - t), '秒', errs, sorted(set(tags)), f, flush=True); shutil.rmtree(d)
        b.close()
    http.shutdown()


# 交接片（給製作人驗收）：走→跑→停→三連擊→跑，直式 720×1280，上半右前方、下半左後方；先正常速度，再接一次半速
TURNS = START.replace("const plan=[[0", """const W1={KeyW:1},R1={KeyW:1,ShiftLeft:1};const plan=[[0,()=>F.go({})],[.5,()=>F.go(W1)],[2.1,()=>F.go(R1)],[3.9,()=>F.go({})],[4.9,()=>{F.chain=1;d.cbPress('atk')}],[6.6,()=>{F.chain=0;F.go(R1)}],[8.3,()=>F.go({})]];const old=[[0""").replace('W=540,H=540', 'W=720,H=640').replace('t.y=floor+.86', 't.y=floor+.8').replace('addScaledVector(f,5.1)', 'addScaledVector(f,4.5)').replace('F.step>3&&F.step<6', 'false')
TURN_AT = [(0, '站'), (.5, '走'), (2.1, '跑'), (3.9, '停'), (4.9, '三連擊'), (6.6, '跑'), (8.3, '停')]; TURN_LEN = 8.8


def turns(tmp, kinds, sex, out):
    import io, shutil, time
    from PIL import Image, ImageDraw, ImageFont
    from shots import game, serve, sync_playwright, wear
    http = serve(); F = lambda s: ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', s); who = {'gs': '雙手劍', 'tw': '雙刀'}; man = '男' if sex == 'm' else '女'
    with sync_playwright() as pw:
        b, a, errs = game(pw, http, sex)
        for k in kinds:
            wear(a, k); a.evaluate(TURNS); d = tmp / f'交接_{k}{sex}'; shutil.rmtree(d, ignore_errors=True); d.mkdir(parents=True); n = round(TURN_LEN * 60); t = time.time()
            for i in range(0, n, 10):
                for j, r in enumerate(a.evaluate("([n,v])=>{const o=[];for(let i=0;i<n;i++){o.push(v.map(y=>FILM.shot(y)));FILM.act()}return o}", [min(10, n - i), [-.8, 2.45]])):
                    s = Image.new('RGB', (720, 1280)); [s.paste(Image.open(io.BytesIO(base64.b64decode(x))).convert('RGB'), (0, 640 * y)) for y, x in enumerate(r)]; s.save(d / f'{i + j:04d}.jpg', quality=93)
            json.dump(a.evaluate('()=>FILM.log'), open(tmp / f'交接_{k}{sex}.json', 'w')); f = Path(out) / f'{who[k]}_走跑停三連擊跑_{man}.mp4'
            p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '720x1280', '-r', '30', '-i', '-', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(f)], stdin=subprocess.PIPE)
            for slow in (0, 1):
                for i in range(0, n, 1 if slow else 2):
                    s = Image.open(d / f'{i:04d}.jpg').convert('RGB'); D = ImageDraw.Draw(s); now = [y for u, y in TURN_AT if i / 60 >= u - 1e-6][-1]; put = lambda xy, x, z, c='white', **o: D.text(xy, x, font=F(z), fill=c, stroke_width=5, stroke_fill=(20, 22, 28), **o)
                    put((24, 16), f'{who[k]}・{man}', 44); put((696, 16), '慢速（一半）' if slow else '正常速度', 44, (255, 214, 120) if slow else (150, 230, 170), anchor='ra'); put((360, 1262), now, 76, anchor='mb'); put((24, 656), '另一側', 30); p.stdin.write(s.tobytes())
            p.stdin.close(); p.wait(); print(k, sex, n, '格', round(time.time() - t), '秒', errs, f, flush=True)
            if '--keep' not in sys.argv: shutil.rmtree(d)
        b.close()
    http.shutdown()


def join(tmp, kind, sex, title, mp4, jpg):
    from PIL import Image, ImageDraw, ImageFont
    F = lambda s: ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc', s); W, H, T = 540, 540, 44; n = len(list((tmp / f'{kind}{sex}_修後').glob('右前_*.jpg')))
    def frame(i, v):
        s = Image.new('RGB', (W * 2 + 4, H + T), (24, 26, 32)); D = ImageDraw.Draw(s)
        for x, w in ((0, '修前'), (W + 4, '修後')): s.paste(Image.open(tmp / f'{kind[:2] if w == "修前" else kind}{sex}_{w}' / f'{v}_{i:03d}.jpg'), (x, T)); D.text((x + 12, 7), w, font=F(22), fill=(255, 190, 120) if w == '修前' else (140, 225, 160))
        D.text((W * 2 - 12, 9), title, font=F(18), fill=(230, 230, 230), anchor='ra'); return s
    p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W * 2 + 4}x{H + T}', '-r', '30', '-i', '-', '-c:v', 'libx264', '-crf', '24', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(mp4)], stdin=subprocess.PIPE)
    for i in range(n): p.stdin.write(frame(i, '右前').tobytes())
    p.stdin.close(); p.wait(); w, h = 240, 240; s = Image.new('RGB', (90 + w * 8, 50 + h * 4), (24, 26, 32)); D = ImageDraw.Draw(s); D.text((12, 9), title + '　同機位修前修後', font=F(24), fill='white')
    for r, (v, x) in enumerate((v, x) for v in ('右前', '後') for x in ('修前', '修後')):
        D.text((10, 50 + r * h + 120), x, font=F(26), fill=(255, 190, 120) if x == '修前' else (140, 225, 160))
        for j, (a, t) in enumerate(PICK): s.paste(Image.open(tmp / f'{kind[:2] if x == "修前" else kind}{sex}_{x}' / f'{v}_{round(t * 30):03d}.jpg').resize((w, h), Image.LANCZOS), (90 + j * w, 50 + r * h)); D.text((95 + j * w, 52 + r * h), f'{a} {t}秒', font=F(15), fill='white', stroke_width=2, stroke_fill='black')
    s.save(jpg, quality=84); print(mp4, jpg)


if __name__ == '__main__':
    m, tmp = sys.argv[1], Path(sys.argv[2])
    if m == '展示': show(tmp, sys.argv[3].split(','), sys.argv[4], sys.argv[5])      # film.py 展示 暫存目錄 gs,tw m 輸出目錄
    elif m == '交接': turns(tmp, sys.argv[3].split(','), sys.argv[4], sys.argv[5])      # film.py 交接 暫存目錄 tw,gs m 輸出目錄 [--keep 留著逐格圖]
    elif m == '拍': shoot(tmp, sys.argv[3].split(','), sys.argv[4], sys.argv[5], next((a.split('=')[1] for a in sys.argv if a.startswith('--before=')), '73f8c54acf'))
    else: join(tmp, *sys.argv[3:8])
