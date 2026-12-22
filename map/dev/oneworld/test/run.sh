#!/bin/bash
# 在根目錄或任何地方執行：bash map/dev/oneworld/test/run.sh [測試檔名片段]
# client/ 只放「和正式版不同的檔案」，所以先把正式版的 mp、game、js/sb 疊在底下，拼成一份完整前端再測；測完刪掉。
HERE=$(cd "$(dirname "$0")/.." && pwd); export REPO=${REPO:-$(cd "$HERE/../../.." && pwd)}
T=$(mktemp -d /tmp/ow.XXXX); trap 'rm -rf $T' EXIT
mkdir -p $T/client/map/dev $T/client/js
cp -r "$REPO/map/mp" $T/client/map/; cp -r "$REPO/map/dev/game" $T/client/map/dev/; cp -r "$REPO/js/sb" $T/client/js/
# old/＝正式版現在的前端；relay/＝現行中繼＋過渡用的小修改（patches/relay.index.js.diff），只在這裡拼起來測，沒有部署
mkdir -p $T/old/map/dev $T/old/js $T/relay/src
cp -r "$REPO/map/mp" $T/old/map/; cp -r "$REPO/map/dev/game" $T/old/map/dev/; cp -r "$REPO/js/sb" $T/old/js/
for f in index.js auth.js; do git -C "$REPO" show HEAD:relay/src/$f > $T/relay/src/$f; done
patch -s -d $T -p1 < "$HERE/patches/relay.index.js.diff"
cp -r "$HERE"/{core,platform,test,client,patches,bench} $T/
cd $T && NODE_OPTIONS="--max-old-space-size=1200" node --test --test-concurrency=2 --test-timeout=150000 --test-force-exit test/*${1:-}*.test.mjs
