"""修前修後短影片：同一套操作、同一個鏡頭，待機→走→跑→急停→三連擊→收勢，每秒 30 張，正常速度。拍攝時按住「自動收刀」的計時，整段武器都在手上。
拍：film.py 拍 暫存目錄 tw,gs,gsb 體型 修前|修後 [--before=提交]（gsb＝雙手劍扛肩；排隊 flock /tmp/rc_browser.lock）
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
PICK = [('站', .8), ('走', 1.9), ('走', 2.35), ('跑', 3.6), ('跑', 3.9), ('急停', 4.75), ('連擊', 5.15), ('連擊', 5.6)]      # 對照圖用的時刻


def shoot(tmp, kinds, sex, when, before):
    from shots import game, serve, sync_playwright, wear
    http = serve(); views = {'右前': -.85, '後': 2.75}; import time
    with sync_playwright() as pw:
        b, a, errs = game(pw, http, sex, before if when == '修前' else None)
        for k in kinds:
            wear(a, k[:2]); d = tmp / f'{k}{sex}_{when}'; d.mkdir(parents=True, exist_ok=True)
            if when == '修後' and k[:2] == 'gs': a.evaluate("on=>{const q=[...document.querySelectorAll('#weaponTrial button')].at(-1);if(q&&q.textContent.includes('扛肩')!==on)q.click()}", k == 'gsb')
            a.evaluate(START); t = time.time(); n = round(LONG * 30)
            for i in range(0, n, 10):
                for j, r in enumerate(a.evaluate("([n,s,v,k])=>{const o=[];for(let i=0;i<n;i++){o.push(v.map((y,j)=>j&&!k.includes(s+i)?'':FILM.shot(y)));FILM.act();FILM.act()}return o}", [min(10, n - i), i, list(views.values()), [round(t * 30) for _, t in PICK]])):
                    for v, x in zip(views, r): x and (d / f'{v}_{i + j:03d}.jpg').write_bytes(base64.b64decode(x))
            json.dump(a.evaluate('()=>FILM.log'), open(d / 'log.json', 'w')); print(k, sex, when, n, '格', round(time.time() - t), '秒', errs, flush=True)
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
    if m == '拍': shoot(tmp, sys.argv[3].split(','), sys.argv[4], sys.argv[5], next((a.split('=')[1] for a in sys.argv if a.startswith('--before=')), '73f8c54acf'))
    else: join(tmp, *sys.argv[3:8])
