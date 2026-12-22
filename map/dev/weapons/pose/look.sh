#!/bin/bash
# 用法：look.sh 錄影目錄 輸出圖.jpg 武器體型 狀態:相位,相位 …（V、S、CLOAK 見 look.py）
H=$(cd "$(dirname "$0")" && pwd); D=$1; O=$2; shift 2; V=${V:-前,左,右,後,上}; S=${S:-240,300}; export V S
nice -n 5 ${BPY:-/home/claude/bl/v/bin/python} $H/look.py $D "$@" 2>&1 | grep -v '^Fra\|Saved:\|^Time\|^$'
python3 $H/sheet.py $D/cells.json $O $(echo $V | tr , '\n' | wc -l) ${S/,/ }
