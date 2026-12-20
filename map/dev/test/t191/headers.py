"""以本機 Wrangler 驗證發行回應與實檔相同，查詢參數不會讓原路徑得到長快取。"""

import hashlib, json, re, sys
from pathlib import Path
from urllib.request import urlopen, Request
from urllib.parse import urlsplit, urljoin
from concurrent.futures import ThreadPoolExecutor

site = Path(sys.argv[1]) / "site"
host = "http://127.0.0.1:8934/"
html = (site / "index.html").read_text()
aliases = json.loads(re.search(r'<script type="importmap">(.*?)</script>', html)[1])[
    "imports"
]
names = {
    re.sub(r"([^/]+)\?v=([a-f0-9]{10})$", r"rcv-\2~\1", value): key
    for key, value in aliases.items()
}
for name, version in json.loads(
    re.search(r"const rcMusicVersions=(.*)", html)[1]
).items():
    names["_rc/" + version + "/" + name] = name
versions = json.loads((site / "dev/render/model_versions.json").read_text())
for name, version in versions.items():
    names["_rc/" + version + "/" + name] = name


def read(pair):
    path, original = pair
    dest = site / urlsplit(urljoin(host, original)).path[1:]
    with urlopen(urljoin(host, path), timeout=45) as r:
        assert r.status == 200 and "immutable" in r.headers["Cache-Control"], path
        if dest.suffix in (".js", ".mjs"):
            assert "javascript" in r.headers["Content-Type"], path
        assert (
            hashlib.sha256(r.read()).digest()
            == hashlib.sha256(dest.read_bytes()).digest()
        ), path
    with urlopen(
        Request(urljoin(host, original) + "?v=old", method="HEAD"), timeout=45
    ) as r:
        assert "immutable" not in r.headers.get("Cache-Control", ""), original


for path in ("", "index.html", "CHANGELOG.md"):
    with urlopen(urljoin(host, path)) as r:
        assert "no-store" in r.headers["Cache-Control"]
for path in ("ui/orb_frame.png", "dev/fx/presets.json"):
    with urlopen(host + path + "?v=old") as r:
        assert "rcv-" in r.url and "immutable" in r.headers["Cache-Control"]
        assert r.read() == (site / path).read_bytes()
with ThreadPoolExecutor(max_workers=4) as pool:
    list(pool.map(read, names.items()))
print("已驗證", len(names), "組版本路徑、內容與原始路徑")
