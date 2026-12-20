"""T195b 測試矩陣。所有倍率只傳入測試頁的單場副本。"""
import csv
from itertools import product


def cases():
    for n in (2, 3):
        yield 'base', dict(sp='wolf', lv=2, n=n)
        yield 'supply', dict(sp='wolf', lv=2, n=n, pots=2)
    yield 'limit', dict(sp='wolf', lv=2, n=3, limit=True)
    yield 'delay', dict(sp='wolf', lv=2, n=3, delay=10)
    for hp, atk in product((4144, 3300, 2600, 2000), (108, 92, 76, 24)):
        yield 'grid', dict(sp='lynx', lv=3, pots=2, hp=hp/4144, atk=atk/108)

    # 另外只在熟手勝場仍需一分鐘的兩列，試探兩種通關率各自的落點。
    for hp, atk in [(3300, 17), (4144, 15), (4144, 21), (4144, 22), (3300, 16), (3300, 15)]:
        yield 'probe', dict(sp='lynx', lv=3, pots=2, hp=hp/4144, atk=atk/108)


def confirmation():
    for hp, atk in [(4144, 22), (3300, 15)]:
        yield 'probe', dict(sp='lynx', lv=3, pots=2, hp=hp/4144, atk=atk/108)


def run(page, file, worker=0, workers=1, confirm=False):
    writer = None
    # 將相同種子的三個模型放在同一頁；分批可讓瀏覽器釋放暫存。
    start = 29500 if confirm else 19500
    for label, options in (confirmation() if confirm else cases()):
        for first in range(start, start+64, 4):
            if (first-start)//4 % workers != worker:
                continue
            for model in ('novice', 'regular', 'expert'):
                opts = dict(options, regular=model == 'regular', expert=model == 'expert')
                rows = page.evaluate('([o,s])=>Array.from({length:4},(_,i)=>battle({...o,seed:s+i}))', [opts, first])
                for row in rows:
                    data = dict(case=label, model=model, life=round(row['hp']*4144) if row['sp']=='lynx' else 332,
                                attack=round(row['atk']*108) if row['sp']=='lynx' else 31, **row)
                    if not writer:
                        writer = csv.DictWriter(file, lineterminator='\n', fieldnames=data.keys())
                        writer.writeheader()
                    writer.writerow(data)
            file.flush()
