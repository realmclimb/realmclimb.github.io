"""雙刀跑步握法三選一（製作人 12-23）：甲＝反手貼前臂、乙＝正手拖在身後兩側、丙＝右前左後。角度在 plan_tw.RUNS。
算：Blender 的 Python：run_pick.py 算 錄影目錄 twm 暫存目錄      三種各烘一段，接在現有資料後面，只給預覽用，不改遊戲的檔
拍：flock /tmp/rc_browser.lock python3 run_pick.py 拍 twm 暫存目錄 輸出目錄 [--old=提交 另拍修改前後並排]
圖＝每種左側、右側、背面各四個步相；影片＝三種並排，同一鏡頭，先正常速度、再半速。"""
import base64, io, json, math, subprocess, sys, time
from pathlib import Path
HERE = Path(__file__).resolve().parent; NAMES = {'甲': '反手貼前臂', '乙': '正手拖在身後兩側', '丙': '右刀在前、左刀在後'}


def bake_(src, name, tmp):
    import hashlib
    import bake, plan_tw as P
    from engine import Kit, Skin, angles, BVHTree, M4, over; import numpy as np
    kit = Kit(src, 'tw', name[2]); text = bake.TRACKS.read_text(); T = json.loads(text.split('export const tracks = ', 1)[1]); t = T[name]; f = HERE.parent / f'{name}.bin'; W = 96
    raw = f.read_bytes(); size = max(sum(v) + 1 for v in t['ranges'].values()); head, tail = raw[:size * W], raw[size * W:]; spec = P.STATES['up:MH_RUN']; F = kit.clips.frames('MH_RUN', spec['n'], True, True); base = [angles(w, name[2]) for w in F]; skin = Skin(kit.d); info = {}
    parts = [(m['parent'], np.c_[np.array(m['pos'], float).reshape(-1, 3), np.ones(len(m['pos']) // 3)] @ M4(m['local']).T, np.array(m['idx']).reshape(-1, 3).tolist()) for m in kit.d['meshes'] if (m.get('parent') or '').startswith('trial-')]
    for k in P.RUNS:
        P.RUN = k; L = kit.poses['up:MH_RUN'] = P.pose(kit, 'up:MH_RUN', spec, F, base); a, _ = bake.rows(kit, 'up:MH_RUN', ['trial-right', 'trial-left']); t['ranges']['選' + k] = [size, len(a) - 1]; t['hold']['選' + k] = [[0, 'R'], [0, 'L']]; size += len(a); head += np.rint(a * 16000).clip(-32768, 32767).astype('<i2').tobytes()
        near, own, hit = 9, 9, 0      # 護手以上離身體、離自己前臂最近幾公尺；整把刀碰到身體的格數
        for p in L[:-1]:
            v, h = skin.pose(p.W); B = {q: BVHTree.FromPolygons(v.tolist(), x.tolist()) for q, x in skin.part.items()}; B['head'] = BVHTree.FromPolygons(h.tolist(), skin.hidx.tolist())
            for n, V, I in parts:
                s = P.HAND[n]; X = (V @ p.gear[n][1].T)[:, :3]; g = BVHTree.FromPolygons(X.tolist(), I); blade = X[V[:, 2] > .1].tolist()
                for q, x in B.items():
                    if q == 'hand' + s: continue
                    d = min(x.find_nearest(y)[3] for y in blade); hit += len(g.overlap(x)) > 0
                    if q == 'arm' + s: own = min(own, d)
                    else: near = min(near, d)
        Q = [p.q for p in L]; info[k] = dict(尺偏=[round(min(q[s]['d'] for q in Q for s in 'LR')), round(max(q[s]['d'] for q in Q for s in 'LR'))], 掌屈=round(max(abs(q[s]['e']) for q in Q for s in 'LR')), 肘彎=[round(min(q[s]['b'] for q in Q for s in 'LR')), round(max(q[s]['b'] for q in Q for s in 'LR'))], 離身體=round(near * 100, 1), 離前臂=round(own * 100, 1), 碰到=hit, 超出=sorted({o for q in Q for o in over(q)})); print(k, info[k], flush=True)
    tmp = Path(tmp); tmp.mkdir(parents=True, exist_ok=True); raw = head + tail; t['v'] = hashlib.sha256(raw).hexdigest()[:10]; (tmp / f'{name}.bin').write_bytes(raw); (tmp / 'weapon_tracks.mjs').write_text('export const tracks = ' + json.dumps(T, ensure_ascii=False)); (tmp / 'info.json').write_text(json.dumps(info, ensure_ascii=False))


JS = """()=>{const d=__dbg,C=d.CB,T=THREE,R=d.renderer,run=n=>{for(let i=0;i<n;i++)d.frame(1,1/60)},P=window.PICK={},go=o=>{for(const k of ['KeyW','ShiftLeft','KeyA'])d.keys[k]=!!o[k]};let tracks,was,floor;const c=document.createElement('canvas'),x=c.getContext('2d');
 P.ready=async()=>{const s=performance.getEntriesByType('resource').map(r=>r.name).find(n=>n.includes('weapon_tracks.mjs'));tracks=(await import(s)).tracks};
 P.draw=()=>{for(let i=0;i<1500&&(C.blade.p||C.atk);i++)run(1);d.cbPress('atk');for(let i=0;i<300&&!C.atk;i++)run(1);for(let i=0;i<300&&C.atk;i++)run(1);for(let i=0;i<900&&C.engagedT>0;i++){C.blade.idle=0;run(1)}};
 P.step=(n=1)=>{for(let i=0;i<n;i++){C.blade.idle=0;d.frame(1,1/60)}};
 P.start=(name,k,sex)=>{const t=tracks[name];was=was||t.ranges['up:MH_RUN'];t.ranges['up:MH_RUN']=k?t.ranges['選'+k]:was;floor=null;go({});P.step(30);d.teleport(250,385);P.step(20);go({KeyW:1,ShiftLeft:1});P.step(90);P.phase(0)};
 P.stop=()=>{go({});P.step(60)};
 P.phase=t=>{const a=d.heroActs[d.heroCur],u=()=>a.time/a.getClip().duration;let p=u();for(let n=160;n--;){P.step();const q=u();if(q<p?(p<=t||q>=t):(p<=t&&q>=t))return u();p=q}};
 P.shot=(yaw,up,W,H,dist,bone,q=.92)=>{const cam=d.camera,o=cam.clone(),t=d.hero.position.clone();if(bone){d.heroRoot.traverse(b=>{if(b.isBone&&b.name.endsWith(bone))b.getWorldPosition(t)});t.addScaledVector(new T.Vector3(0,-1,0),.03)}else{floor=floor==null?t.y:floor+(t.y-floor)*.15;t.y=floor+.84}
  const f=new T.Vector3(Math.sin(yaw),up,Math.cos(yaw)).applyAxisAngle(new T.Vector3(0,1,0),d.hero.rotation.y).normalize();cam.aspect=W/H;cam.fov=30;cam.near=.05;cam.updateProjectionMatrix();cam.position.copy(t).addScaledVector(f,dist);cam.lookAt(t);cam.updateMatrixWorld(true);d.scene.updateMatrixWorld(true);R.setPixelRatio(1);R.setSize(W,H,false);window.RR(d.scene,cam);c.width=W;c.height=H;x.drawImage(R.domElement,0,0,W,H);cam.copy(o);return c.toDataURL('image/jpeg',q).split(',')[1]}}"""
VIEW = {'左側': (math.pi / 2, .06), '右側': (-math.pi / 2, .06), '背面': (math.pi, .1)}; FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'


def pair(mate, out, who, label, pic):
    from PIL import Image
    s = Image.new('RGB', (460 * 4, 646 * 2), (24, 26, 32))
    for r, (when, note) in enumerate((('舊', '修改前'), ('新', '放大後：刀身寬 1.45 倍、厚 1.5 倍、全長 1.12 倍，柄與護手一起加粗'))):
        label(s, (14, r * 646 + 6), note, 26)
        for i, q in enumerate(mate[when]): p = pic(q); label(p, (8, 4), ('正面', '側面', '跑步中', '握柄近看')[i], 20); s.paste(p, (i * 460, r * 646 + 46))
    s.save(out / f'雙刀放大_新舊並排_{who}.jpg', quality=92)


def shoot(name, tmp, out, old):
    from PIL import Image, ImageDraw, ImageFont
    from shots import game, serve, sync_playwright, wear
    tmp, out = Path(tmp), Path(out); out.mkdir(parents=True, exist_ok=True); font = lambda s: ImageFont.truetype(FONT, s); pic = lambda b: Image.open(io.BytesIO(base64.b64decode(b))).convert('RGB'); info = json.loads((tmp / 'info.json').read_text()); http = serve(); mate = {}
    def label(im, xy, t, s=24, fill='white'): ImageDraw.Draw(im).text(xy, t, font=font(s), fill=fill, stroke_width=max(2, s // 9), stroke_fill=(20, 22, 28))
    def looks(a):      # 新舊並排：正面、側面、跑步中、握柄近看
        a.evaluate('()=>PICK.stop()'); r = [a.evaluate('()=>PICK.shot(0,.08,460,600,3.5)'), a.evaluate('()=>PICK.shot(Math.PI/2,.06,460,600,3.5)')]; a.evaluate('n=>PICK.start(n,"","")', name); a.evaluate('()=>PICK.phase(.12)'); r.append(a.evaluate('()=>PICK.shot(-.75,.1,460,600,3.5)')); a.evaluate('()=>PICK.stop()'); r.append(a.evaluate("()=>PICK.shot(-.9,.15,460,600,1.15,'RightHand')")); return r
    with sync_playwright() as pw:
        done = tmp / 'mate_舊.json'
        if old and done.exists(): mate['舊'] = json.loads(done.read_text())
        for when in (['舊'] if old and '舊' not in mate else []) + ['新']:
            b, a, errs = game(pw, http, name[2], old if when == '舊' else None, route=None if when == '舊' else {'weapon_tracks.mjs': tmp / 'weapon_tracks.mjs', f'{name}.bin': tmp / f'{name}.bin'}); wear(a, 'tw'); a.evaluate(JS); a.evaluate('()=>PICK.ready()'); a.evaluate('()=>{PICK.draw()}'); mate[when] = looks(a); (tmp / f'mate_{when}.json').write_text(json.dumps(mate[when])); print(when, errs, flush=True)
            if when == '舊': b.close()
        if '--mate' in sys.argv: b.close(); http.shutdown(); return pair(mate, out, '男' if name[2] == 'm' else '女', label, pic)      # 只重拍新舊並排
        t0 = time.time(); w, h = 300, 390; grid = Image.new('RGB', (90 + w * 12 // 1, 0 + (h + 46) * 3), (24, 26, 32)); hands = Image.new('RGB', (420 * 4, 460 * 3), (24, 26, 32)); vids = {}
        for r, k in enumerate(NAMES):
            a.evaluate('([n,k])=>PICK.start(n,k,"")', [name, k]); y = r * (h + 46); g = info[k]; label(grid, (14, y + 6), f"{k}　{NAMES[k]}　　手腕側偏 {g['尺偏'][0]}～{g['尺偏'][1]} 度、掌屈 {g['掌屈']} 度；刀身離身體最近 {g['離身體']} 公分、離自己前臂最近 {g['離前臂']} 公分；碰到身體 {g['碰到']} 格", 25); label(grid, (22, y + 200), k, 50)
            for j, u in enumerate((0, .25, .5, .75)):
                a.evaluate('u=>PICK.phase(u)', u)
                for i, (v, (yaw, up)) in enumerate(VIEW.items()): s = pic(a.evaluate('([y,u,w,h])=>PICK.shot(y,u,w,h,3.9)', [yaw, up, w, h])); label(s, (8, 4), f'{v} {j + 1}/4', 18); grid.paste(s, (90 + (i * 4 + j) * w, y + 46))
                if j in (0, 2):
                    for i, (bone, yaw) in enumerate((('RightHand', -1.9), ('LeftHand', 1.9))): s = pic(a.evaluate('([y,b])=>PICK.shot(y,.12,420,460,1.1,b)', [yaw, bone])); label(s, (8, 4), f"{k}　{'右' if i == 0 else '左'}手　步相 {j + 1}/4", 20); hands.paste(s, ((j + i) * 420, r * 460))
            a.evaluate('()=>PICK.phase(0)'); d = tmp / f'v{k}'; d.mkdir(exist_ok=True); n = 0      # 影片：正常速度 80 張（每張走 2 格），再半速 80 張
            for i in range(0, 160, 8):
                for q in a.evaluate("([i,V])=>{const o=[];for(let j=i;j<i+8;j++){o.push(V.map(([y,u])=>PICK.shot(y,u,480,520,4,null,.88)));PICK.step(j<80?2:1)}return o}", [i, [VIEW['右側'], (2.75, .13)]]):
                    s = Image.new('RGB', (480, 1040)); s.paste(pic(q[0]), (0, 0)); s.paste(pic(q[1]), (0, 520)); label(s, (12, 8), f'{k}　{NAMES[k]}', 26); label(s, (12, 1000), '正常速度' if n < 80 else '半速', 22); s.save(d / f'{n:03d}.jpg', quality=92); n += 1
            print(k, round(time.time() - t0), '秒', errs, flush=True)
        b.close()
    http.shutdown(); who = '男' if name[2] == 'm' else '女'; grid.save(out / f'雙刀跑步_三種握法_{who}.jpg', quality=90); hands.save(out / f'雙刀跑步_三種握法_握柄近看_{who}.jpg', quality=90)
    inp = [x for k in NAMES for x in ('-framerate', '30', '-i', str(tmp / f'v{k}' / '%03d.jpg'))]; subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *inp, '-filter_complex', '[0][1][2]hstack=3,zscale=min=170m:rin=full:m=709:r=limited,format=yuv420p', '-c:v', 'libx264', '-crf', '21', '-movflags', '+faststart', str(out / f'雙刀跑步_三種握法並排_{who}.mp4')], check=True)
    if old: pair(mate, out, who, label, pic)


if __name__ == '__main__':
    if sys.argv[1] == '算': bake_(*sys.argv[2:5])
    else: shoot(*sys.argv[2:5], next((a[6:] for a in sys.argv if a.startswith('--old=')), None))
