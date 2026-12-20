"""讀取 TRACE=3 的 Chromium 主執行緒時間軸。以 CDP 的時間戳連接 V8 取樣、GC 與顯示層。"""
from bisect import bisect_left
from collections import Counter
from statistics import median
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


def breakdown(marks, samples, times):
    # 以每個分段自己的時間窗統計。顯示與接觸之間有其他遊戲工作，不能合成一段。
    timeline = sorted(samples)
    for stage, begin, end in [('顯示', 'rcS.', 'rcE.'), ('接觸', 'rcC.', 'rcD.')]:
        spans = []
        calls = Counter()
        for key in times:
            if int(key.split('.')[1]) < 30 or begin+key not in marks:
                continue
            lo, hi = marks[begin+key]['ts'], marks[end+key]['ts']
            spans.append((hi-lo)/1000)
            first, last = bisect_left(timeline, (lo,)), bisect_left(timeline, (hi,))
            calls.update(name for _, name in timeline[first:last])
        if spans:
            assert len(spans) == len(times)//600*570, '追蹤缺格'
            p95 = sorted(spans)[ceil(.95*len(spans))-1]
            print(f'{stage}標記 {len(spans)} 格 中位 {median(spans):.3f} P95 {p95:.3f} ms，'
                  f"gap 取樣 {calls['gap@mob_surface.mjs']}/{sum(calls.values())}")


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
    breakdown(marks, samples, times)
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
