#!/bin/bash
# 12-21 v0.17 第二幕場景模型轉檔（製作人 Meshy 原檔 → map/m/）：
#   LH1＝艾柏水門燈房主體、LH2＝燈房背面的窗（右窗板半開）、WM1＝風車塔、WM2＝風車塔背面的窗。
#   近景／遠景（字尾 f）兩級：燈房、風車塔 近 4 萬面（底色 2048、法線 1024）／遠 1 萬面（底色 1024、法線 512、重算法線 40°）；
#   兩個窗 近 8 千面（底色 1024、法線 512）／遠 2 千面（底色 512、法線 256）。顏色照製作人通過的原樣，不調色。
#   → meshopt 無損壓縮 → 拆成 .json＋.bin＋.jpg（同 lamp7_model.sh）
# 用法：bash map/dev/build/act2_017_models.sh <燈房主體.glb> <燈房窗.glb> <風車塔.glb> <風車塔窗.glb> <輸出 map/m>
set -e
T=${TOOLS:-/home/claude/tools}; OUT=$5; W=$(mktemp -d /dev/shm/a017.XXXX)
run(){ nice -n 10 python3 -I $T/web_model.py "$@" --uri '' 2>&1 | grep -E "faces .* json"; }
run "$1" $W LH1 --tex 2048 --ntex 1024 --target 40000
run "$1" $W LH1f --tex 1024 --ntex 512 --target 10000 --resmooth 40
run "$2" $W LH2 --tex 1024 --ntex 512 --target 8000
run "$2" $W LH2f --tex 512 --ntex 256 --target 2000 --resmooth 40
run "$3" $W WM1 --tex 2048 --ntex 1024 --target 40000
run "$3" $W WM1f --tex 1024 --ntex 512 --target 10000 --resmooth 40
run "$4" $W WM2 --tex 1024 --ntex 512 --target 8000
run "$4" $W WM2f --tex 512 --ntex 256 --target 2000 --resmooth 40
for n in LH1 LH1f LH2 LH2f WM1 WM1f WM2 WM2f; do node /home/claude/work/slim/pack.mjs $W/$n.json $W/${n}p.json; done
python3 -I /home/claude/work/gh/unembed.py $W "$OUT" LH1 LH1f LH2 LH2f WM1 WM1f WM2 WM2f
rm -rf "${W:?}"
