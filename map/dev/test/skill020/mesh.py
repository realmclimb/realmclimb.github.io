"""把匯出的逐格骨架變成離線繪圖用的角色網格。用法：mesh.py 工作目錄（裡面要有 skill_cap.py 的 a/ 與 skill_pose.py 留下的 .npy）。SEX=f 畫女角"""
import sys; from pathlib import Path; K=sys.argv[1]; sys.path.insert(0,str(Path(__file__).resolve().parents[2]/"weapons/pose"))
import skill_pose as S, numpy as np, json, ras, os; SEX=os.environ.get('SEX','m')
A=[('gs','GS_CRAG'),('tw','TW_CROSS'),('gs','GS_SWEEP'),('tw','TW_FLOW')]; A=[x for x in A if x[1] in sys.argv[2:]] or A      # 後面可以只寫要的片段名
for kind,name in A:
    a=S.Actor(K+'/a',kind,SEX); F=np.load(K+f'/a/{name}_{SEX}.npy'); m=a.model; out=[]; bl=[]
    for f in F:
        W=dict(zip(a.bones,f.astype(float))); V,C,T=m.build(m.fist(W,(1,1)),a.gear(W)); out.append((V*8000).round().astype(np.int16)); G=a.gear(W)
        row=[]
        for k,(r,t,x) in ({'trial-sword':(.62,1.4,0)} if kind=='gs' else {'trial-right':(.2,.63,.085),'trial-left':(.2,.63,-.085)}).items(): row+=[*(G[k]@(0,0,r,1))[:3],*(G[k]@(x,0,t,1))[:3]]
        bl.append([round(float(v),4) for v in row])
    np.stack(out).tofile(K+f'/{name}.bin'); (np.clip(C,0,1)*255).astype(np.uint8).tofile(K+f'/{name}.col'); T.astype(np.uint32).tofile(K+f'/{name}.idx'); json.dump(dict(n=len(V),frames=len(F),blades=bl),open(K+f'/{name}.json','w')); print(name,len(V),len(F))
