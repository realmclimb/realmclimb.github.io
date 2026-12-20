"""檢查實景對照每一格的影像差異，輸出逐格記錄與抽查位置。"""
from pathlib import Path
import csv
import subprocess as sp
import sys

import numpy as np


def review(src, out):
    count = 600 if src.name.endswith('-slow.mp4') else 300
    cmd = ['ffmpeg','-v','error','-xerror','-threads','2','-i',str(src),'-an',
           '-vf','crop=1280:512:0:124,scale=640:256,format=gray','-f','rawvideo','-']
    previous = None
    rows = []
    with sp.Popen(cmd, stdout=sp.PIPE) as ff:
        for i in range(count):
            data = ff.stdout.read(256*640)
            if len(data) != 256*640:
                raise ValueError(f'{src} 影格數異常 {i}')
            frame = np.frombuffer(data,dtype=np.uint8).reshape(256,640).astype(np.int16)
            # 去掉中央分隔線、外側邊界、標題和時間軸。壓縮和植被也會產生差異。
            pair = np.stack((frame[:,4:316],frame[:,324:636]))
            delta = np.abs(pair[0]-pair[1])
            if pair.std(axis=(1,2)).min()<3:
                raise ValueError(f'{src} 第 {i} 格疑似空白')
            move = [None,None] if previous is None else np.abs(pair-previous).mean(axis=(1,2))
            rows.append((i,round(float(delta.mean()),3),int((delta>24).sum()),*move))
            previous=pair
        if ff.stdout.read(1) or ff.wait():
            raise ValueError(f'{src} 解碼失敗或影格過多')
    with (out/(src.stem+'.csv')).open('w',newline='') as report:
        writer=csv.writer(report)
        writer.writerow(['格','左右灰階平均絕對差','差異大於24像素數','舊版與上格差','新版與上格差'])
        writer.writerows(rows)
    diff=np.array([v[2] for v in rows])
    print(f"|{src.stem}|{count}|{diff.min()}|{np.median(diff):.0f}|{diff.argmax()}|"
          f"{sum(row[-1]==0 for row in rows)}|")


if __name__=='__main__':
    out=Path(sys.argv[1])
    out.mkdir(parents=True,exist_ok=True)
    print('|片段|格數|最少差異像素|中位差異像素|差異最大格|新版完全重複格|')
    print('|---|---:|---:|---:|---:|---:|')
    for file in sys.argv[2:]:
        review(Path(file),out)
