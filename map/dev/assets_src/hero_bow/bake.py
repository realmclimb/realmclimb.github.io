# 弓箭動作烘焙：g2c.py 轉出的原片 JSON → 遊戲用 c/hero_bow.json（格式同 c/hero_meshy.json）
# 用法（在 map/ 底下）：python3 -I dev/assets_src/hero_bow/bake.py 原片1.json [原片2.json ...] c/hero_bow.json
#   原片 JSON 是 g2c.py 各自從 bow_cuts.json 的 sources 列的 GLB 轉出的（片段名不重複，可一起給）
# 剪段、轉向、抬髖的數值都在同資料夾的 bow_cuts.json。規則照 hero_meshy/seg.py：
# - 只留髖部位置與各骨旋轉（其他骨的位置軌是 1 m 尺度，丟掉，用身體自己的靜止長度）
# - 30 fps 重新取樣，旋轉用球面插值；整段不動的骨頭只存一格；數值取 4 位小數
# - 髖部水平：扣掉段首位置與首尾淨位移（段首段尾都回到角色原點），位移交給遊戲
# - 髖部高度：Meshy 尺度原值，遊戲載入時乘「身體髖高 ÷ 0.4316」
# - 每段給自己的 uuid（mb-段名）：three.js 的 mixer 用 uuid 快取動作
# 這裡另外做兩件機械性修正（只動髖部，其他骨不動）：
# - 轉向：髖部旋轉左乘「繞世界 Y 轉 yaw 度」，髖部位置的 x、z 一起轉（骨架外層 SmartRigArmature 沒有旋轉，髖的父空間就是世界）
# - 抬髖：髖高加 lift（遊戲公尺，男身）÷ 男身換算倍率；女身經 hero_retarget 後還差的量記在 bow_cuts.json 的 liftF，由載入端加
# 穿頭、拖步、後仰、側彎這些要判斷手感的修正不在這裡做（交給 Astra）。
import json, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
FPS = 30
HIPS = 'mixamorigHips'


def slerp(a, b, u):
    d = sum(x * y for x, y in zip(a, b))
    if d < 0: b = [-x for x in b]; d = -d
    if d > .9995: r = [x + (y - x) * u for x, y in zip(a, b)]
    else:
        th = math.acos(d); s = math.sin(th)
        wa, wb = math.sin((1 - u) * th) / s, math.sin(u * th) / s
        r = [wa * x + wb * y for x, y in zip(a, b)]
    l = math.sqrt(sum(x * x for x in r)); return [x / l for x in r]


def sample(t, times, vals, n):
    # 與 seg.py 的 sample_vec 相同：超出範圍取端點，中間線性／球面插值
    if t <= times[0]: return vals[0:n]
    if t >= times[-1]: return vals[(len(times) - 1) * n:len(times) * n]
    lo, hi = 0, len(times) - 1
    while hi - lo > 1:
        m = (lo + hi) // 2
        if times[m] <= t: lo = m
        else: hi = m
    u = (t - times[lo]) / (times[hi] - times[lo])
    a, b = vals[lo * n:lo * n + n], vals[hi * n:hi * n + n]
    return slerp(a, b, u) if n == 4 else [x + (y - x) * u for x, y in zip(a, b)]


def qmul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]


def yaw_quat(deg):
    h = math.radians(deg) / 2
    return [0.0, math.sin(h), 0.0, math.cos(h)]


def male_factor():
    # 男身靜止髖高（遊戲公尺）÷ 0.4316：髖高在載入時乘這個倍率，所以抬髖量要先除回 Meshy 尺度
    base = json.load(open(os.path.join(HERE, '..', '..', '..', 'cc', 'base_m.json')))
    hip = next(n for n in base['nodes'] if n['name'].replace(':', '') == HIPS)
    return hip['translation'][1] / 0.4316


def bake_segment(name, seg, clip, k):
    f0, f1 = seg['f0'], seg['f1']
    if not (0 <= f0 < f1): raise SystemExit(f'{name}：格數區間不對 {f0}–{f1}')
    if f1 / FPS > clip['duration'] + 1e-3: raise SystemExit(f'{name}：f{f1} 超出 {clip["name"]} 長度')
    N = f1 - f0
    qy = yaw_quat(seg.get('yaw', 0))
    c, s = math.cos(math.radians(seg.get('yaw', 0))), math.sin(math.radians(seg.get('yaw', 0)))
    lift = seg.get('lift', 0) / k
    tracks, seen = [], set()
    for t in clip['tracks']:
        isq = t['name'].endswith('.quaternion')
        if not isq and t['name'] != HIPS + '.position': continue
        if t['name'] in seen: raise SystemExit(f'{name}：軌道重複 {t["name"]}')
        seen.add(t['name'])
        n = 4 if isq else 3
        vals = []
        for i in range(N + 1):
            v = sample((f0 + i) / FPS, t['times'], t['values'], n)
            if t['name'] == HIPS + '.quaternion':
                v = qmul(qy, v)
            elif not isq:
                # three.js 繞 +Y 轉 θ：x' = x·cosθ + z·sinθ，z' = −x·sinθ + z·cosθ
                v = [v[0] * c + v[2] * s, v[1] + lift, -v[0] * s + v[2] * c]
            vals += v
        if not isq:
            x0, z0 = vals[0], vals[2]; x1, z1 = vals[N * 3], vals[N * 3 + 2]
            for i in range(N + 1):
                u = i / N
                vals[i * 3] -= x0 + (x1 - x0) * u; vals[i * 3 + 2] -= z0 + (z1 - z0) * u
        else:
            # 相鄰格取同半球，避免播放時繞遠路
            for i in range(1, N + 1):
                a, b = vals[(i - 1) * 4:i * 4], vals[i * 4:i * 4 + 4]
                if sum(x * y for x, y in zip(a, b)) < 0: vals[i * 4:i * 4 + 4] = [-x for x in b]
        times = [round(i / FPS, 4) for i in range(N + 1)]
        if max(abs(v - vals[i % n]) for i, v in enumerate(vals)) < 2e-4: times, vals = [0], vals[:n]
        tracks.append({'name': t['name'], 'type': t['type'], 'times': times, 'values': [round(v, 4) for v in vals]})
    if HIPS + '.position' not in seen: raise SystemExit(f'{name}：來源缺髖部位置軌')
    return {'name': name, 'uuid': 'mb-' + name, 'duration': round(N / FPS, 4), 'tracks': tracks, 'blendMode': 2500}


def main():
    if len(sys.argv) < 3: raise SystemExit('用法：python3 -I bake.py 原片1.json [原片2.json ...] 輸出.json')
    src = {}
    for f in sys.argv[1:-1]:
        for k, v in json.load(open(f)).items():
            if k in src: raise SystemExit(f'{k} 在兩個原片 JSON 裡都有，請只轉一份')
            src[k] = v
    cuts = json.load(open(os.path.join(HERE, 'bow_cuts.json')))
    k = male_factor()
    out = {}
    for name, seg in cuts['segments'].items():
        key = 'H_' + seg['clip']
        if key not in src: raise SystemExit(f'{name}：原片 JSON 裡沒有 {key}（先用 g2c.py 轉出）')
        out[name] = bake_segment(name, seg, src[key], k)
    json.dump(out, open(sys.argv[-1], 'w'), separators=(',', ':'))
    print(len(out), '段：', '、'.join(f'{n} {c["duration"]}s' for n, c in out.items()), f'（男身髖高倍率 {k:.4f}）')


if __name__ == '__main__':
    main()
