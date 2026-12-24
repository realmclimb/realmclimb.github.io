"""取未重新壓縮的客戶端畫面。在同一區塊比對平均色及每個像素的絕對差。"""
from pathlib import Path
from PIL import Image
import numpy as np

def sample(name):
    with Image.open(Path(__file__).with_name(name+'.png')) as image:
        assert image.size==(768,432)
        return np.asarray(image.convert('RGB'),dtype=float)[130:295,12:300]

for name,ref in [('before','ref'),('e2','ref'),('e0','ref5')]:
    a,b=sample(name),sample(ref)
    rgb=a.mean((0,1))
    base=b.mean((0,1))
    mean=np.linalg.norm(rgb-base)/np.linalg.norm(base)
    error=np.abs(a-b).mean()/b.mean()
    print(name,rgb.round(2),base.round(2),f'{mean:.3%}',f'{error:.3%}')
    if name!='before':
        assert max(mean,error)<.03
