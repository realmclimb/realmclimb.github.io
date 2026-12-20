"""輸入修前、修後兩組 JSONL 路徑，按敵人、種子、模型配對，輸出逐場對照及停滯位置。"""
import argparse
import csv
import json
from pathlib import Path
from statistics import mean


def read(paths):
    rows = {}
    for path in paths:
        with open(path) as f:
            for line in f:
                r = json.loads(line)
                key = r['sp'], r['seed'], 2*r['expert']+r['regular']
                assert key not in rows, key
                rows[key] = r
    return rows


def summary(rows):
    stops = [s['seconds'] for r in rows for s in r['stops']]
    rate = 60 * sum(r['near'] for r in rows) / sum(r['seconds'] for r in rows)
    print(f"{len(rows)} 場，勝 {sum(r['result']=='win' for r in rows)}，"
          f"逾時 {sum(r['result']=='timeout' for r in rows)}，"
          f"停滯 {len(stops)} 段，平均 {mean(stops or [0]):.3f} 秒，"
          f"最久追擊未移出 {max(r['longest'] for r in rows):.3f} 秒，"
          f"每分鐘貼身起手 {rate:.3f} 次，最短間隔 {min(r['nearGap'] for r in rows):.4f} 秒，"
          f"冷卻未完起手 {sum(r['early'] for r in rows)} 次")


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--before', nargs='+', required=True)
parser.add_argument('--after', nargs='+', required=True)
args = parser.parse_args()
before, after = read(args.before), read(args.after)
keys = [(sp,19500+j//3,j%3) for sp,n in [('lynx',5000),('wolf',600),('boar',600)] for j in range(n)]
assert before.keys() == after.keys() == set(keys)
fields = ['result','seconds','longest','winds','near','nearGap','early','hurt']
stalls = []
with open('pairs.csv','w',newline='') as out:
    writer = csv.writer(out,lineterminator='\n')
    writer.writerow(['sp','seed','model']+[phase+'_'+f for phase in ['before','after'] for f in fields])
    for key in keys:
        row = list(key)
        for phase, data in [('before',before),('after',after)]:
            r = data[key]
            assert (r['hp'],r['atk'],r['n']) == (1,1,1)
            assert r['pots'] == (2 if key[0]=='lynx' else 0)
            assert r['lv'] == {'wolf':2,'boar':1,'lynx':3}[key[0]]
            for s in r['stops']:
                stalls.append(dict(phase=phase,key=key,**s))
            for field in fields:
                v = r[field]
                row.append('' if field=='nearGap' and v==999 else round(v,5) if isinstance(v,float) else v)
        writer.writerow(row)
Path('stalls.json').write_text(json.dumps(stalls,ensure_ascii=False,indent=2)+'\n')
for sp in ['lynx','wolf','boar']:
    for model in [None,0,1,2]:
        subset = [k for k in keys if k[0]==sp and model in (None,k[2])]
        print(sp,model)
        for data in [before,after]:
            summary([data[k] for k in subset])
        if sp=='lynx':
            print('配對排除修前停滯')
            for data in [before,after]:
                summary([data[k] for k in subset if not before[k]['stops']])
