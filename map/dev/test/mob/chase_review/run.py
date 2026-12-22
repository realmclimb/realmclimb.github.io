"""在獨立暫存目錄重跑，遊戲與原始證據保持唯讀。"""
from pathlib import Path
import csv
import shutil
import subprocess
import tempfile

here = Path(__file__).resolve().parent
root = here.parents[4]
out = Path(tempfile.mkdtemp(prefix="chase-review-"))
print(out, flush=True)
for name in ("map", "node_modules", "js", "assets"):
    (out / name).symlink_to(root / name)
for src in here.glob("*.mjs"):
    shutil.copy(src, out)
for name in ("tr", "report"):
    (out / name).mkdir()
for script, data in [
    ("prep", "prep.log"), ("audit", "matrix2"), ("edge", "edges"),
    ("pins", "pinsout"), ("bush", "bushout"), ("extras", "passive4"),
    ("count", "counts"), ("focus", "focuslog"),
]:
    with (out / data).open("w") as stream:
        subprocess.run(["node", script + ".mjs"], cwd=out, stdout=stream, check=True)
subprocess.run(["python3", here / "table.py"], cwd=out, check=True)
with (out / "report/場次.csv").open(encoding="utf-8-sig") as stream:
    rows = list(csv.reader(stream))
if len(rows) != 131 or any(len(row) != 37 for row in rows):
    raise RuntimeError("場次或欄位不完整")
print(out / "report/場次.csv")
