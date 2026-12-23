"""量實際握緊時同一個掌心在世界座標的漂移，不把鬆指、換手列成握持。"""

import sys, json
from pathlib import Path
import numpy as np


def measure(prefix):
    data = json.loads(Path(prefix + ".json").read_text())
    keys = data["keys"]
    ids = [i for i, b in enumerate(keys) if b[1] == "rope" and not b[0]]
    a = (
        np.fromfile(prefix + ".raw", "f")
        .reshape(len(keys), -1, 4, 4)
        .transpose(0, 1, 3, 2)[ids]
        .astype(float)
    )
    up = not prefix.startswith("dn")
    cliff = prefix.startswith(("dn", "up"))
    old = prefix.startswith(("up0", "dn0", "base"))
    axis = (
        np.array([1, 75.01841430664062 - 15.406630401611356 + 1, -34])
        if cliff
        else np.array([0, 10.6, -7.2])
    )
    dur = (axis[1] - 1) / (4 if up else 6) + 0.6 if cliff else 3
    t = np.arange(1, len(ids) + 1) / 60
    dist = np.linalg.norm(axis)
    effective = dist * (axis[1] - 1) / axis[1]
    axis /= dist
    phase = t * (
        (1.45 if up else -1.6) if old else (1 if up else -1) * effective / (1.94 * dur)
    )
    for col, side in enumerate(("Left", "Right")):
        j = data["names"].index(side + "Hand")
        w = np.abs((phase - 0.25 - 0.5 * col + 0.5) % 1 - 0.5)
        closed = (w <= (0.25 if old else 0.076)) & (t > 0.55) & (dur - t > 0.55)
        pairs = closed[1:] & closed[:-1]
        pos = (a[:, j] @ np.array([0, 0.098, 0, 1]))[:, :3]
        travel = np.diff(pos, axis=0)[pairs]
        v = np.abs(travel @ axis) * 1000
        norm = np.linalg.norm(travel, axis=1) * 1000
        yield (
            prefix,
            ["左", "右"][col],
            closed.sum(),
            len(v),
            *(
                round(x, 3)
                for x in [np.median(v), np.percentile(v, 95), v.max(), norm.max()]
            ),
            np.flatnonzero(pairs)[v.argmax()] + 1,
        )


if __name__ == "__main__":
    for prefix in sys.argv[1:]:
        for row in measure(prefix):
            print(*row)
