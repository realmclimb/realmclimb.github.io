"""python3 dev/test/perf/t188d_check.py 計時輸出目錄 圖片輸出目錄。需要 Pillow、NumPy。"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

REGIONS = dict(cloud=(690,175), tree=(0,181), grass=(381,540), shadow=(1060,914), water=(0,970))


def compare(src, dst, q):
    images = [Image.open(src/f'{q}-{i}.png').convert('RGB') for i in ('start','half','back')]
    assert all(a.size == (1920,1080) for a in images)
    crops = Image.new('RGB',(840,520))
    for i,(name,(x,y)) in enumerate(REGIONS.items()):
        pixels = []
        for j,im in enumerate(images):
            t = im.crop((x,y,x+280,y+104))
            crops.paste(t,(j*280,i*104))
            pixels.append(np.array(t) @ [.2126,.7152,.0722])
        for pos,im in zip(('half','back'), pixels[1:]):
            diff = abs(pixels[0]-im)
            print(q,name,pos,round(diff.mean(),3),round(np.percentile(diff,99),2),round(diff.max(),2))
            if pos == 'back':
                assert diff.mean() < 1, (q,name)
    crops.save(dst/f'{q}-pan.png')


if __name__ == '__main__':
    dst = Path(sys.argv[2])
    dst.mkdir(exist_ok=True,parents=True)
    for tier in ('ultra','extreme'):
        compare(Path(sys.argv[1]),dst,tier)
