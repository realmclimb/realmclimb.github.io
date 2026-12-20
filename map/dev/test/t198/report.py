"""從四窗 JSON 產生逐人量測表。"""

from pathlib import Path
import json, sys, math, csv, gzip


def verify(clients):
    # 只驗證量測到的狀態。實際出傷與勝敗由遊戲決定，不在腳本指定。
    assert len({r["frames"][-1][1] for r in clients}) == 1
    wolf = clients[0]["ids"][0] != "lynx"
    for r in clients:
        assert r["frames"][-1][2]
        for x, y in zip(r["frames"], r["frames"][1:]):
            for m, n in zip(x[-1], y[-1]):
                if wolf:
                    assert n[7] != m[7] or n[0] <= m[0], (
                        r["me"],
                        y[0] - r["start"],
                        m[0],
                        n[0],
                    )
                    assert n[0] == max(0, 332 - sum(v for _, v in n[9])), n
                else:
                    assert n[7] is None
        final = r["frames"][-1][-1]
        for m, ref in zip(final, clients[0]["frames"][-1][-1]):
            if wolf:
                assert (
                    m[:3] == ref[:3] and m[7] == ref[7] and dict(m[9]) == dict(ref[9])
                )
        earned = sum(bool(m[11]) if wolf else m[1] == "dead" for m in final)
        awards = [
            e[1] for e in r["events"] if e[1]["sp"] == ("wolf" if wolf else "lynx")
        ]
        assert len(awards) == earned, (len(awards), earned)
    if wolf:
        locations = [
            sorted((e["x"], e["y"]) for _, e, _ in r["events"] if e["sp"] == "wolf")
            for r in clients
        ]
        if all(len(x) == 3 for x in locations):
            assert all(x == locations[0] for x in locations)


def report(path):
    clients = load(path)
    if "--verify" in sys.argv:
        verify(clients)
    assert len(clients) == 4
    labels = {r["me"]: chr(65 + i) for i, r in enumerate(clients)}
    assert len(labels) == 4
    for r in clients:
        a = r["frames"]
        start = r["start"]
        last = a[-1]
        seconds = (last[0] - start) / 1000
        ids = r["ids"]
        wolf = ids[0] != "lynx"
        ups = revives = 0
        death = []
        for j in range(len(ids)):
            for x, y in zip(a, a[1:]):
                m, n = x[-1][j], y[-1][j]
                if m[7] == n[7] and m[0] < n[0]:
                    ups += 1
                    revives += m[0] == 0
            death.append(
                next((str(x[0] - start) for x in a if x[-1][j][1] == "dead"), "-")
            )
        times = []
        jumps = []
        hosts = []
        for x in a:
            host = labels.get(x[1], "-")
            if not hosts or hosts[-1][0] != host:
                hosts.append((host, x[0] - start))
            if not x[2] and not times:
                times.append(x[0])
            if x[2] and len(times) == 1:
                times.append(x[0])
        for x, y in zip(a, a[1:]):
            if x[0] - start < 1200:
                continue
            poses = {k: (u, v) for k, u, v, vis in x[11] if vis}
            for k, u, v, vis in y[11]:
                if vis and k in poses:
                    jumps.append((math.dist((u, v), poses[k]), y[0] - x[0]))
        delta, dt = max(jumps, default=(0, 0))
        awards = [
            e[1] for e in r["events"] if e[1]["sp"] == ("wolf" if wolf else "lynx")
        ]
        yield [
            path.stem.removesuffix(".json"),
            labels[r["me"]],
            round(seconds, 2),
            round(last[7] / seconds / 1000, 2),
            round(last[8] / seconds / 1000, 2),
            last[9],
            last[10],
            " ".join(f"{k}@{t}" for k, t in hosts),
            times[1] - times[0] if len(times) == 2 else "",
            round(delta, 3),
            dt,
            ups,
            revives,
            " ".join(str(m[0]) for m in last[-1]),
            " ".join(death),
            len(awards),
            len({(e["x"], e["y"]) for e in awards}),
            last[6] - a[0][6],
            " ".join(str(int(m[11])) for m in last[-1]) if wolf else "",
            " ".join(str(len(m[9])) for m in last[-1]) if wolf else "",
            " ".join(
                sorted({labels[m[8]] for x in a for m in x[-1] if m[8] in labels})
            ),
            " ".join(
                str(round(math.hypot(x - u, y - v), 3))
                for t, x, y, u, v in r.get("first", [])
                if t >= start
            ),
        ]


def load(path):
    return json.loads(
        gzip.decompress(path.read_bytes())
        if path.suffix == ".gz"
        else path.read_bytes()
    )


# 僅計完整秒。舊紀錄沒有逐訊息分桶時，改取該秒內最後一次讀值與前一秒的差。
def seconds(files, out):
    out.writerow(
        [
            "場次",
            "窗",
            "第幾秒",
            "上傳 bytes",
            "下載 bytes",
            "上傳訊息數",
            "最大上傳 bytes",
            "來源",
        ]
    )
    for file in files:
        name = file.name.split(".")[0]
        data = load(file)
        for i, r in enumerate(data):
            t = r["start"]
            a = r["frames"]
            prior = [0] * 10
            for sec in range((a[-1][0] - t) // 1000):
                if "sec" in r:
                    b = r["sec"].get(str(sec), {})
                    row = [b.get(k, 0) for k in ["up", "down", "count", "max"]] + [
                        "逐訊息"
                    ]
                else:
                    last = next(
                        (x for x in reversed(a) if x[0] < t + 1000 * (sec + 1)), prior
                    )
                    row = [last[7] - prior[7], last[8] - prior[8], "", "", "取樣差"]
                    prior = last
                out.writerow([name, chr(65 + i), sec + 1, *row])


writer = csv.writer(sys.stdout, lineterminator="\n")
if "--seconds" in sys.argv:
    seconds([Path(x) for x in sys.argv[1:] if not x.startswith("--")], writer)
    raise SystemExit
writer.writerow(
    "場次 窗 秒 上傳kBps 下載kBps 丟棄 遊戲訊息 主控及毫秒 斷線毫秒 連續取樣最大位移m 該段毫秒 同代回血 死後復活 結束HP 首次死亡毫秒 擊殺事件 不同掉落點 金幣淨增 已結算 帳本人數 主控鎖過的目標 重連首包位置誤差m".split()
)
for filename in sys.argv[1:]:
    if filename != "--verify":
        writer.writerows(report(Path(filename)))
