"""走跑循環重烘落蹄（Blender 內執行）。
原片著地時蹄子往後掃的速度忽快忽慢（野鹿奔跑 2～9 公尺／秒），有的蹄根本沒踩到地，播放器只好每格硬釘，膝蓋一直抖。
這裡把每隻蹄的著地段改成等速直線後掃、貼地，離地後用曲線平順接回原片的擺腿，再以兩節反解寫回腿骨轉角。身體、頭尾、擺腿姿勢照原片。
  blender -b -P stride.py -- 匯出.json 片段資料夾(map/c)        （或 python 直接跑，bpy 模組版）
"""
import bpy, json, math, sys
from mathutils import Vector, Quaternion
a = sys.argv[sys.argv.index('--') + 1:]
D = json.load(open(a[0])); C = a[1]; sp = D['sp']
# 片段 → (檔案, 鍵, 等速後掃公尺／秒, 判定著地的高度, 最短著地格數, 身體壓低公尺)。腿本來就快伸直，跨得開就得壓低一點，不然蹄子搆不到地
PLAN = {
 'D_fawn_walk02': ('deer_meshy', 'D_fawn_walk02', 1.0, .012, 26, .045), 'deer_trot': ('deer', 'deer_trot', 1.9, .012, 12, .015), 'D_horse_Sprint': ('deer_meshy', 'D_horse_Sprint', 7.2, .03, 4, .07),
 # 野豬：底稿由 boar_export.mjs 錄下來
 'B_step': ('boar_meshy', 'B_step', 1.1, .02, 34, .0), 'B_trot': ('boar_meshy', 'B_trot', 2.6, .03, 18, .0), 'B_gallop': ('boar_meshy', 'B_gallop', 5.4, .04, 7, .0),
 'I_fawn_walk02': ('ibex', 'I_fawn_walk02', .95, .012, 26, .05), 'I_horse_Canter': ('ibex', 'I_horse_Canter', 2.6, .03, 11, .06), 'I_horse_Sprint': ('ibex', 'I_horse_Sprint', 6.4, .03, 4, .07),
}
def curve(points, frames, cyclic):
    """用 Blender 的動畫曲線（自動貝茲）內插，取樣成每格一值。points：[(格, 值)]"""
    act = bpy.data.actions.new('tmp'); ob = curve.ob; ob.animation_data_create(); ob.animation_data.action = act
    fc = act.fcurve_ensure_for_datablock(ob, 'location', index=0)
    for f, v in points: fc.keyframe_points.insert(f, v, options={'FAST'})
    for k in fc.keyframe_points: k.interpolation = 'BEZIER'; k.handle_left_type = k.handle_right_type = 'AUTO'
    fc.update(); out = [fc.evaluate(f) for f in frames]
    ob.animation_data_clear(); bpy.data.actions.remove(act); return out
