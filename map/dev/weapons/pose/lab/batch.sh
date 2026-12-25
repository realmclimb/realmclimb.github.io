# batch.sh 組… ：每組所有動作逐段重解（4 個程序各 3 緒）
export PYTHONUTF8=1 TH=3 OMP_NUM_THREADS=3
cd /c/realmclimb/pose3_repo/map/dev/weapons/pose/lab
while grep -L 劍轉 /c/realmclimb/tmp/p9/log_迴旋斬_乙_m.txt /c/realmclimb/tmp/p9/log_迴旋斬_乙_f.txt | grep -q log; do sleep 3; done
for s in "$@"; do python -c "
from rows import *
print('\n'.join('$s '+k[3:] for k in tracks()['$s']['ranges'] if k[:2]=='up' and k!='up:Death_A'))"; done | tr -d '\r' | xargs -P 4 -L 1 bash -c '[ -s /c/realmclimb/tmp/p10/fix/$0_$1.npz ] || python one_run.py $0 $1 --K=3 --iters=${IT:-400} >> /c/realmclimb/tmp/p10/fix/log_$0.txt 2>&1'
