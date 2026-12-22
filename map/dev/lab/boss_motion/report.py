"""兩份連續回放，加上沼背獸實際水線。輸出逐段表，沒有落地樣本就顯示空缺。"""

from geometry import *

release = "--release" in sys.argv
if release:
    sys.argv.remove("--release")
name, run, stress, folder = sys.argv[1:5]
actor = "夜鉤猞" if name == "lynx" else "沼背獸"
labels = {
    "intro": "登場",
    "idle": "休息",
    "walk": "漫步",
    "guard": "對峙",
    "stride": "起步與行走",
    "trot": "小跑",
    "run": "加速奔跑",
    "stop": "停步",
    "turn": "轉身",
    "circle": "繞行",
    "ready": "切到追擊",
    "hit": "受擊",
    "resume": "恢復行走",
    "stagger": "失衡",
    "fall": "倒下",
    "lie": "倒地",
    "wind": "蓄力",
    "strike": "出手",
    "recover": "收招",
    "chase": "接回追擊",
    "tiger_lunge": "前突",
    "tiger_swipe": "轉身爪擊",
    "tiger_pounce": "飛撲",
    "boar_charge": "衝撞",
    "boar_spin": "甩尾",
    "boar_kick": "後蹬",
    "bank0": "低水位",
    "bank1": "中水位",
    "bank2": "高水位",
}


def label(t):
    if t in labels:
        return labels[t]
    a, b = t.rsplit("_", 1)
    return labels[a] + "・" + labels[b]


def stats(path):
    a = np.load(path + ".npz")
    return dict(a)


def values(a, mask):
    s = a["slip"]
    foot = s[mask[s[:, 0].astype(int)], 1]

    def peak(arr):
        n = len(mask) - len(arr)
        take = mask[n:].copy()
        # 三次獨立上岸，不能把換潮位時的首尾兩格當作連續骨架。
        if k == 2 and n:
            for a in range(1, n + 1):
                take &= tags[n:] == tags[n - a : len(tags) - a]
        v = arr[take]
        return np.max(v) if len(v) else np.nan

    return [
        len(foot),
        *(np.percentile(foot, [50, 95]) if len(foot) else [np.nan, np.nan]),
        peak(a["speed"]),
        peak(a["jump"]),
        peak(abs(np.diff(a["z"]))) * 1000,
        peak(abs(np.diff(a["z"], 2))) * 1000,
        peak(a["ext"][:, 0]),
        peak(a["ext"][:, 1]),
        -peak(-a["h"]) * 1000,
    ]


def fmt(x, i):
    if np.isnan(x):
        return "–"
    return ("%.0f" if i in (0, 3, 4) else "%.2f") % x


