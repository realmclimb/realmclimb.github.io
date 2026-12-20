"""python3 summary.py [逐場.csv]，驗算後輸出製作人用的統計。"""
import csv
import sys
from collections import defaultdict
from pathlib import Path
from statistics import mean

groups = defaultdict(dict)
path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).with_name('trials.csv')
with path.open(encoding='utf8') as file:
    for row in csv.DictReader(file):
        key = tuple(row[k] for k in ('case', 'sp', 'n', 'lv', 'expert'))
        seed = int(row['seed'])
        assert seed not in groups[key]
        groups[key][seed] = row
        used = int(row['used'])
        assert 0 <= used <= int(row['pots'])
        hp = int(row['max']) * (1 + used / 4) - int(row['hurt'])
        assert hp >= 0 and (hp == 0) == (row['result'] == 'dead')
        assert (int(row['left']) == 0) == (row['result'] == 'win')
        if row['expert'] == '0':
            assert int(row['parry']) == int(row['casts']) == 0

assert len(groups) == 20
print('組別 物種 隻數 等級 熟手｜勝場 勝率 平均秒 勝場秒 累計失血 淨失血 藥水 超時90秒場數')
for key, trials in groups.items():
    assert set(trials) == set(range(19500, 19564))
    rows = trials.values()
    wins = [float(r['seconds']) for r in rows if r['result'] == 'win']
    seconds = [float(r['seconds']) for r in rows]
    loss = mean(float(r['hurt']) / int(r['max']) for r in rows)
    pots = mean(int(r['used']) for r in rows)
    print(*key, '|', len(wins), f'{len(wins)/len(rows):.1%}', f'{mean(seconds):.1f}',
          f'{mean(wins):.1f}' if wins else '—', f'{loss:.1%}', f'{loss-pots/4:.1%}',
          f'{pots:.2f}', sum(s > 90 for s in seconds))
