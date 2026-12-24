"""比較同機位的中央木作區。包含木作與周圍少量背景。"""
from pathlib import Path
import numpy as np
from PIL import Image

root=Path(__file__).parent
for hour in [12,22]:
    for dist,rect in [(1,(274,312,710,410)),(3,(441,300,574,331)),(8,(491,296,540,308))]:
        x,y,r,b=rect
        def load(name):
            return np.asarray(Image.open(root/f'{name}{hour}_{dist}.png').convert('RGB'),float)[y:b,x:r]
        path=root/f'after{hour}_{dist}.png'
        if path.exists():
            error=np.abs(load('after')-load('before'))
            print(hour,dist,rect,round(error.mean(),3),int(np.percentile(error,95)))
