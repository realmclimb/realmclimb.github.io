"""在此目錄量測原始畫格。色差上限以相對 sRGB 平均向量差判定。"""
from pathlib import Path
import numpy as np
from PIL import Image

root=Path(__file__).resolve().parent
def rgb(name):
    return np.array(Image.open(root/(name+'.png')).convert('RGB'),float)

def check(w,x,y,r,b):
    a=rgb(w)[y:b,x:r]
    ref=rgb(w+'Ref')[y:b,x:r]
    mean=lambda p:p.mean((0,1))
    delta=100*np.linalg.norm(mean(a)-mean(ref))/np.linalg.norm(mean(ref))
    absolute=100*np.abs(a-ref).mean()/ref.mean()
    print(w,(x,y,r,b),a.size//3,round(delta,3),round(absolute,3))
    assert 0<delta<3

check('West',452,216,750,306)
check('East',12,130,300,295)
check('South',496,176,754,251)

# 接縫中心與左右磚面取相同的 5 列石腹。排除上下灰縫。
def stripe(name):
    a=rgb(name).mean(2)
    body=np.concatenate([a[y-12:y+12] for y in (58,121,184,247,310)])
    return body[:,381:387].mean()-.5*(body[:,349:355].mean()+body[:,413:419].mean())

print('接縫亮度增量',round(stripe('joint'),2),round(stripe('bond'),2))
assert abs(stripe('bond'))<abs(stripe('joint'))*.3
check('NorthCut',380,190,429,249)
