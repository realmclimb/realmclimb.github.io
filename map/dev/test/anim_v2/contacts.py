"""比對 27 場的原始距離。負值算入侵，分母按實際遊玩格數，含倒地當格。"""
from itertools import product
import json
import math
from pathlib import Path
import sys


def load(folder):
    rows = json.loads((folder/'v2'/'trials.json').read_text())
    assert sorted((t['n'],t['k'],t['kind']) for t in rows) == list(product([2,3,4],range(3),range(3)))
    for t in rows:
        assert len(t['gaps']) == (600 if t['death'] is None else t['death']+1)
        assert all(len(row) == 5 and all((v is None and i == 2) or math.isfinite(v)
                                         for i,v in enumerate(row)) for row in t['gaps'])
    return sorted(rows, key=lambda t: (t['n'],t['k'],t['kind']))


def counts(rows):
    samples = [row for t in rows for row in t['gaps']]
    columns = [[x for x in col if x is not None] for col in zip(*samples)]
    counts = [sum(v < 0 for v in col) for col in columns]
    return [len(samples), *counts, sum(any(v is not None and v < 0 for v in r) for r in samples)]


def report(before, after, reference=None):
    a,b = load(before),load(after)
    print('|狼數|起點|操作|格數|頭與下顎|胸|蒙皮|主角外框|狼間外框|任一警示|承傷|')
    print('|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|')
    def pair(x,y):
        return '|'.join(f'{i} → {j}' for i,j in zip(counts(x), counts(y)))
    for x,y in zip(a,b):
        kind = ['不擋','腳本','持續格擋'][x['kind']]
        print(f"|{x['n']}|{x['k']}|{kind}|{pair([x],[y])}|{x['damage']} → {y['damage']}|")
    print(f'|全部|三組|三種|{pair(a,b)}|—|')
    for name, rows in [('修前',a),('修後',b)]:
        minima = [min(v for v in col if v is not None) for col in zip(*(r for t in rows for r in t['gaps']))]
        print(f'\n{name}最小距離（毫米）依欄位順序為 ' + '、'.join(f'{v:.2f}' for v in minima) + '。')
    assert counts(b)[-1] == 0, '修後仍有負距離'
    assert max(t['damage'] for t in b if t['n']==3 and t['kind']==2) <= 55
    for x, y in zip(a,b):
        assert y['peak']==2 and y['attack']>0 and y['stuck']<=90
        if x['opens'] != y['opens'] or x['attack'] != y['attack']:
            print(f"\n本輪起手或雙攻有異，請複查 {x['n']} 狼、起點 {x['k']}、操作 {x['kind']}。")
    # 對上輪保存的 #314 場次再核對每次起手、實際扣血時刻和格擋範圍外的傷害。
    if reference:
        archived = json.loads(reference.read_text())
        assert len(archived) == len(b)
        for x,y in zip(archived,b):
            for field in ('n','k','kind','opens','attack','peak','double','stuck','death','actual'):
                assert x[field]==y[field], (y['n'],y['k'],y['kind'],field)
            assert [h[0] for h in x['hits']] == [h[0] for h in y['hits']]
            if y['n']!=3 or not y['kind']:
                for a_hit,b_hit in zip(x['hits'],y['hits']):
                    assert a_hit == b_hit, (
                        f"{y['n']} 狼，起點 {y['k']}，操作 {y['kind']}，第 {a_hit[0]} 格"
                        f"非三狼防禦場次的扣血改變 {a_hit[1]} → {b_hit[1]}"
                    )
        print('\n與上輪保存的 #314 資料比對，27 場起手、雙攻格數和扣血時刻一致。只有三狼防禦場次的扣血量不同。')


if __name__ == '__main__':
    report(*map(Path,sys.argv[1:]))
