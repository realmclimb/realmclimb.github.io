#!/bin/bash
# 12-21 第七盞新模型轉檔（製作人 Meshy 原檔 → map/m/LS1* 斷座、LF1* 柱身、LR1* 繩樁）：
#   近景 3.6 萬面（底色 2048、法線 1024）／遠景 9 千面（底色 1024、法線 512、重算法線 40°）→ meshopt 無損壓縮 → 拆成 .json＋.bin＋.jpg
#   貼圖色調用 tools/lamp7_tone.py 壓成跟現有第七盞（LP1）一致：Meshy 木頭偏橘偏飽和（G、B 偏低）→ R×0.93～0.97、G×1.17～1.18、B＋20；
#   斷座石頭比 LP1 亮約 3 成 → ×0.86；鐵件偏黑 → ×1.2。繩樁本來就是深棕原木，不調色；它只有 1.2 m 高，貼圖減半（近 1024／遠 512），近 3 萬／遠 8 千面。
# 用法：bash map/dev/build/lamp7_model.sh <柱身.glb> <斷座.glb> <繩樁.glb> <輸出 map/m>
set -e
# web_model.py 的快速減面要 tools/mo/libsimp.so（編譯檔不進版控），所以用工作機的 /home/claude/tools（同 mk3.sh）
H=$(cd "$(dirname "$0")" && pwd); T=${TOOLS:-/home/claude/tools}; SH=$1; BS=$2; RP=$3; OUT=$4; W=$(mktemp -d /dev/shm/lamp7.XXXX)
run(){ L7TONE=$1 nice -n 10 python3 -I $T/web_model.py "${@:2}" --uri '' --post $H/tools/lamp7_tone.py 2>&1 | grep -E "faces .* json"; }
S='{"wood":[0.93,1.18,1.0],"woodB":20,"iron":1.2}'; B='{"wood":[0.97,1.17,1.0],"woodB":22,"stone":0.86,"iron":1.2}'
run "$S" "$SH" $W LF1 --tex 2048 --ntex 1024 --target 36000
run "$S" "$SH" $W LF1f --tex 1024 --ntex 512 --target 9000 --resmooth 40
run "$B" "$BS" $W LS1 --tex 2048 --ntex 1024 --target 36000
run "$B" "$BS" $W LS1f --tex 1024 --ntex 512 --target 9000 --resmooth 40
run '{}' "$RP" $W LR1 --tex 1024 --ntex 512 --target 30000
run '{}' "$RP" $W LR1f --tex 512 --ntex 256 --target 8000 --resmooth 40
# slim_pack.mjs 要在有 meshoptimizer 的資料夾執行（同 mk3.sh 用的 work/slim/pack.mjs）
for n in LF1 LF1f LS1 LS1f LR1 LR1f; do node /home/claude/work/slim/pack.mjs $W/$n.json $W/${n}p.json; done
python3 -I /home/claude/work/gh/unembed.py $W "$OUT" LF1 LF1f LS1 LS1f LR1 LR1f
rm -rf "${W:?}"
