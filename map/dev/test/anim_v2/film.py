"""製作左右並排影片。用 Node 載入遊戲音效表，依事件格混入專案既有單檔錄音。"""
import json
import subprocess as sp
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np

MAP = Path(__file__).resolve().parents[3]
CUES = json.loads(sp.check_output(['node', '--input-type=module', '-e',
    "import {cues} from './dev/game/cues.mjs';console.log(JSON.stringify(cues))"], cwd=MAP))
TITLES = dict(combo='三連擊與蓄力', roll='翻滾與翻身斬', hurt='受擊與格擋', turn='走跑與急轉',
              pack='灰狼群', charge='野豬衝撞', pounce='夜鉤猞飛撲', deer='野鹿後蹬與角頂', gait='灰狼待機與變速')
NOTES = dict(combo='揮劍先扭腰，收勢接下一刀', roll='起滾收身，落地再撐起上身',
             hurt='中招時肩膀後仰，格擋時身體前傾', turn='急轉先看向新方向，身體跟著轉',
             pack='看雙狼撲咬，留意鼻尖和主角的肩背', charge='野豬壓低頭刨地，衝完再抬頭',
             pounce='飛撲前身體下沉，離地伸爪，落地屈身',
             deer='蹬腿時重心前移，轉向時身體側傾', gait='站著會張望，走到跑逐步加大步幅')
RATE = 48000


@lru_cache(maxsize=64)
def decode(file):
    raw = sp.check_output(['ffmpeg', '-loglevel', 'error', '-i', str(MAP / file[2:]),
                           '-f', 'f32le', '-ac', '1', '-ar', str(RATE), '-'])
    return np.frombuffer(raw, dtype='<f4')


def mix(events):
    out = np.zeros(RATE * 10)
    seen, last = {}, {}
    for i, key, vol, rate in events:
        cue = CUES.get(key)
        if not cue or (i - last.get(key, -1000)) / 60 < cue.get('gap', 0):
            continue
        if 'pick' in cue:
            variants = cue['pick']
            cue = {**cue, **variants[seen.get(key, 0) % len(variants)]}
        file = cue.get('file', '')
        if not file.startswith('~/sfx/'):
            continue
        seen[key] = seen.get(key, 0) + 1
        last[key] = i
        a = decode(file)
        start = round((i / 60 + cue.get('delay', 0)) * RATE)
        indices = np.arange(0, len(a), rate * cue.get('rate', 1))[:len(out)-start]
        out[start:start+len(indices)] += np.interp(indices, np.arange(len(a)), a) * vol * cue.get('vol', 1)
    out[-2400:] *= np.linspace(1, 0, 2400)
    return np.tanh(out * 1.2).astype('<f4').tobytes()


def text(label, x, y, size, color='f1f3f3'):
    font = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
    return f"drawtext=fontfile={font}:text='{label}':fontsize={size}:fontcolor=0x{color}:x={x}:y={y}"


def encode(src, dest, scene, mode):
    n = list(TITLES).index(scene) + 1
    old, new = src / 'old', src / 'v2'
    read = lambda side: json.loads((side / (scene + '.json')).read_text())
    a, b = read(old), read(new)
    if len(a['track']) != 600 or len(b['track']) != 600:
        raise ValueError('兩側都要有十秒取樣 ' + scene)
    slow = mode == 'slow'
    duration = 20 if slow else 10
    kind = {'grid':'方格場   /   原速', 'field':'梅朵原   /   原速', 'slow':'梅朵原   /   0.5× 慢動作特寫'}[mode]
    # 左右聲道分別對應兩版。選樣輪替，不套即時模式的音高亂數、環境音與配樂。
    audio = np.stack([np.frombuffer(mix(t['sounds']), dtype='<f4') for t in [a, b]], axis=1)
    filters = [
        '[0:v][1:v]hstack=inputs=2,pad=1280:688:0:124:color=0x101922',
        'drawbox=x=638:y=124:w=4:h=512:color=0x101922:t=fill',
        'drawbox=x=0:y=120:w=638:h=4:color=0xcabc9a:t=fill',
        'drawbox=x=642:y=120:w=638:h=4:color=0x64d8c7:t=fill',
        text(f'{n:02}   {TITLES[scene]}', 26, 16, 25, 'bccbd8'),
        text(NOTES[scene], '(1280-tw)/2', 13, 29),
        text(kind, '1253-tw', 17, 21, 'bccbd8'),
        text('舊版', '(640-tw)/2', 66, 32, 'e7d8b6'),
        text('新版  ?anim=v2', '640+(640-tw)/2', 66, 32, '79e9d8'),
        text('登界   REALMCLIMB    /    07', 26, 650, 18),
        text('60 Hz 取樣    /    左右分聲道', '1253-tw', 650, 17, 'bccbd8'),
        "drawbox=x=326:y=661:w=612:h=3:color=0x395462:t=fill",
        # 以逐格時間碼控制進度條，兩邊共用同一時基。
        f"drawtext=fontfile=/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc:text='●':fontsize=12:fontcolor=0x79e9d8:x=321+612*t/{duration}:y=656"
    ]
    cmd = ['ffmpeg', '-loglevel', 'error', '-filter_complex_threads','2','-y']
    for side in [old, new]:
        frames = side / (scene + ('-slow' if slow else ''))
        if len(list(frames.glob('????.jpg'))) != duration * 30:
            raise ValueError('影格不足 ' + str(frames))
        cmd.extend(['-threads','2','-framerate', '30', '-i', str(frames / '%04d.jpg')])
    cmd.extend(['-f', 'f32le', '-ac', '2', '-ar', str(RATE // 2 if slow else RATE), '-i', '-',
                '-filter_complex', ','.join(filters), '-map', '2:a', '-c:v', 'libx264', '-crf', '23', '-maxrate', '3500k', '-bufsize', '4600k',
                '-threads', '3', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', str(RATE),
                '-b:a', '160k', '-movflags', '+faststart', str(dest / f'{n:02}-{scene}-{mode}.mp4')])
    sp.run(cmd, input=audio.tobytes(), check=True)


if __name__ == '__main__':
    src, dest, mode, *names = sys.argv[1:]
    Path(dest).mkdir(exist_ok=True, parents=True)
    for name in names or TITLES:
        encode(Path(src), Path(dest), name, mode)
