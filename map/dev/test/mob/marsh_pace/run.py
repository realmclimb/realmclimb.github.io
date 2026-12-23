"""在專案根目錄執行。保留場次明細供複審。"""
import json
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent


def run(out):
    level = out / 'level'
    subprocess.run(['node', HERE / 'prep.mjs', level], check=True)

    def version(v):
        def collect(script, name, *args):
            with (out / name).open('w') as stream:
                subprocess.run(['node', HERE / script, level, str(v), *args],
                               stdout=stream, check=True)
        collect('audit.mjs', f'a{v}')
        for t in range(3):
            collect('paired.mjs', f'p{v}{t}', str(t))

    with ThreadPoolExecutor(3) as pool:
        list(pool.map(version, range(3)))


def check(out):
    def read(name, count):
        rows = list(map(json.loads, (out / name).read_text().splitlines()))
        assert len(rows) == count, name
        return rows

    starts = None
    baseline = []
    for v, label in enumerate(['修前', '未調', '調後']):
        *matrix, seed6 = read(f'a{v}', 49)
        coords = [(r['sp'], r['k'], r['seed'], r['start']) for r in matrix + [seed6]]
        assert all(r['frames'] == 3600 for r in matrix + [seed6])
        assert starts is None or coords == starts
        starts = coords
        marsh = [r for r in matrix if r['sp'] == 'marsh']
        lynx = [r for r in matrix if r['sp'] == 'lynx']
        stall = max(r['stall'] for r in marsh)
        print(label, '沼背獸完成／起手', sum(r['att'] for r in marsh), sum(r['starts'] for r in marsh),
              '最長停滯秒', round(stall / 60, 3), '夜鉤猱中心遮蔽', sum(r['inside'] for r in lynx),
              '種子6中心／局部／完成', seed6['inside'], seed6['partial'], seed6['att'])
        others = [r for r in matrix if r['sp'] not in ('marsh', 'lynx')]
        if v == 1:
            unchanged = others
            assert seed6['inside'] > 0
        if v == 2:
            assert unchanged == others
            assert stall <= 60 and all(r['att'] for r in marsh)
            assert not any(r['inside'] for r in lynx + [seed6])
            assert seed6['partial'] and seed6['att']
        for t, player in enumerate(['新手', '一般', '熟手']):
            rows = read(f'p{v}{t}', 100)
            assert all(r[0] in (0, 1) for r in rows)
            wins, seconds, loss, _, _ = map(sum, zip(*rows))
            rate = loss * 60 / seconds
            print(player, wins, round(seconds / 100, 1), round(rate, 2))
            if v == 0:
                baseline.append(rate)
            if v == 2:
                assert [20 <= wins <= 35, wins >= 90, wins == 100][t]
                assert abs(rate / baseline[t] - 1) <= .15


if __name__ == '__main__':
    out = Path(tempfile.mkdtemp(prefix='marsh-pace-'))
    print(out, flush=True)
    run(out)
    check(out)
