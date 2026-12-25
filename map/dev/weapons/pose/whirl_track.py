"""把 c/tw_whirl.json 裡雙刀招式的兩臂也寫進武器資料檔（weapons/twm.bin、twf.bin）與 weapon_tracks.mjs。
沒有這一段，播放器就不認得這招：切進來時不走避讓與單格轉速上限（TWIN_SPIN），手會一兩格甩過四、五十度。
用法：back_track.py TW_WHIRL　　已經有同名、同長度的就只換內容。片段重新匯出後要再跑一次，不然兩份手臂不同"""
import hashlib, json, re, struct, sys
from pathlib import Path
import numpy as np
from skill_whirl import roll,Rotation
W = Path(__file__).resolve().parents[1]; META = W.parent / 'animation/weapon_tracks.mjs'


def add(name):
    J = json.loads((W.parents[1] / 'c/tw_whirl.json').read_text()); text = META.read_text(); at = [J['parts'].index(s + b) for s in ('Left', 'Right') for b in ('Shoulder', 'Arm', 'ForeArm', 'Hand')]
    for sex in 'mf':
        a = text.index(f'"tw{sex}":'); b = text.find('\n"', a + 8); b = len(text) if b < 0 else b
        while text[a:b].count('{') != text[a:b].count('}'): n = text.find('\n"', b + 2); b = len(text) if n < 0 else n      # 一種武器分好幾行寫
        part = text[a:b]; ranges = json.loads(re.search(r'"ranges":(\{[^}]*\})', part)[1]); C = J['clips'][name][sex]; R = np.array(C['rot'], float).reshape(len(J['parts']), -1, 4) * 1e-4; n = R.shape[1]
        file = W / f'tw{sex}.bin'; D = np.frombuffer(file.read_bytes(), '<i2'); width = 34 + 14; size = max(s + c + 1 for s, c in ranges.values()); gear = D[ranges['up:TW_CROSS'][0] * width:][:width][32:]
        Q = R[at].transpose(1, 0, 2); Q /= np.linalg.norm(Q, axis=2, keepdims=True)
        for i in range(1, n): Q[i][(Q[i] * Q[i - 1]).sum(1) < 0] *= -1
        G=np.tile(gear,(n,1))
        for j,side in enumerate('RL'):
            sl=slice(5+j*7,9+j*7)
            bind=Rotation.from_quat(gear[sl])
            for i in range(n):
                q=(bind*Rotation.from_matrix(roll(i,side))).as_quat()
                G[i,sl]=np.rint(q*16000).astype('<i2')
        rows = np.concatenate([(Q.reshape(n, 32) * 16000).round().astype('<i2'), G], 1); key = 'up:' + name
        if key in ranges:
            s, c = ranges[key]; assert c == n - 1, '長度變了：請從沒有這一招的資料檔重做'; D = np.concatenate([D[:s * width], rows.ravel(), D[(s + n) * width:]])
        else:
            D = np.concatenate([D[:size * width], rows.ravel(), D[size * width:]])      # 腰腿差值接在最後一段後面，跟著往後移
            part = part.replace('"up:TW_CROSS":[%d,%d]' % tuple(ranges['up:TW_CROSS']), '"up:TW_CROSS":[%d,%d],"%s":[%d,%d]' % (*ranges['up:TW_CROSS'], key, size, n - 1)).replace('"up:TW_CROSS":[[0,"R"],[0,"L"]]', f'"up:TW_CROSS":[[0,"R"],[0,"L"]],"{key}":[[0,"R"],[0,"L"]]'); part = re.sub(r'("extra":\[[^\]]*"up:TW_CROSS")', rf'\1,"{key}"', part); assert part.count(f'"{key}"') == 3, part.count(f'"{key}"')
        data = D.astype('<i2').tobytes(); file.write_bytes(data); part = re.sub(r'"v":"[0-9a-f]{10}"', '"v":"%s"' % hashlib.sha256(data).hexdigest()[:10], part, count=1); text = text[:a] + part + text[b:]; print(sex, key, n, '格', len(data), 'bytes')
    META.write_text(text)


if __name__ == '__main__':
    for n in sys.argv[1:]: add(n)
