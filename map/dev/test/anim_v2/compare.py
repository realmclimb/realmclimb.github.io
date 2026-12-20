"""核對邏輯軌跡，輸出可直接貼入測試報告的 Markdown。"""
from pathlib import Path
from statistics import mean, median
from math import ceil, isfinite
import json
import sys

names = ['combo', 'roll', 'hurt', 'turn', 'pack', 'charge', 'pounce', 'deer']


def summary(values):
    if not values:
        return '—'
    if not all(isfinite(v) for v in values):
        raise ValueError("量測陣列含非有限數值")
    p95 = sorted(values)[ceil(.95 * len(values)) - 1]
    return f'{len(values)} / {mean(values):.2f} / {median(values):.2f} / {p95:.2f} / {max(values):.2f}'


def compare(root):
    print(f'## {root.name}\n')
    print('腳滑與穿地欄依序為樣本格數、平均、中位、P95、最大值，單位 mm。角速率與鏡頭欄取峰值。\n')
    print('|片段|版本|主角腳滑|四足腳滑|主角穿地|四足穿地|轉向 °/s|右上臂 °/s|鏡頭偏移 mm|')
    print('|---|---|---|---|---|---|---:|---:|---:|')
    events = []
    for name in names:
        old, new = [json.loads((root / mode / (name + '.json')).read_text()) for mode in ['old', 'v2']]
        for item in (old, new):
            if len(item['track']) != 600:
                raise ValueError(f'{name} 的樣本數不是 600 格')
            for row in item['track']:
                if not all((j == 7 and v is None) or isinstance(v, str)
                           or (v is not None and isfinite(v)) for j, v in enumerate(row)):
                    raise ValueError(f'{name} 的戰鬥數值異常')
        if old['track'] != new['track']:
            first = next(i for i, (a, b) in enumerate(zip(old['track'], new['track'])) if a != b)
            raise ValueError(f'{name} 第 {first} 格起戰鬥資料不同')
        for key in ['actions', 'moves', 'holds']:
            if old['stats'][key] != new['stats'][key]:
                raise ValueError(f'{name} 的 {key} 不同')
        def hits(t):
            return [ev[:2] for ev in t['sounds'] if ev[1] in ['heroHit', 'beastHit', 'heroBlock', 'heroPerfect']]
        if hits(old) != hits(new):
            raise ValueError(f'{name} 的打擊音效事件不同')
        if {ev[0] for ev in hits(old)} != {ev[0] for ev in old['stats']['holds']}:
            raise ValueError(f'{name} 的聲音請求與停頓格不一致')
        events.append(f"- {name}　{len(hits(old))} 個打擊、受擊或防禦聲音事件。停頓首格餘量（ms） " +
                      ('、'.join(f'{t:g}' for _, t in old['stats']['holds']) or '無'))
        for item, label in [(old, '舊'), (new, 'v2')]:
            s = item['stats']
            row = [name, label]
            row += [summary(s[who][attr]) for attr in ['slip', 'depth'] for who in ['hero', 'mob']]
            row += [f'{max(s[key]):.2f}' for key in ['yaw', 'arm', 'camera']]
            print('|' + '|'.join(row) + '|')
    print('\n兩版逐格軌跡、動作序列、停頓與命中音效請求格一致。命中音效請求與停頓開始相差 0 格。直接注入的受擊在該格已扣去一個時間步。\n')
    print('\n'.join(events), end='\n\n')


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
    if (root / 'old' / 'skills.json').exists():
        skills(root)
    else:
        compare(root)
