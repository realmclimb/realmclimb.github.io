"""輸出每幀資料、分段統計與同一場交手的對照圖。"""

import csv, json, sys
from pathlib import Path
import numpy as np
import matplotlib as mpl

mpl.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.font_manager import fontManager

fontManager.addfont("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc")
mpl.rcParams.update({"font.family": "Noto Sans CJK JP", "axes.unicode_minus": False})
base = Path(sys.argv[1])
out = Path("dev/docs/t190")
colors = ["#8d6572", "#ce7308", "#4567ae", "#007a71"]
names = ["原版", "3007e82", "T190", "T190c"]
for case in ["normal", "weak"]:
    d = json.loads((base / (case + ".json")).read_text())
    runs = json.loads((base / (case + "-replay.json")).read_text())
    frames = d["frames"]
    x = (np.array([f[0] for f in frames]) - frames[0][0]) / 1000
    print(
        case,
        len(x),
        x[-1],
        len(d["samples"]),
        d["loss"],
        np.percentile(np.diff(x) * 1000, [50, 95]),
    )
    with (out / (case + ".csv")).open("w", encoding="utf-8-sig", newline="") as file:
        w = csv.writer(file, lineterminator="\n")
        w.writerow(
            [
                "觀察秒",
                "片段",
                "重播",
                "速率",
                "實際秒",
                "長度",
                "動畫名稱",
                "原版秒",
                "3007e82秒",
                "T190秒", "T190c秒",
            ]
        )
        for i, f in enumerate(frames):
            w.writerow(
                [
                    round(x[i], 5),
                    *f[2:5],
                    round(f[5], 6),
                    round(f[6], 6),
                    f[7],
                    *[round(r[i][3], 6) if r[i][3] != None else "" for r in runs],
                ]
            )
    fig, axes = plt.subplots(4, 1, figsize=(14, 10), sharex=True, layout="constrained")
    windows = []
    for k, r in enumerate(runs):
        ds = []
        y = []
        count = longest = streak = events = 0
        maxundo = 0
        for i, (n, rs, ts, t, once) in enumerate(r):
            p = r[i - 1]
            if t is not None and ts == 0 and once:
                if k == 0 and (i == 0 or n != p[0] or rs != p[1] or not p[4]):
                    windows.append((x[i], n))
                y.append(1000 * t)
                if i and p[:3] == [n, rs, ts] and p[4] and p[3] != None:
                    delta = (t - p[3]) * 1000
                    ds.append(delta)
                    if abs(delta) < 0.01:
                        streak += 1
                        events += streak == 1
                        longest = max(longest, streak)
                    else:
                        streak = 0
                else:
                    streak = 0
            else:
                streak = 0
                y.append(np.nan)
        a = np.array(ds)
        z = np.abs(a)
        print(
            names[k],
            len(a),
            np.round([np.mean(z), *np.percentile(z, [95, 100]), np.min(a)], 3),
            "停",
            sum(z < 0.01),
            events,
            longest,
            "倒",
            sum(a < -0.01),
        )
        ax = axes[k]
        ax.plot(x, y, ".-", ms=3, lw=1.6, color=colors[k])
        ax.set_ylabel(names[k] + "  (ms)")
        ax.grid(alpha=0.2)
        ax.set_ylim(bottom=-30)
    print("各起手", [(round(t, 1), n) for t, n in windows][:14])
    end = next(
        (t - 0.15 for t, n in windows[1:] if n == "MH_A1" and t > windows[0][0] + 5),
        min(x[-1], windows[0][0] + 8),
    )
    axes[-1].set_xlim(windows[0][0] - 0.2, end)
    axes[-1].set_xlabel("觀察端經過時間（秒）")
    axes[0].set_title(
        ("一般連線" if case == "normal" else "延遲 80–200 ms 與約 5% 遺失")
        + "   /   首輪攻擊片段時間，空白為非單次逐格對時"
    )
    for t, n in windows:
        if t >= end:
            break
        axes[0].text(
            t,
            0.95,
            n.replace("1H_Melee_Attack_Chop", "Chop"),
            transform=axes[0].get_xaxis_transform(),
            va="top",
            fontsize=9,
        )
    fig.savefig(out / (case + ".png"), dpi=135)
    plt.close(fig)

    # 自走片段畫回放曲線，統計讀取本次回放。橫線包含單次播放到終點、仍在等下一個狀態的時間。
    fig, axes = plt.subplots(4, 1, figsize=(14, 10), sharex=True, layout="constrained")
    for ax, r, label, color in zip(axes, runs, names, colors):
        for clip, marker in [("Sword_Block", "o"), ("Dodge_Forward", "x")]:
            y = [
                1000 * t if n == clip and t is not None else np.nan
                for n, _, _, t, _ in r
            ]
            ax.plot(
                x,
                y,
                marker=marker,
                ms=3,
                lw=1,
                color=color,
                label="格擋" if marker == "o" else "翻滾",
            )
            if label == "T190c":
                a = np.array([1000 * v[3] if v[0] == clip else np.nan for v in r])
                v = np.diff(a)
                v = v[np.isfinite(v)]
                print(
                    case,
                    clip,
                    len(v),
                    np.round(
                        [np.mean(abs(v)), np.percentile(abs(v), 95), max(abs(v))], 2
                    ),
                    sum(abs(v) < 0.01),
                    sum(v < -0.01),
                )
        ax.set_ylabel(label + " (ms)")
        ax.grid(alpha=0.2)
    axes[0].legend(loc="upper left", ncol=2)
    axes[0].set_title(
        ("一般連線" if case == "normal" else "弱網")
        + "　格擋與翻滾三輪對照（自走片段）"
    )
    axes[-1].set_xlabel("觀察端經過時間（秒）")
    fig.savefig(out / (case + "-defense.png"), dpi=120)
    plt.close(fig)
