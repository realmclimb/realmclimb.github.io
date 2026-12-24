"""新技能的動作片段（map/c/skill020.json）→ 播放器認得的一段（up:GS_CRAG、up:TW_CROSS）：手臂角度照片段原樣，武器用預設握法。
這樣切進這招時會跟其他招一樣規劃路線（via）、避讓（detour）、判斷出招。同時把片段加進錄影目錄的 clips，cross.mjs、sink.py 才能測。重烘武器資料後要重跑。
用法：skill_rows.py 錄影目錄 skill020.json [TW_CROSS] 只接指定的"""
import fcntl, gzip, hashlib, json, sys
from pathlib import Path
import numpy as np
from scipy.spatial.transform import Rotation as Rot
HERE = Path(__file__).resolve().parent; TRACKS = HERE.parents[1] / 'animation/weapon_tracks.mjs'; HEADER = 'export const tracks = '; N = lambda b: b.replace('mixamorig', ''); USE = {'gs': 'GS_CRAG', 'tw': 'TW_CROSS'}; USE = {k: v for k, v in USE.items() if len(sys.argv) < 4 or v in sys.argv[3].split(',')}
src, D = sys.argv[1], json.load(open(sys.argv[2])); PARTS = D['parts']; ARMS = [s + k for s in ('Left', 'Right') for k in ('Shoulder', 'Arm', 'ForeArm', 'Hand')]
unit = lambda m: m / np.r_[np.linalg.norm(m[:3, :3], axis=0), 1]
for sex in 'mf':
    C = json.load(gzip.open(f'{src}/clips{sex}.json.gz')); names = [N(b) for b in C['bones']]; par = [names.index(N(p)) if N(p) in names else -1 for p in C['parents']]
    rest = [unit(np.array(m).reshape(4, 4).T) for m in C['clips']['Idle']['frames'][0]]; local = [rest[i] if p < 0 else np.linalg.inv(rest[p]) @ rest[i] for i, p in enumerate(par)]; worlds = {}
    for clip, both in D['clips'].items():
        K = both[sex]; n = len(K['hips']) // 3; Fr = []
        for i in range(n):
            W = [None] * len(names)
            for j, b in enumerate(names):
                L = local[j].copy()
                if b in PARTS: L[:3, :3] = Rot.from_quat(np.array(K['rot'][PARTS.index(b)][4 * i:4 * i + 4], float)).as_matrix()
                if b == 'Hips': L[:3, 3] = np.array(K['hips'][3 * i:3 * i + 3]) * 1e-4; W[j] = L; continue      # 骨盆直接存角色座標
                W[j] = L if par[j] < 0 else W[par[j]] @ L
            Fr.append(W)
        worlds[clip] = Fr; C['clips'][clip] = {'dur': K['dur'], 'clip': clip, 'frames': [[np.round(w.T.ravel(), 6).tolist() for w in W] for W in Fr]}
    tmp = Path(f'{src}/.clips{sex}.tmp')      # 先寫旁邊再換上，別的程式不會讀到一半
    with gzip.open(tmp, 'wt', compresslevel=4) as f: json.dump(C, f)
    tmp.replace(f'{src}/clips{sex}.json.gz')
    for kind, clip in USE.items():
        name, key, K = kind + sex, 'up:' + clip, D['clips'][clip][sex]; n = len(K['hips']) // 3
        with open('/tmp/rc_tracks.lock', 'w') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX); head, text = TRACKS.read_text().split(HEADER); T = json.loads(text); t = T[name]; file = HERE.parent / f'{name}.bin'; raw = np.frombuffer(file.read_bytes(), '<i2'); width = 34 + 7 * len(t['gear']); size = max(a + c + 1 for a, c in t['ranges'].values())
            if key in t['ranges']: a, c = t['ranges'][key]; at = a if c + 1 == n else None; assert at is not None, '長度變了，請先從基本段重烘'
            else: at = size
            rows = np.array([sum((K['rot'][PARTS.index(b)][4 * i:4 * i + 4] for b in ARMS), []) + [1e4, 1e4] + [x * 1e4 for g in t['grip'] for x in g] for i in range(n)], float) * 1.6
            for i in range(1, n):      # 相鄰兩格的四元數取同一邊
                for o in range(0, 32, 4):
                    if rows[i, o:o + 4] @ rows[i - 1, o:o + 4] < 0: rows[i, o:o + 4] *= -1
            rows = np.rint(rows).astype('<i2').ravel(); raw = np.concatenate((raw[:at * width], rows, raw[(at + (n if at < size else 0)) * width:])); blob = raw.astype('<i2').tobytes(); file.write_bytes(blob)
            W = worlds[clip][10]; I = np.linalg.inv(W[names.index('Spine2')]); up = lambda k: (W[names.index('Head')] @ (0, k, 0, 1))[:3]; pts = [W[names.index(b)][:3, 3] for b in ('Hips', 'Spine1', 'Neck')] + [up(.12), up(.26)] + [W[names.index(s + b)][:3, 3] for s in ('Left', 'Right') for b in ('UpLeg', 'Leg', 'Foot')]
            t['ranges'][key] = [int(at), n - 1]; t['hold'][key] = t['hold']['up:MH_A1']; t['torso'][key] = [round(float(x), 3) for p in pts for x in (I @ np.r_[p, 1])[:3]]; t['v'] = hashlib.sha256(blob).hexdigest()[:10]; t['extra'] = [*[e for e in t.get('extra', []) if e != key], key]
            TRACKS.write_text(head + HEADER + json.dumps(T, ensure_ascii=False, separators=(',', ':')).replace('},"', '},\n"') + '\n'); print(name, key, at, n, t['v'], t['torso'][key][:6])
