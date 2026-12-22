"""python3 weapon_frames.py /tmp/rc-weapons >frames.csv，索引從 0 開始。"""
from collections import defaultdict
from math import acos, degrees, dist, sqrt
from pathlib import Path
import csv
import json
import sys


def rotation(a, b):
    p, q = a[3:], b[3:]
    dot = sum(x*y for x, y in zip(p, q))
    norm = sqrt(sum(x*x for x in p) * sum(y*y for y in q))
    return degrees(2 * acos(min(1, abs(dot / norm))))


def point(transform, local):
    x, y, z, r = transform[3:]
    u, v, w = local
    i, j, k = y*w-z*v, z*u-x*w, x*v-y*u
    return [transform[0]+u+2*(r*i+y*k-z*j),
            transform[1]+v+2*(r*j+z*i-x*k),
            transform[2]+w+2*(r*k+x*j-y*i)]


def grips(kind, frame):
    # 記錄順序為髖、左右各三根臂骨、兩腳、裝備、其餘骨架。
    left = kind in ('bo', 'tw', 'gs')
    if left:
        index = 10 if kind == 'tw' else 9
        yield dist(point(frame[3], [.046, .084, -.017]),
                   point(frame[index], [0, 0, -.139 if kind == 'gs' else 0]))
    if kind != 'bo':
        offset = {'gs': .009, 'sh': .047}.get(kind, 0)
        yield dist(point(frame[6], [-.046, .084, -.017]), point(frame[9], [0, 0, offset]))



def string_gap(frame):
    # 以弓梢兩缺口定出弦段，對左右端點做區間限制。只作骨軸退化檢查。
    def dot(a, b):
        return sum(x*y for x, y in zip(a, b))

    def sub(a, b):
        return [x-y for x, y in zip(a, b)]

    def clip(x):
        return max(0, min(1, x))

    scale = 1.15 / 1.9
    lo, hi = (point(frame[9], [0, h*scale, -.322*scale]) for h in [-.878, .878])
    u = sub(hi, lo)
    a = dot(u, u)

    def gap(j):
        v = sub(frame[j+1][:3], frame[j][:3])
        r = sub(lo, frame[j][:3])
        b, c = dot(u, v), dot(v, v)
        d, e = dot(u, r), dot(v, r)
        s = clip((b*e-c*d)/max(a*c-b*b, 1e-12))
        t = clip((b*s+e)/c)
        s = clip((b*t-d)/a)
        return sqrt(sum((x+s*y-t*z)**2 for x, y, z in zip(r, u, v)))
    return min(gap(1), gap(2))


def peaks(rows):
    pos = max(rows)
    rot = max(rows, key=lambda r: r[1])
    return [pos[0], *pos[2:], rot[1], *rot[2:]]


def report(path, kind, sex, base, writer):
    obj = json.loads(path.read_text())
    frames = obj['trace']
    labels = [s.replace('mixamorig', '') for s in obj['labels']]
    assert obj['out'][0] == base['out'][0], obj['out']
    assert obj['out'][4] == base['out'][4], obj['out']
    # 最初三擊與翻滾在灰狼進場前，避開後段 AI 的變動。
    assert [r[5] for r in frames[:180]] == [r[5] for r in base['trace'][:180]], path
    if kind == 'bo':
        gap, index = min((string_gap(row[-1]), i) for i, row in enumerate(frames))
        print(f'{sex} 弦至左臂骨軸最小 {gap*1000:.1f} mm，第 {index} 格', file=sys.stderr)
        assert gap > .04, '弓弦過於接近左臂，需覆核該格蒙皮'
    joints = [i for i, name in enumerate(labels) if i in range(1, 7) or name.startswith('trial-')]
    groups, all_rows, grip = defaultdict(list), [], []
    for i, (prev, cur) in enumerate(zip(frames, frames[1:]), 1):
        name = cur[3] or cur[0]
        if 0 < cur[1] < 1000:
            name = 'draw' if cur[1] > prev[1] else 'stow'
        for j in joints:
            a, b = prev[-1][j], cur[-1][j]
            row = (round(1000*dist(a[:3], b[:3]), 2), round(rotation(a, b), 2), i, labels[j])
            all_rows.append(row)
            groups[name].append(row)
        if cur[0] in ('MH_A1', 'MH_A2', 'MH_A3') and cur[1] == 1000:
            grip.extend(grips(kind, cur[-1]))
    for name, rows in [('全部', all_rows), *groups.items()]:
        hand = [x for x in rows if x[3].endswith('Hand')]
        weapon = [x for x in rows if x[3].startswith('trial-') and x[3] != 'trial-bag']
        writer.writerow([kind, sex, name, len(rows)//len(joints), *peaks(hand), *peaks(weapon),
                         *peaks(rows), round(max(grip)*1000, 2) if name == '全部' else ''])


if __name__ == '__main__':
    folder = Path(sys.argv[1])
    baseline = json.loads((folder/'m-default.json').read_text())
    output = csv.writer(sys.stdout, lineterminator='\n')
    output.writerow(['武器', '體型', '片段或技能', '格間數',
                     *[k+t for k in ['手腕', '主副武器', '上肢及裝備']
                       for t in ['最大位移mm', '位移格', '位移節點', '最大轉角°', '轉角格', '轉角節點']],
                     '普攻握把最大偏差mm'])
    for k in ('gs', 'sh', 'bo', 'st', 'tw'):
        for s in 'mf':
            report(folder/f'{s}-{k}.json', k, s, baseline, output)
