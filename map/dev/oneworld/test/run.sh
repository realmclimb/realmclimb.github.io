#!/bin/bash
# 在根目錄或任何地方執行：bash map/dev/oneworld/test/run.sh [測試檔名片段]
# client/ 只放「和正式版不同的檔案」，所以先把正式版的 mp、game、js/sb 疊在底下，拼成一份完整前端再測；測完刪掉。
HERE=$(cd "$(dirname "$0")/.." && pwd); export REPO=${REPO:-$(cd "$HERE/../../.." && pwd)}
T=$(mktemp -d /tmp/ow.XXXX); trap 'rm -rf $T' EXIT
mkdir -p $T/client/map/dev $T/client/js
cp -r "$REPO/map/mp" $T/client/map/; cp -r "$REPO/map/dev/game" $T/client/map/dev/; cp -r "$REPO/js/sb" $T/client/js/
cp -r "$HERE"/{core,platform,test,client} $T/
cd $T && node --test test/*${1:-}*.test.mjs
