"""GPT 圖示稿重新排格：依透明度找出每個物件（含零碎小塊），依重心分到 4×4 格，再置中縮放到 2048 畫布的安全區。"""
import sys, numpy as np
from PIL import Image
from scipy import ndimage
src, dst = sys.argv[1], sys.argv[2]
n = int(sys.argv[3]) if len(sys.argv) > 3 else 16
im = Image.open(src).convert('RGBA'); a = np.asarray(im); al = a[..., 3]
H, W = al.shape; cw, ch = W / 4, H / 4
lab, k = ndimage.label(al > 24)
cells = {i: [] for i in range(16)}
for j, sl in enumerate(ndimage.find_objects(lab), 1):
    m = lab[sl] == j; area = m.sum()
    if area < 30: continue
    ys, xs = np.nonzero(m); cy, cx = ys.mean() + sl[0].start, xs.mean() + sl[1].start
    cells[min(3, int(cy // ch)) * 4 + min(3, int(cx // cw))].append((j, area))
out = Image.new('RGBA', (2048, 2048), (0, 0, 0, 0)); report = []
for i in range(n):
    if not cells[i]: report.append(f'{i}:empty'); continue
    keep = np.isin(lab, [j for j, _ in cells[i]])
    # 半透明光暈：把物件遮罩外擴 6px，收回周圍淡邊
    keep = ndimage.binary_dilation(keep, iterations=6) & (al > 0)
    b = a.copy(); b[~keep] = 0
    ys, xs = np.nonzero(keep); box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
    sp = Image.fromarray(b).crop(box); s = 370 / max(sp.size)
    sp = sp.resize((max(1, round(sp.width * s)), max(1, round(sp.height * s))), Image.Resampling.LANCZOS)
    r, c = divmod(i, 4); out.paste(sp, (c * 512 + (512 - sp.width) // 2, r * 512 + (512 - sp.height) // 2), sp)
    report.append(f'{i}:{len(cells[i])}parts {box[2]-box[0]}x{box[3]-box[1]}')
out.save(dst); print(' '.join(report))
