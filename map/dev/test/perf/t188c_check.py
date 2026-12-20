"""在 t188c.py 的輸出目錄或文件圖組檢查固定鏡位。需要 Pillow、NumPy。"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image


def measure(root, prefix='', suffix='png'):
    def read(site):
        path = root / f'{prefix}{tier}-{site}.{suffix}'
        with Image.open(path) as image:
            assert image.size == (1024, 576), path
            return np.asarray(image.convert('RGB')) @ [.2126, .7152, .0722]

    # 左坡與林內固定取樣。以舊版 gl_FragCoord 的遮罩分組，量近葉是否仍規律缺色。
    y, x = np.mgrid[435:509, 447:530].astype(np.float32)
    mask = (52.9829189 * (((x + .5) * .06711056 + (575.5 - y) * .00583715) % 1)) % 1
    for tier in ('low', 'mid', 'high', 'ultra', 'extreme'):
        hill = read('entry')[84:105, 35:166].mean()
        grove = read('grove')
        shadow = np.percentile(grove[110:359, 10:456], 10)
        leaf = grove[435:509, 447:530]
        delta = leaf[mask < .2].mean() - leaf[mask > .8].mean()
        print(prefix + tier, f'山坡 {hill:.1f} 林內 P10 {shadow:.1f} 葉面差 {delta:.1f}')
        if prefix != 'before-':
            assert 45 < hill < 135 and 5 < shadow < 44 and abs(delta) < 5, tier


if __name__ == '__main__':
    folder = Path(sys.argv[1])
    if (folder / 'before-low-entry.webp').exists():
        for version in ('before-', 'final-'):
            measure(folder, version, 'webp')
    else:
        measure(folder)