curve.ob = bpy.data.objects.new('curve', None); bpy.context.scene.collection.objects.link(curve.ob)
files = {}
windows = {}
for name, c in D['data'].items():
    f, key, V, floor, least, sink = PLAN[name]
    R = c['rows']; N = len(R) - 1; T = c['duration']; step = V * T / N
    J = files.setdefault(f, json.load(open(f'{C}/{f}.json'))); clip = J[key]
    say = []
    for t in clip['tracks']:
        if t['name'] == 'root.position': t['values'] = [round(v - sink / D['scale'], 5) if i % 3 == 1 else v for i, v in enumerate(t['values'])]
    for r in R:
        for g in r:
            g['low'] -= sink
            for j in ('hip', 'knee', 'end', 'toe'): g[j][1] -= sink
    for k, L in enumerate(D['legs']):
        low = [R[i][k]['low'] for i in range(N)]; toe = [R[i][k]['toe'] for i in range(N)]
        base = min(low)
        sweep = [toe[i - 1][2] - toe[(i + 1) % N][2] for i in range(N)]
        on = [low[i] < base + floor and sweep[i] > 0 for i in range(N)]
        best = (0, 0)
        for s in range(N):
            if on[s] and not on[s - 1]:
                n = 0
                while n < N and on[(s + n) % N]: n += 1
                best = max(best, (n, s))
        n, s = best
        while n < least:   # 太短就往兩邊補，挑比較低的那一側
            if low[(s - 1) % N] < low[(s + n) % N]: s -= 1
            n += 1
        n = min(n, int(N * .66)); windows.setdefault(name, []).append((s % N, n, N)); mid = s + (n - 1) / 2
        half = V * T * (n - 1) / N / 2
        zc = .6 * sum(toe[(s + i) % N][2] for i in range(n)) / n + .4 * sum(R[(s + i) % N][k]['hip'][2] for i in range(n)) / n; xc = sum(toe[(s + i) % N][0] for i in range(n)) / n
        # 差值曲線：著地段給死，半空只在離地、落地各多給兩點維持斜率，中間由貝茲曲線走完
        dz, dy, dx = {}, {}, {}
        for i in range(-2, n + 2):
            j = (s + i) % N; e = zc + half - step * i - toe[j][2]
            if i in (-2, -1, n, n + 1) and not (0 <= i < n):
                w = {-2: .55, -1: .85, n: .85, n + 1: .55}[i]
            else: w = 1
            dz[s + i] = e * w; dx[s + i] = (xc - toe[j][0]) * w; dy[s + i] = -low[j]
            if not 0 <= i < n:   # 落地前、離地後一格就要離開地面，不貼著地掃
                rise = (.02 if V > 5 else .012 if V > 2 else .0035) * (1 if i in (-1, n) else 2.4); dy[s + i] = max(rise, low[j] * .8) - low[j]
        # 擺腿中段回到原片（扣掉身體壓低的份量，離地高度照舊）
        for g in ((.25, .5, .75) if sp == 'boar' else (.36, .5, .64)):
            f0 = round(s + n + g * (N - n)); dz[f0] = dx[f0] = 0; dy[f0] = max(sink * .6 if low[f0 % N] < .1 else 0, (.055 if V > 2 else .035) - low[f0 % N] if sp != 'boar' else 0)   # 往前擺的蹄子至少離地五公分，不貼著地刮過去
            # 野豬原片的前蹄先在肚子下停半圈，最後四格才一口氣甩到前面。改成整段擺腿平均往前送，留兩成五原片的個性
            if sp == 'boar': e = g * g * (3 - 2 * g); dz[f0] = .75 * (zc - half + 2 * half * e - toe[f0 % N][2])
        def full(d):
            pts = sorted(d.items()); pts = [(f - N, v) for f, v in pts] + pts + [(f + N, v) for f, v in pts]
            return curve(pts, range(N), True)
        ez, ey, ex = full(dz), full(dy), full(dx)
        # 彎曲方向：快伸直時原片的彎向不可靠，往整個循環的平均彎向靠，膝蓋才不會翻面
        def bend(r):
            H, K, E = Vector(r['hip']), Vector(r['knee']), Vector(r['end']); u = (E - H).normalized(); p = K - H; return p - u * p.dot(u)
        mean = Vector(); [mean.__iadd__(bend(R[i][k])) for i in range(N)]; mean.normalize()
        out = [[], [], []]; short = 0; worst = 0
        for i in range(N):
            r = R[i][k]; H, K, E = Vector(r['hip']), Vector(r['knee']), Vector(r['end'])
            q = lambda v: Quaternion((v[3], v[0], v[1], v[2]))
            up, qh, qk, qe = q(r['up']), q(r['qh']), q(r['qk']), q(r['qe'])
            y = max(ey[i], .004 - r['low'])
            G = E + Vector((ex[i], y, ez[i])); l, m = (K - H).length, (E - K).length
            d = G - H; want = d.length; top = max((l + m) * .9965, min((E - H).length, (l + m) * .9999))
            if want > top: short += 1; worst = max(worst, want - top); want = top
            u = d.normalized(); pole = K - H; pole -= u * pole.dot(u); src = (E - H).normalized()
            p0 = bend(r) + mean * .05; p0 = src.rotation_difference(u) @ p0; p0 -= u * p0.dot(u); p0.normalize()
            x = (l * l - m * m + want * want) / (2 * want)
            K2 = H + u * x + p0 * math.sqrt(max(0, l * l - x * x)); E2 = H + u * want
            nh = (K - H).rotation_difference(K2 - H) @ qh; nk0 = nh @ (qh.inverted() @ qk)
            E1 = K2 + nk0 @ (qk.inverted() @ (E - K))
            nk = (E1 - K2).rotation_difference(E2 - K2) @ nk0
            for o, v in zip(out, (up.inverted() @ nh, nh.inverted() @ nk, nk.inverted() @ qe)):
                if o and o[-1].dot(v) < 0: v = -v
                o.append(v)
        say.append(f"{'左前 右前 左後 右後'.split()[k]} 著地 {s % N}+{n} 格 後掃 {2 * half:.2f}m 搆不到 {short} 格最多 {worst * 100:.1f}cm")
        for b, o in zip((L['hip'], L['knee'], L['end']), out):
            t = next((t for t in clip['tracks'] if t['name'] == b + '.quaternion'), None)
            if not t: t = {'name': b + '.quaternion', 'type': 'quaternion'}; clip['tracks'].append(t)
            t['times'] = [round(T * i / N, 5) for i in range(N + 1)]
            t['values'] = [round(x, 5) for v in o + [o[0]] for x in (v.x, v.y, v.z, v.w)]
    print(name, *say, sep='\n   ')
for f, J in files.items(): json.dump(J, open(f'{C}/{f}.json', 'w'), separators=(',', ':'), ensure_ascii=False)

# 野豬改用和灰狼同一套步態（gait_v2.mjs），承重窗一起寫進校正檔
if sp == 'boar':
    p = f'{C}/boar_support.json'; S = json.load(open(p))
    for name, w in windows.items():
        S['clips'][name] = {'duration': D['data'][name]['duration'], 'speed': PLAN[name][2], 'floor': 0, 'feet': {t: {'start': round(s / N, 5), 'duty': round((n - 1) / N, 5)} for t, (s, n, N) in zip(('frontToeL', 'frontToeR', 'rearToeL', 'rearToeR'), w)}}
    S['gait'] = {'clips': {'idle': 'B_stand', 'walk': 'B_step', 'fight': 'B_step', 'trot': 'B_trot', 'run': 'B_gallop'}, 'height': {'idle': 0, 'offset': 0, 'walkOffset': 0, 'runOffset': 0, 'runLift': 0},
                 'pace': {'trotFrom': 1.2, 'trotTo': 2.5, 'runFrom': 2.8, 'runTo': 4.7, 'run': 5.4, 'reach': 1}}
    json.dump(S, open(p, 'w'), separators=(',', ':'), ensure_ascii=False)
