"""T188 離線烘焙週期積雲。從 map 執行，需 NumPy、SciPy 與 Pillow。"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, shift

rng = np.random.default_rng(188)
N, H = 256, 32
z, y, x = np.indices((H, N, N), dtype=np.float32)


def turbulence(scale):
    seeds = rng.normal(size=(H // scale, N // scale, N // scale)).astype('f')
    return map_coordinates(seeds, [z / scale, y / scale, x / scale], mode='grid-wrap', order=3)


# 底部共用凝結高度。母雲定大塊輪廓，子雲在上緣堆疊。
def delta(a, b):
    return (a - b + N / 2) % N - N / 2


field = np.full_like(z, -50)
for i in range(32):
    cx, cy = rng.uniform(0, N, 2)
    r = rng.uniform(11, 27)
    for j in range(15):
        a = rng.uniform(0, 2 * np.pi)
        d = r * rng.uniform(0, 1.1) if j else 0
        rad = r * rng.uniform(.20, .57) if j else .76 * r
        cz = 6 + .38 * r - .36 * d + rng.uniform(-3, 3)
        dx = delta(x[0], cx + d * np.cos(a))
        dy = delta(y[0], cy + d * np.sin(a))
        dist = np.sqrt(dx * dx + dy * dy + ((z - cz) * 1.18)**2)
        np.maximum(field, rad - dist, out=field)

rough = 1.65*turbulence(8) + .92*turbulence(4) + .57*turbulence(2) + .33*turbulence(1)
field = np.maximum(field, -9 + .6*rough - abs(z - 9)*.6)
field = np.minimum(field + rough, np.minimum(z - 4 + .64*rough, 30 - z + .35*rough) * 2)
# R 為帶符號密度，G/B 是朝日光方向的透射率（晴／陰）。
def light(cover):
    density = np.clip((field + cover) / 3, 0, 1)
    optical = np.zeros_like(field)
    for k in range(H - 2, -1, -1):
        optical[k] = shift(optical[k + 1] + density[k + 1], (-.35/.75, .45/.75),
                           order=1, mode='grid-wrap')
    return np.exp(-.21 * optical)


rgb = np.stack((np.clip((field + 13)/20, 0, 1), light(0), light(9)), -1)
atlas = rgb.reshape(4, 8, N, N, 3).transpose(0, 2, 1, 3, 4).reshape(4*N, 8*N, 3)
Image.fromarray(np.rint(atlas*255).astype('uint8')).save(Path('dev/render/cumulus.png'))

# 小尺度翻捲（週期 Worley）。另烘焙以便在雲邊重複取樣而不放大大尺度體素。
from scipy.spatial import cKDTree

rng = np.random.default_rng(188)
coords = np.indices((64, 64, 64), dtype=np.float32).reshape(3, -1).T
billow = np.zeros(len(coords), dtype=np.float32)
for cells, w in [(5, 1), (10, .54), (20, .31), (40, .17)]:
    sites = np.indices((cells,)*3).reshape(3, -1).T + rng.random((cells**3, 3))
    d = cKDTree(sites, boxsize=cells).query(coords * cells/64)[0]
    billow += (.54-d)*w
noise = np.clip(128+billow*156, 0, 255).astype('uint8')
Image.fromarray(noise.reshape(8,8,64,64).transpose(0,2,1,3).reshape(512,512)).save('dev/render/billow.png')
