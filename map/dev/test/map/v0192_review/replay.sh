#!/bin/bash
set -euo pipefail
src=$(cd "$(dirname "$0")" && pwd)
out=$(mktemp -d "${REVIEW_TMP:-/tmp}/review192.XXXXXXXX")
echo "輸出 $out"
git archive a7deb216a map/index.html map/dev/game map/dev/render map/dev/combat map/dev/test/audit/canvas_lite.mjs map/cc/meshopt_decoder.js map/tex/{water,foam}.jpg 'map/m/*.json' 'map/m/*.bin' | tar -x -C "$out"
cp "$src"/*.{mjs,cjs,cpp,py} "$out/"
cp "$src/probe.mjs" "$out/map/dev/test/audit/"
export NODE_PATH="${NODE_PATH:-}:$(npm root)" OPENBLAS_NUM_THREADS=1 MPLCONFIGDIR="$out/mpl"
cd "$out"
mkdir -p map/vendor/three-0.128.0
cp "$(node -p "require.resolve('three/build/three.min.js')")" map/vendor/three-0.128.0/
g++ -O3 -shared -fPIC dist.cpp -o dist.so
node run.mjs go
node run.mjs export
node run.mjs diag
node run.mjs more
python deck.py
python grid.py
python survey.py
node run.mjs valid
python check.py
python edges.py
python summary.py
node run.mjs boats
python boats.py
node math.mjs
python plot.py
python tidechart.py
node wet.cjs
node actual.cjs
python figs.py
echo "$out"
