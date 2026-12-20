"""讀取四窗逐幀紀錄，數據欄位順序對應 watch.js。"""

import math, sys, json, csv, gzip
from pathlib import Path

out = csv.writer(sys.stdout, lineterminator="\n")
out.writerow(
    "網路 窗 角色 取樣幀 每秒幀數 丟棄 訊息 最大步距m 動作 步距毫秒 移動步態對數 停步態 原地受擊候選 攻擊對數 攻擊持平 攻擊倒退 消失幀 回血 倒地 倒地重播 結算 不同位置 結束生命".split()
)
verify = "--verify" in sys.argv
for path in (Path(arg) for arg in sys.argv[1:] if arg != "--verify"):
    data = json.loads(
        gzip.decompress(path.read_bytes())
        if path.suffix == ".gz"
        else path.read_bytes()
    )
    if verify:
        assert len({r["me"] for r in data}) == len(data) == 4
        assert sum("rejoin" in r for r in data) == sum("cut" in r for r in data) == 1
        assert len({r["frames"][-1][1] for r in data}) == 1
    points = None
    for i, r in enumerate(data):
        a = r["frames"]
        up = dead = replay = steps = slide = recoil = strikes = hold = back = (
            missing
        ) = 0
        peak = (0, "-", 0)
        for frame in a:
            missing += any(
                not m[16] and abs(m[3] - 423) < 10 and m[0] > 0 for m in frame[-1]
            )
        for j in range(3):
            for x, y in zip(a, a[1:]):
                m, n = x[-1][j], y[-1][j]
                if m[7] != n[7]:
                    continue
                up += n[0] > m[0]
                dead += m[1] != "dead" and n[1] == "dead"
                # 圖像座標而非同步目標，排除佈場時遠處的野獸與已退場的屍體。
                if not all(
                    v[16] and v[26] and v[27] and abs(v[14] + 178) < 20 for v in [m, n]
                ):
                    continue
                dist = math.dist(m[14:16], n[14:16])
                peak = max(peak, (dist, m[1] + "/" + n[1], y[0] - x[0]))
                if (
                    m[1] == n[1] == "dead"
                    and (m[22] or "").startswith("wolf_death")
                    and (n[22] or "").startswith("wolf_death")
                ):
                    replay += m[22] != n[22] or n[23] < m[23]
                if m[1] == n[1] == "chase" and dist > 0.03 and m[24] == n[24]:
                    # recoilPose 會移動顯示層，但不改變野獸座標。分列便於複核。
                    if m[3:5] == n[3:5]:
                        recoil += m[25] == n[25]
                    else:
                        steps += 1
                        slide += m[25] == n[25]
                # 貼身啃咬走單次播放器，飛撲與低撲另走撲擊模組。
                if m[22] == n[22] == "wolf_snap" and m[10] == n[10]:
                    strikes += 1
                    hold += n[23] == m[23]
                    back += n[23] < m[23]
                if m[20] == n[20] == "pn" and m[10] == n[10] and m[28] == n[28]:
                    strikes += 1
                    hold += n[21] == m[21]
                    back += n[21] < m[21]
        events = [e for _, e, _ in r["events"] if e["sp"] == "wolf"]
        if verify:
            assert r["frames"][-1][2] and all(m[0] == 0 and m[11] for m in a[-1][-1])
            assert dead == len(events) == 3 and not (up or replay or missing or back), (
                path,
                i,
                dead,
                up,
                replay,
                missing,
                back,
            )
            drops = sorted((e["x"], e["y"]) for e in events)
            assert len(set(drops)) == 3 and (points is None or drops == points)
            points = drops
        out.writerow(
            [
                path.name.split(".")[0],
                chr(65 + i),
                "原主控" if r.get("cut") else "觀察",
                len(a),
                round(1000 * len(a) / (a[-1][0] - r["start"]), 2),
                *a[-1][9:11],
                round(peak[0], 3),
                *peak[1:],
                steps,
                slide,
                recoil,
                strikes,
                hold,
                back,
                missing,
                up,
                dead,
                replay,
                len(events),
                len(set((e["x"], e["y"]) for e in events)),
                "/".join(str(m[0]) for m in a[-1][-1]),
            ]
        )
