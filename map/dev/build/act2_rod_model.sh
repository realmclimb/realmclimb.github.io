#!/bin/bash
# 12-21 第二幕 07 老錫德的釣竿轉檔（製作人 Meshy 原檔：誤建成兩把的檔案裁出上方那把，約 17 萬面 → map/m/RD1*）：
#   近景 1.4 萬面（底色 1024、法線 512）／遠景 3500 面（底色 512、法線 256）→ meshopt 無損壓縮 → 拆成 .json＋.bin＋.jpg
#   原檔沒有頂點法線（裁切時沒帶），兩級都依面法線重算（近 50°、遠 40°：竿身平滑、竿尖鐵環與繞線柱的邊角分開）。
#   顏色照製作人通過的原樣，不調色。模型座標：竿身沿 +x（−x＝竿尾繩把、+x＝竿尖鐵環），繞線柱朝 +y，全長 1.90 模型單位。
# 用法：bash map/dev/build/act2_rod_model.sh <釣竿.glb> <輸出 map/m>
set -e
# web_model.py 的快速減面要 tools/mo/libsimp.so（編譯檔不進版控），所以用工作機的 /home/claude/tools（同 lamp7_model.sh）
T=${TOOLS:-/home/claude/tools}; SRC=$1; OUT=$2; W=$(mktemp -d /dev/shm/rod.XXXX)
nice -n 10 python3 -I $T/web_model.py "$SRC" $W RD1 --tex 1024 --ntex 512 --target 14000 --resmooth 50 --uri '' 2>&1 | grep -E "faces .* json"
nice -n 10 python3 -I $T/web_model.py "$SRC" $W RD1f --tex 512 --ntex 256 --target 3500 --resmooth 40 --uri '' 2>&1 | grep -E "faces .* json"
# slim_pack.mjs 要在有 meshoptimizer 的資料夾執行（同 lamp7_model.sh 用的 work/slim/pack.mjs）
for n in RD1 RD1f; do node /home/claude/work/slim/pack.mjs $W/$n.json $W/${n}p.json; done
python3 -I /home/claude/work/gh/unembed.py $W "$OUT" RD1 RD1f
rm -rf "${W:?}"
