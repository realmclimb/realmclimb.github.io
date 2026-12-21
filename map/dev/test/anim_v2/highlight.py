"""重剪既有梅朵原特寫，只有狼群採用第三輪新拍攝的影格。
python3 highlight.py 上輪實景目錄 本輪實景目錄 輸出影片.mp4
"""
import json
import subprocess as sp
import sys
import tempfile
from pathlib import Path

import numpy as np

from film import RATE, mix, text

# 每段九秒。第一格、慢放、裁切後寬度。雙側都使用同一時基與裁切框。
SHOTS = [
    ('pack', '雙狼夾擊', '看兩邊的狼一起撲，鼻尖停在身前', 12, True, 544),
    ('gait', '灰狼起跑', '看牠先抬頭張望，再一步步跑起來', 27, False, 612),
    ('charge', '野豬衝撞', '看前腳刨地，衝出去時頭壓得更低', 0, True, 612),
    ('pounce', '夜鉤猞飛撲', '看牠先蹲低，再伸爪撲出，落地時屈腿', 182, True, 610),
    ('deer', '野鹿反擊', '看後腿蹬出時，身體怎麼往前壓', 0, True, 620),
    ('turn', '急轉回身', '看頭先轉，身體跟著傾，再換腳跑', 12, True, 608),
    ('roll', '翻滾接斬', '看肩膀帶著身體滾，起身後接一刀', 251, True, 608),
    ('hurt', '受擊與格擋', '看挨打時肩膀後縮，格擋時身體前傾', 12, True, 608),
    ('combo', '三連斬', '看出刀前先轉腰，收刀時接上下一劍', 21, True, 620),
]


def cut(folder, out, index):
    scene, name, note, start, slow, width = SHOTS[index]
    rate = 30 if slow else 60
    sides = ['old', 'v2']
    audio = []
    cmd = ['ffmpeg', '-v', 'error', '-y', '-filter_complex_threads', '2']
    for side in sides:
        frames = folder / side / (scene + '-slow')
        cmd.extend(['-threads', '2', '-framerate', str(rate), '-start_number', str(start),
                    '-i', str(frames / '%04d.jpg')])
        events = json.loads((folder / side / (scene + '.json')).read_text())['sounds']
        # 慢放時只調整觸發時刻，保持原始音高。
        cues = [((i-start)*60/rate, *tail) for i, *tail in events if start <= i < start+9*rate]
        audio.append(np.frombuffer(mix(cues), dtype='<f4')[:9*RATE])
    stereo = np.stack(audio, axis=1)
    stereo[-2400:] *= np.linspace(1, 0, 2400)[:, None]
    left = 0 if scene == 'pounce' else (640-width)//2
    crop = f'crop={width}:{width*4//5//2*2}:{left}:(ih-oh)/2,scale=640:512:flags=lanczos,setsar=1,fps=30'
    teal, sand, white, dim = '82e3cd', 'f1d59d', 'f5f4ed', 'aebfbd'
    speed = '半速回放' if slow else '原速回放'
    vf = [
        f'[0:v]{crop}[a];[1:v]{crop}[b];[a][b]hstack=inputs=2,pad=1280:720:0:96:color=0x101c21',
        'drawbox=x=638:y=96:w=4:h=512:color=0x101c21:t=fill',
        'drawbox=x=0:y=92:w=638:h=4:color=0xceb184:t=fill',
        'drawbox=x=642:y=92:w=638:h=4:color=0x59c8b0:t=fill',
        text('舊版', '320-tw/2', 29, 34, sand),
        text('新版', '960-tw/2', 29, 34, teal),
        text('登界', 32, 21, 24, white),
        text('梅朵原', 32, 53, 18, dim),
        text(speed, '1248-tw', 36, 21, dim),
        text(f'{index+1:02}', 34, 642, 33, teal),
        text(name, 103, 642, 31, white),
        'drawbox=x=330:y=641:w=2:h=35:color=0x47615e:t=fill',
        text(note, 372, 640, 32, white),
    ]
    for j in range(len(SHOTS)):
        color = teal if j <= index else '395356'
        vf.append(f'drawbox=x={32+j*136}:y=703:w=128:h=4:color=0x{color}:t=fill')
    cmd.extend(['-f', 'f32le', '-ac', '2', '-ar', str(RATE), '-i', '-',
                '-filter_complex', ','.join(vf), '-map', '2:a', '-t', '9', '-c:v', 'libx264',
                '-crf', '21', '-maxrate', '4000k', '-bufsize', '5500k', '-threads', '2',
                '-preset', 'fast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', str(RATE),
                '-b:a', '160k', '-movflags', '+faststart', str(out)])
    sp.run(cmd, input=stereo.tobytes(), check=True)


def join(folder, dest):
    files = [folder / f'{i}.mp4' for i in range(len(SHOTS))]
    # 各段的音軌有獨立 AAC 延遲，拼接前解碼並按樣本對齊。
    # 先去掉各段 AAC 的負起始時間，避免 concat 把畫面推遲約 21 ms。
    video = []
    for f in files:
        dest_video = f.with_suffix('.video.mp4')
        sp.run(['ffmpeg','-v','error','-y','-i',str(f),'-map','0:v','-c:v','copy',str(dest_video)],check=True)
        video.append(dest_video)
    listing = folder / 'list.txt'
    listing.write_text(''.join(f'file {f.name}\nduration 9\n' for f in video))
    raw = b''.join(sp.check_output(['ffmpeg', '-v', 'error', '-i', str(f), '-map', '0:a',
                                    '-f', 'f32le', '-'])[:9*RATE*8] for f in files)
    sp.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-i', str(listing),
            '-f', 'f32le', '-ar', str(RATE), '-ac', '2', '-i', '-', '-map', '0:v', '-map', '1:a',
            '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', str(dest)],
           input=raw, check=True)


if __name__ == '__main__':
    old, new, dest = map(Path, sys.argv[1:])
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        for i, shot in enumerate(SHOTS):
            cut(new if shot[0] == 'pack' else old, folder / f'{i}.mp4', i)
        join(folder, dest)
