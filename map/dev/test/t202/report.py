"""彙整兩端的事件與快照，若任何一場缺資料就停止，不自動剔除慢場。"""
import csv
import gzip
import json
import math
import statistics
import sys
from pathlib import Path


def metrics(values):
    ordered = sorted(values)
    return statistics.median(ordered), ordered[math.ceil(.9 * len(ordered)) - 1], max(ordered)


def extract(name, pair):
    host, peer = pair
    assert host['mine'] and not peer['mine'], name
    assert host['gen'] == peer['gen'] and host['start'] == peer['start'], name
    for end in pair:
        assert end['gen'] == end['actualGen'] and end['hero'] > 0, name
        assert len(end['kills']) == 1 and end['snap'], name
        hp = [v for _, v in end['hp']]
        assert hp[0] == 332 and hp[-1] == 0 and hp == sorted(hp, reverse=True), name
    assert host['kills'][0][1:] == peer['kills'][0][1:], name
    assert len(host['book']) == 2 and host['book'] == peer['book'], name
    t0, t1 = host['kills'][0][0], peer['kills'][0][0]
    sent, received = host['snap'], peer['snap']
    return dict(
        match=name, gap=abs(t1-t0), send=sent-t0, transit=received-sent, apply=t1-received,
        maxFrame=max(b-a for r in pair for a, b in zip(r['frames'], r['frames'][1:])),
        offHostFrames=sum(r['flips'] for r in pair), pulses=sum(r['pulses'] for r in pair),
        lost=sum(r['loss'] for r in pair), packets=sum(r['packets'] for r in pair),
    )


def summarize(records):
    rows = [extract(name, pair) for name, pair in sorted(records.items())]
    for net in ('normal', 'weak'):
        for version in ('before', 'after'):
            group = [r for r in rows if r['match'].startswith(f'{version}-{net}-')]
            if not group:
                continue
            print(net, version, len(group))
            for key in ('gap', 'send', 'transit', 'apply', 'maxFrame'):
                print(key, metrics([r[key] for r in group]))
            print('合計', {k: sum(r[k] for r in group) for k in ('offHostFrames', 'pulses', 'lost', 'packets')})
            print('最長', max(group, key=lambda r: r['gap']))
    return rows


if __name__ == '__main__':
    path = Path(sys.argv[1])
    if path.is_dir():
        data = {p.stem: json.loads(p.read_text()) for p in path.glob('*-*-*.json')}
    else:
        data = json.loads(gzip.decompress(path.read_bytes()))
    result = summarize(data)
    if len(sys.argv) > 2:
        out = Path(sys.argv[2])
        assert set(data) == {f'{v}-{n}-{i:02}' for v in ('before', 'after')
                             for n in ('normal', 'weak') for i in range(1, 21)}
        raw = json.dumps(data, sort_keys=True, separators=(',', ':')).encode()
        (out / 't202b.json.gz').write_bytes(gzip.compress(raw, mtime=0))
        with (out / 't202b.csv').open('w', newline='') as f:
            writer = csv.DictWriter(f, fieldnames=result[0], lineterminator='\n')
            writer.writeheader()
            writer.writerows(result)
