"""在真遊戲裡逐格拍流影步（軟體繪圖，極致畫質一格約數秒），再由 ffmpeg 接成短片：每個鏡頭先正常速度兩次、再四分之一速度一次。
用法：flow_film.py 輸出目錄 m|f [畫質]　　先接好 map/m、搶到 /tmp/rc_browser.lock。每格存成 JPEG，中斷後重跑會接著拍"""
import base64, subprocess, sys, threading, time
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
import flow_live as L
SHOTS = (('back', .30, 5.6, 12, 'wolf'), ('side', 1.25, 5.4, 12, ''), ('night', .55, 5.6, 0, ''))      # 名稱、鏡頭方位、距離、幾點、放哪種野獸
BEFORE, AFTER = 6, 44


def main(out, sex='m', q='extreme'):
    out = Path(out) / sex; out.mkdir(parents=True, exist_ok=True); http = ThreadingHTTPServer(('127.0.0.1', 0), partial(L.Local, directory=str(L.ROOT))); threading.Thread(target=http.serve_forever, daemon=True).start(); files = L.scripts()
    with L.sync_playwright() as pw:
        for name, yaw, dist, hour, foe in SHOTS:
            if (out / f'{name}_{BEFORE + AFTER - 1:03d}.jpg').exists(): continue
            b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader', '--js-flags=--max-old-space-size=1800']); a = b.new_page(viewport={'width': 1280, 'height': 720}); L.enter(a, files, http.server_port, sex, q, hour)
            if foe: a.wait_for_function("s=>{__dbg.frame(1,1/60);return __dbg.MOBS.some(q=>q.sp===s&&q.cb&&q.g)}", arg=foe, polling=300, timeout=200000); a.evaluate('()=>FL.far()')
            a.evaluate("([y,h,k,foe])=>{const d=__dbg;FL.clear();d.teleport(250,385);d.P.head=0;d.cam.yaw=y;d.cam.dist=k;d.frame(90,1/60);d.P.head=0;FL.hold=()=>{};if(foe){const m=d.MOBS.find(q=>q.sp===foe&&q.cb&&q.cb.st!=='dead');m.hide=false;m.g.visible=true;FL.hold=()=>{m.X=250.3;m.Y=387.2;m.head=Math.PI/2;if(m.cb.st!=='dead')m.cb.st='idle'}}FL.hold();d.frame(2,1/60)}", [yaw, hour, dist, foe]); t0 = time.time()
            for i in range(BEFORE + AFTER):
                u = a.evaluate("([i,n,y])=>{const d=__dbg;d.cam.yaw=y;d.P.head=d.CB.cast?d.P.head:0;if(i===n)__cast20.cast('twFlow');FL.hold();d.renderer.render=R0;d.frame(1,1/60);const u= d.renderer.domElement.toDataURL('image/jpeg',.92);d.renderer.render=()=>{};return u}", [i, BEFORE, yaw]); (out / f'{name}_{i:03d}.jpg').write_bytes(base64.b64decode(u.split(',')[1]))
                if i == 3: print(name, '每格', round((time.time() - t0) / 4, 1), '秒', flush=True)
            b.close(); print(name, '好了', flush=True)
    names = []
    for name, *_ in SHOTS:
        F = [out / f'{name}_{i:03d}.jpg' for i in range(BEFORE + AFTER)]; normal = F[::2] + [F[-1]] * 6; names += normal * 2 + [f for f in F for _ in (0, 1)]
    (out / 'list.txt').write_text(''.join(f"file '{f}'\nduration {1 / 30:.6f}\n" for f in names)); subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', str(out / 'list.txt'), '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-b:v', '8M', '-maxrate', '14M', '-bufsize', '16M', '-preset', 'medium', str(out.parent / f'流影步_{"男" if sex == "m" else "女"}.mp4')], check=True); print('短片', len(names) / 30, '秒')


if __name__ == '__main__': main(*sys.argv[1:])
