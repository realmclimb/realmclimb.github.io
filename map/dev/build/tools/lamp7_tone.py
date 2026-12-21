# 12-21 第七盞新模型（LS1 斷座、LF1 柱身）轉檔用：web_model.py --post 的掛鉤，減面後調整底色貼圖，
# 讓 Meshy 新模型的木頭、石頭、鐵件色調接近現有第七盞（LP1）。參數由環境變數 L7TONE 指定（JSON）：wood=[R,G,B 倍率]、woodB=B 通道加值、stone=石頭倍率、iron=鐵件倍率
import os, json, numpy as np
from PIL import Image
def post(M):
    P = json.loads(os.environ.get('L7TONE', '{}'))
    im = M['col'].convert('RGB'); a = np.asarray(im, np.float32) / 255
    mx = a.max(-1); mn = a.min(-1); sat = (mx - mn) / (mx + 1e-6)
    ss = lambda e0, e1, x: np.clip((x - e0) / (e1 - e0), 0, 1) ** 2 * (3 - 2 * np.clip((x - e0) / (e1 - e0), 0, 1))
    orange = ((a[..., 0] > a[..., 1]) & (a[..., 1] >= a[..., 2])).astype(np.float32)
    gr = a[..., 1] / (a[..., 0] + 1e-6)
    w = ss(.5, .65, sat) * ss(.15, .3, mx) * (1 - ss(.6, .72, gr)) * orange   # 木頭：飽和、偏紅的橘色（G/R 低；麻繩 G/R≈0.76 不動）
    s = (1 - ss(.18, .3, sat)) * ss(.35, .5, mx)                   # 石頭：低飽和、亮
    k = (1 - ss(.2, .35, mx)) * (1 - w)                            # 鐵件：暗
    out = a.copy()
    if 'wood' in P:
        g = np.array(P['wood'], np.float32); o = np.array([0, 0, P.get('woodB', 0) / 255], np.float32)
        out = out + w[..., None] * (a * g + o - a)
    if 'stone' in P: out = out + s[..., None] * (a * P['stone'] - a)
    if 'iron' in P: out = out + k[..., None] * (a * P['iron'] - a)
    M['col'] = Image.fromarray((np.clip(out, 0, 1) * 255 + .5).astype(np.uint8))
    print('tone', P, '木頭 %.0f%% 石頭 %.0f%% 鐵件 %.0f%%' % (w.mean() * 100, s.mean() * 100, k.mean() * 100))
