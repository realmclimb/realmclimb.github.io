#!/usr/bin/env bash
# bash map/dev/test/map/run.sh /tmp/oc [另一份工作樹/map]
set -euo pipefail
B=$(cd "$(dirname "$0")" && pwd)
d=${1:?請指定空的暫存目錄}
mkdir -p "$d"
d=$(cd "$d" && pwd)
cd "$B/../../../.."
export OPENBLAS_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
g++ -std=c++17 -O3 -shared -fPIC "$B/cross.cpp" -o "$d/census.so"
node "$B/dump.mjs" "$d/main.dat"
python3 "$B/check.py" "$d/main.dat" "$d/census.so" "$d/main.json"
python3 "$B/access.py" "$d/main.dat" "$d/census.so" "$d/access.json"
python3 "$B/ground.py" "$d/main.dat" "$d/census.so" "$d/ground.json"
python3 "$B/support.py" "$d/main.dat" "$d/census.so" "$d/ground.json"
node "$B/corridor.mjs"
if [[ -n "${2:-}" ]];then
 GEOMETRY_ONLY=1 node "$B/dump.mjs" "$d/seam.dat" "$2"
 python3 "$B/check.py" "$d/seam.dat" "$d/census.so" "$d/seam.json"
 python3 "$B/seamview.py" "$d/census.so" "$d" "$d/main.dat" "$d/main.json" baseline "$d/seam.dat" "$d/seam.json" comparison
 node "$B/corridor.mjs" "$2"
fi
if git diff --quiet b70f4743 -- map/index.html map/m map/g;then
 python3 "$B/gallery.py" "$d/main.dat" "$d/census.so" "$d/main.json" "$B/picks.txt" "$d/plates"
else
 echo '版面已變，保留全圖結果。需重新選擇物件編號，避免套用舊圖。'
fi
