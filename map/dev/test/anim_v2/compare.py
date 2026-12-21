"""核對邏輯軌跡，輸出可直接貼入測試報告的 Markdown。"""
from pathlib import Path
from statistics import mean, median
from math import ceil, isfinite, degrees, remainder, tau, dist
import json
import sys

names = ['combo', 'roll', 'hurt', 'turn', 'pack', 'charge', 'pounce', 'deer', 'gait']


def summary(values):
    if not values:
        return '—'
    if not all(isfinite(v) for v in values):
        raise ValueError("量測陣列含非有限數值")
    p95 = sorted(values)[ceil(.95 * len(values)) - 1]
    return f'{len(values)} / {mean(values):.2f} / {median(values):.2f} / {p95:.2f} / {max(values):.2f}'


def pressure(root):
    print('三狼各自的起手與持續追擊。每段 1.5 秒由連續 91 個追擊樣本構成，每格滑動一次，窗口會重疊。'
          '用距離主角的最大值減最小值看是否只沿等距圓移動，也會受到主角位移影響。\n')
    print('|版本|狼序號|起手格|1.5 秒窗口|距離變幅最小值 m|變幅小於 0.5 m 窗口|')
    print('|---|---:|---|---:|---:|---:|')
    for side in ('old', 'v2'):
        data = json.loads((root / side / 'pack.json').read_text())
        for j in range(3):
            col = 8 + 6 * j
            radii = [dist(t[:2], t[col:col+2]) for t in data['track']]
            states = [p[j][0] for p in data['stats']['pose']]
            begins = [str(i) for i, s in enumerate(states) if s == 'wind' and (not i or states[i-1] != s)]
            spans = []
            for i in range(90, len(states)):
                if states[i-90:i+1].count('chase') == 91:
                    window = radii[i-90:i+1]
                    spans.append(max(window) - min(window))
            low = f'{min(spans):.2f}' if spans else '—'
            print(f"|{side}|{j+1}|{'、'.join(begins)}|{len(spans)}|{low}|{sum(x < 0.5 for x in spans)}|")
    print()


