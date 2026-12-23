from engine import *
import gs_pair as g
from gs_contact import contact
import bake, hashlib


def send(kit, table):
    kit.poses = table
    data = {k: bake.rows(kit, k, ["trial-sword"]) for k in table}
    records = []
    ranges = {}
    hold = {}
    for k, (arr, hs) in data.items():
        ranges[k] = [len(records), len(arr) - 1]
        hold[k] = [next(([i, h[0]] for i, h in enumerate(hs) if h[0]), None)]
        records.extend(arr)
    payload = np.rint(np.array(records) * 16000).astype("<i2").tobytes()
    p = bake.TRACKS
    head, body = p.read_text().split("export const tracks = ")
    T = json.loads(body)
    T["gs" + kit.sex] = dict(
        pose=2,
        gear=["sword"],
        hand=["R"],
        grip=bake.grip_of(kit, ["trial-sword"]),
        stow=[
            [
                round(float(x), 6)
                for x in (*kit.stow["trial-sword"][:3, 3], *bake.quat(kit.stow["trial-sword"]))
            ]
        ],
        ranges=ranges,
        hold=hold,
        v=hashlib.sha256(payload).hexdigest()[:10],
    )
    p.write_text(head + "export const tracks = " + json.dumps(T, indent=1, ensure_ascii=False) + "\n")
    (Path(__file__).resolve().parent.parent / ("gs" + kit.sex + ".bin")).write_bytes(payload)
    print("sent", len(payload), flush=True)


def run(kit):
    seqs = {
        k: g.cycle(kit, k, kit.clips.frames(k, 16, True, True))
        for k in ("MH_RUN", "Idle", "MH_WALK", "Sword_Idle")
    }
    seqs["MH_RUN"] = g.steady_run(kit, kit.clips.frames("MH_RUN", 16, True, True))
    for k, n in [
        ("MH_A1", 24),
        ("MH_A2", 24),
        ("MH_A3", 30),
        ("MH_HV", 40),
        ("Sword_Block", 12),
        ("Sword_BlockHit", 10),
    ]:
        # 女角第二刀沿用第一刀末端的肘向，銜接第三刀，避免解跳到手臂另一側。
        prev = seqs["MH_A1"][-1].q if kit.sex == "f" and k == "MH_A2" else None
        seqs[k] = g.action(kit, k, kit.clips.frames(k, n, True, k in LOOP), prev)
    table = {"up:" + k: s for k, s in seqs.items()}
    table["pivot"] = g.change_side(kit, seqs["Idle"][0], seqs["MH_RUN"][0])
    table["draw"] = g.draw_pair(kit, seqs["Idle"][0])
    check = contact(kit)
    errors = []
    for key, frames in table.items():
        for i, f in enumerate(frames):
            hits = check(f)
            if hits:
                errors.append((key, i, hits))
        print(key, len(frames), flush=True)
    if errors:
        raise ValueError(errors)
    send(kit, table)


if __name__ == "__main__":
    for sex in sys.argv[2:] or ["m", "f"]:
        if sex not in ("m", "f"):
            raise ValueError(sex)
        run(Kit(Path(sys.argv[1]), "gs", sex))
