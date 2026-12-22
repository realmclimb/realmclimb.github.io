#!/bin/bash
# 把正式頁面和單一世界的前端拼成一份可以直接開的網站，只給本機驗收用：bash test/assemble.sh 目的資料夾
# 大檔全部用連結，不占磁碟；只有會改到的檔案（頁面、戰鬥檔、連線模組）才複製一份。不動程式庫裡的任何檔案。
set -e
HERE=$(cd "$(dirname "$0")/.." && pwd); REPO=${REPO:-$(cd "$HERE/../../.." && pwd)}; OUT=${1:?請給目的資料夾}
MDIR=${MDIR:-/home/claude/fixwork/m_rel}; ASSETSDIR=${ASSETSDIR:-/home/claude/fixwork/assets_rel/assets}; BGMDIR=${BGMDIR:-/home/claude/fixwork/bgm_rel/map/bgm}
rm -rf "$OUT"; mkdir -p "$OUT/js" "$OUT/map/dev"
link(){ for f in "$1"/*; do n=$(basename "$f"); case " $3 " in *" $n "*) ;; *) ln -s "$f" "$2/$n";; esac; done; }
link "$REPO/js" "$OUT/js" "sb"; link "$REPO/map" "$OUT/map" "index.html dev mp m bgm"; link "$REPO/map/dev" "$OUT/map/dev" "combat"
# 輕量工作樹沒有簽出的資料夾（光影、近景模型、地表貼圖…約 44 MB）：從同一個提交取一份放在 EXTRA，下次直接用
EXTRA=${EXTRA:-/tmp/ow-extra}; for d in map/dev/render map/g map/tex map/sfx map/fonts; do
  [ -e "$REPO/$d" ] || { [ -e "$EXTRA/$d" ] || { mkdir -p "$EXTRA"; git -C "$REPO" archive HEAD "$d" | tar -x -C "$EXTRA"; }; ln -s "$EXTRA/$d" "$OUT/$d"; }
done
cp -r "$REPO/js/sb" "$OUT/js/"; cp -r "$REPO/map/mp" "$OUT/map/"; cp -r "$REPO/map/dev/combat" "$OUT/map/dev/"; cp "$REPO/map/index.html" "$OUT/map/"
ln -s "$MDIR" "$OUT/map/m"; ln -s "$BGMDIR" "$OUT/map/bgm"; ln -s "$ASSETSDIR" "$OUT/assets"; ln -s "$(readlink -f "$REPO/node_modules")" "$OUT/node_modules"
cp -r "$HERE/client/." "$OUT/"
patch -s "$OUT/map/dev/combat/combat.js" "$HERE/patches/combat.js.diff"
[ -f "$HERE/patches/index.html.diff" ] && patch -s "$OUT/map/index.html" "$HERE/patches/index.html.diff"
echo 'window.__remotes=remotes;' >> "$OUT/map/mp/mp.js" # 只有驗收用的這一份看得到遠端玩家表
python3 "$OUT/map/dev/combat/inject.py" "$OUT/map/index.html" >/dev/null; python3 "$OUT/map/dev/combat/inject.py" --check "$OUT/map/index.html"
