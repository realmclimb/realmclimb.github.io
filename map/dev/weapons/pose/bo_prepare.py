"""把 capture.py 的 bo…json.gz 搭配 e112e3bf 的 Sword_Idle 第 36 格。"""
from skill_pose import *
src,dest=map(Path,sys.argv[1:])
dest.mkdir(exist_ok=True,parents=True)
base=json.loads((HERE/'bo_stance.json').read_text())
for s,row in base.items():
    name=f'bo{s}.json.gz'
    with gzip.open(src/name) as f:m=json.load(f)
    W=dict(zip(row['bones'],row['W']))
    m.update(parentW=np.eye(4).ravel().tolist(),frames=[dict(s='ready',W=[W[ras.N(b)] for b in m['bones']],
             L=[[0]*10]*len(m['bones']),gear=row['gear'])])
    m['meshes']=[q for q in m['meshes'] if q['name'] not in ('bowString','arrow')]
    with gzip.open(dest/name,'wt') as f:json.dump(m,f)
