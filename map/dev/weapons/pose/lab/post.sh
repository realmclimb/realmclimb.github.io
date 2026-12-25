# post.sh 組… ：等該組重解完 → 空中段 → 寫回 → 重播 → 真網格檢查（2 個程序）
cd /c/realmclimb/pose3_repo/map/dev/weapons/pose/lab
export PYTHONUTF8=1 TH=2 OMP_NUM_THREADS=2 POSE_TMP=C:/realmclimb/tmp/pose; T=C:/realmclimb/tmp/p10
for s in "$@"; do
  while [ "$(python need.py $s)" != 0 ]; do sleep 20; done; sleep 5
  [ -n "$NOAIR" ] || python air.py $s >> $T/fix/air.txt 2>&1
  python $T/sumfix.py $s > $T/t2/sum_$s.txt
  python apply.py $s ${SKIP:+--skip=$SKIP}
  export NODE_OPTIONS="--require C:/realmclimb/out/tools/winpath.cjs"
  (cd .. ; node replay.mjs $T/rec $s $T/t2/$s --tour | tail -1 | cut -c1-20
   k=k; [ ${s:0:2} = st ] && k="STA ST2 ST3"
   for v in $k; do echo -n "$v "; node verify.mjs $T/skin/$v $T/t2/$s $s $T/t2/v_${v}_$s.json --jobs=2 --bow=C:/realmclimb/tmp/p3/劍盾弓杖/arm | tail -1; done)
  unset NODE_OPTIONS
done
