#!/bin/bash
# 方案乙（10 個門口＋1 個世界）與單一常駐伺服器，同一套四種情境。先跑純核心（處理器時間，不受別的程序影響），再跑真的 WebSocket
cd "$(dirname "$0")/.."; OUT=bench/compare.jsonl; : > $OUT
for r in 1 2 3; do for g in 0 10; do for d in "plaza 0" "plaza 1" "scatter 0" "same 1"; do set -- $d; node bench/pure.mjs 500 $1 $g 15 $2 | sed "s/^{/{\"kind\":\"pure\",\"always\":$2,/" >> $OUT; done; done; done
for g in 0 10; do for d in "plaza false" "plaza true" "scatter false" "same true"; do set -- $d; timeout 90 node bench/load.mjs "{\"mode\":\"new\",\"n\":500,\"dist\":\"$1\",\"always\":$2,\"gates\":$g,\"sec\":10,\"late\":true}" >> $OUT 2>>/dev/null; done; done
