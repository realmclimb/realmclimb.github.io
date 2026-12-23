#!/bin/bash
# conv.sh 高模 名稱 輸出 面數表
set -e
H=$1;OUT=$3;B=$4;W=$(mktemp -d /dev/shm/cv.XXXX);trap 'rm -rf $W' EXIT;cd $W;mkdir out;T=/home/claude/tools
one(){ python3 -I /dev/shm/staff/weld_parts.py $H lo.glb $2 $B; python3 -I /dev/shm/staff/bake_parts.py $H lo.glb bk $3 | tail -1; python3 /home/claude/work/heather/pack_lod.py lo.glb bk $1.glb 1; python3 $T/web_model.py $1.glb . $1 --tex $4 --ntex $5 --uri '' | tail -1; node /home/claude/work/slim/pack.mjs $1.json $1p.json | tail -1; rm -f bk_* lo.glb; }
one $2 near 2048 1024 1024; one ${2}f far 1024 512 512; python3 /home/claude/work/gh/unembed.py . out $2 ${2}f; mkdir -p $OUT; cp out/* $OUT/; ls -la $OUT