def compare(root):
    print(f'## {root.name}\n')
    print('腳滑與穿地欄依序為樣本格數、平均、中位、P95、最大值，單位 mm。角速率與鏡頭欄取峰值。\n')
    print('|片段|版本|主角腳滑|四足腳滑|主角穿地|四足穿地|轉向 °/s|右上臂 °/s|鏡頭偏移 mm|')
    print('|---|---|---|---|---|---|---:|---:|---:|')
    events, motion = [], []
    for name in names:
        old, new = [json.loads((root / mode / (name + '.json')).read_text()) for mode in ['old', 'v2']]
        for item in (old, new):
            if len(item['track']) != 600:
                raise ValueError(f'{name} 的樣本數不是 600 格')
            for row in item['track']:
                if not all((j == 7 and v is None) or isinstance(v, str)
                           or (v is not None and isfinite(v)) for j, v in enumerate(row)):
                    raise ValueError(f'{name} 的戰鬥數值異常')
        if name != 'pack':
            for attr in ['actions', 'moves', 'holds']:
                if old['stats'][attr] != new['stats'][attr]:
                    raise ValueError(f'{name} 的 {attr} 不同')
            # 近景步態會影響原遊戲每半秒按骨架量取的膠囊。逐項報出位移與角差，
            # 僅有野豬的案例允許毫米級位差。傷害、資源、命中、動作狀態與時間必須完全相同。
            if name in ('combo','charge'):
                pairs = list(zip(old['track'], new['track']))
                hero = max(dist(a[:2], b[:2]) for a,b in pairs)
                mob = max(dist(a[8:10], b[8:10]) for a,b in pairs)
                yaw = max(abs(degrees(remainder(a[i]-b[i],tau))) for a,b in pairs for i in [2,10])
                events.append(f"- {name} 座標偏差峰值　主角 {hero*1000:.3f} mm，"
                              f"野豬 {mob*1000:.3f} mm，最大角差 {yaw:.5f}°")
                if (hero>.001 or mob>.005 or yaw>.01 or
                        any(a[3:8]+a[11:]!=b[3:8]+b[11:] for a,b in pairs)):
                    raise ValueError(f'{name} 位差、角差或戰鬥資料異常')
            elif old['track'] != new['track']:
                first = next(i for i, (a, b) in enumerate(zip(old['track'], new['track'])) if a != b)
                raise ValueError(f'{name} 第 {first} 格起戰鬥資料不同')
        # 灰狼出手時的霸體命中使用 FEEL.armor，35 ms 停頓同格請求 block/weapon。
        def hits(t):
            return [ev[:2] for ev in t['sounds'] if ev[1] in ['heroHit', 'beastHit', 'heroBlock', 'heroPerfect', 'block/weapon']]
        if name != 'pack' and hits(old) != hits(new):
            raise ValueError(f'{name} 的打擊音效事件不同')
        for item, label in [(old, '舊'), (new, 'v2')]:
            s = item['stats']
            h = {ev[0] for ev in hits(item)}
            starts = {ev[0] for ev in s['holds']}
            delta = sorted(h ^ starts)
            events.append(f"- {name} {label}　{len(h)} 格打擊音效。停頓首格餘量（ms） " +
                          ('、'.join(f'{t:g}' for _, t in s['holds']) or '無') +
                          f"。聲音與停頓未配對 {delta}。劍身交疊 {len(s['bladeHits'])}/{s['bladeFrames']}")
            if name in names[4:]:
                steps, yaw = [], []
                held = 0
                for j in range(len(s['pose'][0])):
                    still = 0
                    for i in range(1, 600):
                        if (name=='deer' and i==300) or (name=='pounce' and i in [179,180,359,360]):
                            still = 0
                            continue
                        a, b = s['pose'][i-1][j], s['pose'][i][j]
                        step = dist(a[4:7], b[4:7])*1000
                        steps.append(step)
                        still = still+1 if step<1e-5 else 0
                        held = max(held,still)
                        yaw.append(abs(degrees(remainder(b[7]-a[7],tau)))*60)
                motion.append(f"|{name}|{label}|{summary(steps)}|{held}|{max(yaw):.1f}|")
            row = [name, label]
            row += [summary(s[who][attr]) for attr in ['slip', 'depth'] for who in ['hero', 'mob']]
            row += [f'{max(s[key]):.2f}' for key in ['yaw', 'arm', 'camera']]
            print('|' + '|'.join(row) + '|')
    print("\n除狼群行為與下列野豬場景位置、朝向微差外，對照組和試驗組的戰鬥資料逐格相同。直接注入的受擊在該格已扣去一個時間步。\n")
    print('頭骨位移相對角色腳下，不含測試跳位。停格為連續相鄰位移 <0.00001 mm 的最長格數。\n')
    print('|片段|版本|頭骨移動 mm/格|停格|顯示轉速峰值 °/s|\n|---|---|---|---:|---:|')
    print('\n'.join(motion),end='\n\n')
    print('\n'.join(events), end='\n\n')
    pressure(root)


def trials(root):
    from collections import Counter
    print('|版本|狼數|場次|平均扣血|死亡|雙起手或攻擊格|純雙攻格|追擊低速最久（秒）|')
    print('|---|---:|---:|---:|---:|---:|---:|---:|')
    for mode in ['old','v2']:
        data=json.loads((root/mode/'trials.json').read_text())
        assert Counter((t['n'],t['k'],t['kind']) for t in data)==Counter(
            (n,k,a) for n in (2,3,4) for k in range(3) for a in range(3))
        for n in (2,3,4,0):
            rows=[t for t in data if not n or t['n']==n]
            avg=lambda key:mean(t[key] for t in rows)
            limit=max(t['peak'] for t in rows)
            assert limit<=(2 if mode=='v2' else 1)
            assert mode=='old' or (min(t['attack'] for t in rows)>0 and max(t['stuck'] for t in rows)<=90)
            deaths=sum(t['death'] is not None for t in rows)
            print(f"|{mode}|{n or '全'}|{len(rows)}|{avg('damage'):.2f}|{deaths}|"
                  f"{avg('double'):.2f}|{avg('attack'):.2f}|{max(t['stuck'] for t in rows)/60:.2f}|")
    print()


def skills(root):
    old, new = [json.loads((root / mode / 'skills.json').read_text()) for mode in ['old', 'v2']]
    if len(old) != 8 or old != new:
        raise ValueError(f'{root.name} 技能結果不同或缺招')
    print(f'## {root.name}\n')
    print('|技能|施放格|首次扣血格|兩版逐格一致|')
    print('|---|---:|---:|---:|')
    for name, record in old.items():
        n = len(record['rows'])
        if n != 150:
            raise ValueError(f'{name} 缺格')
        print(f"|{name}|{record['start']}|{record['impact']}|{n}|")
    print()


for directory in sys.argv[1:]:
    root = Path(directory)
    if (root / 'old' / 'trials.json').exists():
        trials(root)
    elif (root / 'old' / 'skills.json').exists():
        skills(root)
    else:
        compare(root)
