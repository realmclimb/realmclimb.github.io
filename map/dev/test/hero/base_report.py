"""在回放目錄執行，先以 base_measure.py 計算 old、new 及 v2 的 .npz 與 .metrics。"""

import csv, json, gzip, re
import numpy as np
from pathlib import Path

out = Path.cwd()
zh = "待機 起步 行走 跑步 衝刺 跑轉 急停 原地迴轉 跳躍落地 跳後回穩 翻滾 翻滾收勢 格擋 放下格擋 第一刀 第二刀 第三刀 連段收勢 蓄力 重擊 重擊收勢 輕受擊 受擊回正 倒下 重生站起 游泳 上岸 攀繩 離繩 採集 採集收勢".split()
keys = json.load(open("newm.json"))["keys"]
lab = dict(zip(dict.fromkeys(k[1] for k in keys), zh, strict=True))
samples = np.array(keys, dtype=object)
with open(out / "metrics.csv", "w", encoding="utf-8-sig") as f:
    w = csv.writer(f, lineterminator="\n")
    w.writerow(
        "版本 身體 起始裝備 動作 格數 觸地樣本 觸地位移中位mm 觸地位移最大mm 位移峰值格 關節單格最大度 關節 轉角峰值格 髖高單格最大mm 髖高峰值格 手身相交格數 相交格".split()
    )
    for s in "mf":
        for armed in range(2):
            for key in lab:
                ix = np.where((samples[:, 0] == armed) & (samples[:, 1] == key))[0]
                if key == "idle":
                    ix = ix[15:]
                for pre, id in [("old", "229604cf"), ("new", "6bf39fb9e"), ("v2", "第二版")]:
                    i = pre + s
                    v = json.load(open(i + ".metrics"))[f"{armed}:{key}"]
                    with np.load(i + "-frame.npz") as npz:
                        g = npz["g"][ix]
                        h = npz["h"][ix]
                    med, peak, n, angle, dy, hits, bone, frame = v
                    w.writerow(
                        [
                            id,
                            "男" if s == "m" else "女",
                            "單手劍" if armed else "空手",
                            lab[key],
                            len(ix),
                            int(n),
                            med if n else "",
                            peak if n else "",
                            keys[ix[g[:, :2].max(1).argmax()]][2] if n else "",
                            angle,
                            bone,
                            frame,
                            dy,
                            keys[ix[h.argmax()]][2],
                            int(hits),
                            " ".join(str(keys[j][2]) for j in ix[g[:, 2] > 0]),
                        ]
                    )
with gzip.open(out / "frames.csv.gz", "wt", encoding="utf-8-sig") as f:
    w = csv.writer(f, lineterminator="\n")
    w.writerow(
        "版本 身體 起始裝備 動作 格號 片段 左腳mm 右腳mm 角度峰值 關節 右腕角度 髖高變化mm 手身相交".split()
    )
    for s in "mf":
        for pre, id in [("old", "229604cf"), ("new", "6bf39fb9e"), ("v2", "第二版")]:
            name = pre + s
            meta = json.load(open(name + ".json"))
            bones = [n for n in meta["names"] if not re.search(r"Hand.|Toe|End", n)]
            with np.load(name + "-frame.npz") as npz:
                for z, g, h, d in zip(meta["keys"], npz["g"], npz["h"], npz["d"], strict=True):
                    j = int(d.argmax())
                    w.writerow(
                        [
                            id,
                            "男" if s == "m" else "女",
                            "單手劍" if z[0] else "空手",
                            lab[z[1]],
                            z[2],
                            z[3],
                            *[f"{x:.5f}" if x >= 0 else "" for x in g[:2]],
                            f"{d[j]:.5f}",
                            bones[j],
                            f'{d[bones.index("RightHand")]:.5f}',
                            f"{h:.5f}",
                            int(g[2]),
                        ]
                    )
