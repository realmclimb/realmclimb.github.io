"""讀取 TRACE=3 的 Chromium 主執行緒時間軸。以 CDP 的時間戳連接 V8 取樣、GC 與顯示層。"""
from collections import Counter
import gzip
import json
from math import ceil
from pathlib import Path
import sys


def profile(events, ref):
    start = next(t for t in events if t['name'] == 'Profile' and
                 t['tid'] == ref['tid'] and t['pid'] == ref['pid'])
    time = start['args']['data']['startTime']
    functions = {}
    samples = []
    for e in events:
        if e['name'] != 'ProfileChunk' or e['pid'] != start['pid'] or e['id'] != start['id']:
            continue
        data = e['args']['data']
        cpu = data.get('cpuProfile', {})
        for n in cpu.get('nodes', []):
            frame = n['callFrame']
            file = frame.get('url', '').split('/')[-1].split('?')[0]
            functions[n['id']] = frame.get('functionName', '') + '@' + file
        for delta, n in zip(data.get('timeDeltas', []), cpu.get('samples', [])):
            time += delta
            samples.append((time, functions[n]))
    return samples


def report(folder):
    events = json.load(gzip.open(folder/'trace.json.gz'))
    marks = {e['name']: e for e in events if e['name'].startswith('rc')}
    ref = marks['rcS.0.0']
    samples = profile(events, ref)
    gc = [e for e in events if e['name'] in ('MinorGC', 'MajorGC')
          and e['tid'] == ref['tid'] and e['pid'] == ref['pid'] and e.get('dur')]
    times = {}
    print(folder)
    for f in sorted(folder.glob('pack[0-9]*.json')):
        d = json.loads(f.read_text())['stats']['displayMs']
        assert len(d) == 600
        run = int(f.stem[4:])
        for i, t in enumerate(d):
            times[f'{run}.{i}'] = t
        hot = sorted(d[30:])
        print(f'第 {run+1} 輪 首格 {d[0]:.2f} 暖機後中位 {hot[len(hot)//2]:.2f} '
              f'P95 {hot[ceil(.95*len(hot))-1]:.2f} 最大 {hot[-1]:.2f} '
              f'超過一格 {sum(t>1000/60 for t in hot)} 全程最高 {max(d):.2f}')
    # 計時值含還原。取樣分析只計 show、contact 兩段，排除兩者間其他系統的工作。
    for key in dict.fromkeys([*sorted(times, key=times.get, reverse=True)[:5], '0.152', '0.189']):
        wall = cpu = collect = 0
        calls = Counter()
        for begin, end in [('rcS.', 'rcE.'), ('rcC.', 'rcD.')]:
            if begin+key not in marks:
                continue
            a, b = marks[begin+key], marks[end+key]
            lo, hi = a['ts'], b['ts']
            wall += hi-lo
            cpu += b['tts']-a['tts']
            collect += sum(max(0, min(hi, g['ts']+g['dur'])-max(lo, g['ts'])) for g in gc)
            calls.update(name for ts, name in samples if lo <= ts <= hi)
        print(f'{key} 計時 {times[key]:.2f} 標記 {wall/1000:.2f} 執行緒 {cpu/1000:.2f} '
              f'回收 {collect/1000:.2f} 取樣 {sum(calls.values())}', calls.most_common(4))


if __name__ == '__main__':
    for folder in sys.argv[1:]:
        report(Path(folder))