baseline = (
    ("正式站 229604cf" if name == "lynx" else "v0.19 候選 10413e0e")
    if release
    else "c29280f1"
)
with open(Path(folder) / (name + ("-release.md" if release else ".md")), "w") as w:

    def emit(line=""):
        print(line, file=w)

    emit("# " + actor + "逐格複驗")
    emit()
    emit(
        f"每欄均為 {baseline} → 本輪修後。起算格為 0，銜接處歸入新片段。表內的破折號表示沒有足夠樣本。"
    )
    emit()
    emit(
        "使用遊戲戰鬥模組與實際蒙皮，固定 60 Hz。腳掌在連續兩格距地 ±25 mm 內有至少三個相同頂點時，計算這些點的平均水平滑移，每足一筆。角速取父骨局部四元數的最短弧，突跳為相鄰速度向量之差。高度使用所有蒙皮頂點平均 Y 近似重心，並列一階位移及二階差分絕對峰值。伸長以肩、背、頸、髖的網格邊長除以靜置長度，排除短於 5 mm 的邊，固定修前頂點分區。P99 取各格第 99 百分位的最大值。最小離地含全身，負值代表地表以下。"
    )
    for k, after in enumerate([run, stress] + sys.argv[5:]):
        before = {"C": "Cr", "L": "Lr", "X": "Ld", "B": "B8", "M": "M6", "D": "D6"}[
            after[0]
        ]
        side = False
        if release:
            before = after[0] + "P"
        left, right = [json.load(open(n + ".logic")) for n in (before, after)]
        assert len(left) == len(right)
        for frame, (l, r) in enumerate(zip(left, right)):
            if l == r:
                continue
            # 不把不同朝向的倒下片段當同一姿勢。其他欄位和所有活體幀仍需完全相等。
            assert release and name == "marsh" and k < 2
            assert l[:4] == r[:4] and l[5:] == r[5:] and l[6] == "dead"
            assert {l[4], r[4]} == {"boar_deathL", "boar_deathR"}
            side = True
        old, new = stats(before), stats(after)
        tags = np.array([r[0] for r in json.load(open(before + ".jsn"))])
        headings = [
            "定速行走、轉向與實際出招",
            "近身擠壓壓力測試",
            "舊版場景急退壓測" if name == "lynx" else "水門三條潮線",
        ]
        emit()
        emit("## " + headings[k] + "（%d 格）" % len(tags))
        emit()
        if side:
            emit(
                "候選版和試作版抽到不同方向的倒下片段，倒下、倒地及含兩者的全段峰值不可直接歸因於這次修正。影片未使用這些格。"
            )
            emit()
        if k < 2 or name == "lynx":
            logic = json.load(open(before + ".logic"))
            emit(
                "位置、朝向、動作時鐘、狀態、命中紀錄及剩血逐格一致。舞台記錄的命中格為 "
                + "、".join(
                    str(i)
                    for i in range(1, len(logic))
                    if logic[i][9] != logic[i - 1][9]
                )
                + "。"
            )
            if k == 0:
                emit(
                    "移動段由跟隨端輸入 1、2.7、6 公尺／秒，12 格漸變。追擊後交回戰鬥系統。"
                )
            elif k == 2:
                emit(
                    "同模型、舊版近距離碰撞重現。對峙與停步兩段在持續壓迫下實際後退，非自由停步。"
                )
            else:
                emit(
                    "以距首領 2.8 至 10 公尺的移動目標持續施壓。這組段名指輸入意圖，實際可被碰撞擠退。"
                )
        else:
            emit("出水演出獨立取樣，水中由浮力托住的格子不一定與地面接觸。")
        emit()
        emit(
            "| 動作 | 足樣本 | 滑移中位 mm | P95 mm | 角速 °/s | 角速突跳 °/s | 高度位移 mm | 高度突跳 mm | 伸長 P99 倍 | 伸長峰值 倍 | 最小離地 mm |"
        )
        emit("|---|" + "---:|" * 10)
        for tag in ["all", *dict.fromkeys(tags)]:
            mask = np.ones(len(tags), bool) if tag == "all" else tags == tag
            title = "全段" if tag == "all" else label(tag)
            out = [
                fmt(a, i) + "→" + fmt(b, i)
                for i, (a, b) in enumerate(zip(values(old, mask), values(new, mask)))
            ]
            emit("| " + title + " | " + " | ".join(out) + " |")

    if name == "marsh" and len(sys.argv) > 5:
        emit()
        emit("### 上岸第 120 格各掌最低點離坡距離（mm）")
        emit()
        emit("| 潮位 | 左前 | 右前 | 左後 | 右後 |")
        emit("|---|---:|---:|---:|---:|")
        import re

        pre, post = Motion(before), Motion(after)
        sets = [
            np.flatnonzero(
                [
                    bool(re.match("^" + end + "(Toe|Foot|Horselink).*" + side + "$", b))
                    for b in pre.bones
                ]
            )
            for end in ["front", "rear"]
            for side in "LR"
        ]
        for j in range(3):

            def gap(m):
                p = m.points((j + 1) * 121 - 1)
                h = p[:, 1] - bank(p[:, 0] + 600, 550 - p[:, 2])
                return [min(h[t]) * 1000 for t in sets]

            emit(
                "| "
                + labels["bank" + str(j)]
                + " | "
                + " | ".join(f"{x:.2f}→{y:.2f}" for x, y in zip(gap(pre), gap(post)))
                + " |"
            )
