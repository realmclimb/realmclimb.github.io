"""核對逐場紀錄。從 map/dev/docs/t195 執行 python3 grid_summary.py [grid.csv]。"""
import csv
import sys
from collections import defaultdict
from pathlib import Path
from statistics import mean
from grid import cases, confirmation

models = ('novice', 'regular', 'expert')
groups = defaultdict(dict)
path = Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).with_name('grid.csv')
with path.open(encoding='utf8') as file:
    for r in csv.DictReader(file):
        key = (r['case'], int(r['n']), int(r['life']), int(r['attack']), r['model'])
        seed = int(r['seed'])
        assert seed not in groups[key]
        groups[key][seed] = r
        assert (r['model']=='regular') == bool(int(r['regular']))
        assert (r['model']=='expert') == bool(int(r['expert']))
        assert 0 <= int(r['used']) <= int(r['pots'])
        # 脫戰會自然回復，倒地時累計承傷可能超過滿血加藥水。
        if r['result']=='dead':
            assert int(r['hurt']) >= int(r['max']) * (1 + int(r['used']) / 4)
        assert (int(r['left']) == 0) == (r['result']=='win')
        if r['case']=='delay':
            assert float(r['firstThird']) == -1 or float(r['firstThird']) >= 10
        if r['model']=='novice':
            assert int(r['parry']) == int(r['casts']) == int(r['blocked']) == 0

def show(key, rows):
    wins = [float(r['seconds']) for r in rows if r['result']=='win']
    pct = 100 * len(wins)/len(rows)
    t = mean(wins) if wins else 0
    sec = mean(float(r['seconds']) for r in rows)
    used = mean(int(r['used']) for r in rows)
    loss = mean(int(r['hurt'])/int(r['max']) for r in rows)
    def total(k):
        return sum(int(r[k]) for r in rows)
    print(*key,len(wins),f'{pct:.1f}',f'{sec:.1f}',f'{t:.1f}' if wins else "—",f'{loss:.1%}',f'{used:.2f}',
          total('parry'),total('blocked'),total('strikes'),total('casts'))
    return pct,t

print('條件 隻數 生命 攻擊 玩家 勝場 勝率 平均秒 勝場秒 累計失血 用藥 精準格擋 普通格擋 敵方出招 施技')
confirm = all(min(batch) == 29500 for batch in groups.values())
start = 29500 if confirm else 19500
for label, options in (confirmation() if confirm else cases()):
    life = round(4144*options['hp']) if label in ('grid', 'probe') else 332
    attack = round(108*options['atk']) if label in ('grid', 'probe') else 31
    scores = []
    for model in models:
        key = (label,options.get('n',1),life,attack,model)
        batch = groups.pop(key)
        assert set(batch)==set(range(start,start+64))
        assert all(int(r['pots'])==options.get('pots',0) for r in batch.values())
        scores.append(show(key,batch.values()))
    if label in ('grid', 'probe') and 50<=scores[0][0]<=60 and 75<=scores[1][0]<=85 and scores[2][1]>=60:
        print('符合三項',life,attack)
assert not groups
