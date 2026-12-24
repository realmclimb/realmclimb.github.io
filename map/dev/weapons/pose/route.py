"""雙手劍切換動作時的中途點：cross.mjs（LIB=1）把全部擺好的姿勢當中途點各試一遍，每一種「從哪個狀態 → 哪個動作」挑最好的一個，寫進 weapon_tracks.mjs 的 via（null＝直接過去）。
評分＝劍有沒有白繞、手總共轉幾度、每格會不會太快、碰不碰身體（播放器 plan 同一套）。同一個鍵有好幾種起點時看最差的那次。改了資料或時間分配要重算，之後再跑 detour.py。
用法：route.py 錄影目錄 gsm [動作,…]"""
import fcntl, json, os, subprocess, sys, tempfile
from pathlib import Path
HERE = Path(__file__).resolve().parent; TRACKS = HERE.parents[1] / 'animation/weapon_tracks.mjs'; HEADER = 'export const tracks = '; src, name = sys.argv[1:3]; read = lambda: json.loads(TRACKS.read_text().split(HEADER)[1])
acts = sys.argv[3].split(',') if len(sys.argv) > 3 else [k[3:] for k in read()[name]['ranges'] if k.startswith('up:') and k != 'up:Death_A'] + ['MH_WALK']; best = {}
for to in acts:
    with tempfile.TemporaryDirectory(dir='/dev/shm') as t: subprocess.run(['node', str(HERE / 'cross.mjs'), src, name, t + '/x.json', '-', to], check=True, stdout=subprocess.DEVNULL, env={**os.environ, 'LIB': '1', 'FRAMES': '26' if to in ('Idle', 'MH_WALK', 'MH_RUN') else '4', 'PHASES': '1'}); D = json.load(open(t + '/x.json'))
    for e, v in D['seen'].items():
        if e.split('|')[0].split('>')[1] != to: continue      # 起點那幾步自己的切換不算
        c = v['costs']; k = min(range(len(c)), key=lambda i: c[i][0]); k = 0 if c[0][0] < c[k][0] + .4 else k
        if e not in best or c[k][0] > best[e][1]: best[e] = D['library'][k], c[k][0], c[k][1], c[k][2] * 57.3, v['frames'], c[0][0]
    print(name, to, len(best), flush=True)
with open('/tmp/rc_tracks.lock', 'w') as lock: fcntl.flock(lock, fcntl.LOCK_EX); head = TRACKS.read_text().split(HEADER)[0]; T = read(); T[name]['via'] = {**(T[name].get('via') or {}), **{e: v[0] for e, v in best.items()}}; TRACKS.write_text(head + HEADER + json.dumps(T, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n')
for e, v in sorted(best.items(), key=lambda x: -x[1][1])[:40]: print(f'{e:34} 代價 {v[1]:5.1f}（直接 {v[5]:5.1f}） 碰 {v[2]:.3f} 共轉 {v[3]:4.0f}°／{v[4]:.0f} 格 中途 {v[0]}')
